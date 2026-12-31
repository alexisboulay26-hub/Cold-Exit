import { LAMPS, type LampKind } from '../config/furniture';
import { hash2 } from '../core/rng';
import type { PropKind, PropPlacement } from './build';
import { LAYER, SurfaceMesh } from './mesh';
import { beam, block, column, lathe, sheet } from './shapes';

/** Modèle d'objet en repère local : avant vers +z, posé à y = 0. */
export class PropModel extends SurfaceMesh {
  /** Par sommet : 0 couleur propre, 1 remplacée par la teinte de l'objet, 2 multipliée par elle. */
  readonly mode: number[] = [];
  private current = 0;

  override vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, tint: number, layer: number): number {
    this.mode.push(this.current);
    return super.vertex(x, y, z, nx, ny, nz, u, v, tint, layer);
  }

  tinted(mode: 0 | 1 | 2): this {
    this.current = mode;
    return this;
  }

  /** Boule de feuillage irrégulière. */
  blob(x: number, y: number, z: number, rx: number, ry: number, rz: number, seed: number, tint: number, around = 7, stacks = 4): void {
    const rows: number[][] = [];
    for (let i = 0; i <= stacks; i++) {
      const phi = (i / stacks) * Math.PI;
      const row: number[] = [];
      for (let k = 0; k <= around; k++) {
        const a = (k / around) * Math.PI * 2;
        const wob = 0.86 + 0.28 * hash2(k % around, i, seed);
        const nx = Math.sin(phi) * Math.cos(a);
        const ny = Math.cos(phi);
        const nz = Math.sin(phi) * Math.sin(a);
        // Ombre propre : le dessous est plus sombre.
        const k1 = 0.66 + 0.34 * (ny * 0.5 + 0.5);
        const c = (v: number): number => Math.round(((tint >> v) & 255) * k1);
        row.push(this.vertex(x + nx * rx * wob, y + ny * ry * wob, z + nz * rz * wob, nx, ny * 0.8 + 0.2, nz, a * rx, phi * ry, (c(16) << 16) | (c(8) << 8) | c(0), LAYER.foliage));
      }
      rows.push(row);
    }
    for (let i = 0; i < stacks; i++) {
      for (let k = 0; k < around; k++) {
        if (i > 0) this.triangle(rows[i][k], rows[i][k + 1], rows[i + 1][k]);
        if (i < stacks - 1) this.triangle(rows[i][k + 1], rows[i + 1][k + 1], rows[i + 1][k]);
      }
    }
  }
}

const WOOD = 0x7a5a3c;
const IRON = 0x2b3033;
const GREEN = 0x55703a;

function lampPost(m: PropModel, kind: Exclude<LampKind, 'lantern'>): void {
  const s = LAMPS[kind];
  const steel = kind === 'port' ? 0x7d868a : 0x2e3a3c;
  column(m, 0, 0, 0, 0.9, 0.13, 0.1, 7, steel, LAYER.metal, false);
  m.tube([0, 0.9, 0, 0, s.height - 0.5, 0, 0, s.height + 0.05, 0.35, 0, s.height + 0.16, s.arm - 0.3], 0.075, 6, steel, LAYER.metal, 0.05);
  block(m, -0.17, s.arm - 0.55, 0.17, s.arm + 0.25, s.height + 0.06, s.height + 0.2, steel, LAYER.metal, true);
  block(m, -0.13, s.arm - 0.45, 0.13, s.arm + 0.15, s.height + 0.02, s.height + 0.06, s.color, LAYER.light, true);
}

