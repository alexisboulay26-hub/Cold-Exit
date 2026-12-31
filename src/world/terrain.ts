import { BRIDGE, HILL, MOUNDS, TUNNEL } from '../config/city';
import { clamp01, smoothstep } from '../core/math';

/**
 * Rampe entre deux paliers : plate aux deux bouts, pente constante au milieu, crêtes arrondies.
 * `t` : distance depuis le premier palier, `length` : écart entre les deux.
 */
function terrace(t: number, length: number, flat: number, round: number): number {
  const a = flat;
  const b = length - flat;
  if (t <= a) return 0;
  if (t >= b) return 1;
  // Vitesse trapézoïdale : montée, plateau, descente. Son intégrale donne un profil sans cassure.
  const span = b - a;
  const r = Math.min(round, span / 2);
  const peak = 1 / (span - r);
  const u = t - a;
  if (u < r) return (peak * u * u) / (2 * r);
  if (u > span - r) return 1 - (peak * (span - u) * (span - u)) / (2 * r);
  return peak * (u - r / 2);
}

function steps(points: readonly (readonly [number, number])[], v: number): number {
  const last = points.length - 1;
  if (v <= points[0][0]) return points[0][1];
  if (v >= points[last][0]) return points[last][1];
  for (let i = 1; i <= last; i++) {
    if (v <= points[i][0]) {
      const [v0, h0] = points[i - 1];
      const [v1, h1] = points[i];
      return h0 + (h1 - h0) * terrace(v - v0, v1 - v0, HILL.flat, HILL.round);
    }
  }
  return points[last][1];
}

/** Altitude naturelle du sol (m), hors pont, tunnel et trottoirs. */
export function terrainHeight(x: number, z: number): number {
  let y = 0;
  if (z < HILL.rows[HILL.rows.length - 1][0] && x < HILL.columns[HILL.columns.length - 1][0]) y += steps(HILL.rows, z) * steps(HILL.columns, x);
  for (const m of MOUNDS) {
    const r = Math.hypot(x - m.x, z - m.z) / m.radius;
    if (r >= 1) continue;
    const k = 1 - r * r;
    y += m.height * k * k;
  }
  return y;
}

/** Profil du tunnel du Canal (m, négatif). */
export function tunnelHeight(x: number): number {
  const down = smoothstep(TUNNEL.west[0], TUNNEL.west[1], x);
  const up = 1 - smoothstep(TUNNEL.east[0], TUNNEL.east[1], x);
  return -TUNNEL.depth * Math.min(down, up);
}

/** Bosse du pont du Canal (m). */
export function bridgeHeight(x: number): number {
  const s = Math.sin(Math.PI * clamp01((x - BRIDGE.from) / (BRIDGE.to - BRIDGE.from)));
  return BRIDGE.height * s * s;
}
