import { beforeAll, describe, expect, it } from 'vitest';
import { StreetMemory } from '../../src/ai/memory';
import { PLAYER_CARS } from '../../src/config/vehicles';
import { Rng } from '../../src/core/rng';
import { describeEscape, playRun, type EscapeReport } from '../../src/dev/simulate';
import { CityWorld } from '../../src/gameplay/cityWorld';
import { storyContract } from '../../src/gameplay/contracts';
import { freshCondition } from '../../src/gameplay/damage';
import { brief, defaultChoice, planRun } from '../../src/gameplay/planning';
import { initPhysics } from '../../src/physics/world';
import { buildCity } from '../../src/world/city';

/** Deux fuites par contrat écrit, au pilote automatique, avec des préparations différentes. `ranks` : les contrats joués. */
export const storySeries = (ranks: readonly number[]): unknown => describe(`les contrats écrits ${ranks.map((r) => r + 1).join(', ')}`, () => {
  const reports: EscapeReport[] = [];
  let world: CityWorld;
  beforeAll(async () => {
    await initPhysics();
    world = new CityWorld(buildCity());
    world.setZones([]);
    for (const rank of ranks) {
      const b = brief(world.graph, world.city, storyContract(rank), []);
      for (let k = 0; k < 2; k++) {
        const choice = defaultChoice(b);
        if (rank > 0) Object.assign(choice, { post: (rank + k) % 3, hideout: b.hideouts[(rank + k * 2) % 3].id });
        const setup = planRun(b, choice, { spec: PLAYER_CARS.marlo, condition: freshCondition() }, { memory: new StreetMemory(world.graph.edges.length), watched: [], pressure: 0 }, `contrat-${rank}-${k}`);
        reports.push(playRun(world, setup, 0.9, new Rng(`pilote-${rank}-${k}`), { seed: rank * 10 + k }));
      }
    }
  }, 180_000);

  it('ont une fin, sans erreur ni blocage', () => {
    for (const r of reports) {
      expect(r.error, describeEscape(r)).toBe('');
      expect(['réussite', 'arrested', 'engine'], describeEscape(r)).toContain(r.result);
      expect(r.still, describeEscape(r)).toBeLessThan(30);
    }
  });

  it('ne sont jamais une balade : la police trouve le joueur', () => {
    expect(reports.filter((r) => r.spotted > 0).length).toBeGreaterThanOrEqual(reports.length - 1);
  });

  it('se gagnent, sans être gagnés d’avance', () => {
    const wins = reports.filter((r) => r.result === 'réussite').length;
    expect(wins).toBeGreaterThanOrEqual(2);
  });

  it('ne font jamais apparaître la police en vue ni à moins de 120 m, et rendent le monde intact', () => {
    for (const r of reports) expect(r.unfair, describeEscape(r)).toBe(0);
    expect(world.physics.bodyCount()).toBe(0);
  });
});
