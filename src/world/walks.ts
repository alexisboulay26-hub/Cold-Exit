import { BREAKABLE, SOLID_PROPS } from '../config/furniture';
import { WALKERS } from '../config/people';
import { FILTER } from '../config/physics';
import { clamp } from '../core/math';
import type { PhysicsWorld } from '../physics/world';
import type { City } from './city';
import { terrainHeight } from './terrain';

const W = WALKERS.walk;
const CELL = 16;
/** Hauteur où l'on cherche les murs qui barrent un trottoir (m). */
const CHEST = 0.75;

/**
 * Tour d'un pâté de maisons par le trottoir : une suite de points le long des façades. `nx, nz` pointe vers
 * la chaussée ; on marche entre `lo` et `hi` mètres de la façade.
 */
export interface Walk {
  count: number;
  x: Float32Array;
  z: Float32Array;
  nx: Float32Array;
  nz: Float32Array;
  lo: Float32Array;
  hi: Float32Array;
  /** Longueur du tronçon qui suit chaque point, et 1 s'il est infranchissable. */
  length: Float32Array;
  shut: Uint8Array;
  /** Obstacles relevés : fait à la première visite. */
  surveyed: boolean;
}

/** Rayon au sol d'un objet du trottoir, 0 s'il ne gêne pas. */
function propRadius(kind: string): number {
  const solid = SOLID_PROPS[kind];
  if (solid) return solid.radius;
  const b = (BREAKABLE as Record<string, { half: readonly [number, number, number] }>)[kind];
  return b ? Math.max(b.half[0], b.half[2]) : 0;
}

/** Tous les trottoirs où marchent les passants, avec une grille pour trouver ceux d'un quartier. */
export class Walks {
  readonly all: Walk[] = [];
  /** Points par case de 16 m : rang du trottoir, rang du point. */
  private readonly near = new Map<number, number[]>();
  private readonly props = new Map<number, number[]>();
  private readonly city: City;
  private readonly physics: PhysicsWorld;

  constructor(city: City, physics: PhysicsWorld) {
    this.city = city;
    this.physics = physics;
    for (const f of city.outline.faces) {
      if (f.outer) continue;
      const w = trace(f.inner.points, f.inner.owner.map((o) => (o < 0 ? -1 : f.sides[o].sidewalk)));
      if (!w) continue;
      const id = this.all.length;
      this.all.push(w);
      for (let i = 0; i < w.count; i++) if (!w.shut[i]) push(this.near, key(w.x[i], w.z[i]), id, i);
    }
    city.props.forEach((p, i) => {
      if (propRadius(p.kind) > 0) push(this.props, key(p.x, p.z), i);
    });
  }

  /** Un point de trottoir pris au hasard dans la case de (x, z), ou `null`. Écrit son rang dans `out.i`. */
  pick(x: number, z: number, dice: number, out: { i: number }): Walk | null {
    const list = this.near.get(key(x, z));
    if (!list) return null;
    const k = Math.floor(dice * (list.length / 2)) * 2;
    const w = this.all[list[k]];
    if (!w.surveyed) this.survey(w);
    out.i = list[k + 1];
    return w.shut[out.i] ? null : w;
  }

  /** Entrée d'un quartier : personne n'y passe à pied, que le barrage soit posé ou retiré. */
  private closed(x: number, z: number): boolean {
    return this.city.closures.some((c) => {
      const dx = x - c.x;
      const dz = z - c.z;
      return Math.abs(dx * Math.sin(c.yaw) + dz * Math.cos(c.yaw)) < W.step + 1 && Math.abs(dx * Math.cos(c.yaw) - dz * Math.sin(c.yaw)) < c.half + 1;
    });
  }

