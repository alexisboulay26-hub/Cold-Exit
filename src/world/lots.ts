import { CITY } from '../config/city';
import { facadeIndex, GARDEN_ZONES, HOUSES, ZONES, type FacadeStyle, type Zone, type ZoneSpec } from '../config/facades';
import { SHOP_SIGNS } from '../config/signs';
import { clamp } from '../core/math';
import type { Rng } from '../core/rng';
import { zoneOf, type CityBuilder, type Sector } from './build';
import { LAYER, type SurfaceMesh } from './mesh';
import type { Face } from './outline';
import { area, centroid, cutOut, clip, CUT, dedupe, inset, orientedBox, rectangle, simplify, type OwnedPoly } from './polygon';
import { claimed, unclaimed } from './targets';
import { terrainHeight } from './terrain';

/** Volume de bâtiment prêt à être dessiné. */
export interface Mass {
  /** Emprise convexe, sens horaire vu du ciel. */
  points: number[];
  /** ≥ 0 ou -1 : façade sur rue. -2 : mitoyen ou arrière. */
  owner: number[];
  style: FacadeStyle;
  tint: number;
  roofTint: number;
  storeys: number;
  /** Altitude du rez-de-chaussée. */
  floor: number;
  zone: Zone;
  seed: number;
}

const AWNINGS = [0x9c2f28, 0x2f5a4a, 0xc08a35, 0x2d4a66, 0x7a3a4c, 0xd8d0bd, 0x3d6a74] as const;

export const shade = (c: number, k: number): number => {
  const f = (v: number): number => clamp(Math.round(v * k), 0, 255);
  return (f((c >> 16) & 255) << 16) | (f((c >> 8) & 255) << 8) | f(c & 255);
};

function pickStyle(spec: ZoneSpec, rng: Rng): FacadeStyle {
  let total = 0;
  for (const s of spec.styles) total += s.weight;
  let r = rng.next() * total;
  for (const s of spec.styles) {
    r -= s.weight;
    if (r <= 0) return s;
  }
  return spec.styles[0];
}

/** Partage un îlot en parcelles : deux rangées si l'îlot est profond, puis des tranches. */
export function subdivide(poly: OwnedPoly, spec: ZoneSpec, rng: Rng, depth = 0): OwnedPoly[] {
  if (poly.owner.length < 3 || Math.abs(area(poly.points)) < 30) return [];
  const box = orientedBox(poly.points);
  const long = box.long * 2;
  const short = box.short * 2;
  if (depth > 9) return [poly];
  const cutAt = (nx: number, nz: number, c: number): OwnedPoly[] => [
    ...subdivide(clip(poly, nx, nz, c), spec, rng, depth + 1),
    ...subdivide(clip(poly, -nx, -nz, -c), spec, rng, depth + 1),
  ];
  if (short > spec.lotDepth * 1.3) {
    const c = -box.uz * box.x + box.ux * box.z + rng.range(-0.08, 0.08) * short;
    return cutAt(-box.uz, box.ux, c);
  }
  if (long > spec.lotWidth[1] * 1.18) {
    const target = rng.range(spec.lotWidth[0], spec.lotWidth[1]);
    const n = Math.max(2, Math.round(long / target));
    const k = Math.floor(n / 2) / n;
    const c = box.ux * box.x + box.uz * box.z + (k - 0.5) * long + rng.range(-0.06, 0.06) * target;
    return cutAt(box.ux, box.uz, c);
  }
  return [poly];
}

/** Longueur de façade sur rue. */
function frontage(poly: OwnedPoly): number {
  let l = 0;
  poly.owner.forEach((o, i) => {
    if (o === CUT) return;
    const j = (i + 1) % poly.owner.length;
    l += Math.hypot(poly.points[j * 2] - poly.points[i * 2], poly.points[j * 2 + 1] - poly.points[i * 2 + 1]);
  });
  return l;
}

