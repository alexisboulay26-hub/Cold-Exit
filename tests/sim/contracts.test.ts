import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import { TARGETS, type TargetId } from '../../src/config/targets';
import { CityWorld } from '../../src/gameplay/cityWorld';
import { generateContract } from '../../src/gameplay/contracts';
import { brief } from '../../src/gameplay/planning';
import type { Pose } from '../../src/gameplay/run';
import { initPhysics } from '../../src/physics/world';
import { buildCity } from '../../src/world/city';

let world: CityWorld;
beforeAll(async () => {
  await initPhysics();
  world = new CityWorld(buildCity());
});

/** Rien de solide dans le volume d'une voiture posée là. */
function free({ x, y, z, yaw }: Pose): boolean {
  const shape = new RAPIER.Cuboid(0.95, 0.5, 2.3);
  let hits = 0;
  world.physics.world.intersectionsWithShape({ x, y: y + 0.85, z }, { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, shape, () => {
    hits++;
    return true;
  });
  return hits === 0;
}

describe('lieux des contrats', () => {
  it('la voiture tient partout où elle attend, et la voiture relais où on la cache', () => {
    for (const id of Object.keys(TARGETS) as TargetId[]) {
      const b = brief(world.graph, world.city, generateContract(`lieu-${id}`, 0.5, id), []);
      b.posts.forEach((p, i) => expect(free(p.pose), `${id}, place ${i}`).toBe(true));
      for (const r of b.relays) expect(free(r.pose), `${id}, relais ${r.id}`).toBe(true);
    }
  });
});
