import type { BlockKind } from '../config/blocks';
import { CITY } from '../config/city';
import { GROUND_TINTS } from '../config/facades';
import type { SurfaceId } from '../config/surfaces';
import { zoneOf, type CityBuilder } from './build';
import type { Arm, RoadEdge, RoadNode } from './graph';
import { CROSS_END, CROSS_START, LAYER, ROAD_KIND, type SurfaceMesh } from './mesh';
import { armPoint, sidePoints, type Corner, type Face } from './outline';
import { cutOut, dedupe, gridCells } from './polygon';
import { bridgeHeight, terrainHeight, tunnelHeight } from './terrain';

type HeightFn = (x: number, z: number) => number;

/** Altitude de la chaussée selon l'ouvrage. */
export function roadHeight(e: RoadEdge): HeightFn {
  if (e.type === 'bridge') return (x) => bridgeHeight(x);
  if (e.type === 'trench' || e.type === 'tunnel') return (x) => tunnelHeight(x);
  return terrainHeight;
}

/** Normale d'un sol donné par sa fonction d'altitude. */
export function normalFrom(h: HeightFn): (x: number, z: number) => [number, number, number] {
  return (x, z) => {
    const e = 0.7;
    const dx = (h(x + e, z) - h(x - e, z)) / (2 * e);
    const dz = (h(x, z + e) - h(x, z - e)) / (2 * e);
    const l = Math.hypot(dx, 1, dz);
    return [-dx / l, 1 / l, -dz / l];
  };
}
export const terrainNormal = normalFrom(terrainHeight);

const tmp = { x: 0, z: 0 };
const CURB_STONE = 0.26;

const SURFACE_LOOK: Record<SurfaceId, { layer: number; tint: number }> = {
  asphalt: { layer: LAYER.asphalt, tint: GROUND_TINTS.asphalt[0] },
  cobble: { layer: LAYER.cobble, tint: GROUND_TINTS.cobble },
  sidewalk: { layer: LAYER.pavers, tint: GROUND_TINTS.pavers.business },
  grass: { layer: LAYER.grass, tint: GROUND_TINTS.grass },
  dirt: { layer: LAYER.dirt, tint: GROUND_TINTS.dirt },
  metal: { layer: LAYER.corrugated, tint: 0x8a8f90 },
  wood: { layer: LAYER.planks, tint: GROUND_TINTS.planks },
  sand: { layer: LAYER.sand, tint: GROUND_TINTS.sand },
};

function lookOf(e: RoadEdge): { layer: number; tint: number } {
  if (e.type === 'tunnel' || e.type === 'trench') return { layer: LAYER.asphalt, tint: GROUND_TINTS.asphaltTunnel };
  if (e.surface === 'asphalt') {
    // Chaque rue a son enrobé, plus ou moins vieilli.
    let h = 0;
    for (let i = 0; i < e.name.length; i++) h = (h * 31 + e.name.charCodeAt(i)) >>> 0;
    return { layer: LAYER.asphalt, tint: GROUND_TINTS.asphalt[h % GROUND_TINTS.asphalt.length] };
  }
  return SURFACE_LOOK[e.surface];
}

function kindOfRoad(e: RoadEdge): number {
  switch (e.type) {
    case 'boulevard':
    case 'bridge':
      return ROAD_KIND.boulevard;
    case 'street':
      return ROAD_KIND.street;
    case 'lane':
      return ROAD_KIND.lane;
    case 'old':
    case 'alley':
      return ROAD_KIND.old;
    case 'trench':
    case 'tunnel':
      return ROAD_KIND.tunnel;
    default:
      return e.surface === 'dirt' ? ROAD_KIND.dirt : ROAD_KIND.none;
  }
}

/** Passage piéton à ce bout de rue ? */
function hasCrosswalk(n: RoadNode, e: RoadEdge): boolean {
  return n.crossing && (e.type === 'boulevard' || e.type === 'street' || e.type === 'lane');
}