/** Bandeau en saillie le long d'un mur, vu depuis la gauche de p → q. */
export function band(m: SurfaceMesh, px: number, pz: number, qx: number, qz: number, y0: number, y1: number, out: number, tint: number, layer: number, extend = out): void {
  const dx = qx - px;
  const dz = qz - pz;
  const l = Math.hypot(dx, dz);
  if (l < 0.2) return;
  const ux = dx / l;
  const uz = dz / l;
  // Extérieur : à gauche du trajet, soit (uz, -ux).
  const ax = px - ux * extend + uz * out;
  const az = pz - uz * extend - ux * out;
  const bx = qx + ux * extend + uz * out;
  const bz = qz + uz * extend - ux * out;
  const ix = px - ux * extend;
  const iz = pz - uz * extend;
  const jx = qx + ux * extend;
  const jz = qz + uz * extend;
  m.wall(bx, bz, ax, az, y0, y0, y1, y1, tint, layer);
  m.wall(ax, az, ix, iz, y0, y0, y1, y1, tint, layer);
  m.wall(jx, jz, bx, bz, y0, y0, y1, y1, tint, layer);
  m.face(ax, y1, az, bx, y1, bz, jx, y1, jz, ix, y1, iz, tint, layer);
  m.face(ix, y0, iz, jx, y0, jz, bx, y0, bz, ax, y0, az, tint, layer);
}

/** Polygone de toit horizontal. */
function cap(m: SurfaceMesh, points: readonly number[], y: number, tint: number, layer: number): void {
  m.polygon(points, () => y, null, tint, layer);
}

/** Pans inclinés entre deux contours de même nombre de points. */
function slope(m: SurfaceMesh, low: readonly number[], y0: number, high: readonly number[], y1: number, tint: number, layer: number): void {
  const n = low.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const [ax, az, bx, bz] = [low[i * 2], low[i * 2 + 1], low[j * 2], low[j * 2 + 1]];
    const [cx, cz, dx, dz] = [high[j * 2], high[j * 2 + 1], high[i * 2], high[i * 2 + 1]];
    const l = Math.hypot(bx - ax, bz - az);
    if (l < 0.05) continue;
    // Normale du pan : vers l'extérieur (gauche du parcours) et vers le haut.
    const ox = (bz - az) / l;
    const oz = -(bx - ax) / l;
    const run = Math.abs((dx - ax) * ox + (dz - az) * oz);
    const rise = y1 - y0;
    const s = Math.hypot(run, rise) || 1;
    const nx = (ox * rise) / s;
    const ny = run / s;
    const nz = (oz * rise) / s;
    const ux = (bx - ax) / l;
    const uz = (bz - az) / l;
    const u = (x: number, z: number): number => (x - ax) * ux + (z - az) * uz;
    const a = m.vertex(ax, y0, az, nx, ny, nz, 0, 0, tint, layer);
    const b = m.vertex(bx, y0, bz, nx, ny, nz, l, 0, tint, layer);
    const c = m.vertex(cx, y1, cz, nx, ny, nz, u(cx, cz), s, tint, layer);
    const d = m.vertex(dx, y1, dz, nx, ny, nz, u(dx, dz), s, tint, layer);
    // Parcours horaire vu du ciel : l'extérieur lit de b vers a.
    m.quad(b, a, d, c);
  }
}

function awning(m: SurfaceMesh, ax: number, az: number, bx: number, bz: number, y: number, tint: number): void {
  // a → b se lit de gauche à droite depuis la rue ; la rue est à droite du trajet.
  const l = Math.hypot(bx - ax, bz - az);
  const ox = -(bz - az) / l;
  const oz = (bx - ax) / l;
  const out = 1.25;
  const y0 = y - 0.42;
  const [cx, cz, dx, dz] = [bx + ox * out, bz + oz * out, ax + ox * out, az + oz * out];
  m.face(dx, y0, dz, cx, y0, cz, bx, y, bz, ax, y, az, tint, LAYER.paint);
  m.face(ax, y - 0.02, az, bx, y - 0.02, bz, cx, y0 - 0.02, cz, dx, y0 - 0.02, dz, shade(tint, 0.6), LAYER.paint);
  m.wall(dx, dz, cx, cz, y0 - 0.2, y0 - 0.2, y0, y0, shade(tint, 0.9), LAYER.paint);
}

