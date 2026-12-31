import { hash2 } from '../core/rng';
import type { FrontKind } from '../config/targets';
import { BLACK, BRASS, DARK, DIGITS, display, doors, pane, PANE, shed, STEEL, type FrontKit } from './frontKit';
import { bank, cellar, cinema, hangar, museum, palace, showroom } from './frontsAround';
import { LAYER } from './mesh';

const { paint, metal, glass, lamp, light, plain, stone, planks, corrugated, railing, concrete, gravel } = LAYER;

/** Bijoutier ou horloger : vitrines à bustes, stores, horloge en potence. */
function jeweller(name: string, wall: number, cloth: number) {
  return ({ r, sign, solid, lamp: glow }: FrontKit): void => {
    const D = 0.62;
    for (const s of [-1, 1]) {
      const [lo, hi] = s < 0 ? [-5.6, -1.2] : [1.2, 5.6];
      r.box(lo, hi, -D, 0, 0, 0.52, wall, stone);
      r.box(lo - 0.03, hi + 0.03, -D - 0.03, 0, 0.5, 0.55, BRASS, metal);
      for (const [a, w] of [[s * 5.32, 0.28], [s * 1.46, 0.26]]) r.box(a - w, a + w, -D, 0, 0.52, 3.15, wall, paint);
      const [v0, v1] = s < 0 ? [-5.04, -1.72] : [1.72, 5.04];
      display(r, v0, v1, 0.52, 3.15, -0.06, 0x4a3a26);
      r.box(v0, v1, -0.5, -0.06, 0.52, 0.86, 0x4a1420, plain);
      r.box(v0, v1, -0.3, -0.06, 0.86, 1.18, 0x5a1826, plain);
      // Bustes à collier, écrins, montres.
      for (let i = 0; i < 4; i++) {
        const a = v0 + 0.42 + i * 0.83;
        r.turned(a, -0.19, [[0.1, 1.18], [0.05, 1.27], [0.1, 1.42], [0.04, 1.55], [0.05, 1.62], [0, 1.64]], 8, 0x1a1418, plain);
        r.turned(a, -0.19, [[0.115, 1.36], [0.1, 1.42]], 8, 0xe9c777, metal);
        r.box(a - 0.09, a + 0.09, -0.46, -0.34, 0.86, 0.95, i % 2 ? 0xd9d3c4 : 0x1d3b4c, plain);
        r.box(a - 0.03, a + 0.03, -0.43, -0.37, 0.95, 0.99, i % 2 ? 0x9fe8f4 : 0xf2d27a, lamp);
      }
      shed(r, v0 - 0.12, v1 + 0.12, -D, 3.1, 0.95, 0.42, cloth, 0x0e1013);
    }
    doors(r, 0, 1.2, -0.22, 2.75, BRASS, PANE);
    r.box(-1.2, 1.2, -0.3, 0, 2.75, 3.15, wall, paint);
    r.box(-1, 1, -0.32, -0.3, 2.84, 3.04, 0x7a5c34, lamp);
    // Bandeau, filets de laiton, corniche.
    r.box(-5.7, 5.7, -D - 0.08, 0, 3.15, 4.08, wall, paint, true);
    for (const h of [3.13, 4.06]) r.box(-5.74, 5.74, -D - 0.12, 0, h, h + 0.05, BRASS, metal, true);
    sign(name, 0, -D - 0.1, 3.62, 6.6, 0.66);
    // Horloge en potence, lisible des deux côtés de la rue.
    r.tube([[5.35, 4.3, 0], [5.35, 4.3, -1.75]], 0.045, 6, DARK, metal);
    r.tube([[5.35, 3.95, 0], [5.35, 4.3, -1.1]], 0.03, 5, DARK, metal);
    r.tube([[5.25, 3.86, -1.75], [5.45, 3.86, -1.75]], 0.44, 20, BRASS, metal, true);
    r.tube([[5.235, 3.86, -1.75], [5.465, 3.86, -1.75]], 0.37, 20, 0x8a8068, lamp, true);
    for (const a of [5.225, 5.475]) {
      r.box(a - 0.005, a + 0.005, -1.77, -1.73, 3.84, 4.14, BLACK, plain, true);
      r.box(a - 0.005, a + 0.005, -1.95, -1.75, 3.845, 3.875, BLACK, plain, true);
    }
    solid(-5.6, -1.2, -D, 0, 0, 4);
    solid(1.2, 5.6, -D, 0, 0, 4);
    glow(0, -1.4, 3, 0xffd9a0, 8, 0.8);
  };
}

