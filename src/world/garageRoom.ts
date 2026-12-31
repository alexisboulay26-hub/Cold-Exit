import { hash2 } from '../core/rng';
import { LAYER, type SurfaceMesh } from './mesh';

/** Repère local d'une pièce : `a` vers la droite de la façade, `b` vers le fond, `h` au-dessus du sol. */
export class Room {
  readonly m: SurfaceMesh;
  readonly y: number;
  private readonly o: { x: number; y: number; z: number; ux: number; uz: number; ix: number; iz: number };

  constructor(m: SurfaceMesh, x: number, y: number, z: number, ux: number, uz: number, ix: number, iz: number) {
    this.m = m;
    this.y = y;
    this.o = { x, y, z, ux, uz, ix, iz };
  }

  /** Repère local (a, b) d'un point du monde. */
  local(px: number, pz: number): [number, number] {
    const { x, z, ux, uz, ix, iz } = this.o;
    return [(px - x) * ux + (pz - z) * uz, (px - x) * ix + (pz - z) * iz];
  }

  /** Direction de la façade, en plan. */
  get along(): [number, number] {
    return [this.o.ux, this.o.uz];
  }

  at(a: number, b: number): [number, number] {
    const { x, z, ux, uz, ix, iz } = this.o;
    return [x + ux * a + ix * b, z + uz * a + iz * b];
  }

  box(a0: number, a1: number, b0: number, b1: number, h0: number, h1: number, tint: number, layer: number, bottom = false, topTint = tint, topLayer = layer): void {
    const [px, pz] = this.at((a0 + a1) / 2, (b0 + b1) / 2);
    this.m.box(px, this.o.y + h0, pz, this.o.ux, this.o.uz, Math.abs(a1 - a0) / 2, Math.abs(b1 - b0) / 2, h1 - h0, tint, layer, topTint, topLayer, bottom);
  }

  /** Solide de révolution posé en (a, b) : profil de rayons et de hauteurs, du bas vers le haut. */
  turned(a: number, b: number, profile: readonly (readonly [number, number])[], sides: number, tint: number, layer: number): void {
    const [px, pz] = this.at(a, b);
    const { m } = this;
    for (let i = 0; i + 1 < profile.length; i++) {
      const [r0, h0] = profile[i];
      const [r1, h1] = profile[i + 1];
      const slope = Math.hypot(h1 - h0, r0 - r1) || 1;
      const nr = (h1 - h0) / slope;
      const ny = (r0 - r1) / slope;
      const low: number[] = [];
      const high: number[] = [];
      for (let k = 0; k <= sides; k++) {
        const an = (k / sides) * Math.PI * 2;
        const c = Math.cos(an);
        const s = Math.sin(an);
        low.push(m.vertex(px + c * r0, this.o.y + h0, pz + s * r0, c * nr, ny, s * nr, k, h0, tint, layer));
        high.push(m.vertex(px + c * r1, this.o.y + h1, pz + s * r1, c * nr, ny, s * nr, k, h1, tint, layer));
      }
      for (let k = 0; k < sides; k++) m.quad(low[k + 1], low[k], high[k], high[k + 1]);
    }
  }

  /** Tube : suite de points (a, h, b). */
  tube(points: readonly (readonly [number, number, number])[], radius: number, sides: number, tint: number, layer: number, caps = false): void {
    const path: number[] = [];
    for (const [a, h, b] of points) {
      const [px, pz] = this.at(a, b);
      path.push(px, this.o.y + h, pz);
    }
    this.m.tube(path, radius, sides, tint, layer, radius, caps);
  }

  /** Marquage ou tache au sol. */
  decal(points: readonly (readonly [number, number])[], h: number, tint: number, layer: number): void {
    const flat: number[] = [];
    for (const [a, b] of points) flat.push(...this.at(a, b));
    this.m.polygon(flat, () => this.o.y + h, null, tint, layer);
  }
}