/** Rez-de-chaussée commerçant : boutiques de deux ou trois travées, et une porte d'immeuble. */
function shopRow(c: CityBuilder, s: Sector, b: Mass, ax: number, az: number, bx: number, bz: number, columns: number, rng: Rng): void {
  const l = Math.hypot(bx - ax, bz - az);
  const ux = (bx - ax) / l;
  const uz = (bz - az) / l;
  const bay = l / columns;
  const y0 = b.floor;
  const y1 = b.floor + b.style.groundHeight;
  const door = columns > 3 ? rng.int(1, columns - 2) : -1;
  let i = 0;
  while (i < columns) {
    const isDoor = i === door;
    let n = isDoor ? 1 : Math.min(rng.int(2, 3), columns - i);
    if (!isDoor && door > i) n = Math.min(n, door - i);
    const layer = isDoor ? facadeIndex('doorOld') : facadeIndex(b.style.ground) + rng.int(0, b.style.groundVariants - 1);
    const p = [ax + ux * bay * i, az + uz * bay * i, ax + ux * bay * (i + n), az + uz * bay * (i + n)];
    s.facade.wall(p[0], p[1], p[2], p[3], y0, y1, n, 1, 0, shade(b.tint, 0.94), layer, 1, rng.int(0, 255), 0.72, b.style.gloss);
    if (!isDoor && n * bay > 4) {
      const w = Math.min(n * bay * 0.82, 6.4);
      const h = 0.62;
      const mx = (p[0] + p[2]) / 2;
      const mz = (p[1] + p[3]) / 2;
      const text = rng.int(0, SHOP_SIGNS - 1);
      const y = y1 - 0.52;
      // Le tirage a toujours lieu : la ville reste la même autour des lieux de contrat.
      const free = !claimed(c, mx, mz, (n * bay) / 2, 3);
      if (free) c.signs.push({ text, x: mx - uz * 0.14, y, z: mz + ux * 0.14, ux, uz, width: w, height: h, blade: false });
      if (rng.chance(0.3)) {
        const e = rng.chance(0.5) ? 0.25 : n * bay - 0.25;
        if (free) c.signs.push({ text, x: p[0] + ux * e - uz * 0.55, y: y1 + 1.75, z: p[1] + uz * e + ux * 0.55, ux: -uz, uz: ux, width: 0.55, height: 2.9, blade: true });
      }
      const [shaded, cloth] = [rng.chance(0.42), rng.pick(AWNINGS)];
      if (shaded && free) awning(c.detail(p[0], p[1]), p[0] + ux * 0.2, p[1] + uz * 0.2, p[2] - ux * 0.2, p[3] - uz * 0.2, y1 - 0.95, cloth);
    }
    i += n;
  }
}

function balconies(m: SurfaceMesh, b: Mass, px: number, pz: number, qx: number, qz: number, columns: number, rng: Rng): void {
  const l = Math.hypot(qx - px, qz - pz);
  const ux = (qx - px) / l;
  const uz = (qz - pz) / l;
  const st = b.style;
  const top = b.floor + st.groundHeight;
  if (st.balconies === 'iron') {
    // Balcon filant au premier et au dernier étage.
    for (const floor of new Set([0, b.storeys - 1])) {
      const y = top + floor * st.storey;
      band(m, px, pz, qx, qz, y - 0.14, y, 0.62, shade(st.corniceTint ?? b.tint, 0.92), LAYER.concrete, 0);
      const [ax, az, bx, bz] = [px + uz * 0.58, pz - ux * 0.58, qx + uz * 0.58, qz - ux * 0.58];
      m.wall(bx, bz, ax, az, y, y, y + 0.95, y + 0.95, 0x24282b, LAYER.railing);
      m.wall(ax, az, bx, bz, y, y, y + 0.95, y + 0.95, 0x24282b, LAYER.railing);
    }
    return;
  }
  const bay = l / columns;
  const glassy = rng.chance(0.5);
  const every = rng.chance(0.5) ? 1 : 2;
  for (let floor = 0; floor < b.storeys; floor++) {
    const y = top + floor * st.storey;
    for (let k = 0; k < columns; k += every) {
      if (every === 1 && (k + floor) % 4 === 3) continue;
      const a0 = bay * k + 0.12;
      const a1 = bay * (k + 1) - 0.12;
      const depth = 1.15;
      const [ax, az, bx, bz] = [px + ux * a0, pz + uz * a0, px + ux * a1, pz + uz * a1];
      band(m, ax, az, bx, bz, y - 0.16, y, depth, 0xdad7cf, LAYER.concrete, 0);
      band(m, ax, az, bx, bz, y, y + 0.95, depth, glassy ? 0x7d989e : shade(b.tint, 1.02), glassy ? LAYER.glass : LAYER.concrete, 0);
    }
  }
}

