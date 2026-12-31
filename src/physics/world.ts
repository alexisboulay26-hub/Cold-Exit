import RAPIER from '@dimforge/rapier3d-compat';
import { FILTER, PHYSICS } from '../config/physics';
import { SURFACES, type SurfaceId } from '../config/surfaces';
import { LOOP } from '../config/loop';
import type { Quat, Vec3 } from '../core/math';

export type RapierBody = RAPIER.RigidBody;
export type RapierCollider = RAPIER.Collider;

let ready: Promise<void> | null = null;

/** Charge le moteur physique (WebAssembly embarqué dans le paquet). À appeler une fois. */
export function initPhysics(): Promise<void> {
  ready ??= RAPIER.init();
  return ready;
}

export interface GroundHit {
  distance: number;
  nx: number;
  ny: number;
  nz: number;
  surface: SurfaceId;
}

/** Enveloppe de Rapier : décor fixe, revêtements, rayons. Ne connaît rien au rendu. */
export class PhysicsWorld {
  readonly world: RAPIER.World;
  /** Sol mouillé : change l'adhérence de toutes les roues. */
  wet = false;

  private readonly surfaces = new Map<number, SurfaceId>();
  private readonly ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  private readonly ball = new RAPIER.Ball(1);
  private readonly ballPos = { x: 0, y: 0, z: 0 };
  private readonly ballDir = { x: 0, y: 0, z: 0 };
  private readonly noRotation = { x: 0, y: 0, z: 0, w: 1 };
  private freed = false;

  constructor() {
    this.world = new RAPIER.World({ x: 0, y: -PHYSICS.gravity, z: 0 });
    this.world.timestep = LOOP.step;
    // Sans filtre demandé, Rapier appelle quand même JavaScript pour chaque obstacle que croise un rayon : on l'en dispense.
    const colliders = this.world.colliders as unknown as { castClosure: (filter?: unknown) => unknown };
    const wrap = colliders.castClosure.bind(colliders);
    colliders.castClosure = (filter) => (filter ? wrap(filter) : undefined);
  }

  // --- décor fixe -----------------------------------------------------------

  private asGround(desc: RAPIER.ColliderDesc, surface: SurfaceId): RapierCollider {
    desc.setCollisionGroups(FILTER.ground).setFriction(PHYSICS.contact.groundFriction).setRestitution(0);
    const c = this.world.createCollider(desc);
    this.surfaces.set(c.handle, surface);
    return c;
  }

  addGroundMesh(vertices: Float32Array, indices: Uint32Array, surface: SurfaceId): RapierCollider {
    return this.asGround(RAPIER.ColliderDesc.trimesh(vertices, indices), surface);
  }

  addGroundBox(center: Vec3, half: Vec3, surface: SurfaceId, rotation?: Quat): RapierCollider {
    const d = RAPIER.ColliderDesc.cuboid(half.x, half.y, half.z).setTranslation(center.x, center.y, center.z);
    if (rotation) d.setRotation(rotation);
    return this.asGround(d, surface);
  }

  private asWall(desc: RAPIER.ColliderDesc, filter: number): RapierCollider {
    desc
      .setCollisionGroups(filter)
      .setFriction(PHYSICS.contact.wallFriction)
      .setRestitution(PHYSICS.contact.bodyRestitution);
    return this.world.createCollider(desc);
  }

