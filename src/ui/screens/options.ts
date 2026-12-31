import { FIXED_KEY, KEY_ACTIONS, KEY_BINDINGS, KEY_SLOTS, type KeyAction } from '../../config/input';
import { SENSITIVITY, VOLUME_STEP, type KeyLayout, type Options } from '../../config/options';
import { rebind } from '../../input/bindings';
import type { InputDevice } from '../../input/input';
import { el, icon, type IconName } from '../dom';
import { language, t, type TextKey } from '../i18n';
import { isFull, onFull, toggleFull } from '../fullscreen';
import { keyLabel, keysOf, layoutFor } from '../keyLabels';
import { button, empty, headline, live, pick, Screen, tr } from '../kit';

export interface OptionsActions {
  /** Applique et enregistre un réglage. */
  change(patch: Partial<Options>): void;
  /** Fait entendre un volume qui vient de changer. */
  preview(bus: 'effects' | 'sirens'): void;
  back(): void;
}

type Page = 'image' | 'sound' | 'drive' | 'controls' | 'language';
const PAGES: readonly (readonly [Page, IconName])[] = [['image', 'picture'], ['sound', 'sound'], ['drive', 'wheel'], ['controls', 'keys'], ['language', 'globe']];

type Flag = 'abs' | 'tcs' | 'countersteer' | 'shake' | 'calmFlashes' | 'showFps';
type Level = 'music' | 'effects' | 'sirens' | 'sensitivity';

/** Réglages du joueur, en cinq pages qui tiennent sur un petit écran. Tout s'applique aussitôt. */
export class OptionsScreen extends Screen {
  private readonly actions: OptionsActions;
  private readonly tabs: HTMLElement;
  private readonly page: HTMLElement;
  private readonly footer: HTMLElement;
  private options: Options | null = null;
  private device: InputDevice = 'keyboard';
  private playstation = false;
  private current: Page = 'image';
  /** Case de touche qui attend un appui. */
  private listening: { action: KeyAction; slot: number } | null = null;
  private keysText: (() => string) | null = null;
  /** Le navigateur permet le plein écran, et aucun portail ne s'en charge. */
  private readonly fills: boolean;

  constructor(parent: Element, actions: OptionsActions, fills: boolean) {
    super(parent, 'sheet options');
    this.actions = actions;
    this.fills = fills;
    if (fills) onFull(() => this.visible && this.rebuild(() => this.draw()));
    headline(this.root, 'options.title', null);
    this.tabs = el('div', 'tabs', this.root);
    this.page = el('div', 'option-page', this.root);
    this.footer = el('footer', 'actions', this.root);
    button(this.footer, 'go', 'options.done', actions.back);
  }

  fill(options: Options, device: InputDevice, playstation: boolean): void {
    this.options = options;
    this.device = device;
    this.playstation = playstation;
    this.draw();
  }

  override hide(): void {
    this.listen(null);
    super.hide();
  }

  override back(): boolean {
    this.actions.back();
    return true;
  }

  private draw(): void {
    const o = this.options;
    if (!o) return;
    const { tabs, page } = this;
    empty(tabs);
    for (const [id, symbol] of PAGES) {
      const tab = pick(tabs, `page-${id}`, 'tab option-tab', id === this.current, () => {
        this.current = id;
        this.listen(null);
        this.keysText = null;
        this.rebuild(() => this.draw());
      });
      icon(symbol, tab);
      tr(el('b', '', tab), `options.${id}`);
    }
    empty(page);
    page.dataset.page = this.current;
    if (this.current === 'image') {
      this.choice(o, 'quality', 'options.quality', [['auto', 'options.auto'], ['low', 'options.low'], ['medium', 'options.medium'], ['high', 'options.high']]);
      this.flag(o, 'shake');
      this.flag(o, 'calmFlashes');
      this.flag(o, 'showFps');
      if (this.fills) this.toggle('fullscreen', isFull(), toggleFull);
    } else if (this.current === 'sound') {
      for (const bus of ['music', 'effects', 'sirens'] as const) this.slider(o, bus, 0, 1, VOLUME_STEP, (v) => t('unit.percent', { n: Math.round(v * 100) }));
    } else if (this.current === 'drive') {
      this.slider(o, 'sensitivity', SENSITIVITY.min, SENSITIVITY.max, SENSITIVITY.step, (v) => t('unit.percent', { n: Math.round(v * 100) }));
      for (const f of ['abs', 'tcs', 'countersteer'] as const) this.flag(o, f);
    } else if (this.current === 'controls') this.controls(o);
    else {
      this.segments('options.language', [['fr', () => 'Français'], ['en', () => 'English']], language(), (v) => this.set({ language: v }));
      this.choice(o, 'units', 'options.units', [['kmh', 'hud.kmh'], ['mph', 'hud.mph']]);
    }
  }

