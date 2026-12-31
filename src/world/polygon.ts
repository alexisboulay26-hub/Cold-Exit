import earcut from 'earcut';

/** Polygones en plan : suites plates de x, z, dans le sens horaire vu du ciel. */

export function triangulate(points: readonly number[]): number[] {
  return earcut(points as number[], undefined, 2);
}

export function area(points: readonly number[]): number {
  let a = 0;
  const n = points.length;
  for (let i = 0; i < n; i += 2) {
    const j = (i + 2) % n;
    a += points[i] * points[j + 1] - points[j] * points[i + 1];
  }
  return a / 2;
}

export function centroid(points: readonly number[]): [number, number] {
  let a = 0;
  let x = 0;
  let z = 0;
  const n = points.length;
  const ox = points[0];
  const oz = points[1];
  for (let i = 0; i < n; i += 2) {
    const j = (i + 2) % n;
    const x0 = points[i] - ox;
    const z0 = points[i + 1] - oz;
    const x1 = points[j] - ox;
    const z1 = points[j + 1] - oz;
    const k = x0 * z1 - x1 * z0;
    a += k;
    x += (x0 + x1) * k;
    z += (z0 + z1) * k;
  }
  return Math.abs(a) < 1e-9 ? [ox, oz] : [ox + x / (3 * a), oz + z / (3 * a)];
}

export function contains(points: readonly number[], x: number, z: number): boolean {
  let inside = false;
  const n = points.length;
  for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
    const xi = points[i];
    const zi = points[i + 1];
    const xj = points[j];
    const zj = points[j + 1];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** Distance d'un point au bord du polygone. */
export function edgeDistance(points: readonly number[], x: number, z: number): number {
  let best = Infinity;
  const n = points.length;
  for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
    const ex = points[i] - points[j];
    const ez = points[i + 1] - points[j + 1];
    const t = Math.max(0, Math.min(1, ((x - points[j]) * ex + (z - points[j + 1]) * ez) / (ex * ex + ez * ez || 1)));
    best = Math.min(best, Math.hypot(points[j] + ex * t - x, points[j + 1] + ez * t - z));
  }
  return best;
}

export interface Bounds {
  minX: number;
  minZ: number;
  maxX: number;
  maxZ: number;
}

export function boundsOf(points: readonly number[]): Bounds {
  const b = { minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity };
  for (let i = 0; i < points.length; i += 2) {
    b.minX = Math.min(b.minX, points[i]);
    b.maxX = Math.max(b.maxX, points[i]);
    b.minZ = Math.min(b.minZ, points[i + 1]);
    b.maxZ = Math.max(b.maxZ, points[i + 1]);
  }
  return b;
}

export interface OwnedPoly {
  points: number[];
  owner: number[];
}

/** Marque des côtés créés par une coupe (murs mitoyens). */
export const CUT = -2;

/** Garde la partie où nx·x + nz·z ≤ c. */
export function clip(poly: OwnedPoly, nx: number, nz: number, c: number): OwnedPoly {
  const { points, owner } = poly;
  const n = owner.length;
  const out: OwnedPoly = { points: [], owner: [] };
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const x0 = points[i * 2];
    const z0 = points[i * 2 + 1];
    const x1 = points[j * 2];
    const z1 = points[j * 2 + 1];
    const d0 = nx * x0 + nz * z0 - c;
    const d1 = nx * x1 + nz * z1 - c;
    if (d0 <= 0) {
      out.points.push(x0, z0);
      out.owner.push(owner[i]);
      if (d1 > 0) {
        const t = d0 / (d0 - d1);
        out.points.push(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t);
        out.owner.push(CUT);
      }
    } else if (d1 <= 0) {
      const t = d0 / (d0 - d1);
      out.points.push(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t);
      out.owner.push(owner[i]);
    }
  }
  return dedupe(out);
}

/** Retire les points confondus. */
export function dedupe(poly: OwnedPoly, eps = 0.03): OwnedPoly {
  const out: OwnedPoly = { points: [], owner: [] };
  const n = poly.owner.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    if (Math.hypot(poly.points[i * 2] - poly.points[j * 2], poly.points[i * 2 + 1] - poly.points[j * 2 + 1]) < eps) continue;
    out.points.push(poly.points[i * 2], poly.points[i * 2 + 1]);
    out.owner.push(poly.owner[i]);
  }
  return out;
}