function exchange({ r, sign, solid, lamp: glow }: FrontKit): void {
  const D = 0.45;
  const teal = 0x0e3a44;
  r.box(-4.8, 0.55, -D, 0, 0, 0.7, 0x2b3338, stone);
  r.box(2.95, 4.8, -D, 0, 0, 0.7, 0x2b3338, stone);
  for (const a of [-4.65, 0.5, 2.95, 4.65]) r.box(a - 0.16, a + 0.16, -D, 0, 0, 3.05, STEEL, metal);
  // Tableau des cours : drapeaux à gauche, chiffres ambre et cyan.
  r.box(-4.45, 0.3, -0.36, 0, 0.7, 3.05, 0x0b0e11, plain);
  for (let i = 0; i < 6; i++) {
    const h = 2.62 - i * 0.33;
    const flag = [0x8c2f2a, 0x2f5a86, 0x2f6a44, 0xb08a35, 0x6a3a6a, 0x9aa3a8][i];
    r.box(-4.2, -3.86, -0.38, -0.36, h, h + 0.2, flag, plain, true);
    r.box(-4.09, -3.97, -0.385, -0.36, h, h + 0.2, 0xe6e2d8, plain, true);
    for (const [from, tint] of [[-3.3, 0x6a4412], [-1.4, 0x1c5662]] as const) {
      for (let k = 0; k < 5; k++) {
        const a = from + k * 0.27 + (k > 1 ? 0.09 : 0);
        const on = DIGITS[Math.floor(hash2(i, k, tint & 255) * DIGITS.length)];
        for (let q = 0; q < 3; q++) if (on & (1 << q)) r.box(a, a + 0.14, -0.38, -0.36, h + q * 0.085, h + q * 0.085 + 0.028, tint, lamp, true);
        for (let q = 0; q < 4; q++) if (on & (8 << q)) r.box(a + (q & 1) * 0.12, a + (q & 1) * 0.12 + 0.028, -0.38, -0.36, h + (q >> 1) * 0.09, h + (q >> 1) * 0.09 + 0.1, tint, lamp, true);
      }
    }
  }
  doors(r, 1.72, 1.05, -0.2, 2.7, STEEL, PANE);
  r.box(0.6, 2.85, -0.3, 0, 2.7, 3.05, teal, paint);
  // Distributeur de billets.
  r.box(3.2, 4.45, -0.4, 0, 0.7, 3.05, 0x1a4a58, paint);
  r.box(3.42, 4.22, -0.43, -0.4, 1.35, 1.95, 0x0b0e11, plain);
  r.box(3.5, 4.14, -0.44, -0.43, 1.42, 1.88, 0x1d5a6a, lamp, true);
  r.box(3.42, 4.22, -0.5, -0.4, 1.05, 1.16, STEEL, metal, true);
  r.box(3.3, 4.35, -0.62, -0.4, 2.2, 2.26, STEEL, metal, true);
  r.box(3.4, 4.25, -0.6, -0.42, 2.17, 2.2, 0x6a7a80, lamp, true);
  // Bandeau et filet lumineux.
  r.box(-4.9, 4.9, -D - 0.12, 0, 3.05, 3.95, teal, paint, true);
  r.box(-4.92, 4.92, -D - 0.16, -D - 0.1, 3.03, 3.09, 0x2a8a9c, lamp, true);
  r.box(-4.9, 4.9, -0.16, 0, 3.95, 4.75, 0x141c20, paint);
  sign('BUREAU DE CHANGE', 0, -D - 0.14, 3.52, 6.6, 0.64);
  solid(-4.8, 0.6, -D, 0, 0, 3.9);
  solid(2.85, 4.8, -D, 0, 0, 3.9);
  glow(1.7, -1.3, 2.9, 0xbfeaf2, 8, 0.75);
}

