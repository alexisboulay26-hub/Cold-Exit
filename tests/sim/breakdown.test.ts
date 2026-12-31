import { beforeAll, expect, it } from 'vitest';
import { StreetMemory } from '../../src/ai/memory';
import { DAMAGE } from '../../src/config/damage';
import { RUN } from '../../src/config/run';
import { Bot } from '../../src/dev/bot';
import { escapeSetup } from '../../src/dev/simulate';
import { CityWorld } from '../../src/gameplay/cityWorld';
import { freshCondition } from '../../src/gameplay/damage';
import { Run } from '../../src/gameplay/run';
import { initPhysics } from '../../src/physics/world';
import { buildCity } from '../../src/world/city';

let world: CityWorld;
beforeAll(async () => {
  await initPhysics();
  world = new CityWorld(buildCity());
});

it('moteur mort au niveau 3 : la voiture finit par s’arrêter, la police ne la pousse pas sans fin', () => {
  const DT = 1 / 60;
  for (const seed of [3, 1031, 1016]) {
    const memory = new StreetMemory(world.graph.edges.length);
    const { setup, skill, rng } = escapeSetup(world, memory, seed, { level: 3 });
    const run = new Run(world, setup);
    const bot = new Bot(run, skill, rng);
    while (!run.ended && run.time < 25) {
      bot.update(DT);
      run.step(DT, bot.intent);
    }
    const from = run.time;
    if (!run.ended) run.damage.replace({ ...freshCondition(), engine: 0 });
    // Le ralenti, la roue libre et de quoi se faire encercler.
    const limit = from + DAMAGE.limpTime + RUN.deadStop + 45;
    while (!run.ended && run.time < limit) {
      bot.update(DT);
      run.step(DT, bot.intent);
      world.props.hits.length = 0;
    }
    expect(run.ended, `graine ${seed} : encore en route ${(run.time - from).toFixed(0)} s après la panne`).toBe(true);
    run.dispose();
  }
});
