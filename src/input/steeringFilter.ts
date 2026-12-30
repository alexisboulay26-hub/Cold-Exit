import { INPUT } from '../config/input';
import { approach, clamp, lerp, smoothstep } from '../core/math';

/** Transforme une touche (tout ou rien) ou un stick en un volant crédible. */
export class SteeringFilter {
  value = 0;

  /**
   * `raw` : -1 à 1. `speed` : vitesse en m/s. `sensitivity` : réglage du joueur (1 par défaut).
   * `analog` : la source est déjà progressive.
   */
  update(raw: number, speed: number, dt: number, sensitivity: number, analog: boolean): number {
    const target = clamp(raw, -1, 1);
    if (analog) {
      this.value = approach(this.value, target, INPUT.analogSteering.rate * sensitivity * dt);
      return this.value;
    }
    const k = INPUT.keyboardSteering;
    const t = smoothstep(k.slowSpeed, k.fastSpeed, Math.abs(speed));
    const rise = lerp(k.riseSlow, k.riseFast, t) * sensitivity;
    const fall = lerp(k.fallSlow, k.fallFast, t);
    const crossing = target * this.value < 0;
    const rate = target === 0 ? fall : crossing ? Math.max(rise, fall) * k.crossBoost : rise;
    this.value = approach(this.value, target, rate * dt);
    return this.value;
  }

  reset(): void {
    this.value = 0;
  }
}
