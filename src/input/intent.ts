import { INPUT } from '../config/input';
import { approach } from '../core/math';
import type { Vehicle } from '../physics/vehicle';
import { SteeringFilter } from './steeringFilter';

/** Ce que veut le conducteur, quel que soit l'appareil. */
export interface DriverIntent {
  throttle: number;
  brake: number;
  /** -1 (gauche) à 1 (droite). */
  steer: number;
  handbrake: number;
  /** La direction vient d'un stick ou d'un volant tactile, déjà progressif. */
  analogSteer: boolean;
}

export const driverIntent = (): DriverIntent => ({ throttle: 0, brake: 0, steer: 0, handbrake: 0, analogSteer: false });

/** Le conducteur touche à quelque chose. */
export const acting = (i: DriverIntent): boolean => i.throttle > 0 || i.brake > 0 || i.steer !== 0 || i.handbrake > 0;

/** Applique l'intention du conducteur à la voiture, avec les lissages, à pas fixe. */
export class DriverHands {
  /** Sensibilité de la direction choisie par le joueur. */
  sensitivity = 1;
  private readonly steering = new SteeringFilter();

  apply(car: Vehicle, intent: DriverIntent, dt: number): void {
    const c = car.controls;
    const up = INPUT.pedalRate.rise * dt;
    const down = INPUT.pedalRate.fall * dt;
    c.throttle = approach(c.throttle, intent.throttle, intent.throttle > c.throttle ? up : down);
    c.brake = approach(c.brake, intent.brake, intent.brake > c.brake ? up : down);
    c.steer = this.steering.update(intent.steer, car.speed, dt, this.sensitivity, intent.analogSteer);
    c.handbrake = intent.handbrake;
  }

  reset(car: Vehicle): void {
    this.steering.reset();
    const c = car.controls;
    c.throttle = c.brake = c.steer = c.handbrake = 0;
  }
}
