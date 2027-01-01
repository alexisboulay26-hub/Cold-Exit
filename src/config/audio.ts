import type { PlayerCarId } from './vehicles';

/** Voix d'un moteur : cylindres, irrégularité de l'allumage, échappement, souffle. */
export interface EngineVoice {
  cylinders: number;
  /** Décalage d'une explosion sur deux (0 : régulier) : ronronnement des V8. */
  uneven: number;
  /** Résonances de l'échappement : fréquence (Hz), force, durée (ms). */
  pipe: readonly (readonly [number, number, number])[];
  /** Souffle mêlé aux explosions, et rondeur des crêtes (0 à 1). */
  growl: number;
  /** Fréquence où les aigus s'éteignent, gaz ouverts (Hz). */
  bright: number;
  gain: number;
}

export const ENGINE_VOICES: Record<PlayerCarId, EngineVoice> = {
  marlo: { cylinders: 4, uneven: 0.03, pipe: [[92, 0.5, 20], [185, 0.7, 15], [345, 0.85, 11], [640, 0.75, 7], [1150, 0.52, 4.5], [1900, 0.3, 3]], growl: 0.42, bright: 3700, gain: 1 },
  moineau: { cylinders: 3, uneven: 0.04, pipe: [[88, 0.52, 21], [176, 0.72, 15], [330, 0.84, 11], [600, 0.72, 7], [1050, 0.46, 4.5], [1750, 0.24, 3]], growl: 0.46, bright: 3200, gain: 0.96 },
  pico: { cylinders: 4, uneven: 0.015, pipe: [[122, 0.42, 17], [255, 0.7, 13], [470, 0.85, 9], [880, 0.8, 6], [1550, 0.55, 4], [2500, 0.3, 2.6]], growl: 0.38, bright: 4600, gain: 0.96 },
  lumen: { cylinders: 4, uneven: 0.05, pipe: [[80, 0.56, 22], [162, 0.78, 16], [300, 0.86, 12], [560, 0.68, 7.5], [980, 0.42, 4.8], [1600, 0.22, 3.1]], growl: 0.5, bright: 2900, gain: 1 },
  bastion: { cylinders: 6, uneven: 0.05, pipe: [[78, 0.55, 23], [152, 0.85, 17], [290, 0.85, 12], [530, 0.66, 8], [980, 0.42, 5], [1600, 0.22, 3.2]], growl: 0.44, bright: 3100, gain: 1.05 },
  mastoc: { cylinders: 8, uneven: 0.12, pipe: [[66, 0.6, 27], [132, 0.9, 20], [248, 0.88, 14], [460, 0.68, 9], [850, 0.42, 5.5], [1450, 0.22, 3.4]], growl: 0.5, bright: 3000, gain: 1.06 },
  vesper: { cylinders: 8, uneven: 0.17, pipe: [[74, 0.55, 25], [146, 0.85, 19], [262, 0.95, 14], [490, 0.85, 9], [920, 0.62, 6], [1700, 0.38, 3.6]], growl: 0.48, bright: 4300, gain: 1.05 },
  ravin: { cylinders: 5, uneven: 0.06, pipe: [[104, 0.48, 18], [214, 0.78, 14], [402, 0.92, 10], [760, 0.84, 6.5], [1380, 0.6, 4.2], [2250, 0.34, 2.8]], growl: 0.44, bright: 4500, gain: 1 },
  tonnerre: { cylinders: 8, uneven: 0.24, pipe: [[62, 0.66, 30], [124, 0.95, 22], [228, 0.98, 16], [430, 0.82, 10], [820, 0.56, 6], [1500, 0.32, 3.6]], growl: 0.54, bright: 3800, gain: 1.08 },
  nocturne: { cylinders: 12, uneven: 0.01, pipe: [[108, 0.4, 18], [226, 0.7, 14], [438, 0.95, 10], [860, 0.98, 7], [1640, 0.74, 4.6], [2700, 0.46, 2.9]], growl: 0.34, bright: 5200, gain: 1.04 },
};

