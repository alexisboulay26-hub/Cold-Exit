import RAPIER from '@dimforge/rapier3d-compat';
import { CIVIL_COLORS, CIVIL_DIMS } from '../config/carShapes';
import { FILTER } from '../config/physics';
import type { CivilCarId } from '../config/vehicles';
import { PARKED } from '../config/world';
import type { Mover } from '../ai/driver';
import { yawOf, type Quat, type Vec3 } from '../core/math';
import { hash2 } from '../core/rng';
import type { PhysicsWorld, RapierBody, RapierCollider } from '../physics/world';
import type { City } from '../world/city';

const KINDS: readonly CivilCarId[] = ['hatch', 'sedan', 'hatch', 'wagon', 'sedan', 'van', 'hatch', 'wagon'];

export interface ParkedCar extends Mover {
  readonly index: number;
  readonly id: CivilCarId;
  readonly color: number;
  readonly halfLength: number;
  readonly halfWidth: number;
  readonly pos: Vec3;
  readonly rot: Quat;
  readonly vel: Vec3;
  yaw: number;
  /** Une voiture garée a été déplacée par un choc. */
  moved: boolean;
  body: RapierBody | null;
  collider: RapierCollider | null;
  /** Retirée (barrage préparé hors de vue). */
  gone: boolean;
  /** Feux de détresse après un choc, en secondes restantes. */
  alarm: number;
}

/** Voitures en stationnement : solides près du joueur, simple décor ailleurs. */
export class ParkedCars {
  readonly cars: ParkedCar[] = [];
  /** Voitures déplacées par un choc : elles peuvent gêner la circulation. */
  readonly displaced: ParkedCar[] = [];
  private readonly spots: { x: number; y: number; z: number; yaw: number }[] = [];
  /** Voitures proches du joueur, solides en ce moment. */
  readonly awake: ParkedCar[] = [];
  private readonly physics: PhysicsWorld;
  private cursor = 0;

  constructor(city: City, physics: PhysicsWorld) {
    this.physics = physics;
    city.spots.forEach((s, i) => {
      if (!s.taken) return;
      const id = KINDS[Math.floor(hash2(i, 1, 77) * KINDS.length)];
      const d = CIVIL_DIMS[id];
      // Un peu de négligence dans l'alignement.
      const yaw = s.yaw + (hash2(i, 2, 77) - 0.5) * 0.05;
      this.spots.push({ x: s.x, y: s.y, z: s.z, yaw });
      this.cars.push({
        index: this.cars.length,
        id,
        color: CIVIL_COLORS[Math.floor(hash2(i, 3, 77) * CIVIL_COLORS.length)],
        halfLength: d.length / 2,
        halfWidth: d.width / 2,
        pos: { x: s.x, y: s.y, z: s.z },
        rot: { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) },
        vel: { x: 0, y: 0, z: 0 },
        yaw,
        moved: false,
        body: null,
        collider: null,
        gone: false,
        alarm: 0,
      });
    });
  }

  private wake(c: ParkedCar): void {
    const d = CIVIL_DIMS[c.id];
    const desc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(c.pos.x, c.pos.y + 0.02, c.pos.z)
      .setRotation(c.rot)
      .setLinearDamping(PARKED.linearDamping)
      .setAngularDamping(PARKED.angularDamping)
      .setSleeping(true);
    const body = this.physics.world.createRigidBody(desc);
    const h = d.height * 0.42;
    c.collider = this.physics.world.createCollider(
      RAPIER.ColliderDesc.roundCuboid(d.width / 2 - 0.12, h - 0.12, d.length / 2 - 0.12, 0.12)
        .setTranslation(0, h + 0.01, d.wheelbase / 2 + d.frontOverhang - d.length / 2)
        .setMass(PARKED.mass)
        .setCollisionGroups(c.moved ? FILTER.trafficFree : FILTER.parked)
        .setFriction(PARKED.friction)
        .setRestitution(0.05),
      body,
    );
    c.body = body;
    this.awake.push(c);
  }

  private rest(k: number): void {
    const c = this.awake[k];
    if (c.body) this.physics.world.removeRigidBody(c.body);
    c.body = c.collider = null;
    c.vel.x = c.vel.y = c.vel.z = 0;
    this.awake.splice(k, 1);
  }

  /** Réveille les voitures proches, endort les lointaines, relit les poses. Le balayage est étalé. */
  update(x: number, z: number, dt: number): void {
    const n = this.cars.length;
    const batch = Math.ceil(n / 12);
    for (let k = 0; k < batch; k++) {
      this.cursor = (this.cursor + 1) % n;
      const c = this.cars[this.cursor];
      if (c.body || c.gone || this.awake.length >= PARKED.maxBodies) continue;
      if (Math.abs(c.pos.x - x) < PARKED.wake && Math.abs(c.pos.z - z) < PARKED.wake) this.wake(c);
    }
    for (let k = this.awake.length - 1; k >= 0; k--) {
      const c = this.awake[k];
      const body = c.body as RapierBody;
      if (c.alarm > 0) c.alarm -= dt;
      if (!body.isSleeping()) {
        body.translation(c.pos);
        body.rotation(c.rot);
        body.linvel(c.vel);
        c.yaw = yawOf(c.rot);
        const s = this.spots[c.index];
        if (!c.moved && Math.hypot(c.pos.x - s.x, c.pos.z - s.z) > 0.12) {
          c.moved = true;
          c.alarm = PARKED.alarm;
          c.collider?.setCollisionGroups(FILTER.trafficFree);
          this.displaced.push(c);
        }
      }
      if (Math.abs(c.pos.x - x) > PARKED.sleep || Math.abs(c.pos.z - z) > PARKED.sleep) this.rest(k);
    }
  }

  /** Enlève les voitures garées dans un rayon : la police dégage la place d'un barrage. */
  clear(x: number, z: number, radius: number): void {
    for (const c of this.cars) {
      if (c.gone || Math.hypot(c.pos.x - x, c.pos.z - z) > radius) continue;
      c.gone = true;
      const k = this.awake.indexOf(c);
      if (k >= 0) this.rest(k);
      const m = this.displaced.indexOf(c);
      if (m >= 0) this.displaced.splice(m, 1);
    }
  }

  get bodies(): number {
    return this.awake.length;
  }

  reset(): void {
    while (this.awake.length) this.rest(this.awake.length - 1);
    this.displaced.length = 0;
    for (const c of this.cars) {
      const s = this.spots[c.index];
      c.pos.x = s.x;
      c.pos.y = s.y;
      c.pos.z = s.z;
      c.rot.x = c.rot.z = 0;
      c.rot.y = Math.sin(s.yaw / 2);
      c.rot.w = Math.cos(s.yaw / 2);
      c.yaw = s.yaw;
      c.moved = c.gone = false;
      c.alarm = 0;
    }
  }
}
