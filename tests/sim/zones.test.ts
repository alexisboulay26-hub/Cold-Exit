import { beforeAll, describe, expect, it } from 'vitest';
import { FILTER } from '../../src/config/physics';
import { ZONE_IDS } from '../../src/config/outskirts';
import { CityWorld } from '../../src/gameplay/cityWorld';
import { initPhysics } from '../../src/physics/world';
import { buildCity } from '../../src/world/city';
import { terrainHeight } from '../../src/world/terrain';

let world: CityWorld;
beforeAll(async () => {
  await initPhysics();
  world = new CityWorld(buildCity());
});

const STEP = 2;
/** Demi-largeur d'une petite voiture (m), et rayon de recherche autour d'un barrage. */
const CAR = 0.75;
const RANGE = 110;

/** Une voiture partie de (x, z) peut-elle atteindre un point, sans passer par une rue fermée ? Parcours de proche en proche. */
function leak(x: number, z: number, tx: number, tz: number): string | null {
  const { physics } = world;
  const seen = new Map<string, string>();
  const queue: [number, number][] = [[0, 0]];
  seen.set('0,0', '');
  const at = (i: number, j: number): [number, number] => [x + i * STEP, z + j * STEP];
  for (let k = 0; k < queue.length; k++) {
    const [i, j] = queue[k];
    const [px, pz] = at(i, j);
    if (Math.hypot(px - tx, pz - tz) < 3) {
      const way: string[] = [];
      for (let c = `${i},${j}`; c; c = seen.get(c) ?? '') {
        const [a, b] = c.split(',').map(Number);
        way.push(at(a, b).map((v) => v.toFixed(0)).join(' '));
      }
      return way.reverse().filter((_, n) => n % 4 === 0).join(' > ');
    }
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const key = `${i + di},${j + dj}`;
      if (seen.has(key)) continue;
      const [qx, qz] = at(i + di, j + dj);
      if (Math.hypot(qx - x, qz - z) > RANGE) continue;
      const [y0, y1] = [terrainHeight(px, pz) + 0.7, terrainHeight(qx, qz) + 0.7];
      if (Math.abs(y1 - y0) > STEP * 0.9) continue;
      const l = Math.hypot(STEP, y1 - y0);
      let free = true;
      for (const o of [-CAR, 0, CAR]) {
        if (physics.clearDistance(px + dj * o, y0, pz + di * o, (di * STEP) / l, (y1 - y0) / l, (dj * STEP) / l, l, FILTER.rayWalls) < l - 0.05) free = false;
      }
      if (!free) continue;
      seen.set(key, `${i},${j}`);
      queue.push([i + di, j + dj]);
    }
  }
  return null;
}

describe('quartiers fermés', () => {
  it('aucun passage ne contourne un barrage', () => {
    world.setZones([]);
    world.physics.step();
    const holes: string[] = [];
    for (const c of world.city.closures) {
      // `yaw` regarde le carrefour resté ouvert.
      const [nx, nz] = [Math.sin(c.yaw), Math.cos(c.yaw)];
      const way = leak(c.x + nx * 5, c.z + nz * 5, c.x - nx * 7, c.z - nz * 7);
      if (way) holes.push(`${world.graph.edges[c.edge].name} (${c.zone}) : ${way}`);
    }
    expect(holes).toEqual([]);
  });

  it('un quartier ouvert se traverse, et la circulation y entre', () => {
    for (const zone of ZONE_IDS) {
      world.setZones([]);
      const before = world.lanes.ways.length;
      const inside = (w: number): boolean => world.lanes.edge(w).zone === zone;
      expect(world.lanes.ways.some(inside)).toBe(false);
      world.setZones([zone]);
      expect(world.lanes.ways.length).toBeGreaterThan(before + 20);
      expect(world.lanes.ways.some(inside)).toBe(true);
      expect(world.graph.edges.every((e) => e.closed === (e.zone !== null && e.zone !== zone))).toBe(true);
    }
    world.setZones(ZONE_IDS);
    expect(world.graph.edges.some((e) => e.closed)).toBe(false);
  });
});
