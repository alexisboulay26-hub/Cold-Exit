import { describe, expect, it } from 'vitest';
import { CAR_DESIGNS, CIVIL_DIMS, type CarDims } from '../../src/config/carShapes';
import { PLAYER_CARS, POLICE_CARS } from '../../src/config/vehicles';
import { buildCarBody } from '../../src/render/cars/bodyGeometry';
import type { Detail } from '../../src/render/cars/bodySurface';
import { buildWheel } from '../../src/render/cars/wheelGeometry';

const DIMS: Record<string, CarDims> = { ...PLAYER_CARS, ...POLICE_CARS, ...CIVIL_DIMS };

/** Part des triangles dont la face visible regarde vers l'extérieur, vue par des rayons partant du dehors. */
function hitsFrontFaces(mesh: { positions: Float32Array; indices: Uint16Array }, rays: [number[], number[]][]): number {
  const { positions: P, indices: I } = mesh;
  let front = 0;
  let hits = 0;
  for (const [o, d] of rays) {
    let best = Infinity;
    let facing = 0;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3;
      const b = I[t + 1] * 3;
      const c = I[t + 2] * 3;
      const e1 = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]];
      const e2 = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]];
      const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      const h = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]];
      const det = e1[0] * h[0] + e1[1] * h[1] + e1[2] * h[2];
      if (Math.abs(det) < 1e-12) continue;
      const s = [o[0] - P[a], o[1] - P[a + 1], o[2] - P[a + 2]];
      const u = (s[0] * h[0] + s[1] * h[1] + s[2] * h[2]) / det;
      if (u < 0 || u > 1) continue;
      const q = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]];
      const v = (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) / det;
      if (v < 0 || u + v > 1) continue;
      const k = (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) / det;
      if (k > 1e-6 && k < best) {
        best = k;
        facing = -(n[0] * d[0] + n[1] * d[1] + n[2] * d[2]);
      }
    }
    if (best < Infinity) {
      hits++;
      if (facing > 0) front++;
    }
  }
  return hits === 0 ? 0 : front / hits;
}

describe('carrosseries', () => {
  for (const id of Object.keys(CAR_DESIGNS) as (keyof typeof CAR_DESIGNS)[]) {
    it(`${id} : fermée, à la bonne taille, faces tournées vers l’extérieur`, () => {
      const dims = DIMS[id];
      for (const detail of [0, 1, 2] as Detail[]) {
        const { mesh, layout } = buildCarBody(dims, CAR_DESIGNS[id], detail);
        const P = mesh.positions;
        expect(P.every(Number.isFinite)).toBe(true);
        expect(mesh.normals.every(Number.isFinite)).toBe(true);
        expect(mesh.uvs.every((v) => v >= -0.001 && v <= 1.001)).toBe(true);
        let maxX = 0;
        let maxY = 0;
        for (let i = 0; i < P.length; i += 3) {
          maxX = Math.max(maxX, Math.abs(P[i]));
          maxY = Math.max(maxY, P[i + 1]);
        }
        expect(maxX).toBeLessThan(dims.width / 2 + 0.22);
        expect(maxY).toBeLessThan(dims.height + 0.14);
        expect(mesh.indices.length / 3).toBeLessThan([900, 2200, 6000][detail]);
        expect(layout.width).toBeGreaterThan(dims.length);

        const rays: [number[], number[]][] = [];
        for (let i = -8; i <= 8; i++) {
          for (let j = 0; j < 6; j++) {
            const z = (i / 8.7) * dims.length * 0.47 + (dims.wheelbase / 2 + dims.frontOverhang - dims.length / 2);
            const y = 0.42 + (j / 6) * (dims.height - 0.5);
            const x = (i / 8.7) * dims.width * 0.46;
            rays.push([[9, y, z], [-1, 0, 0]], [[-9, y, z], [1, 0, 0]], [[x, y, 12], [0, 0, -1]], [[x, y, -12], [0, 0, 1]], [[x, 9, z * 0.97 + j * 0.05], [0, -1, 0]]);
          }
        }
        expect(hitsFrontFaces(mesh, rays)).toBeGreaterThan(0.985);
      }
    });
  }

  it('roues : visibles de l’extérieur et sur la bande de roulement', () => {
    for (const rim of ['steel', 'five', 'multi', 'heavy'] as const) for (const detail of [0, 1, 2] as const) {
      const w = buildWheel(rim, detail);
      const rays: [number[], number[]][] = [];
      for (let a = 0; a < 40; a++) {
        const c = Math.cos(a * 0.157);
        const s = Math.sin(a * 0.157);
        for (const r of [0.05, 0.3, 0.5, 0.65, 0.8, 0.95]) rays.push([[5, c * r, s * r], [-1, 0, 0]]);
        rays.push([[0.1, c * 4, s * 4], [0, -c, -s]]);
      }
      expect(hitsFrontFaces(w, rays)).toBeGreaterThan(0.99);
    }
  });
});
