/**
 * Carrosseries : formes, couleurs et détails. Tout est fictif.
 *
 * Longueurs en mètres. L'axe z va vers l'avant, 0 au milieu des essieux. Les profils donnent le
 * retrait de la tôle (positif = vers l'intérieur) selon la hauteur, 0 en bas et 1 à l'épaule.
 */
import type { CivilCarId, VehicleId } from './vehicles';

export type Profile = readonly (readonly [number, number])[];

export interface CarShape {
  /** Hauteurs du bas de caisse : flanc, pare-chocs avant, pare-chocs arrière. */
  sill: number;
  frontLip: number;
  rearLip: number;
  /** Hauteurs de la ligne d'épaule : bord du capot, pied de pare-brise, vitres arrière, bout du coffre. */
  noseY: number;
  cowlY: number;
  beltY: number;
  tailY: number;
  /** Angles vus de dessus et bombé des faces avant et arrière. */
  cornerF: number;
  cornerR: number;
  bowF: number;
  bowR: number;
  taperF: number;
  taperR: number;
  /** Bombé du capot et du coffre. */
  crown: number;
  /** Cabine : pied du pare-brise, haut du pare-brise, fin du toit, pied de la lunette. */
  cowlZ: number;
  headerZ: number;
  roofEndZ: number;
  deckZ: number;
  /** Retrait des vitres par rapport à l'épaule, puis du toit par rapport aux vitres. */
  shoulderInset: number;
  tumble: number;
  /** Chute du toit vers l'arrière. */
  roofDrop: number;
  /** Jeu autour des roues et bourrelet d'aile. */
  archGap: number;
  flare: number;
  side: Profile;
  front: Profile;
  rear: Profile;
}

export interface LightShape {
  /** Bord intérieur et extérieur : distance au centre de la face (m), l'extérieur peut tourner sur le flanc. */
  inner: number;
  outer: number;
  /** Bas et haut côté intérieur, puis côté extérieur (hauteurs en m). */
  y0: number;
  y1: number;
  y0Out: number;
  y1Out: number;
}

export interface CarDetails {
  color: number;
  /** Teinte secondaire : toit, bas de caisse ou bandes, selon `livery`. */
  accent: number;
  livery: 'plain' | 'stripes' | 'twoTone' | 'police' | 'taxi' | 'delivery' | 'bands' | 'checker' | 'bolt' | 'number';
  /** Rugosité de la peinture : brillante si absente. */
  rough?: number;
  /** Pare-chocs : plastique noir, couleur caisse ou chrome. */
  bumper: 'black' | 'body' | 'chrome';
  /** Bas de caisse et tour d'ailes en plastique brut. */
  cladding: boolean;
  sideTrim: boolean;
  doors: 2 | 4;
  grille: { width: number; y0: number; y1: number; style: 'bars' | 'mesh' | 'slot' };
  intake: { width: number; y0: number; y1: number };
  headlight: LightShape;
  taillight: LightShape;
  /** Bandeau de feux arrière sur toute la largeur. */
  tailBar: boolean;
  exhausts: 0 | 1 | 2;
  spoiler: 'none' | 'lip' | 'hatch' | 'wing';
  roofRack: boolean;
  bullBar: boolean;
  lightBar: boolean;
  rim: 'steel' | 'five' | 'multi' | 'heavy';
  rimColor: number;
  /** Usure de la peinture, de 0 à 1. */
  wear: number;
  metallic: number;
}

export interface CarDesign {
  shape: CarShape;
  details: CarDetails;
}

const SEDAN_SIDE: Profile = [
  [0, 0.05],
  [0.1, 0.014],
  [0.34, 0.0],
  [0.6, 0.004],
  [0.69, 0.012],
  [0.74, 0.03],
  [0.9, 0.04],
  [0.965, 0.058],
  [1, 0.092],
];

const SEDAN_FRONT: Profile = [
  [0, 0.09],
  [0.1, 0.02],
  [0.34, 0.0],
  [0.6, 0.0],
  [0.69, 0.045],
  [0.74, 0.052],
  [0.9, 0.075],
  [0.965, 0.1],
  [1, 0.16],
];

