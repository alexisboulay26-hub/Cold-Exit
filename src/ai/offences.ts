import { PATROL } from '../config/patrol';
import type { RoadPoint } from '../world/graph';
import { sample } from '../world/graph';
import type { LaneNet } from './lanes';
import { lightAt } from './signals';

/** Ce qui fait réagir une patrouille ordinaire. */
export type Offence = 'speeding' | 'redLight' | 'accident';

/** Ce que l'on lit sur la voiture du joueur. */
export interface Offender {
  readonly pos: { x: number; z: number };
  readonly vel: { x: number; z: number };
  readonly speed: number;
}

const p0 = sample();

/** Au-dessus de la limite ? On compare la vitesse affichée au compteur, en km/h. */
export const tooFast = (speed: number): boolean => Math.round(Math.abs(speed) * 3.6) > PATROL.limit;

/** Infractions du joueur, telles qu'un policier qui le regarde peut les constater. */
export class Offences {
  private speeding = false;
  private light = 0;
  private crash = 0;
  /** Sens de rue suivi (voir `LaneNet`), tant que la voiture n'est pas entrée dans le carrefour du bout. */
  private way = -1;

  /** Infraction visible en ce moment, de la plus grave à la moins grave. */
  get current(): Offence | null {
    return this.crash > 0 ? 'accident' : this.light > 0 ? 'redLight' : this.speeding ? 'speeding' : null;
  }

  update(dt: number, speed: number): void {
    this.speeding = tooFast(speed);
    this.light = Math.max(0, this.light - dt);
    this.crash = Math.max(0, this.crash - dt);
  }

  /** Accident : choc sérieux, ou mobilier renversé. */
  crashed(): void {
    this.crash = PATROL.fresh.accident;
  }

  /** Feu rouge grillé : la voiture entre dans un carrefour pendant que le feu de sa rue est rouge. Renvoie `true` à l'instant où cela arrive. */
  follow(car: Offender, road: RoadPoint, net: LaneNet, clock: number): boolean {
    const L = PATROL.light;
    const { way } = this;
    if (Math.abs(car.speed) < L.speed) return false;
    if (way >= 0 && net.light[way] && this.entered(car, road, net, way)) {
      this.way = -1;
      if (lightAt(net.end[way], (net.light[way] - 1) as 0 | 1, clock) !== 'red') return false;
      this.light = PATROL.fresh.redLight;
      return true;
    }
    this.way = -1;
    if (road.edge < 0) return false;
    const e = net.graph.edges[road.edge];
    net.graph.at(e, road.s, p0);
    const along = car.vel.x * p0.tx + car.vel.z * p0.tz >= 0;
    const now = road.edge * 2 + (along ? 0 : 1);
    if ((along ? road.s : e.length - road.s) < net.to[now] + L.inside) this.way = now;
    return false;
  }

  /** La voiture suivait `way` : vient-elle d'entrer dans le carrefour du bout ? */
  private entered(car: Offender, road: RoadPoint, net: LaneNet, way: number): boolean {
    const e = net.graph.edges[way >> 1];
    if (road.edge === way >> 1) return (way & 1 ? e.length - road.s : road.s) >= net.to[way] + PATROL.light.inside;
    const n = net.graph.nodes[net.end[way]];
    return Math.hypot(car.pos.x - n.x, car.pos.z - n.z) < e.length - net.to[way] + PATROL.light.around;
  }
}

/** Attention d'un équipage qui ne cherche pas le joueur : il ne réagit qu'à une infraction vue assez longtemps. */
export class Watch {
  /** Le joueur est dans son champ de vision, puis temps depuis lequel il voit une infraction (s). */
  sight = false;
  doubt = 0;
  /** Temps avant de pouvoir signaler à nouveau (s). */
  rest = 0;

  /** Renvoie `true` quand l'équipage réagit. */
  update(sight: boolean, offence: Offence | null, dt: number): boolean {
    this.sight = sight;
    this.rest = Math.max(0, this.rest - dt);
    this.doubt = sight && offence ? this.doubt + dt : Math.max(0, this.doubt - dt);
    return this.doubt >= PATROL.react && this.rest <= 0;
  }

  reset(): void {
    this.sight = false;
    this.doubt = this.rest = 0;
  }
}