/** Retire les points alignés entre deux côtés de même appartenance. */
export function simplify(poly: OwnedPoly, tolerance = 0.06): OwnedPoly {
  let { points, owner } = poly;
  for (;;) {
    const n = owner.length;
    if (n <= 3) return { points, owner };
    let drop = -1;
    for (let i = 0; i < n; i++) {
      const p = (i + n - 1) % n;
      const q = (i + 1) % n;
      if (owner[p] !== owner[i]) continue;
      const dx = points[q * 2] - points[p * 2];
      const dz = points[q * 2 + 1] - points[p * 2 + 1];
      const l = Math.hypot(dx, dz) || 1;
      const d = Math.abs((points[i * 2] - points[p * 2]) * dz - (points[i * 2 + 1] - points[p * 2 + 1]) * dx) / l;
      if (d < tolerance) {
        drop = i;
        break;
      }
    }
    if (drop < 0) return { points, owner };
    points = points.filter((_, k) => k >> 1 !== drop);
    owner = owner.filter((_, k) => k !== drop);
  }
}

export interface Obb {
  x: number;
  z: number;
  /** Axe long, unitaire. */
  ux: number;
  uz: number;
  /** Demi-longueurs, longue puis courte. */
  long: number;
  short: number;
}

/** Boîte orientée d'aire minimale (parmi les directions des côtés). */
export function orientedBox(points: readonly number[]): Obb {
  let best: Obb | null = null;
  let bestArea = Infinity;
  const n = points.length;
  for (let i = 0; i < n; i += 2) {
    const j = (i + 2) % n;
    const dx = points[j] - points[i];
    const dz = points[j + 1] - points[i + 1];
    const l = Math.hypot(dx, dz);
    if (l < 0.5) continue;
    const ux = dx / l;
    const uz = dz / l;
    let a0 = Infinity;
    let a1 = -Infinity;
    let b0 = Infinity;
    let b1 = -Infinity;
    for (let k = 0; k < n; k += 2) {
      const a = points[k] * ux + points[k + 1] * uz;
      const b = -points[k] * uz + points[k + 1] * ux;
      a0 = Math.min(a0, a);
      a1 = Math.max(a1, a);
      b0 = Math.min(b0, b);
      b1 = Math.max(b1, b);
    }
    const s = (a1 - a0) * (b1 - b0);
    if (s < bestArea - 1e-6) {
      bestArea = s;
      const ca = (a0 + a1) / 2;
      const cb = (b0 + b1) / 2;
      const x = ca * ux - cb * uz;
      const z = ca * uz + cb * ux;
      const la = (a1 - a0) / 2;
      const lb = (b1 - b0) / 2;
      best = la >= lb ? { x, z, ux, uz, long: la, short: lb } : { x, z, ux: -uz, uz: ux, long: lb, short: la };
    }
  }
  return best ?? { x: points[0], z: points[1], ux: 1, uz: 0, long: 0, short: 0 };
}

export function convexHull(points: readonly number[]): number[] {
  const pts: [number, number][] = [];
  for (let i = 0; i < points.length; i += 2) pts.push([points[i], points[i + 1]]);
  pts.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const turn = (o: [number, number], a: [number, number], b: [number, number]): number => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: [number, number][]): [number, number][] => {
    const h: [number, number][] = [];
    for (const p of list) {
      while (h.length > 1 && turn(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop();
      h.push(p);
    }
    h.pop();
    return h;
  };
  return [...half(pts), ...half(pts.slice().reverse())].flat();
}

/**
 * Rétrécit un polygone convexe de `d` mètres. Si un côté disparaît, la distance est réduite.
 * Renvoie les points, dans le même ordre, et la distance réellement appliquée.
 */
export function inset(points: readonly number[], d: number): { points: number[]; d: number } {
  const n = points.length / 2;
  const attempt = (dist: number): number[] | null => {
    const out: number[] = [];
    const line = (i: number): [number, number, number, number] => {
      const j = (i + 1) % n;
      const dx = points[j * 2] - points[i * 2];
      const dz = points[j * 2 + 1] - points[i * 2 + 1];
      const l = Math.hypot(dx, dz) || 1;
      // Sens horaire vu du ciel : l'intérieur est à droite, soit (-dz, dx).
      return [points[i * 2] - (dz / l) * dist, points[i * 2 + 1] + (dx / l) * dist, dx / l, dz / l];
    };
    for (let i = 0; i < n; i++) {
      const a = line((i + n - 1) % n);
      const b = line(i);
      const det = a[2] * b[3] - a[3] * b[2];
      if (Math.abs(det) < 1e-4) out.push(b[0], b[1]);
      else {
        const t = ((b[0] - a[0]) * b[3] - (b[1] - a[1]) * b[2]) / det;
        out.push(a[0] + a[2] * t, a[1] + a[3] * t);
      }
    }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const dx = points[j * 2] - points[i * 2];
      const dz = points[j * 2 + 1] - points[i * 2 + 1];
      if ((out[j * 2] - out[i * 2]) * dx + (out[j * 2 + 1] - out[i * 2 + 1]) * dz < 0) return null;
    }
    return out;
  };
  let dist = d;
  for (let i = 0; i < 14; i++) {
    const r = attempt(dist);
    if (r) return { points: r, d: dist };
    dist *= 0.82;
  }
  return { points: points.slice(), d: 0 };
}