const SEDAN_REAR: Profile = [
  [0, 0.08],
  [0.1, 0.02],
  [0.34, 0.0],
  [0.6, 0.0],
  [0.69, 0.04],
  [0.74, 0.045],
  [0.9, 0.055],
  [0.965, 0.075],
  [1, 0.12],
];

const MARLO: CarDesign = {
  shape: {
    sill: 0.215,
    frontLip: 0.2,
    rearLip: 0.27,
    noseY: 0.71,
    cowlY: 0.9,
    beltY: 0.935,
    tailY: 0.93,
    cornerF: 0.24,
    cornerR: 0.2,
    bowF: 0.075,
    bowR: 0.05,
    taperF: 0.05,
    taperR: 0.04,
    crown: 0.028,
    cowlZ: 0.93,
    headerZ: 0.34,
    roofEndZ: -0.74,
    deckZ: -1.27,
    shoulderInset: 0.035,
    tumble: 0.135,
    roofDrop: 0.035,
    archGap: 0.05,
    flare: 0.018,
    side: SEDAN_SIDE,
    front: SEDAN_FRONT,
    rear: SEDAN_REAR,
  },
  details: {
    color: 0xc98a2b,
    accent: 0x1c1b1a,
    livery: 'plain',
    bumper: 'black',
    cladding: false,
    sideTrim: true,
    doors: 4,
    grille: { width: 0.44, y0: 0.545, y1: 0.665, style: 'bars' },
    intake: { width: 0.5, y0: 0.255, y1: 0.33 },
    headlight: { inner: 0.47, outer: 0.92, y0: 0.54, y1: 0.672, y0Out: 0.55, y1Out: 0.675 },
    taillight: { inner: 0.4, outer: 0.93, y0: 0.66, y1: 0.85, y0Out: 0.66, y1Out: 0.86 },
    tailBar: false,
    exhausts: 1,
    spoiler: 'none',
    roofRack: false,
    bullBar: false,
    lightBar: false,
    rim: 'multi',
    rimColor: 0xb9bbb8,
    wear: 0.55,
    metallic: 0,
  },
};

const PICO: CarDesign = {
  shape: {
    ...MARLO.shape,
    sill: 0.19,
    frontLip: 0.18,
    rearLip: 0.24,
    noseY: 0.72,
    cowlY: 0.91,
    beltY: 0.955,
    tailY: 0.97,
    cornerF: 0.25,
    cornerR: 0.24,
    bowF: 0.09,
    bowR: 0.07,
    taperF: 0.05,
    taperR: 0.05,
    crown: 0.035,
    cowlZ: 0.98,
    headerZ: 0.44,
    roofEndZ: -1.36,
    deckZ: -1.68,
    tumble: 0.13,
    roofDrop: 0.05,
    archGap: 0.045,
    flare: 0.03,
  },
  details: {
    color: 0x1f57b8,
    accent: 0xe9e6dc,
    livery: 'stripes',
    bumper: 'body',
    cladding: true,
    sideTrim: false,
    doors: 2,
    grille: { width: 0.4, y0: 0.6, y1: 0.665, style: 'slot' },
    intake: { width: 0.56, y0: 0.24, y1: 0.4 },
    headlight: { inner: 0.42, outer: 0.88, y0: 0.55, y1: 0.7, y0Out: 0.57, y1Out: 0.72 },
    taillight: { inner: 0.54, outer: 0.84, y0: 0.64, y1: 0.93, y0Out: 0.64, y1Out: 0.94 },
    tailBar: false,
    exhausts: 2,
    spoiler: 'hatch',
    roofRack: false,
    bullBar: false,
    lightBar: false,
    rim: 'five',
    rimColor: 0xe6e4dc,
    wear: 0.1,
    metallic: 0.15,
  },
};