function roofClutter(m: SurfaceMesh, points: readonly number[], y: number, rng: Rng): void {
  const box = orientedBox(points);
  if (box.short < 4) return;
  const n = rng.int(2, 5);
  for (let i = 0; i < n; i++) {
    const a = rng.range(-0.6, 0.6) * box.long;
    const b = rng.range(-0.55, 0.55) * box.short;
    const x = box.x + box.ux * a - box.uz * b;
    const z = box.z + box.uz * a + box.ux * b;
    if (i === 0) m.box(x, y, z, box.ux, box.uz, 1.9, 1.6, 2.5, 0xa9a69c, LAYER.concrete, 0x5b5d5e, LAYER.gravel);
    else if (rng.chance(0.7)) m.box(x, y, z, box.ux, box.uz, rng.range(0.6, 1.3), rng.range(0.5, 0.8), rng.range(0.7, 1.3), 0x9aa0a2, LAYER.metal);
    else {
      m.tube([x, y, z, x, y + rng.range(2.5, 5), z], 0.05, 4, 0x55595c, LAYER.metal, 0.03);
      m.box(x, y, z, 1, 0, 0.3, 0.3, 0.3, 0x55595c, LAYER.metal);
    }
  }
}

/** Dessine un bâtiment complet et l'enregistre pour la physique et les cartes. */
export function emitBuilding(c: CityBuilder, b: Mass, rng: Rng): void {
  const [cx, cz] = centroid(b.points);
  const s = c.sector(cx, cz);
  const detail = c.detail(cx, cz);
  const st = b.style;
  const n = b.owner.length;
  const pts = b.points;
  const upper = b.floor + st.groundHeight;
  const top = upper + b.storeys * st.storey;
  let low = Infinity;
  for (let i = 0; i < n; i++) low = Math.min(low, terrainHeight(pts[i * 2], pts[i * 2 + 1]));
  const blank = st.upper.startsWith('brick') ? 'blankBrick' : st.upper.startsWith('office') || st.upper.startsWith('glass') || st.upper.startsWith('ribbon') || st.upper.startsWith('modern') ? 'blankConcrete' : 'blankPlaster';
  const corniceTint = st.corniceTint ?? shade(b.tint, 1.08);
  const metal = st.upper === 'metalA';

  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const [px, pz, qx, qz] = [pts[i * 2], pts[i * 2 + 1], pts[j * 2], pts[j * 2 + 1]];
    const l = Math.hypot(qx - px, qz - pz);
    if (l < 0.05) continue;
    // L'extérieur est à gauche de p → q : le mur se lit de q vers p.
    if (low < b.floor - 0.03) s.facade.wall(qx, qz, px, pz, low - 0.5, b.floor, l / 4, (b.floor - low + 0.5) / 3, 0, 0xa79d8c, facadeIndex('plinth'), 1, 0, 0, 0);
    const street = b.owner[i] !== CUT;
    if (!street && !metal) {
      s.facade.wall(qx, qz, px, pz, b.floor, top, l / 6, (top - b.floor) / 3.2, 0, shade(b.tint, 0.92), facadeIndex(blank), 1, b.seed, 0, 0);
      continue;
    }
    const columns = Math.max(1, Math.round(l / st.bay));
    if (st.shops && l > 4) shopRow(c, s, b, qx, qz, px, pz, columns, rng);
    else s.facade.wall(qx, qz, px, pz, b.floor, upper, columns, 1, 0, b.tint, facadeIndex(st.ground), st.groundVariants, b.seed + i * 37, st.lit, st.gloss);
    if (b.storeys > 0) s.facade.wall(qx, qz, px, pz, upper, top, columns, b.storeys, i * 17, b.tint, facadeIndex(st.upper), st.variants, b.seed + i * 37, st.lit, st.gloss);
    if (l > 1.2) {
      band(detail, px, pz, qx, qz, top - 0.35, top + 0.08, st.cornice, corniceTint, LAYER.concrete);
      if (b.zone !== 'port' && !GARDEN_ZONES.has(b.zone)) band(detail, px, pz, qx, qz, upper - 0.14, upper + 0.1, 0.12, corniceTint, LAYER.concrete);
      if (st.balconies !== 'none' && l > 5 && b.storeys > 1) balconies(detail, b, px, pz, qx, qz, columns, rng);
    }
  }

  let peak = top;
  if (st.roof === 'flat') {
    // Toit-terrasse derrière un acrotère.
    const y = top - 0.55;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      s.solid.wall(pts[i * 2], pts[i * 2 + 1], pts[j * 2], pts[j * 2 + 1], y, y, top, top, corniceTint, LAYER.concrete);
    }
    cap(s.solid, pts, y, b.roofTint, LAYER.gravel);
    roofClutter(detail, pts, y, rng);
  } else if (st.roof === 'mansard') {
    const r = inset(pts, 1.5);
    const h = 3.1;
    slope(s.solid, pts, top, r.points, top + h, b.roofTint, LAYER.tiles);
    cap(s.solid, r.points, top + h, shade(b.roofTint, 0.85), LAYER.gravel);
    peak = top + h;
    // Lucarnes sur les façades de rue.
    for (let i = 0; i < n; i++) {
      if (b.owner[i] === CUT) continue;
      const j = (i + 1) % n;
      const dx = pts[j * 2] - pts[i * 2];
      const dz = pts[j * 2 + 1] - pts[i * 2 + 1];
      const l = Math.hypot(dx, dz);
      const k = Math.floor(l / (st.bay * 1.5));
      for (let q = 0; q < k; q++) {
        const t = (q + 0.5) / k;
        // En retrait du mur : la lucarne sort du pan incliné.
        const x = pts[i * 2] + dx * t - (dz / l) * 0.75;
        const z = pts[i * 2 + 1] + dz * t + (dx / l) * 0.75;
        detail.box(x, top + 0.2, z, dx / l, dz / l, 0.62, 0.6, 1.9, 0xcfc8ba, LAYER.concrete, shade(b.roofTint, 0.9), LAYER.gravel);
        const wx = x + (dz / l) * 0.62;
        const wz = z - (dx / l) * 0.62;
        detail.box(wx, top + 0.5, wz, dx / l, dz / l, 0.42, 0.02, 1.3, 0x3a474d, LAYER.glass);
      }
    }
    chimneys(detail, r.points, top + h - 0.3, 1.7, rng, 0xb08a70);
  } else if (st.roof === 'hip') {
    const eave = inset(pts, -0.32);
    const box = orientedBox(pts);
    const r = inset(eave.points, box.short * 0.86 + 0.3);
    const h = r.d * 0.52;
    slope(s.solid, eave.points, top - 0.02, r.points, top + h, b.roofTint, LAYER.tiles);
    if (Math.abs(area(r.points)) > 0.5) cap(s.solid, r.points, top + h, shade(b.roofTint, 0.95), LAYER.tiles);
    peak = top + h;
    chimneys(detail, r.points, top + h * 0.6, h * 0.4 + 1.1, rng, 0xa8765c);
  } else {
    // Toit de hangar : faible pente, tôle.
    const r = inset(pts, orientedBox(pts).short * 0.9);
    const h = Math.min(2.4, r.d * 0.16);
    slope(s.solid, pts, top, r.points, top + h, b.roofTint, LAYER.corrugated);
    if (Math.abs(area(r.points)) > 0.5) cap(s.solid, r.points, top + h, b.roofTint, LAYER.corrugated);
    peak = top + h;
  }
  c.buildings.push({ footprint: pts, y0: low - 0.5, y1: peak, zone: b.zone });
  c.walls.push({ shape: 'prism', points: pts, y0: low - 1, y1: top });
}

