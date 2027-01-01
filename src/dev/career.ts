import { ASSET_IDS } from '../config/assets';
import { STORY } from '../config/contracts';
import { UPGRADE_IDS, UPGRADES } from '../config/economy';
import type { PlayerCarId } from '../config/vehicles';
import { Rng } from '../core/rng';
import type { CityWorld } from '../gameplay/cityWorld';
import { assetSlots, claimLevel, zonesOf } from '../gameplay/experience';
import { assetLimit, brief, defaultChoice, planRun, type Choice } from '../gameplay/planning';
import {
  board, buyCar, buyUpgrade, claimAtGarage, currentCar, currentSpec, keepMemory, newProgress, policeMemory, repair, settleContract, spendJokers, watchedHideouts,
  type Progress, type Settlement,
} from '../gameplay/progress';
import { upgradePrice } from '../gameplay/tuning';
import { playRun, type EscapeReport } from './simulate';

export interface CareerStep {
  contract: string;
  story: number;
  report: EscapeReport;
  settlement: Settlement;
  choice: Choice;
  familiarity: number;
  /** Pression de la police pendant ce contrat. */
  pressure: number;
  /** Argent après le contrat, puis après le passage au garage. */
  money: number;
  after: number;
  bought: string[];
}

export interface CareerOptions {
  /** Contrats joués au plus. */
  limit?: number;
  /** Continue après les contrats écrits, avec le premier contrat du tableau. */
  endless?: boolean;
  /** Améliorations d'origine : un moyen simple de rendre le pilote plus fort. */
  upgrades?: number;
  /** Pression figée, au lieu de suivre les résultats : pour mesurer sa difficulté. */
  pressure?: number;
  skill?: number;
  /** Voiture visée : le joueur économise jusqu'à pouvoir l'acheter. Sinon il améliore la sienne. */
  goal?: PlayerCarId | null;
  /** Le pilote dépense ses jokers et varie ses planques. */
  assets?: boolean;
  after?: (p: Progress, step: CareerStep) => void;
}

/** Lignes de journal gardées quand une fuite ne finit pas. */
const LAST_WORDS = 40;
/** Contrats joués par jour, pour les missions du jour. */
const RUNS_A_DAY = 4;

/** Une partie entière au pilote automatique : contrats, préparation, fuite, argent, garage. */
export function playCareer(world: CityWorld, seed: number, o: CareerOptions = {}): { progress: Progress; steps: CareerStep[] } {
  const p = newProgress();
  const steps: CareerStep[] = [];
  const rng = new Rng(`carriere-${seed}`);
  const { graph, city } = world;
  if (o.upgrades) for (const id of UPGRADE_IDS) currentCar(p).upgrades[id] = o.upgrades;
  for (let k = 0; k < (o.limit ?? 30) && (o.endless || p.story < STORY.length); k++) {
    world.setZones(zonesOf(p));
    const [contract] = board(p);
    const watched = watchedHideouts(p);
    const b = brief(graph, city, contract, watched);
    const choice = defaultChoice(b);
    if (o.assets !== false && p.won > 0) {
      const free = b.hideouts.filter((h) => !h.watched);
      choice.hideout = rng.pick(free).id;
      choice.post = rng.int(0, 2);
      // Le pilote ne sait pas changer de voiture : ce joker serait perdu.
      const useful = ASSET_IDS.filter((a) => a !== 'relay' && p.jokers[a] > 0);
      choice.assets = spendJokers(p, useful.sort(() => rng.next() - 0.5).slice(0, assetLimit(contract, assetSlots(p))));
    }
    const memory = policeMemory(p, graph.edges.length);
    if (o.pressure !== undefined) p.pressure = o.pressure;
    const { pressure } = p;
    const setup = planRun(b, choice, { spec: currentSpec(p), condition: currentCar(p).condition }, { memory, watched, pressure: p.pressure }, `${contract.id}-${p.played}-${seed}`);
    const report = playRun(world, setup, o.skill ?? rng.range(0.85, 1), rng.fork(`pilote-${k}`), { seed: k, limit: 900, details: true });
    if (!report.outcome) throw new Error(`fuite sans fin : ${contract.id}, ${report.error}\n${report.log.slice(-LAST_WORDS).join('\n')}`);
    const settlement = settleContract(p, contract, report.outcome, choice.hideout, `2027-01-${String(1 + Math.floor(k / RUNS_A_DAY)).padStart(2, '0')}`, choice.assets);
    keepMemory(p, memory);
    const money = p.money;
    const bought: string[] = [];
    if (repair(p)) bought.push('réparation');
    const { goal } = o;
    if (goal && buyCar(p, goal)) bought.push(goal);
    else if (!goal || p.cars[goal]) {
      for (const id of UPGRADE_IDS) {
        const price = upgradePrice(p.car, currentCar(p).upgrades[id]);
        if (price !== null && price < p.money * 0.6 && currentCar(p).upgrades[id] < UPGRADES.max && buyUpgrade(p, id)) bought.push(id);
      }
    }
    claimAtGarage(p);
    while (p.pending.length) claimLevel(p, p.pending[0]);
    const step: CareerStep = { contract: contract.id, story: contract.story, report, settlement, choice, familiarity: report.outcome.familiarity, pressure, money, after: p.money, bought };
    steps.push(step);
    o.after?.(p, step);
  }
  return { progress: p, steps };
}
