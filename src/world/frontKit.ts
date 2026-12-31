import type { Room } from './garageRoom';
import { LAYER } from './mesh';

/**
 * Devantures des lieux de contrat. Repère de `Room` : `a` de gauche à droite vu de la rue, `b` vers
 * l'intérieur (donc négatif vers la rue), `h` au-dessus du trottoir.
 */
export interface FrontKit {
  r: Room;
  /** Enseigne à plat, face à la rue (`turn` 0) ou sur le flanc gauche (-1) ou droit (1). */
  sign(text: string, a: number, b: number, h: number, width: number, height: number, turn?: -1 | 0 | 1): void;
  /** Volume solide, bas ou haut. */
  solid(a0: number, a1: number, b0: number, b1: number, h0: number, h1: number, low?: boolean): void;
  /** Lampe d'applique : éclaire le trottoir la nuit. */
  lamp(a: number, b: number, h: number, color: number, radius: number, power: number): void;
  /** Vitrage de bureau, éclairé la nuit, de (a0, b0) à (a1, b1), vu depuis la droite de ce trajet. */
  glazing(a0: number, b0: number, a1: number, b1: number, height: number): void;
  /** Altitude du sol à un point du repère, par rapport au seuil. */
  ground(a: number, b: number): number;
}

export type P3 = readonly [number, number, number];

/** Chiffres 0 à 9 à sept segments : barres basse, milieu et haute, puis montants bas et hauts, gauche et droit. */
export const DIGITS = [0x7d, 0x50, 0x4f, 0x57, 0x72, 0x37, 0x3f, 0x54, 0x7f, 0x77] as const;

const { paint, metal, glass, lamp } = LAYER;
export const BLACK = 0x15181c;
export const BRASS = 0xc49a52;
export const STEEL = 0x8b949a;
export const DARK = 0x1d2226;
export const PANE = 0x27383f;

/** Quadrilatère quelconque : coins dans le sens trigonométrique vu de l'extérieur, en (a, h, b). */
export function pane(r: Room, p: P3, q: P3, s: P3, t: P3, tint: number, layer: number): void {
  const w = ([a, h, b]: P3): P3 => {
    const [x, z] = r.at(a, b);
    return [x, r.y + h, z];
  };
  const [A, B, C, D] = [w(p), w(q), w(s), w(t)];
  r.m.face(A[0], A[1], A[2], B[0], B[1], B[2], C[0], C[1], C[2], D[0], D[1], D[2], tint, layer);
}

/** Store en toile, incliné vers la rue. */
export function shed(r: Room, a0: number, a1: number, b: number, h: number, out: number, drop: number, tint: number, under: number): void {
  pane(r, [a0, h - drop, b - out], [a1, h - drop, b - out], [a1, h, b], [a0, h, b], tint, paint);
  pane(r, [a0, h - 0.03, b], [a1, h - 0.03, b], [a1, h - drop - 0.03, b - out], [a0, h - drop - 0.03, b - out], under, paint);
  r.box(a0, a1, b - out - 0.02, b - out, h - drop - 0.22, h - drop, tint, paint, true);
}

/** Vitrine éclairée : fond lumineux entre deux montants. */
export function display(r: Room, a0: number, a1: number, h0: number, h1: number, b: number, tint: number): void {
  r.box(a0, a1, b, b + 0.02, h0, h1, tint, lamp);
}

/** Porte à deux battants vitrés, avec poignées. */
export function doors(r: Room, a: number, half: number, b: number, h: number, frame: number, tint: number): void {
  r.box(a - half, a + half, b, b + 0.05, 0, h, tint, glass);
  for (const k of [-half, -0.04, half - 0.08]) r.box(a + k, a + k + 0.08, b - 0.04, b, 0, h, frame, metal);
  r.box(a - half, a + half, b - 0.04, b, h - 0.1, h, frame, metal);
  r.box(a - half, a + half, b - 0.04, b, 0, 0.16, frame, metal);
  for (const k of [-0.16, 0.12]) r.box(a + k, a + k + 0.04, b - 0.1, b - 0.05, 0.85, 1.5, BRASS, metal, true);
}