/** Tout le son est calculé par le jeu. Niveaux de 0 à 1 avant les volumes du joueur. */
export const AUDIO = {
  /** Fréquence d'échantillonnage du jeu (Hz) : celle de la plupart des appareils, rien n'est converti en route. */
  rate: 48000,
  /**
   * Réserve de son (s) : trop courte, une image un peu longue hache le son ; trop longue, un choc s'entend en retard.
   * Un téléphone a besoin de plus de marge.
   */
  reserve: { desktop: 0.045, touch: 0.085 },
  /** Volume général, montée et descente des coupures (s). */
  master: 0.9,
  fade: 0.06,
  /** Garde-fou contre la saturation : n'agit qu'au-dessus de ce niveau (dB). */
  guard: { threshold: -7, knee: 6, ratio: 10, attack: 0.003, release: 0.22, /** Compense le gain qu'ajoute le compresseur du navigateur. */ trim: 0.8 },
  /** Le mixage suit le jeu à cette cadence au plus (par seconde) ; au-dessus, l'oreille n'entend aucune différence. */
  pace: 50,

  engine: {
    /** Régimes auxquels une boucle est calculée (tr/min) ; on passe de l'une à l'autre en fondu. */
    anchors: [900, 1350, 2000, 2950, 4300, 6200],
    /** Durée visée d'une boucle (s), et courbe du fondu (0,5 : sons étrangers, 1 : sons identiques). */
    loop: 1.1,
    blend: 0.75,
    /** Niveau des boucles, gaz ouverts et gaz fermés. */
    rms: { power: 0.22, coast: 0.17 },
    level: 0.62,
    idle: 0.42,
    /** Filtre : fréquence gaz coupés, puis en pleine charge (Hz). */
    dull: 900,
    bright: 7000,
    smooth: 9,
  },
  tyres: { level: 0.3, from: 2.4, full: 9, /** Hauteur du crissement selon la vitesse de glissement. */ pitch: [0.84, 1.12], wet: 0.25, loose: 0.42 },
  roll: { level: 0.34, full: 34, rough: 0.5 },
  wind: { level: 0.4, from: 12, full: 52, pitch: [0.8, 1.5] },
  rain: { level: 0.3, roof: 0.2, covered: 0.12 },
  /** Chocs : impulsion minimale, impulsion du bruit le plus fort (N·s), délai entre deux bruits (s). */
  impact: { from: 1100, medium: 5500, heavy: 15000, full: 26000, every: 0.09, level: 0.8, /** Entendu depuis une autre voiture. */ others: 0.5 },
  scrape: { level: 0.3, hold: 0.12 },
  glass: 0.6,
  knock: 0.42,

  siren: {
    /** Deux tons (Hz), durée de chacun (s). */
    tones: [435, 580],
    beat: 0.52,
    level: 0.95,
    /** Distance où le son est à moitié (m), portée (m), sirènes entendues en même temps (ordinateur, téléphone). */
    near: 24,
    reach: 230,
    voices: 3,
    touchVoices: 2,
    /** Volume de chaque sirène de plus par rapport à la précédente : à trois, on entend une poursuite, pas une cacophonie. */
    crowd: 0.6,
    /** Écart de hauteur d'une voiture à l'autre. */
    detune: 0.004,
    /** Force du décalage Doppler (1 : réel), et bornes. */
    doppler: 1,
    limits: [0.86, 1.16],
  },
  pursuer: { level: 0.34, near: 9, reach: 60 },
  horn: { level: 0.5, near: 14, reach: 120, time: [0.28, 0.75], pitch: [0.86, 1.14] },
  alarm: { level: 0.2, near: 12, reach: 70, every: 0.55, time: 0.24 },
  whoosh: { level: 0.42, side: 4.2, speed: 13, every: 0.35 },
  spatial: { /** Aigus perdus avec la distance : fréquence de coupure de près, puis au bout de la portée (Hz). */ bright: 6500, dull: 600, pan: 0.85 },
  /** Un son muet est débranché après ce temps (s). */
  rest: 0.9,
  /** Sons ponctuels entendus en même temps, au plus. */
  shots: 12,

  tunnel: { seconds: 1.4, send: 0.5, height: 13, every: 0.2 },

  radio: { level: 0.34, click: 0.3, min: 0.9, max: 2.6 },
  ui: { level: 0.14 },
  door: { level: 0.6 },

  music: {
    tempo: 116,
    /** Mesures de la grille d'accords, puis de chaque couche. */
    phrase: 8,
    bars: [16, 8, 8],
    /** Niveau moyen de chaque couche, et crête à ne pas dépasser. */
    rms: [0.085, 0.1, 0.075],
    peak: 0.75,
    level: 1.25,
    /** Volume de la musique dans les menus et en pause, et coupure de son filtre (Hz). */
    menu: 0.75,
    menuFilter: 1900,
    openFilter: 18000,
    /** Temps de montée et de retombée des couches (s). */
    rise: 0.9,
    fall: 2.8,
    /** Distance d'un poursuivant sous laquelle la troisième couche entre (m). */
    close: 32,
    /** Fluctuation lente des couches, pour que la boucle ne se répète pas à l'identique. */
    drift: 0.18,
  },
} as const;
