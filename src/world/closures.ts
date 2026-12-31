import { CITY, ROAD_TYPES } from '../config/city';
import type { ZoneId } from '../config/outskirts';
import { CLOSURE } from '../config/zones';
import type { CityBuilder } from './build';
import { LAYER, type SurfaceMesh } from './mesh';
import type { RoadEdge } from './graph';
import type { Face } from './outline';
import { contains, rectangle } from './polygon';
import { sheet } from './shapes';
import { terrainHeight } from './terrain';

/** Tronçon de clôture : x, z, x, z. */
export type FenceLine = readonly [number, number, number, number];

/** Barrage qui ferme l'entrée d'un quartier pas encore débloqué. */
export interface ClosurePlace {
  zone: ZoneId;
  x: number;
  y: number;
  z: number;
  /** Direction du carrefour resté ouvert. */
  yaw: number;
  /** Demi-largeur à fermer, trottoirs compris (m), et dévers de la rue (rad) : le barrage suit la pente. */
  half: number;
  roll: number;
  edge: number;
  /** Clôture qui prolonge ce barrage le long des îlots : tout ce qui arrête les voitures, puis ce qui se voit. */
  walls: FenceLine[];
  shown: FenceLine[];
}

/** Repère l'entrée de chaque quartier fermé : là où une de ses rues rejoint une rue d'un autre quartier. */
export function findClosures(c: CityBuilder): void {
  const g = c.graph;
  const p = { x: 0, y: 0, z: 0, tx: 0, tz: 0 };
  for (const e of g.edges) {
    if (!e.zone) continue;
    for (const [node, dir] of [[e.a, 1], [e.b, -1]] as const) {
      const arms = g.nodes[node].arms;
      if (!arms.some((a) => g.edges[a.edge].zone !== e.zone)) continue;
      const s = Math.min(corner(c, e, g.nodes[node]) + CLOSURE.setback, e.length * CLOSURE.most);
      g.at(e, dir > 0 ? s : e.length - s, p);
      const yaw = Math.atan2(-p.tx * dir, -p.tz * dir);
      const outer = Math.max(e.sidewalk, ROAD_TYPES[e.type].sidewalk);
      const half = e.half + outer + CLOSURE.overlap;
      const [ux, uz] = [Math.cos(yaw) * half, -Math.sin(yaw) * half];
      const roll = Math.atan2(terrainHeight(p.x + ux, p.z + uz) - terrainHeight(p.x - ux, p.z - uz), half * 2);
      c.closures.push({ zone: e.zone, x: p.x, y: p.y, z: p.z, yaw, half, roll, edge: e.id, walls: [], shown: [] });
      c.reserved.push(rectangle(p.x, p.z, p.tz, -p.tx, e.half + outer - 0.3, CLOSURE.clear));
    }
  }
  for (const f of c.outline.faces) {
    if (f.outer) continue;
    for (const zone of new Set(f.sides.map((s) => s.edge.zone))) if (zone) fenceFace(c, f, zone);
  }
}

/** Distance d'un carrefour à laquelle les îlots bordent la rue des deux côtés : dans un angle aigu, c'est loin. */
function corner(c: CityBuilder, e: RoadEdge, node: { x: number; z: number }): number {
  let far = 0;
  for (const f of c.outline.faces) {
    f.sides.forEach((side, k) => {
      if (side.edge !== e) return;
      const { points: p, owner } = f.inner;
      let near = Infinity;
      for (let i = 0; i < owner.length; i++) {
        if (owner[i] !== k) continue;
        for (const j of [i, (i + 1) % owner.length]) near = Math.min(near, Math.hypot(p[j * 2] - node.x, p[j * 2 + 1] - node.z));
      }
      if (Number.isFinite(near)) far = Math.max(far, near);
    });
  }
  return far;
}

/** Clôture d'un îlot partagé entre un quartier et une rue qui n'en fait pas partie : on ne contourne pas le barrage par les jardins. */
function fenceFace(c: CityBuilder, f: Face, zone: ZoneId): void {
  if (f.sides.every((s) => s.edge.zone === zone) && !c.closures.some((o) => o.zone === zone && f.sides.some((s) => s.edge.id === o.edge))) return;
  const { points: p, owner } = f.inner;
  const n = p.length / 2;
  const gates = c.closures.filter((o) => o.zone === zone);
  const near = (x: number, z: number): ClosurePlace => gates.reduce((a, b) => (Math.hypot(b.x - x, b.z - z) < Math.hypot(a.x - x, a.z - z) ? b : a));
  /** Du côté ouvert d'un barrage de ce quartier : devant lui, et pas plus loin que le carrefour. */
  const ahead = (x: number, z: number): boolean =>
    gates.some((o) => {
      const dx = x - o.x;
      const dz = z - o.z;
      return Math.hypot(dx, dz) < CLOSURE.reach && dx * Math.sin(o.yaw) + dz * Math.cos(o.yaw) > -CLOSURE.tuck;
    });
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const mine = owner[i] >= 0 && f.sides[owner[i]].edge.zone === zone;
    // Dans un angle : entre deux rues du quartier, seulement si le carrefour est ouvert.
    const corner = owner[i] < 0;
    const [ax, az, bx, bz] = [p[i * 2], p[i * 2 + 1], p[j * 2], p[j * 2 + 1]];
    if (!mine && !corner) {
      near((ax + bx) / 2, (az + bz) / 2).walls.push([ax, az, bx, bz]);
      continue;
    }
    const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / CLOSURE.step));
    let from = -1;
    for (let k = 0; k <= steps; k++) {
      const t = (k + 0.5) / steps;
      const on = k < steps && ahead(ax + (bx - ax) * t, az + (bz - az) * t);
      if (on && from < 0) from = k;
      if (on || from < 0) continue;
      const [t0, t1] = [from / steps, k / steps];
      const [x0, z0, x1, z1] = [ax + (bx - ax) * t0, az + (bz - az) * t0, ax + (bx - ax) * t1, az + (bz - az) * t1];
      near((x0 + x1) / 2, (z0 + z1) / 2).walls.push([x0, z0, x1, z1]);
      from = -1;
    }
  }
}

