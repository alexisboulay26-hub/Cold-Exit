import { beforeAll, describe, expect, it } from 'vitest';
import { playCareer, type CareerStep } from '../../src/dev/career';
import { CityWorld } from '../../src/gameplay/cityWorld';
import { currentCar, type Progress } from '../../src/gameplay/progress';
import { initPhysics } from '../../src/physics/world';
import { formatSave, newSave, parseSave } from '../../src/save/save';
import { buildCity } from '../../src/world/city';

/** Une partie complète au pilote automatique, du premier contrat à l'achat d'une voiture. Un fichier par partie : elles se jouent en même temps. */
export const careerSeries = (seed: number): unknown => describe('une partie jouée d’un bout à l’autre', () => {
  let world: CityWorld;
  beforeAll(async () => {
    await initPhysics();
    world = new CityWorld(buildCity());
    world.setZones([]);
  });

  it(`partie ${seed} : la première voiture après 2 à 4 réussites, jamais d’argent négatif, toujours une voiture qui roule`, () => {
    let boughtAt = 0;
    const check = (p: Progress, s: CareerStep): void => {
      expect(p.money).toBeGreaterThanOrEqual(0);
      const { condition } = currentCar(p);
      expect(condition.engine).toBeGreaterThan(0.3);
      expect(Math.min(...condition.tires)).toBeGreaterThan(0.5);
      expect(s.report.unfair).toBe(0);
      if (!boughtAt && p.cars.pico) boughtAt = p.won;
      // Ce qui est écrit se relit à l'identique après chaque contrat.
      const { memory: _, ...kept } = p;
      expect(parseSave(formatSave({ ...newSave(), progress: p }))?.progress).toMatchObject(kept);
    };
    const { steps } = playCareer(world, seed, { goal: 'pico', limit: 9, skill: 0.95, after: check });
    expect(steps.length).toBeGreaterThan(3);
    expect(boughtAt).toBeGreaterThanOrEqual(2);
    expect(boughtAt).toBeLessThanOrEqual(4);
  });
});
