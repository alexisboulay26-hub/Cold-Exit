/** Affichage de la partie : portées, repères, gyrophares. Rien ici ne change la simulation. */
export const VIEW = {
  /** Portée de la caméra (m) : la mer et les collines se voient toujours, les secteurs s'effacent bien avant. */
  far: 2700,
  /** Distances de changement de finesse des voitures (m). */
  car: { full: 13, middle: { low: 24, medium: 36, high: 42 }, wheelsFull: 13, wheelsMiddle: 28, wheelsFar: 80 },
  /** Voitures du joueur gardées en mémoire : les dernières regardées au garage. */
  playerCars: 3,
  /** Portée d'affichage des voitures garées, selon la qualité (m). */
  parked: { low: 90, medium: 150, high: 175 },
  /** Portée d'affichage des passants, selon la qualité (m). */
  people: { low: 75, medium: 110, high: 130 },
  /** Marge derrière la caméra où une voiture garée reste dessinée, pour son ombre (m). */
  behind: 9,
  /** Repère d'arrivée : hauteur du signe flottant, taille, balancement (m). */
  arrival: { lift: 0.05, signHeight: 6.4, signSize: 0.95, bob: 0.22, growFrom: 45, growMax: 2.6 },
  /** Teintes sRGB du repère : ouvert, puis refusé pendant une poursuite. */
  arrivalOpen: 0x8fe9ee,
  arrivalRefused: 0xff5b3a,
  /** Ombre douce sous les voitures : portée de la voiture (m), flou, hauteur au-dessus du sol, force. */
  contact: { reach: 70, soft: 0.42, lift: 0.025, strength: 0.72 },
  /** Voiture relais : teinte et hauteur de son signe (m). */
  relay: 0xf6d7a0,
  relayHeight: 2.6,
  /**
   * Lumière projetée d'un gyrophare : portée (m), force de jour et de nuit. Les suivants comptent moins (`share`) :
   * plusieurs voitures proches ne doivent ni noyer la rue de rouge ni faire clignoter tout l'écran.
   */
  beacon: { reach: 22, day: 0.4, night: 1.35, share: [1, 0.55, 0.35, 0.25], height: 1.9, /** Période d'un cycle rouge puis bleu (s) : au plus deux éclats par seconde. */ period: 1.1, on: 0.24 },
  /** Halos : taille (m). */
  glow: { beacon: 1.5, head: 0.85, tail: 0.5, flare: 0.9 },
  lighthouse: { period: 11, length: 330, start: 0.7, end: 13, power: 0.42 },
  /** Phares du joueur : puissance de jour et de nuit. */
  headlights: { day: 2.5, night: 9 },
} as const;

/** Collines du lointain, au-delà de tous les quartiers : centre, puis deux rangs de crêtes (m). */
export const HORIZON = {
  x: -180,
  z: -190,
  /** Avancée du pied des collines vers la ville (m). */
  foot: 130,
  rows: [
    { radius: 1235, height: 104, seed: 1, color: [0.13, 0.17, 0.1] },
    { radius: 1640, height: 200, seed: 2, color: [0.16, 0.19, 0.17] },
  ],
} as const;
