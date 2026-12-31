import { INPUT } from '../config/input';
import type { TouchSteering } from '../config/options';
import { clamp } from '../core/math';
import type { HintId } from '../gameplay/tutorial';
import type { Input } from '../input/input';
import { el, icon, setData, type IconName } from './dom';
import { t, type TextKey } from './i18n';
import { live } from './kit';
import './touch.css';

const T = INPUT.touch;

/** Commande que montre chaque aide de la première fuite. */
const POINTED: Partial<Record<HintId, string>> = { throttle: 'gas', steer: 'steer', handbrake: 'handbrake' };

/**
 * Commandes à l'écran. Chaque doigt garde ce qu'il a touché, même s'il en sort : on peut tourner,
 * accélérer et tirer le frein à main en même temps. Un pouce peut glisser d'une pédale à l'autre.
 */
export class TouchControls {
  readonly root: HTMLElement;
  private readonly input: Input;
  private readonly zone: HTMLElement;
  private readonly wheel: HTMLElement;
  private readonly arrows: Record<'left' | 'right', HTMLElement>;
  private readonly pedals: Record<'brake' | 'gas', HTMLElement>;
  private readonly holds: { e: HTMLElement; fingers: Set<number>; set: (on: boolean) => void }[] = [];
  private mode: TouchSteering = 'wheel';
  /** Doigt du volant et point où il s'est posé, puis doigts des flèches et des pédales. */
  private grip: { id: number; from: number } | null = null;
  private readonly steering = new Map<number, 'left' | 'right'>();
  private readonly feet = new Map<number, 'brake' | 'gas'>();

  constructor(parent: Element, input: Input) {
    this.input = input;
    this.root = el('div', 'touch-controls', parent);
    this.root.hidden = true;

    this.zone = el('div', 'steer-zone', this.root);
    this.zone.style.width = `${T.zone.width * 100}%`;
    this.zone.style.top = `${T.zone.top * 100}%`;
    this.wheel = el('div', 'touch-wheel', this.zone);
    icon('wheel', this.wheel);
    const pair = el('div', 'touch-arrows', this.zone);
    this.arrows = { left: this.key(pair, 'arrow', 'left', 'touch.left'), right: this.key(pair, 'arrow', 'right', 'touch.right') };
    this.track(this.zone, (e) => this.steerDown(e), (e) => this.steerMove(e), (id) => this.steerUp(id));

    const floor = el('div', 'touch-pedals', this.root);
    this.pedals = { brake: this.key(floor, 'pedal brake', null, 'touch.brake'), gas: this.key(floor, 'pedal gas', null, 'touch.gas') };
    this.track(floor, (e) => this.foot(e), (e) => this.feet.has(e.pointerId) && this.foot(e), (id) => {
      this.feet.delete(id);
      this.press();
    });

    this.hold('handbrake', 'handbrake', 'touch.handbrake', (on) => (input.touch.handbrake = on ? 1 : 0));
    this.hold('look', 'mirror', 'touch.look', (on) => (input.touch.lookBack = on));
    this.tap('lamp', 'lamp', 'touch.lights', () => input.press('lights'));
    this.tap('stop', 'pause', 'touch.pause', () => input.press('pause'));
    input.events.on('blur', () => this.release());
  }

  private key(parent: Element, className: string, symbol: IconName | null, label: TextKey): HTMLElement {
    const e = el('div', `touch-key ${className}`, parent);
    e.setAttribute('role', 'button');
    if (symbol) icon(symbol, e);
    // Le nom est lu par les lecteurs d'écran ; les pédales le montrent aussi.
    live(el('span', symbol ? 'hidden-text' : '', e), () => t(label));
    return e;
  }

