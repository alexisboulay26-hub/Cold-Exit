/** Barrages des quartiers fermés, et ce que chaque quartier montre sur le plan. */
export const CLOSURE = {
  /** Distance du barrage à l’angle des îlots (m), débord sur les trottoirs et sol gardé libre autour. */
  setback: 4,
  overlap: 1.4,
  /** Au bord de la carte, le mur invisible va jusqu'au talus ou au sable (m) ; un barrage n'est jamais plus loin que cette part de la rue. */
  verge: 2.5,
  most: 0.7,
  clear: 3.2,
  /** Hauteur du mur invisible (m). */
  height: 3.2,
  /** Demi-épaisseur du mur invisible (m). */
  thickness: 0.45,
  skin: 0.12,
  /** Clôture le long des îlots : portée devant un barrage, retour derrière lui, pas de découpe, panneau, hauteur (m). */
  reach: 46,
  tuck: 5,
  step: 1.5,
  panel: 3.4,
  fence: 2.1,
  /** Distance où l'on cherche un bâtiment derrière la clôture (m) : devant une façade, elle ne se dessine pas. */
  probe: 1.4,
  /** Au-delà, un barrage ne s'affiche plus (m). */
  visible: 280,
} as const;