function gallery({ r, sign, solid, lamp: glow }: FrontKit): void {
  const D = 0.3;
  const white = 0xe9e4d8;
  for (const [a0, a1] of [[-4.7, -4.35], [-1.2, -0.9], [0.9, 1.2], [4.35, 4.7]]) r.box(a0, a1, -D, 0, 0, 2.95, white, paint);
  for (const [a0, a1] of [[-4.35, -1.2], [1.2, 4.35]]) {
    r.box(a0, a1, -D, 0, 0, 0.4, 0xd6d0c2, stone);
    display(r, a0, a1, 0.4, 2.95, -0.05, 0x575349);
    r.box(a0, a1, -0.24, -0.04, 2.8, 2.95, white, paint, true);
  }
  // Tableaux abstraits, cadres sombres.
  const canvas = (a: number, w: number, h0: number, h: number, back: number, shapes: readonly (readonly [number, number, number, number, number])[]): void => {
    r.box(a - w / 2 - 0.05, a + w / 2 + 0.05, -0.12, -0.05, h0 - 0.05, h0 + h + 0.05, DARK, plain, true);
    r.box(a - w / 2, a + w / 2, -0.135, -0.12, h0, h0 + h, back, plain, true);
    for (const [x0, x1, y0, y1, tint] of shapes) r.box(a - w / 2 + w * x0, a - w / 2 + w * x1, -0.145, -0.135, h0 + h * y0, h0 + h * y1, tint, plain, true);
    r.box(a - 0.2, a + 0.2, -0.2, -0.1, h0 + h + 0.14, h0 + h + 0.18, 0x9a8a68, lamp, true);
  };
  canvas(-3.45, 1.25, 0.85, 1.5, 0x9fb8bd, [[0, 1, 0, 0.36, 0x22505c], [0.55, 0.8, 0.36, 0.72, 0xe2b04a], [0.1, 0.42, 0.28, 0.5, 0xc5512f]]);
  canvas(-1.95, 0.9, 1.05, 1.1, 0xd9cfb4, [[0.12, 0.5, 0.1, 0.9, 0x1e242a], [0.6, 0.88, 0.42, 0.7, 0xa8332a]]);
  canvas(2.75, 2.1, 0.95, 1.35, 0x223844, [[0.06, 0.4, 0.14, 0.86, 0xd8a24a], [0.46, 0.6, 0.14, 0.86, 0xcfd6d2], [0.66, 0.94, 0.5, 0.86, 0x8f2f28], [0.66, 0.94, 0.14, 0.42, 0x4f8894]]);
  doors(r, 0, 0.9, -0.12, 2.6, 0x9a9488, PANE);
  r.box(-0.9, 0.9, -0.2, 0, 2.6, 2.95, white, paint);
  r.box(-4.78, 4.78, -D - 0.06, 0, 2.95, 3.72, white, paint, true);
  r.box(-4.82, 4.82, -D - 0.1, 0, 3.68, 3.76, 0xc9c2b2, paint, true);
  sign('GALERIE VAUCLAIR', 0, -D - 0.08, 3.32, 5.6, 0.54);
  solid(-4.7, 4.7, -D, 0, 0, 3.6);
  glow(0, -1, 2.8, 0xfff0d6, 7, 0.75);
}

