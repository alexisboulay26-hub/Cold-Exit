/** Niveaux de qualité graphique. La physique n'en dépend jamais. */

export type QualityLevel = 'low' | 'medium' | 'high';
export type QualitySetting = QualityLevel | 'auto';

export interface QualitySpec {
  /** Densité de pixels maximale. */
  pixelRatio: number;
  /** Pixels calculés au plus, en millions : un écran 4K coûte alors autant qu'un écran ordinaire. */
  megapixels: number;
  /** Anticrénelage de l'image HDR (échantillons par pixel). */
  samples: number;
  hdr: boolean;
  bloom: boolean;
  /** Le halo lumineux part d'une image réduite d'autant : 2 ou 4. */
  bloomFrom: number;
  /** Matières simplifiées : ni relief fin, ni reflet du soleil sur les surfaces mates. */
  lite: boolean;
  /** Lectures de l'ombre par pixel (1, 3 ou 5), et netteté des textures vues de biais. */
  shadowTaps: 1 | 3 | 5;
  anisotropy: number;
  /** Taille de la carte d'ombre par cascade (0 : pas d'ombres), et portée en mètres. */
  shadowMap: number;
  shadowDistance: number;
  /** Portée d'affichage du décor (m). */
  viewDistance: number;
  /** Portée des petits objets, puis distance à laquelle le décor se simplifie (m). */
  propDistance: number;
  detailDistance: number;
  /** Multiplicateur du nombre de particules. */
  particles: number;
  /** Voitures civiles et piétons simulés autour du joueur. */
  traffic: number;
  pedestrians: number;
  /** Sol mouillé détaillé : ronds de pluie dans les flaques, reflets des gyrophares. */
  reflections: boolean;
  /** Résolution des peintures de voiture (pixels par mètre). */
  carTexture: number;
}

export const QUALITY: Record<QualityLevel, QualitySpec> = {
  low: {
    pixelRatio: 1,
    megapixels: 0.95,
    samples: 0,
    hdr: false,
    bloom: false,
    bloomFrom: 4,
    lite: true,
    shadowTaps: 1,
    anisotropy: 2,
    shadowMap: 768,
    shadowDistance: 46,
    viewDistance: 340,
    propDistance: 66,
    detailDistance: 22,
    particles: 0.45,
    traffic: 12,
    pedestrians: 14,
    reflections: false,
    carTexture: 90,
  },
  medium: {
    pixelRatio: 1.25,
    megapixels: 1.7,
    samples: 2,
    hdr: true,
    bloom: true,
    bloomFrom: 4,
    lite: false,
    shadowTaps: 3,
    anisotropy: 4,
    shadowMap: 1024,
    shadowDistance: 80,
    viewDistance: 700,
    propDistance: 130,
    detailDistance: 45,
    particles: 0.8,
    traffic: 25,
    pedestrians: 26,
    reflections: true,
    carTexture: 130,
  },
  high: {
    pixelRatio: 1.5,
    megapixels: 3.2,
    samples: 4,
    hdr: true,
    bloom: true,
    bloomFrom: 2,
    lite: false,
    shadowTaps: 5,
    anisotropy: 8,
    shadowMap: 2048,
    shadowDistance: 120,
    viewDistance: 760,
    propDistance: 190,
    detailDistance: 65,
    particles: 1,
    traffic: 25,
    pedestrians: 34,
    reflections: true,
    carTexture: 170,
  },
};

/** Part gardée de chaque réglage, par rapport au niveau de base. */
export interface Trim {
  resolution: number;
  shadows: number;
  particles: number;
  distance: number;
  traffic: number;
  /** Durée d'une image par rapport au niveau de base : estimation qui sert à choisir le bon cran d'un coup. */
  cost: number;
}

const full: Trim = { resolution: 1, shadows: 1, particles: 1, distance: 1, traffic: 1, cost: 1 };
const sharp: Trim = { ...full, resolution: 0.7, cost: 0.57 };
const last: Trim = { ...sharp, shadows: 0.6, particles: 0.5, distance: 0.7, traffic: 0.6, cost: 0.47 };

/**
 * Qualité automatique : baisses successives, dans l'ordre résolution, ombres, particules, distance, trafic.
 * Au bout de la liste, on passe au niveau inférieur. La physique ne change jamais.
 */
