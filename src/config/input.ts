/** Commandes : touches, lissages, tactile, manette. */

export const KEY_ACTIONS = ['throttle', 'brake', 'left', 'right', 'handbrake', 'lookBack', 'lights', 'pause', 'fullscreen'] as const;
export type KeyAction = (typeof KEY_ACTIONS)[number];
/** Touches de chaque action. Le joueur peut les changer dans les options. */
export type KeyMap = Readonly<Record<KeyAction, readonly string[]>>;

/** Actions qui répondent aussi dans les menus : les flèches et Espace y servent déjà à autre chose. */
export const MENU_KEYS = { actions: ['pause', 'fullscreen'] as readonly KeyAction[], taken: /^(Arrow|Space)/ };

/** Positions physiques des touches (`event.code`) : identiques en AZERTY et en QWERTY. */
export const KEY_BINDINGS: KeyMap = {
  throttle: ['KeyW', 'ArrowUp'],
  brake: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  handbrake: ['Space'],
  lights: ['KeyL'],
  lookBack: ['KeyC'],
  pause: ['Escape', 'KeyP'],
  fullscreen: ['KeyF'],
};

/** Touches par action, au plus. */
export const KEY_SLOTS = 2;
/** Échap met toujours en pause : on ne peut ni la retirer ni la donner à une autre action. */
export const FIXED_KEY = 'Escape';
/**
 * Touches qu'on peut choisir. Entrée et Tabulation servent aux menus ; Ctrl, Alt et la touche système
 * déclenchent des raccourcis du navigateur (Ctrl + W ferme l'onglet) ; les touches F1 à F12 aussi.
 */
export const BINDABLE = /^(Key[A-Z]|Digit\d|Numpad(\d|Add|Subtract|Multiply|Divide|Decimal)|Arrow(Up|Down|Left|Right)|Space|Shift(Left|Right)|Comma|Period|Slash|Semicolon|Quote|Bracket(Left|Right)|Backslash|Minus|Equal|Backquote|IntlBackslash|Page(Up|Down)|Home|End|Insert|Delete|Backspace)$/;

export const INPUT = {
  /**
   * Lissage de la direction au clavier. Une touche est tout ou rien : le volant, lui, met du temps
   * à tourner, d'autant plus que la voiture va vite. Vitesses en « course complète par seconde ».
   */
  keyboardSteering: {
    slowSpeed: 6,
    fastSpeed: 38,
    riseSlow: 5.2,
    riseFast: 2.3,
    fallSlow: 7.5,
    fallFast: 4.2,
    /** Passage direct d'un côté à l'autre : plus vif que la simple montée. */
    crossBoost: 1.55,
  },
  /** Le stick et le volant tactile sont déjà progressifs : lissage léger seulement. */
  analogSteering: { rate: 9, exponent: 1.5, deadZone: 0.12 },
  /** Pédales au clavier : montée rapide mais pas instantanée. */
  pedalRate: { rise: 7, fall: 12 },
  triggerDeadZone: 0.06,
  /** Menus à la manette : inclinaison du stick, attente avant répétition, puis période (s). */
  menu: { tilt: 0.55, first: 0.38, repeat: 0.13 },
  /**
   * Tactile. Volant : course du doigt pour braquer à fond (en unités d'interface), et angle dessiné (°).
   * Le doigt peut se poser n'importe où dans la partie gauche de l'écran, sous cette hauteur.
   */
  touch: { travel: 5.4, exponent: 1.2, angle: 105, zone: { width: 0.46, top: 0.34 } },
} as const;

/** Boutons d'une manette standard (`Gamepad.mapping === 'standard'`). */
export const PAD = {
  axes: { steer: 0, vertical: 1 },
  brake: 6,
  throttle: 7,
  handbrake: 0,
  back: 1,
  lights: 3,
  pause: 9,
  lookBack: 11,
  up: 12,
  down: 13,
  left: 14,
  right: 15,
} as const;
