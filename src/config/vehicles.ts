/** Caractéristiques de tous les véhicules. Unités SI sauf mention contraire. */

export type PlayerCarId = 'marlo' | 'pico' | 'bastion' | 'vesper';
export type PoliceCarId = 'patrol' | 'interceptor';
export type CivilCarId = 'sedan' | 'hatch' | 'van' | 'wagon' | 'taxi';
export type VehicleId = PlayerCarId | PoliceCarId | CivilCarId;
/** Ce qui roule dans la circulation : voitures civiles, et patrouilles ordinaires. */
export type TrafficCarId = CivilCarId | 'patrol';

/** Noms de modèles : les mêmes dans toutes les langues. */
export const CAR_NAMES: Record<PlayerCarId, string> = { marlo: 'Marlo 90', pico: 'Pico RS', bastion: 'Bastion', vesper: 'Vesper GT' };

export interface VehicleSpec {
  id: VehicleId;
  /** Dimensions hors tout (m). */
  length: number;
  width: number;
  height: number;
  /** Porte-à-faux avant : distance du pare-chocs à l'essieu avant (m). */
  frontOverhang: number;
  /** Garde au sol (m). */
  clearance: number;

  mass: number;
  /** Hauteur du centre de masse au-dessus du sol (m). */
  cgHeight: number;
  /** Part du poids sur l'essieu avant, de 0 à 1. */
  frontWeight: number;
  /** Moments d'inertie rapportés à la masse (kg·m² par kg). */
  inertia: { pitch: number; yaw: number; roll: number };

  wheelbase: number;
  trackFront: number;
  trackRear: number;
  wheelRadius: number;
  wheelWidth: number;
  wheelInertia: number;

  suspension: {
    /** Fréquence propre des ressorts (Hz) : plus haut, plus ferme. */
    frequencyFront: number;
    frequencyRear: number;
    /** Taux d'amortissement en compression et en détente. */
    bump: number;
    rebound: number;
    /** Débattement total (m). */
    travel: number;
    /** Barres antiroulis (N/m d'écart entre roues). */
    antiRollFront: number;
    antiRollRear: number;
    /** Hauteur des centres de roulis et de tangage : 0 = tout passe par les ressorts. */
    rollCenter: number;
    pitchCenter: number;
  };

  engine: {
    /** Couple maximal (N·m) selon le régime (tr/min). */
    torque: readonly (readonly [number, number])[];
    idle: number;
    redline: number;
    /** Couple résistant au régime maximal, gaz coupés (N·m). */
    braking: number;
    inertia: number;
    /** Régime de patinage de l'embrayage au démarrage. */
    launchRpm: number;
  };

  gearbox: {
    ratios: readonly [number, number, number, number, number];
    reverse: number;
    final: number;
    efficiency: number;
    /** Durée de coupure du couple à chaque rapport (s). */
    shiftTime: number;
    /** Régimes de passage, pied au plancher et en conduite douce. */
    upshift: { full: number; light: number };
    downshift: { full: number; light: number };
  };

  drive: 'rwd' | 'fwd' | 'awd';
  /** Part du couple à l'avant pour une transmission intégrale. */
  awdFront?: number;
  /** Couplage du différentiel (N·m par rad/s d'écart). */
  diffLock: number;

  brakes: {
    /** Couple de freinage total (N·m). */
    torque: number;
    /** Part à l'avant. */
    front: number;
    handbrake: number;
    /** Mordant des plaquettes : multiplie l'adhérence utilisable au freinage. */
    bite: number;
    /** Résistance à la chaleur : multiplie l'énergie encaissée avant que la pédale s'allonge. */
    capacity: number;
  };

  tires: {
    gripFront: number;
    gripRear: number;
    /** Angle de dérive au pic d'adhérence (degrés). */
    peakAngleFront: number;
    peakAngleRear: number;
    /** Taux de glissement longitudinal au pic. */
    peakRatio: number;
    /** Adhérence restante en glissade complète, en part du pic. */
    slideGrip: number;
    /** Longueurs de relaxation (m) : temps de réaction du pneu. */
    relaxLong: number;
    relaxLat: number;
    /** Perte d'adhérence quand la charge augmente. */
    loadSensitivity: number;
  };

