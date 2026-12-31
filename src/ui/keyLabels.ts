import { KEY_BINDINGS, type KeyAction, type KeyMap } from '../config/input';
import type { KeyLayout, Options } from '../config/options';
import type { InputDevice } from '../input/input';
import { t, type Language, type TextKey } from './i18n';

/** Ce qui est imprimé à chaque position, quand ce n'est pas la lettre QWERTY. */
const MOVED: Record<KeyLayout, Readonly<Record<string, string>>> = {
  qwerty: { Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']', Backslash: '\\', Minus: '-', Equal: '=', Backquote: '`', IntlBackslash: '<' },
  azerty: {
    KeyW: 'Z', KeyA: 'Q', KeyZ: 'W', KeyQ: 'A', KeyM: ',', Comma: ';', Period: ':', Slash: '!', Semicolon: 'M', Quote: 'Ù', BracketLeft: '^', BracketRight: '$', Backslash: '*', Minus: ')', Equal: '=', Backquote: '²',
    IntlBackslash: '<',
  },
  qwertz: {
    KeyY: 'Z', KeyZ: 'Y', Comma: ',', Period: '.', Slash: '-', Semicolon: 'Ö', Quote: 'Ä', BracketLeft: 'Ü', BracketRight: '+', Backslash: '#', Minus: 'ß', Equal: '´', Backquote: '^', IntlBackslash: '<',
  },
};
const NAMED: Readonly<Record<string, string>> = {
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Escape: 'Esc', PageUp: 'Pg ↑', PageDown: 'Pg ↓', Backspace: '⌫',
  NumpadAdd: 'Num +', NumpadSubtract: 'Num −', NumpadMultiply: 'Num ×', NumpadDivide: 'Num ÷', NumpadDecimal: 'Num .',
};
/** Touches dont le nom change avec la langue. */
const SPOKEN: Readonly<Record<string, TextKey>> = { Space: 'key.space', ShiftLeft: 'key.shiftLeft', ShiftRight: 'key.shiftRight', Home: 'key.home', End: 'key.end', Insert: 'key.insert', Delete: 'key.delete' };

/** Clavier choisi dans les options, sinon celui de la langue. */
export const layoutFor = (choice: Options['keyboard'], language: Language): KeyLayout => (choice !== 'auto' ? choice : language === 'fr' ? 'azerty' : 'qwerty');

/** Ce qui est imprimé sur une touche physique. */
export function keyLabel(code: string, layout: KeyLayout): string {
  if (code in SPOKEN) return t(SPOKEN[code]);
  return NAMED[code] ?? MOVED[layout][code] ?? code.replace(/^(Key|Digit)/, '').replace('Numpad', 'Num ');
}

/** Boutons d'une manette, selon ce qui est imprimé dessus. */
const PAD_LABELS: Record<Exclude<KeyAction, 'left' | 'right' | 'fullscreen'>, readonly [string, string]> = {
  throttle: ['RT', 'R2'],
  brake: ['LT', 'L2'],
  handbrake: ['A', '✕'],
  lights: ['Y', '△'],
  lookBack: ['RS', 'R3'],
  pause: ['Start', 'Options'],
};

/** Tout ce qui déclenche une action sur l'appareil du joueur. Le plein écran n'a de touche qu'au clavier. */
export function keysOf(action: KeyAction, device: InputDevice, layout: KeyLayout, playstation: boolean, keys: KeyMap = KEY_BINDINGS): string[] {
  if (device === 'keyboard') return keys[action].map((code) => keyLabel(code, layout));
  if (action === 'fullscreen') return [];
  if (device === 'touch') return [t(`touch.${TOUCH_NAMES[action]}`)];
  if (action === 'left' || action === 'right') return [`${t('pad.stick')} ${action === 'left' ? '←' : '→'}`];
  return [PAD_LABELS[action][playstation ? 1 : 0]];
}

/** Nom d'une commande à l'écran. */
const TOUCH_NAMES = { throttle: 'gas', brake: 'brake', left: 'left', right: 'right', handbrake: 'handbrake', lights: 'lights', lookBack: 'look', pause: 'pause' } as const satisfies Record<Exclude<KeyAction, 'fullscreen'>, string>;

/** Ce que montre une aide : la première touche, ou rien si la commande est déjà à l'écran. */
export function actionLabel(action: KeyAction, device: InputDevice, layout: KeyLayout, playstation: boolean, keys: KeyMap = KEY_BINDINGS): string | null {
  if (device === 'touch') return null;
  // Un seul stick pour les deux côtés.
  if (device === 'gamepad' && action === 'left') return t('pad.stick');
  if (device === 'gamepad' && action === 'right') return null;
  return keysOf(action, device, layout, playstation, keys)[0];
}
