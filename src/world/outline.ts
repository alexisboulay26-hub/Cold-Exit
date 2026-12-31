import { TAU } from '../core/math';
import type { Arm, RoadEdge, RoadGraph } from './graph';

/** Ligne d'un angle de rue : distances au nœud où elle quitte chaque bras, et points intermédiaires. */
export interface CornerLine {
  ta: number;
  tb: number;
  /** Suite de x, z, du bras A vers le bras B. */
  points: number[];
}

/** Angle entre deux bras voisins d'un nœud, dans le sens horaire vu du ciel. */
export interface Corner {
  node: number;
  a: Arm;
  b: Arm;
  curb: CornerLine;
  /** Limite du trottoir côté bâtiments. */
  inner: CornerLine;
}

/** Côté de rue longé par un îlot, dans le sens du parcours. */
export interface FaceSide {
  arm: Arm;
  edge: RoadEdge;
  /** 1 : à gauche de l'axe a → b, -1 : à droite. */
  side: 1 | -1;
  sidewalk: number;
  startCorner: Corner;
  endCorner: Corner;
}

export interface Poly {
  /** Suite de x, z. */
  points: number[];
  /** Pour chaque segment, indice du côté de rue longé, ou -1 dans un angle. */
  owner: number[];
}

export interface Face {
  id: number;
  sides: FaceSide[];
  curb: Poly;
  inner: Poly;
  /** Pourtour de la ville, et non un îlot. */
  outer: boolean;
  area: number;
  x: number;
  z: number;
}

export interface Outline {
  corners: Corner[];
  faces: Face[];
  /** Angle qui suit chaque bras (côté droit en partant du nœud), par nœud puis par rang. */
  cornerAfter: Map<Arm, Corner>;
  cornerBefore: Map<Arm, Corner>;
  /** Distance entre le nœud et le début du ruban de chaussée, par bras. */
  cut: Map<Arm, number>;
}

const ARC_STEPS = 5;
const THROUGH = 0.36;
const TAPER = 6;

/** Normales (vers la gauche) aux points de l'axe, corrigées dans les virages. */
const normalCache = new WeakMap<RoadEdge, Float64Array>();
function normalsOf(e: RoadEdge): Float64Array {
  const known = normalCache.get(e);
  if (known) return known;
  const n = e.xs.length;
  const out = new Float64Array(n * 2);
  for (let i = 0; i < n; i++) {
    const p = Math.max(0, i - 1);
    const q = Math.min(n - 1, i + 1);
    const m = (j: number, k: number): [number, number] => {
      const dx = e.xs[k] - e.xs[j];
      const dz = e.zs[k] - e.zs[j];
      const l = Math.hypot(dx, dz) || 1;
      return [dz / l, -dx / l];
    };
    const [ax, az] = p < i ? m(p, i) : m(i, q);
    const [bx, bz] = q > i ? m(i, q) : m(p, i);
    const l2 = ((ax + bx) ** 2 + (az + bz) ** 2) / 2;
    out[i * 2] = (ax + bx) / l2;
    out[i * 2 + 1] = (az + bz) / l2;
  }
  normalCache.set(e, out);
  return out;
}

/** Point décalé de l'axe : `s` depuis le nœud `a`, `d` vers la gauche. */
export function offsetAt(e: RoadEdge, s: number, d: number, out: { x: number; z: number }): { x: number; z: number } {
  const n = normalsOf(e);
  let i = 1;
  while (i < e.ss.length - 1 && e.ss[i] < s) i++;
  const t = (s - e.ss[i - 1]) / (e.ss[i] - e.ss[i - 1]);
  const x0 = e.xs[i - 1] + n[i * 2 - 2] * d;
  const z0 = e.zs[i - 1] + n[i * 2 - 1] * d;
  const x1 = e.xs[i] + n[i * 2] * d;
  const z1 = e.zs[i] + n[i * 2 + 1] * d;
  out.x = x0 + (x1 - x0) * t;
  out.z = z0 + (z1 - z0) * t;
  return out;
}