  steering: {
    /** Braquage maximal des roues (degrés). */
    maxAngle: number;
    /** Vitesse de rotation maximale des roues (degrés/s), à l'arrêt puis à 130 km/h. */
    rate: number;
    rateFast: number;
    /** Dépassement de l'angle optimal permis à pleine direction. 1 = pile au pic d'adhérence. */
    overPeak: number;
  };

  /** Surface frontale multipliée par le coefficient de traînée (m²). */
  dragArea: number;
  /** Portance de chaque essieu (m²) : positive, l'air allège la voiture ; négative, il la plaque. */
  lift: { front: number; rear: number };

  /** Résistance aux chocs : divise les dégâts reçus. */
  toughness: number;
  /** Multiplie la distance à laquelle la police reconnaît la voiture. */
  visibility: number;
}

const MARLO_TORQUE = [
  [800, 96],
  [1500, 132],
  [2500, 156],
  [3500, 166],
  [4500, 163],
  [5500, 152.8],
  [6200, 126],
  [6600, 92],
] as const;

/** Berline de départ : un peu vieille, honnête, propulsion. 88 kW à 5 500 tr/min. */
export const MARLO: VehicleSpec = {
  id: 'marlo',
  length: 4.42,
  width: 1.72,
  height: 1.4,
  frontOverhang: 0.82,
  clearance: 0.17,
  mass: 1250,
  cgHeight: 0.52,
  frontWeight: 0.53,
  inertia: { pitch: 1.5, yaw: 1.62, roll: 0.4 },
  wheelbase: 2.56,
  trackFront: 1.45,
  trackRear: 1.45,
  wheelRadius: 0.305,
  wheelWidth: 0.2,
  wheelInertia: 0.95,
  suspension: {
    frequencyFront: 1.48,
    frequencyRear: 1.55,
    bump: 0.3,
    rebound: 0.46,
    travel: 0.23,
    antiRollFront: 9500,
    antiRollRear: 4200,
    rollCenter: 0.13,
    pitchCenter: 0.16,
  },
  engine: {
    torque: MARLO_TORQUE,
    idle: 850,
    redline: 6350,
    braking: 46,
    inertia: 0.13,
    launchRpm: 2700,
  },
  gearbox: {
    ratios: [3.45, 1.98, 1.36, 1.03, 0.84],
    reverse: 3.3,
    final: 3.95,
    efficiency: 0.9,
    shiftTime: 0.24,
    upshift: { full: 6000, light: 2900 },
    downshift: { full: 3500, light: 1500 },
  },
  drive: 'rwd',
  diffLock: 60,
  brakes: { torque: 4300, front: 0.66, handbrake: 3000, bite: 1, capacity: 1 },
  tires: {
    gripFront: 0.96,
    gripRear: 1.0,
    peakAngleFront: 8.4,
    peakAngleRear: 7.0,
    peakRatio: 0.11,
    slideGrip: 0.8,
    relaxLong: 0.2,
    relaxLat: 0.36,
    loadSensitivity: 0.08,
  },
  steering: { maxAngle: 37, rate: 170, rateFast: 62, overPeak: 1.05 },
  dragArea: 0.72,
  lift: { front: 0.12, rear: 0.1 },
  toughness: 1,
  visibility: 1,
};

