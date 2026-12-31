import type { Mover } from '../ai/driver';
import type { CivilCar } from '../ai/civilCar';
import { FEATS } from '../config/feats';
import type { Vehicle } from '../physics/vehicle';

/** Exploits de conduite d'une fuite : mètres en glisse, voitures civiles frôlées, mobilier renversé. */
export class Feats {
  drift = 0;
  near = 0;
  knocked = 0;
  /** Temps depuis le dernier choc (s). */
  private sinceCrash = Infinity;
  /** Glisse en cours : comptée seulement si elle ne finit pas dans un mur. */
  private pending = 0;
  /** Voitures à côté du joueur en ce moment, et délai avant de recompter les autres (s). */
  private readonly beside = new Set<CivilCar>();
  private readonly again = new Map<CivilCar, number>();

  crashed(): void {
    this.sinceCrash = 0;
    this.pending = 0;
    this.beside.clear();
  }

  update(dt: number, car: Vehicle, civils: readonly CivilCar[]): void {
    this.sinceCrash += dt;
    this.slide(dt, car);
    this.graze(dt, car, civils);
  }

  private slide(dt: number, car: Vehicle): void {
    const D = FEATS.drift;
    const v = Math.hypot(car.vel.x, car.vel.z);
    const angle = v > D.speed && car.groundedWheels > 2 && this.sinceCrash > FEATS.crashed ? Math.abs(driftAngle(car)) : 0;
    if (angle > D.from && angle < D.to) this.pending += v * dt;
    else {
      this.drift += this.pending;
      this.pending = 0;
    }
  }

  /** Une voiture dépassée ou croisée de près, sans la toucher. */
  private graze(dt: number, car: Vehicle, civils: readonly CivilCar[]): void {
    const N = FEATS.near;
    const fx = Math.sin(car.yaw);
    const fz = Math.cos(car.yaw);
    for (const [c, left] of this.again) {
      if (left <= dt) this.again.delete(c);
      else this.again.set(c, left - dt);
    }
    for (const c of civils) {
      const dx = c.pos.x - car.pos.x;
      const dz = c.pos.z - car.pos.z;
      const close = c.active && !c.free && Math.abs(dx) < N.reach && Math.abs(dz) < N.reach;
      const now = close && beside(car, fx, fz, c, dx, dz);
      if (now) {
        if (!this.beside.has(c) && !this.again.has(c) && Math.hypot(c.vel.x - car.vel.x, c.vel.z - car.vel.z) > N.speed) this.beside.add(c);
      } else if (this.beside.delete(c) && !c.free) {
        this.near++;
        this.again.set(c, N.again);
      }
    }
  }
}

/** Angle entre la trajectoire et le cap (rad). */
function driftAngle(car: Vehicle): number {
  const fx = Math.sin(car.yaw);
  const fz = Math.cos(car.yaw);
  return Math.atan2(car.vel.x * fz - car.vel.z * fx, car.vel.x * fx + car.vel.z * fz);
}

/** Les deux carrosseries sont côte à côte, à moins de l'écart prévu. */
function beside(car: Vehicle, fx: number, fz: number, c: Mover, dx: number, dz: number): boolean {
  const along = Math.abs(dx * fx + dz * fz);
  const across = Math.abs(dx * fz - dz * fx);
  const turn = c.yaw - car.yaw;
  const cos = Math.abs(Math.cos(turn));
  const sin = Math.abs(Math.sin(turn));
  const long = car.spec.length / 2 + c.halfLength * cos + c.halfWidth * sin;
  const wide = car.spec.width / 2 + c.halfWidth * cos + c.halfLength * sin;
  return along < long && across < wide + FEATS.near.gap;
}