function stations(e: RoadEdge, arm: Arm, from: number, to: number): number[] {
  const out = [from];
  const n = e.ss.length;
  for (let i = 1; i < n - 1; i++) {
    const t = arm.dir > 0 ? e.ss[i] : e.length - e.ss[n - 1 - i];
    if (t > from + 0.4 && t < to - 0.4) out.push(t);
  }
  out.push(to);
  return out;
}

/** Ruban de chaussée d'une rue, entre ses deux carrefours. */
function ribbon(c: CityBuilder, e: RoadEdge): void {
  const g = c.graph;
  const arm = g.nodes[e.a].arms.find((r) => r.edge === e.id && r.dir === 1) as Arm;
  const back = g.nodes[e.b].arms.find((r) => r.edge === e.id && r.dir === -1) as Arm;
  // Le tunnel couvert va d'une tête à l'autre ; les rampes se raccordent aux têtes sans carrefour.
  const portal = (n: number): boolean => g.nodes[n].key === 'tw' || g.nodes[n].key === 'te';
  const from = portal(e.a) ? 0 : (c.outline.cut.get(arm) as number);
  const to = e.length - (portal(e.b) ? 0 : (c.outline.cut.get(back) as number));
  const h = roadHeight(e);
  const normal = normalFrom(h);
  const look = lookOf(e);
  let kind = kindOfRoad(e);
  if (hasCrosswalk(g.nodes[e.a], e)) kind += CROSS_START;
  if (hasCrosswalk(g.nodes[e.b], e)) kind += CROSS_END;
  const mid = e.xs.length >> 1;
  const mesh = c.sector(e.xs[mid], e.zs[mid]).ground;
  const start = mesh.indices.length;
  const length = to - from;
  let prev: [number, number] | null = null;
  for (const t of stations(e, arm, from, to)) {
    const row: number[] = [];
    for (const right of [-e.half, e.half]) {
      armPoint(e, arm, t, right, tmp);
      const n = normal(tmp.x, tmp.z);
      const i = mesh.vertex(tmp.x, h(tmp.x, tmp.z), tmp.z, n[0], n[1], n[2], tmp.x, tmp.z, look.tint, look.layer);
      mesh.road(i, right, t - from, length, kind);
      row.push(i);
    }
    if (prev) {
      mesh.orientedUp(prev[0], prev[1], row[1]);
      mesh.orientedUp(prev[0], row[1], row[0]);
    }
    prev = [row[0], row[1]];
  }
  c.drivable(mesh, start, e.surface);
}

/** Surface d'un carrefour, entre les rubans et les angles. */
function junction(c: CityBuilder, n: RoadNode): void {
  const g = c.graph;
  if (n.planar.length === 0 || n.key === 'tw' || n.key === 'te') return;
  const pts: number[] = [];
  const add = (x: number, z: number): void => void pts.push(x, z);
  // Le carrefour prend le revêtement de sa plus grande rue.
  const roads = n.planar.map((r) => g.edges[r.edge]).filter((e) => e.type !== 'seam');
  const widest = roads.reduce((p, q) => (q.half - (q.type === 'path' ? 3 : 0) > p.half - (p.type === 'path' ? 3 : 0) ? q : p));
  for (const arm of n.planar) {
    const e = g.edges[arm.edge];
    if (e.type === 'seam') {
      // La couture n'a pas de chaussée : on ferme simplement le bord.
      const after = c.outline.cornerAfter.get(arm) as Corner;
      for (let i = 0; i < after.curb.points.length; i += 2) add(after.curb.points[i], after.curb.points[i + 1]);
      continue;
    }
    const cut = c.outline.cut.get(arm) as number;
    const before = c.outline.cornerBefore.get(arm) as Corner;
    const after = c.outline.cornerAfter.get(arm) as Corner;
    const run: number[] = [];
    if (before.curb.tb < cut - 0.05) sidePoints(e, arm, -e.half, before.curb.tb, cut, run);
    else {
      armPoint(e, arm, cut, -e.half, tmp);
      run.push(tmp.x, tmp.z);
    }
    pts.push(...run);
    const down: number[] = [];
    if (after.curb.ta < cut - 0.05) sidePoints(e, arm, e.half, after.curb.ta, cut, down);
    else {
      armPoint(e, arm, cut, e.half, tmp);
      down.push(tmp.x, tmp.z);
    }
    for (let i = down.length - 2; i >= 0; i -= 2) add(down[i], down[i + 1]);
    for (let i = 0; i < after.curb.points.length; i += 2) add(after.curb.points[i], after.curb.points[i + 1]);
  }
  const clean = dedupe({ points: pts, owner: new Array(pts.length / 2).fill(0) }).points;
  if (clean.length < 6) return;
  const mesh = c.sector(n.x, n.z).ground;
  const start = mesh.indices.length;
  const look = lookOf(widest);
  mesh.polygon(clean, terrainHeight, terrainNormal, look.tint, look.layer);
  c.drivable(mesh, start, widest.surface);
}