const STEEL = 0x8b949a;
const DARK = 0x23282c;
const WOOD = 0x8a6540;
const RED = 0xa02f24;
const RUBBER = 0x191b1d;
const YELLOW = 0xd2a02e;
const CARTON = 0xa67c4e;

/** Pile de pneus. */
export function tires(r: Room, a: number, b: number, count: number): void {
  for (let i = 0; i < count; i++) {
    const y = i * 0.22;
    const da = (hash2(i, count, 5) - 0.5) * 0.06;
    r.turned(a + da, b, [[0.2, y + 0.02], [0.31, y], [0.345, y + 0.05], [0.345, y + 0.16], [0.31, y + 0.21], [0.2, y + 0.19]], 14, RUBBER, LAYER.plain);
    r.turned(a + da, b, [[0.2, y + 0.19], [0.2, y + 0.02]], 14, 0x0c0d0e, LAYER.plain);
  }
}

/** Établi avec étau, tiroirs et panneau d'outils au mur. `side` : -1 pour le mur de gauche, 1 à droite. */
export function workbench(r: Room, wall: number, b0: number, length: number, side: 1 | -1): void {
  const inner = wall - side * 0.72;
  const [lo, hi] = side < 0 ? [wall, inner] : [inner, wall];
  const b1 = b0 + length;
  for (const b of [b0 + 0.06, b1 - 0.06]) for (const a of [lo + 0.06, hi - 0.06]) r.box(a - 0.04, a + 0.04, b - 0.04, b + 0.04, 0, 0.88, DARK, LAYER.metal);
  r.box(lo, hi, b0, b1, 0.88, 0.95, WOOD, LAYER.planks, true);
  r.box(lo + 0.05, hi - 0.05, b0 + 0.1, b1 - 0.1, 0.24, 0.28, STEEL, LAYER.metal);
  // Bloc tiroirs.
  const face = side < 0 ? hi - 0.03 : lo + 0.03;
  r.box(lo + 0.08, hi - 0.06, b0 + 0.12, b0 + 0.92, 0.3, 0.87, 0x2f4d58, LAYER.paint);
  for (let i = 0; i < 3; i++) r.box(face - 0.012, face + 0.012, b0 + 0.3, b0 + 0.74, 0.42 + i * 0.17, 0.445 + i * 0.17, STEEL, LAYER.metal);
  // Objets sur l'étagère basse et sur le plateau.
  r.box(lo + 0.14, hi - 0.16, b0 + 1.15, b0 + 1.65, 0.28, 0.58, CARTON, LAYER.plain);
  r.box(lo + 0.14, hi - 0.2, b0 + 1.85, b0 + 2.2, 0.28, 0.5, 0x3c5a35, LAYER.paint);
  r.box(hi - 0.3, hi - 0.08, b1 - 0.5, b1 - 0.3, 0.95, 1.16, 0x35474f, LAYER.metal);
  r.box(hi - 0.34, hi - 0.04, b1 - 0.62, b1 - 0.54, 1.02, 1.17, 0x35474f, LAYER.metal);
  const mid = (lo + hi) / 2;
  r.box(mid - 0.12, mid + 0.12, b0 + 0.95, b0 + 1.4, 0.95, 1.14, RED, LAYER.paint);
  r.box(mid - 0.02, mid + 0.02, b0 + 1.02, b0 + 1.33, 1.14, 1.2, STEEL, LAYER.metal);
  for (const [k, t] of [[0.3, 0xc9b38a], [0.46, 0x4f8894], [0.6, 0xb9552f]] as const) r.turned(mid - 0.08 * side, b0 + k, [[0.055, 0.95], [0.055, 1.12], [0, 1.12]], 8, t, LAYER.paint);
  // Panneau perforé et outils.
  const p0 = side < 0 ? wall : wall - 0.03;
  r.box(p0, p0 + 0.03, b0 + 0.1, b1 - 0.1, 1.25, 2.25, 0x6f5a43, LAYER.plain);
  const at = side < 0 ? wall + 0.05 : wall - 0.05;
  for (let i = 0; i < 9; i++) {
    const b = b0 + 0.3 + i * ((length - 0.6) / 8);
    const h = 0.28 + hash2(i, 3, 8) * 0.34;
    r.box(at - 0.015, at + 0.015, b - 0.018, b + 0.018, 2.1 - h, 2.1, i % 3 ? STEEL : 0x34393d, LAYER.metal);
    if (i % 2) r.box(at - 0.02, at + 0.02, b - 0.07, b + 0.07, 2.02, 2.11, i % 4 === 1 ? RED : STEEL, LAYER.metal);
  }
}

