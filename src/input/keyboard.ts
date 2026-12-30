import { KEY_BINDINGS, type KeyAction } from '../config/input';

const ACTION_OF = new Map<string, KeyAction>();
for (const action of Object.keys(KEY_BINDINGS) as KeyAction[]) for (const code of KEY_BINDINGS[action]) ACTION_OF.set(code, action);

/** Touches qui feraient défiler la page hôte. */
const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'PageUp', 'PageDown', 'Home', 'End']);

const isControl = (t: EventTarget | null): boolean =>
  t instanceof HTMLElement && (t.tagName === 'BUTTON' || t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA');

/** Clavier par positions physiques. Aucune touche ne reste enfoncée après une perte de focus. */
export class Keyboard {
  private readonly down = new Set<string>();
  private readonly onPress: (action: KeyAction) => void;

  constructor(onPress: (action: KeyAction) => void) {
    this.onPress = onPress;
    window.addEventListener('keydown', this.keydown);
    window.addEventListener('keyup', this.keyup);
  }

  private readonly keydown = (e: KeyboardEvent): void => {
    // Dans un menu, Espace et les flèches gardent leur rôle sur le bouton ou le curseur actif.
    if (SCROLL_KEYS.has(e.code) && !isControl(e.target)) e.preventDefault();
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    const action = ACTION_OF.get(e.code);
    if (!action) return;
    this.down.add(e.code);
    this.onPress(action);
  };

  private readonly keyup = (e: KeyboardEvent): void => {
    this.down.delete(e.code);
  };

  held(action: KeyAction): boolean {
    for (const code of KEY_BINDINGS[action]) if (this.down.has(code)) return true;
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