/** Découpe un polygone en cellules d'une grille, pour épouser un relief. */
export function gridCells(points: readonly number[], size: number): number[][] {
  const b = boundsOf(points);
  const nx = Math.ceil((b.maxX - b.minX) / size);
  const nz = Math.ceil((b.maxZ - b.minZ) / size);
  if (nx <= 1 && nz <= 1) return [points.slice()];
  const out: number[][] = [];
  const full: OwnedPoly = { points: points.slice(), owner: new Array(points.length / 2).fill(0) };
  for (let i = 0; i < nx; i++) {
    const x0 = b.minX + ((b.maxX - b.minX) * i) / nx;
    const x1 = b.minX + ((b.maxX - b.minX) * (i + 1)) / nx;
    const strip = clip(clip(full, -1, 0, -x0), 1, 0, x1);
    if (strip.owner.length < 3) continue;
    for (let j = 0; j < nz; j++) {
      const z0 = b.minZ + ((b.maxZ - b.minZ) * j) / nz;
      const z1 = b.minZ + ((b.maxZ - b.minZ) * (j + 1)) / nz;
      const cell = clip(clip(strip, 0, -1, -z0), 0, 1, z1);
      if (cell.owner.length >= 3 && Math.abs(area(cell.points)) > 0.02) out.push(cell.points);
    }
  }
  return out;
}

/** Vrai si deux polygones convexes se touchent (axes séparateurs), avec une marge. */
export function convexOverlap(a: readonly number[], b: readonly number[], margin = 0): boolean {
  for (const [p, q] of [[a, b], [b, a]] as const) {
    for (let i = 0; i < p.length; i += 2) {
      const j = (i + 2) % p.length;
      const nx = -(p[j + 1] - p[i + 1]);
      const nz = p[j] - p[i];
      const l = Math.hypot(nx, nz);
      if (l < 1e-6) continue;
      let p0 = Infinity;
      let p1 = -Infinity;
      let q0 = Infinity;
      let q1 = -Infinity;
      for (let k = 0; k < p.length; k += 2) {
        const v = (p[k] * nx + p[k + 1] * nz) / l;
        p0 = Math.min(p0, v);
        p1 = Math.max(p1, v);
      }
      for (let k = 0; k < q.length; k += 2) {
        const v = (q[k] * nx + q[k + 1] * nz) / l;
        q0 = Math.min(q0, v);
        q1 = Math.max(q1, v);
      }
      if (p1 + margin <= q0 || q1 + margin <= p0) return false;
    }
  }
  return true;
}

/** Rectangle orienté : centre, axe (unitaire), demi-longueur le long de l'axe, demi-largeur. */
export function rectangle(x: number, z: number, ux: number, uz: number, along: number, across: number): number[] {
  const p = (a: number, b: number): [number, number] => [x + ux * a - uz * b, z + uz * a + ux * b];
  return [...p(-along, -across), ...p(along, -across), ...p(along, across), ...p(-along, across)];
}

/** Emprise à laisser libre : ses points, puis ses demi-plans (normale vers l'extérieur, distance). */
export interface Hole {
  points: number[];
  planes: [number, number, number][];
}

/** Retire d'un polygone l'emprise des planques et des cours : il reste les morceaux autour. */
export function cutOut(poly: OwnedPoly, holes: readonly Hole[]): OwnedPoly[] {
  let parts = [poly];
  for (const h of holes) {
    parts = parts.flatMap((p) => {
      if (p.owner.length < 3 || !convexOverlap(h.points, p.points)) return [p];
      const out: OwnedPoly[] = [];
      let rest = p;
      for (const [nx, nz, k] of h.planes) {
        out.push(clip(rest, -nx, -nz, -k));
        rest = clip(rest, nx, nz, k);
      }
      return out;
    });
  }
  return parts;
}
