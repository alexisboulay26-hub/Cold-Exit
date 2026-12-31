import type { RoadType } from './city';

export type LampKind = 'street' | 'boulevard' | 'lantern' | 'port';

export interface LampSpec {
  /** Hauteur de la source, longueur du bras, rayon éclairé (m), force relative, couleur. */
  height: number;
  arm: number;
  radius: number;
  power: number;
  color: number;
}

/** Sodium orangé en ville, lumière blanche et froide au port. */
export const LAMPS: Record<LampKind, LampSpec> = {
  boulevard: { height: 8.6, arm: 2.4, radius: 19, power: 1, color: 0xffa95c },
  street: { height: 7.2, arm: 1.7, radius: 15.5, power: 0.9, color: 0xff9c4a },
  lantern: { height: 4.3, arm: 0.7, radius: 11, power: 0.72, color: 0xffb066 },
  port: { height: 9.6, arm: 2.2, radius: 20, power: 0.95, color: 0xcfe6f2 },
};

/** Longueur du bras d'une lampe : nulle pour une applique posée contre un mur. */
export const lampArm = (kind: LampKind | 'wall'): number => (kind === 'wall' ? 0 : LAMPS[kind].arm);

/** Écart entre lampadaires d'un même côté, et côtés équipés. */
export const LAMP_SPACING: Partial<Record<RoadType, { every: number; both: boolean }>> = {
  boulevard: { every: 31, both: true },
  bridge: { every: 24, both: true },
  street: { every: 27, both: false },
  lane: { every: 27, both: false },
  old: { every: 21, both: false },
};

export const FURNITURE = {
  /** Distance minimale entre un lampadaire et un arbre (m). */
  lampFromTree: 2.2,
  /** Distance libre autour des carrefours, des portes de planque (m). */
  clearNode: 9,
  clearDoor: 7,
  /** Écart entre lampadaires au Val, en part de l'écart en ville. */
  countryLamps: 2.4,
  treeEvery: 14.5,
  palmEvery: 17,
  /** Longueur d'une place : le marquage au sol dessiné par le shader utilise la même valeur. */
  spotLength: 5.6,
  /** Part de places occupées. */
  parked: 0.42,
  signalSetback: 5.4,
} as const;

/** Objets légers : ils cèdent au choc. Masse (kg), demi-dimensions (m). */
export interface PropBody {
  mass: number;
  half: readonly [number, number, number];
  /** Débris : l'objet éclate au lieu de voler. */
  splinter?: boolean;
}

export const BREAKABLE = {
  bin: { mass: 18, half: [0.28, 0.5, 0.28] },
  bench: { mass: 45, half: [0.9, 0.42, 0.3] },
  cone: { mass: 3, half: [0.2, 0.35, 0.2] },
  barrier: { mass: 22, half: [1.1, 0.5, 0.18] },
  crate: { mass: 26, half: [0.6, 0.58, 0.6], splinter: true },
  pallet: { mass: 20, half: [0.6, 0.4, 0.5], splinter: true },
  barrel: { mass: 40, half: [0.32, 0.48, 0.32] },
  table: { mass: 16, half: [0.7, 0.42, 0.7], splinter: true },
  planter: { mass: 60, half: [0.6, 0.4, 0.6] },
  mailbox: { mass: 34, half: [0.28, 0.62, 0.24] },
  meter: { mass: 14, half: [0.12, 0.65, 0.1] },
  sign: { mass: 14, half: [0.3, 1.2, 0.05] },
  stall: { mass: 70, half: [1.4, 1.1, 0.9], splinter: true },
  spool: { mass: 60, half: [0.6, 0.55, 0.45] },
  bush: { mass: 8, half: [0.7, 0.5, 0.7] },
  umbrella: { mass: 8, half: [0.3, 1.1, 0.3] },
  hydrant: { mass: 55, half: [0.2, 0.4, 0.2] },
  bikeRack: { mass: 40, half: [1.1, 0.45, 0.3] },
  signal: { mass: 80, half: [0.14, 1.75, 0.14] },
  lampStreet: { mass: 105, half: [0.12, 3.6, 0.12] },
  lampBoulevard: { mass: 130, half: [0.14, 4.3, 0.14] },
  lampPort: { mass: 140, half: [0.15, 4.8, 0.15] },
} as const satisfies Record<string, PropBody>;
export type BreakableKind = keyof typeof BREAKABLE;

/** Objets fixes : rayon et hauteur du cylindre de collision (m). */
export const SOLID_PROPS: Partial<Record<string, { radius: number; height: number }>> = {
  tree: { radius: 0.28, height: 3 },
  treeSmall: { radius: 0.2, height: 2.4 },
  pine: { radius: 0.3, height: 3 },
  palm: { radius: 0.24, height: 4 },
  kiosk: { radius: 1.35, height: 2.8 },
  shelter: { radius: 0.5, height: 2.4 },
  pump: { radius: 0.5, height: 1.5 },
  bollardQuay: { radius: 0.26, height: 0.6 },
  dumpster: { radius: 0.9, height: 1.3 },
  cabinet: { radius: 0.4, height: 1.3 },
};
