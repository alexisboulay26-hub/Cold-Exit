import { el, icon } from './dom';
import { t } from './i18n';
import { live } from './kit';

/** Fenêtre plus haute que large : demande de tourner l'appareil, ou d'élargir la fenêtre. */
export class TurnNotice {
  private readonly root: HTMLElement;
  private handheld = false;
  private readonly text: HTMLElement;

  constructor(parent: Element) {
    this.root = el('div', 'turn', parent);
    this.root.hidden = true;
    this.root.setAttribute('role', 'alert');
    icon('phone', this.root);
    this.text = live(el('p', '', this.root), () => t(this.handheld ? 'turn.phone' : 'turn.window'));
  }

  get visible(): boolean {
    return !this.root.hidden;
  }

  show(on: boolean, handheld: boolean): void {
    this.handheld = handheld;
    this.root.hidden = !on;
    this.text.textContent = t(handheld ? 'turn.phone' : 'turn.window');
  }
}
