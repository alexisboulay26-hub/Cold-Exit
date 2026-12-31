import { PERCEPTION } from '../config/police';
import { DEG, wrapAngle } from '../core/math';

/** Conditions qui réduisent la vue de la police. */
export interface Visibility {
  night: boolean;
  rain: boolean;
  /** Phares du joueur allumés. */
  headlights: boolean;
  /** Recherche en cours contre une voiture aux fausses plaques. */
  disguised: boolean;
  /** Voiture plus ou moins reconnaissable (1 : ordinaire). */
  notice: number;
}

/** Portée de vue (m) : les facteurs se multiplient. */
export function sightRange(v: Visibility): number {
  let r = PERCEPTION.range * v.notice;
  if (v.night) r *= PERCEPTION.night;
  if (v.rain) r *= PERCEPTION.rain;
  if (v.night && !v.headlights) r *= PERCEPTION.lightsOff;
  if (v.disguised) r *= PERCEPTION.falsePlates;
  return r;
}

/** Vrai si la cible est à portée et dans le cône. La ligne de vue se vérifie ensuite, par un rayon. */
export function inSight(ox: number, oz: number, yaw: number, tx: number, tz: number, range: number): boolean {
  const dx = tx - ox;
  const dz = tz - oz;
  const d = Math.hypot(dx, dz);
  if (d <= PERCEPTION.close) return true;
  if (d > range) return false;
  return Math.abs(wrapAngle(Math.atan2(dx, dz) - yaw)) <= PERCEPTION.halfCone * DEG;
}

/** Vérifie une ligne de vue dans le décor. */
export type LineOfSight = (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => boolean;

export interface Point {
  x: number;
  y: number;
  z: number;
}

/** Détection complète : portée, cône, puis ligne de vue dégagée. */
export function detects(observer: Point, yaw: number, target: Point, visibility: Visibility, clear: LineOfSight): boolean {
  if (!inSight(observer.x, observer.z, yaw, target.x, target.z, sightRange(visibility))) return false;
  return clear(observer.x, observer.y + PERCEPTION.eye, observer.z, target.x, target.y + PERCEPTION.target, target.z);
}
