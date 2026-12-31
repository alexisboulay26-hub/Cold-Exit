import { en } from './lang/en';
import { fr, type TextKey } from './lang/fr';

export type Language = 'fr' | 'en';
export type { TextKey };

const TEXTS: Record<Language, Record<TextKey, string>> = { fr, en };

let current: Language = 'en';
const watchers = new Set<() => void>();

/** Langue du navigateur : français s'il le demande, anglais sinon. */
/** `announced` : langue donnée par le portail, prioritaire sur celle du navigateur. */
export function detectLanguage(announced: string | null = null): Language {
  const wanted = announced ?? (typeof navigator === 'undefined' ? '' : (navigator.languages?.[0] ?? navigator.language ?? ''));
  return wanted.toLowerCase().startsWith('fr') ? 'fr' : 'en';
}

export const language = (): Language => current;

export function setLanguage(l: Language): void {
  if (typeof document !== 'undefined') document.documentElement.lang = l;
  if (l === current) return;
  current = l;
  for (const fn of watchers) fn();
}

/** Prévient quand la langue change. Renvoie la fonction de désabonnement. */
export function onLanguage(fn: () => void): () => void {
  watchers.add(fn);
  return () => watchers.delete(fn);
}

/** Texte traduit. `{nom}` est remplacé par la valeur donnée. */
export function t(key: TextKey, vars?: Record<string, string | number>): string {
  const text = TEXTS[current][key];
  return vars ? text.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? '')) : text;
}

/** Texte à variantes séparées par `|` : en choisit une, jamais deux fois la même de suite. */
const lastVariant = new Map<TextKey, number>();
export function tAny(key: TextKey, vars?: Record<string, string | number>): string {
  const list = t(key, vars).split('|');
  let i = Math.floor(Math.random() * list.length);
  if (list.length > 1 && lastVariant.get(key) === i) i = (i + 1) % list.length;
  lastVariant.set(key, i);
  return list[i].trim();
}

/** Nombre avec les séparateurs de la langue. */
export const formatNumber = (n: number, digits = 0): string =>
  n.toLocaleString(current === 'fr' ? 'fr-FR' : 'en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** Somme d'argent, dans l'ordre de la langue : « 2 500 € » ou « €2,500 ». */
export const formatMoney = (n: number): string => (n < 0 ? `−${t('unit.money', { n: formatNumber(-n) })}` : t('unit.money', { n: formatNumber(n) }));

/** Durée en minutes et secondes : « 3:05 ». */
export const formatTime = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
