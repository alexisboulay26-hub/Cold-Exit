import type { Contract } from '../../config/contracts';
import type { TouchSteering } from '../../config/options';
import { aimEarned, objectivesOf } from '../../gameplay/objectives';
import type { RunTally } from '../../gameplay/run';
import { contractName, goalText, xpText } from '../describe';
import { el, icon } from '../dom';
import { formatMoney } from '../i18n';
import { button, empty, live, pick, Screen, tr } from '../kit';

export interface PauseActions {
  resume(): void;
  abandon(): void;
  options(): void;
  /** Volant ou flèches, au doigt. */
  steering(mode: TouchSteering): void;
}

/** Pause : le jeu reste visible derrière, assombri. */
export class PauseScreen extends Screen {
  private readonly actions: PauseActions;
  private readonly about: HTMLElement;
  private readonly aims: HTMLElement;
  private readonly steering: HTMLElement;

  constructor(parent: Element, actions: PauseActions) {
    super(parent, 'pause');
    this.actions = actions;
    const column = el('div', 'pause-column', this.root);
    tr(el('h1', '', column), 'pause.title');
    this.about = el('p', '', column);
    this.aims = el('ul', 'notes aims', column);
    button(column, 'go', 'pause.resume', actions.resume, 'play');
    this.steering = el('div', 'steering', column);
    button(column, 'plain', 'options.title', actions.options, 'gear');
    button(column, 'plain', 'pause.abandon', actions.abandon, 'cross');
  }

  /** Rappelle le contrat en cours et ses objectifs, avec ceux qui sont déjà acquis. */
  fill(c: Contract, tally: RunTally): void {
    live(this.about, () => contractName(c));
    const { aims } = this;
    empty(aims);
    const line = (text: () => string, done: boolean): void => {
      const li = el('li', done ? 'good' : '', aims);
      icon(done ? 'check' : 'flag', li);
      live(el('span', '', li), text);
    };
    const { goal } = c;
    if (goal) line(() => `${goalText(goal)} : +${formatMoney(Math.round(c.pay * goal.bonus))}`, aimEarned(goal, tally));
    for (const o of objectivesOf(c)) line(() => `${goalText(o)} : ${xpText(o.xp)}`, aimEarned(o, tally));
  }

  /** Direction au doigt, à portée de main ; rien au clavier ni à la manette. */
  offer(mode: TouchSteering | null): void {
    const { steering } = this;
    this.rebuild(() => {
      empty(steering);
      steering.hidden = !mode;
      if (!mode) return;
      for (const id of ['wheel', 'arrows'] as const) {
        const e = pick(steering, `steering-${id}`, 'big', id === mode, () => {
          this.actions.steering(id);
          this.offer(id);
        });
        icon(id, e);
        tr(el('b', '', e), `options.${id}`);
      }
    });
  }

  override back(): boolean {
    this.actions.resume();
    return true;
  }
}
