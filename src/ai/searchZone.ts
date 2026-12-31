import { SEARCH } from '../config/police';

export type SearchOutcome = 'searching' | 'escaped' | 'abandoned';

/**
 * Zone de recherche : un disque centré sur la dernière position connue, qui grandit. Le joueur est semé
 * s'il reste hors de vue assez longtemps et quitte la zone ; sinon la recherche s'épuise d'elle-même.
 */
export class SearchZone {
  active = false;
  x = 0;
  z = 0;
  radius = 0;
  /** Temps écoulé hors de vue (s). */
  hidden = 0;
  /** Temps exigé hors de vue (s), et vitesse à laquelle la zone grandit (m/s). */
  needed: number = SEARCH.hiddenTime;
  growth: number = SEARCH.growth;

  start(x: number, z: number, hidden = 0): void {
    this.active = true;
    this.x = x;
    this.z = z;
    this.hidden = hidden;
    this.radius = SEARCH.startRadius;
  }

  stop(): void {
    this.active = false;
    this.hidden = 0;
  }

  contains(x: number, z: number): boolean {
    return Math.hypot(x - this.x, z - this.z) <= this.radius;
  }

  /** Avance le temps et dit si le joueur, en (x, z), a semé la police. */
  update(dt: number, x: number, z: number): SearchOutcome {
    if (!this.active) return 'searching';
    this.hidden += dt;
    this.radius = Math.min(SEARCH.maxRadius, this.radius + this.growth * dt);
    if (this.hidden >= this.needed && !this.contains(x, z)) return 'escaped';
    if (this.hidden >= SEARCH.giveUpAfter) return 'abandoned';
    return 'searching';
  }
}
