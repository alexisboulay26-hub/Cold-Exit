/**
 * Partie entière au pilote automatique, sans affichage :
 *   npx tsx tools/career.mts [seed=0] [n=1] [goal=pico] [skill=0.95] [limit=30] [endless=1] [upgrades=3] [pressure=0.5] [save=dossier]
 * `endless` : la partie continue après les contrats écrits. `upgrades` : niveau de la voiture au départ, pour un pilote plus fort.
 * `pressure` : pression figée.
 * Avec `save`, chaque étape est écrite au format de la sauvegarde du jeu : sert aux captures d'écran.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { DEFAULT_OPTIONS } from '../src/config/options';
import type { PlayerCarId } from '../src/config/vehicles';
import { playCareer } from '../src/dev/career';
import { CityWorld } from '../src/gameplay/cityWorld';
import { initPhysics } from '../src/physics/world';
import { formatSave } from '../src/save/save';
import { buildCity } from '../src/world/city';

const args = new Map(process.argv.slice(2).map((a) => a.split('=') as [string, string]));
const first = Number(args.get('seed') ?? 0);
const folder = args.get('save');
if (folder) mkdirSync(folder, { recursive: true });
await initPhysics();
const world = new CityWorld(buildCity());
for (let seed = first; seed < first + Number(args.get('n') ?? 1); seed++) {
  const t0 = performance.now();
  const { progress } = playCareer(world, seed, {
    limit: Number(args.get('limit') ?? 30),
    skill: args.has('skill') ? Number(args.get('skill')) : undefined,
    endless: args.has('endless'),
    upgrades: Number(args.get('upgrades') ?? 0),
    pressure: args.has('pressure') ? Number(args.get('pressure')) : undefined,
    goal: (args.get('goal') as PlayerCarId | undefined) ?? null,
    after: (p, step) => {
      const { report: r, settlement: s } = step;
      console.log(
        `${step.contract.padEnd(8)} ${r.result.padEnd(9)} ${r.time.toFixed(0).padStart(4)} s ${(r.distance / 1000).toFixed(1)} km niv ${r.maxLevel} repéré ${r.spotted}× usure ${(r.wear * 100).toFixed(0).padStart(3)} % ` +
          `connu ${(step.familiarity * 100).toFixed(0).padStart(3)} % pression ${step.pressure.toFixed(2)} | ${s.lines.map((l) => `${l.id} ${l.amount}`).join(', ') || 'rien'} → ${step.money} €, puis ${step.after} € ${step.bought.join('+')} | ` +
          `${step.choice.hideout} poste ${step.choice.post} ${step.choice.assets.join('+')}${s.watched ? ` | ${s.watched} surveillée` : ''} | ` +
          `taux ${s.xp.rate} % +${s.xp.total} XP niveau ${s.xp.after.level} [${s.xp.lines.map((l) => (l.kind === 'objective' ? l.aim.id : l.kind === 'daily' ? l.mission.count : l.kind === 'achievement' ? l.id : l.kind) + ' ' + l.xp).join(', ')}]`,
      );
      if (folder) writeFileSync(`${folder}/${seed}-${p.played}.json`, formatSave({ progress: p, options: DEFAULT_OPTIONS }));
    },
  });
  console.log(`# partie ${seed} : ${progress.won} réussites sur ${progress.played} contrats, ${progress.money} €, ${Object.keys(progress.cars).join(', ')}, ${((performance.now() - t0) / 1000).toFixed(0)} s de calcul`);
}
