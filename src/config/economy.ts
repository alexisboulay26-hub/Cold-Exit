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
  repairFull: { marlo: 3200, pico: 3600, bastion: 4400, vesper: 7500 } satisfies Record<PlayerCarId, number>,
  repairRound: 10,
  /** Remise en état gratuite de l'équipe : la voiture roule toujours au contrat suivant. */
  patch: { engine: 0.5, tires: 0.8, zones: 0.25, pull: 0.012, bent: 0.3 },
  prices: { marlo: 0, pico: 12000, bastion: 22000, vesper: 40000 } satisfies Record<PlayerCarId, number>,
} as const;

export type UpgradeId = 'engine' | 'brakes' | 'tires' | 'suspension' | 'armor';

/** Améliorations : trois niveaux chacune. Chaque valeur s'ajoute à chaque niveau et change la physique. */
export const UPGRADES = {
  max: 3,
  /** Prix des niveaux 1, 2 et 3, puis facteur selon la voiture. */
  prices: [1400, 2900, 5200],
  carFactor: { marlo: 1, pico: 1.1, bastion: 1.3, vesper: 1.6 } satisfies Record<PlayerCarId, number>,
  round: 50,
  engine: { torque: 0.07 },
  brakes: { torque: 0.08, bite: 0.045, capacity: 0.35 },
  tires: { grip: 0.03, slide: 0.02 },
  suspension: { frequency: 0.06, damping: 0.05, antiRoll: 0.14, lower: 0.012, loadSensitivity: 0.1 },
  armor: { toughness: 0.3, mass: 16 },
} as const;

export const UPGRADE_IDS: readonly UpgradeId[] = ['engine', 'brakes', 'tires', 'suspension', 'armor'];
export const CAR_IDS: readonly PlayerCarId[] = ['marlo', 'pico', 'bastion', 'vesper'];

/** Échelle des jauges du garage : valeur de la jauge vide, puis pleine, dans l'unité de chaque mesure. */
export const RATINGS = {
  power: [25, 215],
  speed: [40, 90],
  grip: [0.78, 1.25],
  brakes: [0.7, 1.4],
  armor: [5, 190],
  stealth: [0.6, 1.08],
} as const;
