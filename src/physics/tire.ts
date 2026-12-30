/**
 * Courbe de pneu : monte jusqu'à un pic quand le glissement normalisé vaut 1, puis redescend
 * doucement vers l'adhérence de glissade. Forme de Pacejka réduite à un seul paramètre lisible.
 */
export interface TireCurve {
  b: number;
  c: number;
}

/** `slideGrip` : adhérence restante en glissade complète, en part du pic (0,6 à 0,95). */
export function makeTireCurve(slideGrip: number): TireCurve {
  // sin(c · π/2) = slideGrip fixe la valeur à l'infini, tan(π / 2c) place le pic à 1.
  const c = (Math.PI - Math.asin(slideGrip)) / (Math.PI / 2);
  return { b: Math.tan(Math.PI / (2 * c)), c };
}

/** Part du pic d'adhérence disponible pour un glissement combiné normalisé `rho` (1 = pic). */
export function tireCurve(curve: TireCurve, rho: number): number {
  return Math.sin(curve.c * Math.atan(curve.b * rho));
}

export interface TireForce {
  long: number;
  lat: number;
  /** Glissement combiné normalisé : au-delà de 1 le pneu patine. */
  slip: number;
}

/**
 * Force d'un pneu à partir des glissements longitudinal et latéral, avec un seul budget
 * d'adhérence : ce que prend le freinage n'est plus disponible pour tourner.
 */
export function combinedTireForce(
  curve: TireCurve,
  slipLong: number,
  slipLat: number,
  peakLong: number,
  peakLat: number,
  maxForce: number,
  out: TireForce,
): TireForce {
  const a = slipLong / peakLong;
  const b = slipLat / peakLat;
  const rho = Math.sqrt(a * a + b * b);
  out.slip = rho;
  if (rho < 1e-6) {
    out.long = 0;
    out.lat = 0;
    return out;
  }
  const f = (maxForce * tireCurve(curve, rho)) / rho;
  out.long = f * a;
  out.lat = f * b;
  return out;
}
