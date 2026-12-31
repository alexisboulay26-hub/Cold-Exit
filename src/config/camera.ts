/** Caméra de poursuite. Distances en mètres, taux de rapprochement par seconde. */
export const CAMERA = {
  fovSlow: 60,
  fovFast: 72,
  /** Vitesses (m/s) entre lesquelles le champ de vision et le recul évoluent. */
  speedLow: 4,
  speedHigh: 46,
  /** Distance au centre de la voiture, en plus de sa demi-longueur. */
  distance: 3.75,
  distanceFast: 0.95,
  /** Assez haute pour voir la chaussée par-dessus le toit, dès une dizaine de mètres. */
  height: 2.34,
  heightFast: 0.3,
  /** Point visé, au-dessus et en avant de la voiture. */
  lookHeight: 1.12,
  lookAhead: 2.6,
  lookAheadFast: 3.4,
  /** Raideur du suivi du cap : la voiture tourne d'abord, la caméra la rejoint. */
  yawRate: 5.2,
  yawRateSlow: 3.2,
  /** Part de la direction de déplacement (glissade) dans le cap suivi. */
  driftShare: 0.42,
  /** Glissade suivie à partir de cette vitesse (m/s), jusqu'à cet angle (rad) ; vitesse où le suivi est le plus vif (m/s). */
  driftFrom: 3,
  driftMax: 1.1,
  yawRateAt: 9,
  /** Regard vers l'intérieur du virage : secondes de rotation anticipées, puis limite (degrés). */
  turnLook: 0.16,
  turnLookMax: 9,
  turnLookRate: 4,
  /** Pente suivie au plus (rad). */
  pitchMax: 0.35,
  heightRate: 7,
  pitchRate: 4,
  fovRate: 3.2,
  /** Recul à l'accélération et avancée au freinage (m par m/s²). */
  surge: 0.045,
  surgeMax: 0.4,
  surgeRate: 4.5,
  /** Boule de collision de la caméra et vitesse de retour après un obstacle. */
  radius: 0.34,
  minDistance: 1.15,
  releaseRate: 2.6,
  minGround: 0.55,
  shake: {
    /** Amplitudes (m) : vitesse, rugosité du sol, choc. */
    speed: 0.008,
    surface: 0.02,
    impact: 0.16,
    impactImpulse: 9000,
    decay: 6,
    frequency: 17,
  },
} as const;

/** Dernière scène : plan fixe sur la planque, ou lente rotation autour de la voiture arrêtée. */
export const ENDING = {
  /** Durée du glissement depuis la caméra de poursuite (s). */
  blend: 1.5,
  radius: 0.4,
  least: 1.4,
  /** Porte de la planque : recul, écart gardé avec le trottoir d'en face, décalage de côté, hauteurs (m). */
  door: { back: 9.6, curb: 0.4, side: 4.6, height: 1.7, rise: 1.5, lookHeight: 1.35 },
  orbit: { distance: 7.4, speed: 0.22, from: 1.5, rise: 2.3, lookHeight: 0.6 },
} as const;
