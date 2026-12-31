import { hash2 } from '../core/rng';
import { BRASS, DARK, display, doors, pane, PANE, shed, STEEL, type FrontKit } from './frontKit';
import { LAYER } from './mesh';

/** Devantures ajoutées avec les nouveaux quartiers. Même repère que `fronts.ts`. */
const { paint, metal, glass, lamp, light, plain, stone, planks, corrugated, concrete, gravel } = LAYER;

/** Banque de quartier : soubassement de pierre, porte de bronze ronde, distributeur, pilastres. */
export function bank({ r, sign, solid, lamp: glow }: FrontKit): void {
  const rock = 0xb7ad99;
  const D = 0.7;
  r.box(-6.2, 6.2, -D, 0, 0, 0.7, 0x6f6a60, stone);
  for (const [lo, hi] of [[-6.2, -1.7], [1.7, 6.2]]) r.box(lo, hi, -D + 0.12, 0, 0.7, 4.3, rock, stone);
  for (const a of [-6, -4, -1.9, 1.9, 4, 6]) r.box(a - 0.22, a + 0.22, -D - 0.06, 0, 0.7, 4.3, 0xcfc6b2, concrete);
  for (const a of [-5, -2.95, 5]) {
    r.box(a - 0.62, a + 0.62, -D + 0.06, -D + 0.14, 1.35, 3.6, DARK, metal);
    display(r, a - 0.52, a + 0.52, 1.45, 3.5, -D + 0.04, 0x4a4632);
    // Barreaux.
    for (let k = -2; k <= 2; k++) r.box(a + k * 0.22 - 0.02, a + k * 0.22 + 0.02, -D - 0.01, -D + 0.03, 1.4, 3.55, 0x22272a, metal);
  }
  // Distributeur de billets.
  r.box(2.35, 3.55, -D + 0.02, -D + 0.14, 0.95, 2.5, 0x17465a, paint, true);
  r.box(2.55, 3.35, -D, -D + 0.02, 1.6, 2.2, 0x3f9fb4, lamp, true);
  r.box(2.55, 3.35, -D - 0.12, -D + 0.02, 1.2, 1.28, STEEL, metal, true);
  // Porte en retrait, cadre de bronze et volant de coffre au-dessus.
  r.box(-1.7, 1.7, -0.1, 0, 0, 4.3, 0x2a2622, plain);
  doors(r, 0, 1.15, -0.2, 2.6, BRASS, PANE);
  r.tube([[0, 3.5, -0.42], [0, 3.5, -0.12]], 0.62, 20, BRASS, metal, true);
  r.tube([[0, 3.5, -0.5], [0, 3.5, -0.4]], 0.4, 20, 0x5a4a2a, metal, true);
  for (let k = 0; k < 3; k++) {
    const c = Math.cos((k * Math.PI) / 3);
    const s = Math.sin((k * Math.PI) / 3);
    r.tube([[-0.58 * c, 3.5 - 0.58 * s, -0.54], [0.58 * c, 3.5 + 0.58 * s, -0.54]], 0.035, 6, 0xe0c080, metal);
  }
  r.box(-6.35, 6.35, -D - 0.14, 0, 4.3, 5.2, rock, stone, true);
  r.box(-6.5, 6.5, -D - 0.28, 0, 5.15, 5.32, 0xd8cfbc, concrete, true);
  sign('CRÉDIT DU FAUBOURG', 0, -D - 0.16, 4.72, 6.8, 0.62);
  solid(-6.2, -1.7, -D, 0, 0, 4.4);
  solid(1.7, 6.2, -D, 0, 0, 4.4);
  glow(0, -1.4, 3.6, 0xffe2b0, 9, 0.85);
}

