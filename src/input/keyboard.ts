import { KEY_BINDINGS, type KeyAction, type KeyMap } from '../config/input';
import { actionOf } from './bindings';

/** Touches qui feraient défiler la page hôte. */
const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'PageUp', 'PageDown', 'Home', 'End']);

/** Un curseur ou un champ garde ses touches ; un bouton ne garde que Espace. */
const keepsKey = (t: EventTarget | null, code: string): boolean =>
  t instanceof HTMLElement && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA' || (t.tagName === 'BUTTON' && code === 'Space'));

/** Clavier par positions physiques. Aucune touche ne reste enfoncée après une perte de focus. */
export class Keyboard {
  private readonly down = new Set<string>();
  private readonly onPress: (action: KeyAction) => void;
  private keys: KeyMap = KEY_BINDINGS;

  constructor(onPress: (action: KeyAction) => void) {
    this.onPress = onPress;
    window.addEventListener('keydown', this.keydown);
    window.addEventListener('keyup', this.keyup);
  }

  /** Touches choisies par le joueur. */
  bind(keys: KeyMap): void {
    if (keys === this.keys) return;
    this.keys = keys;
    this.release();
  }

  private readonly keydown = (e: KeyboardEvent): void => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const action = actionOf(this.keys, e.code);
    // Une touche du jeu n'ouvre rien d'autre : ni défilement, ni recherche rapide du navigateur.
    if ((action || SCROLL_KEYS.has(e.code)) && !keepsKey(e.target, e.code)) e.preventDefault();
    if (e.repeat || !action) return;
    this.down.add(e.code);
    this.onPress(action);
  };

  private readonly keyup = (e: KeyboardEvent): void => {
    this.down.delete(e.code);
  };

  held(action: KeyAction): boolean {
    for (const code of this.keys[action]) if (this.down.has(code)) return true;
    return false;
  }

  get active(): boolean {
    return this.down.size > 0;
  }

  release(): void {
    this.down.clear();
  }

  dispose(): void {
    window.removeEventListener('keydown', this.keydown);
    window.removeEventListener('keyup', this.keyup);
  }
}
