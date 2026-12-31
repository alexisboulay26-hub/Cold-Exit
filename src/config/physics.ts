/** Réglages généraux de la physique, communs à tous les véhicules. */
export const PHYSICS = {
  gravity: 9.81,
  airDensity: 1.225,

  /** Sous-pas internes du véhicule par pas physique : 8 donne 480 Hz pour les pneus et les roues. */
  vehicleSubsteps: 8,

  tire: {
    /** Glissement combiné maximal mémorisé, en multiples du pic. Au-delà, le pneu ne fait que glisser. */
    maxCombinedSlip: 5,
    /** Sous cette vitesse (m/s), un amortissement remplace la relaxation : la voiture tient à l'arrêt. */
    lowSpeed: 3,
    lowSpeedDampingLong: 0.006,
    lowSpeedDampingLat: 0.045,
    /** Bornes du rapport charge / charge nominale dans la sensibilité à la charge. */
    loadRatioMin: 0.2,
    loadRatioMax: 3.5,
  },

  suspension: {
    /** Hauteur du départ du rayon de suspension au-dessus du sol au repos (m). */
    rayTop: 0.75,
    /** Raideur de butée, en multiple de la raideur du ressort. */
    bumpStopRatio: 7,
    /** Force maximale d'une suspension, en multiple de la charge au repos. */
    maxForceRatio: 5.5,
    /** Vitesse de compression prise en compte par l'amortisseur (m/s). */
    maxDamperSpeed: 2.6,
    /** Une roue monte une marche progressivement : pente équivalente, puis vitesse minimale (m/s). */
    stepSlope: 0.5,
    stepRate: 0.4,
  },

  contact: {
    /** Frottement de la carrosserie contre les murs : faible, pour glisser le long au lieu de s'accrocher. */
    bodyFriction: 0.22,
    bodyRestitution: 0.08,
    wallFriction: 0.3,
    groundFriction: 0.6,
  },

  /** Redressement : au-delà de cet angle, un couple aide la voiture à retomber sur ses roues. */
  selfRight: {
    startDeg: 35,
    torquePerKg: 9,
    angularDamping: 1.6,
    /** Remise sur roues automatique : durée sur le toit ou le flanc, à l'arrêt (s). */
    resetAfter: 1.6,
    resetTiltDeg: 60,
    resetSpeed: 1.5,
  },
} as const;

/** Groupes de collision (16 bits d'appartenance, 16 bits de filtre). */
export const GROUP = {
  ground: 0x0001,
  building: 0x0002,
  vehicle: 0x0004,
  prop: 0x0008,
  /** Barrière invisible en bord de carte ou au bord de l'eau : arrête les voitures, pas la vue. */
  limit: 0x0010,
  /** Mobilier fixe et bas : arrête les voitures, pas la vue. */
  lowWall: 0x0020,
  /** Voiture civile garée ou percutée : un corps libre. */
  traffic: 0x0040,
  /** Voiture civile qui roule sur sa voie. */
  rail: 0x0080,
} as const;

export const groups = (member: number, filter: number): number => ((member & 0xffff) << 16) | (filter & 0xffff);

export const FILTER = {
  ground: groups(GROUP.ground, GROUP.vehicle | GROUP.prop | GROUP.traffic),
  building: groups(GROUP.building, GROUP.vehicle | GROUP.prop | GROUP.traffic),
  limit: groups(GROUP.limit, GROUP.vehicle),
  /** Barrage d'un quartier fermé : arrête les voitures, on voit au travers. */
  closure: groups(GROUP.limit, GROUP.vehicle | GROUP.traffic),
  lowWall: groups(GROUP.lowWall, GROUP.vehicle | GROUP.prop | GROUP.traffic),
  vehicle: groups(GROUP.vehicle, 0xffff),
  /** Voiture civile sur sa voie : touche les véhicules et les épaves, ni le sol ni ses semblables. */
  trafficRail: groups(GROUP.rail, GROUP.vehicle | GROUP.traffic),
  /** Voiture civile percutée : redevient un corps libre. */
  trafficFree: groups(GROUP.traffic, 0xffff),
  /** Objet renversé : retombe au sol, sans jamais coincer une voiture. */
  prop: groups(GROUP.prop, GROUP.ground | GROUP.building | GROUP.lowWall),
  /** Voiture garée : posée sur ses roues, poussée par les autres véhicules. */
  parked: groups(GROUP.traffic, GROUP.ground | GROUP.building | GROUP.vehicle | GROUP.lowWall | GROUP.traffic),
  /** Contrôle d'un passage : murs, murets et limites, sans le sol ni les objets. */
  walls: groups(GROUP.vehicle, GROUP.building | GROUP.lowWall | GROUP.limit),
  /** Immeubles et limites seulement : ce qu'aucune voiture ne saute. */
  tallWalls: groups(GROUP.vehicle, GROUP.building | GROUP.limit),
  /** Rayon de roue : ne touche que le sol. */
  rayGround: groups(0xffff, GROUP.ground),
  /** Rayon d'un piéton : murs et obstacles fixes. */
  rayWalls: groups(0xffff, GROUP.building | GROUP.limit | GROUP.lowWall),
  /** Rayon de vue : bâtiments et sol (talus, tablier du pont). */
  raySight: groups(0xffff, GROUP.building | GROUP.ground),
  /** Rayon de caméra : bâtiments, sol et murets. */
  rayCamera: groups(0xffff, GROUP.building | GROUP.ground),
  /** Rayon d'évitement de près : le décor et les voitures civiles, garées ou non. */
  rayClear: groups(0xffff, GROUP.building | GROUP.limit | GROUP.lowWall | GROUP.traffic | GROUP.rail),
} as const;
