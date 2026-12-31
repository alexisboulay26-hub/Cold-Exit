import { ARREST } from '../config/police';

/** Jauge d'arrestation : se remplit quand le joueur est immobilisé près de la police, puis redescend. */
export class ArrestGauge {
  /** 0 à 1. */
  value = 0;
  /** Durée d'une arrestation (facteur). */
  pace = 1;

  /** `near` : nombre d'unités à portée. Renvoie `true` quand le joueur est arrêté. */
  update(speed: number, near: number, dt: number): boolean {
    const held = Math.abs(speed) < ARREST.maxSpeed && near > 0;
    if (held) this.value += dt / ((near >= 2 ? ARREST.timeMany : ARREST.timeOne) * this.pace);
    else this.value -= dt / ARREST.release;
    this.value = Math.max(0, Math.min(1, this.value));
    return this.value >= 1;
  }

  reset(): void {
    this.value = 0;
  }
}
