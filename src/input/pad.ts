import { INPUT, PAD } from '../config/input';
import { clamp01 } from '../core/math';
import type { DriverIntent } from './intent';

export type MenuMove = 'up' | 'down' | 'left' | 'right';

/** Ce qu'une manette vient de demander, une seule fois par appui. */
export interface PadPresses {
  pause: boolean;
  lights: boolean;
  ok: boolean;
  back: boolean;
  move: MenuMove | null;
}

/** Bouton ou gâchette tel que le navigateur le donne. */
export interface PadState {
  buttons: readonly { pressed: boolean; value: number }[];
  axes: readonly number[];
}

/** Zone morte retirée, puis courbe : fin au centre, plein au bord. */
export function stick(raw: number): number {
  const { deadZone, exponent } = INPUT.analogSteering;
  const v = clamp01((Math.abs(raw) - deadZone) / (1 - deadZone));
  return Math.sign(raw) * v ** exponent;
}

export function trigger(raw: number): number {
  return clamp01((raw - INPUT.triggerDeadZone) / (1 - INPUT.triggerDeadZone));
}

/** Manette standard, lue à chaque image. */
export class Pad {
  /** Une manette sert en ce moment : c'est elle que les aides décrivent. */
  used = false;
  readonly drive: Omit<DriverIntent, 'analogSteer'> & { lookBack: boolean } = { throttle: 0, brake: 0, steer: 0, handbrake: 0, lookBack: false };
  readonly presses: PadPresses = { pause: false, lights: false, ok: false, back: false, move: null };
  /** Touches d'une manette PlayStation. */
  playstation = false;

  private was = new Set<number>();
  private holding: MenuMove | null = null;
  private repeatIn = 0;
  /** Boutons enfoncés pendant un menu : ils ne comptent pas pour la conduite avant d'être relâchés. */
  private readonly stale = new Set<number>();

  /** Première manette branchée, si le navigateur les donne. */
  static find(): Gamepad | null {
    try {
      for (const g of navigator.getGamepads()) if (g?.connected && g.mapping === 'standard') return g;
    } catch {
      // Interdit dans certaines pages intégrées : le jeu se joue sans manette.
    }
    return null;
  }

  update(dt: number, pad: PadState | null, id = ''): void {
    const { drive: d, presses: p } = this;
    p.pause = p.lights = p.ok = p.back = false;
    p.move = null;
    this.used = false;
    if (!pad) {
      d.throttle = d.brake = d.steer = d.handbrake = 0;
      d.lookBack = false;
      this.was.clear();
      return;
    }
    this.playstation = /054c|playstation|dualshock|dualsense/i.test(id);
    const now = new Set<number>();
    pad.buttons.forEach((b, i) => {
      if (b.pressed || b.value > 0.5) now.add(i);
    });
    for (const i of this.stale) if (!now.has(i)) this.stale.delete(i);
    const fresh = (i: number): boolean => now.has(i) && !this.was.has(i);
    p.pause = fresh(PAD.pause);
    p.lights = fresh(PAD.lights);
    p.ok = fresh(PAD.handbrake);
    p.back = fresh(PAD.back);

    const held = (i: number): boolean => now.has(i) && !this.stale.has(i);
    d.throttle = trigger(pad.buttons[PAD.throttle]?.value ?? 0);
    d.brake = trigger(pad.buttons[PAD.brake]?.value ?? 0);
    d.steer = stick(pad.axes[PAD.axes.steer] ?? 0) || (held(PAD.right) ? 1 : 0) - (held(PAD.left) ? 1 : 0);
    d.handbrake = held(PAD.handbrake) ? 1 : 0;
    d.lookBack = held(PAD.lookBack);
    p.move = this.menu(dt, now, pad.axes[PAD.axes.steer] ?? 0, pad.axes[PAD.axes.vertical] ?? 0);
    this.used = now.size > 0 || Math.abs(d.steer) > 0.1 || p.move !== null;
    this.was = now;
  }

  /** Croix ou stick : un déplacement à l'appui, puis une répétition. */
  private menu(dt: number, now: ReadonlySet<number>, x: number, y: number): MenuMove | null {
    const { tilt, first, repeat } = INPUT.menu;
    const flat = Math.abs(x) > Math.abs(y);
    const wanted: MenuMove | null =
      now.has(PAD.up) || (!flat && y < -tilt) ? 'up' : now.has(PAD.down) || (!flat && y > tilt) ? 'down' : now.has(PAD.left) || (flat && x < -tilt) ? 'left' : now.has(PAD.right) || (flat && x > tilt) ? 'right' : null;
    if (wanted !== this.holding) {
      this.holding = wanted;
      this.repeatIn = first;
      return wanted;
    }
    if (!wanted || (this.repeatIn -= dt) > 0) return null;
    this.repeatIn = repeat;
    return wanted;
  }

  /** Fin d'un menu ou perte de focus : ce qui est enfoncé devra être relâché avant de compter. */
  release(): void {
    for (const i of this.was) this.stale.add(i);
  }
}
