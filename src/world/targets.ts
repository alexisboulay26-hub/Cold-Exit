import { CITY, ROAD_TYPES } from '../config/city';
import { facadeIndex } from '../config/facades';
import { signIndex } from '../config/signs';
import { FRONTS, RELAYS, TARGETS, type FrontSpec, type TargetDef, type TargetId } from '../config/targets';
import type { CityBuilder } from './build';
import type { FrontKit } from './frontKit';
import { BUILD_FRONT } from './fronts';
import { Room } from './garageRoom';
import { LAYER } from './mesh';
import { rectangle } from './polygon';
import { terrainHeight } from './terrain';

/** Lieu d'un contrat, une fois construit. */
export interface TargetPlace {
  id: TargetId;
  /** Devant la porte, au sol. */
  x: number;
  y: number;
  z: number;
  /** Direction d'entrée, en plan. */
  ix: number;
  iz: number;
}

/** Portion de façade ou de clôture prise par un lieu de contrat : les commerces voisins s'effacent. */
export interface Claim {
  x: number;
  z: number;
  /** Direction de la façade, en plan. */
  ux: number;
  uz: number;
  half: number;
}

interface Curb {
  /** Axe de la rue face au lieu, puis distances du bord de chaussée et de l'alignement. */
  x: number;
  z: number;
  ix: number;
  iz: number;
  half: number;
  line: number;
  parking: number;
}

function curbOf(c: CityBuilder, def: TargetDef): Curb {
  const e = c.graph.between(def.from, def.to);
  const forward = c.graph.nodes[e.a].key === def.from;
  const p = { x: 0, y: 0, z: 0, tx: 0, tz: 0 };
  c.graph.at(e, e.length * (forward ? def.at : 1 - def.at), p);
  const k = (forward ? 1 : -1) * def.side;
  const right = k < 0;
  return { x: p.x, z: p.z, ix: p.tz * k, iz: -p.tx * k, half: e.half, line: e.half + e.sidewalk, parking: ROAD_TYPES[e.type][right ? 'parkingRight' : 'parkingLeft'] };
}

/** Vrai si une devanture ou un objet centré en (x, z) empiète sur la façade d'un lieu de contrat. */
export function claimed(c: CityBuilder, x: number, z: number, halfWidth: number, depth: number): boolean {
  return c.claims.some((k) => {
    const dx = x - k.x;
    const dz = z - k.z;
    return Math.abs(dx * k.ux + dz * k.uz) < k.half + halfWidth && Math.abs(dx * k.uz - dz * k.ux) < depth;
  });
}

/** Parties libres d'une clôture partant de (px, pz) dans la direction (ux, uz), entre `from` et `to` mètres. */
export function unclaimed(c: CityBuilder, px: number, pz: number, ux: number, uz: number, from: number, to: number): [number, number][] {
  let parts: [number, number][] = [[from, to]];
  for (const k of c.claims) {
    if (Math.abs((px - k.x) * k.uz - (pz - k.z) * k.ux) > 1.5) continue;
    const at = (k.x - px) * ux + (k.z - pz) * uz;
    parts = parts.flatMap(([a, b]): [number, number][] => [[a, Math.min(b, at - k.half)], [Math.max(a, at + k.half), b]]);
  }
  return parts.filter(([a, b]) => b - a > 0.6);
}

