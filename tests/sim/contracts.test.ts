import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import { StreetMemory } from '../../src/ai/memory';
import { STORY } from '../../src/config/contracts';
import { TARGETS, type TargetId } from '../../src/config/targets';
import { PLAYER_CARS } from '../../src/config/vehicles';
import { Rng } from '../../src/core/rng';
import { describeEscape, playRun, type EscapeReport } from '../../src/dev/simulate';
import { CityWorld } from '../../src/gameplay/cityWorld';
import { generateContract, storyContract } from '../../src/gameplay/contracts';
import { freshCondition } from '../../src/gameplay/damage';
import { brief, defaultChoice, planRun } from '../../src/gameplay/planning';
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

/** Deux fuites par contrat écrit, au pilote automatique, avec des préparations différentes. */
describe('les six contrats écrits', () => {
  const reports: EscapeReport[] = [];
  beforeAll(() => {
    world.setZones([]);
    for (let rank = 0; rank < STORY.length; rank++) {
      const b = brief(world.graph, world.city, storyContract(rank), []);
      for (let k = 0; k < 2; k++) {
        const choice = defaultChoice(b);
        if (rank > 0) Object.assign(choice, { post: (rank + k) % 3, hideout: b.hideouts[(rank + k * 2) % 3].id });
        const setup = planRun(b, choice, { spec: PLAYER_CARS.marlo, condition: freshCondition() }, { memory: new StreetMemory(world.graph.edges.length), watched: [], pressure: 0 }, `contrat-${rank}-${k}`);
        reports.push(playRun(world, setup, 0.9, new Rng(`pilote-${rank}-${k}`), { seed: rank * 10 + k }));
      }
    }
  }, 120_000);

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
    expect(wins).toBeGreaterThanOrEqual(3);
  });

  it('ne font jamais apparaître la police en vue ni à moins de 120 m, et rendent le monde intact', () => {
    for (const r of reports) expect(r.unfair, describeEscape(r)).toBe(0);
    expect(world.physics.bodyCount()).toBe(0);
  });
});
