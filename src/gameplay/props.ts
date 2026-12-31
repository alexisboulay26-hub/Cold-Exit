import RAPIER from '@dimforge/rapier3d-compat';
import { BREAKABLE, type BreakableKind, type PropBody } from '../config/furniture';
import { FILTER } from '../config/physics';
import { PROPS } from '../config/world';
import { hash2 } from '../core/rng';
import type { Vec3 } from '../core/math';
import type { PhysicsWorld, RapierBody } from '../physics/world';
import type { City } from '../world/city';

/** Objet renversé, animé par la physique. */
export interface LooseProp {
  /** Rang dans `city.props`. */
  index: number;
  body: RapierBody;
  age: number;
}

export interface PropHit {
  index: number;
  kind: BreakableKind;
  splinter: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  /** Vitesse perdue par la voiture (m/s). */
  loss: number;
}

/** Ce qui peut renverser un objet : une voiture, simulée ou non. */
export interface Bumper {
  readonly pos: Vec3;
  readonly vel: Vec3;
  readonly yaw: number;
  readonly spec: { readonly length: number; readonly width: number; readonly mass: number };
  readonly body: RapierBody;
}

const zero = { x: 0, y: 0, z: 0 };

/**
 * Mobilier cassable. Rien n'existe dans la physique tant qu'aucune voiture ne le touche : le choc fait
 * naître un corps, le décor efface l'objet d'origine, et tout revient en place à la partie suivante.
 */
export class PropField {
  readonly loose: LooseProp[] = [];
  /** Objets cassés pendant ce pas, à afficher et à faire entendre. */
  readonly hits: PropHit[] = [];
  private readonly broken: Uint8Array;
  private readonly cells = new Map<number, number[]>();
  private readonly city: City;
  private readonly physics: PhysicsWorld;

  constructor(city: City, physics: PhysicsWorld) {
    this.city = city;
    this.physics = physics;
    this.broken = new Uint8Array(city.props.length);
    city.props.forEach((p, i) => {
      if (!(p.kind in BREAKABLE)) return;
      const key = Math.floor(p.x / PROPS.cell) * 4096 + Math.floor(p.z / PROPS.cell);
      const list = this.cells.get(key);
      if (list) list.push(i);
      else this.cells.set(key, [i]);
    });
  }

  isBroken(index: number): boolean {
    return this.broken[index] === 1;
  }

  /** Cherche les objets touchés par une voiture et les renverse. Renvoie leur nombre. */
  collide(car: Bumper): number {
    const speed = Math.hypot(car.vel.x, car.vel.z);
    if (speed < PROPS.minSpeed) return 0;
    let knocked = 0;
    const hl = car.spec.length / 2;
    const hw = car.spec.width / 2;
    const reach = hl + 1.6;
    const sin = Math.sin(car.yaw);
    const cos = Math.cos(car.yaw);
    const x0 = Math.floor((car.pos.x - reach) / PROPS.cell);
    const x1 = Math.floor((car.pos.x + reach) / PROPS.cell);
    const z0 = Math.floor((car.pos.z - reach) / PROPS.cell);
    const z1 = Math.floor((car.pos.z + reach) / PROPS.cell);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const list = this.cells.get(cx * 4096 + cz);
        if (!list) continue;
        for (const i of list) {
          if (this.broken[i]) continue;
          const p = this.city.props[i];
          const dx = p.x - car.pos.x;
          const dz = p.z - car.pos.z;
          const spec: PropBody = BREAKABLE[p.kind as BreakableKind];
          const along = Math.abs(dx * sin + dz * cos);
          const across = Math.abs(dx * cos - dz * sin);
          const r = Math.min(spec.half[0], spec.half[2]) * 0.8 * p.scale;
          if (along > hl + r || across > hw + r || Math.abs(p.y - car.pos.y) > 1.6) continue;
          this.knock(i, spec, car, speed);
          knocked++;
        }
      }
    }
    return knocked;
  }

  private knock(i: number, spec: PropBody, car: Bumper, speed: number): void {
    const p = this.city.props[i];
    this.broken[i] = 1;
    // Choc mou : la voiture entraîne l'objet et perd un peu d'élan.
    const post = p.kind === 'signal' || p.kind.startsWith('lamp');
    const share = spec.mass / (spec.mass + car.spec.mass);
    const loss = Math.min(speed * 0.5, Math.max(speed * share, post ? PROPS.anchorLoss : 0));
    const k = 1 - loss / speed;
    car.body.setLinvel({ x: car.vel.x * k, y: car.vel.y, z: car.vel.z * k }, true);
    this.hits.push({ index: i, kind: p.kind as BreakableKind, splinter: !!spec.splinter, x: p.x, y: p.y + spec.half[1], z: p.z, vx: car.vel.x, vz: car.vel.z, loss });
    if (spec.splinter) return;
    if (this.loose.length >= PROPS.maxBodies) this.remove(0);
    const n = (k2: number): number => hash2(i, k2, 11) * 2 - 1;
    const desc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(p.x, p.y + spec.half[1] + 0.03, p.z)
      .setRotation({ x: 0, y: Math.sin(p.yaw / 2), z: 0, w: Math.cos(p.yaw / 2) })
      .setLinvel(car.vel.x * PROPS.carry + n(1) * speed * 0.06, 0.6 + speed * PROPS.lift, car.vel.z * PROPS.carry + n(2) * speed * 0.06)
      .setAngvel({ x: (car.vel.z / (spec.half[1] + 0.3)) * 0.5, y: n(3) * 3, z: (-car.vel.x / (spec.half[1] + 0.3)) * 0.5 })
      .setAngularDamping(0.7)
      .setLinearDamping(0.12);
    const body = this.physics.world.createRigidBody(desc);
    const h = spec.half;
    this.physics.world.createCollider(
      RAPIER.ColliderDesc.cuboid(h[0], h[1], h[2]).setMass(spec.mass).setCollisionGroups(FILTER.prop).setFriction(0.55).setRestitution(0.18),
      body,
    );
    this.loose.push({ index: i, body, age: 0 });
  }

  private remove(k: number): void {
    this.physics.world.removeRigidBody(this.loose[k].body);
    this.loose.splice(k, 1);
  }

  /** Vieillit les objets renversés et retire ceux qui sont tombés hors du monde. */
  update(dt: number): void {
    for (let k = this.loose.length - 1; k >= 0; k--) {
      const l = this.loose[k];
      l.age += dt;
      if (l.age > PROPS.life || l.body.translation().y < -14) this.remove(k);
    }
  }

  /** Remet tout en place. */
  reset(): void {
    while (this.loose.length) this.remove(this.loose.length - 1);
    this.hits.length = 0;
    this.broken.fill(0);
  }

  /** Coupe l'élan d'un objet (fin de partie). */
  freeze(): void {
    for (const l of this.loose) l.body.setLinvel(zero, false);
  }
}
