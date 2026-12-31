/** Lecture prudente de données inconnues : une valeur absente ou aberrante prend sa valeur de repli. */

export type Raw = Record<string, unknown>;

export const isObject = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);
export const asObject = (v: unknown): Raw => (isObject(v) ? v : {});
export const asArray = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

export const asNumber = (v: unknown, min: number, max: number, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;

export const asInteger = (v: unknown, min: number, max: number, fallback: number): number => Math.round(asNumber(v, min, max, fallback));

export const asBoolean = (v: unknown, fallback: boolean): boolean => (typeof v === 'boolean' ? v : fallback);

export const asOneOf = <T extends string>(v: unknown, list: readonly T[], fallback: T): T => (list.includes(v as T) ? (v as T) : fallback);

/** Garde les éléments connus d'une liste, sans doublon si `unique`. */
export function asList<T extends string>(v: unknown, list: readonly T[], max: number, unique = true): T[] {
  const out: T[] = [];
  for (const item of asArray(v)) if (list.includes(item as T) && !(unique && out.includes(item as T))) out.push(item as T);
  return out.slice(0, max);
}
