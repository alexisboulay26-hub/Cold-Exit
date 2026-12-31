import { RATINGS } from '../config/economy';
import type { VehicleSpec } from '../config/vehicles';
import { clamp01, invLerp } from '../core/math';

export type RatingId = 'power' | 'speed' | 'grip' | 'brakes' | 'armor' | 'stealth';
export type Ratings = Record<RatingId, number>;

/** Puissance maximale (W), lue sur la courbe de couple. */
export const peakPower = (s: VehicleSpec): number => Math.max(...s.engine.torque.map(([rpm, nm]) => (nm * rpm * Math.PI) / 30));

/** Vitesse où la puissance ne couvre plus la traînée ni le roulement (m/s). */
export function topSpeed(s: VehicleSpec): number {
  const power = peakPower(s) * s.gearbox.efficiency;
  let v = 20;
  while (v < 120 && (0.5 * 1.2 * s.dragArea * v * v + 0.013 * s.mass * 9.81) * v < power) v += 0.25;
  return v;
}

/** Jauges du garage, de 0 à 1 : lues sur la vraie fiche physique, améliorations comprises. */
export function ratings(s: VehicleSpec): Ratings {
  const value: Ratings = {
    power: peakPower(s) / s.mass,
    speed: topSpeed(s),
    grip: (s.tires.gripFront + s.tires.gripRear) / 2,
    brakes: Math.min(s.tires.gripFront * s.brakes.bite, s.brakes.torque / (s.mass * 9.81 * s.wheelRadius)),
    armor: s.toughness * Math.sqrt(s.mass),
    stealth: 1 / s.visibility,
  };
  for (const id of Object.keys(value) as RatingId[]) value[id] = clamp01(0.08 + 0.92 * invLerp(RATINGS[id][0], RATINGS[id][1], value[id]));
  return value;
}
