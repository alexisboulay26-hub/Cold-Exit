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
    this.radius = Math.min(SEARCH.maxRadius, this.radius + SEARCH.growth * dt);
    if (this.hidden >= SEARCH.hiddenTime && !this.contains(x, z)) return 'escaped';
    if (this.hidden >= SEARCH.giveUpAfter) return 'abandoned';
    return 'searching';
  }
}