const BUILD: Record<PropKind, (m: PropModel) => void> = {
  tree: (m) => {
    m.tube([0, 0, 0, 0.05, 1.6, 0, 0.12, 3.2, 0.06], 0.17, 6, 0x5e4d3b, LAYER.plain, 0.12);
    beam(m, 0.1, 2.6, 0, 1.1, 4, 0.5, 0.05, 0x5e4d3b, LAYER.plain);
    beam(m, 0.1, 2.8, 0, -0.9, 4.1, -0.5, 0.05, 0x5e4d3b, LAYER.plain);
    m.tinted(2);
    m.blob(0.1, 5.1, 0, 2.1, 1.9, 2.1, 3, GREEN, 8, 5);
    m.blob(1.2, 4.3, 0.6, 1.35, 1.1, 1.3, 7, 0x4b6433);
    m.blob(-1.15, 4.4, -0.5, 1.4, 1.2, 1.35, 9, 0x5f7a41);
  },
  treeSmall: (m) => {
    m.tube([0, 0, 0, 0.03, 1.9, 0], 0.1, 5, 0x5e4d3b, LAYER.plain, 0.08);
    m.tinted(2).blob(0, 3, 0, 1.35, 1.35, 1.35, 5, 0x617a3f, 7, 5);
    m.blob(0.6, 2.5, 0.4, 0.8, 0.7, 0.8, 8, GREEN, 6, 3);
  },
  pine: (m) => {
    m.tube([0, 0, 0, 0.25, 3, 0.1, 0.1, 6.2, 0], 0.18, 6, 0x6d4c37, LAYER.plain, 0.1);
    m.tinted(2);
    m.blob(0.1, 6.8, 0, 2.5, 0.85, 2.4, 4, 0x3f5a35, 8, 4);
    m.blob(1.1, 6, 0.8, 1.4, 0.6, 1.4, 6, 0x37502f, 7, 3);
    m.blob(-1, 6.1, -0.8, 1.5, 0.6, 1.4, 11, 0x466139, 7, 3);
  },
  palm: (m) => {
    m.tube([0, 0, 0, 0.12, 2, 0.05, 0.28, 4, 0.1, 0.36, 6.1, 0.1], 0.19, 7, 0x7d6a52, LAYER.plain, 0.12);
    m.tinted(2);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + (i % 2) * 0.2;
      const [cx, cz] = [Math.cos(a), Math.sin(a)];
      const lift = i % 2 ? 0.75 : 0.25;
      const p = [[0, 0], [0.95, 0.45 + lift * 0.4], [1.9, 0.3 + lift * 0.3], [2.75, -0.55 + lift * 0.4]];
      const w = [0.1, 0.42, 0.4, 0.05];
      let prev: number[] | null = null;
      p.forEach(([r, h], k) => {
        const [x, y, z] = [0.36 + cx * r, 6.1 + h, 0.1 + cz * r];
        // Palme en V : deux pans éclairés différemment.
        const row = [
          m.vertex(x - cz * w[k], y - 0.12, z + cx * w[k], -cz * 0.5, 0.85, cx * 0.5, 0, r, 0x5d7a3c, LAYER.foliage),
          m.vertex(x, y, z, 0, 1, 0, 0.4, r, 0x6d8a45, LAYER.foliage),
          m.vertex(x + cz * w[k], y - 0.12, z - cx * w[k], cz * 0.5, 0.85, -cx * 0.5, 0.8, r, 0x5d7a3c, LAYER.foliage),
        ];
        if (prev) {
          for (const q of [0, 1]) {
            m.quad(prev[q], prev[q + 1], row[q + 1], row[q]);
            m.quad(prev[q + 1], prev[q], row[q], row[q + 1]);
          }
        }
        prev = row;
      });
    }
  },
  bush: (m) => {
    m.tinted(2).blob(0, 0.45, 0, 0.75, 0.62, 0.7, 2, 0x5a7340, 7, 4);
  },
  forest: (m) => {
    m.tinted(1);
    m.blob(0, 3.4, 0, 2.7, 3.6, 2.7, 3, 0xffffff, 6, 4);
    m.blob(2.6, 2.4, 1.4, 2, 2.7, 2, 8, 0xffffff, 5, 3);
  },
  bench: (m) => {
    for (const x of [-0.7, 0.7]) block(m, x - 0.05, -0.22, x + 0.05, 0.24, 0, 0.42, IRON, LAYER.metal);
    for (const z of [-0.16, 0.02, 0.2]) block(m, -0.92, z - 0.07, 0.92, z + 0.07, 0.42, 0.47, WOOD, LAYER.planks, true);
    for (const y of [0.6, 0.76]) block(m, -0.92, -0.3, 0.92, -0.25, y, y + 0.11, WOOD, LAYER.planks);
  },
  bin: (m) => {
    column(m, 0, 0, 0, 0.92, 0.24, 0.27, 9, 0x2c4a44, LAYER.metal);
    column(m, 0, 0, 0.92, 0.98, 0.3, 0.3, 9, 0x20302e, LAYER.metal);
  },
  hydrant: (m) => {
    column(m, 0, 0, 0, 0.62, 0.13, 0.12, 8, 0xa8392b, LAYER.paint, false);
    lathe(m, 0, 0, [[0.17, 0.62], [0.15, 0.72], [0, 0.8]], 8, 0xa8392b, LAYER.paint);
    block(m, -0.24, -0.07, 0.24, 0.07, 0.38, 0.52, 0xd8d2c2, LAYER.paint, true);
  },
  meter: (m) => {
    column(m, 0, 0, 0, 1, 0.045, 0.04, 6, 0x55595c, LAYER.metal, false);
    block(m, -0.11, -0.08, 0.11, 0.08, 1, 1.32, 0x35606a, LAYER.paint, true);
  },
  cone: (m) => {
    block(m, -0.2, -0.2, 0.2, 0.2, 0, 0.04, 0x1f1f1f, LAYER.paint);
    column(m, 0, 0, 0.04, 0.32, 0.15, 0.09, 8, 0xd8622a, LAYER.paint, false);
    column(m, 0, 0, 0.32, 0.46, 0.09, 0.065, 8, 0xf2efe6, LAYER.paint, false);
    column(m, 0, 0, 0.46, 0.68, 0.065, 0.025, 8, 0xd8622a, LAYER.paint);
  },
  barrier: (m) => {
    for (const x of [-0.95, 0.95]) {
      block(m, x - 0.04, -0.04, x + 0.04, 0.04, 0, 1, 0x9aa0a2, LAYER.metal);
      block(m, x - 0.05, -0.32, x + 0.05, 0.32, 0, 0.06, 0x3a3f41, LAYER.metal);
    }
    for (let i = 0; i < 6; i++) block(m, -1.08 + i * 0.36, -0.03, -0.72 + i * 0.36, 0.03, 0.62, 0.92, i % 2 ? 0xf2efe6 : 0xc2402c, LAYER.paint, true);
    block(m, -1.08, -0.025, 1.08, 0.025, 0.28, 0.4, 0xf2efe6, LAYER.paint, true);
  },
  crate: (m) => {
    block(m, -0.56, -0.56, 0.56, 0.56, 0, 1.12, 0xa07c50, LAYER.planks, true);
    for (const s of [-1, 1]) {
      block(m, -0.6, s * 0.57 - 0.03, 0.6, s * 0.57 + 0.03, 0, 0.13, 0x7a5a38, LAYER.planks);
      block(m, -0.6, s * 0.57 - 0.03, 0.6, s * 0.57 + 0.03, 1.02, 1.15, 0x7a5a38, LAYER.planks, true);
      block(m, s * 0.57 - 0.03, -0.6, s * 0.57 + 0.03, 0.6, 1.02, 1.15, 0x7a5a38, LAYER.planks, true);
    }
  },
  pallet: (m) => {
    for (let k = 0; k < 4; k++) {
      for (const z of [-0.42, 0, 0.42]) block(m, -0.58, z - 0.05, 0.58, z + 0.05, k * 0.17, k * 0.17 + 0.1, 0x8d6c45, LAYER.planks);
      block(m, -0.6, -0.5, 0.6, 0.5, k * 0.17 + 0.1, k * 0.17 + 0.14, 0xab8559, LAYER.planks);
    }
  },
  barrel: (m) => {
    lathe(m, 0, 0, [[0.29, 0], [0.31, 0.02], [0.3, 0.3], [0.32, 0.32], [0.3, 0.34], [0.3, 0.6], [0.32, 0.62], [0.3, 0.64], [0.3, 0.92], [0.31, 0.95], [0.28, 0.95], [0.27, 0.91], [0, 0.91]], 11, 0x2f6472, LAYER.metal);
  },
  table: (m) => {
    column(m, 0, 0, 0, 0.7, 0.04, 0.04, 5, IRON, LAYER.metal, false);
    column(m, 0, 0, 0.7, 0.74, 0.38, 0.38, 10, 0xe6e0d2, LAYER.paint);
    for (const a of [0.4, 2.5, 4.6]) {
      const [x, z] = [Math.cos(a) * 0.72, Math.sin(a) * 0.72];
      block(m, x - 0.19, z - 0.19, x + 0.19, z + 0.19, 0.4, 0.44, 0x9c7a50, LAYER.planks, true);
      block(m, x * 1.25 - 0.17, z * 1.25 - 0.04, x * 1.25 + 0.17, z * 1.25 + 0.04, 0.44, 0.85, 0x9c7a50, LAYER.planks);
      for (const [q, r] of [[-0.15, -0.15], [0.15, 0.15]]) block(m, x + q - 0.02, z + r - 0.02, x + q + 0.02, z + r + 0.02, 0, 0.4, IRON, LAYER.metal);
    }
    column(m, 0, 0, 0.74, 2.3, 0.025, 0.025, 5, 0xd8d2c2, LAYER.metal, false);
    m.tinted(1);
    lathe(m, 0, 0, [[1.3, 2.1], [0, 2.62]], 8, 0xffffff, LAYER.paint);
  },
  planter: (m) => {
    block(m, -0.62, -0.62, 0.62, 0.62, 0, 0.6, 0x8f8a7f, LAYER.concrete, false, 0x4a3a28, LAYER.dirt);
    m.tinted(2).blob(0, 0.95, 0, 0.62, 0.55, 0.62, 6, 0x5d7a45, 7, 4);
  },
  dumpster: (m) => {
    block(m, -0.9, -0.55, 0.9, 0.55, 0.15, 1.15, 0x3c5a45, LAYER.metal, true);
    block(m, -0.94, -0.6, 0.94, 0.6, 1.15, 1.25, 0x24332a, LAYER.metal);
  },
  kiosk: (m) => {
    column(m, 0, 0, 0, 0.8, 1.35, 1.35, 8, 0x1f4a42, LAYER.paint, false);
    column(m, 0, 0, 0.8, 2.15, 1.3, 1.3, 8, 0x6b5a30, LAYER.light, false);
    column(m, 0, 0, 2.15, 2.5, 1.55, 1.55, 8, 0x1f4a42, LAYER.paint, false);
    lathe(m, 0, 0, [[1.75, 2.5], [0.9, 3.05], [0.35, 3.25], [0.2, 3.7], [0, 3.8]], 8, 0x2d6358, LAYER.metal);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      block(m, Math.cos(a) * 1.32 - 0.05, Math.sin(a) * 1.32 - 0.05, Math.cos(a) * 1.32 + 0.05, Math.sin(a) * 1.32 + 0.05, 0, 2.2, 0x1f4a42, LAYER.paint);
    }
  },
  shelter: (m) => {
    block(m, -2.1, -0.8, 2.1, 0.75, 2.35, 2.45, 0x2b3a3f, LAYER.metal, true);
    sheet(m, -2, -0.72, 2, -0.72, 0.15, 0.15, 2.3, 2.3, 0x7d9aa0, LAYER.glass);
    for (const x of [-2, 2]) for (const z of [-0.72, 0.6]) block(m, x - 0.05, z - 0.05, x + 0.05, z + 0.05, 0, 2.35, 0x2b3a3f, LAYER.metal);
    block(m, -1.3, -0.55, 1.3, -0.15, 0.42, 0.48, WOOD, LAYER.planks, true);
    block(m, 1.96, -0.6, 2.04, 0.4, 0.4, 2.1, 0xb9d6dc, LAYER.light);
    block(m, -2, -0.72, 2, -0.6, 2.24, 2.3, 0xfff0d2, LAYER.light, true);
  },
  mailbox: (m) => {
    block(m, -0.26, -0.2, 0.26, 0.2, 0.25, 1.25, 0xd0a02c, LAYER.paint, true);
    block(m, -0.2, -0.15, 0.2, 0.15, 0, 0.25, 0x3a3f41, LAYER.metal);
    block(m, -0.18, 0.2, 0.18, 0.21, 0.98, 1.04, 0x1c1c1c, LAYER.paint);
  },
  cabinet: (m) => {
    block(m, -0.4, -0.2, 0.4, 0.2, 0, 1.25, 0x7f8a83, LAYER.metal);
  },
  signal: (m) => {
    column(m, 0, 0, 0, 3.3, 0.06, 0.05, 6, 0x2f3a3a, LAYER.metal);
    block(m, -0.16, 0.02, 0.16, 0.26, 2.45, 3.4, 0x1a1e1f, LAYER.paint, true);
    for (const y of [2.62, 2.92, 3.22]) {
      m.wall(-0.1, 0.27, 0.1, 0.27, y - 0.1, y - 0.1, y + 0.1, y + 0.1, 0x0c0e0f, LAYER.glass);
      block(m, -0.13, 0.26, 0.13, 0.4, y + 0.11, y + 0.13, 0x1a1e1f, LAYER.paint, true);
    }
  },
  sign: (m) => {
    column(m, 0, 0, 0, 2.5, 0.035, 0.035, 6, 0x9aa0a2, LAYER.metal);
    block(m, -0.4, -0.01, 0.4, 0.03, 1.65, 2.45, 0x5b6062, LAYER.metal, true);
  },
  stall: (m) => {
    for (const x of [-1.3, 1.3]) for (const z of [-0.85, 0.85]) block(m, x - 0.04, z - 0.04, x + 0.04, z + 0.04, 0, 2.2, WOOD, LAYER.planks);
    block(m, -1.4, -0.7, 1.4, 0.5, 0.75, 0.83, 0x9c7a50, LAYER.planks, true);
    block(m, -1.36, 0.42, 1.36, 0.48, 0.1, 0.75, 0x8a6a45, LAYER.planks);
    const goods = [0xc2502c, 0xd9a441, 0x6d8a45, 0x9c2f3a, 0xe0c27a, 0x4f7a4a];
    for (let i = 0; i < 6; i++) block(m, -1.32 + i * 0.45, -0.5, -0.94 + i * 0.45, 0.42, 0.83, 0.96 + (i % 3) * 0.05, goods[i], LAYER.hedge);
    m.tinted(1);
    m.face(-1.55, 2.05, 1.15, 1.55, 2.05, 1.15, 1.55, 2.6, 0, -1.55, 2.6, 0, 0xffffff, LAYER.paint);
    m.face(1.55, 2.05, -1.15, -1.55, 2.05, -1.15, -1.55, 2.6, 0, 1.55, 2.6, 0, 0xffffff, LAYER.paint);
    m.face(1.55, 2.04, 1.15, -1.55, 2.04, 1.15, -1.55, 2.59, 0, 1.55, 2.59, 0, 0xffffff, LAYER.paint);
    m.face(-1.55, 2.04, -1.15, 1.55, 2.04, -1.15, 1.55, 2.59, 0, -1.55, 2.59, 0, 0xffffff, LAYER.paint);
    m.tinted(0);
    for (let i = 0; i < 5; i++) block(m, -1.55 + i * 0.62, 1.14, -1.24 + i * 0.62, 1.17, 1.84, 2.05, 0xf2ece0, LAYER.paint, true);
  },
  spool: (m) => {
    for (const x of [-0.4, 0.34]) m.tube([x, 0.6, 0, x + 0.08, 0.6, 0], 0.6, 14, 0x96744a, LAYER.planks, 0.6, true);
    m.tube([-0.34, 0.6, 0, 0.36, 0.6, 0], 0.36, 12, 0x22282b, LAYER.corrugated);
  },
  pump: (m) => {
    block(m, -0.42, -0.62, 0.42, 0.62, 0, 0.16, 0xb8b2a4, LAYER.concrete);
    block(m, -0.3, -0.45, 0.3, 0.45, 0.16, 1.65, 0xe8e4da, LAYER.paint);
    block(m, -0.31, -0.46, 0.31, 0.46, 1.25, 1.65, 0x1f8a9c, LAYER.paint);
    for (const s of [-1, 1]) {
      if (s < 0) m.wall(-0.31, 0.28, -0.31, -0.28, 0.85, 0.85, 1.15, 1.15, 0xbfe6ea, LAYER.light);
      else m.wall(0.31, -0.28, 0.31, 0.28, 0.85, 0.85, 1.15, 1.15, 0xbfe6ea, LAYER.light);
    }
  },
  bikeRack: (m) => {
    for (const x of [-0.9, -0.3, 0.3, 0.9]) m.tube([x, 0, -0.25, x, 0.7, -0.2, x, 0.7, 0.2, x, 0, 0.25], 0.025, 5, 0x9aa0a2, LAYER.metal);
    beam(m, -1.1, 0.06, 0, 1.1, 0.06, 0, 0.03, 0x9aa0a2, LAYER.metal);
  },
  rock: (m) => {
    m.tinted(0).blob(0, 0.2, 0, 1, 0.7, 0.9, 12, 0x8f877a, 6, 3);
  },
  boat: (m) => {
    const hull = [[-0.85, 1.6], [-0.95, 0], [-0.7, -1.9], [0.7, -1.9], [0.95, 0], [0.85, 1.6], [0, 2.6]];
    m.tinted(1);
    for (let i = 0; i < hull.length; i++) {
      const [ax, az] = hull[i];
      const [bx, bz] = hull[(i + 1) % hull.length];
      m.face(ax, 0.75, az, bx, 0.75, bz, bx * 0.55, 0.1, bz * 0.85, ax * 0.55, 0.1, az * 0.85, 0xffffff, LAYER.paint);
      m.face(bx, 0.75, bz, ax, 0.75, az, ax * 0.55, 0.1, az * 0.85, bx * 0.55, 0.1, bz * 0.85, 0xffffff, LAYER.paint);
    }
    m.tinted(0);
    for (const z of [-1, 0.4]) block(m, -0.8, z - 0.12, 0.8, z + 0.12, 0.5, 0.56, WOOD, LAYER.planks, true);
  },
  bollardQuay: (m) => {
    lathe(m, 0, 0, [[0.24, 0], [0.17, 0.12], [0.16, 0.38], [0.28, 0.46], [0.26, 0.58], [0, 0.62]], 10, 0x2d3236, LAYER.metal);
  },
  pipe: (m) => {
    m.tube([-1.5, 0.55, 0, 1.5, 0.55, 0], 0.55, 12, 0xa5a199, LAYER.concrete);
  },
  umbrella: (m) => {
    column(m, 0, 0, 0, 2, 0.025, 0.025, 5, 0xe6e0d2, LAYER.paint, false);
    m.tinted(1);
    lathe(m, 0, 0, [[1.25, 1.75], [0.7, 2.08], [0, 2.22]], 9, 0xffffff, LAYER.paint);
    m.tinted(0);
    block(m, 0.5, -0.9, 1.1, 0.9, 0.02, 0.06, 0xe8e2d2, LAYER.paint);
  },
  lampStreet: (m) => lampPost(m, 'street'),
  lampBoulevard: (m) => lampPost(m, 'boulevard'),
  lampPort: (m) => lampPost(m, 'port'),
  lantern: (m) => {
    const s = LAMPS.lantern;
    m.tube([0, s.height + 0.1, 0, 0, s.height + 0.42, 0.25, 0, s.height + 0.36, s.arm], 0.03, 5, IRON, LAYER.metal);
    block(m, -0.05, -0.02, 0.05, 0.03, s.height - 0.15, s.height + 0.4, IRON, LAYER.metal, true);
    column(m, 0, s.arm, s.height - 0.2, s.height + 0.1, 0.09, 0.15, 6, s.color, LAYER.light, false);
    lathe(m, 0, s.arm, [[0.19, s.height + 0.1], [0.05, s.height + 0.28], [0, s.height + 0.34]], 6, IRON, LAYER.metal);
  },
};

