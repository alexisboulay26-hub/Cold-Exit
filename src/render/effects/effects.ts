import { Color, Group, type PerspectiveCamera } from 'three';
import { EFFECTS } from '../../config/effects';
import { LOOP } from '../../config/loop';
import { SURFACES } from '../../config/surfaces';
import type { CivilCar } from '../../ai/civilCar';
import type { Mover } from '../../ai/driver';
import { clamp, clamp01, lerp, smoothstep } from '../../core/math';
import { Rng } from '../../core/rng';
import type { ParkedCars } from '../../gameplay/parked';
import type { Run } from '../../gameplay/run';
import type { Vehicle } from '../../physics/vehicle';
import type { Dents } from '../cars/dents';
import { shared } from '../shared';
import { Puffs } from './puffs';
import { Rain } from './rain';
import { SkidMarks } from './skids';
import { Sparks } from './sparks';

const E = EFFECTS;

/** Particules dues par une voiture depuis la dernière émise : quatre roues, puis moteur et frottement. */
const owed = (): Float32Array => new Float32Array(6);

/**
 * Effets de la fuite : fumée, poussière, gerbes, vapeur, étincelles, traces, bosses et pluie. Ils lisent la
 * simulation après chaque pas et ne la modifient jamais.
 */
export class Effects {
  readonly group = new Group();
  private readonly now = { value: 0 };
  private readonly puffs: Puffs;
  private readonly sparks: Sparks;
  private readonly skids: SkidMarks;
  private readonly rain: Rain;
  private readonly dents: Dents;
  private readonly parked: ParkedCars;
  private readonly debts = new Map<object, Float32Array>();
  private readonly rng = new Rng('effets');
  /** Part de particules demandée par la qualité. */
  private density = 1;
  /** Fumée des pneus du joueur, si elle est colorée. */
  private smoke: [number, number, number] | null = null;
  private clock = 0;
  private cx = 0;
  private cz = 0;

  constructor(dents: Dents, parked: ParkedCars) {
    this.dents = dents;
    this.parked = parked;
    this.puffs = new Puffs(E.puffs, this.now);
    this.sparks = new Sparks(E.sparks, this.now);
    this.skids = new SkidMarks(E.skids, this.now);
    this.rain = new Rain(E.rain);
    this.group.add(this.puffs.mesh, this.sparks.mesh, this.skids.mesh, this.rain.mesh);
  }

  /** Part de particules demandée par la qualité graphique. */
  setDensity(density: number): void {
    this.density = density;
    this.rain.setDensity(density);
  }

  setSmoke(hex: number | null): void {
    if (hex === null) this.smoke = null;
    else new Color(hex).toArray((this.smoke = [0, 0, 0]));
  }

  /** Après chaque pas de la simulation. */
  step(run: Run, dt: number): void {
    this.clock += dt;
    this.wheels(run.car, dt, this.smoke);
    this.engine(run.car, run.damage.smoke, dt);
    this.contact(run, run.car, dt);
    for (const u of run.police.units) {
      if (!u.active) continue;
      this.contact(run, u.car, dt);
      this.wheels(u.car, dt);
    }
    if (shared.uWet.value > 0.5) for (const c of run.traffic.cars) if (c.active && !c.free) this.civilSpray(c, dt);
  }

  /** Avant chaque image. `alpha` : avancement entre deux pas. */
  update(camera: PerspectiveCamera, alpha: number, dt: number): void {
    this.cx = camera.position.x;
    this.cz = camera.position.z;
    this.now.value = this.clock - (1 - alpha) * LOOP.step;
    this.puffs.flush();
    this.sparks.flush();
    this.skids.flush();
    this.rain.update(camera, dt);
  }

  private near(x: number, z: number): boolean {
    return Math.hypot(x - this.cx, z - this.cz) < E.reach;
  }

  private debt(car: object): Float32Array {
    let d = this.debts.get(car);
    if (!d) this.debts.set(car, (d = owed()));
    return d;
  }

