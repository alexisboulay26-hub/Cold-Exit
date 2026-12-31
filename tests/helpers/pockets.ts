import RAPIER from '@dimforge/rapier3d-compat';
import type { CityWorld } from '../../src/gameplay/cityWorld';

export interface Pocket {
  /** Surface (m²) et centre de gravité, parfois hors de la poche. */
  area: number;
  x: number;
  z: number;
}

const STEP = 1.5;
/** Demi-largeur d'une voiture, et dénivelé franchissable entre deux points de la grille (m). */
const RADIUS = 0.95;
const CLIMB = 1.1;

/**
 * Parcourt la ville sur une grille, à la surface, et rend les endroits où une voiture tiendrait sans pouvoir
 * rejoindre une rue. `filter` désigne les obstacles qui comptent. Le tunnel et le dessous des ponts ne sont pas vus d'en haut.
 */
export function findPockets({ graph, physics }: CityWorld, minArea: number, filter: number): Pocket[] {
  physics.step();
  let [x0, x1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const n of graph.nodes) {
    x0 = Math.min(x0, n.x - 20);
    x1 = Math.max(x1, n.x + 20);
    z0 = Math.min(z0, n.z - 20);
    z1 = Math.max(z1, n.z + 20);
  }
  const w = Math.ceil((x1 - x0) / STEP);
  const h = Math.ceil((z1 - z0) / STEP);
  const height = new Float32Array(w * h).fill(NaN);
  const ball = new RAPIER.Ball(RADIUS);
  const straight = { x: 0, y: 0, z: 0, w: 1 };
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const x = x0 + i * STEP;
      const z = z0 + j * STEP;
      const y = physics.groundHeight(x, 40, z, 80);
      if (y === null || y < -3) continue;
      let blocked = false;
      // Une voiture ne touche ni le sol à cette hauteur, ni les objets renversables.
      physics.world.intersectionsWithShape({ x, y: y + RADIUS + 0.25, z }, straight, ball, () => {
        blocked = true;
        return false;
      }, undefined, filter);
      if (!blocked) height[j * w + i] = y;
    }
  }
  const seen = new Uint8Array(w * h);
  const flood = (from: number): number[] => {
    const cells = [from];
    seen[from] = 1;
    for (let k = 0; k < cells.length; k++) {
      const c = cells[k];
      for (const n of [c % w ? c - 1 : -1, (c + 1) % w ? c + 1 : -1, c - w, c + w]) {
        if (n < 0 || n >= w * h || seen[n] || Number.isNaN(height[n]) || Math.abs(height[n] - height[c]) > CLIMB) continue;
        seen[n] = 1;
        cells.push(n);
      }
    }
    return cells;
  };
  for (const e of graph.edges) {
    if (e.type === 'tunnel' || e.type === 'seam') continue;
    const k = e.xs.length >> 1;
    const c = Math.round((e.zs[k] - z0) / STEP) * w + Math.round((e.xs[k] - x0) / STEP);
    if (!seen[c] && !Number.isNaN(height[c])) flood(c);
  }
  const pockets: Pocket[] = [];
  for (let c = 0; c < w * h; c++) {
    if (seen[c] || Number.isNaN(height[c])) continue;
    const cells = flood(c);
    const area = cells.length * STEP * STEP;
    if (area < minArea) continue;
    const mean = (f: (cell: number) => number): number => cells.reduce((sum, cell) => sum + f(cell), 0) / cells.length;
    pockets.push({
      area,
      x: x0 + mean((cell) => cell % w) * STEP,
      z: z0 + mean((cell) => Math.floor(cell / w)) * STEP,
    });
  }
  return pockets.sort((a, b) => b.area - a.area);
}
