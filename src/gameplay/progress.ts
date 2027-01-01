import { StreetMemory } from '../ai/memory';
import { FIRST_JOKERS, MAX_STOCK, type AssetId, type Jokers } from '../config/assets';
import { GENERATOR, STORY, type Contract } from '../config/contracts';
import { ECONOMY, type UpgradeId } from '../config/economy';
import type { CarLook, LookId, LookSlot } from '../config/looks';
import type { HideoutId } from '../config/places';
import type { TargetId } from '../config/targets';
import { PRESSURE } from '../config/pressure';
import { PERKS, type AchievementDef, type AchievementId } from '../config/progression';
import type { PlayerCarId, VehicleSpec } from '../config/vehicles';
import { offers } from './contracts';
import { copyCondition, freshCondition } from './damage';
import { patchUp, payout, repairPrice, type Payout } from './economy';
import {
  claimAchievements, dayOf, hasPerk, looksOf, noCounts, nothingKept, settleExperience, shelveLevels, zonesOf, type Counts, type DailyState, type Kept, type XpReport,
} from './experience';
import { newCar, type OwnedCar } from './ownedCar';
import { nextPressure } from './pressure';
import type { RunResult } from './run';
import { tunedSpec, upgradePrice } from './tuning';

/** Explications données une seule fois. */
export type Lesson = 'drive' | 'prepare' | 'memory' | 'garage' | 'watched' | 'patrols';

/** Tout ce que le joueur garde d'une partie à l'autre. */
export interface Progress {
  money: number;
  /** Rang du prochain contrat écrit ; au-delà du dernier, ils sont tous réussis. */
  story: number;
  played: number;
  won: number;
  /** Pression de la police, de 0 à 1 : elle suit les résultats du joueur. */
  pressure: number;
  cars: Partial<Record<PlayerCarId, OwnedCar>>;
  car: PlayerCarId;
  /** Gain de base du dernier contrat joué : il plafonne les réparations. */
  lastPay: number;
  /** Derniers lieux joués, le plus récent en premier. */
  recent: TargetId[];
  /** Planques des deux derniers contrats réussis, la plus récente en premier. */
  hideouts: HideoutId[];
  /** Rues mémorisées par la police : rang et valeur. */
  memory: [number, number][];
  lessons: Lesson[];
  /** XP gagnée depuis le début, dernier palier dont les récompenses ont été mises de côté, et paliers que le joueur n'a pas encore récupérés. */
  xp: number;
  paidLevel: number;
  pending: number[];
  /** Acquis d'une ancienne route de récompenses. */
  kept: Kept;
  /** Améliorations offertes, pas encore utilisées. */
  vouchers: number;
  /** Jokers en réserve. */
  jokers: Jokers;
  /** Compteurs de toute la partie, planques et lieux déjà réussis au moins une fois. */
  counts: Counts;
  seenHideouts: HideoutId[];
  seenTargets: TargetId[];
  achievements: AchievementId[];
  daily: DailyState;
}

/** Voiture telle qu'elle est vendue : ce que montre le garage avant l'achat. */
export const stockCar: Readonly<OwnedCar> = newCar();

export const newProgress = (): Progress => ({
  money: 0,
  story: 0,
  played: 0,
  won: 0,
  pressure: PRESSURE.start,
  cars: { marlo: newCar() },
  car: 'marlo',
  lastPay: STORY[0].pay,
  recent: [],
  hideouts: [],
  memory: [],
  lessons: [],
  xp: 0,
  paidLevel: 1,
  pending: [],
  kept: nothingKept(),
  vouchers: 0,
  jokers: { ...FIRST_JOKERS },
  counts: noCounts(),
  seenHideouts: [],
  seenTargets: [],
  achievements: [],
  daily: { day: '', done: [0, 0, 0] },
});

export function currentCar(p: Progress): OwnedCar {
  return p.cars[p.car] as OwnedCar;
}

export const currentSpec = (p: Progress): VehicleSpec => tunedSpec(p.car, currentCar(p).upgrades);

/** Planque utilisée deux fois de suite : la police l'attend au prochain contrat. */
export const watchedHideouts = (p: Progress): HideoutId[] => (p.hideouts.length > 1 && p.hideouts[0] === p.hideouts[1] ? [p.hideouts[0]] : []);

export const board = (p: Progress): Contract[] => offers(p.story, p.played, p.won, p.recent, zonesOf(p));

/** Départ d'une fuite : chaque joker choisi et encore en réserve est dépensé. Renvoie ceux qui servent vraiment. */
export function spendJokers(p: Progress, wanted: readonly AssetId[]): AssetId[] {
  const spent = wanted.filter((id) => p.jokers[id] > 0);
  for (const id of spent) p.jokers[id]--;
  return spent;
}

const giveBack = (p: Progress, ids: readonly AssetId[]): void => {
  for (const id of ids) p.jokers[id] = Math.min(MAX_STOCK, p.jokers[id] + 1);
};

/** Ce que la police a retenu des contrats précédents. */
export const policeMemory = (p: Progress, segments: number): StreetMemory => new StreetMemory(segments, p.memory);

/** Fin de contrat : la police garde ce qu'elle vient d'apprendre, tout le reste s'estompe. */
export function keepMemory(p: Progress, memory: StreetMemory): void {
  memory.settle();
  p.memory = memory.serialize();
}