function casino({ r, sign, solid, lamp: glow }: FrontKit): void {
  const red = 0x631723;
  const gold = 0xd0a24c;
  r.box(-7, 7, -0.4, 0, 0, 4.9, red, paint);
  for (const a of [-6.8, -4.2, -2.75, 2.75, 4.2, 6.8]) r.box(a - 0.16, a + 0.16, -0.55, -0.4, 0, 4.9, gold, metal);
  r.box(-2.6, 2.6, -0.42, -0.4, 0, 3.1, 0x5c4222, lamp);
  for (const a of [-1.72, 0, 1.72]) doors(r, a, 0.82, -0.5, 2.8, gold, PANE);
  // Affiches de spectacle encadrées d'ampoules.
  for (const a of [-5.5, 5.5]) {
    r.box(a - 1.02, a + 1.02, -0.46, -0.4, 0.7, 3.2, gold, metal, true);
    r.box(a - 0.92, a + 0.92, -0.48, -0.46, 0.8, 3.1, a < 0 ? 0x1b3e50 : 0x2d2140, plain, true);
    r.box(a - 0.62, a + 0.62, -0.49, -0.48, 1.05, 1.5, 0xe2b04a, plain, true);
    r.box(a - 0.3, a + 0.3, -0.49, -0.48, 1.7, 2.7, a < 0 ? 0xc5512f : 0xd9cfb4, plain, true);
    for (let k = 0; k < 6; k++) for (const s of [-1, 1]) r.box(a + s * 0.97 - 0.04, a + s * 0.97 + 0.04, -0.52, -0.46, 0.9 + k * 0.42, 0.98 + k * 0.42, 0x8a6a34, lamp, true);
  }
  // Marquise : plafond lumineux, ampoules sur trois côtés, colonnes dorées.
  r.box(-4.7, 4.7, -3.3, -0.4, 3.55, 4.55, red, paint, true);
  r.box(-4.4, 4.4, -3.05, -0.55, 3.52, 3.55, 0x5a4526, lamp, true);
  for (const h of [3.55, 4.5]) r.box(-4.75, 4.75, -3.35, -0.4, h, h + 0.07, gold, metal, true);
  for (let k = 0; k <= 20; k++) for (const h of [3.66, 4.42]) r.box(-4.6 + k * 0.46 - 0.045, -4.6 + k * 0.46 + 0.045, -3.42, -3.33, h - 0.045, h + 0.045, k % 2 ? 0x8a6a34 : 0x9a8a5c, lamp, true);
  for (let k = 0; k <= 5; k++) for (const s of [-1, 1]) r.box(s * 4.74 - 0.06, s * 4.74 + 0.06, -3.1 + k * 0.5, -3.02 + k * 0.5, 3.62, 3.7, 0x8a6a34, lamp, true);
  sign('CASINO DU MÔLE', 0, -3.33, 4.04, 7.4, 0.62);
  sign('CASINO DU MÔLE', -4.72, -1.85, 4.04, 2.7, 0.5, -1);
  sign('CASINO DU MÔLE', 4.72, -1.85, 4.04, 2.7, 0.5, 1);
  for (const a of [-4.35, 4.35]) {
    r.turned(a, -2.95, [[0.24, 0], [0.24, 0.18], [0.14, 0.26], [0.12, 3.3], [0.22, 3.55]], 12, gold, metal);
    solid(a - 0.18, a + 0.18, -3.13, -2.77, 0, 3.5);
  }
  r.box(-1.5, 1.5, -4.7, -0.5, 0, 0.012, 0x7c1622, plain);
  for (const a of [-1.55, 1.5]) r.box(a, a + 0.05, -4.7, -0.5, 0, 0.016, gold, plain);
  solid(-7, 7, -0.55, 0, 0, 4.9);
  glow(0, -2.6, 3.4, 0xffd08a, 11, 1);
}

