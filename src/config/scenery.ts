/** Décors en 3D derrière les menus : le garage et la vue d'un lieu de contrat. Mètres et degrés. */
export const SCENERY = {
  garage: {
    /** Repère de la pièce : `a` vers la droite, `b` vers le fond, `h` en hauteur. */
    eye: { a: -2.35, b: 1.5, h: 1.42 },
    look: { a: 0.05, b: 7, h: 0.66 },
    car: { b: 7.1, turn: 31 },
    fov: 41,
    /** Lent va-et-vient de la caméra : amplitude (m) et vitesse (rad/s). */
    sway: 0.4,
    pace: 0.22,
    /** Part gardée de l'éclairage uniforme de la pièce : le reste vient des lampes ci-dessous. */
    fill: 0.16,
    /** Lampes : position, portée (m), couleur en lumière linéaire. */
    lamps: [
      { a: 0.2, b: 4.4, h: 3.1, reach: 6.4, color: [4.6, 3.6, 2.3] },
      { a: 0, b: 8.6, h: 3.1, reach: 6.2, color: [4.2, 3.3, 2.1] },
      { a: -2.9, b: 3.4, h: 1.7, reach: 6.5, color: [0.4, 1.05, 1.35] },
    ],
    /** Reflets sur la carrosserie : tubes du plafond et lueur froide de la rue. */
    glare: { tube: [15, 11.6, 7.4], street: [0.7, 2.1, 2.7], wall: 0x2b241b, floor: 0x17150f },
  },
  /** Lieu vu de la rue : recul, décalage de côté, hauteur. */
  place: { back: 10.5, side: 4.6, h: 2.1, lookH: 2.4, fov: 58, sway: 1.1, pace: 0.16 },
  /** Largeur du panneau de droite, en part de l'écran : la scène se centre dans le reste. */
  panel: 0.4,
} as const;

/** Voiture relais : même modèle, autre teinte. */
export const RELAY_COLOR = 0x6d7f88;
