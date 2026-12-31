import type { SurfaceId } from './surfaces';

/** Couleur (lumière linéaire) des projections de chaque revêtement. */
type Tint = readonly [number, number, number];

/** Effets visuels : particules, traces, pluie, tôle froissée. Rien ici ne change la conduite. */
export const EFFECTS = {
  /** Places dans chaque réserve de particules, multipliées par la qualité. */
  puffs: 1100,
  sparks: 420,
  skids: 2200,
  rain: 6500,
  /** Au-delà de cette distance de la caméra, une voiture ne projette plus rien (m). */
  reach: 85,

  tyre: {
    /** Glissement au sol (m/s) à partir duquel le pneu fume, puis fumée pleine. */
    from: 3.2,
    full: 11,
    /** Bouffées par seconde et par roue. */
    rate: 34,
    life: [0.8, 2],
    size: [0.36, 2.2],
    alpha: 0.5,
    rise: 0.55,
    /** Part de la vitesse de la voiture gardée par la fumée. */
    carry: 0.16,
    tint: [0.74, 0.75, 0.78] as Tint,
  },
  dust: { from: 1.5, full: 12, rate: 20, life: [0.8, 1.9], size: [0.35, 2.3], alpha: 0.3, rise: 0.25, carry: 0.1 },
  dustTint: { dirt: [0.36, 0.28, 0.2], sand: [0.6, 0.5, 0.36], grass: [0.2, 0.2, 0.11] } as Partial<Record<SurfaceId, Tint>>,
  /** Gerbes derrière les roues sur sol mouillé. */
  spray: { from: 5, full: 22, rate: 34, life: [0.3, 0.62], size: [0.2, 1.15], alpha: 0.34, up: [0.8, 2.4], carry: 0.66, gravity: 4.5, tint: [0.95, 1, 1.05] as Tint },

  /** Moteur blessé : vapeur blanche, puis fumée de plus en plus sombre. */
  engine: { rate: 16, life: [0.9, 1.9], size: [0.28, 1.5], alpha: [0.2, 0.6], rise: 1.5, carry: 0.55, steam: [0.8, 0.82, 0.85] as Tint, soot: [0.07, 0.07, 0.075] as Tint, /** Fumée au-delà de laquelle elle noircit. */ dark: 0.3 },

  /** Étincelles : par choc, et par seconde en frottement ; impulsion minimale (N·s), vitesse de frottement (m/s). */
  spark: { minImpulse: 900, perImpulse: 1 / 300, max: 44, rub: 4, speed: [2.5, 9], life: [0.22, 0.65], gravity: 9.8, width: 0.009, tail: 0.04 },
  /** Bouffée de poussière et d'éclats au point d'un gros choc. */
  burst: { impulse: 6000, count: 7, tint: [0.4, 0.38, 0.36] as Tint },

  skid: {
    from: 2.6,
    full: 9,
    /** Longueur d'un segment (m), largeur par rapport au pneu, opacité, hauteur au-dessus du sol (m). */
    step: 0.32,
    width: 0.92,
    alpha: 0.62,
    /** Sur sol mouillé, la gomme marque peu. */
    wet: 0.35,
    lift: 0.012,
    /** Durée avant l'effacement, puis durée de celui-ci (s). */
    hold: 45,
    fade: 12,
    tint: [0.012, 0.012, 0.013] as Tint,
    soil: [0.05, 0.038, 0.024] as Tint,
  },

  rainfall: {
    /** Volume suivi par la caméra (m), vitesse de chute, vent (m/s), temps de pose d'une goutte (s). */
    box: [30, 17, 30],
    fall: 10.5,
    wind: [1.6, 0.9],
    exposure: 0.034,
    width: 0.0065,
    alpha: 0.42,
  },

  dent: {
    /** Bosses gardées par voiture, et voitures suivies. */
    max: 8,
    cars: 48,
    /** Impulsion (N·s) qui commence à marquer, puis choc le plus fort. */
    from: 1800,
    full: 26000,
    /** Rayon et enfoncement selon la force (m) ; enfoncement jamais dépassé. */
    radius: [0.42, 0.95],
    depth: [0.035, 0.2],
    limit: 0.27,
    /** Part de cet enfoncement sur un flanc. */
    side: 0.55,
    /** Deux chocs plus proches que cela creusent la même bosse (m). */
    merge: 0.4,
  },
} as const;
