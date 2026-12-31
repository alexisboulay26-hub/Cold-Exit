import { DynamicDrawUsage, Group, InstancedMesh, Matrix4, type Material } from 'three';
import { BREAKABLE, type BreakableKind } from '../../config/furniture';
import { PROPS } from '../../config/world';
import type { City } from '../../world/city';
import type { PropField } from '../../gameplay/props';
import { SurfaceMesh } from '../../world/mesh';
import { appendProp } from '../../world/propModels';
import { poseMatrix } from '../cars/fleet';
import { surfaceGeometry } from '../city/cityView';
import { castNearShadow } from '../shadows';

const matrix = new Matrix4();
const pos = { x: 0, y: 0, z: 0 };
const rot = { x: 0, y: 0, z: 0, w: 1 };

/** Mobilier renversé : une série d'instances par modèle, créée au premier choc. */
export class LooseProps {
  readonly group = new Group();
  private readonly city: City;
  private readonly material: Material;
  private readonly kinds = new Map<string, InstancedMesh>();

  constructor(city: City, material: Material) {
    this.city = city;
    this.material = material;
  }

  private mesh(index: number): InstancedMesh {
    const p = this.city.props[index];
    const key = `${p.kind}-${p.tint}-${p.scale}`;
    let mesh = this.kinds.get(key);
    if (!mesh) {
      const s = new SurfaceMesh();
      const half = BREAKABLE[p.kind as BreakableKind].half[1];
      appendProp(s, { ...p, x: 0, y: -half, z: 0, yaw: 0 });
      mesh = new InstancedMesh(surfaceGeometry(s), this.material, PROPS.maxBodies);
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      castNearShadow(mesh, 0, mesh.geometry.drawRange.count).receiveShadow = true;
      mesh.frustumCulled = false;
      this.kinds.set(key, mesh);
      this.group.add(mesh);
    }
    return mesh;
  }

  update(field: PropField): void {
    for (const m of this.kinds.values()) m.count = 0;
    for (const l of field.loose) {
      const m = this.mesh(l.index);
      l.body.translation(pos);
      l.body.rotation(rot);
      m.setMatrixAt(m.count++, poseMatrix(pos.x, pos.y, pos.z, rot, matrix));
      m.instanceMatrix.needsUpdate = true;
    }
    for (const m of this.kinds.values()) m.visible = m.count > 0;
  }

  dispose(): void {
    for (const m of this.kinds.values()) {
      m.geometry.dispose();
      m.dispose();
    }
    this.kinds.clear();
  }
}