export interface Settlement extends Payout {
  /** Jokers rendus au joueur : tous si l'équipe n'est jamais partie, un seul après une réussite avec l'avantage `recover`. */
  returned: AssetId[];
  /** La planque vient d'être utilisée deux fois de suite. */
  watched: HideoutId | null;
  /** Dernier contrat écrit réussi à l'instant. */
  finale: boolean;
  /** Gain versé une seconde fois, après une vidéo regardée jusqu'au bout. */
  doubled: boolean;
  /** Taux de réussite, XP et récompenses. */
  xp: XpReport;
}

/** Inscrit le résultat d'un contrat : argent, XP, état de la voiture, planque, déblocages. `spent` : jokers dépensés au départ. */
export function settleContract(p: Progress, contract: Contract, result: RunResult, hideout: HideoutId, day = dayOf(new Date()), spent: readonly AssetId[] = []): Settlement {
  const pay = payout(contract, result, hasPerk(p, 'fence'));
  const returned = result.reason === 'abandoned' && result.time <= 0 ? [...spent] : result.won && hasPerk(p, 'recover') ? spent.slice(0, 1) : [];
  giveBack(p, returned);
  // Un abandon n'apprend rien sur le niveau du joueur.
  if (result.reason !== 'abandoned') p.pressure = nextPressure(p.pressure, result.won, p.played);
  p.played++;
  p.lastPay = contract.pay;
  p.recent = [contract.target, ...p.recent.filter((t) => t !== contract.target)].slice(0, GENERATOR.recent);
  p.money += pay.total;
  const car = currentCar(p);
  car.condition = copyCondition(result.condition);
  patchUp(car.condition);
  let finale = false;
  if (result.won) {
    p.won++;
    p.hideouts = [hideout, ...p.hideouts].slice(0, 2);
    if (contract.story >= 0 && contract.story === p.story) {
      p.story++;
      finale = p.story === STORY.length;
    }
  }
  const watched = result.won ? watchedHideouts(p) : [];
  const xp = settleExperience(p, contract, result, hideout, pay.total, day);
  return { ...pay, returned, watched: watched[0] ?? null, finale, doubled: false, xp };
}

/** Vidéo regardée jusqu'au bout : le gain de ce contrat est versé une seconde fois, jamais une troisième. */
export function doublePay(p: Progress, s: Settlement): boolean {
  if (s.doubled || s.total <= 0) return false;
  s.doubled = true;
  p.money += s.total;
  return true;
}

// --- garage : chaque achat renvoie `false` et ne change rien s'il est impossible -----------

/** Prix demandé pour la réparation. Le garage ne réclame jamais plus que ce que le joueur possède. */
export const repairCost = (p: Progress, car: PlayerCarId = p.car): number => {
  const owned = p.cars[car];
  const share = hasPerk(p, 'repair') ? PERKS.repair : 1;
  return owned ? Math.min(Math.ceil(repairPrice(car, owned.condition, p.lastPay) * share), p.money) : 0;
};

/** Une réparation est utile dès que la voiture n'est plus neuve. */
export const needsRepair = (p: Progress, car: PlayerCarId = p.car): boolean => {
  const owned = p.cars[car];
  return !!owned && repairPrice(car, owned.condition, Infinity) > 0;
};

export function repair(p: Progress, free = false): boolean {
  if (!needsRepair(p)) return false;
  if (!free) p.money -= repairCost(p);
  currentCar(p).condition = freshCondition();
  return true;
}

export function buyUpgrade(p: Progress, id: UpgradeId): boolean {
  const { upgrades } = currentCar(p);
  const price = upgradePrice(p.car, upgrades[id]);
  if (price === null) return false;
  // Une amélioration offerte passe avant l'argent.
  if (p.vouchers > 0) p.vouchers--;
  else if (price > p.money) return false;
  else p.money -= price;
  upgrades[id]++;
  return true;
}

export function buyCar(p: Progress, car: PlayerCarId): boolean {
  const price = ECONOMY.prices[car];
  if (p.cars[car] || price === null || price > p.money) return false;
  p.money -= price;
  p.cars[car] = newCar();
  p.car = car;
  return true;
}

export function chooseCar(p: Progress, car: PlayerCarId): boolean {
  if (!p.cars[car] || p.car === car) return false;
  p.car = car;
  return true;
}

/** Change l'aspect de la voiture ; `null` remet celui d'origine. */
export function setLook<S extends LookSlot>(p: Progress, slot: S, id: CarLook[S]): boolean {
  const { look } = currentCar(p);
  if (look[slot] === id || (id !== null && !looksOf(p).has(id as LookId))) return false;
  look[slot] = id;
  return true;
}

/** Succès gagnés hors contrat (achat d'une voiture, dernière amélioration), et niveaux qu'ils font atteindre. */
export function claimAtGarage(p: Progress): AchievementDef[] {
  const won = claimAchievements(p);
  shelveLevels(p);
  return won;
}

/** Première fois qu'une explication est donnée. */
export function teach(p: Progress, lesson: Lesson): boolean {
  if (p.lessons.includes(lesson)) return false;
  p.lessons.push(lesson);
  return true;
}