function auction({ r, sign, solid, lamp: glow }: FrontKit): void {
  const pale = 0xcdc5b4;
  r.box(-6.1, 6.1, -1.55, 0, 0, 0.14, pale, stone);
  r.box(-5.8, 5.8, -1.25, 0, 0.14, 0.28, pale, stone);
  r.box(-6, 6, -0.18, 0, 0.28, 4.35, pale, stone);
  for (const a of [-5.1, -1.85, 1.85, 5.1]) {
    r.box(a - 0.42, a + 0.42, -1.3, -0.46, 0.28, 0.46, pale, concrete);
    r.turned(a, -0.88, [[0.36, 0.46], [0.36, 0.56], [0.29, 0.64], [0.25, 3.95], [0.3, 4.05], [0.4, 4.18]], 14, 0xd8d1c1, concrete);
    r.box(a - 0.42, a + 0.42, -1.3, -0.46, 4.18, 4.35, pale, concrete, true);
    solid(a - 0.36, a + 0.36, -1.24, -0.52, 0, 4.3);
  }
  // Portes de bois, vitrines aux vases, bannières.
  r.box(-1.15, 1.15, -0.26, -0.18, 0.28, 3.4, 0x4a2e1a, planks);
  r.box(-0.02, 0.02, -0.28, -0.26, 0.28, 3.4, 0x1d120a, plain);
  for (const s of [-1, 1]) for (const [h0, h1] of [[0.5, 1.5], [1.7, 3.2]]) r.box(s * 0.58 - 0.4, s * 0.58 + 0.4, -0.3, -0.26, h0, h1, 0x5c3a22, plain, true);
  for (const a of [-0.14, 0.1]) r.box(a, a + 0.04, -0.36, -0.3, 1.45, 1.75, BRASS, metal, true);
  for (const s of [-1, 1]) {
    r.box(s * 3.48 - 1, s * 3.48 + 1, -0.26, -0.18, 0.95, 3.15, DARK, metal, true);
    display(r, s * 3.48 - 0.9, s * 3.48 + 0.9, 1.05, 3.05, -0.28, 0x4d3c26);
    r.turned(s * 3.48 - 0.45, -0.42, [[0.1, 1.05], [0.17, 1.3], [0.2, 1.55], [0.08, 1.85], [0.12, 1.95]], 10, s < 0 ? 0x2f5f8a : 0x7a2f28, paint);
    r.turned(s * 3.48 + 0.4, -0.42, [[0.14, 1.05], [0.05, 1.2], [0.04, 1.75], [0.12, 1.8], [0.04, 2.05], [0, 2.1]], 8, BRASS, metal);
    r.box(s * 5.62 - 0.02, s * 5.62 + 0.36 * s + 0.02, -0.24, -0.18, 1.2, 3.9, 0x6a1f28, plain, true);
  }
  // Entablement et fronton.
  r.box(-6.05, 6.05, -1.35, 0, 4.35, 5.25, pale, stone, true);
  r.box(-6.25, 6.25, -1.5, 0, 5.2, 5.36, 0xdcd5c5, concrete, true);
  sign('HÔTEL DES VENTES', 0, -1.37, 4.78, 6.4, 0.6);
  const top = 6.75;
  const v = [[-6.15, 5.36], [6.15, 5.36], [0, top]].map(([a, h]) => {
    const [x, z] = r.at(a, -1.35);
    const [ox, oz] = r.at(0, 0);
    const [px, pz] = r.at(0, -1);
    return r.m.vertex(x, r.y + h, z, px - ox, 0, pz - oz, a, h, pale, stone);
  });
  r.m.triangle(v[0], v[1], v[2]);
  pane(r, [-6.3, 5.34, -1.5], [0, top + 0.06, -1.5], [0, top + 0.06, 0], [-6.3, 5.34, 0], 0x5d6468, metal);
  pane(r, [0, top + 0.06, -1.5], [6.3, 5.34, -1.5], [6.3, 5.34, 0], [0, top + 0.06, 0], 0x5d6468, metal);
  solid(-6, 6, -0.3, 0, 0, 5.2);
  glow(0, -1.5, 4.1, 0xffdca8, 9, 0.8);
}