/** Cinéma : marquise à lettres, caisse ronde, affiches, haute enseigne verticale. */
export function cinema({ r, sign, solid, lamp: glow }: FrontKit): void {
  const navy = 0x16263a;
  const pink = 0xd84a6a;
  r.box(-6.4, 6.4, -0.35, 0, 0, 5, navy, paint);
  r.box(-3.1, 3.1, -0.4, -0.35, 0, 3.2, 0x5a4022, lamp);
  for (const a of [-2.2, 2.2]) doors(r, a, 0.8, -0.48, 2.7, BRASS, PANE);
  // Caisse au milieu.
  r.turned(0, -0.7, [[0.85, 0], [0.85, 1.05], [0.95, 1.05], [0.95, 1.15], [0, 1.15]], 14, 0x7a1f2c, paint);
  r.turned(0, -0.7, [[0.78, 1.15], [0.78, 2.4]], 14, 0x8aa0a4, glass);
  r.turned(0, -0.7, [[0.95, 2.4], [0.95, 2.62], [0, 2.62]], 14, BRASS, metal);
  for (const [i, a] of [-5.4, -4, 4, 5.4].entries()) {
    r.box(a - 0.58, a + 0.58, -0.44, -0.35, 0.8, 2.75, BRASS, metal, true);
    r.box(a - 0.5, a + 0.5, -0.46, -0.44, 0.88, 2.67, [0x23404a, 0x5a2430, 0x2f3a22, 0x4a3a58][i], lamp, true);
    r.box(a - 0.3, a + 0.3, -0.47, -0.46, 1.35 + (i % 2) * 0.3, 2.2 + (i % 2) * 0.2, [0xe2b04a, 0x9fd0d8, 0xd86a3a, 0xe6dfcf][i], plain, true);
    r.box(a - 0.42, a + 0.42, -0.47, -0.46, 1, 1.18, 0xe6dfcf, plain, true);
  }
  // Marquise : caisson blanc et lignes de lettres noires.
  r.box(-5, 5, -2.6, -0.35, 3.45, 3.6, navy, paint, true);
  r.box(-4.95, 4.95, -2.55, -0.4, 3.6, 4.6, 0x8f8a78, lamp);
  for (const h of [3.55, 4.58]) r.box(-5.05, 5.05, -2.66, -0.35, h, h + 0.09, pink, lamp, true);
  for (let line = 0; line < 2; line++) {
    for (let k = 0; k < 17; k++) {
      if (hash2(k, line, 77) < 0.2) continue;
      const a = -4.1 + k * 0.5;
      r.box(a, a + 0.26, -2.58, -2.55, 3.78 + line * 0.38, 4.04 + line * 0.38, 0x15181c, plain, true);
      if (hash2(k, line, 78) < 0.6) r.box(a + 0.08, a + 0.18, -2.59, -2.58, 3.86 + line * 0.38, 3.95 + line * 0.38, 0x8f8a78, plain, true);
    }
  }
  sign('CINÉMA LE LUX', 0, -0.4, 5.55, 6.4, 0.8);
  r.box(-3.5, 3.5, -0.36, 0, 5, 6.1, navy, paint, true);
  r.box(-3.56, 3.56, -0.42, -0.3, 6.05, 6.15, pink, lamp, true);
  // Étoile lumineuse en potence.
  for (let k = 0; k < 3; k++) {
    const c = Math.cos((k * Math.PI) / 3 + 0.5) * 0.8;
    const s = Math.sin((k * Math.PI) / 3 + 0.5) * 0.8;
    r.tube([[4.6 - c, 6 - s, -0.6], [4.6 + c, 6 + s, -0.6]], 0.07, 6, 0xe2b04a, lamp);
  }
  solid(-6.4, 6.4, -0.45, 0, 0, 5);
  solid(-0.9, 0.9, -1.6, -0.4, 0, 2.6);
  glow(0, -2, 3.4, 0xffc0a0, 10, 0.95);
}