/** Décale une ligne brisée vers sa droite. */
function shift(points: readonly number[], d: number): number[] {
  const n = points.length / 2;
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1);
    const b = Math.min(n - 1, i + 1);
    let nx = 0;
    let nz = 0;
    for (const [p, q] of [[a, i], [i, b]]) {
      if (p === q) continue;
      const dx = points[q * 2] - points[p * 2];
      const dz = points[q * 2 + 1] - points[p * 2 + 1];
      const l = Math.hypot(dx, dz) || 1;
      nx -= dz / l;
      nz += dx / l;
    }
    const l2 = (nx * nx + nz * nz) / 2 || 1;
    const k = n > 2 && i > 0 && i < n - 1 ? 1 / l2 : 1 / Math.sqrt(l2 * 2);
    out.push(points[i * 2] + nx * k * d, points[i * 2 + 1] + nz * k * d);
  }
  return out;
}

/** Bordure de granit : face verticale côté chaussée, puis dessus. Le trottoir est à droite du trajet. */
function curbStone(mesh: SurfaceMesh, line: readonly number[], h: HeightFn, normal: (x: number, z: number) => readonly [number, number, number]): number[] {
  const back = shift(line, CURB_STONE);
  const n = line.length / 2;
  const up = CITY.curb;
  let run = 0;
  let prev: number[] | null = null;
  for (let i = 0; i < n; i++) {
    const x = line[i * 2];
    const z = line[i * 2 + 1];
    const bx = back[i * 2];
    const bz = back[i * 2 + 1];
    if (i) run += Math.hypot(x - line[i * 2 - 2], z - line[i * 2 - 1]);
    // Normale de la face verticale : vers la chaussée.
    const l = Math.hypot(x - bx, z - bz) || 1;
    const nx = (x - bx) / l;
    const nz = (z - bz) / l;
    const y = h(x, z);
    const m = normal(x, z);
    const row = [
      mesh.vertex(x, y - 0.02, z, nx, 0, nz, run, 0, GROUND_TINTS.curb, LAYER.concrete),
      mesh.vertex(x, y + up, z, nx, 0, nz, run, up, GROUND_TINTS.curb, LAYER.concrete),
      mesh.vertex(x, y + up, z, m[0], m[1], m[2], run, up, GROUND_TINTS.curb, LAYER.concrete),
      mesh.vertex(bx, h(bx, bz) + up, bz, m[0], m[1], m[2], run, up + CURB_STONE, GROUND_TINTS.curb, LAYER.concrete),
    ];
    if (prev) {
      // La chaussée est à gauche : la face se lit de droite à gauche dans le sens du trajet.
      mesh.quad(row[0], prev[0], prev[1], row[1]);
      mesh.orientedUp(prev[2], prev[3], row[3]);
      mesh.orientedUp(prev[2], row[3], row[2]);
    }
    prev = row;
  }
  return back;
}

