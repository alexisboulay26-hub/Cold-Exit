/** Niveaux de qualité graphique. La physique n'en dépend jamais. */

export type QualityLevel = 'low' | 'medium' | 'high';
export type QualitySetting = QualityLevel | 'auto';

export interface QualitySpec {
  /** Densité de pixels maximale. */
  pixelRatio: number;
  /** Anticrénelage de l'image HDR (échantillons par pixel). */
  samples: number;
  hdr: boolean;
  bloom: boolean;
  /** Taille de la carte d'ombre par cascade (0 : pas d'ombres), et portée en mètres. */
  shadowMap: number;
  shadowDistance: number;
  /** Portée d'affichage du décor (m). */
  viewDistance: number;
  /** Portée des petits objets (m). */
  propDistance: number;
  /** Multiplicateur du nombre de particules. */
  particles: number;
  /** Voitures civiles et piétons simulés autour du joueur. */
  traffic: number;
  pedestrians: number;
  /** Reflets d'environnement détaillés sur les matières du décor. */
  reflections: boolean;
  /** Résolution des peintures de voiture (pixels par mètre). */
  carTexture: number;
}

export const QUALITY: Record<QualityLevel, QualitySpec> = {
  low: {
    pixelRatio: 1,
    samples: 0,
    hdr: false,
    bloom: false,
    shadowMap: 1024,
    shadowDistance: 46,
    viewDistance: 420,
    propDistance: 110,
    particles: 0.45,
    traffic: 12,
    pedestrians: 14,
    reflections: false,
    carTexture: 90,
  },
  medium: {
    pixelRatio: 1.25,
    samples: 4,
    hdr: true,
    bloom: true,
    shadowMap: 1024,
    shadowDistance: 80,
    viewDistance: 700,
    propDistance: 190,
    particles: 0.8,
    traffic: 25,
    pedestrians: 26,
    reflections: true,
    carTexture: 130,
  },
  high: {
    pixelRatio: 1.5,
    samples: 4,
    hdr: true,
    bloom: true,
    shadowMap: 2048,
    shadowDistance: 120,
    viewDistance: 1000,
    propDistance: 280,
    particles: 1,
    traffic: 25,
    pedestrians: 34,
    reflections: true,
    carTexture: 170,
  },
};
