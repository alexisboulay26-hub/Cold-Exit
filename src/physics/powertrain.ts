import { MECHANICS } from '../config/mechanics';
import type { VehicleSpec } from '../config/vehicles';
import { approach, clamp, clamp01, lerp, sampleCurve } from '../core/math';

const RPM = 60 / (2 * Math.PI);

/**
 * Moteur et embrayage. Le vilebrequin a sa propre vitesse : il monte dans les tours quand les roues
 * patinent, tombe pendant un rapport, et l'embrayage qui recolle donne l'à-coup.
 */
export class Powertrain {
  /** Vitesse du vilebrequin (rad/s). */
  omega = 0;
  /** Position de l'embrayage : 0 ouvert, 1 collé. */
  engage = 1;
  /** Vrai pendant une coupure au rupteur. */
  cut = false;
  /** Vrai quand moteur et roues tournent ensemble. */
  locked = false;

  private spec!: VehicleSpec;
  private peak = 1;
  /** Couple du moteur pendant ce pas, et couple que l'embrayage accepte de passer (N·m). */
  private torque = 0;
  private limit = 0;

  setSpec(spec: VehicleSpec): void {
    this.spec = spec;
    this.peak = Math.max(...spec.engine.torque.map(([, nm]) => nm));
    this.omega = Math.max(this.omega, spec.engine.idle / RPM);
  }

  get rpm(): number {
    return this.omega * RPM;
  }

  reset(rpm = this.spec.engine.idle): void {
    this.omega = rpm / RPM;
    this.engage = 1;
    this.cut = false;
  }

  /**
   * Prépare un pas. `gear` : vitesse de l'arbre côté roues (rad/s). `open` : embrayage ouvert.
   * `power` multiplie le couple du moteur. `match` : régime visé pendant un rapport, ou -1.
   */
  prepare(dt: number, throttle: number, gear: number, open: boolean, power: number, match: number): void {
    const { spec } = this;
    const e = spec.engine;
    const E = MECHANICS.engine;
    const C = MECHANICS.clutch;
    const rpm = this.omega * RPM;
    const limit = open ? e.redline * E.freeLimit : e.redline;
    if (rpm > limit) this.cut = true;
    else if (rpm < limit - E.limiterDrop) this.cut = false;

    const idle = e.idle / RPM;
    const friction = e.braking * (E.idleFriction + (1 - E.idleFriction) * clamp01((rpm - e.idle) / (e.redline - e.idle)));
    const full = sampleCurve(e.torque, rpm) * power * spec.gearbox.efficiency;
    if (match >= 0) {
      // Entre deux rapports : le régime rejoint celui du rapport suivant.
      this.torque = clamp((match - this.omega) * C.match * e.inertia, -friction * C.drop - e.braking, this.peak);
    } else {
      this.torque = (this.cut ? 0 : full * throttle) - friction * (1 - throttle);
    }
    if (this.omega < idle) this.torque = Math.max(this.torque, (idle - this.omega) * E.idleHold * e.inertia);

    this.engage = open ? 0 : approach(this.engage, 1, dt / C.bite);
    // Tant que les roues tournent moins vite que le régime de départ, l'embrayage patine juste ce qu'il faut.
    const launch = (e.idle + (e.launchRpm - e.idle) * throttle * lerp(C.ease, 1, clamp01(power))) / RPM;
    if (gear < launch) {
      const slip = this.torque + (this.omega - launch) * C.hold * e.inertia;
      this.limit = Math.max(0, slip) * this.engage;
    } else {
      this.limit = this.peak * C.capacity * this.engage;
    }
  }

  /** Moteur mort : le vilebrequin s'arrête, plus rien ne passe. */
  die(dt: number, rate: number): void {
    this.omega *= Math.exp(-rate * dt);
    this.limit = this.torque = 0;
    this.engage = 0;
  }

  /**
   * Un sous-pas : rend le couple passé à la boîte (N·m).
   * `gear` : vitesse de l'arbre côté roues ; `pull` : accélération que lui donnent sol et freins ;
   * `inverse` : inverse de l'inertie des roues ramenée à cet arbre.
   */
  step(h: number, gear: number, pull: number, inverse: number): number {
    const inertia = this.spec.engine.inertia;
    // Couple qui égaliserait les deux vitesses à la fin du sous-pas, borné par ce que l'embrayage tient.
    const wanted = (this.omega - gear + h * (this.torque / inertia - pull)) / (h * (1 / inertia + inverse));
    const passed = clamp(wanted, -this.limit, this.limit);
    this.locked = this.limit > 0 && passed === wanted;
    this.omega = Math.max(0, this.omega + ((this.torque - passed) / inertia) * h);
    return passed;
  }
}