/** Quai de chargement : auvent profond, caisses, porte ouverte sur un intérieur éclairé. */
function warehouse(name: string, wall: number, sheet: number) {
  return ({ r, sign, solid, lamp: glow }: FrontKit): void => {
    const D = 2.8;
    for (const s of [-1, 1]) {
      const [lo, hi] = s < 0 ? [-6.6, -6.3] : [6.3, 6.6];
      r.box(lo, hi, -D, 0, -0.4, 4.7, sheet, corrugated);
      // Bandes de sécurité sur les montants.
      for (let k = 0; k < 7; k++) r.box(lo - 0.03, hi + 0.03, -D - 0.05, -D, k * 0.36, k * 0.36 + 0.36, k % 2 ? 0x17191b : 0xd9a52c, paint);
      solid(lo, hi, -D, 0, 0, 4.7);
    }
    r.box(-6.9, 6.9, -D - 0.55, 0, 4.7, 4.9, 0x59626a, metal, true);
    r.box(-6.3, 6.3, -D - 0.02, -D + 0.16, 3.95, 4.7, wall, paint, true);
    sign(name, 0, -D - 0.05, 4.33, 5.8, 0.6);
    // Porte ouverte : fond sombre, étagères et néons.
    r.box(-6.3, 6.3, -0.05, 0, 0, 3.95, 0x101417, plain);
    r.box(-6.3, 6.3, -0.09, -0.05, 3.3, 3.42, 0x7e8a8e, lamp, true);
    for (const h of [1.25, 2.45]) r.box(-5.6, -2, -0.55, -0.05, h, h + 0.07, 0x4a6570, metal, true);
    for (const h of [1.25, 2.45]) r.box(2, 5.6, -0.55, -0.05, h, h + 0.07, 0x4a6570, metal, true);
    let i = 0;
    for (const s of [-1, 1]) {
      for (const h of [0, 1.32, 2.52]) {
        for (let a = 2.2; a < 5.3; i++) {
          const w = 0.45 + hash2(i, 1, 14) * 0.5;
          const t = 0.35 + hash2(i, 2, 14) * 0.45;
          r.box(s * a, s * (a + w), -0.5, -0.12, h, h + t, [0x9a7548, 0x7c5c38, 0x4f6a74, 0xa88a5c][i % 4], i % 4 === 2 ? paint : planks);
          a += w + 0.12;
        }
      }
      // Caisses empilées devant, de part et d'autre du passage.
      for (const [a, b, h, w] of [[5.45, -1.1, 0, 1.15], [5.5, -1.15, 1.15, 0.95], [4.2, -0.95, 0, 0.95], [5.4, -2.15, 0, 0.8]] as const) {
        r.box(s * a - w / 2, s * a + w / 2, b - w / 2, b + w / 2, h, h + w, s < 0 ? 0x96724a : 0x86653e, planks);
        for (const k of [0.04, w - 0.12]) r.box(s * a - w / 2 - 0.02, s * a + w / 2 + 0.02, b - w / 2 - 0.02, b + w / 2 + 0.02, h + k, h + k + 0.08, 0x6d4f30, planks);
      }
      solid(s < 0 ? -6.3 : 3.7, s < 0 ? -3.7 : 6.3, -2.6, 0, 0, 1.2, true);
      r.box(s * 3 - 1.1, s * 3 + 1.1, -1.75, -1.55, 4.55, 4.6, 0xa6b4b8, lamp, true);
    }
    for (const a of [-1.75, 1.7]) r.box(a, a + 0.08, -D, -0.1, 0, 0.012, 0xd9a52c, paint);
    glow(0, -2.2, 4.4, 0xdfeef4, 10, 0.95);
  };
}

/** Portail de villa : piliers à lanterne, vantaux ouverts, arche à enseigne, allée de gravier. */
function estate(name: string) {
  return ({ r, sign, solid, lamp: glow, ground }: FrontKit): void => {
    const rock = 0xb9ad97;
    const iron = 0x1d2124;
    for (const s of [-1, 1]) {
      const h = ground(s * 2.3, 0.35);
      r.box(s * 2.3 - 0.32, s * 2.3 + 0.32, 0.03, 0.67, h - 0.4, h + 2.5, rock, stone);
      r.box(s * 2.3 - 0.4, s * 2.3 + 0.4, -0.05, 0.75, h + 2.5, h + 2.64, 0xd0c6b2, concrete, true);
      r.turned(s * 2.3, 0.35, [[0.1, h + 2.64], [0.06, h + 2.74], [0.17, h + 2.82], [0.22, h + 2.98], [0.17, h + 3.14], [0, h + 3.2]], 10, 0x9a7a48, lamp);
      solid(s * 2.3 - 0.32, s * 2.3 + 0.32, 0.03, 0.67, 0, h + 2.5);
      // Murets de part et d'autre.
      const [lo, hi] = s < 0 ? [-4.6, -2.62] : [2.62, 4.6];
      const w = Math.min(ground(lo, 0.35), ground(hi, 0.35));
      const e = Math.max(ground(lo, 0.35), ground(hi, 0.35));
      r.box(lo, hi, 0.19, 0.51, w - 0.4, e + 1.35, rock, stone, false, 0xd0c6b2, concrete);
      solid(lo, hi, 0.19, 0.51, 0, e + 1.35, true);
      // Vantail rabattu vers l'intérieur.
      const [x0, z0] = r.at(s * 1.95, 0.6);
      const [x1, z1] = r.at(s * 1.75, 2.5);
      const [y0, y1] = [r.y + ground(s * 1.95, 0.6), r.y + ground(s * 1.75, 2.5)];
      r.m.wall(x0, z0, x1, z1, y0 + 0.08, y1 + 0.08, y0 + 2.1, y1 + 2.1, iron, railing);
      r.m.wall(x1, z1, x0, z0, y1 + 0.08, y0 + 0.08, y1 + 2.1, y0 + 2.1, iron, railing);
      solid(s < 0 ? -1.98 : 1.72, s < 0 ? -1.72 : 1.98, 0.6, 2.5, 0, 2.1);
    }
    const [hl, hr] = [ground(-2.3, 0.35), ground(2.3, 0.35)];
    const mid = (hl + hr) / 2;
    for (const up of [0, 0.62]) r.tube([[-2.2, hl + 2.64 + up * 0.4, 0.35], [-1.2, mid + 3.12 + up, 0.35], [0, mid + 3.3 + up, 0.35], [1.2, mid + 3.12 + up, 0.35], [2.2, hr + 2.64 + up * 0.4, 0.35]], 0.035, 6, iron, metal);
    sign(name, 0, 0.3, mid + 3.55, 2.5, 0.42);
    const drive: number[] = [];
    for (const [a, b] of [[-1.7, 0], [1.7, 0], [1.7, 5], [-1.7, 5]]) drive.push(...r.at(a, b));
    r.m.polygon(drive, (x, z) => r.y + ground(...r.local(x, z)) + 0.03, null, 0xb9a684, gravel);
    glow(0, -0.9, mid + 2.9, 0xffcf8e, 8, 0.7);
  };
}