  /** Relève mobilier et murs : rétrécit le passage, ou le ferme. */
  private survey(w: Walk): void {
    w.surveyed = true;
    const { props } = this.city;
    for (let i = 0; i < w.count; i++) {
      const cx = Math.floor(w.x[i] / CELL);
      const cz = Math.floor(w.z[i] / CELL);
      for (let a = cx - 1; a <= cx + 1; a++) {
        for (let b = cz - 1; b <= cz + 1; b++) {
          for (const k of this.props.get(a * 4096 + b) ?? []) {
            const p = props[k];
            const dx = p.x - w.x[i];
            const dz = p.z - w.z[i];
            const r = propRadius(p.kind) * p.scale + W.body;
            if (Math.abs(dx * w.nz[i] - dz * w.nx[i]) > r + W.step * 0.6) continue;
            const o = dx * w.nx[i] + dz * w.nz[i];
            if (o + r <= w.lo[i] || o - r >= w.hi[i]) continue;
            // On garde le plus large des deux passages.
            if (o - r - w.lo[i] > w.hi[i] - o - r) w.hi[i] = o - r;
            else w.lo[i] = o + r;
          }
        }
      }
      if (w.hi[i] < w.lo[i]) w.shut[i] = w.shut[(i + w.count - 1) % w.count] = 1;
    }
    for (let i = 0; i < w.count; i++) {
      if (w.shut[i]) continue;
      if (this.closed(w.x[i], w.z[i])) {
        w.shut[i] = 1;
        continue;
      }
      const j = (i + 1) % w.count;
      const oa = (w.lo[i] + w.hi[i]) / 2;
      const ob = (w.lo[j] + w.hi[j]) / 2;
      const ax = w.x[i] + w.nx[i] * oa;
      const az = w.z[i] + w.nz[i] * oa;
      const dx = w.x[j] + w.nx[j] * ob - ax;
      const dz = w.z[j] + w.nz[j] * ob - az;
      const l = Math.hypot(dx, dz);
      if (l < 0.05) continue;
      const y = terrainHeight(ax, az) + CHEST;
      if (this.physics.clearDistance(ax, y, az, dx / l, 0, dz / l, l, FILTER.rayWalls) < l - 0.05) w.shut[i] = 1;
    }
  }
}

const key = (x: number, z: number): number => Math.floor(x / CELL) * 4096 + Math.floor(z / CELL);

function push(map: Map<number, number[]>, k: number, ...values: number[]): void {
  const list = map.get(k);
  if (list) list.push(...values);
  else map.set(k, values);
}

/** Découpe un pourtour en points réguliers, avec la direction de la chaussée et la largeur libre. */
function trace(points: readonly number[], widths: readonly number[]): Walk | null {
  const n = points.length / 2;
  if (n < 3) return null;
  const px: number[] = [];
  const pz: number[] = [];
  const width: number[] = [];
  let area = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const [ax, az, bx, bz] = [points[i * 2], points[i * 2 + 1], points[j * 2], points[j * 2 + 1]];
    area += ax * bz - az * bx;
    const l = Math.hypot(bx - ax, bz - az);
    const parts = Math.max(1, Math.round(l / W.step));
    // Un angle prend la largeur du trottoir le plus étroit qu'il relie.
    let wide = widths[i];
    if (wide < 0) wide = Math.min(neighbour(widths, i, -1), neighbour(widths, i, 1));
    for (let k = 0; k < parts; k++) {
      px.push(ax + ((bx - ax) * k) / parts);
      pz.push(az + ((bz - az) * k) / parts);
      width.push(wide);
    }
  }
  const count = px.length;
  if (!width.some((v) => v >= W.width)) return null;
  const f = (): Float32Array => new Float32Array(count);
  const w: Walk = { count, x: Float32Array.from(px), z: Float32Array.from(pz), nx: f(), nz: f(), lo: f(), hi: f(), length: f(), shut: new Uint8Array(count), surveyed: false };
  const out = area > 0 ? 1 : -1;
  for (let i = 0; i < count; i++) {
    const h = (i + count - 1) % count;
    const j = (i + 1) % count;
    const a = Math.hypot(px[i] - px[h], pz[i] - pz[h]) || 1;
    const b = Math.hypot(px[j] - px[i], pz[j] - pz[i]) || 1;
    // Normale moyenne des deux côtés, allongée dans les angles pour garder la distance à la façade.
    const x = ((pz[i] - pz[h]) / a + (pz[j] - pz[i]) / b) * out;
    const z = (-(px[i] - px[h]) / a - (px[j] - px[i]) / b) * out;
    const l2 = Math.max(0.5, (x * x + z * z) / 2);
    w.nx[i] = x / l2;
    w.nz[i] = z / l2;
    w.length[i] = b;
    w.lo[i] = W.wall;
    w.hi[i] = clamp(Math.min(width[i], width[h]) - W.curb, W.wall, 4.2);
    if (width[i] < W.width) w.shut[i] = 1;
  }
  return w;
}

/** Largeur du premier vrai côté avant ou après un angle. */
function neighbour(widths: readonly number[], i: number, step: number): number {
  const n = widths.length;
  for (let k = 1; k < n; k++) {
    const v = widths[(i + step * k + n * n) % n];
    if (v >= 0) return v;
  }
  return 0;
}
