import { describe, expect, it } from 'vitest';
import { prepared } from '../../src/ai/dispatch';
import { StreetMemory } from '../../src/ai/memory';
import { ALERT } from '../../src/config/police';
import { PLAYER_CARS, POLICE_CARS, type VehicleSpec } from '../../src/config/vehicles';
import { CityWorld } from '../../src/gameplay/cityWorld';
import { storyContract } from '../../src/gameplay/contracts';
import { freshCondition } from '../../src/gameplay/damage';
import { brief, defaultChoice, planRun } from '../../src/gameplay/planning';
import { forceOf } from '../../src/gameplay/pressure';
import { Run } from '../../src/gameplay/run';
import { initPhysics } from '../../src/physics/world';
import { buildCity } from '../../src/world/city';
import { accelerate, bench } from '../helpers/track';

const sprint = async (spec: VehicleSpec): Promise<number> => {
  const b = await bench({ spec });
  const time = accelerate(b, 130);
  b.free();
  return time;
};

describe('moyens de la police', () => {
  it('à pleine pression, ses voitures suivent les plus rapides du garage, sauf la dernière de la route', async () => {
    const [calm, tense] = [forceOf(0), forceOf(1)];
    const marlo = await sprint(PLAYER_CARS.marlo);
    expect(await sprint(prepared(POLICE_CARS.patrol, calm))).toBeGreaterThan((await sprint(PLAYER_CARS.vesper)) * 1.3);
    const fast = await sprint(prepared(POLICE_CARS.interceptor, tense));
    expect(fast).toBeLessThan(await sprint(PLAYER_CARS.vesper));
    expect(fast).toBeLessThan(marlo * 0.55);
    expect(fast).toBeGreaterThan(await sprint(PLAYER_CARS.nocturne));
  });

  it('engage plus de voitures, sans dépasser le maximum, et n’en laisse aucune derrière elle', async () => {
    await initPhysics();
    const world = new CityWorld(buildCity());
    const b = brief(world.graph, world.city, storyContract(5), []);
    const count = (pressure: number): number => {
      const memory = new StreetMemory(world.graph.edges.length);
      const run = new Run(world, planRun(b, defaultChoice(b), { spec: PLAYER_CARS.marlo, condition: freshCondition() }, { memory, watched: [], pressure }, 'moyens'));
      const { length } = run.police.units;
      // La voiture d'origine n'est jamais modifiée.
      expect(POLICE_CARS.patrol.engine.torque[3][1]).toBe(235);
      run.dispose();
      return length;
    };
    expect(count(0)).toBe(ALERT.units[2]);
    expect(count(1)).toBe(ALERT.most);
    expect(world.physics.bodyCount()).toBe(0);
  });
});
