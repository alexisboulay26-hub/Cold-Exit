/** Silhouettes humaines : proportions (m), allure, couleurs. Personne n'est jamais blessé. */

/** Articulations au repos, debout, face à +z. */
export const FIGURE = {
  hip: { x: 0.095, y: 0.9 },
  knee: 0.49,
  shoulder: { x: 0.205, y: 1.42 },
  elbow: 1.14,
  /** Pivot du buste. */
  waist: 0.95,
} as const;

/** Mouvement des membres (rad), à la marche puis à la course. */
export const GAIT = {
  /** Longueur d'une foulée complète, deux pas (m). */
  walkStride: 1.45,
  runStride: 2.5,
  thigh: [0.44, 0.86],
  knee: [0.75, 1.55],
  arm: [0.38, 0.95],
  elbow: [0.25, 1.65],
  lean: [0.03, 0.2],
  /** Rotation des épaules (rad) et rebond vertical (m). */
  twist: [0.08, 0.2],
  bounce: [0.02, 0.055],
} as const;

/** Accessoires montrés ou non, à additionner. */
export const LOOK = { bag: 1, longHair: 2, coat: 4 } as const;

export interface Outfit {
  skin: number;
  hair: number;
  top: number;
  low: number;
  look: number;
}

/** L'équipe : tenues sombres, bonnets, un sac chacun. */
export const CREW: readonly Outfit[] = [
  { skin: 0xc68f6a, hair: 0x23282b, top: 0x2f3a40, low: 0x20262a, look: LOOK.bag },
  { skin: 0x8a5a3c, hair: 0x4a2a22, top: 0x54402f, low: 0x23282c, look: LOOK.bag | LOOK.coat },
];

/** Passants : tenues de tous les jours, tirées au sort. */
export const WARDROBE = {
  skin: [0xe0b08c, 0xd9a27c, 0xc68f6a, 0xa8714d, 0x8a5a3c, 0x6b432c],
  hair: [0x1c1714, 0x2e221b, 0x5a3a22, 0x8a6238, 0xa79a8c, 0x4a2a22],
  top: [0xb9483a, 0xc9b48c, 0x3f5d74, 0x6b7a58, 0x8f8a80, 0x2f3338, 0xa86a3a, 0x54707a, 0x7c3f4a, 0xd8d2c4],
  low: [0x3d4f63, 0x2c2f35, 0x5a5146, 0x74694f, 0x23303d, 0x4a4d50],
  /** Part de cheveux longs, de manteaux, de sacs. */
  longHair: 0.42,
  coat: 0.3,
  bag: 0.24,
} as const;

/** Piétons : allure, regroupement autour du joueur, plongeon. Ils ne sont jamais touchés. */
export const WALKERS = {
  max: 34,
  /** Part présente la nuit et sous la pluie. */
  night: 0.6,
  rain: 0.65,
  /** Relevé des trottoirs (m) : pas, distance gardée avec les façades et avec la chaussée, largeur minimale du trottoir. */
  walk: { step: 2, wall: 0.45, curb: 0.5, width: 1.4, body: 0.34 },
  /** Vitesse de marche, de course après une frayeur (m/s), durée de cette course (s). */
  pace: [1.05, 1.65],
  run: 3.6,
  scared: 2.6,
  /** Mise en route et arrêt (m/s²), demi-tour (rad/s), pas pressé pour rejoindre sa ligne (part de l'allure). */
  start: 5,
  turnRate: 7,
  hurry: 1.25,
  /** Passants immobiles au départ (part), écart entre deux passants et avec une voiture (m). */
  standing: 0.22,
  apart: [2.5, 4],
  /** Arrêts : chances par seconde de s'arrêter, durée (s). */
  stop: { chance: 0.025, time: [3, 9] },
  /** Apparition et retrait hors de vue (m) ; au départ, les abords sont déjà peuplés. */
  spawn: { min: 32, max: 105, far: 125, first: 7, tries: 5, every: 0.1 },

  /** Danger : anticipation (s), vitesse à partir de laquelle on s'en soucie (m/s), marge autour de la voiture (m), portée (m). */
  danger: { time: 1.25, speed: 1.4, margin: 0.8, range: 46 },
  /** Plongeon : avance prise sur la voiture (part de la vitesse) et glissade au sol (part), vitesse minimale et maximale (m/s), durée du saut, temps au sol, temps pour se relever (s), hauteur du saut (m). */
  dive: { min: 3.6, max: 12, leap: 0.45, down: 0.22, rise: 0.6, lift: 0.5, extra: 0.6, haste: 1.15, slide: 0.35 },
  /** À plat ventre : bascule du corps (rad), épaisseur couchée (m). */
  lie: 1.48,
  thickness: 0.13,
  /** Contre un mur, on peut se glisser dans l'embrasure d'une porte de cette profondeur (m). */
  doorway: 0.95,
  /** Jamais plus près que cela d'une carrosserie (m). */
  keepOut: 0.34,
  /** Une voiture rapide qui passe à cette distance fait courir les gens (m, m/s). */
  fright: { distance: 7, speed: 13 },
} as const;