/** Citadine traction, courte et vive, faite pour les ruelles. */
export const PICO: VehicleSpec = {
  ...MARLO,
  id: 'pico',
  length: 3.66,
  width: 1.6,
  height: 1.39,
  frontOverhang: 0.68,
  clearance: 0.15,
  mass: 960,
  cgHeight: 0.5,
  frontWeight: 0.61,
  inertia: { pitch: 1.1, yaw: 1.18, roll: 0.35 },
  wheelbase: 2.32,
  trackFront: 1.4,
  trackRear: 1.38,
  wheelRadius: 0.29,
  wheelWidth: 0.19,
  wheelInertia: 0.8,
  suspension: {
    frequencyFront: 1.75,
    frequencyRear: 1.95,
    bump: 0.32,
    rebound: 0.5,
    travel: 0.2,
    antiRollFront: 7000,
    antiRollRear: 11500,
    rollCenter: 0.14,
    pitchCenter: 0.16,
  },
  engine: {
    torque: [
      [800, 82],
      [1500, 108],
      [2500, 126],
      [3500, 136],
      [4500, 139],
      [5500, 137],
      [6400, 128],
      [7000, 100],
    ],
    idle: 900,
    redline: 6850,
    braking: 40,
    inertia: 0.1,
    launchRpm: 3000,
  },
  gearbox: {
    ratios: [3.4, 2.0, 1.42, 1.1, 0.9],
    reverse: 3.3,
    final: 4.05,
    efficiency: 0.91,
    shiftTime: 0.2,
    upshift: { full: 6500, light: 3000 },
    downshift: { full: 3900, light: 1600 },
  },
  drive: 'fwd',
  diffLock: 45,
  brakes: { torque: 3300, front: 0.68, handbrake: 2300, bite: 1, capacity: 1 },
  tires: {
    gripFront: 1.03,
    gripRear: 1.0,
    peakAngleFront: 7.8,
    peakAngleRear: 6.4,
    peakRatio: 0.11,
    slideGrip: 0.82,
    relaxLong: 0.18,
    relaxLat: 0.3,
    loadSensitivity: 0.07,
  },
  steering: { maxAngle: 41, rate: 200, rateFast: 76, overPeak: 1.1 },
  dragArea: 0.66,
  lift: { front: 0.08, rear: 0.12 },
  toughness: 0.75,
  visibility: 0.95,
};

/** Gros tout-terrain blindé : encaisse, pousse, mais s'arrête tard. */
export const BASTION: VehicleSpec = {
  ...MARLO,
  id: 'bastion',
  length: 4.86,
  width: 1.95,
  height: 1.83,
  frontOverhang: 0.86,
  clearance: 0.24,
  mass: 2150,
  cgHeight: 0.68,
  frontWeight: 0.54,
  inertia: { pitch: 1.75, yaw: 1.85, roll: 0.55 },
  wheelbase: 2.86,
  trackFront: 1.62,
  trackRear: 1.62,
  wheelRadius: 0.37,
  wheelWidth: 0.26,
  wheelInertia: 2.1,
  suspension: {
    frequencyFront: 1.4,
    frequencyRear: 1.45,
    bump: 0.34,
    rebound: 0.5,
    travel: 0.28,
    antiRollFront: 26000,
    antiRollRear: 17000,
    rollCenter: 0.24,
    pitchCenter: 0.22,
  },
  engine: {
    torque: [
      [700, 260],
      [1400, 370],
      [2200, 420],
      [3000, 415],
      [3800, 372],
      [4400, 325],
      [4900, 230],
    ],
    idle: 700,
    redline: 4700,
    braking: 85,
    inertia: 0.28,
    launchRpm: 1900,
  },
  gearbox: {
    ratios: [3.6, 2.15, 1.45, 1.05, 0.82],
    reverse: 3.4,
    final: 3.55,
    efficiency: 0.86,
    shiftTime: 0.32,
    upshift: { full: 4450, light: 2300 },
    downshift: { full: 2500, light: 1200 },
  },
  drive: 'awd',
  awdFront: 0.42,
  diffLock: 90,
  brakes: { torque: 6700, front: 0.64, handbrake: 5200, bite: 1, capacity: 1 },
  tires: {
    gripFront: 0.85,
    gripRear: 0.88,
    peakAngleFront: 9.6,
    peakAngleRear: 8.2,
    peakRatio: 0.13,
    slideGrip: 0.84,
    relaxLong: 0.24,
    relaxLat: 0.45,
    loadSensitivity: 0.06,
  },
  steering: { maxAngle: 35, rate: 140, rateFast: 50, overPeak: 1.05 },
  dragArea: 1.12,
  lift: { front: 0.2, rear: 0.2 },
  toughness: 2.1,
  visibility: 1.05,
};