const tmp = { x: 0, z: 0 };

/** Point vu depuis un nœud : `t` le long du bras, `right` vers sa droite. */
export function armPoint(e: RoadEdge, arm: Arm, t: number, right: number, out: { x: number; z: number }): { x: number; z: number } {
  return arm.dir > 0 ? offsetAt(e, t, -right, out) : offsetAt(e, e.length - t, right, out);
}

function cornerLine(g: RoadGraph, node: number, a: Arm, b: Arm, oa: number, ob: number, radius: number, steps: number): CornerLine {
  const n = g.nodes[node];
  const ea = g.edges[a.edge];
  const eb = g.edges[b.edge];
  const points: number[] = [];
  const add = (x: number, z: number): void => void points.push(x, z);
  // Tête de tunnel ou couture : on s'arrête net au nœud.
  if (a === b) {
    const back = Math.max(0, oa - ea.half);
    for (const side of [oa, -oa]) {
      armPoint(ea, a, -back, side, tmp);
      add(tmp.x, tmp.z);
    }
    return { ta: 0, tb: 0, points };
  }
  if (n.planar.length === 2 && (ea.type === 'seam' || eb.type === 'seam')) {
    const [road, arm, off, sign] = ea.type === 'seam' ? [eb, b, ob, -1] : [ea, a, oa, 1];
    const back = Math.max(0, off - road.half);
    armPoint(road, arm, -back, off * sign, tmp);
    add(tmp.x, tmp.z);
    return { ta: ea.type === 'seam' ? back : 0, tb: eb.type === 'seam' ? back : 0, points };
  }
  let theta = b.angle - a.angle;
  if (theta <= 1e-9) theta += TAU;
  const sin = Math.sin(theta);
  const cos = Math.cos(theta);
  const line = (arm: Arm, t: number, right: number): [number, number] => [n.x + arm.dx * t - arm.dz * right, n.z + arm.dz * t + arm.dx * right];
  if (Math.abs(theta - Math.PI) < THROUGH) {
    if (Math.abs(oa - ob) < 0.05) {
      const t = oa / Math.tan(theta / 2);
      const [x, z] = line(a, t, oa);
      add(x, z);
      return { ta: t, tb: t, points };
    }
    return { ta: TAPER, tb: TAPER, points };
  }
  const t = (ob + oa * cos) / sin;
  const u = (oa + ob * cos) / sin;
  const [ix, iz] = line(a, t, oa);
  if (radius <= 0.01) {
    add(ix, iz);
    return { ta: t, tb: u, points };
  }
  const reach = Math.min(Math.abs(radius / Math.tan(theta / 2)), radius * 2.4);
  const ta = t + reach;
  const tb = u + reach;
  const [ax, az] = line(a, ta, oa);
  const [bx, bz] = line(b, tb, -ob);
  for (let i = 1; i < steps; i++) {
    const k = i / steps;
    const p = (1 - k) * (1 - k);
    const q = 2 * k * (1 - k);
    const r = k * k;
    add(p * ax + q * ix + r * bx, p * az + q * iz + r * bz);
  }
  return { ta, tb, points };
}

/** Parcourt un côté de rue entre deux distances, en gardant les points intermédiaires de l'axe. */
export function sidePoints(e: RoadEdge, arm: Arm, right: number, from: number, to: number, out: number[]): void {
  const push = (t: number): void => {
    armPoint(e, arm, t, right, tmp);
    out.push(tmp.x, tmp.z);
  };
  push(from);
  const n = e.ss.length;
  for (let i = 1; i < n - 1; i++) {
    const t = arm.dir > 0 ? e.ss[i] : e.length - e.ss[n - 1 - i];
    if (t > from + 0.4 && t < to - 0.4) push(t);
  }
  push(to);
}