/** Servante d'atelier rouge à tiroirs. */
export function toolChest(r: Room, wall: number, b0: number, side: 1 | -1): void {
  const inner = wall - side * 0.62;
  const [lo, hi] = side < 0 ? [wall + 0.04, inner] : [inner, wall - 0.04];
  r.box(lo, hi, b0, b0 + 1.1, 0.12, 1.32, RED, LAYER.paint, false, DARK);
  r.box(lo + 0.03, hi - 0.03, b0 + 0.05, b0 + 1.05, 0, 0.12, DARK, LAYER.plain);
  const face = side < 0 ? hi : lo;
  for (let i = 0; i < 6; i++) {
    const h = 0.24 + i * 0.18;
    r.box(face - 0.008, face + 0.008, b0 + 0.05, b0 + 1.05, h + 0.13, h + 0.145, 0x4a130e, LAYER.plain);
    r.box(face - 0.02, face + 0.02, b0 + 0.22, b0 + 0.88, h + 0.07, h + 0.095, 0xc3c9cc, LAYER.metal, true);
  }
}

/** Rayonnage métallique chargé de cartons et de bidons. */
export function rack(r: Room, wall: number, b0: number, length: number, side: 1 | -1, seed: number): void {
  const inner = wall - side * 0.55;
  const [lo, hi] = side < 0 ? [wall + 0.03, inner] : [inner, wall - 0.03];
  const b1 = b0 + length;
  for (const b of [b0, b1 - 0.05]) for (const a of [lo, hi - 0.05]) r.box(a, a + 0.05, b, b + 0.05, 0, 2.3, 0x4a6570, LAYER.metal);
  [0.18, 0.92, 1.66].forEach((h, k) => {
    r.box(lo, hi, b0, b1, h, h + 0.05, STEEL, LAYER.metal, true);
    let b = b0 + 0.12;
    for (let i = 0; b < b1 - 0.36; i++) {
      const w = 0.24 + hash2(i, k, seed) * 0.3;
      const t = 0.22 + hash2(i, k, seed + 1) * 0.32;
      if (b + w > b1 - 0.08) break;
      const jerry = hash2(i, k, seed + 2) > 0.66;
      if (jerry) {
        r.box(lo + 0.12, hi - 0.12, b, b + 0.2, h + 0.05, h + 0.42, i % 2 ? RED : 0x3c5a35, LAYER.paint);
        b += 0.28;
        continue;
      }
      r.box(lo + 0.06, hi - 0.06, b, b + w, h + 0.05, h + 0.05 + t, hash2(i, k, seed + 3) > 0.7 ? 0x586b74 : CARTON, LAYER.plain);
      const m = (lo + hi) / 2;
      r.box(m - 0.03, m + 0.03, b - 0.004, b + w + 0.004, h + 0.05 + t - 0.002, h + 0.055 + t, 0xd8c9a4, LAYER.plain);
      b += w + 0.07;
    }
  });
}

