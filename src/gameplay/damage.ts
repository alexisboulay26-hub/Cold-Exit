import { DAMAGE } from '../config/damage';
import { MECHANICS } from '../config/mechanics';
import { clamp, clamp01, lerp, smoothstep } from '../core/math';
import type { Impact, Vehicle } from '../physics/vehicle';

/** État d'une voiture entre deux contrats : 1 = neuf. Ordre des zones : avant, arrière, gauche, droite. */
export interface CarCondition {
  zones: [number, number, number, number];
  engine: number;
  tires: [number, number, number, number];
  /** Phares gauche et droit en état. */
  lights: [boolean, boolean];
  pull: number;
  /** Roues faussées par un choc de côté : 0 droite, ±1 au pire. */
  bent: [number, number, number, number];
}

export const freshCondition = (): CarCondition => ({ zones: [1, 1, 1, 1], engine: 1, tires: [1, 1, 1, 1], lights: [true, true], pull: 0, bent: [0, 0, 0, 0] });

export const copyCondition = (c: CarCondition): CarCondition => ({ zones: [...c.zones], engine: c.engine, tires: [...c.tires], lights: [...c.lights], pull: c.pull, bent: [...c.bent] });

/** Usure globale, de 0 (neuve) à 1 (épave) : sert au bonus et au prix de la réparation. */
export function wear(c: CarCondition): number {
  const W = DAMAGE.weights;
  const zones = c.zones.reduce((s, z) => s + 1 - z, 0) / 4;
  const tires = c.tires.reduce((s, t) => s + 1 - t, 0) / 4;
  return clamp01(zones * W.body + (1 - c.engine) * W.engine + tires * W.tires);
}

/** Voiture qui encaisse : traduit les chocs en effets progressifs sur la conduite. */
export class Damage {
  readonly state: CarCondition;
  /** Secondes de ralenti restantes une fois le moteur à zéro, ou `Infinity`. */
  limp = Infinity;
  /** Dégâts cumulés de chaque côté de l'avant, pour les phares. */
  private readonly corner: [number, number] = [0, 0];
  private readonly car: Vehicle;

  constructor(car: Vehicle, initial: CarCondition) {
    this.car = car;
    this.state = copyCondition(initial);
    this.apply();
  }

  /** Change de voiture : l'état repart de `next`. */
  replace(next: CarCondition): void {
    Object.assign(this.state, copyCondition(next));
    this.limp = Infinity;
    this.corner[0] = this.corner[1] = 0;
    this.car.condition.engineDead = false;
    this.apply();
  }

  /** Encaisse un choc. Renvoie la gravité, de 0 (ignoré) à 1. */
  hit(i: Impact): number {
    const { car, state } = this;
    const amount = clamp01((i.impulse - DAMAGE.threshold) / DAMAGE.full) / car.spec.toughness;
    if (amount <= 0) return 0;
    const l2 = i.dirX * i.dirX + i.dirZ * i.dirZ || 1;
    const front = i.dirZ > 0 ? (i.dirZ * i.dirZ) / l2 : 0;
    const rear = i.dirZ < 0 ? (i.dirZ * i.dirZ) / l2 : 0;
    const left = i.dirX > 0 ? (i.dirX * i.dirX) / l2 : 0;
    const right = i.dirX < 0 ? (i.dirX * i.dirX) / l2 : 0;
    const z = state.zones;
    z[0] = clamp01(z[0] - amount * front);
    z[1] = clamp01(z[1] - amount * rear);
    z[2] = clamp01(z[2] - amount * left);
    z[3] = clamp01(z[3] - amount * right);
    const share = DAMAGE.engineShare;
    // Une zone déjà enfoncée protège moins le moteur.
    const exposed = 1 + (1 - z[0]) * DAMAGE.exposed;
    state.engine = clamp01(state.engine - amount * (front * share.front * exposed + (left + right) * share.side + rear * share.rear));

    // Point d'impact dans le repère de la voiture : côté gauche positif.
    const dx = i.x - car.pos.x;
    const dz = i.z - car.pos.z;
    const side = dx * Math.cos(car.yaw) - dz * Math.sin(car.yaw);
    const along = dx * Math.sin(car.yaw) + dz * Math.cos(car.yaw);
    const off = clamp(side / (car.spec.width / 2), -1, 1);
    if (front > DAMAGE.frontal) {
      state.pull = clamp(state.pull + off * amount * front * DAMAGE.pullGain, -DAMAGE.pullMax, DAMAGE.pullMax);
      this.corner[0] += amount * front * clamp01(0.5 + off);
      this.corner[1] += amount * front * clamp01(0.5 - off);
      if (this.corner[0] > DAMAGE.headlight) state.lights[0] = false;
      if (this.corner[1] > DAMAGE.headlight) state.lights[1] = false;
    }
    if (left + right > DAMAGE.lateral && i.impulse > DAMAGE.tireImpulse) {
      const w = (along > 0 ? 0 : 2) + (side > 0 ? 0 : 1);
      state.tires[w] = clamp01(state.tires[w] - DAMAGE.tireLoss / car.spec.toughness);
      // La roue touchée se tord : l'avant du pneu part vers le choc si l'on a tapé derrière l'essieu, à l'opposé sinon.
      const hub = car.wheels[w].z;
      const turn = Math.sign(side) * (along > hub ? -1 : 1);
      state.bent[w] = clamp(state.bent[w] + (turn * amount * DAMAGE.bendGain) / car.spec.toughness, -1, 1);
    }
    this.apply();
    return amount * car.spec.toughness;
  }

  /** Crève un pneu : il garde une part d'adhérence. */
  puncture(wheel: number, remaining: number): boolean {
    if (this.state.tires[wheel] <= remaining) return false;
    this.state.tires[wheel] = remaining;
    this.apply();
    return true;
  }

  /** Reporte l'état sur la physique. */
  private apply(): void {
    const { car, state } = this;
    car.wheels.forEach((w, i) => (w.health = state.tires[i]));
    for (let i = 0; i < 4; i++) car.condition.toe[i] = state.bent[i] * MECHANICS.bent.toe;
    car.condition.steerPull = state.pull;
    if (state.engine <= 0) {
      if (this.limp === Infinity) this.limp = DAMAGE.limpTime;
      car.condition.power = DAMAGE.limpPower;
    } else {
      car.condition.power = lerp(DAMAGE.weakPower, 1, smoothstep(0, DAMAGE.weakBelow, state.engine));
    }
  }

  /** Moteur à bout : la voiture se traîne puis s'arrête. Renvoie `true` à l'instant de la panne. */
  update(dt: number): boolean {
    if (this.limp === Infinity || this.limp <= 0) return false;
    this.limp = Math.max(0, this.limp - dt);
    if (this.limp > 0) return false;
    this.car.condition.engineDead = true;
    return true;
  }

  get wear(): number {
    return wear(this.state);
  }

  /** Fumée du moteur, 0 à 1. */
  get smoke(): number {
    return clamp01((DAMAGE.smokeBelow - this.state.engine) / DAMAGE.smokeBelow);
  }
}
