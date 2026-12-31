import { hash2 } from './rng';

const smooth = (t: number): number => t * t * (3 - 2 * t);

/** Hasard tiré une fois pour toutes : le bruit se calcule sans aucun hachage. */
const TABLE = new Float32Array(65536);
for (let i = 0; i < TABLE.length; i++) TABLE[i] = hash2(i & 255, i >> 8, 1);

/** Bruit de valeur périodique (x et y positifs). */
export function noise(x: number, y: number, period: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = smooth(x - xi);
  const fy = smooth(y - yi);
  const x0 = (xi % period) + seed * 13;
  const x1 = ((xi + 1) % period) + seed * 13;
  const y0 = ((yi % period) + seed * 29) << 8;
  const y1 = (((yi + 1) % period) + seed * 29) << 8;
  const a = TABLE[(y0 + x0) & 65535];
  const b = TABLE[(y0 + x1) & 65535];
  const c = TABLE[(y1 + x0) & 65535];
  const d = TABLE[(y1 + x1) & 65535];
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

/** Bruit à plusieurs échelles, de 0 à 1. `u` et `v` entre 0 et 1, sans couture. */
export function fbm(u: number, v: number, base: number, octaves: number, seed: number): number {
  let s = 0;
  let k = 0.5;
  let f = base;
  let t = 0;
  for (let i = 0; i < octaves; i++) {
    s += noise(u * f, v * f, f, seed + i * 7) * k;
    t += k;
    k *= 0.5;
    f *= 2;
  }
  return s / t;
}

/** Creux de la chaussée : la même carte sert à dessiner les flaques et à faire flotter les pneus. */
export const PUDDLE_MAP = { base: 5, octaves: 4, seed: 71 } as const;
export const puddleRelief = (u: number, v: number): number => fbm(u, v, PUDDLE_MAP.base, PUDDLE_MAP.octaves, PUDDLE_MAP.seed);
