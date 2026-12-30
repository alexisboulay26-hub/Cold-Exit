/** Caméra de poursuite. Distances en mètres, taux de rapprochement par seconde. */
export const CAMERA = {
  fovSlow: 60,
  fovFast: 72,
  /** Vitesses (m/s) entre lesquelles le champ de vision et le recul évoluent. */
  speedLow: 4,
  speedHigh: 46,
  /** Distance au centre de la voiture, en plus de sa demi-longueur. */
  distance: 3.6,
  distanceFast: 0.9,
  height: 1.72,
  heightFast: 0.22,
  /** Point visé, au-dessus et en avant de la voiture. */
  lookHeight: 0.98,
  lookAhead: 1.1,
  lookAheadFast: 3.4,
  /** Raideur du suivi du cap : la voiture tourne d'abord, la caméra la rejoint. */
  yawRate: 5.2,
  yawRateSlow: 3.2,
  /** Part de la direction de déplacement (glissade) dans le cap suivi. */
  driftShare: 0.42,
  /** Regard vers l'intérieur du virage : secondes de rotation anticipées, puis limite (degrés). */
  turnLook: 0.16,
  turnLookMax: 9,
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
