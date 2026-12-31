import { moveFocus } from './focus';
import type { MenuMove } from '../input/pad';
import type { Screen } from './kit';

const ARROWS: Record<string, readonly [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

const PAD_STEPS: Record<MenuMove, readonly [number, number]> = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };

/** Déplacement dans les menus au clavier et à la manette. Les curseurs gardent les flèches gauche et droite. */
export class Navigator {
  private readonly current: () => Screen | null;

  constructor(current: () => Screen | null) {
    this.current = current;
    window.addEventListener('keydown', this.keydown);
  }

  private readonly keydown = (e: KeyboardEvent): void => {
    const step = ARROWS[e.code];
    const screen = this.current();
    if (!screen) return;
    // Un clic dans le vide a retiré le choix actif : le clavier repart de l'action principale.
    if (!screen.root.contains(document.activeElement)) {
      if (step) screen.focus();
      else if (e.code === 'Enter' && !e.repeat) screen.main?.click();
      if (step || e.code === 'Enter') e.preventDefault();
      return;
    }
    if (!step) return;
    const slider = e.target instanceof HTMLInputElement && e.target.type === 'range';
    if (slider && step[0] !== 0) return;
    e.preventDefault();
    moveFocus(screen.root, step[0], step[1]);
  };

  /** Même chose à la manette. Un curseur se règle avec gauche et droite. */
  pad(action: MenuMove | 'ok' | 'back'): void {
    const screen = this.current();
    if (!screen) return;
    if (action === 'back') {
      screen.back();
      return;
    }
    const active = document.activeElement;
    const inside = active instanceof HTMLElement && screen.root.contains(active);
    if (action === 'ok') {
      if (inside) active.click();
      else screen.main?.click();
      return;
    }
    if (!inside) {
      screen.focus();
      return;
    }
    const [dx, dy] = PAD_STEPS[action];
    if (active instanceof HTMLInputElement && active.type === 'range' && dx !== 0) {
      if (dx > 0) active.stepUp();
      else active.stepDown();
      active.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    moveFocus(screen.root, dx, dy);
  }

  dispose(): void {
    window.removeEventListener('keydown', this.keydown);
  }
}
