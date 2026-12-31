import { Group, Mesh, type Material } from 'three';
import type { ZoneId } from '../../config/outskirts';
import { CLOSURE } from '../../config/zones';
import type { City } from '../../world/city';
import { closureModel, fenceModel } from '../../world/closures';
import { SurfaceMesh } from '../../world/mesh';
import { surfaceGeometry } from '../city/cityView';
import { castNearShadow } from '../shadows';

/** Barrages et clôtures des quartiers fermés, dans l'ordre de `city.closures` : seuls les plus proches s'affichent. */
export class ClosureMeshes {
  readonly group = new Group();
  private readonly parts: Mesh[][] = [];
  private readonly city: City;

  constructor(city: City, material: Material) {
    this.city = city;
    for (const c of city.closures) {
      const s = new SurfaceMesh();
      closureModel(s, c.half);
      const bar = new Mesh(surfaceGeometry(s), material);
      bar.position.set(c.x, c.y, c.z);
      // Le modèle regarde vers -z ; `yaw` désigne le carrefour ouvert.
      bar.rotation.set(0, c.yaw + Math.PI, -c.roll, 'YXZ');
      castNearShadow(bar).receiveShadow = true;
      const parts = [bar];
      if (c.shown.length > 0) {
        const f = new SurfaceMesh();
        fenceModel(f, c);
        const fence = new Mesh(surfaceGeometry(f), material);
        fence.position.copy(bar.position);
        parts.push(fence);
      }
      this.parts.push(parts);
      for (const part of parts) {
        part.updateMatrix();
        part.matrixAutoUpdate = false;
        this.group.add(part);
      }
    }
  }

  update(open: readonly ZoneId[], x: number, z: number): void {
    this.city.closures.forEach((c, i) => {
      const shown = !open.includes(c.zone) && Math.hypot(c.x - x, c.z - z) < CLOSURE.visible;
      for (const part of this.parts[i]) part.visible = shown;
    });
  }

  dispose(): void {
    for (const mesh of this.parts.flat()) mesh.geometry.dispose();
  }
}
