import type { Force } from '../ai/dispatch';
import { PRESSURE } from '../config/pressure';
import { clamp01, lerp } from '../core/math';

type Effect = keyof typeof PRESSURE.effects;

/** Valeur d'un effet pour une pression donnée. */
export const effect = (id: Effect, pressure: number): number => lerp(PRESSURE.effects[id][0], PRESSURE.effects[id][1], clamp01(pressure));

/** Moyens de la police pour une pression donnée. */
export const forceOf = (pressure: number): Force => ({
  units: Math.round(effect('units', pressure)),
  chasers: Math.round(effect('chasers', pressure)),
  toughFrom: pressure >= PRESSURE.toughAt ? 2 : 3,
  power: effect('power', pressure),
  grip: effect('grip', pressure),
  sight: effect('sight', pressure),
  hidden: effect('hidden', pressure),
  growth: effect('growth', pressure),
  arrest: effect('arrest', pressure),
  blocks: effect('blocks', pressure),
  rams: effect('rams', pressure),
});

/** Pression après un contrat. `played` : contrats déjà joués avant celui-ci. */
export function nextPressure(pressure: number, won: boolean, played: number): number {
  const { win, loss } = played < PRESSURE.early.contracts ? PRESSURE.early : PRESSURE;
  return clamp01(pressure + (won ? win : -loss));
}

/** Pression d'une partie commencée avant qu'elle existe : le même calcul sur les résultats passés, supposés bien répartis. */
export function pastPressure(won: number, played: number): number {
  let p: number = PRESSURE.start;
  for (let i = 0; i < Math.min(played, 40); i++) p = nextPressure(p, (i * won) % played < won, i);
  return Math.min(PRESSURE.resume, p);
}

/** Mot qui décrit la pression : 0 calme, 1 normale, 2 tendue, 3 maximale. */
export const pressureWord = (pressure: number): 0 | 1 | 2 | 3 => PRESSURE.words.filter((w) => pressure >= w).length as 0 | 1 | 2 | 3;
