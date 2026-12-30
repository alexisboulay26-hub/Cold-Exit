/** Commandes : touches, lissages, tactile, manette. */

export type KeyAction = 'throttle' | 'brake' | 'left' | 'right' | 'handbrake' | 'lights' | 'lookBack' | 'pause';

/** Positions physiques des touches (`event.code`) : identiques en AZERTY et en QWERTY. */
export const KEY_BINDINGS: Record<KeyAction, readonly string[]> = {
  throttle: ['KeyW', 'ArrowUp'],
  brake: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  handbrake: ['Space'],
  lights: ['KeyL'],
  lookBack: ['KeyC'],
  pause: ['Escape', 'KeyP'],
};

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
} as const;