const BASTION: CarDesign = {
  shape: {
    ...MARLO.shape,
    sill: 0.36,
    frontLip: 0.33,
    rearLip: 0.4,
    noseY: 1.07,
    cowlY: 1.17,
    beltY: 1.2,
    tailY: 1.2,
    cornerF: 0.17,
    cornerR: 0.15,
    bowF: 0.05,
    bowR: 0.04,
    taperF: 0.03,
    taperR: 0.02,
    crown: 0.03,
    cowlZ: 0.98,
    headerZ: 0.6,
    roofEndZ: -2.18,
    deckZ: -2.42,
    shoulderInset: 0.03,
    tumble: 0.1,
    roofDrop: 0.02,
    archGap: 0.065,
    flare: 0.045,
    side: [
      [0, 0.05],
      [0.08, 0.012],
      [0.3, 0.0],
      [0.62, 0.0],
      [0.7, 0.006],
      [0.74, 0.022],
      [0.92, 0.028],
      [0.97, 0.04],
      [1, 0.068],
    ],
    front: [
      [0, 0.07],
      [0.08, 0.0],
      [0.3, -0.01],
      [0.38, 0.05],
      [0.7, 0.056],
      [0.74, 0.058],
      [0.92, 0.066],
      [0.97, 0.08],
      [1, 0.12],
    ],
    rear: [
      [0, 0.06],
      [0.08, 0.0],
      [0.3, 0.0],
      [0.38, 0.045],
      [0.7, 0.048],
      [0.74, 0.05],
      [0.92, 0.056],
      [0.97, 0.064],
      [1, 0.09],
    ],
  },
  details: {
    color: 0x4c5438,
    accent: 0x20221e,
    livery: 'plain',
    bumper: 'black',
    cladding: true,
    sideTrim: false,
    doors: 4,
    grille: { width: 0.98, y0: 0.72, y1: 0.98, style: 'bars' },
    intake: { width: 0.7, y0: 0.43, y1: 0.53 },
    headlight: { inner: 0.62, outer: 0.92, y0: 0.76, y1: 0.98, y0Out: 0.76, y1Out: 0.98 },
    taillight: { inner: 0.74, outer: 0.98, y0: 0.72, y1: 1.12, y0Out: 0.72, y1Out: 1.12 },
    tailBar: false,
    exhausts: 1,
    spoiler: 'none',
    roofRack: true,
    bullBar: true,
    lightBar: false,
    rim: 'heavy',
    rimColor: 0x3a3b3a,
    wear: 0.35,
    metallic: 0,
  },
};

const VESPER: CarDesign = {
  shape: {
    ...MARLO.shape,
    sill: 0.16,
    frontLip: 0.14,
    rearLip: 0.2,
    noseY: 0.62,
    cowlY: 0.83,
    beltY: 0.89,
    tailY: 0.9,
    cornerF: 0.36,
    cornerR: 0.27,
    bowF: 0.16,
    bowR: 0.09,
    taperF: 0.07,
    taperR: 0.04,
    crown: 0.045,
    cowlZ: 0.72,
    headerZ: 0.06,
    roofEndZ: -0.7,
    deckZ: -1.82,
    shoulderInset: 0.06,
    tumble: 0.19,
    roofDrop: 0.06,
    archGap: 0.04,
    flare: 0.045,
    side: [
      [0, 0.06],
      [0.1, 0.03],
      [0.34, 0.022],
      [0.56, 0.012],
      [0.68, 0.0],
      [0.74, 0.012],
      [0.9, 0.04],
      [0.965, 0.07],
      [1, 0.125],
    ],
    front: [
      [0, 0.02],
      [0.1, 0.0],
      [0.34, 0.03],
      [0.56, 0.05],
      [0.68, 0.075],
      [0.74, 0.1],
      [0.9, 0.17],
      [0.965, 0.215],
      [1, 0.29],
    ],
    rear: [
      [0, 0.11],
      [0.1, 0.06],
      [0.34, 0.02],
      [0.56, 0.0],
      [0.68, 0.012],
      [0.74, 0.03],
      [0.9, 0.04],
      [0.965, 0.045],
      [1, 0.07],
    ],
  },
  details: {
    color: 0x8f1220,
    accent: 0x141416,
    livery: 'plain',
    bumper: 'body',
    cladding: false,
    sideTrim: false,
    doors: 2,
    grille: { width: 0.62, y0: 0.3, y1: 0.42, style: 'mesh' },
    intake: { width: 0.9, y0: 0.18, y1: 0.27 },
    headlight: { inner: 0.44, outer: 1.0, y0: 0.5, y1: 0.555, y0Out: 0.53, y1Out: 0.62 },
    taillight: { inner: 0.02, outer: 0.95, y0: 0.7, y1: 0.765, y0Out: 0.7, y1Out: 0.79 },
    tailBar: true,
    exhausts: 2,
    spoiler: 'lip',
    roofRack: false,
    bullBar: false,
    lightBar: false,
    rim: 'five',
    rimColor: 0x2b2c30,
    wear: 0,
    metallic: 0.45,
  },
};

