import type { KeyAction } from '../../config/input';
import type { Options, TouchSteering } from '../../config/options';
import type { InputDevice } from '../../input/input';
import { el, icon, type IconName } from '../dom';
import { language, type Language, type TextKey } from '../i18n';
import { keysOf, layoutFor } from '../keyLabels';
import { button, empty, pick, Screen, tr } from '../kit';

export interface WelcomeActions {
  /** Applique et enregistre un réglage. */
  change(patch: Partial<Options>): void;
  play(): void;
}

const LANGUAGES: readonly (readonly [Language, string])[] = [['fr', 'Français'], ['en', 'English']];
const STEERING: readonly (readonly [TouchSteering, IconName])[] = [['wheel', 'wheel'], ['arrows', 'arrows']];
/** Commandes à connaître avant de partir. */
const SHOWN: readonly KeyAction[] = ['throttle', 'brake', 'left', 'right', 'handbrake'];

/** Premier écran d'une nouvelle partie : la langue, déjà choisie d'après le navigateur, et un seul bouton. */
export class WelcomeScreen extends Screen {
  private readonly actions: WelcomeActions;
  private readonly box: HTMLElement;
  private options: Options | null = null;
  private device: InputDevice = 'keyboard';
  private playstation = false;

  constructor(parent: Element, actions: WelcomeActions) {
    super(parent, 'welcome');
    this.actions = actions;
    this.box = el('div', 'welcome-box', this.root);
  }

  fill(options: Options, device: InputDevice, playstation: boolean): void {
    this.options = options;
    this.device = device;
    this.playstation = playstation;
    this.rebuild(() => this.draw());
  }

  private draw(): void {
    const { box, options: o, device } = this;
    if (!o) return;
    empty(box);
    el('h1', 'welcome-title', box, 'Cold Exit');
    const languages = this.row('welcome.language');
    for (const [id, name] of LANGUAGES) {
      const e = pick(languages, `language-${id}`, 'big', language() === id, () => this.set({ language: id }));
      e.lang = id;
      el('b', '', e, name);
    }
    if (device === 'touch') {
      const steering = this.row('welcome.steering');
      for (const [id, symbol] of STEERING) {
        const e = pick(steering, `steering-${id}`, 'big', o.touchSteering === id, () => this.set({ touchSteering: id }));
        icon(symbol, e);
        tr(el('b', '', e), `options.${id}`);
      }
    } else {
      const keys = this.row('welcome.keys');
      keys.classList.add('welcome-keys');
      for (const action of SHOWN) {
        const item = el('span', '', keys);
        const [first] = keysOf(action, device, layoutFor(o.keyboard, language()), this.playstation, o.keys);
        el('kbd', 'keycap', item, first);
        tr(el('small', '', item), `action.${action}`);
      }
    }
    const actions = el('footer', 'actions', box);
    tr(el('p', 'info dim', actions), 'welcome.note');
    button(actions, 'go', 'welcome.play', this.actions.play).root.dataset.key = 'play';
  }

  private row(label: TextKey): HTMLElement {
    const row = el('section', 'welcome-row', this.box);
    tr(el('h2', '', row), label);
    return el('div', 'welcome-picks', row);
  }

  private set(patch: Partial<Options>): void {
    this.actions.change(patch);
    this.rebuild(() => this.draw());
  }
}
