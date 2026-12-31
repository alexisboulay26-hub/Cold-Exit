/** Contrats écrits, puis règles du générateur sans fin. */
import type { TimeOfDay } from './atmosphere';
import type { TargetId } from './targets';

/** Contraintes. `fragile` : les chocs réduisent le gain. `alerted` : départ en alerte 2. `rising` : alerte rapide. `lone` : un seul atout. */
export type RuleId = 'fragile' | 'alerted' | 'rising' | 'lone';
/** Objectifs bonus, mesurés à la fin de la fuite. */
export type GoalId = 'time' | 'level' | 'clean' | 'spotted' | 'speed' | 'shortcuts';
/** Tout ce qu'un contrat peut demander en plus d'arriver : les objectifs bonus, puis ceux qui ne rapportent que de l'XP. */
export type AimId = GoalId | 'launch' | 'drift' | 'near' | 'shaken' | 'fresh';

export interface Aim {
  id: AimId;
  value: number;
}

export interface Goal extends Aim {
  id: GoalId;
  /** Part du gain de base ajoutée si l'objectif est atteint. */
  bonus: number;
}

export interface Contract {
  id: string;
  target: TargetId;
  /** Rang du contrat écrit (0 à 5), ou -1 pour un contrat généré. */
  story: number;
  pay: number;
  time: TimeOfDay;
  rain: boolean;
  rule: RuleId | null;
  goal: Goal | null;
  /** Alerte de départ, vitesse de montée et adresse de la police (1 : normales). */
  level: number;
  ramp: number;
  skill: number;
  /** Risque affiché, de 1 à 5. */
  risk: number;
}

export const STORY: readonly Omit<Contract, 'id' | 'story'>[] = [
  { target: 'orsel', pay: 2500, time: 'day', rain: false, rule: null, goal: null, level: 1, ramp: 0.7, skill: 0.8, risk: 1 },
  { target: 'change', pay: 3800, time: 'dusk', rain: false, rule: null, goal: { id: 'level', value: 2, bonus: 0.15 }, level: 1, ramp: 0.9, skill: 0.86, risk: 2 },
  { target: 'entrepot', pay: 5100, time: 'night', rain: false, rule: null, goal: { id: 'spotted', value: 3, bonus: 0.15 }, level: 1, ramp: 0.95, skill: 0.9, risk: 2 },
  { target: 'vauclair', pay: 6400, time: 'dusk', rain: false, rule: 'fragile', goal: { id: 'time', value: 210, bonus: 0.15 }, level: 1, ramp: 0.95, skill: 0.9, risk: 3 },
  { target: 'fourgon', pay: 7700, time: 'day', rain: true, rule: 'alerted', goal: { id: 'shortcuts', value: 2, bonus: 0.15 }, level: 2, ramp: 1.3, skill: 1, risk: 4 },
  { target: 'phare', pay: 9000, time: 'night', rain: true, rule: 'rising', goal: { id: 'clean', value: 15, bonus: 0.2 }, level: 1, ramp: 1.8, skill: 0.96, risk: 5 },
];

export const GENERATOR = {
  /** Contrats proposés à chaque passage. */
  offers: 3,
  /** Derniers lieux joués, qui ne reviennent pas tout de suite. */
  recent: 4,
  /** Contrats réussis entre la difficulté la plus basse et le plafond. */
  start: 2,
  cap: 16,
  /** Gain de base, de la difficulté la plus basse au plafond, arrondi. */
  payLow: 3000,
  payHigh: 10500,
  payRound: 50,
  payNoise: 0.08,
  /** Avant la fin des contrats écrits, un contrat généré rapporte au plus cette part du contrat écrit. */
  sideShare: 0.72,
  /** Supplément de gain par contrainte. */
  rulePay: { fragile: 1.15, alerted: 1.15, rising: 1.2, lone: 1.1 } satisfies Record<RuleId, number>,
  ruleChance: [0.15, 0.75],
  rainChance: [0.1, 0.4],
  /** Poids du jour, du crépuscule et de la nuit. */
  times: [['day', 0.42], ['dusk', 0.28], ['night', 0.3]] as readonly (readonly [TimeOfDay, number])[],
  ramp: [0.8, 1.5],
  risingRamp: 1.5,
  skill: [0.84, 1],
  goalBonus: [0.1, 0.25],
  /** Valeurs possibles des objectifs, de la plus facile à la plus dure. */
  goals: {
    time: [270, 240, 210, 180],
    level: [2, 2, 1],
    clean: [25, 18, 12, 8],
    spotted: [4, 3, 2],
    speed: [120, 135, 150],
    shortcuts: [1, 2, 3],
  } satisfies Record<GoalId, readonly number[]>,
  /** Hasard autour de la valeur prévue par la difficulté (rangs), et arrondi du bonus. */
  goalNoise: 0.6,
  goalRound: 0.05,
  /** Du plus tranquille au plus risqué : décalage de difficulté des contrats à côté du contrat écrit, puis par rang quand il n'y en a plus. */
  sideSpread: [-0.12, 0.08],
  spread: 0.16,
} as const;

/** Risque affiché de 1 à 5 : départ, puis poids de chaque difficulté au-dessus de l'ordinaire. */
export const RISK = { base: 0.6, level: 1.3, ramp: 1.5, usualRamp: 0.8, rain: 0.7, rule: 0.6, skill: 5, usualSkill: 0.92, most: 5 } as const;

/** Objet fragile : part du gain perdue par unité de choc encaissée, et perte maximale. */
export const FRAGILE = { loss: 0.6, most: 0.6 } as const;