const PATROL: CarDesign = {
  shape: {
    ...MARLO.shape,
    sill: 0.2,
    frontLip: 0.18,
    rearLip: 0.24,
    noseY: 0.72,
    cowlY: 0.92,
    beltY: 0.965,
    tailY: 0.98,
    cornerF: 0.3,
    cornerR: 0.24,
    bowF: 0.11,
    bowR: 0.07,
    taperF: 0.06,
    taperR: 0.05,
    crown: 0.035,
    cowlZ: 0.98,
    headerZ: 0.32,
    roofEndZ: -0.86,
    deckZ: -1.52,
    tumble: 0.155,
    roofDrop: 0.045,
    archGap: 0.045,
    flare: 0.022,
  },
  details: {
    color: 0xe9ebe8,
    accent: 0x14233f,
    livery: 'police',
    bumper: 'body',
    cladding: false,
    sideTrim: false,
    doors: 4,
    grille: { width: 0.5, y0: 0.54, y1: 0.65, style: 'mesh' },
    intake: { width: 0.72, y0: 0.23, y1: 0.36 },
    headlight: { inner: 0.5, outer: 1.0, y0: 0.56, y1: 0.655, y0Out: 0.6, y1Out: 0.705 },
    taillight: { inner: 0.46, outer: 0.98, y0: 0.74, y1: 0.86, y0Out: 0.74, y1Out: 0.88 },
    tailBar: false,
    exhausts: 1,
    spoiler: 'none',
    roofRack: false,
    bullBar: false,
    lightBar: true,
    rim: 'five',
    rimColor: 0x8d9092,
    wear: 0,
    metallic: 0,
  },
};

const INTERCEPTOR: CarDesign = {
  shape: {
    ...PATROL.shape,
    sill: 0.17,
    frontLip: 0.15,
    noseY: 0.7,
    cowlY: 0.9,
    beltY: 0.95,
    tailY: 0.97,
    headerZ: 0.24,
    roofEndZ: -0.78,
    deckZ: -1.72,
    tumble: 0.17,
    flare: 0.036,
  },
  details: {
    ...PATROL.details,
    color: 0x14233f,
    accent: 0xe9ebe8,
    bullBar: true,
    spoiler: 'lip',
    exhausts: 2,
    rimColor: 0x1d1f22,
    metallic: 0.2,
  },
};

const SEDAN: CarDesign = {
  shape: { ...PATROL.shape, cowlZ: 0.95, headerZ: 0.32, roofEndZ: -0.8, deckZ: -1.42 },
  details: {
    ...PATROL.details,
    color: 0x9aa0a4,
    accent: 0x26282a,
    livery: 'plain',
    lightBar: false,
    rim: 'multi',
    rimColor: 0xa9acad,
    metallic: 0.3,
  },
};

const HATCH: CarDesign = {
  shape: { ...PICO.shape, noseY: 0.76, cowlY: 0.95, beltY: 0.99, tailY: 1.0, flare: 0.016 },
  details: {
    ...PICO.details,
    color: 0x6d7f8c,
    livery: 'plain',
    cladding: false,
    doors: 4,
    exhausts: 1,
    spoiler: 'none',
    rim: 'steel',
    rimColor: 0x9c9f9f,
  },
};

const WAGON: CarDesign = {
  shape: { ...SEDAN.shape, roofEndZ: -1.76, deckZ: -2.12, tailY: 1.0, roofDrop: 0.03 },
  details: { ...SEDAN.details, color: 0x39424a, roofRack: true, rim: 'five', taillight: { inner: 0.6, outer: 0.95, y0: 0.66, y1: 0.98, y0Out: 0.66, y1Out: 0.99 } },
};