/** Une fois les bâtiments posés : la clôture ne se dessine que devant un terrain ouvert. */
export function showFences(c: CityBuilder): void {
  for (const o of c.closures) {
    for (const [ax, az, bx, bz] of o.walls) {
      const l = Math.hypot(bx - ax, bz - az);
      if (l < 0.05) continue;
      const steps = Math.max(1, Math.round(l / CLOSURE.panel));
      // L'intérieur des îlots est à gauche ou à droite selon le tour : on regarde des deux côtés.
      const [nx, nz] = [((bz - az) / l) * CLOSURE.probe, (-(bx - ax) / l) * CLOSURE.probe];
      for (let k = 0; k < steps; k++) {
        const [t0, t1, t] = [k / steps, (k + 1) / steps, (k + 0.5) / steps];
        const x = ax + (bx - ax) * t;
        const z = az + (bz - az) * t;
        const built = c.buildings.some((b) => b.y1 - b.y0 > 2 && (contains(b.footprint, x + nx, z + nz) || contains(b.footprint, x - nx, z - nz)));
        if (!built) o.shown.push([ax + (bx - ax) * t0, az + (bz - az) * t0, ax + (bx - ax) * t1, az + (bz - az) * t1]);
      }
    }
  }
}

/** Dessin d'un barrage, tourné vers -z : blocs de béton, chevrons, feux, sens interdits. */
export function closureModel(m: SurfaceMesh, half: number): void {
  const n = Math.round((half * 2) / 2.2);
  const w = (half * 2) / n;
  for (let i = 0; i < n; i++) {
    const x = -half + (i + 0.5) * w;
    const tint = i % 2 ? 0xd8d4ca : 0xb8493a;
    m.box(x, -0.1, 0, 1, 0, w / 2 - 0.04, 0.36, 0.5, tint, LAYER.concrete);
    m.box(x, 0.4, 0, 1, 0, w / 2 - 0.04, 0.17, 0.62, tint, LAYER.concrete);
  }
  // Barrière haute à chevrons derrière les blocs.
  for (const y of [1.25, 1.75]) {
    const k = Math.round((half * 2) / 0.7);
    for (let i = 0; i < k; i++) {
      const x0 = -half + (i * half * 2) / k;
      const x1 = x0 + (half * 2) / k;
      m.box((x0 + x1) / 2, y, 0.45, 1, 0, (x1 - x0) / 2, 0.03, 0.26, i % 2 ? 0xe9e4d8 : 0xb8392b, LAYER.paint, undefined, undefined, true);
    }
  }
  for (let i = 0; i <= 4; i++) {
    const x = -half + 0.3 + (i * (half * 2 - 0.6)) / 4;
    m.box(x, 0, 0.5, 1, 0, 0.05, 0.05, 2.1, 0x59626a, LAYER.metal);
    m.box(x, 2.1, 0.5, 1, 0, 0.1, 0.07, 0.2, 0xffa030, LAYER.lamp);
  }
  // Sens interdit : disque rouge, barre blanche. Compris dans toutes les langues.
  for (const x of [-half * 0.42, half * 0.42]) {
    m.box(x, 0, 0.62, 1, 0, 0.05, 0.05, 3.1, 0x8b949a, LAYER.metal);
    m.tube([x, 2.75, 0.42, x, 2.75, 0.5], 0.62, 20, 0xe9e4d8, LAYER.paint, 0.62, true);
    m.tube([x, 2.75, 0.38, x, 2.75, 0.45], 0.55, 20, 0xb8251c, LAYER.paint, 0.55, true);
    m.box(x, 2.65, 0.36, 1, 0, 0.38, 0.02, 0.2, 0xf3efe4, LAYER.paint);
  }
}

/** Grillage de chantier sur poteaux, en mètres depuis le barrage. */
export function fenceModel(m: SurfaceMesh, o: ClosurePlace): void {
  const top = CLOSURE.fence;
  for (const [ax, az, bx, bz] of o.shown) {
    const [y0, y1] = [terrainHeight(ax, az) + CITY.curb - o.y, terrainHeight(bx, bz) + CITY.curb - o.y];
    const [x0, z0, x1, z1] = [ax - o.x, az - o.z, bx - o.x, bz - o.z];
    sheet(m, x0, z0, x1, z1, y0, y1, y0 + top, y1 + top, 0x9aa3a8, LAYER.fence);
    m.box(x0, y0 - 0.2, z0, 1, 0, 0.045, 0.045, top + 0.25, 0x59626a, LAYER.metal);
    m.box(x0, y0 - 0.05, z0, 1, 0, 0.32, 0.16, 0.16, 0xb8b2a4, LAYER.concrete);
  }
}