function chimneys(m: SurfaceMesh, ridge: readonly number[], y: number, height: number, rng: Rng, tint: number): void {
  const n = ridge.length / 2;
  const count = rng.int(1, 2);
  for (let k = 0; k < count; k++) {
    const i = rng.int(0, n - 1);
    const x = ridge[i * 2];
    const z = ridge[i * 2 + 1];
    m.box(x, y, z, 1, 0, 0.45, 0.32, height, tint, LAYER.plain);
    m.box(x, y + height, z, 1, 0, 0.52, 0.39, 0.14, shade(tint, 0.75), LAYER.plain);
  }
}

/** Hauteur : plus haute vers le centre d'affaires, plus haute aux angles. */
function storeysFor(zone: Zone, spec: ZoneSpec, x: number, z: number, corner: boolean, rng: Rng): number {
  const [a, b] = spec.storeys;
  let k = rng.next();
  if (zone === 'business') {
    const near = clamp(1 - Math.hypot(x - 40, z + 70) / 330, 0, 1);
    k = clamp(near * 0.75 + rng.range(-0.25, 0.3), 0, 1);
  }
  return clamp(Math.round(a + (b - a) * k) + (corner && zone !== 'port' && !GARDEN_ZONES.has(zone) ? (rng.chance(0.4) ? 1 : 0) : 0), a, b + 1);
}

