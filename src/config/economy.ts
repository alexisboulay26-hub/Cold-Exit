/** Argent : gains, réparations, prix. */
import type { PlayerCarId } from './vehicles';

export const ECONOMY = {
  bonus: {
    /** Sans dégâts importants, sans atteindre le niveau 3, itinéraire peu mémorisé : part du gain de base. */
    intact: 0.2,
    quiet: 0.2,
    fresh: 0.15,
  },
  /** Une réparation ne coûte jamais plus que cette part du gain du dernier contrat. */
  repairCap: 0.25,
  /** Prix pour remettre à neuf une épave, avant plafond. */
  repairFull: {
    marlo: 3200, moineau: 3000, pico: 3600, lumen: 3800, bastion: 4400, mastoc: 4600, vesper: 7500, ravin: 7000, tonnerre: 8500, nocturne: 12000,
  } satisfies Record<PlayerCarId, number>,
  repairRound: 10,
  /** Remise en état gratuite de l'équipe : la voiture roule toujours au contrat suivant. */
  patch: { engine: 0.5, tires: 0.8, zones: 0.25, pull: 0.012, bent: 0.3 },
  /** `null` : elle ne se vend pas, elle se gagne sur la route de progression. */
  prices: {
    marlo: 0, moineau: null, pico: 12000, lumen: 17000, bastion: 22000, mastoc: null, vesper: 40000, ravin: null, tonnerre: 85000, nocturne: null,
  } satisfies Record<PlayerCarId, number | null> as Record<PlayerCarId, number | null>,
} as const;

export type UpgradeId = 'engine' | 'brakes' | 'tires' | 'suspension' | 'armor';

/** Améliorations : trois niveaux chacune. Chaque valeur s'ajoute à chaque niveau et change la physique. */
export const UPGRADES = {
  max: 3,
  /** Prix des niveaux 1, 2 et 3, puis facteur selon la voiture. */
  prices: [1400, 2900, 5200],
  carFactor: {
    marlo: 1, moineau: 1, pico: 1.1, lumen: 1.15, bastion: 1.3, mastoc: 1.4, vesper: 1.6, ravin: 1.8, tonnerre: 2.1, nocturne: 2.8,
  } satisfies Record<PlayerCarId, number>,
  round: 50,
  engine: { torque: 0.07 },
  brakes: { torque: 0.08, bite: 0.045, capacity: 0.35 },
  tires: { grip: 0.03, slide: 0.02 },
  suspension: { frequency: 0.06, damping: 0.05, antiRoll: 0.14, lower: 0.012, loadSensitivity: 0.1 },
  armor: { toughness: 0.3, mass: 16 },
} as const;

export const UPGRADE_IDS: readonly UpgradeId[] = ['engine', 'brakes', 'tires', 'suspension', 'armor'];
/** Voitures du garage, de la plus modeste à la plus rapide. */
export const CAR_IDS: readonly PlayerCarId[] = ['marlo', 'moineau', 'pico', 'lumen', 'bastion', 'mastoc', 'vesper', 'ravin', 'tonnerre', 'nocturne'];

/** Échelle des jauges du garage : valeur de la jauge vide, puis pleine, dans l'unité de chaque mesure. */
export const RATINGS = {
  power: [25, 290],
  speed: [40, 105],
  grip: [0.78, 1.38],
  brakes: [0.7, 1.4],
  armor: [5, 190],
  stealth: [0.6, 1.5],
} as const;
