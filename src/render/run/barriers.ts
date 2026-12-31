import { Group, InstancedMesh, Matrix4, type Material } from 'three';
import { GATE_HEIGHT, HIDEOUT } from '../../config/places';
import { smoothstep } from '../../core/math';
import type { CityWorld } from '../../gameplay/cityWorld';
import { LAYER, SurfaceMesh } from '../../world/mesh';
import { block } from '../../world/shapes';
import { surfaceGeometry } from '../city/cityView';
import { castNearShadow } from '../shadows';
import { ClosureMeshes } from './closureMeshes';

const m = new Matrix4();

/** Matrice : axe x local, axe z local (horizontaux), échelle en x, position. */
function place(xx: number, xz: number, zx: number, zz: number, sx: number, x: number, y: number, z: number): Matrix4 {
  return m.set(xx * sx, 0, zx, x, 0, 1, 0, y, xz * sx, 0, zz, z, 0, 0, 0, 1);
}

/** Rideau métallique d'une planque, face à la rue (-z). */
function shutter(): SurfaceMesh {
  const s = new SurfaceMesh();
  const w = HIDEOUT.door / 2;
  const slats = 13;
  const h = HIDEOUT.doorHeight / slats;
  for (let i = 0; i < slats; i++) {
    block(s, -w, -0.03, w, 0.03, i * h + 0.012, (i + 1) * h - 0.012, i === 0 ? 0xd2a02e : i % 2 ? 0x7f8a8e : 0x75807f, LAYER.metal, true);
    block(s, -w, -0.018, w, 0.018, (i + 1) * h - 0.014, (i + 1) * h + 0.014, 0x2d3336, LAYER.metal);
  }
  return s;
}

/** Vantail de portail, de largeur 1 : gonds en x = 0, barreaux verticaux. */
function leaf(): SurfaceMesh {
  const s = new SurfaceMesh();
  const h = GATE_HEIGHT;
  const iron = 0x2c3a40;
  for (const y of [0.12, 1.05, h - 0.16]) block(s, 0, -0.035, 1, 0.035, y, y + 0.1, iron, LAYER.metal, true);
  for (let i = 0; i <= 14; i++) {
    const x = i / 14;
    block(s, x - 0.006, -0.02, x + 0.006, 0.02, 0.08, h + (i % 2 ? 0.08 : 0), iron, LAYER.metal, true);
  }
  block(s, 0.02, -0.03, 0.98, -0.02, 0.2, 1.02, 0x3a4a50, LAYER.paint, true);
  block(s, 0.02, 0.02, 0.98, 0.03, 0.2, 1.02, 0x3a4a50, LAYER.paint, true);
  return s;
}

/** Portes des planques et portails des raccourcis privés : deux appels de rendu en tout. */
export class Barriers {
  readonly group = new Group();
  private readonly doors: InstancedMesh;
  private readonly leaves: InstancedMesh;
  private readonly world: CityWorld;
  private readonly shown: Float32Array;
  private readonly closures: ClosureMeshes;

  constructor(world: CityWorld, material: Material) {
    this.world = world;
    const { hideouts, gates } = world.city;
    this.doors = new InstancedMesh(surfaceGeometry(shutter()), material, hideouts.length);
    this.leaves = new InstancedMesh(surfaceGeometry(leaf()), material, gates.length * 2);
    for (const mesh of [this.doors, this.leaves]) {
      castNearShadow(mesh).receiveShadow = true;
      mesh.frustumCulled = false;
      this.group.add(mesh);
    }
    this.closures = new ClosureMeshes(world.city, material);
    this.group.add(this.closures.group);
    this.shown = new Float32Array(hideouts.length + gates.length).fill(-1);
    this.update(0, 0);
  }

  /** Ne touche au GPU que si une porte a bougé. */
  update(x: number, z: number): void {
    const { city, doors, gates, zones } = this.world;
    this.closures.update(zones, x, z);
    city.hideouts.forEach((h, i) => {
      const open = doors.get(h.id)?.open ?? 0;
      if (open === this.shown[i]) return;
      this.shown[i] = open;
      // Le rideau remonte dans l'épaisseur du mur.
      this.doors.setMatrixAt(i, place(h.iz, -h.ix, h.ix, h.iz, 1, h.x + h.ix * 0.2, h.y + open * (HIDEOUT.doorHeight - 0.16), h.z + h.iz * 0.2));
      this.doors.instanceMatrix.needsUpdate = true;
    });
    const base = city.hideouts.length;
    city.gates.forEach((g, i) => {
      const open = gates.get(g.id)?.open ?? 0;
      if (open === this.shown[base + i]) return;
      this.shown[base + i] = open;
      const swing = smoothstep(0, 1, open) * 1.5;
      const tx = Math.sin(g.yaw);
      const tz = Math.cos(g.yaw);
      for (const k of [0, 1]) {
        // Axe du portail, puis rotation de chaque vantail autour de son poteau.
        const side = k ? 1 : -1;
        const px = tz * side;
        const pz = -tx * side;
        const c = Math.cos(swing);
        const s = Math.sin(swing);
        const xx = -px * c + tx * s;
        const xz = -pz * c + tz * s;
        this.leaves.setMatrixAt(i * 2 + k, place(xx, xz, -xz, xx, g.width / 2, g.x + (px * g.width) / 2, g.y, g.z + (pz * g.width) / 2));
      }
      this.leaves.instanceMatrix.needsUpdate = true;
    });
  }

  dispose(): void {
    for (const mesh of [this.doors, this.leaves]) {
      mesh.geometry.dispose();
      mesh.dispose();
    }
    this.closures.dispose();
  }
}
