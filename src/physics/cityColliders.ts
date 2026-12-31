import { SOLID_PROPS } from '../config/furniture';
import { FILTER } from '../config/physics';
import type { City } from '../world/city';
import { WallBatch } from './wallBatch';
import type { PhysicsWorld } from './world';

/** Hauteur et enfoncement des limites invisibles de la ville (m). */
const LIMIT = { above: 14, below: 6, half: 0.4 } as const;

/** Crée tous les colliders fixes de la ville. À appeler une seule fois : le décor ne change jamais. */
export function addCityColliders(world: PhysicsWorld, city: City): void {
  for (const [surface, patch] of city.ground) world.addGroundMesh(new Float32Array(patch.vertices), new Uint32Array(patch.indices), surface);
  const batch = new WallBatch();
  for (const w of city.walls) {
    switch (w.shape) {
      case 'box':
        batch.box({ x: w.x, y: w.y, z: w.z }, { x: w.hx, y: w.hy, z: w.hz }, w.yaw, w.low ? FILTER.lowWall : FILTER.building);
        break;
      case 'cylinder':
        batch.cylinder({ x: w.x, y: w.y, z: w.z }, w.half, w.radius, w.low ? FILTER.lowWall : FILTER.building);
        break;
      case 'prism':
        batch.prism(w.points, w.y0, w.y1, FILTER.building);
        break;
      case 'limit': {
        const dx = w.bx - w.ax;
        const dz = w.bz - w.az;
        const l = Math.hypot(dx, dz);
        // Vers l'extérieur du muret, qui porte la face visible.
        batch.box(
          { x: (w.ax + w.bx) / 2, y: w.y + (LIMIT.above - LIMIT.below) / 2, z: (w.az + w.bz) / 2 },
          { x: LIMIT.half, y: (LIMIT.above + LIMIT.below) / 2, z: l / 2 + 0.2 },
          Math.atan2(dx, dz),
          FILTER.limit,
        );
        break;
      }
    }
  }
  for (const p of city.props) {
    const s = SOLID_PROPS[p.kind];
    if (!s) continue;
    const half = (s.height * p.scale) / 2;
    batch.cylinder({ x: p.x, y: p.y + half, z: p.z }, half, s.radius * p.scale, FILTER.lowWall);
  }
  batch.build(world);
}