  private set(patch: Partial<Options>): void {
    this.actions.change(patch);
    this.rebuild(() => this.draw());
  }

  private row(label: TextKey, note: TextKey | null = null): HTMLElement {
    const row = el('div', 'option', this.page);
    const words = el('span', 'option-words', row);
    tr(el('b', '', words), label);
    if (note) tr(el('small', '', words), note);
    return row;
  }

  /** Choix entre quelques valeurs, toutes visibles. */
  private segments<V extends string>(label: TextKey, values: readonly (readonly [V, () => string])[], chosen: V, choose: (v: V) => void): void {
    const box = el('span', 'segments', this.row(label));
    for (const [v, text] of values) live(pick(box, `${label}-${v}`, 'segment', v === chosen, () => choose(v)), text);
  }

  private choice<K extends 'quality' | 'units' | 'touchSteering'>(o: Options, key: K, label: TextKey, values: readonly (readonly [Options[K], TextKey])[]): void {
    this.segments(label, values.map(([v, k]) => [v, () => t(k)] as const), o[key], (v) => this.set({ [key]: v }));
  }

  private flag(o: Options, key: Flag): void {
    this.toggle(key, o[key], () => this.set({ [key]: !o[key] }));
  }

  private toggle(key: Flag | 'fullscreen', on: boolean, act: () => void): void {
    const row = this.row(`options.${key}`, `options.${key}.note`);
    const e = el('button', 'switch', row);
    e.type = 'button';
    e.dataset.key = `flag-${key}`;
    e.setAttribute('role', 'switch');
    e.setAttribute('aria-checked', String(on));
    live(e, () => t(on ? 'options.on' : 'options.off'));
    e.setAttribute('aria-label', t(`options.${key}`));
    e.addEventListener('click', act);
  }

  private slider(o: Options, key: Level, min: number, max: number, step: number, text: (v: number) => string): void {
    const row = this.row(`options.${key}`);
    const e = el('input', 'slider', row);
    Object.assign(e, { type: 'range', min: String(min), max: String(max), step: String(step), value: String(o[key]) });
    e.dataset.key = `level-${key}`;
    e.setAttribute('aria-label', t(`options.${key}`));
    const value = el('b', 'option-value', row);
    const show = (): void => {
      const v = Number(e.value);
      value.textContent = text(v);
      e.style.setProperty('--fill', `${((v - min) / (max - min)) * 100}%`);
      e.setAttribute('aria-valuetext', text(v));
    };
    show();
    e.addEventListener('input', () => {
      show();
      this.actions.change({ [key]: Number(Number(e.value).toFixed(2)) });
      if (key === 'effects' || key === 'sirens') this.actions.preview(key);
    });
  }

