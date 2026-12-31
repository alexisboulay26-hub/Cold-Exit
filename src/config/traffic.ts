import type { CivilCarId } from './vehicles';

/** Circulation civile et feux tricolores. */
export const SIGNALS = {
  /** Durées d'une phase (s) : vert, orange, puis tous au rouge. */
  green: 9,
  amber: 2.2,
  clear: 1.2,
} as const;

/** Axe de chaque voie, vers la droite du sens de marche (m), de la plus à gauche à la plus à droite. */
export const LANES = {
  boulevard: [1.87, 5.27],
  bridge: [1.87, 5.27],
  street: [1.56],
  /** Stationnement d'un seul côté : la voie n'est pas la même dans les deux sens. */
  lane: [1.02],
  laneBack: [2.05],
  old: [1.66],
  trench: [2.35],
  tunnel: [2.35],
} as const;

export const TRAFFIC = {
  /** Voitures en circulation autour du joueur, au plus ; la qualité graphique peut en demander moins. */
  max: 25,
  /** Modèles tirés au sort, et part de chacun. */
  kinds: [['hatch', 0.3], ['sedan', 0.27], ['wagon', 0.17], ['van', 0.14], ['taxi', 0.12]] as readonly (readonly [CivilCarId, number])[],
  mass: { hatch: 1020, sedan: 1320, taxi: 1360, wagon: 1390, van: 1780 } as Record<CivilCarId, number>,
  /** Chances de choisir une rue selon son type : les grands axes sont plus fréquentés. */
  appeal: { boulevard: 1, bridge: 0.8, street: 0.75, lane: 0.45, old: 0.3, trench: 0.6, tunnel: 0.6 } as Record<string, number>,
  /** Préférence pour continuer tout droit. */
  straight: 1.8,

  /** Allure de chacun autour de la vitesse de la rue, et ralentissement sous la pluie. */
  pace: [0.84, 1.08],
  wetPace: 0.88,
  /** Accélération, freinage ordinaire, freinage d'urgence (m/s²). */
  accel: 2.3,
  brake: 2.6,
  hardBrake: 7.6,
  /** Régulation : écart de vitesse (m/s) qui donne toute l'accélération, puis freinage de base, écart et plafond du freinage doux. */
  settle: { up: 1.2, base: 0.3, down: 0.9, most: 1.7 },
  /** Regard devant : distance de base (m) et par m/s, en plus de la distance d'arrêt. */
  look: { base: 12, time: 1.2 },
  /** Approche d'un feu ou d'un croisement : marge avant de commencer à freiner, de base (m) puis par m/s. */
  approach: { base: 5, time: 0.4 },
  /** Clignotants allumés à cette distance du carrefour (m), ou au-delà de cet écart de côté (m). */
  signal: { before: 26, shift: 0.6 },
  /** Distance gardée à l'arrêt derrière une voiture, puis à la ligne d'arrêt (m), et temps de suivi (s). */
  gap: 2.1,
  lineGap: 0.3,
  headway: 1.15,
  /** Accélération latérale tolérée dans les virages (m/s²), et vitesse minimale en tournant. */
  lateral: 2.6,
  turnSpeed: 3.2,

  /** Trajectoire examinée devant la voiture : pas et nombre de points (m), marge de chaque côté (m). */
  step: 3,
  points: 17,
  margin: 0.32,
  /** Réflexion à 10 Hz, répartie sur ce nombre de pas. */
  slices: 6,
  /** Position prévue des véhicules qui coupent la route (s). */
  foresee: [0.5, 1.05],
  foreseeSpeed: 1.2,

  /** Carrefours : une voiture prioritaire qui arrive dans ce délai passe d'abord (s). */
  giveWay: 2.4,
  /** À l'orange, on s'arrête s'il suffit de freiner ce nombre de fois plus fort que d'ordinaire. */
  amberBrake: 1.5,
  /** Après cette attente (s), on s'engage dès que le carrefour est vide. */
  patience: 6,
  /** Nez de la voiture à l'arrêt : distance au début du carrefour, avec et sans passage piéton (m). */
  stopLine: 5.4,
  stopEdge: 0.9,
  /** Deux trajectoires plus proches que cela dans un carrefour s'excluent (m). */
  conflict: 2.3,
  /** On laisse passer un véhicule lancé au moins à cette vitesse (m/s) vers le carrefour, dans ce délai (s) et ce rayon (m). */
  rush: { speed: 8, time: 2.3, radius: 11 },

  siren: {
    /** Une sirène s'entend jusqu'à cette distance (m). */
    range: 62,
    /** Différence de hauteur au-delà de laquelle on ne se range pas (m). */
    height: 9,
    /** Temps de réaction de chacun (s), et délai avant de repartir (s). */
    reaction: [0.45, 1.35],
    resume: 2.4,
    /** Vitesse en se rangeant (m/s), espace laissé avec le trottoir ou les voitures garées (m). */
    speed: 2.6,
    curbGap: 0.2,
    /** Une fois rangé, on attend à l'arrêt tant que la sirène est à moins de cette distance (m). */
    wait: 46,
  },
  /** Écart latéral : vitesse maximale (m/s), et part de la vitesse d'avance. */
  shiftRate: 1.5,
  shiftSlope: 0.3,
  /** Changer de file : place libre devant et derrière (m). */
  laneRoom: { ahead: 16, behind: 11 },

  /**
   * Contourner un obstacle arrêté : distance où l'on s'arrête (m), attente (s), vitesse (m/s), place libre
   * exigée en face (m), marge (m), pente maximale de l'écart.
   */
  pass: { gap: 5, after: 1.1, speed: 5.5, clear: 62, margin: 0.45, slope: 0.5 },
  /** Un véhicule arrive de face : on se serre à droite et on freine à fond sous ce délai (s). */
  headOn: 1.9,
  /** Deux voitures qui s'attendent l'une l'autre : l'une des deux avance après ce délai (s). */
  standoff: 3,
  /** Pendant ce temps (s), elle ne tient plus compte de l'autre. */
  standoffFor: 4,

  /** Klaxon : attente derrière le joueur arrêté (s), et délai entre deux coups (s). */
  honkAfter: 2.2,
  honkEvery: 5,
  /** Freinage (m/s²) et vitesse (m/s) au-delà desquels le joueur qui coupe la route se fait klaxonner. */
  honkHard: { brake: 5, speed: 4 },
  /** Clignotants : éclats par seconde. */
  blinkRate: 1.5,

  /** Écart de vitesse imposé par un choc (m/s) au-delà duquel la voiture n'est plus pilotée. */
  hit: 0.55,
  /** Une voiture percutée roule encore un peu : on peut la pousser. Assez pour tenir dans la rue la plus raide. */
  friction: 0.2,
  linearDamping: 0.7,
  angularDamping: 1.4,

  /**
   * Apparition et retrait, toujours hors de vue du joueur (m) ; au départ, on remplit aussi les abords. Part de
   * la vitesse de la rue à l'entrée ; joueur lancé au-delà de `pace` (m/s) : chance d'éviter les rues derrière lui.
   */
  spawn: { min: 95, max: 215, far: 250, first: 26, apart: 15, tries: 6, every: 0.08, speed: 0.75, behind: { pace: 6, skip: 0.65 } },
  /** Une voiture percutée et cachée depuis ce temps, ou bloquée depuis cet autre, est remplacée hors de vue (s). */
  stale: 8,
  /**
   * Après un choc plus faible que `shock` (m/s), le conducteur repart : immobile depuis `after` (s), à peu près dans
   * l'axe de sa rue (rad), à moins de `side` de sa voie (m). Sans cela, deux voitures heurtées ferment une ruelle.
   */
  recover: { after: 5, still: 0.35, shock: 6, angle: 0.7, side: 2.6, upright: 0.96 },
  jammed: 18,
  /** Place nette pour la police : rayon vidé, puis rayon où aucune voiture ne doit rester (m). */
  vacate: { unit: [14, 9], block: [30, 14] },
} as const;
