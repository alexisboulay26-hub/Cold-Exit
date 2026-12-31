import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, MeshStandardMaterial } from 'three';
import { HORIZON } from '../../config/view';
import { hash2 } from '../../core/rng';

/** Relief lointain : deux rangs de collines au nord et à l'ouest. La mer reste ouverte ailleurs. */
export function makeHorizon(): Mesh<BufferGeometry, MeshStandardMaterial> {
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const noise = (a: number, seed: number): number => {
    const i = Math.floor(a);
    const f = a - i;
    const s = f * f * (3 - 2 * f);
    return hash2(i, seed, 5) * (1 - s) + hash2(i + 1, seed, 5) * s;
  };
  // Angles en degrés, 0 au nord, positifs vers l'est ; hauteur nulle aux deux bouts.
  for (const { radius, height, seed, color: [r, g, b] } of HORIZON.rows) {
    const n = 110;
    const base = pos.length / 3;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const a = ((-128 + 196 * t) * Math.PI) / 180;
      const edge = Math.min(1, Math.min(t, 1 - t) * 7);
      const h = height * edge * (0.45 + 0.4 * noise(t * 13, seed) + 0.28 * noise(t * 34, seed + 4) + 0.08 * noise(t * 110, seed + 9));
      const x = HORIZON.x + Math.sin(a) * radius;
      const z = HORIZON.z - Math.cos(a) * radius;
      const [ox, oz] = [-Math.sin(a), Math.cos(a)];
      pos.push(x + ox * HORIZON.foot, -8, z + oz * HORIZON.foot, x, h, z);
      nor.push(ox * 0.5, 0.86, oz * 0.5, ox * 0.7, 0.72, oz * 0.7);
      const v = 0.85 + 0.3 * noise(t * 60, seed + 20);
      col.push(r * v, g * v, b * v, r * v * 0.9, g * v * 0.9, b * v * 0.9);
      if (i) idx.push(base + i * 2 - 2, base + i * 2, base + i * 2 + 1, base + i * 2 - 2, base + i * 2 + 1, base + i * 2 - 1);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  geometry.setIndex(idx);
  const mesh = new Mesh(geometry, new MeshStandardMaterial({ vertexColors: true, roughness: 1, side: DoubleSide }));
  mesh.matrixAutoUpdate = false;
  return mesh;
}
