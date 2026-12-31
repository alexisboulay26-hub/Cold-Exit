/**
 * Pilote automatique : joue des fuites complètes sans affichage et rapporte les résultats.
 *   npx tsx tools/bot.mts n=10 seed=0 [skill=0.9] [level=1] [ramp=1] [night=1] [rain=1] [car=pico] [details=1] [out=rapport.json]
 */
import { writeFileSync } from 'node:fs';
import { StreetMemory } from '../src/ai/memory';
import type { PlayerCarId } from '../src/config/vehicles';
import { describeEscape, simulateEscape, type EscapeReport } from '../src/dev/simulate';
import { CityWorld } from '../src/gameplay/cityWorld';
import { initPhysics } from '../src/physics/world';
import { buildCity } from '../src/world/city';

const args = new Map(process.argv.slice(2).map((a) => a.split('=') as [string, string]));
const number = (key: string): number | undefined => (args.has(key) ? Number(args.get(key)) : undefined);
const flag = (key: string): boolean | undefined => (args.has(key) ? args.get(key) === '1' : undefined);

await initPhysics();
const world = new CityWorld(buildCity());
const memory = new StreetMemory(world.graph.edges.length);
const reports: EscapeReport[] = [];
const count = number('n') ?? 10;
const first = number('seed') ?? 0;
for (let k = 0; k < count; k++) {
  const r = simulateEscape(world, memory, first + k, {
    skill: number('skill'),
    level: number('level'),
    night: flag('night'),
    rain: flag('rain'),
    car: args.get('car') as PlayerCarId | undefined,
    details: flag('details'),
    setup: { ramp: number('ramp') ?? 1 },
  });
  reports.push(r);
  if (!args.has('quiet')) console.log(describeEscape(r));
  if (flag('details')) console.log(r.log.map((l) => `   ${l}`).join('\n'));
}
const wins = reports.filter((r) => r.result === 'réussite');
const mean = (list: EscapeReport[]): number => (list.length ? list.reduce((s, r) => s + r.time, 0) / list.length : 0);
console.log(
  `# ${args.get('label') ?? ''} ${wins.length}/${count} réussites, durée moyenne ${mean(reports).toFixed(0)} s (réussites ${mean(wins).toFixed(0)} s), ` +
    `sans contact ${reports.filter((r) => !r.spotted).length}, niveau 3 atteint ${reports.filter((r) => r.maxLevel === 3).length} dont ${wins.filter((r) => r.maxLevel === 3).length} réussies, ` +
    `sans fin ${reports.filter((r) => r.result === 'sans fin').length}, erreurs ${reports.filter((r) => r.error).length}, fautives ${reports.reduce((s, r) => s + r.unfair, 0)}`,
);
const out = args.get('out');
if (out) writeFileSync(out, JSON.stringify(reports));
