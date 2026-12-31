import { el, icon, type IconName } from './dom';
import { formatMoney, onLanguage, t, type TextKey } from './i18n';

const lively = new Map<Element, () => string>();
onLanguage(() => {
  for (const [e, text] of lively) {
    if (e.isConnected) e.textContent = text();
    else lively.delete(e);
  }
});

/** Texte calculé, recalculé tout seul quand la langue change. */
export function live<E extends Element>(e: E, text: () => string): E {
  lively.set(e, text);
  e.textContent = text();
  return e;
}

/** Vide un bloc avant de le reconstruire, et oublie ses anciens textes. */
export function empty(e: Element): void {
  e.replaceChildren();
  for (const k of lively.keys()) if (!k.isConnected) lively.delete(k);
}

/** Texte traduit, retraduit tout seul quand la langue change. */
export const tr = <E extends Element>(e: E, key: TextKey, vars?: Record<string, string | number>): E => live(e, () => t(key, vars));

/** `go` : action principale, verte. `reward` : vidéo facultative, jamais verte. */
export type ButtonKind = 'go' | 'plain' | 'quiet' | 'reward';

export interface Button {
  root: HTMLButtonElement;
  label: HTMLElement;
}

export function button(parent: Element, kind: ButtonKind, key: TextKey, onClick: () => void, symbol?: IconName): Button {
  const root = el('button', `btn btn-${kind}`, parent);
  root.type = 'button';
  if (symbol) icon(symbol, root);
  const label = tr(el('span', '', root), key);
  root.addEventListener('click', () => onClick());
  return { root, label };
}

/** Case à choisir : fond clair quand elle est choisie. `key` retrouve la case après une reconstruction. */
export function pick(parent: Element, key: string, className: string, on: boolean, onClick: () => void): HTMLButtonElement {
  const e = el('button', `pick ${className}`.trim(), parent);
  e.type = 'button';
  e.dataset.key = key;
  e.setAttribute('aria-pressed', String(on));
  e.addEventListener('click', onClick);
  return e;
}

/** Suite de repères pleins puis vides : niveau d'amélioration, risque. */
export function pips(parent: Element, value: number, max: number, label: string, className = 'pips'): HTMLElement {
  const e = el('span', className, parent);
  e.setAttribute('role', 'img');
  e.setAttribute('aria-label', label);
  for (let i = 0; i < max; i++) el('i', i < value ? 'full' : '', e);
  return e;
}

/** Pastille : nombre de choses qui attendent le joueur. */
export function badge(parent: Element, count: number, label?: () => string): HTMLElement {
  const e = el('i', 'badge', parent, String(count));
  if (label) live(el('span', 'hidden-text', parent), label);
  return e;
}

/** Bandeau de titre d'un écran, avec l'argent du joueur à droite. */
export function headline(parent: Element, key: TextKey, money: number | null): HTMLElement {
  const head = el('header', 'headline', parent);
  tr(el('h1', 'plaque', head), key);
  if (money !== null) live(el('b', 'money', head), () => formatMoney(money));
  return head;
}

/** Ligne « intitulé, valeur ». */
export function fact(parent: Element, key: TextKey, value: () => string): HTMLElement {
  const row = el('div', 'fact', parent);
  tr(el('span', '', row), key);
  return live(el('b', '', row), value);
}

/** Écran plein cadre, au-dessus du jeu. Un seul est visible à la fois. */
export abstract class Screen {
  readonly root: HTMLElement;

  constructor(parent: Element, className: string) {
    this.root = el('section', `screen ${className}`, parent);
    this.root.hidden = true;
  }

  get visible(): boolean {
    return !this.root.hidden;
  }

  show(): void {
    this.root.hidden = false;
    this.focus();
  }

  hide(): void {
    this.root.hidden = true;
  }

  /** Bouton vert, ou à défaut le premier bouton utilisable. */
  get main(): HTMLButtonElement | null {
    return this.root.querySelector<HTMLButtonElement>('.btn-go:not(:disabled)') ?? this.root.querySelector<HTMLButtonElement>('.btn:not(:disabled)');
  }

  /** Place le clavier et la manette sur l'action principale. */
  focus(): void {
    this.main?.focus({ preventScroll: true });
  }

  /** Reconstruit une partie de l'écran sans perdre le choix actif au clavier. */
  protected rebuild(build: () => void): void {
    const active = document.activeElement;
    const key = active instanceof HTMLElement && this.root.contains(active) ? active.dataset.key : undefined;
    build();
    if (!key) return;
    const next = this.root.querySelector<HTMLButtonElement>(`[data-key="${key}"]`);
    if (next && !next.disabled) next.focus({ preventScroll: true });
    else this.focus();
  }

  /** Touche Échap ou bouton B. Renvoie `false` si l'écran n'a pas de retour. */
  back(): boolean {
    return false;
  }
}