/** Coupé puissant : très rapide, demande du doigté, se repère de loin. */
export const VESPER: VehicleSpec = {
  ...MARLO,
  id: 'vesper',
  length: 4.48,
  width: 1.9,
  height: 1.26,
  frontOverhang: 0.88,
  clearance: 0.13,
  mass: 1420,
  cgHeight: 0.45,
  frontWeight: 0.49,
  inertia: { pitch: 1.45, yaw: 1.5, roll: 0.4 },
  wheelbase: 2.62,
  trackFront: 1.6,
  trackRear: 1.62,
  wheelRadius: 0.33,
  wheelWidth: 0.26,
  wheelInertia: 1.35,
  suspension: {
    frequencyFront: 1.95,
    frequencyRear: 2.05,
    bump: 0.34,
    rebound: 0.55,
    travel: 0.18,
    antiRollFront: 24000,
    antiRollRear: 15000,
    rollCenter: 0.12,
    pitchCenter: 0.17,
  },
  engine: {
    torque: [
      [900, 210],
      [1800, 300],
      [3000, 372],
      [4200, 405],
      [5200, 410],
      [6200, 383],
      [7000, 325],
      [7400, 250],
    ],
    idle: 950,
    redline: 7200,
    braking: 70,
    inertia: 0.14,
    launchRpm: 3400,
  },
  gearbox: {
    ratios: [3.1, 2.05, 1.5, 1.17, 0.94],
    reverse: 3.1,
    final: 3.75,
    efficiency: 0.92,
    shiftTime: 0.13,
    upshift: { full: 6850, light: 3000 },
    downshift: { full: 4100, light: 1600 },
  },
  drive: 'rwd',
  diffLock: 130,
  brakes: { torque: 5600, front: 0.64, handbrake: 3900, bite: 1, capacity: 1 },
  tires: {
    gripFront: 1.12,
    gripRear: 1.14,
    peakAngleFront: 6.8,
    peakAngleRear: 6.0,
    peakRatio: 0.095,
    slideGrip: 0.74,
    relaxLong: 0.17,
    relaxLat: 0.27,
    loadSensitivity: 0.07,
  },
  steering: { maxAngle: 36, rate: 200, rateFast: 80, overPeak: 1.08 },
  dragArea: 0.64,
  lift: { front: -0.1, rear: -0.22 },
  toughness: 0.95,
  visibility: 1.25,
};

/** Voiture de patrouille : un peu plus puissante que la Marlo, un peu plus lourde. */
export const PATROL: VehicleSpec = {
  ...MARLO,
  id: 'patrol',
  length: 4.62,
  width: 1.8,
  height: 1.45,
  frontOverhang: 0.86,
  mass: 1480,
  cgHeight: 0.52,
  frontWeight: 0.54,
  wheelbase: 2.7,
  trackFront: 1.52,
  trackRear: 1.52,
  wheelRadius: 0.32,
  wheelWidth: 0.22,
  wheelInertia: 1.15,
  suspension: { ...MARLO.suspension, frequencyFront: 1.7, frequencyRear: 1.75, antiRollFront: 15000, antiRollRear: 9000 },
  engine: {
    torque: [
      [800, 130],
      [1500, 190],
      [2500, 225],
      [3500, 235],
      [4500, 230],
      [5500, 212],
      [6200, 180],
      [6600, 130],
    ],
    idle: 800,
    redline: 6350,
    braking: 50,
    inertia: 0.15,
    launchRpm: 2700,
  },
  drive: 'awd',
  awdFront: 0.4,
  diffLock: 80,
  brakes: { torque: 5300, front: 0.65, handbrake: 3300, bite: 1, capacity: 1 },
  tires: { ...MARLO.tires, gripFront: 1.02, gripRear: 1.07, slideGrip: 0.84 },
  dragArea: 0.76,
  lift: { front: 0.04, rear: 0 },
  toughness: 1.6,
};

/** Interception : envoyée au niveau 3 et dans les contrats difficiles. */
export const INTERCEPTOR: VehicleSpec = {
  ...PATROL,
  id: 'interceptor',
  mass: 1520,
  engine: {
    ...PATROL.engine,
    torque: [
      [800, 170],
      [1500, 250],
      [2500, 300],
      [3500, 318],
      [4500, 312],
      [5500, 290],
      [6200, 245],
      [6600, 180],
    ],
  },
  tires: { ...PATROL.tires, gripFront: 1.06, gripRear: 1.11 },
  dragArea: 0.72,
};

export const PLAYER_CARS: Record<PlayerCarId, VehicleSpec> = {
  marlo: MARLO,
  pico: PICO,
  bastion: BASTION,
  vesper: VESPER,
};

export const POLICE_CARS: Record<PoliceCarId, VehicleSpec> = {
  patrol: PATROL,
  interceptor: INTERCEPTOR,
};