/** Petite marche verticale entre un sol d'îlot et une allée sans trottoir. */
function skirt(mesh: SurfaceMesh, line: readonly number[], h: HeightFn, towardLeft: boolean): void {
  for (let i = 0; i + 3 < line.length; i += 2) {
    const [ax, az, bx, bz] = [line[i], line[i + 1], line[i + 2], line[i + 3]];
    const ya = h(ax, az);
    const yb = h(bx, bz);
    if (towardLeft) mesh.wall(bx, bz, ax, az, yb - 0.02, ya - 0.02, yb + CITY.curb, ya + CITY.curb, GROUND_TINTS.curb, LAYER.concrete);
    else mesh.wall(ax, az, bx, bz, ya - 0.02, yb - 0.02, ya + CITY.curb, yb + CITY.curb, GROUND_TINTS.curb, LAYER.concrete);
  }
}

/** Trottoirs : une bande par côté de rue, une pièce par angle. */
function sidewalks(c: CityBuilder, f: Face): void {
  for (const s of f.sides) {
    const e = s.edge;
    if (s.sidewalk <= 0) continue;
    const h = roadHeight(e.type === 'trench' ? ({ ...e, type: 'street' } as RoadEdge) : e);
    const normal = normalFrom(h);
    const zone = zoneOf(f.outer ? e.xs[0] : f.x, f.outer ? e.zs[0] : f.z);
    const tint = GROUND_TINTS.pavers[zone];
    const t0 = Math.max(s.startCorner.curb.ta, s.startCorner.inner.ta);
    const t1 = e.length - Math.max(s.endCorner.curb.tb, s.endCorner.inner.tb);
    if (t1 - t0 < 0.2) continue;
    const curb: number[] = [];
    sidePoints(e, s.arm, e.half, t0, t1, curb);
    const inner: number[] = [];
    sidePoints(e, s.arm, e.half + s.sidewalk, t0, t1, inner);
    const m = curb.length >> 2;
    const mesh = c.sector(curb[m * 2], curb[m * 2 + 1]).ground;
    const start = mesh.indices.length;
    // Le long d'une tranchée, le muret remplace la bordure.
    const edge = e.type === 'trench' ? curb : curbStone(mesh, curb, h, normal);
    let prev: [number, number] | null = null;
    let run = 0;
    for (let i = 0; i < edge.length; i += 2) {
      if (i) run += Math.hypot(edge[i] - edge[i - 2], edge[i + 1] - edge[i - 1]);
      const n = normal(edge[i], edge[i + 1]);
      const a = mesh.vertex(edge[i], h(edge[i], edge[i + 1]) + CITY.curb, edge[i + 1], n[0], n[1], n[2], run, 0, tint, LAYER.pavers);
      const b = mesh.vertex(inner[i], h(inner[i], inner[i + 1]) + CITY.curb, inner[i + 1], n[0], n[1], n[2], run, s.sidewalk, tint, LAYER.pavers);
      if (prev) {
        mesh.orientedUp(prev[0], prev[1], b);
        mesh.orientedUp(prev[0], b, a);
      }
      prev = [a, b];
    }
    c.drivable(mesh, start, 'sidewalk');
  }
}

