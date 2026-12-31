/** Affichage tête haute : tailles, portées, durées. */
export const HUD = {
  minimap: {
    /** Rayon de ville visible (m), à l'arrêt puis à grande vitesse. */
    radiusSlow: 112,
    radiusFast: 165,
    fastSpeed: 45,
    /** Rafraîchissement (images par seconde). */
    rate: 30,
    /** Une voiture de police s'affiche si elle est entendue (sirène) ou vue à moins de ces distances (m). */
    heard: 170,
    seen: 90,
    /** Avec le scanner, une patrouille silencieuse s'affiche d'aussi loin qu'une sirène. */
    /** Définition du plan (pixels par mètre) selon la qualité. */
    detail: { low: 1, medium: 1.3, high: 1.5 },
  },
  /** Recalcul de l'itinéraire conseillé (s). */
  routeEvery: 0.8,
  /** Rafraîchissement du texte de vitesse (s). */
  speedEvery: 0.08,
  /** Rafraîchissement du compteur d'images par seconde (s). */
  meterEvery: 0.5,
  /** Durée d'affichage d'un message radio, d'une annonce (s). */
  radioTime: 4.6,
  noticeTime: 2.6,
  /** Conseil devant une patrouille : durée après son dernier regard (s). */
  eyeTime: 0.8,
  /** Dégâts d'une zone (0 à 1) à partir desquels son dessin change. */
  zoneSteps: [0.1, 0.38, 0.72],
  /** Moteur sous ce niveau (0 à 1) : son état s'affiche en clair. */
  engineWarn: 0.7,
} as const;
