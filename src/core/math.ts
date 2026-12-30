/** Petites fonctions numériques partagées. Aucune n'alloue de mémoire. */

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Quat {
  x: number;
  y: number;
  z: number;
  w: number;
}

export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;
export const KMH = 1 / 3.6;

export const vec3 = (x = 0, y = 0, z = 0): Vec3 => ({ x, y, z });
export const quat = (x = 0, y = 0, z = 0, w = 1): Quat => ({ x, y, z, w });

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Position de `v` entre `a` et `b`, bornée à 0..1. */
export function invLerp(a: number, b: number, v: number): number {
  return a === b ? 0 : clamp01((v - a) / (b - a));
}

export function smoothstep(a: number, b: number, v: number): number {
  const t = invLerp(a, b, v);
  return t * t * (3 - 2 * t);
}

/** Rapproche `current` de `target` de façon exponentielle, indépendamment du pas de temps. */
export function damp(current: number, target: number, rate: number, dt: number): number {
  return target + (current - target) * Math.exp(-rate * dt);
}

/** Rapproche `current` de `target` d'au plus `maxDelta`. */
export function approach(current: number, target: number, maxDelta: number): number {
  const d = target - current;
  return Math.abs(d) <= maxDelta ? target : current + Math.sign(d) * maxDelta;
}

/** Ramène un angle dans ]-π, π]. */
export function wrapAngle(a: number): number {
  let r = a % TAU;
  if (r > Math.PI) r -= TAU;
  else if (r <= -Math.PI) r += TAU;
  return r;
}

/** Interpole une courbe donnée par des points [x, y] triés en x. */
export function sampleCurve(points: readonly (readonly [number, number])[], x: number): number {
  const n = points.length;
  if (x <= points[0][0]) return points[0][1];
  if (x >= points[n - 1][0]) return points[n - 1][1];
  for (let i = 1; i < n; i++) {
    if (x <= points[i][0]) {
      const [x0, y0] = points[i - 1];
      const [x1, y1] = points[i];
      return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
    }
  }
  return points[n - 1][1];
}

export function dist2d(ax: number, az: number, bx: number, bz: number): number {
  return Math.hypot(ax - bx, az - bz);
}

/** Fait tourner `v` par le quaternion `q` et écrit dans `out`. */
export function rotateByQuat(q: Quat, vx: number, vy: number, vz: number, out: Vec3): Vec3 {
  const tx = 2 * (q.y * vz - q.z * vy);
  const ty = 2 * (q.z * vx - q.x * vz);
  const tz = 2 * (q.x * vy - q.y * vx);
  out.x = vx + q.w * tx + (q.y * tz - q.z * ty);
  out.y = vy + q.w * ty + (q.z * tx - q.x * tz);
  out.z = vz + q.w * tz + (q.x * ty - q.y * tx);
  return out;
}

/** Rotation inverse : passe un vecteur du monde vers le repère local de `q`. */
export function unrotateByQuat(q: Quat, vx: number, vy: number, vz: number, out: Vec3): Vec3 {
  const x = -q.x;
  const y = -q.y;
  const z = -q.z;
  const tx = 2 * (y * vz - z * vy);
  const ty = 2 * (z * vx - x * vz);
  const tz = 2 * (x * vy - y * vx);
  out.x = vx + q.w * tx + (y * tz - z * ty);
  out.y = vy + q.w * ty + (z * tx - x * tz);
  out.z = vz + q.w * tz + (x * ty - y * tx);
  return out;
}

/** Quaternion d'une rotation autour de l'axe vertical. */
export function yawQuat(yaw: number, out: Quat = quat()): Quat {
  out.x = 0;
  out.y = Math.sin(yaw / 2);
  out.z = 0;
  out.w = Math.cos(yaw / 2);
  return out;
}

/** Cap d'un quaternion : 0 regarde vers +z, positif vers +x (la gauche du véhicule). */
export function yawOf(q: Quat): number {
  return Math.atan2(2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y));
}

/** Interpolation sphérique normalisée, par le plus court chemin. */
export function nlerpQuat(a: Quat, b: Quat, t: number, out: Quat): Quat {
  const dot = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w;
  const s = dot < 0 ? -1 : 1;
  const x = a.x + (b.x * s - a.x) * t;
  const y = a.y + (b.y * s - a.y) * t;
  const z = a.z + (b.z * s - a.z) * t;
  const w = a.w + (b.w * s - a.w) * t;
  const inv = 1 / (Math.hypot(x, y, z, w) || 1);
  out.x = x * inv;
  out.y = y * inv;
  out.z = z * inv;
  out.w = w * inv;
  return out;
}

/** Distance d'un point à un segment, en plan. Renvoie aussi la position 0..1 dans `out.t`. */
export function pointSegment2d(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  out: { d: number; t: number },
): { d: number; t: number } {
  const dx = bx - ax;
  const dz = bz - az;
  const l2 = dx * dx + dz * dz;
  const t = l2 > 0 ? clamp01(((px - ax) * dx + (pz - az) * dz) / l2) : 0;
  out.t = t;
  out.d = Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
  return out;
}
