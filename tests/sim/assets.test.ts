import { beforeAll, describe, expect, it } from 'vitest';
import { StreetMemory } from '../../src/ai/memory';
import type { AssetId } from '../../src/config/assets';
import { ROADBLOCK } from '../../src/config/police';
import { RUN } from '../../src/config/run';
import { PLAYER_CARS } from '../../src/config/vehicles';
import { Rng } from '../../src/core/rng';
import { Bot } from '../../src/dev/bot';
import { CityWorld } from '../../src/gameplay/cityWorld';
import { storyContract } from '../../src/gameplay/contracts';
import { freshCondition } from '../../src/gameplay/damage';
import { brief, chosenHideout, defaultChoice, planRun } from '../../src/gameplay/planning';
import { Run } from '../../src/gameplay/run';
import { driverIntent } from '../../src/input/intent';
import { initPhysics } from '../../src/physics/world';
import { buildCity } from '../../src/world/city';
import { sample } from '../../src/world/graph';

let world: CityWorld;
beforeAll(async () => {
  await initPhysics();
  world = new CityWorld(buildCity());
  world.setZones([]);
});

const DT = 1 / 60;
const still = driverIntent();
still.handbrake = 1;

/** Fuite prête à partir, avec les atouts demandés. */
function start(assets: AssetId[], rank = 2, skill = 1, pressure = 0): Run {
  const b = brief(world.graph, world.city, { ...storyContract(rank), skill }, []);
  const choice = { ...defaultChoice(b), assets };
  const run = new Run(world, planRun(b, choice, { spec: PLAYER_CARS.marlo, condition: freshCondition() }, { memory: new StreetMemory(world.graph.edges.length), watched: [], pressure }, 'atouts'));
  // L'attente d'abord, sans toucher à rien.
  while (run.phase === 'wait') run.step(DT, still);
  return run;
}
const pass = (run: Run, seconds: number, each?: () => void): void => {
  for (let i = 0; i < seconds / DT && !run.ended; i++) {
    run.step(DT, still);
    each?.();
  }
};

describe('atouts', () => {
  it('« Portail ouvert » : ce portail seulement, et il se referme derrière le joueur', () => {
    const b = brief(world.graph, world.city, storyContract(2), []);
    const { gate } = chosenHideout(b, defaultChoice(b));
    const run = start(['gate']);
    const edge = world.graph.edges.find((e) => e.gate && world.city.gates.some((g) => g.id === gate.id && g.edge === e.id))!;
    expect(world.passable(edge)).toBe(true);
    for (const e of world.graph.edges) if (e.gate && e !== edge) expect(world.passable(e), e.name).toBe(false);
    const p = sample();
    world.graph.at(edge, edge.length / 2, p);
    run.car.teleport(p.x, p.y + 0.05, p.z, Math.atan2(p.tx, p.tz));
    pass(run, 1);
    // Toujours ouvert tant que la voiture est dans le passage.
    expect(world.passable(edge)).toBe(true);
    const exit = world.graph.nodes[edge.b];
    const next = world.graph.edges[exit.arms.find((a) => a.edge !== edge.id)!.edge];
    world.graph.at(next, next.a === exit.id ? 26 : next.length - 26, p);
    run.car.teleport(p.x, p.y + 0.05, p.z, Math.atan2(p.tx, p.tz));
    pass(run, 4);
    expect(world.passable(edge)).toBe(false);
    run.dispose();
  });

  it('« Voiture relais » : voiture neuve et alerte retombée, à condition de ne pas être vu', () => {
    const run = start(['relay']);
    const twin = run.twin!;
    const stages: string[] = [];
    run.events.on('relay', ({ stage }) => stages.push(stage));
    run.damage.state.engine = 0.4;
    run.police.violent();
    expect(run.police.level).toBe(2);
    const { x, y, z } = twin.pos;
    run.car.teleport(x + Math.cos(twin.yaw) * 2.6, y + 0.05, z - Math.sin(twin.yaw) * 2.6, twin.yaw);
    pass(run, RUN.relay.unseenFor + RUN.relay.time + 1);
    expect(stages).toEqual(['leave', 'enter']);
    expect(run.damage.state.engine).toBe(1);
    expect(run.leftBehind?.engine).toBeCloseTo(0.4, 5);
    expect(run.police.level).toBe(1);
    expect(Math.hypot(run.car.pos.x - x, run.car.pos.z - z)).toBeLessThan(0.5);
    run.dispose();
  });

  it('« Fausse alerte » : les renforts arrivent 20 s plus tard', () => {
    const arrival = (assets: AssetId[]): number => {
      const run = start(assets);
      // Loin des recherches : personne ne vient l'arrêter pendant la mesure.
      const p = sample();
      const far = world.graph.between('h00', 'h01');
      world.graph.at(far, far.length / 2, p);
      run.car.teleport(p.x, p.y + 0.05, p.z, Math.atan2(p.tx, p.tz));
      pass(run, 1);
      run.police.violent();
      const before = run.police.activeCount;
      let at = Infinity;
      const from = run.clock;
      for (let i = 0; i < 60 / DT && at === Infinity && !run.ended; i++) {
        run.step(DT, still);
        if (run.police.activeCount > before) at = run.clock - from;
      }
      run.dispose();
      return at;
    };
    const normal = arrival([]);
    const delayed = arrival(['decoy']);
    expect(normal).toBeLessThan(12);
    expect(delayed).toBeGreaterThanOrEqual(RUN.fakeAlertDelay);
    expect(delayed).toBeLessThan(normal + RUN.fakeAlertDelay + 6);
  });

  it('« Fausses plaques » : détection réduite pendant la recherche seulement', () => {
    const run = start(['plates'], 5);
    const bot = new Bot(run, 0.8, new Rng('plaques'));
    const seen = new Map<string, boolean>();
    for (let i = 0; i < 90 / DT && !run.ended; i++) {
      bot.update(DT);
      run.step(DT, bot.intent);
      if (i % 6 === 0) seen.set(`${run.police.mode} ${run.police.visibility.disguised}`, true);
    }
    const states = [...seen.keys()];
    expect(states.some((s) => s.startsWith('pursuit'))).toBe(true);
    for (const s of states) expect(['search true', 'pursuit false', 'lost false', 'pursuit true', 'search false'].includes(s)).toBe(true);
    expect(states).toContain('search true');
    expect(states).toContain('pursuit false');
    run.dispose();
  });

  it('« Scanner » : un barrage se voit au moins 5 s avant son annonce', () => {
    const leads: number[] = [];
    for (let k = 0; k < 8 && leads.length < 1; k++) {
      const run = start(['scanner'], 5, 1, 0.6);
      const bot = new Bot(run, 0.95, new Rng(`scanner-${k}`));
      let planned = -1;
      run.police.events.on('radio', ({ code }) => {
        if (code === 'roadblock' && planned >= 0) leads.push(run.time - planned);
      });
      for (let i = 0; i < 200 / DT && !run.ended && leads.length < 1; i++) {
        bot.update(DT);
        run.step(DT, bot.intent);
        if (!run.police.planned) planned = -1;
        else if (planned < 0) planned = run.time;
      }
      run.dispose();
    }
    expect(leads.length).toBeGreaterThanOrEqual(1);
    for (const l of leads) expect(l).toBeGreaterThanOrEqual(ROADBLOCK.prepare - 0.6);
  });
});