  /** Combien de particules émettre maintenant pour ce débit. */
  private due(debt: Float32Array, i: number, rate: number, dt: number): number {
    debt[i] += rate * this.density * dt;
    const n = Math.floor(debt[i]);
    debt[i] -= n;
    return n;
  }

  // --- roues -------------------------------------------------------------------------

  private wheels(car: Vehicle, dt: number, smoke: readonly [number, number, number] | null = null): void {
    if (!this.near(car.pos.x, car.pos.z)) return;
    const { rng, clock } = this;
    const wet = shared.uWet.value;
    const debt = this.debt(car);
    const cos = Math.cos(car.yaw);
    const sin = Math.sin(car.yaw);
    car.wheels.forEach((w, i) => {
      const spec = SURFACES[w.surface];
      const paved = spec.spray === 'none';
      // Vitesse de la voiture à l'endroit de cette roue.
      const vx = car.vel.x + car.angVel.y * (w.pz - car.pos.z);
      const vz = car.vel.z - car.angVel.y * (w.px - car.pos.x);
      const v = Math.hypot(vx, vz);
      const half = (car.spec.wheelWidth / 2) * E.skid.width;

      const slide = w.grounded ? clamp01((w.scrub - E.skid.from) / (E.skid.full - E.skid.from)) : 0;
      const [mx, mz] = v > 1 ? [vx / v, vz / v] : [sin, cos];
      const marked = slide * E.skid.alpha * (paved ? lerp(1, E.skid.wet, wet) : 0.8);
      this.skids.roll(car, i, clock, w.px, w.py, w.pz, mx, mz, half, marked, paved ? E.skid.tint : E.skid.soil);
      if (!w.grounded) return;

      if (paved && wet > 0.5) {
        const S = E.spray;
        const amount = clamp01((v - S.from) / (S.full - S.from)) + slide * 0.5;
        for (let n = this.due(debt, i, amount * S.rate, dt); n > 0; n--) {
          const out = w.left ? 1 : -1;
          const push = rng.range(0.1, 1.2) * out;
          this.puffs.add(
            clock, w.px - mx * 0.25, w.py + 0.08, w.pz - mz * 0.25,
            vx * S.carry + cos * push + rng.range(-0.5, 0.5), rng.range(S.up[0], S.up[1]) * (0.5 + 0.5 * amount), vz * S.carry - sin * push + rng.range(-0.5, 0.5),
            rng.range(S.life[0], S.life[1]), S.size[0], S.size[1] * rng.range(0.7, 1.15) * (0.55 + 0.45 * amount), S.alpha * (0.35 + 0.65 * Math.min(1, amount)), S.tint, -S.gravity, rng.next(),
          );
        }
        return;
      }
      const S = paved ? E.tyre : E.dust;
      // Hors du bitume, rouler vite suffit à lever la poussière.
      const loose = paved ? w.scrub : Math.max(w.scrub, v * 0.45);
      const amount = clamp01((loose - S.from) / (S.full - S.from));
      if (amount <= 0) return;
      const tint = paved ? (smoke ?? E.tyre.tint) : (E.dustTint[w.surface] ?? E.tyre.tint);
      for (let n = this.due(debt, i, (0.35 + 0.65 * amount) * S.rate, dt); n > 0; n--) {
        this.puffs.add(
          clock, w.px + rng.range(-0.12, 0.12), w.py + 0.1, w.pz + rng.range(-0.12, 0.12),
          vx * S.carry + rng.range(-0.7, 0.7), rng.range(0.2, 0.9), vz * S.carry + rng.range(-0.7, 0.7),
          rng.range(S.life[0], S.life[1]) * (0.6 + 0.4 * amount), S.size[0], S.size[1] * rng.range(0.65, 1.15) * (0.45 + 0.55 * amount), S.alpha * (0.3 + 0.7 * amount), tint, S.rise, rng.next(),
        );
      }
    });
  }