  /** Suit les doigts posés sur un élément, où qu'ils aillent ensuite. */
  private track(e: HTMLElement, down: (e: PointerEvent) => void, move: (e: PointerEvent) => void, up: (id: number) => void): void {
    e.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      try {
        e.setPointerCapture(ev.pointerId);
      } catch {
        // Doigt déjà levé : l'appui compte quand même, puis se relâche.
      }
      down(ev);
    });
    e.addEventListener('pointermove', move);
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) e.addEventListener(type, (ev) => up((ev as PointerEvent).pointerId));
  }

  private hold(name: string, symbol: IconName, label: TextKey, set: (on: boolean) => void): void {
    const e = this.key(this.root, `round ${name}`, symbol, label);
    const h = { e, fingers: new Set<number>(), set };
    this.holds.push(h);
    const apply = (): void => {
      set(h.fingers.size > 0);
      setData(e, 'on', h.fingers.size ? '1' : '0');
    };
    this.track(e, (ev) => {
      h.fingers.add(ev.pointerId);
      apply();
    }, () => undefined, (id) => {
      h.fingers.delete(id);
      apply();
    });
  }

  private tap(name: string, symbol: IconName, label: TextKey, act: () => void): void {
    const e = this.key(this.root, `round ${name}`, symbol, label);
    e.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      act();
    });
  }

  // --- direction ---------------------------------------------------------------------

  private steerDown(e: PointerEvent): void {
    if (this.mode === 'arrows') this.arrow(e);
    else if (!this.grip) {
      this.grip = { id: e.pointerId, from: e.clientX };
      this.turn(0);
    }
  }

  private steerMove(e: PointerEvent): void {
    if (this.mode === 'arrows') {
      if (this.steering.has(e.pointerId)) this.arrow(e);
      return;
    }
    const { grip } = this;
    if (grip?.id !== e.pointerId) return;
    const travel = T.travel * Number.parseFloat(getComputedStyle(this.root).fontSize);
    // Au-delà du braquage complet, le point de départ suit le doigt : revenir en arrière répond aussitôt.
    grip.from = clamp(grip.from, e.clientX - travel, e.clientX + travel);
    this.turn((e.clientX - grip.from) / travel);
  }

  private steerUp(id: number): void {
    this.steering.delete(id);
    if (this.grip?.id === id) this.grip = null;
    if (this.mode === 'arrows') this.point();
    else if (!this.grip) this.turn(0);
  }

  private turn(v: number): void {
    this.input.touch.steer = Math.sign(v) * Math.abs(v) ** T.exponent;
    this.wheel.style.transform = `rotate(${(v * T.angle).toFixed(1)}deg)`;
    setData(this.wheel, 'on', this.grip ? '1' : '0');
  }

  /** Flèche la plus proche du doigt : on passe de l'une à l'autre sans lever le pouce. */
  private arrow(e: PointerEvent): void {
    const l = this.arrows.left.getBoundingClientRect();
    const r = this.arrows.right.getBoundingClientRect();
    this.steering.set(e.pointerId, e.clientX < (l.right + r.left) / 2 ? 'left' : 'right');
    this.point();
  }

  private point(): void {
    const sides = [...this.steering.values()];
    const left = sides.includes('left');
    const right = sides.includes('right');
    this.input.touch.steer = Number(right) - Number(left);
    setData(this.arrows.left, 'on', left ? '1' : '0');
    setData(this.arrows.right, 'on', right ? '1' : '0');
  }

  // --- pédales -----------------------------------------------------------------------

  private foot(e: PointerEvent): void {
    const b = this.pedals.brake.getBoundingClientRect();
    const g = this.pedals.gas.getBoundingClientRect();
    this.feet.set(e.pointerId, e.clientX < (b.right + g.left) / 2 ? 'brake' : 'gas');
    this.press();
  }

  private press(): void {
    const down = [...this.feet.values()];
    const { touch } = this.input;
    touch.throttle = down.includes('gas') ? 1 : 0;
    touch.brake = down.includes('brake') ? 1 : 0;
    setData(this.pedals.gas, 'on', String(touch.throttle));
    setData(this.pedals.brake, 'on', String(touch.brake));
  }

  // --- affichage -----------------------------------------------------------------------

  setSteering(mode: TouchSteering): void {
    this.mode = mode;
    this.root.dataset.steering = mode;
    this.input.touch.analog = mode === 'wheel';
    this.release();
  }

  show(visible: boolean): void {
    if (this.root.hidden === !visible) return;
    this.root.hidden = !visible;
    this.release();
  }

  /** Fait battre la commande dont parle l'aide affichée. */
  highlight(hint: HintId | null): void {
    setData(this.root, 'point', (hint && POINTED[hint]) ?? '');
  }

  /** Oublie tous les doigts : pause, menu, perte de focus. */
  release(): void {
    this.grip = null;
    this.steering.clear();
    this.feet.clear();
    this.turn(0);
    this.point();
    this.press();
    for (const h of this.holds) {
      h.fingers.clear();
      h.set(false);
      setData(h.e, 'on', '0');
    }
  }
}
