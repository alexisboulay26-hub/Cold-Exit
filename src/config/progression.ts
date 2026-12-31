/** Route de progression : XP, niveaux, récompenses, objectifs, succès, missions du jour. */
import type { AimId } from './contracts';
import type { LookId } from './looks';
import type { ZoneId } from './outskirts';

export const XP = {
  /** XP du niveau 1 au niveau 2, puis supplément à chaque niveau. */
  first: 150,
  more: 100,
  /** Contrat réussi : base et supplément par point de risque, multipliés par `floor` + taux de réussite (0 à 1). */
  contract: 100,
  risk: 25,
  floor: 0.5,
  /** Contrat manqué : part de la base, entière après cette durée de fuite (s). Un abandon ne rapporte rien. */
  failed: 0.2,
  failedAfter: 60,
  /** Objectif de mission : base et supplément par point de risque. */
  objective: 35,
  objectiveRisk: 8,
  /** Les trois missions du jour réussies. */
  allDaily: 150,
  /** Ancienne sauvegarde sans XP : ce que valait chaque contrat réussi. */
  perOldWin: 260,
} as const;

/** Taux de réussite d'un contrat : part de chaque critère, sur 100. */
export const SCORE = {
  done: 40,
  /** État de la voiture : note entière sans dégâts, nulle à partir de `wear`. */
  car: 20,
  wear: 0.5,
  /** Alerte la plus haute : note selon le niveau 1, 2 ou 3. */
  calm: 15,
  calmBy: [1, 0.6, 0],
  /** Discrétion : note entière jusqu'à `free` contacts avec la police, puis moins à chaque fois. */
  unseen: 10,
  free: 1,
  each: 0.3,
  /** Objectifs du contrat. */
  aims: 15,
} as const;

export type Reward =
  | { kind: 'zone'; zone: ZoneId }
  | { kind: 'money'; amount: number }
  | { kind: 'look'; ids: readonly LookId[] }
  /** Améliorations offertes au garage. */
  | { kind: 'voucher'; count: number }
  /** Avantages permanents : réparations moins chères, troisième atout. */
  | { kind: 'perk'; perk: PerkId };

export type PerkId = 'repair' | 'slot';

/** Récompenses de chaque niveau atteint. */
export const ROUTE: Readonly<Record<number, readonly Reward[]>> = {
  2: [{ kind: 'look', ids: ['azur', 'ivoire', 'sapin'] }],
  3: [{ kind: 'zone', zone: 'faubourg' }],
  4: [{ kind: 'money', amount: 2500 }],
  5: [{ kind: 'voucher', count: 1 }],
  6: [{ kind: 'zone', zone: 'val' }],
  7: [{ kind: 'look', ids: ['bandes', 'etoile'] }],
  8: [{ kind: 'money', amount: 4000 }],
  9: [{ kind: 'look', ids: ['corail', 'ardoise', 'lagon'] }],
  10: [{ kind: 'zone', zone: 'hauts' }],
  11: [{ kind: 'look', ids: ['minuit', 'rayons'] }],
  12: [{ kind: 'perk', perk: 'repair' }],
  13: [{ kind: 'look', ids: ['bleue', 'verte'] }],
  14: [{ kind: 'money', amount: 6000 }],
  15: [{ kind: 'perk', perk: 'slot' }],
  16: [{ kind: 'look', ids: ['duo', 'damier'] }],
  17: [{ kind: 'look', ids: ['cuivre', 'nuit', 'mercure'] }],
  18: [{ kind: 'voucher', count: 2 }],
  19: [{ kind: 'look', ids: ['blanches', 'massives'] }],
  20: [{ kind: 'money', amount: 10000 }],
  21: [{ kind: 'look', ids: ['charbon', 'sable', 'olive'] }],
  22: [{ kind: 'look', ids: ['eclair', 'numero'] }],
  23: [{ kind: 'look', ids: ['rose', 'violette'] }],
  24: [{ kind: 'money', amount: 15000 }, { kind: 'look', ids: ['bronze'] }],
  25: [{ kind: 'look', ids: ['aurore', 'or'] }],
};

export const LEVELS = {
  /** Dernier niveau de la route ; au-delà, chaque niveau demande `beyond` XP et rapporte de l'argent, sans fin. */
  last: 25,
  beyond: 2500,
  beyondPay: 3000,
} as const;

export const PERKS = {
  /** Part du prix des réparations avec l'avantage `repair`. */
  repair: 0.5,
  /** Atouts en plus avec l'avantage `slot`. */
  slot: 1,
} as const;

