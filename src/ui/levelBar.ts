import type { Standing } from '../gameplay/experience';
import { el } from './dom';
import { formatNumber, t } from './i18n';
import { live } from './kit';

/** Niveau du joueur et XP avant le suivant. `from` : où il en était avant le contrat qui vient de finir. */
export function levelBar(parent: Element, s: Standing, from: Standing | null = null): HTMLElement {
  const box = el('div', 'level-bar', parent);
  live(el('b', 'level-badge', box), () => t('xp.level', { n: s.level }));
  const bar = el('span', 'gauge', box);
  const part = s.into / s.step;
  // Ce qui vient d'être gagné apparaît en orange, derrière ce que le joueur avait déjà.
  const old = !from ? part : from.level === s.level ? from.into / s.step : 0;
  if (from) el('i', 'gain', bar).style.transform = `scaleX(${part.toFixed(3)})`;
  el('i', '', bar).style.transform = `scaleX(${old.toFixed(3)})`;
  live(el('small', '', box), () => t('xp.toNext', { n: formatNumber(s.step - s.into), v: s.level + 1 }));
  return box;
}
