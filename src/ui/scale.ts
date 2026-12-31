import { clamp } from '../core/math';

/** Écran de référence de l'interface, et limites de la taille de base (px). */
const REFERENCE = { width: 1280, height: 720, base: 16, min: 11, max: 24 } as const;

/** Taille d'une unité d'interface pour une fenêtre donnée. */
export function uiBase(width: number, height: number): number {
  const s = Math.min(width / REFERENCE.width, height / REFERENCE.height);
  return clamp(REFERENCE.base * s, REFERENCE.min, REFERENCE.max);
}