const VAN: CarDesign = {
  shape: {
    ...MARLO.shape,
    sill: 0.24,
    frontLip: 0.22,
    rearLip: 0.3,
    noseY: 0.98,
    cowlY: 1.16,
    beltY: 1.18,
    tailY: 1.18,
    cornerF: 0.24,
    cornerR: 0.1,
    bowF: 0.1,
    bowR: 0.02,
    taperF: 0.05,
    taperR: 0.0,
    cowlZ: 1.5,
    headerZ: 0.86,
    roofEndZ: -2.28,
    deckZ: -2.34,
    shoulderInset: 0.02,
    tumble: 0.06,
    roofDrop: 0.0,
    archGap: 0.055,
    flare: 0.012,
    side: BASTION.shape.side,
    front: [
      [0, 0.06],
      [0.08, 0.0],
      [0.3, 0.0],
      [0.38, 0.03],
      [0.7, 0.06],
      [0.74, 0.07],
      [0.92, 0.11],
      [0.97, 0.14],
      [1, 0.2],
    ],
    rear: [
      [0, 0.03],
      [0.08, 0.0],
      [0.3, 0.0],
      [0.38, 0.02],
      [0.7, 0.02],
      [0.74, 0.02],
      [0.92, 0.02],
      [0.97, 0.022],
      [1, 0.026],
    ],
  },
  details: {
    ...MARLO.details,
    color: 0xd9d6cc,
    accent: 0x2d5f73,
    livery: 'delivery',
    bumper: 'black',
    sideTrim: true,
    doors: 2,
    grille: { width: 0.8, y0: 0.66, y1: 0.8, style: 'bars' },
    intake: { width: 0.8, y0: 0.32, y1: 0.42 },
    headlight: { inner: 0.56, outer: 0.98, y0: 0.66, y1: 0.86, y0Out: 0.7, y1Out: 0.96 },
    taillight: { inner: 0.8, outer: 0.96, y0: 0.62, y1: 1.1, y0Out: 0.62, y1Out: 1.1 },
    exhausts: 0,
    rim: 'steel',
    rimColor: 0x8f9292,
    wear: 0.2,
  },
};

const TAXI: CarDesign = {
  shape: SEDAN.shape,
  details: { ...SEDAN.details, color: 0xe8e4d6, accent: 0x1b6d6a, livery: 'taxi', rim: 'steel', metallic: 0 },
};

const MOINEAU: CarDesign = {
  shape: {
    ...VAN.shape,
    sill: 0.21,
    frontLip: 0.2,
    rearLip: 0.27,
    noseY: 0.84,
    cowlY: 1.01,
    beltY: 1.03,
    tailY: 1.03,
    cornerF: 0.26,
    cornerR: 0.12,
    bowF: 0.1,
    cowlZ: 1.06,
    headerZ: 0.5,
    roofEndZ: -1.88,
    deckZ: -1.95,
    tumble: 0.07,
    archGap: 0.05,
    flare: 0.016,
  },
  details: {
    ...VAN.details,
    color: 0xd8b24a,
    accent: 0x2f4a3c,
    livery: 'delivery',
    grille: { width: 0.56, y0: 0.58, y1: 0.68, style: 'bars' },
    intake: { width: 0.62, y0: 0.27, y1: 0.36 },
    headlight: { inner: 0.46, outer: 0.88, y0: 0.56, y1: 0.75, y0Out: 0.6, y1Out: 0.8 },
    taillight: { inner: 0.72, outer: 0.86, y0: 0.55, y1: 0.95, y0Out: 0.55, y1Out: 0.95 },
    exhausts: 1,
    roofRack: true,
    wear: 0.45,
  },
};

const LUMEN: CarDesign = {
  shape: { ...SEDAN.shape, cowlZ: 1.0, headerZ: 0.36, roofEndZ: -0.86, deckZ: -1.5, tailY: 0.99 },
  details: { ...SEDAN.details, color: 0xefe9d8, accent: 0xc8402e, livery: 'taxi', bumper: 'chrome', sideTrim: true, rim: 'multi', rimColor: 0xc4c6c6, metallic: 0, wear: 0.15 },
};

