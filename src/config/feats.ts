/** Exploits de conduite comptés pendant une fuite : dérapages, frôlements, mobilier renversé. */
export const FEATS = {
  /** Dérapage : angle entre le cap et la trajectoire (rad), vitesse minimale (m/s), et au-delà la voiture est partie en tête-à-queue. */
  drift: { from: 0.2, to: 1.9, speed: 8 },
  /** Un choc efface la glisse et les frôlements de ce qui précède (s). */
  crashed: 0.6,
  /**
   * Frôlement : distance de recherche (m), écart entre les carrosseries (m), écart de vitesse minimal (m/s), et temps
   * avant de recompter la même voiture (s).
   */
  near: { reach: 8, gap: 0.9, speed: 9, again: 4 },
} as const;
