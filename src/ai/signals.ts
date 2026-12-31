import { SIGNALS } from '../config/traffic';

export type Light = 'red' | 'amber' | 'green';

/** Un cycle complet : vert, orange, rouge partout, pour chacun des deux axes. */
export const CYCLE = 2 * (SIGNALS.green + SIGNALS.amber + SIGNALS.clear);

/** Décalage propre à chaque carrefour : les feux de la ville ne changent pas tous ensemble. */
const offset = (node: number): number => (node * 7.3) % CYCLE;

/** Couleur du feu d'un axe (0 ou 1) d'un carrefour, à un instant donné. */
export function lightAt(node: number, group: 0 | 1, time: number): Light {
  const half = CYCLE / 2;
  const t = (time + offset(node) + group * half) % CYCLE;
  if (t < SIGNALS.green) return 'green';
  if (t < SIGNALS.green + SIGNALS.amber) return 'amber';
  return 'red';
}