  /** Commandes de l'appareil utilisé, dessinées comme elles sont imprimées. Au clavier, chaque touche se change. */
  private controls(o: Options): void {
    const { page, device } = this;
    const layout = layoutFor(o.keyboard, language());
    if (device === 'touch') this.choice(o, 'touchSteering', 'options.touchSteering', [['wheel', 'options.wheel'], ['arrows', 'options.arrows']]);
    if (device === 'keyboard') this.segments('options.keyboard', [['azerty', () => 'AZERTY'], ['qwerty', () => 'QWERTY'], ['qwertz', () => 'QWERTZ']], layout, (v) => this.set({ keyboard: v }));
    const table = el('dl', 'bindings', page);
    for (const action of KEY_ACTIONS) {
      if (action === 'fullscreen' && (device !== 'keyboard' || !this.fills)) continue;
      const line = el('div', '', table);
      tr(el('dt', '', line), `action.${action}`);
      const caps = el('dd', 'keycaps', line);
      if (device === 'keyboard') this.caps(caps, o, action, layout);
      else for (const n of keysOf(action, device, layout, this.playstation)) el('kbd', 'keycap', caps, n);
    }
    if (device !== 'keyboard') return;
    const foot = el('div', 'keys-foot', page);
    live(el('p', 'info', foot), this.keysText ?? (() => t('options.keysNote')));
    const reset = button(foot, 'plain', 'options.keysReset', () => {
      this.listen(null);
      this.keysText = null;
      this.set({ keys: KEY_BINDINGS });
    });
    reset.root.dataset.key = 'keys-reset';
    reset.root.disabled = KEY_ACTIONS.every((a) => o.keys[a].join() === KEY_BINDINGS[a].join());
  }

  /** Les touches d'une action : un clic, puis la nouvelle touche. */
  private caps(parent: Element, o: Options, action: KeyAction, layout: KeyLayout): void {
    const keys = o.keys[action];
    for (let slot = 0; slot < Math.min(KEY_SLOTS, keys.length + 1); slot++) {
      const code = keys[slot];
      if (code === FIXED_KEY) {
        el('kbd', 'keycap', parent, keyLabel(code, layout));
        continue;
      }
      const waiting = this.listening?.action === action && this.listening.slot === slot;
      const cap = el('button', 'keycap', parent, waiting ? '…' : code ? keyLabel(code, layout) : '+');
      cap.type = 'button';
      cap.dataset.key = `key-${action}-${slot}`;
      cap.dataset.on = waiting ? '1' : '0';
      if (!code) cap.classList.add('spare');
      cap.setAttribute('aria-label', `${t(`action.${action}`)} : ${code ? keyLabel(code, layout) : t('options.keysAdd')}`);
      cap.addEventListener('click', () => {
        this.listen({ action, slot });
        this.keysText = () => t('options.keysListen', { action: t(`action.${action}`) });
        this.rebuild(() => this.draw());
      });
    }
  }

  /** Attend la nouvelle touche, avant que le jeu ou les menus ne la voient. */
  private listen(wanted: { action: KeyAction; slot: number } | null): void {
    this.listening = wanted;
    window.removeEventListener('keydown', this.capture, true);
    if (wanted) window.addEventListener('keydown', this.capture, true);
  }

  private readonly capture = (e: KeyboardEvent): void => {
    e.preventDefault();
    e.stopImmediatePropagation();
    const { listening, options: o } = this;
    if (e.repeat || !listening || !o) return;
    // Un bouton actif réagirait au relâchement d'Espace.
    window.addEventListener('keyup', (up) => up.preventDefault(), { capture: true, once: true });
    const { action, slot } = listening;
    const result = e.code === FIXED_KEY ? null : rebind(o.keys, action, slot, e.code);
    if (!result && e.code !== FIXED_KEY) {
      this.keysText = () => t('options.keysRefused');
      this.rebuild(() => this.draw());
      return;
    }
    this.listen(null);
    this.keysText = null;
    if (result) {
      const { from } = result;
      const key = (): string => keyLabel(e.code, layoutFor(o.keyboard, language()));
      this.keysText = () => (from ? t('options.keysSwap', { action: t(`action.${action}`), key: key(), other: t(`action.${from}`) }) : t('options.keysDone', { action: t(`action.${action}`), key: key() }));
      this.actions.change({ keys: result.keys });
    }
    this.rebuild(() => this.draw());
  };
}