/** La benne est bâchée : un long plateau derrière une cabine courte. */
const MASTOC: CarDesign = {
  shape: {
    ...BASTION.shape,
    sill: 0.37,
    frontLip: 0.34,
    rearLip: 0.42,
    noseY: 1.06,
    cowlY: 1.15,
    beltY: 1.17,
    tailY: 1.15,
    cowlZ: 0.98,
    headerZ: 0.46,
    roofEndZ: -0.5,
    deckZ: -0.72,
    crown: 0.012,
    tumble: 0.12,
    roofDrop: 0.03,
    flare: 0.05,
  },
  details: {
    ...BASTION.details,
    color: 0x7c2d1e,
    accent: 0xe4dcc6,
    livery: 'plain',
    bumper: 'chrome',
    cladding: true,
    doors: 2,
    grille: { width: 1.06, y0: 0.7, y1: 0.96, style: 'mesh' },
    headlight: { inner: 0.66, outer: 0.94, y0: 0.74, y1: 0.96, y0Out: 0.74, y1Out: 0.96 },
    taillight: { inner: 0.8, outer: 0.98, y0: 0.72, y1: 1.06, y0Out: 0.72, y1Out: 1.06 },
    exhausts: 2,
    roofRack: false,
    bullBar: true,
    rim: 'heavy',
    rimColor: 0x8c8f91,
    wear: 0.3,
  },
};

const RAVIN: CarDesign = {
  shape: {
    ...PICO.shape,
    sill: 0.18,
    frontLip: 0.16,
    rearLip: 0.24,
    noseY: 0.72,
    cowlY: 0.91,
    beltY: 0.95,
    tailY: 0.98,
    cornerF: 0.3,
    cornerR: 0.24,
    bowF: 0.11,
    cowlZ: 0.92,
    headerZ: 0.3,
    roofEndZ: -1.3,
    deckZ: -1.84,
    tumble: 0.16,
    roofDrop: 0.06,
    archGap: 0.05,
    flare: 0.055,
  },
  details: {
    ...PICO.details,
    color: 0x2b6e5c,
    accent: 0xe9c349,
    livery: 'number',
    doors: 4,
    cladding: false,
    grille: { width: 0.56, y0: 0.52, y1: 0.63, style: 'mesh' },
    intake: { width: 0.86, y0: 0.2, y1: 0.38 },
    headlight: { inner: 0.48, outer: 0.98, y0: 0.55, y1: 0.655, y0Out: 0.6, y1Out: 0.7 },
    taillight: { inner: 0.5, outer: 0.94, y0: 0.72, y1: 0.88, y0Out: 0.74, y1Out: 0.9 },
    exhausts: 2,
    spoiler: 'wing',
    rim: 'multi',
    rimColor: 0xd9a92f,
    wear: 0.12,
    metallic: 0.2,
  },
};

const TONNERRE: CarDesign = {
  shape: {
    ...MARLO.shape,
    sill: 0.19,
    frontLip: 0.17,
    rearLip: 0.25,
    noseY: 0.78,
    cowlY: 0.9,
    beltY: 0.94,
    tailY: 0.95,
    cornerF: 0.2,
    cornerR: 0.2,
    bowF: 0.06,
    bowR: 0.05,
    crown: 0.05,
    cowlZ: 0.66,
    headerZ: 0.08,
    roofEndZ: -0.84,
    deckZ: -1.86,
    shoulderInset: 0.06,
    tumble: 0.18,
    roofDrop: 0.05,
    archGap: 0.045,
    flare: 0.05,
  },
  details: {
    ...MARLO.details,
    color: 0x24304a,
    accent: 0xe8e2d0,
    livery: 'bands',
    bumper: 'chrome',
    sideTrim: false,
    doors: 2,
    grille: { width: 1.16, y0: 0.5, y1: 0.68, style: 'mesh' },
    intake: { width: 0.8, y0: 0.22, y1: 0.34 },
    headlight: { inner: 0.64, outer: 0.9, y0: 0.52, y1: 0.68, y0Out: 0.52, y1Out: 0.68 },
    taillight: { inner: 0.26, outer: 0.92, y0: 0.7, y1: 0.82, y0Out: 0.7, y1Out: 0.82 },
    exhausts: 2,
    spoiler: 'lip',
    rim: 'five',
    rimColor: 0x9a9d9f,
    wear: 0.05,
    metallic: 0.35,
  },
};