export const TRIMS: readonly Trim[] = [
  full,
  { ...full, resolution: 0.85, cost: 0.77 },
  sharp,
  { ...sharp, shadows: 0.6, cost: 0.55 },
  { ...sharp, shadows: 0.6, particles: 0.5, cost: 0.54 },
  { ...sharp, shadows: 0.6, particles: 0.5, distance: 0.7, cost: 0.5 },
  last,
];

/** Sous le niveau bas, il ne reste plus de niveau : ombres portées éteintes, puis image de plus en plus petite. */
export const RESCUE: readonly Trim[] = [
  { ...last, shadows: 0, cost: 0.37 },
  { ...last, shadows: 0, resolution: 0.58, cost: 0.28 },
  { ...last, shadows: 0, resolution: 0.46, cost: 0.2 },
  { ...last, shadows: 0, resolution: 0.36, cost: 0.14 },
];

const LOW_TRIMS: readonly Trim[] = [...TRIMS, ...RESCUE];

/** Crans disponibles à un niveau. */
export const trimsOf = (level: QualityLevel): readonly Trim[] => (level === 'low' ? LOW_TRIMS : TRIMS);

export const AUTO = {
  /** Images par seconde sous lesquelles on baisse, puis au-dessus desquelles on peut remonter. */
  low: 52,
  high: 57,
  /** Très lent : on baisse sans attendre la confirmation. */
  awful: 38,
  /** Durée d'une mesure (s), mesures lentes de suite avant de baisser, bonnes mesures avant de remonter. */
  window: 0.8,
  slowWindows: 2,
  goodWindows: 15,
  /** On vise un cran qui tiendrait cette cadence, sans en sauter plus que cela à la fois (lent, très lent). */
  aim: 62,
  jump: 2,
  bigJump: 4,
  /** Après chaque remontée ratée, on attend ce facteur en plus avant de réessayer. */
  patience: 2.5,
  /** Image trop longue pour compter : chargement, onglet masqué (s). */
  ignore: 1,
  /** Pas de mesure juste après un changement ou un nouveau décor (s). */
  settle: 0.6,
  /**
   * Une baisse qui gagne moins que cela est sans effet ; elle compte double si elle promettait au moins `promise`.
   * Au bout de `futile` points, la limite n'est pas la carte graphique : on n'insiste pas.
   */
  gain: 0.06,
  promise: 0.2,
  futile: 3,
  /** Crans d'avance perdus en changeant de niveau : le niveau inférieur repart plus net. */
  restart: 1,
  /**
   * Écran rapide (90, 120, 144 Hz) : au-delà de cette cadence, on vise cette part de celle de l'écran, plafonnée,
   * mais sans perdre plus que ces crans de résolution.
   */
  fast: { from: 75, share: 0.82, most: 144, steps: 2 },
} as const;

/** Mesure de la machine pendant le chargement, sur une vue chargée de la ville. */
export const PROBE = {
  /** Rue où l'on se place, et hauteur du regard (m). */
  road: 'boulevard',
  height: 2.6,
  /** Durée visée pour dessiner la vue d'essai (ms) : il faut garder de la place pour les voitures et la simulation. */
  budget: 9.5,
  /** Images mesurées, au plus, et durée maximale de la mesure (ms). */
  frames: 9,
  time: 240,
  /** Attente maximale de la compilation des shaders (s). */
  patience: 20,
  /** Au-delà de ce cran, le niveau inférieur sera plus beau et plus fluide. */
  drop: 2,
} as const;

/** Réglages d'un niveau, une fois les baisses appliquées. */
export function trimmed(level: QualityLevel, trim: Trim): QualitySpec {
  const q = QUALITY[level];
  return {
    ...q,
    shadowDistance: q.shadowDistance * trim.shadows,
    particles: q.particles * trim.particles,
    viewDistance: q.viewDistance * trim.distance,
    propDistance: q.propDistance * trim.distance,
    detailDistance: q.detailDistance * trim.distance,
    traffic: Math.round(q.traffic * trim.traffic),
    pedestrians: Math.round(q.pedestrians * trim.traffic),
  };
}

/** Pixels calculés au moins, en millions : sous ce seuil, un téléphone ne montrerait plus qu'une bouillie. */
const FEWEST = 0.11;

/** Densité de pixels à calculer pour une fenêtre donnée (tailles en pixels CSS). */
export function renderRatio(q: QualitySpec, width: number, height: number, density: number, resolution: number): number {
  const most = Math.min(density, q.pixelRatio, Math.sqrt((q.megapixels * 1e6) / (width * height)));
  return Math.min(most, Math.max(most * resolution, Math.sqrt((FEWEST * 1e6) / (width * height))));
}