/** Entrée de la tour : sas vitré, tambour tournant, auvent au filet cyan. */
function tower({ r, solid, lamp: glow, glazing }: FrontKit): void {
  const frame = 0x2c3336;
  r.box(-3, 3, -1.7, 0, 3.15, 3.5, frame, metal, true);
  r.box(-3.02, 3.02, -1.74, -1.68, 3.16, 3.24, 0x2f93a6, lamp, true);
  r.box(-2.7, 2.7, -1.5, -0.1, 3.12, 3.15, 0x8a8268, lamp, true);
  for (const s of [-1, 1]) {
    if (s < 0) glazing(-2.9, 0, -2.9, -1.6, 3.15);
    else glazing(2.9, -1.6, 2.9, 0, 3.15);
    glazing(s < 0 ? -2.8 : 1.3, -1.6, s < 0 ? -1.3 : 2.8, -1.6, 3.15);
    r.box(s * 2.85 - 0.1, s * 2.85 + 0.1, -1.7, -1.55, 0, 3.15, frame, metal);
    r.box(s * 1.3 - 0.06, s * 1.3 + 0.06, -1.62, -1.5, 0, 3.15, frame, metal);
    r.turned(s * 3.6, -2.4, [[0.13, 0], [0.13, 0.75], [0.09, 0.82], [0, 0.82]], 10, STEEL, metal);
    solid(s * 3.6 - 0.14, s * 3.6 + 0.14, -2.54, -2.26, 0, 0.8, true);
  }
  r.turned(0, -0.95, [[1.12, 0.05], [1.12, 2.95]], 18, 0x31474f, glass);
  for (const h of [0, 2.95]) r.turned(0, -0.95, [[1.18, h], [1.18, h + 0.18], [0, h + 0.18]], 18, frame, metal);
  for (const s of [-1, 1]) r.box(s * 1.13 - 0.05, s * 1.13 + 0.05, -1.1, -0.8, 0.05, 2.95, BRASS, metal);
  solid(-2.95, 2.95, -1.65, 0, 0, 3.4);
  glow(0, -2.4, 3, 0xdff2f6, 9, 0.8);
}