/** Grand hôtel : tapis, auvent rayé, drapeaux, lauriers en pot. */
export function palace({ r, sign, solid, lamp: glow }: FrontKit): void {
  const cream = 0xe2d8c2;
  const green = 0x24483c;
  r.box(-6.8, 6.8, -0.4, 0, 0, 0.55, 0x8a8272, stone);
  r.box(-6.8, 6.8, -0.3, 0, 0.55, 4.2, cream, concrete);
  for (const a of [-5.5, -3.4, 3.4, 5.5]) {
    r.box(a - 0.8, a + 0.8, -0.36, -0.28, 0.75, 3.15, green, metal);
    display(r, a - 0.7, a + 0.7, 0.85, 3.05, -0.38, 0x5a4a30);
    r.box(a - 0.03, a + 0.03, -0.4, -0.36, 0.85, 3.05, green, metal);
    shed(r, a - 0.95, a + 0.95, -0.32, 3.45, 0.75, 0.35, green, 0x16302a);
  }
  // Tambour et portes de cuivre.
  r.box(-1.9, 1.9, -0.34, -0.3, 0, 3.3, 0x5c4626, lamp);
  r.turned(0, -0.75, [[1.05, 0.05], [1.05, 2.8]], 16, 0x3a4c50, glass);
  for (const h of [0, 2.8]) r.turned(0, -0.75, [[1.12, h], [1.12, h + 0.2], [0, h + 0.2]], 16, BRASS, metal);
  // Auvent bombé sur deux mâts, jusqu'au bord du trottoir.
  for (let k = 0; k < 6; k++) {
    const a0 = -2.1 + k * 0.7;
    pane(r, [a0, 3.25, -3.1], [a0 + 0.7, 3.25, -3.1], [a0 + 0.7, 3.85, -0.3], [a0, 3.85, -0.3], k % 2 ? 0xe9e2d0 : green, paint);
    pane(r, [a0, 3.82, -0.3], [a0 + 0.7, 3.82, -0.3], [a0 + 0.7, 3.22, -3.1], [a0, 3.22, -3.1], 0x9a8f78, paint);
    r.box(a0, a0 + 0.7, -3.12, -3.08, 2.98, 3.25, k % 2 ? 0xe9e2d0 : green, paint, true);
  }
  for (const a of [-2, 2]) {
    r.turned(a, -2.95, [[0.12, 0], [0.12, 0.12], [0.05, 0.2], [0.05, 3.2]], 10, BRASS, metal);
    solid(a - 0.1, a + 0.1, -3.05, -2.85, 0, 3.2, true);
  }
  r.box(-1, 1, -3.6, -0.4, 0, 0.012, 0x6a1a26, plain);
  // Drapeaux et lauriers.
  for (const [i, a] of [-6.2, -4.45, 4.45, 6.2].entries()) {
    r.tube([[a, 4.7, -1.25], [a, 5.7, -2.45]], 0.035, 6, BRASS, metal);
    pane(r, [a + 0.02, 4.5, -1.7], [a + 0.02, 4.7, -2.45], [a + 0.02, 5.68, -2.45], [a + 0.02, 5.1, -1.7], [0x24483c, 0xd8b04a, 0xa8332a, 0x2f5a86][i], paint);
    pane(r, [a - 0.02, 4.7, -2.45], [a - 0.02, 4.5, -1.7], [a - 0.02, 5.1, -1.7], [a - 0.02, 5.68, -2.45], [0x24483c, 0xd8b04a, 0xa8332a, 0x2f5a86][i], paint);
  }
  for (const a of [-2.6, 2.6]) {
    r.turned(a, -0.85, [[0.3, 0], [0.38, 0.55], [0.34, 0.55]], 10, 0xb0a48c, stone);
    r.turned(a, -0.85, [[0.12, 0.5], [0.5, 0.9], [0.55, 1.35], [0.3, 1.8], [0, 1.9]], 10, 0x44592f, LAYER.hedge);
    solid(a - 0.35, a + 0.35, -1.2, -0.5, 0, 1.4, true);
  }
  // La corniche avance devant les balcons de l'immeuble.
  r.box(-6.9, 6.9, -1.25, 0, 4.2, 5.2, cream, concrete, true);
  r.box(-7, 7, -1.35, 0, 5.15, 5.3, BRASS, metal, true);
  sign('GRAND HÔTEL', 0, -1.27, 4.7, 6, 0.66);
  solid(-6.8, 6.8, -0.4, 0, 0, 5);
  glow(0, -2.2, 3, 0xffd9a0, 10, 0.95);
}