  addWallBox(center: Vec3, half: Vec3, yaw = 0, filter: number = FILTER.building): RapierCollider {
    const d = RAPIER.ColliderDesc.cuboid(half.x, half.y, half.z).setTranslation(center.x, center.y, center.z);
    if (yaw !== 0) d.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });
    return this.asWall(d, filter);
  }

  addWallCylinder(center: Vec3, halfHeight: number, radius: number, filter: number = FILTER.building): RapierCollider {
    const d = RAPIER.ColliderDesc.cylinder(halfHeight, radius).setTranslation(center.x, center.y, center.z);
    return this.asWall(d, filter);
  }

  /** Prisme convexe (emprise de bâtiment). Renvoie `null` si les points sont dégénérés. */
  addWallHull(points: Float32Array, filter: number = FILTER.building): RapierCollider | null {
    const d = RAPIER.ColliderDesc.convexHull(points);
    return d ? this.asWall(d, filter) : null;
  }

  addWallMesh(vertices: Float32Array, indices: Uint32Array, filter: number = FILTER.building): RapierCollider {
    return this.asWall(RAPIER.ColliderDesc.trimesh(vertices, indices), filter);
  }

  removeCollider(c: RapierCollider): void {
    this.surfaces.delete(c.handle);
    this.world.removeCollider(c, false);
  }

  surfaceOf(handle: number): SurfaceId {
    return this.surfaces.get(handle) ?? 'asphalt';
  }

  gripOf(surface: SurfaceId): number {
    const s = SURFACES[surface];
    return this.wet ? s.wet : s.dry;
  }

  // --- rayons ---------------------------------------------------------------

  private setRay(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number): RAPIER.Ray {
    const r = this.ray;
    r.origin.x = ox;
    r.origin.y = oy;
    r.origin.z = oz;
    r.dir.x = dx;
    r.dir.y = dy;
    r.dir.z = dz;
    return r;
  }

  /** Cherche le sol sous une roue. Remplit `out` et renvoie `true` si un sol est touché. */
  rayGround(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    maxDistance: number,
    out: GroundHit,
  ): boolean {
    const hit = this.world.castRayAndGetNormal(
      this.setRay(ox, oy, oz, dx, dy, dz),
      maxDistance,
      false,
      undefined,
      FILTER.rayGround,
    );
    if (!hit) return false;
    // Un maillage touché par l'arrière renvoie une normale inversée : on la remet face au rayon.
    const s = hit.normal.x * dx + hit.normal.y * dy + hit.normal.z * dz > 0 ? -1 : 1;
    out.distance = hit.timeOfImpact;
    out.nx = hit.normal.x * s;
    out.ny = hit.normal.y * s;
    out.nz = hit.normal.z * s;
    out.surface = this.surfaceOf(hit.collider.handle);
    return true;
  }

  /** Altitude du sol sous un point, ou `null`. */
  groundHeight(x: number, fromY: number, z: number, maxDrop = 60): number | null {
    const hit = this.world.castRay(this.setRay(x, fromY, z, 0, -1, 0), maxDrop, false, undefined, FILTER.rayGround);
    return hit ? fromY - hit.timeOfImpact : null;
  }

  /** Distance libre le long d'un rayon, au plus `maxDistance`. La direction doit être normée. */
  clearDistance(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    maxDistance: number,
    filter: number,
    exclude?: RapierBody,
  ): number {
    const hit = this.world.castRay(
      this.setRay(ox, oy, oz, dx, dy, dz),
      maxDistance,
      true,
      undefined,
      filter,
      undefined,
      exclude,
    );
    return hit ? hit.timeOfImpact : maxDistance;
  }

  /** Distance que peut parcourir une boule avant de toucher le décor, au plus `maxDistance`. Direction normée. */
  clearSphere(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, radius: number, maxDistance: number, filter: number): number {
    this.ball.radius = radius;
    const p = this.ballPos;
    const d = this.ballDir;
    p.x = ox;
    p.y = oy;
    p.z = oz;
    d.x = dx;
    d.y = dy;
    d.z = dz;
    const hit = this.world.castShape(p, this.noRotation, d, this.ball, 0, maxDistance, false, undefined, filter);
    return hit ? hit.time_of_impact : maxDistance;
  }

  /** Vrai si rien ne cache `b` depuis `a` (bâtiments, talus, tablier de pont). */
  lineOfSight(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
    const dx = bx - ax;
    const dy = by - ay;
    const dz = bz - az;
    const d = Math.hypot(dx, dy, dz);
    if (d < 0.01) return true;
    return this.clearDistance(ax, ay, az, dx / d, dy / d, dz / d, d, FILTER.raySight) >= d - 0.05;
  }

  // --- divers ---------------------------------------------------------------

  step(): void {
    this.world.step();
  }

  bodyCount(): number {
    return this.world.bodies.len();
  }

  colliderCount(): number {
    return this.world.colliders.len();
  }

  free(): void {
    if (this.freed) return;
    this.freed = true;
    this.world.free();
  }
}