export function polygonArea(points: readonly number[]): number {
  let a = 0;
  const n = points.length;
  for (let i = 0; i < n; i += 2) {
    const j = (i + 2) % n;
    a += points[i] * points[j + 1] - points[j] * points[i + 1];
  }
  return a / 2;
}

/** Segments consécutifs examinés pour une petite boucle : l'angle d'une allée et d'une rue courbe. */
const KNOT = 4;

/** Coupe les petites boucles qu'un angle dessine quand la rue tourne juste à cet endroit. */
function untangle(poly: Poly): Poly {
  const { points, owner } = poly;
  for (let i = 0; i < owner.length; i++) {
    const n = owner.length;
    if (n < 8) break;
    const at = (k: number): [number, number] => [points[(k % n) * 2], points[(k % n) * 2 + 1]];
    for (let k = KNOT; k >= 2; k--) {
      const j = i + k;
      const [ax, az] = at(i);
      const [bx, bz] = at(i + 1);
      const [cx, cz] = at(j);
      const [dx, dz] = at(j + 1);
      const den = (bx - ax) * (dz - cz) - (bz - az) * (dx - cx);
      if (Math.abs(den) < 1e-9) continue;
      const t = ((cx - ax) * (dz - cz) - (cz - az) * (dx - cx)) / den;
      const u = ((cx - ax) * (bz - az) - (cz - az) * (bx - ax)) / den;
      if (t <= 0 || t >= 1 || u <= 0 || u >= 1) continue;
      // Le croisement remplace tous les points de la boucle.
      const last = owner[j % n];
      const gone = Array.from({ length: k }, (_, q) => (i + 1 + q) % n).sort((p, q) => q - p);
      const spot = (i + 1) % n;
      points[spot * 2] = ax + (bx - ax) * t;
      points[spot * 2 + 1] = az + (bz - az) * t;
      owner[spot] = last;
      for (const q of gone) {
        if (q === spot) continue;
        points.splice(q * 2, 2);
        owner.splice(q, 1);
      }
      break;
    }
  }
  return poly;
}

