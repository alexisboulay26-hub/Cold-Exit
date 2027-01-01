/** Route de progression : XP, paliers, récompenses, objectifs, succès, missions du jour. */
import type { AssetId } from './assets';
import type { AimId } from './contracts';
import type { LookId } from './looks';
import type { ZoneId } from './outskirts';
import type { PlayerCarId } from './vehicles';

export const XP = {
  /**
   * XP à gagner à chaque palier : [palier, XP], en ligne droite entre deux points, constante après le dernier.
   * Rythme voulu : deux à trois paliers par contrat au début, un après quatre contrats, un demi après dix.
   */
  curve: [[1, 110], [10, 130], [11, 330], [16, 370], [18, 740], [50, 900]],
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

/** Jokers gagnés d'un coup : lequel, et combien. */
export type JokerGift = readonly [AssetId, number];

export type Reward =
  | { kind: 'zone'; zone: ZoneId }
  | { kind: 'money'; amount: number }
  | { kind: 'look'; ids: readonly LookId[] }
  /** Jokers à dépenser pendant la préparation d'un contrat. */
  | { kind: 'joker'; gifts: readonly JokerGift[] }
  /** Voiture offerte : certaines ne se gagnent qu'ici. */
  | { kind: 'car'; car: PlayerCarId }
  /** Améliorations offertes au garage. */
  | { kind: 'voucher'; count: number }
  /** Avantages permanents : réparations moins chères, troisième joker par contrat, meilleur prix, joker rendu après une réussite. */
  | { kind: 'perk'; perk: PerkId };

export type PerkId = 'repair' | 'slot' | 'fence' | 'recover';

/** Récompenses de chaque palier atteint. */
export const ROUTE: Readonly<Record<number, readonly Reward[]>> = {
  2: [{ kind: 'look', ids: ['azur', 'ivoire', 'sapin'] }],
  3: [{ kind: 'joker', gifts: [['plates', 1], ['scanner', 1]] }],
  4: [{ kind: 'money', amount: 2500 }],
  5: [{ kind: 'zone', zone: 'faubourg' }],
  6: [{ kind: 'joker', gifts: [['decoy', 1], ['gate', 1]] }],
  7: [{ kind: 'look', ids: ['bandes', 'etoile'] }],
  8: [{ kind: 'money', amount: 4000 }],
  9: [{ kind: 'voucher', count: 1 }],
  10: [{ kind: 'car', car: 'moineau' }],
  11: [{ kind: 'zone', zone: 'val' }],
  12: [{ kind: 'joker', gifts: [['relay', 1], ['plates', 1]] }],
  13: [{ kind: 'look', ids: ['corail', 'ardoise', 'lagon'] }],
  14: [{ kind: 'money', amount: 6000 }],
  15: [{ kind: 'perk', perk: 'repair' }],
  16: [{ kind: 'joker', gifts: [['scanner', 1], ['decoy', 1]] }],
  17: [{ kind: 'zone', zone: 'hauts' }],
  18: [{ kind: 'voucher', count: 2 }],
  19: [{ kind: 'look', ids: ['minuit', 'rayons'] }],
  20: [{ kind: 'car', car: 'mastoc' }],
  21: [{ kind: 'joker', gifts: [['gate', 2], ['relay', 1]] }],
  22: [{ kind: 'look', ids: ['bleue', 'verte'] }],
  23: [{ kind: 'money', amount: 10000 }],
  24: [{ kind: 'perk', perk: 'slot' }],
  25: [{ kind: 'look', ids: ['duo', 'damier'] }],
  26: [{ kind: 'joker', gifts: [['plates', 2], ['scanner', 1]] }],
  27: [{ kind: 'look', ids: ['cuivre', 'nuit', 'mercure'] }],
  28: [{ kind: 'money', amount: 15000 }],
  29: [{ kind: 'voucher', count: 2 }],
  30: [{ kind: 'perk', perk: 'fence' }],
  31: [{ kind: 'joker', gifts: [['decoy', 2], ['relay', 1]] }],
  32: [{ kind: 'look', ids: ['blanches', 'massives'] }],
  33: [{ kind: 'look', ids: ['charbon', 'sable', 'olive'] }],
  34: [{ kind: 'joker', gifts: [['gate', 2], ['plates', 1]] }],
  35: [{ kind: 'car', car: 'ravin' }],
  36: [{ kind: 'look', ids: ['eclair', 'numero'] }],
  37: [{ kind: 'money', amount: 20000 }],
  38: [{ kind: 'joker', gifts: [['scanner', 2], ['relay', 1]] }],
  39: [{ kind: 'look', ids: ['rose', 'violette'] }],
  40: [{ kind: 'perk', perk: 'recover' }],
  41: [{ kind: 'look', ids: ['citron', 'framboise', 'glacier'] }],
  42: [{ kind: 'money', amount: 25000 }],
  43: [{ kind: 'joker', gifts: [['plates', 2], ['decoy', 2]] }],
  44: [{ kind: 'look', ids: ['carbone', 'rubis'] }],
  45: [{ kind: 'voucher', count: 3 }],
  46: [{ kind: 'look', ids: ['perle', 'emeraude', 'grenat'] }],
  47: [{ kind: 'joker', gifts: [['scanner', 1], ['gate', 1], ['plates', 1], ['relay', 1], ['decoy', 1]] }],
  48: [{ kind: 'look', ids: ['ambre', 'bronze'] }],
  49: [{ kind: 'money', amount: 40000 }],
  50: [{ kind: 'car', car: 'nocturne' }, { kind: 'look', ids: ['aurore', 'or'] }],
};

export const LEVELS = {
  /** Dernier palier de la route ; au-delà, chaque palier rapporte de l'argent et un joker, sans fin. */
  last: 50,
  beyondPay: 4000,
} as const;

export const PERKS = {
  /** Part du prix des réparations avec l'avantage `repair`. */
  repair: 0.5,
  /** Jokers en plus par contrat avec l'avantage `slot`. */
  slot: 1,
  /** Supplément de gain avec l'avantage `fence`, en part du gain de base. */
  fence: 0.15,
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
  joker: JokerGift;
}

const list = [
  { id: 'first', stat: 'wins', value: 1, xp: 50, joker: ['scanner', 1] },
  { id: 'regular', stat: 'wins', value: 10, xp: 150, joker: ['plates', 1] },
  { id: 'legend', stat: 'wins', value: 50, xp: 500, joker: ['relay', 3] },
  { id: 'eternal', stat: 'wins', value: 100, xp: 800, joker: ['plates', 4] },
  { id: 'lastJob', stat: 'story', value: 6, xp: 400, joker: ['decoy', 2] },
  { id: 'signal', stat: 'launch', value: 10, xp: 100, joker: ['scanner', 1] },
  { id: 'sideways', stat: 'drift', value: 1000, xp: 150, joker: ['gate', 1] },
  { id: 'glide', stat: 'drift', value: 8000, xp: 400, joker: ['decoy', 2] },
  { id: 'hair', stat: 'near', value: 50, xp: 150, joker: ['plates', 1] },
  { id: 'needle', stat: 'near', value: 300, xp: 400, joker: ['plates', 2] },
  { id: 'smoke', stat: 'shaken', value: 40, xp: 200, joker: ['decoy', 1] },
  { id: 'ghost', stat: 'ghost', value: 3, xp: 200, joker: ['scanner', 1] },
  { id: 'spotless', stat: 'clean', value: 10, xp: 200, joker: ['relay', 1] },
  { id: 'inferno', stat: 'hot', value: 3, xp: 250, joker: ['decoy', 1] },
  { id: 'arrow', stat: 'speed', value: 175, xp: 150, joker: ['scanner', 1] },
  { id: 'century', stat: 'distance', value: 100_000, xp: 200, joker: ['gate', 1] },
  { id: 'nomad', stat: 'distance', value: 500_000, xp: 500, joker: ['relay', 2] },
  { id: 'alleys', stat: 'shortcuts', value: 25, xp: 150, joker: ['gate', 1] },
  { id: 'downpour', stat: 'rain', value: 5, xp: 150, joker: ['plates', 1] },
  { id: 'nightOwl', stat: 'night', value: 10, xp: 150, joker: ['plates', 1] },
  { id: 'nineKeys', stat: 'hideouts', value: 9, xp: 200, joker: ['gate', 1] },
  { id: 'allKeys', stat: 'hideouts', value: 18, xp: 500, joker: ['gate', 3] },
  { id: 'cityTour', stat: 'targets', value: 12, xp: 250, joker: ['scanner', 1] },
  { id: 'fullMap', stat: 'targets', value: 20, xp: 600, joker: ['scanner', 3] },
  { id: 'fullGarage', stat: 'cars', value: 4, xp: 400, joker: ['relay', 1] },
  { id: 'collector', stat: 'cars', value: 10, xp: 800, joker: ['relay', 3] },
  { id: 'tuned', stat: 'maxed', value: 1, xp: 300, joker: ['decoy', 1] },
  { id: 'workshop', stat: 'maxed', value: 4, xp: 600, joker: ['scanner', 2] },
  { id: 'flawless', stat: 'rate', value: 100, xp: 200, joker: ['plates', 1] },
  { id: 'planner', stat: 'objectives', value: 30, xp: 250, joker: ['relay', 1] },
  { id: 'faithful', stat: 'daily', value: 15, xp: 300, joker: ['decoy', 2] },
  { id: 'clutter', stat: 'knocked', value: 100, xp: 100, joker: ['gate', 1] },
] as const satisfies readonly { id: string; stat: AchievementStat; value: number; xp: number; joker: JokerGift }[];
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
