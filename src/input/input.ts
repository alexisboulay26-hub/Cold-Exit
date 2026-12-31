import type { KeyAction, KeyMap } from '../config/input';
import { Emitter } from '../core/events';
import { driverIntent, type DriverIntent } from './intent';
import { Keyboard } from './keyboard';
import { Pad, type MenuMove } from './pad';

/** Dernier appareil utilisé : les aides et les commandes à l'écran en dépendent. */
export type InputDevice = 'keyboard' | 'gamepad' | 'touch';

export interface InputEvents {
  lights: void;
  pause: void;
  fullscreen: void;
  /** Manette dans un menu : déplacement, validation, retour. */
  menu: { action: MenuMove | 'ok' | 'back' };
  device: { device: InputDevice };
  /** L'application a perdu le focus ou la visibilité. */
  blur: void;
  /** Elle l'a retrouvé. */
  focus: void;
}

/** Commandes à l'écran : les boutons tactiles écrivent ici, voir ui/touchControls.ts. */
export interface TouchDrive {
  throttle: number;
  brake: number;
  steer: number;
  handbrake: number;
  lookBack: boolean;
  /** Le volant est progressif ; les flèches se comportent comme des touches. */
  analog: boolean;
}

/** Réunit tous les appareils en une seule intention de conduite. */
export class Input {
  readonly events = new Emitter<InputEvents>();
  readonly intent: DriverIntent = driverIntent();
  readonly touch: TouchDrive = { throttle: 0, brake: 0, steer: 0, handbrake: 0, lookBack: false, analog: true };
  readonly pad = new Pad();
  lookBack = false;
  /** Commandes de conduite bloquées (menus, publicité). */
  blocked = false;
  /** Tout est bloqué, menus compris : publicité en cours. */
  frozen = false;
  device: InputDevice;
  private readonly keyboard: Keyboard;
  /** Le joueur est ailleurs : autre onglet, autre fenêtre. */
  private away = false;

  constructor() {
    this.device = window.matchMedia('(pointer: coarse)').matches ? 'touch' : 'keyboard';
    this.keyboard = new Keyboard((a) => {
      this.use('keyboard');
      this.press(a);
    });
    window.addEventListener('blur', this.lost);
    window.addEventListener('pagehide', this.lost);
    document.addEventListener('visibilitychange', this.visibility);
    window.addEventListener('focus', this.found);
    // Un geste dans la page prouve qu'on y est revenu, même si le navigateur n'a rien signalé.
    window.addEventListener('pointerdown', this.pointer, true);
    window.addEventListener('keydown', this.found, true);
    window.addEventListener('wheel', this.wheel, { passive: false });
    window.addEventListener('contextmenu', this.menu);
  }

  /** Appui bref, quel que soit l'appareil. */
  press(action: KeyAction): void {
    if (this.frozen) return;
    if (action === 'pause' || action === 'fullscreen') this.events.emit(action, undefined);
    else if (action === 'lights' && !this.blocked) this.events.emit('lights', undefined);
  }

  bind(keys: KeyMap): void {
    this.keyboard.bind(keys);
  }

  private use(device: InputDevice): void {
    if (device === this.device) return;
    this.device = device;
    this.events.emit('device', { device });
  }

  private readonly pointer = (e: PointerEvent): void => {
    this.found();
    if (e.pointerType === 'touch') this.use('touch');
  };

  /** La molette ne fait jamais défiler la page du portail ; une liste plus longue que l'écran, elle, défile. */
  private readonly wheel = (e: WheelEvent): void => {
    for (let n = e.target as Element | null; n; n = n.parentElement) {
      if (n.scrollHeight <= n.clientHeight + 1) continue;
      const { overflowY } = getComputedStyle(n);
      if (overflowY === 'auto' || overflowY === 'scroll') return;
    }
    e.preventDefault();
  };

  /** Un appui long ou un clic droit en pleine conduite n'ouvre rien. */
  private readonly menu = (e: Event): void => e.preventDefault();

  /** Appareil annoncé par le portail, tant que le joueur n'a rien touché. */
  prefer(handheld: boolean): void {
    if (handheld) this.use('touch');
    else if (this.device === 'touch') this.use('keyboard');
  }

  private readonly found = (): void => {
    if (!this.away || document.hidden) return;
    this.away = false;
    this.events.emit('focus', undefined);
  };

  private readonly lost = (): void => {
    this.away = true;
    this.release();
    this.events.emit('blur', undefined);
  };

  private readonly visibility = (): void => {
    if (document.hidden) this.lost();
    else if (document.hasFocus()) this.found();
  };

  /** Relâche toutes les commandes. */
  release(): void {
    this.keyboard.release();
    this.pad.release();
    Object.assign(this.touch, { throttle: 0, brake: 0, steer: 0, handbrake: 0, lookBack: false });
    this.clear();
  }

  private clear(): void {
    const i = this.intent;
    i.throttle = i.brake = i.steer = i.handbrake = 0;
    this.lookBack = false;
  }

  /** À appeler une fois par image, avant la simulation. */
  update(dt: number): void {
    this.readPad(dt);
    if (this.blocked || this.frozen) {
      this.clear();
      return;
    }
    const { keyboard: k, touch: s, intent: i } = this;
    const p = this.pad.drive;
    i.throttle = Math.max(k.held('throttle') ? 1 : 0, p.throttle, s.throttle);
    i.brake = Math.max(k.held('brake') ? 1 : 0, p.brake, s.brake);
    const keys = (k.held('right') ? 1 : 0) - (k.held('left') ? 1 : 0);
    // Les touches passent d'abord, puis le stick, puis l'écran.
    i.steer = keys || p.steer || s.steer;
    i.analogSteer = keys === 0 && (this.device === 'gamepad' || (this.device === 'touch' && s.analog));
    i.handbrake = k.held('handbrake') ? 1 : Math.max(p.handbrake, s.handbrake);
    this.lookBack = k.held('lookBack') || p.lookBack || s.lookBack;
  }

  private readPad(dt: number): void {
    const { pad } = this;
    const g = this.away ? null : Pad.find();
    pad.update(dt, g, g?.id);
    if (pad.used) this.use('gamepad');
    const p = pad.presses;
    if (this.frozen) return;
    if (p.pause) this.press('pause');
    else if (this.blocked) {
      const action = p.move ?? (p.ok ? 'ok' : p.back ? 'back' : null);
      if (action) this.events.emit('menu', { action });
    } else if (p.lights) this.press('lights');
  }

  dispose(): void {
    this.keyboard.dispose();
    window.removeEventListener('blur', this.lost);
    window.removeEventListener('pagehide', this.lost);
    document.removeEventListener('visibilitychange', this.visibility);
    window.removeEventListener('focus', this.found);
    window.removeEventListener('pointerdown', this.pointer, true);
    window.removeEventListener('keydown', this.found, true);
    window.removeEventListener('wheel', this.wheel);
    window.removeEventListener('contextmenu', this.menu);
    this.events.clear();
  }
}