/** Arbres vus de loin : même silhouette, trois fois moins de triangles. Servent aussi aux ombres. */
const COARSE: Partial<Record<PropKind, (m: PropModel) => void>> = {
  forest: (m) => {
    m.tinted(1).blob(0.9, 3.1, 0.5, 3.4, 3.7, 3, 3, 0xffffff, 6, 3);
  },
  tree: (m) => {
    m.tube([0, 0, 0, 0.12, 3.6, 0.06], 0.17, 3, 0x5e4d3b, LAYER.plain, 0.12);
    m.tinted(2);
    m.blob(0.1, 5.1, 0, 2.1, 1.9, 2.1, 3, GREEN, 6, 3);
    m.blob(1.2, 4.3, 0.6, 1.35, 1.1, 1.3, 7, 0x4b6433, 5, 2);
    m.blob(-1.15, 4.4, -0.5, 1.4, 1.2, 1.35, 9, 0x5f7a41, 5, 2);
  },
  treeSmall: (m) => {
    m.tube([0, 0, 0, 0.03, 1.9, 0], 0.1, 3, 0x5e4d3b, LAYER.plain, 0.08);
    m.tinted(2).blob(0.1, 2.95, 0.05, 1.45, 1.4, 1.42, 5, 0x617a3f, 6, 3);
  },
  pine: (m) => {
    m.tube([0, 0, 0, 0.25, 3, 0.1, 0.1, 6.2, 0], 0.18, 3, 0x6d4c37, LAYER.plain, 0.1);
    m.tinted(2);
    m.blob(0.1, 6.8, 0, 2.5, 0.85, 2.4, 4, 0x3f5a35, 6, 3);
    m.blob(0.1, 6.05, 0, 2.3, 0.6, 1.9, 6, 0x37502f, 6, 2);
  },
};