/** Fourgon blindé garé sur le trottoir, portes arrière ouvertes vers la voiture du joueur. */
function van({ r, sign, solid, lamp: glow }: FrontKit): void {
  const body = 0xd5d9d8;
  const blue = 0x1f4a72;
  const tyre = 0x17191b;
  r.box(-6.6, -0.35, -0.95, 0.95, 0.36, 0.72, DARK, plain);
  r.box(-4.75, -0.35, -1.1, 1.1, 0.7, 2.75, body, paint, true, 0xbfc5c5);
  r.box(-4.77, -0.33, -1.115, 1.115, 1.12, 1.5, blue, paint, true);
  for (const a of [-4.7, -3.3, -1.9, -0.45]) r.box(a, a + 0.06, -1.13, 1.13, 0.72, 2.78, 0xa9b0b0, metal);
  // Cabine : capot, pare-brise incliné, vitres blindées.
  r.box(-6.75, -5.9, -1, 1, 0.62, 1.38, body, paint);
  r.box(-5.9, -4.75, -1, 1, 0.62, 1.55, body, paint);
  pane(r, [-5.95, 1.38, 1], [-5.95, 1.38, -1], [-5.4, 2.3, -0.94], [-5.4, 2.3, 0.94], PANE, glass);
  r.box(-5.42, -4.75, -0.95, 0.95, 1.55, 2.32, body, paint);
  for (const s of [-1, 1]) {
    r.box(-5.32, -4.85, s * 0.96 - 0.01, s * 0.96 + 0.01, 1.6, 2.18, PANE, glass, true);
    r.box(-6.78, -6.72, s * 0.72 - 0.16, s * 0.72 + 0.16, 0.86, 1.08, 0x8f8a78, light, true);
    r.box(-0.34, -0.3, s * 0.95 - 0.09, s * 0.95 + 0.09, 0.8, 1.05, 0x6a1510, lamp, true);
    for (const a of [-5.85, -1.45]) {
      r.tube([[a, 0.42, s * 0.72], [a, 0.42, s * 1.06]], 0.42, 14, tyre, plain, true);
      r.tube([[a, 0.42, s * 1.0], [a, 0.42, s * 1.075]], 0.22, 10, STEEL, metal, true);
    }
    // Portes arrière ouvertes.
    r.box(-0.35, 0.68, s * 1.07 - 0.04, s * 1.07 + 0.04, 0.74, 2.68, body, paint, true);
  }
  r.box(-6.85, -6.7, -0.95, 0.95, 0.42, 0.66, DARK, metal, true);
  r.box(-5.1, -4.8, -0.5, 0.5, 2.32, 2.44, 0x9a4a10, lamp);
  // Intérieur : étagères, sacs et mallettes.
  r.box(-0.4, -0.33, -1.02, 1.02, 0.78, 2.66, 0x15191c, plain, true);
  r.box(-0.35, -0.31, -0.7, 0.7, 2.5, 2.58, 0x8f9a9c, lamp, true);
  for (const [b, h, w, tint] of [[-0.6, 0.8, 0.5, 0x4b5a3a], [0.1, 0.8, 0.42, 0x6d5a3c], [0.62, 0.8, 0.36, 0x30383c], [-0.35, 1.5, 0.5, 0x30383c], [0.4, 1.5, 0.44, 0x4b5a3a]] as const) r.box(-0.32, -0.12, b - w / 2, b + w / 2, h, h + 0.32, tint, plain, true);
  r.box(-0.33, 0.35, -1, 1, 0.5, 0.56, STEEL, metal, true);
  sign('FOURGONS DU LITTORAL', -2.55, -1.14, 2.1, 3.9, 0.46);
  solid(-6.8, 0.3, -1.12, 1.12, 0, 2.7);
  glow(0.9, 0, 2.4, 0xe6f0f2, 6, 0.6);
}

export const BUILD_FRONT: Record<FrontKind, (kit: FrontKit) => void> = {
  jeweller: jeweller('BIJOUTERIE ORSEL', BLACK, 0x181b20),
  watchmaker: jeweller('HORLOGERIE FABRE', 0x173428, 0x1f4a3a),
  exchange,
  gallery,
  casino,
  auction,
  warehouse: warehouse('ENTREPÔT 14', 0x26323a, 0x51626c),
  counter: warehouse('COMPTOIR DU LARGE', 0x17465a, 0x7d8a8e),
  parcels: warehouse('MESSAGERIES DU RAIL', 0x6a2a1c, 0x7a6f62),
  estate: estate('VILLA SARLAT'),
  domain: estate('DOMAINE VALMONT'),
  tower,
  van,
  bank,
  cinema,
  palace,
  cellar,
  hangar,
  museum,
  showroom,
};
