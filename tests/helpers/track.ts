import { LOOP } from '../../src/config/loop';
import type { SurfaceId } from '../../src/config/surfaces';
import { MARLO, type VehicleSpec } from '../../src/config/vehicles';
import { quat } from '../../src/core/math';
import { Vehicle } from '../../src/physics/vehicle';
import { initPhysics, PhysicsWorld } from '../../src/physics/world';

export interface Bench {
  physics: PhysicsWorld;
  car: Vehicle;
  /** Avance de `seconds`, en appelant `each` avant chaque pas. */
  run(seconds: number, each?: (t: number) => boolean | void): number;
  free(): void;
}

/** Piste d'essai : grande surface plane, avec la voiture posée au centre. */
export async function bench(
  options: { spec?: VehicleSpec; surface?: SurfaceId; wet?: boolean; build?: (p: PhysicsWorld) => void; yaw?: number; y?: number } = {},
): Promise<Bench> {
  await initPhysics();
  const physics = new PhysicsWorld();
  physics.wet = options.wet ?? false;
  physics.addGroundBox({ x: 0, y: -0.5, z: 0 }, { x: 9000, y: 0.5, z: 9000 }, options.surface ?? 'asphalt', quat());
  options.build?.(physics);
  physics.step();
  const car = new Vehicle(physics, options.spec ?? MARLO, 0, options.y ?? 0, 0, options.yaw ?? 0);
  const dt = LOOP.step;
  const run = (seconds: number, each?: (t: number) => boolean | void): number => {
    const steps = Math.round(seconds / dt);
    for (let i = 0; i < steps; i++) {
      if (each?.(i * dt) === true) return i * dt;
      car.preStep(dt);
      physics.step();
      car.postStep(dt);
    }
    return seconds;
  };
  run(1.5);
  return { physics, car, run, free: () => physics.free() };
}

export function pedals(car: Vehicle, throttle: number, brake = 0, steer = 0, handbrake = 0): void {
  car.controls.throttle = throttle;
  car.controls.brake = brake;
  car.controls.steer = steer;
  car.controls.handbrake = handbrake;
}

/** Temps pour atteindre `kmh` pied au plancher, départ arrêté. */
export function accelerate(b: Bench, kmh: number, max = 40): number {
  pedals(b.car, 1);
  return b.run(max, () => b.car.speedKmh >= kmh);
}

/** Vitesse atteinte après une longue ligne droite. */
export function topSpeed(b: Bench, seconds = 90): number {
  pedals(b.car, 1);
  b.run(seconds);
  return b.car.speedKmh;
}

/** Distance d'arrêt depuis `kmh`, lancé dans l'axe. */
export function brakingDistance(b: Bench, kmh: number): { distance: number; time: number; drift: number } {
  const { car } = b;
  car.launchAt(kmh / 3.6);
  pedals(car, 0, 0);
  b.run(0.25);
  car.launchAt(kmh / 3.6);
  const x0 = car.pos.x;
  const z0 = car.pos.z;
  pedals(car, 0, 1);
  const time = b.run(20, () => car.speed < 0.3);
  return { distance: Math.hypot(car.pos.x - x0, car.pos.z - z0), time, drift: Math.abs(car.pos.x - x0) };
}
