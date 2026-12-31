import { BINDABLE, FIXED_KEY, KEY_ACTIONS, KEY_BINDINGS, KEY_SLOTS, MENU_KEYS, type KeyAction, type KeyMap } from '../config/input';
import { asArray, asObject } from '../save/read';

/** La touche convient-elle à cette action ? */
export const canBind = (action: KeyAction, code: string): boolean => BINDABLE.test(code) && !(MENU_KEYS.actions.includes(action) && MENU_KEYS.taken.test(code));

/** Action déclenchée par une touche. */
export const actionOf = (keys: KeyMap, code: string): KeyAction | null => KEY_ACTIONS.find((a) => keys[a].includes(code)) ?? null;

export interface Rebound {
  keys: KeyMap;
  /** Action qui avait déjà cette touche : elle reçoit l'ancienne, ou la perd si elle en a une autre. */
  from: KeyAction | null;
}

/**
 * Donne une touche à une action. Une touche déjà prise change de place avec l'ancienne : aucune action ne
 * reste sans touche. Renvoie `null` si c'est impossible.
 */
export function rebind(keys: KeyMap, action: KeyAction, slot: number, code: string): Rebound | null {
  if (!canBind(action, code) || keys[action][slot] === FIXED_KEY) return null;
  if (keys[action].includes(code)) return { keys, from: null };
  const old = keys[action][slot];
  const next = { ...keys, [action]: [...keys[action]] } as Record<KeyAction, string[]>;
  const from = actionOf(keys, code);
  if (from) {
    const swap = old !== undefined && canBind(from, old);
    if (!swap && keys[from].length < 2) return null;
    next[from] = swap ? keys[from].map((k) => (k === code ? old : k)) : keys[from].filter((k) => k !== code);
  }
  if (old === undefined) next[action].push(code);
  else next[action][slot] = code;
  return { keys: next, from };
}

/** Touches enregistrées : une seule valeur douteuse, et toutes reprennent leur place d'origine. */
export function readKeys(v: unknown): KeyMap {
  const raw = asObject(v);
  const out: Partial<Record<KeyAction, string[]>> = {};
  const seen = new Set<string>();
  for (const action of KEY_ACTIONS) {
    const list = asArray(raw[action]);
    const valid = (k: unknown, i: number): k is string => typeof k === 'string' && !seen.has(k) && (canBind(action, k) || (k === FIXED_KEY && action === 'pause' && i === 0));
    if (!list.length || list.length > KEY_SLOTS) return KEY_BINDINGS;
    for (const [i, k] of list.entries()) {
      if (!valid(k, i)) return KEY_BINDINGS;
      seen.add(k);
    }
    out[action] = list as string[];
  }
  return seen.has(FIXED_KEY) ? (out as KeyMap) : KEY_BINDINGS;
}