/** Chai : grande porte cintrée de chêne, tonneaux, vigne sur le mur. */
export function cellar({ r, sign, solid, lamp: glow }: FrontKit): void {
  const rock = 0xc9b893;
  for (const s of [-1, 1]) r.box(s * 4.6 - 2.4, s * 4.6 + 2.4, -0.18, 0, 0, 0.9, 0x9a8a6c, stone);
  // Arc de pierre autour de la porte.
  for (const s of [-1, 1]) r.box(s * 2.35 - 0.3, s * 2.35 + 0.3, -0.3, 0, 0, 2.9, 0xdccba4, stone);
  const arc = (k: number): [number, number] => [Math.cos((k / 10) * Math.PI) * 2.35, 2.9 + Math.sin((k / 10) * Math.PI) * 1.15];
  for (let k = 0; k < 10; k++) {
    const [a0, h0] = arc(k);
    const [a1, h1] = arc(k + 1);
    r.tube([[a0, h0, -0.12], [a1, h1, -0.12]], 0.28, 6, k === 4 || k === 5 ? 0xe8dab8 : 0xdccba4, stone);
  }
  for (const s of [-1, 1]) {
    for (let k = 0; k < 5; k++) {
      const a = s * (0.22 + k * 0.42);
      r.box(a - 0.2, a + 0.2, -0.1, -0.02, 0, 2.9 + Math.sqrt(Math.max(0, 1 - (a / 2.35) ** 2)) * 1.05, k % 2 ? 0x6b4528 : 0x5e3b21, planks);
    }
    for (const h of [0.7, 2.3]) r.box(s * 0.15, s * 2, -0.13, -0.1, h, h + 0.1, 0x1d2124, metal, true);
    r.tube([[s * 0.28, 1.35, -0.18], [s * 0.28, 1.6, -0.18]], 0.03, 6, BRASS, metal);
  }
  // Foudres couchés de part et d'autre.
  for (const [a, h] of [[-5.9, 0.62], [-4.5, 0.62], [-5.2, 1.72], [4.5, 0.62], [5.9, 0.62], [5.2, 1.72]]) {
    r.tube([[a, h, -1.35], [a, h, -0.25]], 0.6, 14, 0x7d5633, planks, true);
    for (const b of [-1.3, -0.85, -0.4]) r.tube([[a, h, b - 0.03], [a, h, b + 0.03]], 0.625, 14, 0x3a3f42, metal, true);
    r.tube([[a, h - 0.28, -1.42], [a, h - 0.28, -1.34]], 0.05, 6, BRASS, metal, true);
  }
  solid(-6.6, -3.8, -1.4, 0, 0, 2.3, true);
  solid(3.8, 6.6, -1.4, 0, 0, 2.3, true);
  r.box(-3.2, 3.2, -0.12, 0, 4.35, 5.1, rock, stone, true);
  sign('CHAI DES ROCHES', 0, -0.14, 4.72, 5.2, 0.56);
  for (const s of [-1, 1]) {
    r.box(s * 3.05 - 0.09, s * 3.05 + 0.09, -0.42, -0.1, 3.1, 3.45, 0xb08a4a, lamp);
    r.turned(s * 6.7, -0.25, [[0.06, 0], [0.09, 2], [0.5, 2.6], [0.7, 3.4], [0.3, 4], [0, 4.1]], 8, 0x5d7332, LAYER.hedge);
  }
  glow(0, -1.4, 3.6, 0xffca80, 9, 0.85);
}

