import { TUTORIAL as T } from '../config/tutorial';
import type { DriverIntent } from '../input/intent';
import type { Run } from './run';

/** Aide affichée : accélérer, tourner, frein à main, casser la vue, quitter la zone, planque. */
export type HintId = 'throttle' | 'steer' | 'handbrake' | 'hide' | 'leave' | 'home';

type PoliceHint = 'hide' | 'leave' | 'home';

/**
 * Leçons de la première fuite, dans l'ordre et une à la fois. Les gestes de conduite passent d'abord ;
 * ensuite, l'aide suit ce que fait la police. Aucune n'attend le joueur indéfiniment.
 */
export class Tutorial {
  hint: HintId | null = null;
  private step = 0;
  private shown = 0;
  private held = 0;
  private quiet = 0;
  private readonly spent: Record<PoliceHint, number> = { hide: 0, leave: 0, home: 0 };

  update(dt: number, run: Run, intent: DriverIntent): HintId | null {
    this.hint = run.ended || run.swapping > 0 ? null : this.next(dt, run, intent);
    return this.hint;
  }

  private advance(): null {
    this.step++;
    this.shown = this.held = 0;
    this.quiet = T.gap;
    return null;
  }

  private next(dt: number, run: Run, intent: DriverIntent): HintId | null {
    if (this.quiet > 0) {
      this.quiet -= dt;
      return null;
    }
    const v = run.car.speed;
    if (this.step === 0) {
      if (run.phase === 'wait' && run.waitLeft > T.before) return null;
      return run.time > 0 && v > T.throttle.speed ? this.advance() : 'throttle';
    }
    if (this.step === 1) return this.gesture(dt, 'steer', v > T.steer.from, Math.abs(intent.steer) > T.steer.input, T.steer);
    if (this.step === 2) return this.gesture(dt, 'handbrake', v > T.handbrake.from, intent.handbrake > 0.5, T.handbrake);
    const { mode, zone } = run.police;
    const wanted: PoliceHint | null =
      mode === 'pursuit' ? 'hide' : mode === 'search' ? (zone.contains(run.car.pos.x, run.car.pos.z) ? 'leave' : null) : mode === 'lost' ? 'home' : null;
    if (!wanted || this.spent[wanted] >= T[wanted].patience) return null;
    this.spent[wanted] += dt;
    return wanted;
  }

  /** Aide pour un geste : disparaît dès qu'il est fait, ou après un moment. */
  private gesture(dt: number, id: 'steer' | 'handbrake', fast: boolean, doing: boolean, o: { time: number; patience: number }): HintId | null {
    if (doing && (this.held += dt) >= o.time) return this.advance();
    if (!fast) return this.shown > 0 ? id : null;
    this.shown += dt;
    return this.shown > o.patience ? this.advance() : id;
  }
}
