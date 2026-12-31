import RAPIER from '@dimforge/rapier3d-compat';
import { PHYSICS } from '../config/physics';
import type { Vec3 } from '../core/math';
import type { PhysicsWorld } from './world';

interface Part {
  shape: RAPIER.Shape;
  position: Vec3;
  rotation: { x: number; y: number; z: number; w: number };
}

/** Côté d'une case de regroupement (m). */
const CELL = 160;

/**
 * Réunit les murs fixes d'un même quartier en un seul collider composé. Les formes restent convexes et
 * pleines ; le moteur n'a plus que quelques dizaines d'objets à suivre au lieu de plusieurs milliers.
 */
export class WallBatch {
  private readonly cells = new Map<string, { filter: number; parts: Part[] }>();

  private add(filter: number, shape: RAPIER.Shape, x: number, y: number, z: number, yaw: number): void {
    const key = `${filter}:${Math.floor(x / CELL)}:${Math.floor(z / CELL)}`;
    let cell = this.cells.get(key);
    if (!cell) this.cells.set(key, (cell = { filter, parts: [] }));
    cell.parts.push({ shape, position: { x, y, z }, rotation: { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) } });
  }

  box(center: Vec3, half: Vec3, yaw: number, filter: number): void {
    this.add(filter, new RAPIER.Cuboid(half.x, half.y, half.z), center.x, center.y, center.z, yaw);
  }

  cylinder(center: Vec3, halfHeight: number, radius: number, filter: number): void {
    this.add(filter, new RAPIER.Cylinder(halfHeight, radius), center.x, center.y, center.z, 0);
  }

  /** Prisme convexe vertical : emprise au sol, altitudes basse et haute. */
  prism(outline: readonly number[], y0: number, y1: number, filter: number): void {
    const n = outline.length / 2;
    let cx = 0;
    let cz = 0;
    for (let i = 0; i < n; i++) {
      cx += outline[i * 2] / n;
      cz += outline[i * 2 + 1] / n;
    }
    const v = new Float32Array(n * 6);
    for (let i = 0; i < n; i++) v.set([outline[i * 2] - cx, y0, outline[i * 2 + 1] - cz, outline[i * 2] - cx, y1, outline[i * 2 + 1] - cz], i * 6);
    this.add(filter, new RAPIER.ConvexPolyhedron(v, null), cx, 0, cz, 0);
  }

  /** Crée les colliders dans le monde. */
  build(world: PhysicsWorld): void {
    for (const { filter, parts } of this.cells.values()) {
      const desc = RAPIER.ColliderDesc.compound(
        parts.map((p) => p.shape),
        parts.map((p) => p.position),
        parts.map((p) => p.rotation),
      )
        .setCollisionGroups(filter)
        .setFriction(PHYSICS.contact.wallFriction)
        .setRestitution(PHYSICS.contact.bodyRestitution);
      world.world.createCollider(desc);
    }
    this.cells.clear();
  }
}
