/** Rythme de la simulation. La fréquence physique n'est jamais réduite par la qualité. */
export const LOOP = {
  /** Pas physique, en secondes. */
  step: 1 / 60,
  /** Nombre maximal de pas physiques par image affichée. */
  maxSteps: 4,
  /** Durée maximale prise en compte pour une image (retour d'onglet, à-coup). */
  maxFrameTime: 0.1,
  /** Fréquence des décisions de l'IA, en pas physiques (6 pas = 10 Hz). */
  aiDecisionSteps: 6,
} as const;
