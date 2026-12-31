import { BufferAttribute, BufferGeometry } from 'three';
import type { BodySurface } from './bodySurface';

/** Tranche de voiture : position z, demi-largeurs en bas et en haut, hauteurs. */
type Section = readonly [z: number, low: number, high: number, y0: number, y1: number];

/** Assemble des tranches en un volume fermé sur les côtés, le dessus et les bouts. */
function loft(sections: readonly Section[], positions: number[], indices: number[]): void {
  const base = positions.length / 3;
  for (const [z, low, high, y0, y1] of sections) positions.push(-low, y0, z, -high, y1, z, high, y1, z, low, y0, z);
  const n = sections.length;
  for (let i = 0; i < n - 1; i++) {
    const a = base + i * 4;
    for (let k = 0; k < 3; k++) indices.push(a + k, a + k + 1, a + k + 5, a + k, a + k + 5, a + k + 4);
  }
  for (const a of [base, base + (n - 1) * 4]) indices.push(a, a + 1, a + 2, a, a + 2, a + 3);
}

/**
 * Silhouette d'une voiture, pour son ombre seulement : caisse posée au ras du sol et habitacle,
 * une cinquantaine de triangles au lieu de plusieurs milliers.
 */
export function buildSilhouette(b: BodySurface): BufferGeometry {
  const s = b.design.shape;
  const w = b.halfWidth * 0.97;
  const ground = 0.07;
  const positions: number[] = [];
  const indices: number[] = [];
  const body = (z: number, width: number): Section => [z, width, width, ground, b.topLine(z)];
  loft(
    [body(b.zFront - 0.03, w * 0.82), body(b.zFront - 0.4, w), body(s.cowlZ, w), body(0, w), body(s.deckZ, w), body(b.zRear + 0.35, w), body(b.zRear + 0.03, w * 0.86)],
    positions, indices,
  );
  const belt = (z: number): number => b.topLine(z) - 0.03;
  const top = w - s.tumble;
  const cabin = (z: number, y: number): Section => [z, w * 0.96, top, belt(z), y];
  loft([cabin(s.cowlZ, belt(s.cowlZ) + 0.01), cabin(s.headerZ, b.roofHeight(0, s.headerZ)), cabin(s.roofEndZ, b.roofHeight(0, s.roofEndZ)), cabin(Math.min(s.deckZ, s.roofEndZ - 0.05), belt(s.deckZ) + 0.01)], positions, indices);
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  g.setIndex(new BufferAttribute(new Uint16Array(indices), 1));
  return g;
}
