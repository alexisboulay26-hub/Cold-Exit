import { beforeAll, describe, expect, it } from 'vitest';
import { StreetMemory } from '../../src/ai/memory';
import { ALERT } from '../../src/config/police';
import { describeEscape, simulateEscape, type EscapeReport } from '../../src/dev/simulate';
import { CityWorld } from '../../src/gameplay/cityWorld';
import { initPhysics } from '../../src/physics/world';
import { buildCity } from '../../src/world/city';

/**
 * Fuites complètes, sans affichage, pilotées automatiquement, trafic et piétons compris. Les séries sont
 * dans des fichiers séparés : Vitest les joue en parallèle.
 */
export function escapeSeries(from: number, count: number): void {
  describe(`fuites ${from} à ${from + count - 1}`, () => {
    let world: CityWorld;
    const reports: EscapeReport[] = [];

    beforeAll(async () => {
      await initPhysics();
      world = new CityWorld(buildCity());
      const memory = new StreetMemory(world.graph.edges.length);
      for (let seed = from; seed < from + count; seed++) reports.push(simulateEscape(world, memory, seed));
      // Cinq fuites entières : une minute sur une machine chargée.
    }, 150_000);

    it('se terminent toutes par une victoire ou une défaite, sans erreur ni blocage', () => {
      for (const r of reports) {
        expect(r.error, describeEscape(r)).toBe('');
        expect(['réussite', 'arrested', 'engine'], describeEscape(r)).toContain(r.result);
        expect(r.still, describeEscape(r)).toBeLessThan(30);
      }
    });

    it('donnent au moins une victoire et une défaite', () => {
      const wins = reports.filter((r) => r.result === 'réussite').length;
      expect(wins).toBeGreaterThanOrEqual(1);
      expect(wins).toBeLessThan(reports.length);
    });

    it('ne font jamais apparaître la police en vue, ni à moins de 120 m', () => {
      for (const r of reports) expect(r.unfair, describeEscape(r)).toBe(0);
    });

    it('ne laissent aucun corps physique derrière elles', () => {
      expect(world.physics.bodyCount()).toBe(0);
      expect(Math.max(...reports.map((r) => r.bodies))).toBeLessThan(90);
      expect(ALERT.units).toEqual([2, 4, 6]);
    });
  });
}
