/** Objets mobiles du décor : mobilier cassable, voitures garées, portes et portails. */
export const PROPS = {
  /** Corps physiques simultanés pour les objets renversés. */
  maxBodies: 22,
  /** Durée de vie d'un objet renversé (s). */
  life: 24,
  /** Sous cette vitesse (m/s), un véhicule ne renverse rien. */
  minSpeed: 0.4,
  /** Part de la vitesse transmise à l'objet, et composante verticale. */
  carry: 0.92,
  lift: 0.16,
  /** Poteau ancré au sol : perte de vitesse minimale de la voiture (m/s). */
  anchorLoss: 1.1,
  /** Rayon du quadrillage de recherche (m). */
  cell: 10,
} as const;

export const PARKED = {
  /** Distance au joueur où une voiture garée devient solide, puis distance où elle redevient un simple décor (m). */
  wake: 62,
  sleep: 84,
  maxBodies: 34,
  mass: 1240,
  friction: 0.62,
  /** Amortissements : une voiture garée glisse peu et s'arrête vite. */
  linearDamping: 0.9,
  angularDamping: 1.6,
  /** Feux de détresse après un choc (s). */
  alarm: 9,
} as const;

export const DOORS = {
  /** Vitesse d'ouverture d'une porte de planque et d'un portail (part par seconde). */
  doorSpeed: 0.75,
  gateSpeed: 0.6,
  /** Ouverture à partir de laquelle une voiture passe. */
  passable: 0.72,
} as const;
