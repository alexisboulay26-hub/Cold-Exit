import { relaunch } from '../app/relaunch';
import { GAME } from '../config/game';
import { el, icon } from './dom';
import { button, tr } from './kit';

/** Le navigateur a retiré l'affichage 3D au jeu : on le dit, et on propose de relancer s'il ne revient pas. */
export class DisplayNotice {
  private readonly root: HTMLElement;
  private readonly again: HTMLButtonElement;
  private timer = 0;

  constructor(parent: Element) {
    this.root = el('div', 'display-lost', parent);
    this.root.hidden = true;
    this.root.setAttribute('role', 'alert');
    icon('alert', this.root);
    tr(el('p', '', this.root), 'display.lost');
    this.again = button(this.root, 'plain', 'display.reload', () => relaunch(true)).root;
  }

  get visible(): boolean {
    return !this.root.hidden;
  }

  show(on: boolean): void {
    window.clearTimeout(this.timer);
    this.root.hidden = !on;
    this.again.hidden = true;
    if (!on) return;
    this.timer = window.setTimeout(() => {
      this.again.hidden = false;
      this.again.focus();
    }, GAME.displayWait * 1000);
  }
}
