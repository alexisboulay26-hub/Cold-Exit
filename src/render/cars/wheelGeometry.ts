import type { CarDetails } from '../../config/carShapes';
import { MeshBuilder, type CarMeshData } from './meshBuilder';

/** Matière des roues, codée dans les coordonnées de texture : lue par le shader. */
export const WHEEL_MAT = { tire: 0, rim: 1, dark: 2, disc: 3 } as const;

const SPOKES: Record<CarDetails['rim'], { count: number; width: number; tip: number; depth: number }> = {
  steel: { count: 8, width: 0.3, tip: 0.3, depth: 0.03 },
  five: { count: 5, width: 0.24, tip: 0.34, depth: 0.05 },
  multi: { count: 9, width: 0.13, tip: 0.17, depth: 0.035 },
  heavy: { count: 6, width: 0.34, tip: 0.36, depth: 0.06 },
};

/** Finesse d'une roue : 0 de loin, 1 à mi-distance, 2 de près. */
export type WheelDetail = 0 | 1 | 2;

const uv = (mat: number): [number, number] => [(mat + 0.5) / 4, 0.5];
const rimR = 0.68;

/**
 * Roue de rayon 1 et de largeur 1, axe le long de x, face visible vers +x.
 * Elle est ensuite mise à l'échelle par instance : une seule géométrie par style de jante.
 */
export function buildWheel(rim: CarDetails['rim'], detail: WheelDetail): CarMeshData {
  return detail === 2 ? fullWheel(rim, 22) : simpleWheel(rim, detail === 1 ? 14 : 9, detail === 1);
}

/** Pneu en deux ou trois pans, jante à plat : même aspect passé quelques mètres. */
function simpleWheel(rim: CarDetails['rim'], segments: number, shoulder: boolean): CarMeshData {
  const m = new MeshBuilder();
  const [tu, tv] = uv(WHEEL_MAT.tire);
  ring(m, shoulder ? [[0.4, rimR], [0.5, 0.82], [0.4, 1], [-0.4, 1], [-0.5, 0.85]] : [[0.42, rimR], [0.42, 1], [-0.45, 1]], segments, tu, tv);
  const [du, dv] = uv(WHEEL_MAT.dark);
  const [ru, rv] = uv(WHEEL_MAT.rim);
  fan(m, 0.2, rimR + 0.02, segments, du, dv);
  if (shoulder) ring(m, [[0.41, rimR - 0.07], [0.41, rimR]], segments, ru, rv);
  const s = SPOKES[rim];
  for (let i = 0; i < s.count; i++) {
    const a = (i / s.count) * Math.PI * 2;
    const [c, n] = [Math.cos(a), Math.sin(a)];
    const at = (r: number, side: number): number => m.vertex(0.37, r * c - side * n, r * n + side * c, ru, rv);
    m.quad(at(0, -s.width / 2), at(rimR, -s.tip / 2), at(rimR, s.tip / 2), at(0, s.width / 2));
  }
  return m.build(35);
}

function fullWheel(rim: CarDetails['rim'], segments: number): CarMeshData {
  const m = new MeshBuilder();

  // Pneu : section arrondie, de la jante extérieure à la jante intérieure.
  const profile: [number, number][] = [
    [0.4, rimR], [0.5, 0.78], [0.49, 0.9], [0.41, 0.985], [0.2, 1], [-0.2, 1], [-0.41, 0.985], [-0.49, 0.9], [-0.5, 0.78], [-0.4, rimR],
  ];
  const [tu, tv] = uv(WHEEL_MAT.tire);
  ring(m, profile, segments, tu, tv);

  // Jante : lèvre, puis tonneau.
  const [ru, rv] = uv(WHEEL_MAT.rim);
  const [du, dv] = uv(WHEEL_MAT.dark);
  ring(m, [[0.37, rimR - 0.075], [0.42, rimR - 0.045], [0.42, rimR], [0.38, rimR + 0.01]], segments, ru, rv);
  ring(m, [[-0.1, rimR - 0.09], [0.37, rimR - 0.075]], segments, du, dv);

  // Disque de frein, puis fond sombre.
  const [bu, bv] = uv(WHEEL_MAT.disc);
  fan(m, 0.02, 0.44, segments, bu, bv);
  fan(m, -0.1, rimR - 0.08, segments, du, dv);

  const s = SPOKES[rim];
  const hub = 0.17;
  for (let i = 0; i < s.count; i++) {
    const a = (i / s.count) * Math.PI * 2;
    spoke(m, a, hub * 0.8, rimR - 0.05, s.width, s.tip, 0.31, 0.36, s.depth * 3, ru, rv);
  }
  ring(m, [[0.41, 0], [0.41, hub * 0.72], [0.36, hub], [0.1, hub]], Math.max(8, segments >> 1), ru, rv);
  return m.build(35);
}

/** Surface de révolution autour de x : profil donné par (x, rayon). */
function ring(m: MeshBuilder, profile: readonly (readonly [number, number])[], segments: number, u: number, v: number): void {
  const ids: number[] = [];
  for (const [x, r] of profile) {
    for (let i = 0; i <= segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      ids.push(m.vertex(x, Math.cos(a) * r, Math.sin(a) * r, u, v));
    }
  }
  m.grid(ids, segments + 1, profile.length, true);
}

function fan(m: MeshBuilder, x: number, r: number, segments: number, u: number, v: number): void {
  const c = m.vertex(x, 0, 0, u, v);
  let previous = m.vertex(x, r, 0, u, v);
  for (let i = 1; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const next = m.vertex(x, Math.cos(a) * r, Math.sin(a) * r, u, v);
    m.triangle(c, previous, next);
    previous = next;
  }
}

function spoke(
  m: MeshBuilder, angle: number, r0: number, r1: number, w0: number, w1: number, x0: number, x1: number, depth: number, u: number, v: number,
): void {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const at = (r: number, side: number, x: number): number => m.vertex(x, r * c - side * s, r * s + side * c, u, v);
  const h0 = w0 / 2;
  const h1 = w1 / 2;
  const a = at(r0, -h0, x0 + 0.05);
  const b = at(r0, h0, x0 + 0.05);
  const d = at(r1, h1, x1);
  const e = at(r1, -h1, x1);
  const a2 = at(r0, -h0, x0 + 0.05 - depth);
  const b2 = at(r0, h0, x0 + 0.05 - depth);
  const d2 = at(r1, h1, x1 - depth);
  const e2 = at(r1, -h1, x1 - depth);
  m.quad(a, e, d, b);
  m.quad(a, a2, e2, e);
  m.quad(b, d, d2, b2);
}
