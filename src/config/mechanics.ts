/** Mécanique fine : embrayage, chaleur des pneus et des freins, relief de la route, air, poids embarqué. */
export const MECHANICS = {
  clutch: {
    /** Couple transmissible embrayage collé, en multiple du couple maximal du moteur. */
    capacity: 2.1,
    /** Temps pour recoller après un changement de rapport ou le frein à main (s). */
    bite: 0.16,
    /** Départ : le régime est tenu en laissant patiner (N·m par rad/s d'écart, par kg·m² d'inertie moteur). */
    hold: 14,
    /** Roues qui patinent : le régime de départ baisse jusqu'à cette part, l'embrayage colle plus tôt. */
    ease: 0.55,
    /** Pendant un rapport : l'électronique cale le régime sur le rapport suivant (N·m par rad/s, par kg·m²). */
    match: 26,
    /** Frein du moteur pendant la montée d'un rapport, en multiple de son frottement. */
    drop: 2.4,
  },
  engine: {
    /** Coupure d'allumage au rupteur : reprise après cette chute de régime (tr/min). */
    limiterDrop: 170,
    /** Rupteur débrayé, en part de la zone rouge. */
    freeLimit: 0.94,
    /** Régulation du ralenti (N·m par rad/s d'écart, par kg·m²). */
    idleHold: 20,
    /** Part du frottement qui reste au ralenti. */
    idleFriction: 0.12,
  },

  tyre: {
    /** Un pneu qui glisse vite accroche moins : perte maximale, et vitesse de glissement où elle est atteinte (m/s). */
    slideLoss: 0.08,
    slideSpeed: 16,
    /** Chaleur : énergie qui l'amène à 1 (J), temps de refroidissement (s), seuil et perte d'adhérence à chaud. */
    heatEnergy: 210000,
    cooling: 9,
    hotFrom: 0.5,
    hotLoss: 0.11,
    /** Le roulis couche les pneus : perte d'adhérence par radian d'inclinaison de l'essieu. */
    rollLoss: 0.45,
  },

  /** Correcteur de trajectoire : il freine des roues une par une, comme sur une vraie voiture. */
  stability: {
    /** Couple de freinage maximal sur une roue, en part du freinage total. */
    wheel: 0.55,
    /** Part appliquée à la roue avant ; le reste va à l'arrière du même côté. */
    front: 0.8,
    /** Pendant un freinage, il relâche aussi l'autre côté dans cette proportion. */
    release: 0.6,
    /** Écart de rotation toléré à haute vitesse avant d'agir (rad/s). */
    slack: 0.035,
  },
  /** L'antipatinage freine aussi la roue qui s'emballe : couple par unité de glissement en trop (part du freinage total). */
  spinBrake: 0.035,

  brakes: {
    /** Énergie qui amène les freins à 1 (J par kg de voiture), refroidissement (s). */
    heatEnergy: 1500,
    cooling: 22,
    /** Au-delà, la pédale perd de sa force. */
    fadeFrom: 0.55,
    fadeLoss: 0.4,
  },

  /** Relief fin de chaque sol (m) : il secoue les suspensions et allège les pneus par instants. */
  relief: { asphalt: 0.0016, cobble: 0.0075, sidewalk: 0.0035, grass: 0.012, dirt: 0.011, metal: 0.004, wood: 0.006, sand: 0.012 },
  /** Sous cette vitesse, le relief s'efface : à l'arrêt, la voiture ne bouge pas (m/s). */
  reliefFrom: [0.5, 4],

  /** Flaques : là où on les voit. */
  puddle: {
    /** Adhérence perdue au plus, et vitesses où le pneu commence à flotter puis flotte (m/s). */
    loss: 0.5,
    from: 15,
    full: 31,
    /** Résistance de l'eau. */
    drag: 0.05,
  },

  air: {
    /** Surface de côté et du plancher, en multiple de la surface de traînée. */
    side: 3.2,
    under: 4,
  },
  /** Aspiration derrière un véhicule : portée, largeur, part de traînée effacée, vitesse minimale (m/s). */
  draft: { reach: 24, near: 6, width: 1.7, gain: 0.32, speed: 18, smoothing: 3 },

  /** Poids embarqué : équipiers (kg), et sa position par rapport au milieu des essieux (m). */
  cargo: { crew: 72, seat: -0.35, trunk: -1.15, height: 0.62 },

  /** Roue faussée : pincement au pire (rad) et résistance ajoutée. */
  bent: { toe: 0.042, drag: 0.03 },
} as const;