/** Avant les parcelles : le trottoir devant chaque lieu reste libre, et la façade est retenue. */
export function claimTargets(c: CityBuilder): void {
  for (const def of Object.values(TARGETS)) {
    const q = curbOf(c, def);
    const [ux, uz] = [-q.iz, q.ix];
    const { half, body } = FRONTS[def.front];
    if (def.front !== 'van' && def.front !== 'tower') c.claims.push({ x: q.x + q.ix * q.line, z: q.z + q.iz * q.line, ux, uz, half });
    // De la fin de la devanture jusqu'à l'arrière de la voiture qui attend.
    const at = (a: number, d: number): [number, number] => [q.x + ux * a + q.ix * d, q.z + uz * a + q.iz * d];
    const [d0, d1] = [q.half - q.parking + 0.1, q.line - 0.3];
    c.reserved.push([...at(-half - 0.5, d0), ...at(11, d0), ...at(11, d1), ...at(-half - 0.5, d1)]);
    if (body) c.reserved.push([...at(-half - 1, q.line), ...at(half + 1, q.line), ...at(half + 1, q.line + body.back + body.depth + 1), ...at(-half - 1, q.line + body.back + body.depth + 1)]);
  }
}

/** Avant les parcelles : une cour reste ouverte sur le raccourci autour de chaque cachette de voiture relais. */
export function claimRelays(c: CityBuilder): void {
  const p = { x: 0, y: 0, z: 0, tx: 0, tz: 0 };
  for (const r of RELAYS) {
    const e = c.graph.between(r.from, r.to);
    const forward = c.graph.nodes[e.a].key === r.from;
    c.graph.at(e, e.length * (forward ? r.at : 1 - r.at), p);
    const dir = forward ? 1 : -1;
    const at = (along: number, across: number): [number, number] => [p.x + (p.tx * along + p.tz * across) * dir, p.z + (p.tz * along - p.tx * across) * dir];
    const side = Math.sign(r.off);
    const edge = r.off + side * 2.2;
    c.reserved.push([...at(-r.room, 0), ...at(r.room, 0), ...at(r.room, edge), ...at(-r.room, edge)]);
    const gap = 0.3;
    const [tx, tz] = [p.tx * dir, p.tz * dir];
    const plane = (nx: number, nz: number, [px, pz]: [number, number]): [number, number, number] => [nx, nz, nx * px + nz * pz];
    c.holes.push({
      points: [...at(-r.room, 0), ...at(r.room, 0), ...at(r.room, edge), ...at(-r.room, edge)],
      planes: [plane(tx, tz, at(r.room + gap, 0)), plane(-tx, -tz, at(-r.room - gap, 0)), plane(tz * side, -tx * side, at(0, edge + side * gap)), plane(-tz * side, tx * side, at(0, -side))],
    });
  }
}

/** Distance de l'axe de la rue au premier mur dans la direction du lieu, et direction de ce mur. */
function facade(c: CityBuilder, q: Curb): { d: number; ux: number; uz: number } {
  let best = { d: Infinity, ux: -q.iz, uz: q.ix };
  for (const b of c.buildings) {
    const f = b.footprint;
    for (let i = 0; i < f.length; i += 2) {
      const j = (i + 2) % f.length;
      const [ex, ez] = [f[j] - f[i], f[j + 1] - f[i + 1]];
      const det = q.ix * ez - q.iz * ex;
      if (Math.abs(det) < 1e-6) continue;
      const [wx, wz] = [f[i] - q.x, f[i + 1] - q.z];
      const d = (wx * ez - wz * ex) / det;
      const t = (wx * q.iz - wz * q.ix) / det;
      if (t < 0 || t > 1 || d < q.half || d > q.line + 16 || d >= best.d) continue;
      const l = Math.hypot(ex, ez) * (ex * -q.iz + ez * q.ix > 0 ? 1 : -1);
      best = { d, ux: ex / l, uz: ez / l };
    }
  }
  return best;
}