/** Découpe la ville : angles de rue, îlots, pourtour. */
export function buildOutline(g: RoadGraph): Outline {
  const outerSide = new Set<string>();
  const key = (arm: Arm): string => `${arm.edge}:${arm.dir}`;
  const reverse = (arm: Arm): { node: number; index: number } => {
    const e = g.edges[arm.edge];
    const node = arm.dir > 0 ? e.b : e.a;
    const index = g.nodes[node].planar.findIndex((r) => r.edge === arm.edge && r.dir === -arm.dir);
    return { node, index };
  };

  // 1. Topologie : on longe chaque rue en gardant l'îlot à droite.
  const loops: { node: number; arm: Arm }[][] = [];
  const seen = new Set<string>();
  for (const n of g.nodes) {
    for (const start of n.planar) {
      if (seen.has(key(start))) continue;
      const loop: { node: number; arm: Arm }[] = [];
      let node = n.id;
      let arm = start;
      while (!seen.has(key(arm))) {
        seen.add(key(arm));
        loop.push({ node, arm });
        const back = reverse(arm);
        const arms = g.nodes[back.node].planar;
        node = back.node;
        arm = arms[(back.index + arms.length - 1) % arms.length];
      }
      loops.push(loop);
    }
  }
  const outerLoops = loops.map((loop) => {
    const pts: number[] = [];
    for (const { arm } of loop) sidePoints(g.edges[arm.edge], arm, 0, 0, g.edges[arm.edge].length, pts);
    const outer = polygonArea(pts) < 0;
    if (outer) for (const { arm } of loop) outerSide.add(key(arm));
    return outer;
  });

  // 2. Angles : bord de chaussée et limite de trottoir.
  const sidewalkOf = (arm: Arm, right: boolean): number => {
    const e = g.edges[arm.edge];
    const k = right ? key(arm) : `${arm.edge}:${-arm.dir}`;
    return outerSide.has(k) ? e.borderWidth : e.sidewalk;
  };
  const corners: Corner[] = [];
  const cornerAfter = new Map<Arm, Corner>();
  const cornerBefore = new Map<Arm, Corner>();
  for (const n of g.nodes) {
    n.planar.forEach((a, i) => {
      const b = n.planar[(i + 1) % n.planar.length];
      const ea = g.edges[a.edge];
      const eb = g.edges[b.edge];
      const radius = Math.min(ea.corner, eb.corner);
      const sa = sidewalkOf(a, true);
      const sb = sidewalkOf(b, false);
      const corner: Corner = {
        node: n.id,
        a,
        b,
        curb: cornerLine(g, n.id, a, b, ea.half, eb.half, radius, ARC_STEPS),
        inner: cornerLine(g, n.id, a, b, ea.half + sa, eb.half + sb, sa > 0 && sb > 0 ? Math.min(2.2, radius * 0.5) : 0, 2),
      };
      corners.push(corner);
      cornerAfter.set(a, corner);
      cornerBefore.set(b, corner);
    });
  }

  // 3. Rubans de chaussée : ils commencent après les deux angles.
  const cut = new Map<Arm, number>();
  for (const n of g.nodes) {
    for (const arm of n.planar) {
      const after = (cornerAfter.get(arm) as Corner).curb.ta;
      const before = (cornerBefore.get(arm) as Corner).curb.tb;
      cut.set(arm, Math.max(after, before, 0) + 0.3);
    }
  }

  // 4. Polygones des îlots.
  const faces = loops.map((loop, id): Face => {
    const sides = loop.map(({ arm }): FaceSide => {
      const back = reverse(arm);
      return {
        arm,
        edge: g.edges[arm.edge],
        side: arm.dir > 0 ? -1 : 1,
        sidewalk: sidewalkOf(arm, true),
        startCorner: cornerAfter.get(arm) as Corner,
        endCorner: cornerBefore.get(g.nodes[back.node].planar[back.index]) as Corner,
      };
    });
    const build = (line: 'curb' | 'inner'): Poly => {
      const points: number[] = [];
      const owner: number[] = [];
      sides.forEach((s, i) => {
        const offset = s.edge.half + (line === 'inner' ? s.sidewalk : 0);
        const run: number[] = [];
        sidePoints(s.edge, s.arm, offset, s.startCorner[line].ta, s.edge.length - s.endCorner[line].tb, run);
        const tail = s.endCorner[line].points;
        for (let k = 0; k < run.length; k += 2) {
          points.push(run[k], run[k + 1]);
          owner.push(k + 2 < run.length ? i : -1);
        }
        for (let k = tail.length - 2; k >= 0; k -= 2) {
          points.push(tail[k], tail[k + 1]);
          owner.push(-1);
        }
      });
      // Points confondus : on les retire, sinon la triangulation produit des éclats.
      const cp: number[] = [];
      const co: number[] = [];
      for (let k = 0; k < owner.length; k++) {
        const j = (k + 1) % owner.length;
        if (Math.hypot(points[k * 2] - points[j * 2], points[k * 2 + 1] - points[j * 2 + 1]) < 0.02) continue;
        cp.push(points[k * 2], points[k * 2 + 1]);
        co.push(owner[k]);
      }
      return untangle({ points: cp, owner: co });
    };
    const curb = build('curb');
    const inner = build('inner');
    const area = polygonArea(curb.points);
    let x = 0;
    let z = 0;
    for (let k = 0; k < inner.points.length; k += 2) {
      x += inner.points[k];
      z += inner.points[k + 1];
    }
    const m = inner.points.length / 2;
    return { id, sides, curb, inner, outer: outerLoops[id], area, x: x / m, z: z / m };
  });
  return { corners, faces, cornerAfter, cornerBefore, cut };
}