export function buildingBlock(c: CityBuilder, f: Face): void {
  const zone = zoneOf(f.x, f.z);
  const spec = ZONES[zone];
  const rng = c.rng.fork(`lots${f.id}`);
  const lots = subdivide(simplify(f.inner), spec, rng).flatMap((lot) => cutOut(lot, c.holes));
  for (const raw of lots) {
    const lot = simplify(dedupe(raw));
    if (lot.owner.length < 3) continue;
    const front = frontage(lot);
    if (front < 3.4) continue;
    let points = lot.points;
    let owner = lot.owner;
    if (zone === 'port') {
      // Entrepôts en retrait : on peut rouler autour.
      const r = inset(points, rng.range(3.4, 6));
      points = r.points;
      owner = owner.map(() => 0);
    }
    if (Math.abs(area(points)) < 34) continue;
    // Une parcelle légèrement creuse (rue courbe) devient convexe sans dépasser sur le trottoir.
    if (c.isReserved(points, 0.2)) continue;
    const [x, z] = centroid(points);
    const corners = owner.filter((o) => o === -1).length > 0;
    const style = pickStyle(spec, rng);
    let floor = -Infinity;
    for (let i = 0; i < points.length; i += 2) floor = Math.max(floor, terrainHeight(points[i], points[i + 1]));
    emitBuilding(
      c,
      {
        points, owner, style, zone,
        tint: shade(rng.pick(style.tints), rng.range(0.93, 1.04)),
        roofTint: rng.pick(style.roofTints),
        storeys: storeysFor(zone, spec, x, z, corners, rng),
        floor: floor + (zone === 'port' ? 0 : CITY.curb),
        seed: rng.int(0, 255),
      },
      rng,
    );
  }
}