function cornerPatch(c: CityBuilder, k: Corner, sa: number, sb: number): void {
  if (sa <= 0 && sb <= 0) return;
  const g = c.graph;
  const n = g.nodes[k.node];
  const ea = g.edges[k.a.edge];
  const eb = g.edges[k.b.edge];
  const ta = Math.max(k.curb.ta, k.inner.ta);
  const tb = Math.max(k.curb.tb, k.inner.tb);
  const reversed = (p: number[]): number[] => {
    const out: number[] = [];
    for (let i = p.length - 2; i >= 0; i -= 2) out.push(p[i], p[i + 1]);
    return out;
  };
  const run = (e: RoadEdge, arm: Arm, right: number, from: number, to: number): number[] => {
    const out: number[] = [];
    if (to - from > 0.02) sidePoints(e, arm, right, from, to, out);
    else {
      armPoint(e, arm, to, right, tmp);
      out.push(tmp.x, tmp.z);
    }
    return out;
  };
  const clean = (p: number[]): number[] => {
    const out: number[] = [];
    for (let i = 0; i < p.length; i += 2) {
      const m = out.length;
      if (m && Math.hypot(p[i] - out[m - 2], p[i + 1] - out[m - 1]) < 0.03) continue;
      out.push(p[i], p[i + 1]);
    }
    return out;
  };
  // Du bras A vers le bras B : la chaussée est à gauche du trajet... vu depuis le nœud, le trottoir est à droite de A.
  const outer = clean([...reversed(run(ea, k.a, ea.half, k.curb.ta, ta)), ...k.curb.points, ...run(eb, k.b, -eb.half, k.curb.tb, tb)]);
  const inner = clean([...reversed(run(ea, k.a, ea.half + sa, k.inner.ta, ta)), ...k.inner.points, ...run(eb, k.b, -(eb.half + sb), k.inner.tb, tb)]);
  const mesh = c.sector(n.x, n.z).ground;
  const start = mesh.indices.length;
  // De A vers B, le nœud est du côté gauche ou droit selon l'angle : le trottoir est toujours à gauche du trajet B → A.
  const line = reversed(outer);
  const stone = ea.type === 'trench' || eb.type === 'trench' ? line : curbStone(mesh, line, terrainHeight, terrainNormal);
  const patch = dedupe({ points: [...stone, ...inner], owner: new Array((stone.length + inner.length) / 2).fill(0) }).points;
  if (patch.length >= 6) {
    const zone = zoneOf(n.x, n.z);
    mesh.polygon(patch, (x, z) => terrainHeight(x, z) + CITY.curb, terrainNormal, GROUND_TINTS.pavers[zone], LAYER.pavers);
  }
  c.drivable(mesh, start, 'sidewalk');
}

interface FloorLook {
  surface: SurfaceId;
  layer: number;
  tint: number;
  /** Au niveau de la chaussée (sinon au niveau du trottoir). */
  flush: boolean;
}

const FLOORS: Record<BlockKind, FloorLook> = {
  buildings: { surface: 'sidewalk', layer: LAYER.concrete, tint: GROUND_TINTS.concrete, flush: false },
  tower: { surface: 'sidewalk', layer: LAYER.pavers, tint: 0xa9a7a2, flush: false },
  houses: { surface: 'grass', layer: LAYER.grass, tint: GROUND_TINTS.grass, flush: false },
  park: { surface: 'grass', layer: LAYER.grass, tint: GROUND_TINTS.grass, flush: false },
  meadow: { surface: 'grass', layer: LAYER.grass, tint: 0x74743f, flush: false },
  plaza: { surface: 'cobble', layer: LAYER.cobble, tint: GROUND_TINTS.plaza, flush: false },
  church: { surface: 'cobble', layer: LAYER.cobble, tint: GROUND_TINTS.plaza, flush: false },
  promenade: { surface: 'sidewalk', layer: LAYER.pavers, tint: GROUND_TINTS.pavers.coast, flush: false },
  parking: { surface: 'asphalt', layer: LAYER.concrete, tint: 0x77787a, flush: true },
  worksite: { surface: 'dirt', layer: LAYER.dirt, tint: GROUND_TINTS.dirt, flush: true },
  station: { surface: 'asphalt', layer: LAYER.concrete, tint: 0x8b8b88, flush: true },
  yard: { surface: 'asphalt', layer: LAYER.concrete, tint: GROUND_TINTS.yard, flush: true },
  containers: { surface: 'asphalt', layer: LAYER.concrete, tint: GROUND_TINTS.yard, flush: true },
  silos: { surface: 'asphalt', layer: LAYER.concrete, tint: GROUND_TINTS.yard, flush: true },
  hangar: { surface: 'asphalt', layer: LAYER.concrete, tint: GROUND_TINTS.yard, flush: true },
  depot: { surface: 'asphalt', layer: LAYER.concrete, tint: GROUND_TINTS.yard, flush: true },
  stairs: { surface: 'sidewalk', layer: LAYER.pavers, tint: GROUND_TINTS.pavers.hill, flush: false },
  rail: { surface: 'dirt', layer: LAYER.gravel, tint: 0x7d756a, flush: true },
  stadium: { surface: 'sidewalk', layer: LAYER.concrete, tint: GROUND_TINTS.concrete, flush: false },
  waste: { surface: 'dirt', layer: LAYER.dirt, tint: 0x7d6a55, flush: true },
  cite: { surface: 'grass', layer: LAYER.grass, tint: 0x66753f, flush: false },
  vineyard: { surface: 'dirt', layer: LAYER.dirt, tint: 0x9a8258, flush: false },
  mill: { surface: 'dirt', layer: LAYER.dirt, tint: 0x9a8258, flush: false },
  field: { surface: 'grass', layer: LAYER.grass, tint: 0x9a9048, flush: false },
  airfield: { surface: 'grass', layer: LAYER.grass, tint: 0x7f8a48, flush: false },
  observatory: { surface: 'grass', layer: LAYER.grass, tint: GROUND_TINTS.grass, flush: false },
  quarry: { surface: 'dirt', layer: LAYER.dirt, tint: 0xb3a183, flush: true },
  water: { surface: 'asphalt', layer: LAYER.plain, tint: 0, flush: false },
};

