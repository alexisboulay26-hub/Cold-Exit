import { LOOP } from '../config/loop';

/**
 * Accumulateur à pas fixe. La physique avance toujours de 1/60 s ; l'affichage interpole
 * entre les deux derniers états avec `alpha`.
 */
export class FixedStepper {
  private accumulator = 0;
  /** Fraction du prochain pas déjà écoulée, pour l'interpolation du rendu. */
  alpha = 0;
  /** Nombre de pas simulés depuis le début. */
  steps = 0;

  /** Avance du temps réel `elapsed` (secondes) et appelle `step` autant de fois que nécessaire. */
  advance(elapsed: number, step: (dt: number) => void): number {
    this.accumulator += Math.min(Math.max(elapsed, 0), LOOP.maxFrameTime);
    let n = 0;
    while (this.accumulator >= LOOP.step && n < LOOP.maxSteps) {
      step(LOOP.step);
      this.accumulator -= LOOP.step;
      this.steps++;
      n++;
    }
    // Machine trop lente : on abandonne le retard au lieu de l'accumuler.
    if (n === LOOP.maxSteps && this.accumulator >= LOOP.step) this.accumulator = 0;
    this.alpha = this.accumulator / LOOP.step;
    return n;
  }

  reset(): void {
    this.accumulator = 0;
    this.alpha = 0;
  }
}