  /** Une voiture civile n'a pas de roues simulées : ses gerbes partent de son essieu arrière. */
  private civilSpray(c: CivilCar, dt: number): void {
    const S = E.spray;
    const amount = clamp01((c.speed - S.from) / (S.full - S.from));
    if (amount <= 0 || !this.near(c.pos.x, c.pos.z)) return;
    const { rng } = this;
    for (let n = this.due(this.debt(c), 0, amount * S.rate * 1.6, dt); n > 0; n--) {
      const side = rng.chance(0.5) ? 1 : -1;
      const x = c.rx + Math.cos(c.yaw) * c.halfWidth * 0.8 * side;
      const z = c.rz - Math.sin(c.yaw) * c.halfWidth * 0.8 * side;
      this.puffs.add(this.clock, x, c.ry + 0.08, z, c.vel.x * S.carry, rng.range(S.up[0], S.up[1]) * 0.7, c.vel.z * S.carry, rng.range(S.life[0], S.life[1]), S.size[0], S.size[1] * 0.75, S.alpha * (0.3 + 0.7 * amount), S.tint, -S.gravity, rng.next());
    }
  }

  // --- moteur -------------------------------------------------------------------------

  private engine(car: Vehicle, smoke: number, dt: number): void {
    if (smoke <= 0) return;
    const S = E.engine;
    const { rng } = this;
    const dark = smoothstep(S.dark, 1, smoke);
    const z = car.spec.wheelbase / 2 + 0.25;
    const sin = Math.sin(car.yaw);
    const cos = Math.cos(car.yaw);
    for (let n = this.due(this.debt(car), 4, S.rate * (0.35 + 0.65 * smoke), dt); n > 0; n--) {
      const x = rng.range(-0.4, 0.4);
      const tint = [0, 1, 2].map((i) => lerp(S.steam[i], S.soot[i], dark * rng.range(0.7, 1)));
      this.puffs.add(
        this.clock, car.pos.x + sin * z + cos * x, car.pos.y + car.spec.height * 0.66, car.pos.z + cos * z - sin * x,
        car.vel.x * S.carry + rng.range(-0.3, 0.3), rng.range(0.6, 1.4), car.vel.z * S.carry + rng.range(-0.3, 0.3),
        rng.range(S.life[0], S.life[1]), S.size[0], S.size[1] * (0.5 + 0.5 * smoke), lerp(S.alpha[0], S.alpha[1], smoke), tint, S.rise, rng.next(),
      );
    }
  }

  // --- chocs --------------------------------------------------------------------------

  private contact(run: Run, car: Vehicle, dt: number): void {
    const { impulse, dirX, dirZ, x, y, z } = car.impact;
    if (impulse < E.spark.minImpulse) return;
    const S = E.spark;
    const { rng, clock } = this;
    const sin = Math.sin(car.yaw);
    const cos = Math.cos(car.yaw);
    // Vers l'extérieur de l'obstacle, dans le monde.
    const ox = -(cos * dirX + sin * dirZ);
    const oz = -(-sin * dirX + cos * dirZ);
    this.dent(run, car, impulse, x, y, z, dirX, dirZ, ox, oz);
    if (!this.near(x, z)) return;

    const v = Math.hypot(car.vel.x, car.vel.z);
    const rubbing = v > S.rub ? this.due(this.debt(car), 5, 50 * clamp01(v / 18), dt) : 0;
    const count = Math.min(S.max, Math.round((impulse - S.minImpulse) * S.perImpulse * this.density) + rubbing);
    for (let i = 0; i < count; i++) {
      const s = rng.range(S.speed[0], S.speed[1]) * (0.6 + Math.min(1, impulse / 9000));
      const a = rng.range(-1.2, 1.2);
      const away = Math.cos(a) * s * 0.55;
      const along = Math.sin(a) * s * 0.5;
      this.sparks.add(
        clock, x, clamp(y, car.pos.y + 0.15, car.pos.y + 1.1), z,
        car.vel.x * 0.55 + ox * away - oz * along, rng.range(0.4, 4), car.vel.z * 0.55 + oz * away + ox * along,
        rng.range(S.life[0], S.life[1]), car.pos.y, rng.range(3, 9),
      );
    }
    if (impulse > E.burst.impulse) {
      for (let i = Math.round(E.burst.count * this.density); i > 0; i--) {
        this.puffs.add(clock, x, y, z, car.vel.x * 0.25 + ox * rng.range(0.2, 2) + rng.range(-1, 1), rng.range(0.2, 1.4), car.vel.z * 0.25 + oz * rng.range(0.2, 2) + rng.range(-1, 1), rng.range(0.5, 1.1), 0.25, rng.range(0.8, 1.6), 0.24, E.burst.tint, 0.2, rng.next());
      }
    }
  }

