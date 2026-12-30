import type { KeyAction } from '../config/input';
import { Emitter } from '../core/events';
import { driverIntent, type DriverIntent } from './intent';
import { Keyboard } from './keyboard';

export interface InputEvents {
  lights: void;
  pause: void;
  /** L'application a perdu le focus ou la visibilité. */
  blur: void;
}

/** Réunit tous les appareils en une seule intention de conduite. */
export class Input {
  readonly events = new Emitter<InputEvents>();
  readonly intent: DriverIntent = driverIntent();
  lookBack = false;
  /** Commandes de conduite bloquées (menus, publicité). */
  blocked = false;
  private readonly keyboard: Keyboard;

  constructor() {
    this.keyboard = new Keyboard((a) => this.press(a));
    window.addEventListener('blur', this.lost);
    window.addEventListener('pagehide', this.lost);
    document.addEventListener('visibilitychange', this.visibility);
  }

  private press(action: KeyAction): void {
    if (action === 'pause') this.events.emit('pause', undefined);
    else if (action === 'lights' && !this.blocked) this.events.emit('lights', undefined);
  }

  private readonly lost = (): void => {
    this.release();
    this.events.emit('blur', undefined);
  };

  private readonly visibility = (): void => {
    if (document.hidden) this.lost();
  };

  /** Relâche toutes les commandes. */
  release(): void {
    this.keyboard.release();
    this.clear();
  }

  private clear(): void {
    const i = this.intent;
    i.throttle = i.brake = i.steer = i.handbrake = 0;
    this.lookBack = false;
  }

  /** À appeler une fois par image, avant la simulation. */
  update(): void {
    if (this.blocked) {
      this.clear();
      return;
    }
    const k = this.keyboard;
    const i = this.intent;
    i.throttle = k.held('throttle') ? 1 : 0;
    i.brake = k.held('brake') ? 1 : 0;
    i.steer = (k.held('right') ? 1 : 0) - (k.held('left') ? 1 : 0);
    i.handbrake = k.held('handbrake') ? 1 : 0;
    i.analogSteer = false;
    this.lookBack = k.held('lookBack');
  }

  dispose(): void {
    this.keyboard.dispose();
    window.removeEventListener('blur', this.lost);
    window.removeEventListener('pagehide', this.lost);
    document.removeEventListener('visibilitychange', this.visibility);
    this.events.clear();
  }
}