const NOCTURNE: CarDesign = {
  shape: {
    ...VESPER.shape,
    sill: 0.14,
    frontLip: 0.12,
    rearLip: 0.2,
    noseY: 0.55,
    cowlY: 0.74,
    beltY: 0.84,
    tailY: 0.9,
    cornerF: 0.34,
    cornerR: 0.28,
    bowF: 0.17,
    bowR: 0.07,
    taperF: 0.07,
    crown: 0.04,
    cowlZ: 1.0,
    headerZ: 0.22,
    roofEndZ: -0.42,
    deckZ: -1.9,
    shoulderInset: 0.07,
    tumble: 0.21,
    roofDrop: 0.05,
    flare: 0.06,
  },
  details: {
    ...VESPER.details,
    color: 0x2a2140,
    accent: 0x0f0f12,
    grille: { width: 0.5, y0: 0.24, y1: 0.33, style: 'mesh' },
    intake: { width: 1.1, y0: 0.15, y1: 0.23 },
    headlight: { inner: 0.46, outer: 0.98, y0: 0.42, y1: 0.475, y0Out: 0.47, y1Out: 0.56 },
    taillight: { inner: 0.02, outer: 0.96, y0: 0.72, y1: 0.765, y0Out: 0.72, y1Out: 0.775 },
    spoiler: 'wing',
    rim: 'multi',
    rimColor: 0xb98a3a,
    metallic: 0.65,
  },
};

export const CAR_DESIGNS: Record<VehicleId, CarDesign> = {
  marlo: MARLO,
  moineau: MOINEAU,
  pico: PICO,
  lumen: LUMEN,
  bastion: BASTION,
  mastoc: MASTOC,
  vesper: VESPER,
  ravin: RAVIN,
  tonnerre: TONNERRE,
  nocturne: NOCTURNE,
  patrol: PATROL,
  interceptor: INTERCEPTOR,
  sedan: SEDAN,
  hatch: HATCH,
  wagon: WAGON,
  van: VAN,
  taxi: TAXI,
};

export interface CarDims {
  length: number;
  width: number;
  height: number;
  wheelbase: number;
  frontOverhang: number;
  clearance: number;
  trackFront: number;
  trackRear: number;
  wheelRadius: number;
  wheelWidth: number;
}

/** Gabarits des voitures civiles : elles suivent leur voie, sans simulation de pneus. */
export const CIVIL_DIMS: Record<CivilCarId, CarDims> = {
  sedan: { length: 4.62, width: 1.8, height: 1.45, wheelbase: 2.7, frontOverhang: 0.86, clearance: 0.17, trackFront: 1.52, trackRear: 1.52, wheelRadius: 0.32, wheelWidth: 0.2 },
  taxi: { length: 4.62, width: 1.8, height: 1.45, wheelbase: 2.7, frontOverhang: 0.86, clearance: 0.17, trackFront: 1.52, trackRear: 1.52, wheelRadius: 0.32, wheelWidth: 0.2 },
  hatch: { length: 3.72, width: 1.64, height: 1.47, wheelbase: 2.36, frontOverhang: 0.7, clearance: 0.16, trackFront: 1.42, trackRear: 1.42, wheelRadius: 0.295, wheelWidth: 0.18 },
  wagon: { length: 4.74, width: 1.8, height: 1.5, wheelbase: 2.7, frontOverhang: 0.86, clearance: 0.17, trackFront: 1.52, trackRear: 1.52, wheelRadius: 0.32, wheelWidth: 0.2 },
  van: { length: 5.0, width: 1.94, height: 2.18, wheelbase: 3.0, frontOverhang: 0.92, clearance: 0.2, trackFront: 1.62, trackRear: 1.62, wheelRadius: 0.33, wheelWidth: 0.21 },
};

/** Teintes des voitures civiles, dans l'ambiance de la ville : sobres, jamais proches de la police. */
export const CIVIL_COLORS = [
  0x8f9496, 0x54595c, 0x2a2d30, 0x6e2a26, 0x35506b, 0x7a7458, 0xb8b2a2, 0x41584c, 0x8a5a34, 0x23303d, 0xa6a9a8, 0x5b3a4a,
] as const;