/** Petit mobilier : inutile à dessiner de loin. */
const NEAR_ONLY: ReadonlySet<PropKind> = new Set<PropKind>([
  'bush', 'bench', 'bin', 'hydrant', 'meter', 'cone', 'barrier', 'crate', 'pallet', 'barrel', 'table', 'planter', 'mailbox', 'cabinet', 'spool',
  'pump', 'bikeRack', 'rock', 'bollardQuay', 'dumpster',
]);

const cache = new Map<string, PropModel>();

function cached(key: string, build: (m: PropModel) => void): PropModel {
  let m = cache.get(key);
  if (!m) {
    m = new PropModel();
    build(m);
    cache.set(key, m);
  }
  return m;
}

/** Objet fusionné dans un secteur : sa plage de sommets permet de l'effacer quand il casse. */
export interface PropRange {
  mesh: SurfaceMesh;
  start: number;
  count: number;
}

/** Ajoute un modèle placé dans un maillage de la ville, avec sa version simplifiée s'il en a une. */
export function appendProp(target: SurfaceMesh, p: PropPlacement): PropRange {
  const start = target.count;
  const coarse = COARSE[p.kind];
  place(target, coarse ? target.lush : NEAR_ONLY.has(p.kind) ? target.fine : target.indices, cached(p.kind, BUILD[p.kind]), p);
  if (coarse) place(target, target.coarse, cached(`${p.kind}*`, coarse), p);
  return { mesh: target, start, count: target.count - start };
}