  /** Marque la voiture qui heurte, et celle qui reçoit le choc. */
  private dent(run: Run, car: Vehicle, impulse: number, x: number, y: number, z: number, dirX: number, dirZ: number, ox: number, oz: number): void {
    const D = E.dent;
    const force = clamp01((impulse - D.from) / D.full);
    if (force <= 0) return;
    const { spec } = car;
    this.press(car, car, spec.length / 2, spec.width / 2, x, y, z, -dirX, -dirZ, force);
    if (car !== run.car && this.touches(run.playerMover, x, z)) this.pressWorld(run.car, run.playerMover, x, y, z, ox, oz, force);
    for (const u of run.police.units) if (u.active && u.car !== car && this.touches(u.mover, x, z)) this.pressWorld(u.car, u.mover, x, y, z, ox, oz, force);
    for (const c of run.traffic.cars) if (c.active && this.touches(c, x, z)) this.pressWorld(c, c, x, y, z, ox, oz, force);
    for (const c of this.parked.awake) if (this.touches(c, x, z)) this.pressWorld(c, c, x, y, z, ox, oz, force);
  }

  private touches(m: Mover, x: number, z: number): boolean {
    const dx = x - m.pos.x;
    const dz = z - m.pos.z;
    const s = Math.sin(m.yaw);
    const c = Math.cos(m.yaw);
    return Math.abs(dx * s + dz * c) < m.halfLength + 0.35 && Math.abs(dx * c - dz * s) < m.halfWidth + 0.35;
  }

  /** L'autre voiture est enfoncée à l'opposé : (ox, oz) sort de l'obstacle, donc entre chez la première. */
  private pressWorld(key: object, m: Mover, x: number, y: number, z: number, ox: number, oz: number, force: number): void {
    const s = Math.sin(m.yaw);
    const c = Math.cos(m.yaw);
    this.press(key, m, m.halfLength, m.halfWidth, x, y, z, -(ox * c - oz * s), -(ox * s + oz * c), force);
  }

  private press(key: object, m: { pos: { x: number; y: number; z: number }; yaw: number }, halfLength: number, halfWidth: number, x: number, y: number, z: number, dx: number, dz: number, force: number): void {
    const s = Math.sin(m.yaw);
    const c = Math.cos(m.yaw);
    const wx = x - m.pos.x;
    const wz = z - m.pos.z;
    this.dents.hit(
      key, clamp(wx * c - wz * s, -halfWidth, halfWidth), clamp(y - m.pos.y, 0.35, 0.95), clamp(wx * s + wz * c, -halfLength, halfLength), dx, dz, force,
    );
  }

  /** Nouvelle fuite : plus rien ne traîne. */
  clear(): void {
    this.debts.clear();
    this.puffs.clear();
    this.sparks.clear();
    this.skids.clear();
    this.clock = 0;
  }

  dispose(): void {
    this.puffs.dispose();
    this.sparks.dispose();
    this.skids.dispose();
    this.rain.dispose();
  }
}
