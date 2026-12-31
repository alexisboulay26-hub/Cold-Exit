/** Ressenti de conduite commun à toutes les voitures : aides, direction, dégâts mécaniques. */
export const DRIVING = {
  steering: {
    /** Accélération latérale supposée pour borner le braquage à haute vitesse (en g). */
    dryGrip: 0.95,
    wetGrip: 0.68,
    /** Aide au contrebraquage : dérive arrière où elle commence, où elle est entière (degrés), et sa force. */
    assistMinSpeed: 4,
    assistStart: 1.5,
    assistFull: 9,
    assistGain: 0.68,
    /**
     * Au-dessus de `fastSpeed` (m/s), le braquage maximal vise un peu moins que le pic d'adhérence :
     * les pneus gardent de la réserve et la voiture ne serpente pas.
     */
    slowSpeed: 11,
    fastSpeed: 30,
    overPeakFast: 0.55,
    /** Braquage supplémentaire permis quand le joueur contrebraque, en part de la dérive. */
    counterBonus: 0.45,
  },

  /**
   * Correction de lacet de l'aide au contrebraquage : freine la rotation quand la voiture tourne plus
   * vite que ses pneus ne peuvent suivre. Équivaut au freinage d'une roue avant par un correcteur de
   * trajectoire. Relâchée tant que le frein à main est tiré : le demi-tour reste possible.
   */
  yawAssist: {
    /** Couple maximal par kg de voiture (N·m/kg). */
    torquePerKg: 5.2,
    /** Dérive arrière où elle commence et où elle est entière (degrés), en ville puis à haute vitesse. */
    start: 9,
    full: 28,
    startFast: 2.5,
    fullFast: 11,
    slowSpeed: 15,
    fastSpeed: 36,
    /** Marge de rotation permise au-delà de ce que l'adhérence autorise. */
    margin: 1.2,
    /** Rotation en trop (rad/s) où la correction est entière. */
    band: 0.35,
    /** Retour progressif après le frein à main (par seconde). */
    returnRate: 5,
    minSpeed: 3,
    /**
     * Suivi de lacet à haute vitesse : ramène doucement la rotation vers celle que les pneus permettent.
     * Couple par kg, écart (rad/s) où il est entier, vitesse caractéristique (m/s) du modèle de référence.
     */
    trackTorquePerKg: 1.9,
    trackBand: 0.1,
    characteristicSpeed: 24,
  },

  /** Antiblocage : maintient le glissement près du pic d'adhérence. */
  abs: { minSpeed: 1.8, target: 0.92, band: 0.7, minimum: 0.04 },

  /**
   * Antipatinage : `target` en multiples du pic. Au-dessus de 1, il laisse la voiture vivre.
   * `sideShare` : part de la dérive latérale comptée comme du patinage, pour tempérer le survirage.
   */
  tcs: { target: 1.15, band: 1.6, minimum: 0.12, cutRate: 30, returnRate: 7, sideShare: 0.62 },
  /** Voiture qui force contre un obstacle : passé ce délai (s) sous cette vitesse (m/s), l'antipatinage laisse pousser. */
  heave: { after: 0.6, speed: 1.2 },

  /**
   * Terre, herbe et sable : adhérence minimale des roues motrices à l'arrêt, en baisse jusqu'à `speed`
   * (m/s). On ne reste jamais planté dans une pente, même sous la pluie.
   */
  crawl: { grip: 1, speed: 14 },

  /** Marche arrière : frein maintenu sous `switchSpeed` pendant `holdTime`. */
  reverse: { switchSpeed: 0.6, holdTime: 0.18 },

  minShiftInterval: 0.42,
  /** Boîte : freiner compte comme cette part de gaz pour rétrograder, régime visé après rétrogradage (part du passage), passage forcé près de la zone rouge. */
  shift: { brakeDemand: 0.7, after: 0.88, limit: 0.99 },
  /** Régime moteur (par seconde) : pendant un passage, puis embrayé ; plafond débrayé (part de la zone rouge). */
  revs: { shifting: 9, engaged: 22, freeMax: 0.92, dying: 3 },
  /** Vitesses (m/s) où une direction faussée se fait sentir, et où le volant devient plus lent. */
  pullSpeed: [2, 12],
  rateSpeed: [4, 36],
  /** Montée et descente en régime, moteur débrayé. */
  freeRev: { up: 5.5, down: 3.2 },
  diffLockMax: 900,

  /** Frein automatique à l'arrêt, pour ne pas reculer dans les pentes. */
  autoHoldSpeed: 0.5,
  autoHoldBrake: 0.35,

  airAngularDamping: 0.6,

  /** Pneu crevé : adhérence restante et résistance ajoutée. */
  flatTireGrip: 0.5,
  flatTireDrag: 0.05,
  /** Moteur mort : il freine les roues comme cette part de la pédale. La voiture finit sa course et s'arrête. */
  deadEngineBrake: 0.15,

  impact: {
    /** Impulsion sous laquelle un contact n'est pas un choc (N·s). */
    minImpulse: 350,
  },
} as const;