/** Aéroclub : hangar ouvert sur un avion démonté, portes coulissantes, manche à air peinte. */
export function hangar({ r, sign, solid, lamp: glow }: FrontKit): void {
  const sheet = 0x7d9298;
  r.box(-5.6, 5.6, -0.06, 0, 0, 4.4, 0x14191c, plain);
  for (const s of [-1, 1]) {
    r.box(s * 6.6 - 1.15, s * 6.6 + 1.15, -0.34, -0.06, 0.05, 4.5, sheet, corrugated);
    r.box(s * 6.6 - 1.15, s * 6.6 + 1.15, -0.38, -0.34, 1.9, 2.3, 0xd9a52c, paint);
  }
  r.box(-7.8, 7.8, -0.42, 0, 4.5, 4.72, 0x59626a, metal, true);
  for (const s of [-1, 1]) r.box(s * 2.6 - 1.4, s * 2.6 + 1.4, -0.3, -0.1, 4.2, 4.28, 0xa6b4b8, lamp, true);
  // Nez d'avion sortant du hangar.
  r.tube([[0.4, 1.7, -0.1], [0.4, 1.62, -1.1], [0.4, 1.6, -1.7]], 0.62, 14, 0xe8e6dc, paint, true);
  r.tube([[0.4, 1.6, -1.7], [0.4, 1.6, -1.9]], 0.2, 12, 0xb8493a, paint, true);
  r.box(-0.86, 1.66, -1.86, -1.82, 1.52, 1.68, 0x1d2124, metal, true);
  r.tube([[0.4, 0.3, -1.3], [0.4, 1.2, -1.2]], 0.05, 6, STEEL, metal);
  r.tube([[0.32, 0.26, -1.3], [0.48, 0.26, -1.3]], 0.26, 12, 0x17191b, plain, true);
  r.box(-5.4, -2.1, -0.4, -0.06, 0, 1.1, 0x7a3b2c, paint);
  for (let k = 0; k < 4; k++) r.box(-5.3 + k * 0.8, -4.62 + k * 0.8, -0.43, -0.4, 0.15, 0.95, 0x8d4a38, metal, true);
  for (const [a, b, h, w] of [[3.4, -0.6, 0, 1], [4.6, -0.65, 0, 1.1], [3.95, -0.6, 1, 0.9]]) r.box(a - w / 2, a + w / 2, b - w / 2, b + w / 2, h, h + w, 0x8f6d46, planks);
  solid(-0.3, 1.1, -1.9, 0, 0.8, 2.3);
  solid(2.8, 5.2, -1.15, 0, 0, 1.1, true);
  r.box(-4.4, 4.4, -0.2, 0, 4.85, 5.75, 0xe6dfcf, paint, true);
  sign('AÉROCLUB DU VAL', 0, -0.22, 5.3, 6, 0.66);
  glow(-2, -1.4, 4.2, 0xdfeef4, 10, 0.95);
}

/** Fondation d'art : boîte blanche, longue baie vitrée, sculpture rouge sur le parvis. */
export function museum({ r, sign, solid, lamp: glow, glazing }: FrontKit): void {
  const white = 0xe9e6dd;
  r.box(-7.8, 7.8, -2.4, 0, 3.7, 4.5, white, concrete, true);
  r.box(-7.6, 7.6, -2.2, -0.1, 3.66, 3.7, 0x8f8a78, lamp, true);
  for (const a of [-7.5, 7.5]) {
    r.box(a - 0.2, a + 0.2, -2.3, 0, 0, 3.7, white, concrete);
    solid(a - 0.2, a + 0.2, -2.3, 0, 0, 3.7);
  }
  glazing(-7.3, -0.12, -1.2, -0.12, 3.6);
  glazing(1.2, -0.12, 7.3, -0.12, 3.6);
  doors(r, 0, 1.2, -0.16, 2.8, 0x2c3336, PANE);
  // Toiles éclairées derrière la vitre.
  for (const [a, w, tint] of [[-5.9, 1.3, 0xc5512f], [-3.6, 1.7, 0x2f7f86], [3.2, 1.4, 0xe2b04a], [5.6, 1.6, 0x35506a]] as const) {
    r.box(a - w / 2, a + w / 2, -0.2, -0.16, 1, 2.7, tint, light, true);
    r.box(a - w / 4, a + w / 8, -0.215, -0.2, 1.3, 2.1, 0xe9e2d0, plain, true);
  }
  // Sculpture : trois anneaux.
  for (const [k, h] of [0.95, 1.9, 2.7].entries()) {
    const n = 14;
    const rad = 0.85 - k * 0.2;
    const ring: [number, number, number][] = [];
    for (let i = 0; i <= n; i++) ring.push([5.4 + Math.cos((i / n) * Math.PI * 2) * rad * (k === 1 ? 0.55 : 1), h + Math.sin((i / n) * Math.PI * 2) * rad, -3.1 + Math.sin((i / n) * Math.PI * 2 + k) * 0.2]);
    r.tube(ring, 0.1, 7, 0xb8321e, paint);
  }
  r.box(4.5, 6.3, -3.7, -2.5, 0, 0.16, 0xcfcabd, concrete);
  solid(4.8, 6, -3.5, -2.7, 0, 2, true);
  sign('FONDATION ORVANE', -3.6, -2.42, 4.1, 5.6, 0.5);
  solid(-7.4, 7.4, -0.2, 0, 0, 3.6);
  glow(0, -1.6, 3.4, 0xfff0d8, 10, 0.9);
}

