import { InstancedMesh, Matrix4, type Material } from 'three';
import type { Block } from '../../ai/dispatch';
import { VIEW } from '../../config/view';
import { LAYER, SurfaceMesh } from '../../world/mesh';
import { block } from '../../world/shapes';
import { surfaceGeometry } from '../city/cityView';
import type { Glows } from '../glows';

/** Un élément de herse mesure 50 cm. */
const PART = 0.5;
const CAPACITY = 40;
const matrix = new Matrix4();

function part(): SurfaceMesh {
  const s = new SurfaceMesh();
  block(s, 0, -0.3, PART, 0.3, 0, 0.035, 0x1d2124, LAYER.paint, false, 0x24292c);
  for (const [x, z] of [[0.08, -0.17], [0.25, 0.03], [0.42, 0.19], [0.12, 0.2], [0.38, -0.2]]) {
    const r = 0.034;
    const tip = 0.17;
    const c = [[x - r, z - r], [x + r, z - r], [x + r, z + r], [x - r, z + r]];
    for (let i = 0; i < 4; i++) {
      const [ax, az] = c[i];
      const [bx, bz] = c[(i + 1) % 4];
      const nx = (ax + bx) / 2 - x;
      const nz = (az + bz) / 2 - z;
      const l = Math.hypot(nx, nz) || 1;
      const v = (px: number, py: number, pz: number): number => s.vertex(px, py, pz, nx / l, 0.25, nz / l, 0, 0, 0xd7dde0, LAYER.metal);
      s.triangle(v(bx, 0.03, bz), v(ax, 0.03, az), v(x, tip, z));
    }
  }
  // Bandes claires : la herse se voit de loin, même de nuit.
  block(s, 0, -0.31, PART / 2, 0.31, 0.03, 0.045, 0xf4c545, LAYER.paint);
  return s;
}

/** Herses des barrages, avec une balise rouge à chaque bout. */
export class SpikeStrips {
  readonly mesh: InstancedMesh;

  constructor(material: Material) {
    this.mesh = new InstancedMesh(surfaceGeometry(part()), material, CAPACITY);
    this.mesh.count = 0;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
  }

  update(blocks: readonly Block[], glows: Glows, night: number, time: number): void {
    let n = 0;
    for (const b of blocks) {
      const s = b.spikes;
      const length = Math.hypot(s.bx - s.ax, s.bz - s.az);
      const ux = (s.bx - s.ax) / length;
      const uz = (s.bz - s.az) / length;
      const parts = Math.max(1, Math.round(length / PART));
      const k = length / (parts * PART);
      for (let i = 0; i < parts && n < CAPACITY; i++) {
        const d = i * PART * k;
        matrix.set(ux * k, 0, -uz, s.ax + ux * d, 0, 1, 0, s.y + 0.02, uz * k, 0, ux, s.az + uz * d, 0, 0, 0, 1);
        this.mesh.setMatrixAt(n++, matrix);
      }
      const pulse = (0.6 + 0.4 * Math.sin(time * 6)) * (0.7 + 1.6 * night);
      glows.add(s.ax, s.y + 0.3, s.az, VIEW.glow.flare, 1.6 * pulse, 0.12 * pulse, 0.05 * pulse);
      glows.add(s.bx, s.y + 0.3, s.bz, VIEW.glow.flare, 1.6 * pulse, 0.12 * pulse, 0.05 * pulse);
    }
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    if (n) this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.dispose();
  }
}
