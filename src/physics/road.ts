import { MECHANICS } from '../config/mechanics';
import type { SurfaceId } from '../config/surfaces';
import { smoothstep } from '../core/math';
import { puddleRelief } from '../core/noise';

const fract = (v: number): number => v - Math.floor(v);

/** Petites bosses d'un sol sous une roue (m), pour une position donnée. */
export function reliefAt(surface: SurfaceId, x: number, z: number): number {
  const amplitude = MECHANICS.relief[surface];
  return amplitude * 0.5 * (Math.sin(x * 2.3 + z * 0.9) + Math.sin(z * 2.9 - x * 1.1 + 1.7) * Math.sin(x * 0.7 + z * 0.43));
}

/** Eau sous une roue, de 0 à 1. Même formule que le dessin des flaques dans `surfaceMaterial`. */
export function puddleAt(x: number, z: number): number {
  const wide = puddleRelief(fract(x / 48), fract(z / 48));
  const fine = puddleRelief(fract(x / 13 + 0.37), fract(z / 13 + 0.37));
  return smoothstep(0.5, 0.66, fine * 0.55 + wide * 0.45);
}