/** Volume simple derrière la devanture d'un lieu isolé, et son parvis. */
function freestanding(c: CityBuilder, r: Room, half: number, body: NonNullable<FrontSpec['body']>, yaw: number): void {
  const { depth, height, tint, layer, back } = body;
  const low = Math.min(...[[-half, -back], [half, -back], [half, depth], [-half, depth]].map(([a, b]) => terrainHeight(...r.at(a, b)))) - r.y - 0.3;
  r.box(-half, half, 0.01, depth, low, height, tint, LAYER[layer], false, 0x5b5d5e, LAYER.gravel);
  r.box(-half - 0.15, half + 0.15, -0.05, depth + 0.15, height, height + 0.25, 0x4a4f52, LAYER.concrete);
  r.box(-half, half, -back, 0, low, 0.005, 0xa39a88, LAYER.pavers);
  const [px, pz] = r.at(0, depth / 2);
  c.wallBox(px, r.y + height / 2, pz, half, height / 2 + 0.3, depth / 2, yaw);
  c.buildings.push({ footprint: rectangle(px, pz, ...r.along, half, depth / 2), y0: r.y + low, y1: r.y + height, zone: 'port' });
}

/** Construit les devantures, après les parcelles : chacune s'appuie sur la vraie façade. */
export function buildTargets(c: CityBuilder): void {
  for (const def of Object.values(TARGETS)) {
    const q = curbOf(c, def);
    const wall = facade(c, q);
    const { body } = FRONTS[def.front];
    const gate = def.front === 'estate' || def.front === 'domain';
    const free = def.front === 'van' || gate || !!body;
    const d = def.front === 'van' ? q.half + 1.5 : gate ? q.line : body ? q.line + body.back : wall.d;
    if (!Number.isFinite(d)) throw new Error(`aucune façade pour ${def.id}`);
    const [ux, uz] = free ? [-q.iz, q.ix] : [wall.ux, wall.uz];
    // Le lieu regarde perpendiculairement à son mur.
    const [ix, iz] = [uz, -ux];
    const x = q.x + q.ix * d;
    const z = q.z + q.iz * d;
    const y = terrainHeight(q.x + q.ix * (q.line - 1), q.z + q.iz * (q.line - 1)) + CITY.curb;
    const r = new Room(c.detail(x, z), x, y, z, ux, uz, ix, iz);
    const yaw = Math.atan2(ix, iz);
    const kit: FrontKit = {
      r,
      sign(text, a, b, h, width, height, turn = 0) {
        const [px, pz] = r.at(a, b);
        const [vx, vz] = turn === 0 ? [ux, uz] : [ix * turn, iz * turn];
        c.signs.push({ text: signIndex(text), x: px, y: y + h, z: pz, ux: vx, uz: vz, width, height, blade: false });
      },
      solid(a0, a1, b0, b1, h0, h1, low = false) {
        const [px, pz] = r.at((a0 + a1) / 2, (b0 + b1) / 2);
        c.wallBox(px, y + (h0 + h1) / 2, pz, (a1 - a0) / 2, (h1 - h0) / 2, (b1 - b0) / 2, yaw, low);
      },
      lamp(a, b, h, color, radius, power) {
        const [px, pz] = r.at(a, b);
        c.lamps.push({ x: px, y, z: pz, dx: -ix, dz: -iz, kind: 'wall', color, height: h, radius, power });
      },
      glazing(a0, b0, a1, b1, height) {
        const [p0, p1] = [r.at(a0, b0), r.at(a1, b1)];
        const columns = Math.max(1, Math.round(Math.hypot(a1 - a0, b1 - b0) / 1.5));
        c.sector(x, z).facade.wall(p0[0], p0[1], p1[0], p1[1], y, y + height, columns, 1, 0, 0x8fb0b6, facadeIndex('lobbyA'), 2, 60, 1, 1);
      },
      ground(a, b) {
        const [px, pz] = r.at(a, b);
        return terrainHeight(px, pz) + CITY.curb - y;
      },
    };
    if (body) freestanding(c, r, FRONTS[def.front].half, body, yaw);
    BUILD_FRONT[def.front](kit);
    const [px, pz] = def.front === 'van' ? r.at(1.3, 0) : r.at(0, -FRONTS[def.front].out - 0.35);
    c.targets.push({ id: def.id, x: px, y, z: pz, ix, iz });
  }
}
