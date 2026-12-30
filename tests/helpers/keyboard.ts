import { DriverHands, driverIntent } from '../../src/input/intent';
import type { Vehicle } from '../../src/physics/vehicle';

export interface Keys {
  up?: boolean;
  down?: boolean;
  left?: boolean;
  right?: boolean;
  hand?: boolean;
}

/** Conducteur au clavier : passe par les mêmes lissages que le vrai jeu. */
export class KeyboardDriver {
  private readonly hands = new DriverHands();
  private readonly intent = driverIntent();

  apply(car: Vehicle, k: Keys): void {
    this.intent.throttle = k.up ? 1 : 0;
    this.intent.brake = k.down ? 1 : 0;
    this.intent.steer = (k.right ? 1 : 0) - (k.left ? 1 : 0);
    this.intent.handbrake = k.hand ? 1 : 0;
    this.hands.apply(car, this.intent, 1 / 60);
  }
}