/** Bidons d'huile. */
export function drum(r: Room, a: number, b: number, tint: number): void {
  r.turned(a, b, [[0.28, 0], [0.29, 0.02], [0.28, 0.05], [0.28, 0.29], [0.295, 0.31], [0.28, 0.33], [0.28, 0.58], [0.295, 0.6], [0.28, 0.62], [0.28, 0.86], [0.29, 0.88], [0.27, 0.88], [0.27, 0.86], [0, 0.86]], 14, tint, LAYER.paint);
}

/** Aménage une planque de 6,6 m sur 12,3 m : tout reste contre les murs, la voiture entre au milieu. */
export function furnishHideout(r: Room, inner: number, depth: number, ceiling: number, seed: number): void {
  workbench(r, -inner, 5.2, 3.4, -1);
  toolChest(r, inner, 9.1, 1);
  rack(r, inner, 3.1, 2.4, 1, seed);
  tires(r, -inner + 0.42, 9.7, 3 + (seed % 2));
  tires(r, -inner + 0.44, 10.5, 2);
  drum(r, inner - 0.42, depth - 1, 0x2f5f73);
  drum(r, inner - 1.08, depth - 0.9, 0xb07a2a);
  // Marquage au sol, grille d'évacuation, tache d'huile.
  for (const a of [-1.45, 1.45]) r.box(a - 0.05, a + 0.05, 1.4, depth - 1.9, 0, 0.004, YELLOW, LAYER.paint);
  r.box(-1.5, 1.5, depth - 1.95, depth - 1.85, 0, 0.004, YELLOW, LAYER.paint);
  const stain = Array.from({ length: 14 }, (_, i): [number, number] => {
    const an = (i / 14) * Math.PI * 2;
    const far = 0.34 + 0.16 * hash2(i, seed, 3);
    return [Math.cos(an) * far * 1.25, 6.4 + Math.sin(an) * far];
  });
  r.decal(stain, 0.005, 0x55544f, LAYER.concrete);
  // Mur du fond : tableau de clés, plan de la ville punaisé, armoire électrique, tuyaux.
  const back = depth - 0.03;
  r.box(-1.5, 0.5, back - 0.03, back, 1.2, 2.5, 0x5a4634, LAYER.plain);
  r.box(-1.38, 0.38, back - 0.045, back, 1.3, 2.4, 0xd9d0b8, LAYER.plain);
  for (const [a, b, l, v] of [[-1.2, 1.62, 1.4, 0], [-1.1, 1.95, 1.2, 0], [-0.9, 1.4, 0.85, 1], [-0.35, 1.4, 0.85, 1], [0.1, 1.45, 0.7, 1]] as const) {
    if (v) r.box(a - 0.015, a + 0.015, back - 0.052, back - 0.04, b, b + l, 0x8a7a5c, LAYER.plain);
    else r.box(a, a + l, back - 0.052, back - 0.04, b - 0.015, b + 0.015, 0x8a7a5c, LAYER.plain);
  }
  r.box(-0.4, -0.3, back - 0.06, back - 0.045, 1.9, 2, RED, LAYER.paint);
  r.box(1.15, 1.75, back - 0.18, back, 1.25, 2.05, 0x76868c, LAYER.paint);
  r.box(1.2, 1.7, back - 0.19, back - 0.17, 1.3, 2, 0x82939a, LAYER.paint);
  r.box(1.62, 1.66, back - 0.21, back - 0.19, 1.6, 1.72, DARK, LAYER.metal);
  r.tube([[1.45, 2.05, back - 0.09], [1.45, ceiling - 0.12, back - 0.09], [0.4, ceiling - 0.12, 8.6], [0, ceiling - 0.12, 4]], 0.022, 5, STEEL, LAYER.metal);
  r.tube([[inner - 0.09, 0, 2.3], [inner - 0.09, ceiling, 2.3]], 0.06, 8, 0x6d5a3c, LAYER.metal);
  r.tube([[inner - 0.22, 0, 2.3], [inner - 0.22, ceiling, 2.3]], 0.035, 7, STEEL, LAYER.metal);
}