/** Objectifs ajoutés à chaque contrat : un de conduite, un de métier. Valeurs du risque 1 au risque 5. */
export const MISSION_AIMS = {
  drive: {
    launch: [1, 1, 1, 2, 2],
    drift: [25, 40, 60, 90, 120],
    near: [2, 3, 4, 6, 8],
    speed: [110, 120, 130, 140, 150],
    shortcuts: [1, 1, 2, 2, 3],
  },
  craft: {
    clean: [30, 25, 20, 15, 10],
    spotted: [4, 3, 3, 2, 2],
    time: [270, 240, 220, 200, 180],
    level: [2, 2, 2, 2, 2],
    shaken: [1, 2, 2, 3, 3],
    fresh: [35, 30, 25, 20, 15],
  },
  /** `fresh` n'a de sens que si la police a déjà appris des rues : premier contrat écrit qui peut le demander. */
  freshFrom: 2,
} as const satisfies { drive: Partial<Record<AimId, readonly number[]>>; craft: Partial<Record<AimId, readonly number[]>>; freshFrom: number };

/** Premier contrat : ce qu'il apprend de toute façon. */
export const FIRST_AIMS = [{ id: 'launch', value: 1 }, { id: 'shaken', value: 1 }] as const satisfies readonly { id: AimId; value: number }[];

/** Compteurs de toute la partie. Les distances sont en mètres. `speed` et `rate` gardent le meilleur résultat. */
export const COUNT_IDS = [
  'wins', 'earned', 'distance', 'drift', 'near', 'launch', 'shaken', 'shortcuts', 'knocked', 'clean', 'quiet', 'ghost', 'hot', 'night', 'rain', 'objectives', 'daily', 'speed', 'rate',
] as const;
export type CountId = (typeof COUNT_IDS)[number];
export const BEST_COUNTS: readonly CountId[] = ['speed', 'rate'];

/** Seuils de ce qui compte comme une fuite propre (usure) ou discrète (contacts). */
export const TALLY = { clean: 0.08, quietLevel: 3, hotLevel: 3 } as const;

export type AchievementStat = CountId | 'story' | 'hideouts' | 'targets' | 'cars' | 'maxed';

export interface AchievementDef {
  id: AchievementId;
  stat: AchievementStat;
  value: number;
  xp: number;
}

const list = [
  { id: 'first', stat: 'wins', value: 1, xp: 50 },
  { id: 'regular', stat: 'wins', value: 10, xp: 150 },
  { id: 'legend', stat: 'wins', value: 50, xp: 500 },
  { id: 'lastJob', stat: 'story', value: 6, xp: 400 },
  { id: 'signal', stat: 'launch', value: 10, xp: 100 },
  { id: 'sideways', stat: 'drift', value: 1000, xp: 150 },
  { id: 'glide', stat: 'drift', value: 8000, xp: 400 },
  { id: 'hair', stat: 'near', value: 50, xp: 150 },
  { id: 'needle', stat: 'near', value: 300, xp: 400 },
  { id: 'smoke', stat: 'shaken', value: 40, xp: 200 },
  { id: 'ghost', stat: 'ghost', value: 3, xp: 200 },
  { id: 'spotless', stat: 'clean', value: 10, xp: 200 },
  { id: 'inferno', stat: 'hot', value: 3, xp: 250 },
  { id: 'arrow', stat: 'speed', value: 175, xp: 150 },
  { id: 'century', stat: 'distance', value: 100_000, xp: 200 },
  { id: 'nomad', stat: 'distance', value: 500_000, xp: 500 },
  { id: 'alleys', stat: 'shortcuts', value: 25, xp: 150 },
  { id: 'downpour', stat: 'rain', value: 5, xp: 150 },
  { id: 'nightOwl', stat: 'night', value: 10, xp: 150 },
  { id: 'nineKeys', stat: 'hideouts', value: 9, xp: 200 },
  { id: 'allKeys', stat: 'hideouts', value: 18, xp: 500 },
  { id: 'cityTour', stat: 'targets', value: 12, xp: 250 },
  { id: 'fullMap', stat: 'targets', value: 20, xp: 600 },
  { id: 'fullGarage', stat: 'cars', value: 4, xp: 400 },
  { id: 'tuned', stat: 'maxed', value: 1, xp: 300 },
  { id: 'flawless', stat: 'rate', value: 100, xp: 200 },
  { id: 'planner', stat: 'objectives', value: 30, xp: 250 },
  { id: 'faithful', stat: 'daily', value: 15, xp: 300 },
  { id: 'clutter', stat: 'knocked', value: 100, xp: 100 },
] as const;
export type AchievementId = (typeof list)[number]['id'];
/** Succès : toujours là, à réussir une fois. */
export const ACHIEVEMENTS: readonly AchievementDef[] = list;

/** Missions du jour : trois par jour, une par difficulté. */
export const DAILY = {
  count: 3,
  xp: [80, 120, 170],
  /** Valeur demandée à chaque difficulté. */
  pool: {
    wins: [1, 2, 3],
    distance: [4000, 8000, 14000],
    drift: [120, 280, 500],
    near: [6, 14, 24],
    launch: [1, 2, 4],
    shaken: [2, 4, 7],
    shortcuts: [2, 5, 8],
    clean: [1, 2, 3],
    quiet: [1, 2, 3],
    objectives: [2, 4, 6],
    earned: [4000, 9000, 16000],
  } satisfies Partial<Record<CountId, readonly number[]>>,
} as const;