/** Collection de voitures : vitrine d'angle, trois autos sous des tubes, enseigne au néon. */
export function showroom({ r, sign, solid, lamp: glow }: FrontKit): void {
  r.box(-7.6, 7.6, -0.3, 0, 0, 0.3, 0x2b3033, stone);
  r.box(-7.6, 7.6, -0.05, 0, 0.3, 4, 0x3a3226, lamp);
  r.box(-7.8, 7.8, -0.5, 0, 4, 5, 0x14181b, paint, true);
  r.box(-7.8, 7.8, -0.54, -0.48, 4.02, 4.1, 0x3fb4c8, lamp, true);
  for (const a of [-7.5, -2.5, 2.5, 7.5]) r.box(a - 0.09, a + 0.09, -0.36, 0, 0.3, 4, 0x4a5358, metal);
  // Silhouettes de voitures anciennes, de profil.
  for (const [a, tint] of [[-5, 0x8c1f1c], [5, 0xc9c2b0]] as const) {
    r.box(a - 1.95, a + 1.95, -0.26, -0.08, 0.62, 1.05, tint, paint, true);
    pane(r, [a - 1.1, 1.05, -0.2], [a + 1.2, 1.05, -0.2], [a + 0.7, 1.52, -0.2], [a - 0.45, 1.52, -0.2], tint, paint);
    pane(r, [a - 0.88, 1.09, -0.215], [a + 0.98, 1.09, -0.215], [a + 0.6, 1.45, -0.215], [a - 0.38, 1.45, -0.215], PANE, glass);
    for (const w of [-1.2, 1.25]) {
      r.tube([[a + w, 0.64, -0.3], [a + w, 0.64, -0.1]], 0.33, 14, 0x17191b, plain, true);
      r.tube([[a + w, 0.64, -0.32], [a + w, 0.64, -0.3]], 0.18, 10, STEEL, metal, true);
    }
    r.box(a - 1.98, a - 1.9, -0.28, -0.06, 0.72, 0.92, 0xe2d8b0, light, true);
  }
  doors(r, 0, 1.3, -0.2, 2.9, STEEL, PANE);
  r.box(-2.4, 2.4, -0.24, -0.05, 2.9, 4, 0x1d2326, paint, true);
  sign('COLLECTION ARVOR', 0, -0.52, 4.52, 6.6, 0.6);
  for (const a of [-3.2, 3.2]) {
    r.turned(a, -1.6, [[0.12, 0], [0.12, 0.8], [0, 0.86]], 9, STEEL, metal);
    solid(a - 0.13, a + 0.13, -1.73, -1.47, 0, 0.8, true);
  }
  r.box(-1.6, 1.6, -2.6, -0.3, 0, 0.012, 0x3a4145, gravel);
  solid(-7.6, 7.6, -0.35, 0, 0, 5);
  glow(0, -1.8, 3.6, 0xe8f4f6, 10, 0.95);
}