function place(target: SurfaceMesh, list: number[], model: PropModel, p: PropPlacement): void {
  const start = target.count;
  const c = Math.cos(p.yaw);
  const s = Math.sin(p.yaw);
  const { positions: P, normals: N, uvs: U, tints: T, mode: M, indices: I } = model;
  const [r, g, b] = [(p.tint >> 16) & 255, (p.tint >> 8) & 255, p.tint & 255];
  for (let i = 0; i < model.count; i++) {
    const x = P[i * 3] * p.scale;
    const z = P[i * 3 + 2] * p.scale;
    target.positions.push(p.x + x * c + z * s, p.y + P[i * 3 + 1] * p.scale, p.z - x * s + z * c);
    const nx = N[i * 3];
    const nz = N[i * 3 + 2];
    target.normals.push(nx * c + nz * s, N[i * 3 + 1], -nx * s + nz * c);
    target.uvs.push(U[i * 2], U[i * 2 + 1]);
    const k = M[i];
    const [tr, tg, tb] = [T[i * 4], T[i * 4 + 1], T[i * 4 + 2]];
    if (k === 0) target.tints.push(tr, tg, tb, T[i * 4 + 3]);
    else target.tints.push((tr * r) / 255, (tg * g) / 255, (tb * b) / 255, T[i * 4 + 3]);
  }
  for (const i of I) list.push(start + i);
}