/** Îlot de maisons : façades en retrait, haies, jardins. */
export function houseBlock(c: CityBuilder, f: Face): void {
  const zone = zoneOf(f.x, f.z);
  const spec = ZONES[zone];
  const size = HOUSES[zone] ?? HOUSES.hill;
  if (!size) return;
  const rng = c.rng.fork(`villas${f.id}`);
  for (const raw of subdivide(simplify(f.inner), spec, rng)) {
    const lot = simplify(dedupe(raw));
    if (lot.owner.length < 3 || Math.abs(area(lot.points)) < 180) continue;
    // Plus longue façade sur rue de la parcelle.
    let best = -1;
    let length = 0;
    const n = lot.owner.length;
    for (let i = 0; i < n; i++) {
      if (lot.owner[i] < 0) continue;
      const j = (i + 1) % n;
      const l = Math.hypot(lot.points[j * 2] - lot.points[i * 2], lot.points[j * 2 + 1] - lot.points[i * 2 + 1]);
      if (l > length) {
        length = l;
        best = i;
      }
    }
    if (best < 0 || length < 9) continue;
    const j = (best + 1) % n;
    const [px, pz, qx, qz] = [lot.points[best * 2], lot.points[best * 2 + 1], lot.points[j * 2], lot.points[j * 2 + 1]];
    const ux = (qx - px) / length;
    const uz = (qz - pz) / length;
    const width = clamp(length * rng.range(0.42, 0.56), size.width[0], size.width[1]);
    const depth = rng.range(size.depth[0], size.depth[1]);
    const back = size.back + depth / 2;
    const along = length * 0.5 + rng.range(-0.1, 0.1) * length;
    // L'îlot est à droite de p → q.
    const x = px + ux * along - uz * back;
    const z = pz + uz * along + ux * back;
    const points = rectangle(x, z, ux, uz, width / 2, depth / 2);
    if (c.isReserved(points, 1)) continue;
    let floor = -Infinity;
    for (let i = 0; i < 8; i += 2) floor = Math.max(floor, terrainHeight(points[i], points[i + 1]));
    const style = pickStyle(spec, rng);
    emitBuilding(
      c,
      { points, owner: [0, 0, 0, 0], style, zone, tint: shade(rng.pick(style.tints), rng.range(0.94, 1.03)), roofTint: rng.pick(style.roofTints), storeys: rng.chance(0.7) ? 1 : 0, floor: floor + 0.25, seed: rng.int(0, 255) },
      rng,
    );
    // Haie ou muret en bord de rue, avec un passage pour l'allée du garage.
    const opening = Math.max(0.09, CITY.driveway / 2 / length);
    const gate = rng.chance(0.5) ? Math.max(0.16, opening) : Math.min(0.84, 1 - opening);
    const m = c.sector(x, z).solid;
    const wallTint = rng.pick([0xb7ab97, 0xc9bfae, 0x9f9484]);
    const hedge = rng.chance(0.45);
    const runs = [[0, gate - opening], [gate + opening, 1]].flatMap(([t0, t1]) => unclaimed(c, px, pz, ux, uz, t0 * length, t1 * length));
    for (const [r0, r1] of runs) {
      const steps = Math.max(1, Math.round((r1 - r0) / 5));
      for (let k = 0; k < steps; k++) {
        const a = r0 + ((r1 - r0) * k) / steps;
        const b = r0 + ((r1 - r0) * (k + 1)) / steps;
        if (b - a < 0.6) continue;
        const mx = px + (ux * (a + b)) / 2 - uz * 0.35;
        const mz = pz + (uz * (a + b)) / 2 + ux * 0.35;
        const y = Math.min(terrainHeight(px + ux * a, pz + uz * a), terrainHeight(px + ux * b, pz + uz * b));
        const drop = Math.abs(terrainHeight(px + ux * a, pz + uz * a) - terrainHeight(px + ux * b, pz + uz * b));
        const h = (hedge ? 1.25 : 0.85) + drop + CITY.curb;
        m.box(mx, y, mz, ux, uz, (b - a) / 2 + 0.02, hedge ? 0.42 : 0.16, h, hedge ? 0x44592f : wallTint, hedge ? LAYER.hedge : LAYER.stone);
        c.wallBox(mx, y + h / 2, mz, hedge ? 0.42 : 0.16, h / 2, (b - a) / 2, Math.atan2(ux, uz), true);
      }
    }
    // Arbres du jardin.
    for (let k = 0; k < 3; k++) {
      const a = rng.range(0.06, 0.94) * length;
      const b = rng.chance(0.5) ? rng.range(1.6, 3) : back + depth / 2 + rng.range(2, 8);
      const tx = px + ux * a - uz * b;
      const tz = pz + uz * a + ux * b;
      // Rien dans l'allée du garage.
      if (b < back && Math.abs(a - gate * length) < opening * length + 1) continue;
      if (claimed(c, tx, tz, -2.2, 6)) continue;
      if (Math.abs((tx - x) * ux + (tz - z) * uz) < width / 2 + 1.6 && Math.abs(-(tx - x) * uz + (tz - z) * ux) < depth / 2 + 1.6) continue;
      c.prop(rng.chance(0.55) ? 'pine' : 'treeSmall', tx, tz, rng.range(0, 6.28), rng.range(0.8, 1.25));
    }
  }
}
