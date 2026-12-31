/** Dégâts de la voiture du joueur : tout dépend de l'impulsion du choc, rien n'est tiré au sort. */
export const DAMAGE = {
  /** Impulsion ignorée (N·s) : frottements, petites touchettes. */
  threshold: 2600,
  /** Impulsion, au-delà du seuil, qui détruit entièrement une zone. */
  full: 42000,
  /** Part des dégâts d'une zone transmise au moteur. */
  engineShare: { front: 0.55, side: 0.2, rear: 0.1 },
  /** Une zone déjà enfoncée protège moins le moteur : part ajoutée quand elle est détruite. */
  exposed: 0.5,
  /** Usure globale : poids de la carrosserie, du moteur et des pneus. */
  weights: { body: 0.5, engine: 0.35, tires: 0.15 },
  /** Part du choc venue de face, puis des côtés, à partir de laquelle il fausse la direction ou use un pneu. */
  frontal: 0.3,
  lateral: 0.5,
  /** Un choc décentré à l'avant fausse la direction : angle par dégât, et angle maximal (rad). */
  pullGain: 0.055,
  pullMax: 0.03,
  /** Dégâts reçus d'un côté de l'avant qui cassent le phare de ce côté. */
  headlight: 0.16,
  /** Choc latéral violent : usure du pneu le plus proche au-delà de cette impulsion. */
  tireImpulse: 15000,
  tireLoss: 0.22,
  /** Torsion d'une roue par dégât reçu de côté (1 = au pire). */
  bendGain: 2.4,
  /** Moteur : puissance restante juste avant la panne, puis au ralenti ; durée du ralenti (s). */
  weakPower: 0.55,
  /** État du moteur sous lequel il perd de la puissance. */
  weakBelow: 0.85,
  limpPower: 0.2,
  limpTime: 20,
  /** État du moteur sous lequel il fume. */
  smokeBelow: 0.62,
  /** Dégâts globaux au-delà desquels le bonus « sans gros dégâts » est perdu. */
  serious: 0.25,
} as const;