/** Sol d'un îlot, à l'intérieur de ses trottoirs. */
function floor(c: CityBuilder, f: Face, kind: BlockKind): void {
  if (kind === 'water') return;
  const look = FLOORS[kind];
  const lift = look.flush ? 0 : CITY.curb;
  const mesh = c.sector(f.x, f.z).ground;
  const pts = f.inner.points;
  const y0 = terrainHeight(pts[0], pts[1]);
  let sloped = false;
  for (let i = 0; i < pts.length; i += 2) if (Math.abs(terrainHeight(pts[i], pts[i + 1]) - y0) > 0.03) sloped = true;
  const start = mesh.indices.length;
  // Le sol s'arrête aux murs des planques : elles ont le leur.
  const cells = (sloped ? gridCells(pts, 7) : [pts]).flatMap((points) => cutOut({ points, owner: points.filter((_, i) => i % 2 === 0) }, c.holes));
  for (const { points: cell } of cells) {
    if (cell.length < 6) continue;
    mesh.polygon(cell, (x, z) => terrainHeight(x, z) + lift, sloped ? terrainNormal : null, look.tint, look.layer);
  }
  c.drivable(mesh, start, look.surface);
  // Raccords verticaux avec les allées sans trottoir, ou avec le dos des trottoirs.
  const n = f.inner.owner.length;
  for (let i = 0; i < n; i++) {
    const o = f.inner.owner[i];
    const j = (i + 1) % n;
    const flat = o >= 0 && f.sides[o].sidewalk <= 0;
    const seam = o >= 0 && f.sides[o].edge.type === 'seam';
    if (seam) continue;
    const line = [pts[i * 2], pts[i * 2 + 1], pts[j * 2], pts[j * 2 + 1]];
    // L'îlot est à droite du parcours : l'allée est à gauche.
    if (!look.flush && flat) skirt(mesh, line, terrainHeight, true);
    else if (look.flush && !flat) skirt(mesh, line, terrainHeight, false);
  }
}

/** Construit toutes les surfaces roulables et leurs colliders. */
export function buildRoads(c: CityBuilder): void {
  for (const e of c.graph.edges) if (e.type !== 'seam') ribbon(c, e);
  for (const n of c.graph.nodes) junction(c, n);
  const widths = new Map<Corner, [number, number]>();
  c.outline.faces.forEach((f, i) => {
    sidewalks(c, f);
    for (const s of f.sides) {
      const a = widths.get(s.startCorner) ?? [0, 0];
      a[0] = s.sidewalk;
      widths.set(s.startCorner, a);
      const b = widths.get(s.endCorner) ?? [0, 0];
      b[1] = s.sidewalk;
      widths.set(s.endCorner, b);
    }
    floor(c, f, c.kinds[i]);
  });
  for (const k of c.outline.corners) {
    const w = widths.get(k) as [number, number];
    cornerPatch(c, k, w[0], w[1]);
  }
}
