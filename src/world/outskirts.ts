import type { BlockKind } from '../config/blocks';
import { CITY } from '../config/city';
import { ZONES } from '../config/facades';
import { VAL_HILL } from '../config/outskirts';
import type { Rng } from '../core/rng';
import type { CityBuilder } from './build';
import { emitBuilding, shade } from './lots';
import { LAYER } from './mesh';
import type { Face } from './outline';
import { boundsOf, contains, inset, orientedBox, rectangle, simplify, type Obb } from './polygon';
import { beam, block, column, lathe, lattice } from './shapes';
import { terrainHeight } from './terrain';
import { fence } from './works';

const WAGONS = [0x7a3b2c, 0x3d5a66, 0x6d6f6c, 0x8a6a34, 0x4a5a44, 0x9a8f7c] as const;
const CURB = CITY.curb;

/** Morceaux de droite situés à l'intérieur d'un polygone : distances depuis (px, pz) dans la direction (ux, uz). */
function chords(points: readonly number[], px: number, pz: number, ux: number, uz: number): [number, number][] {
  const cuts: number[] = [];
  for (let i = 0, j = points.length - 2; i < points.length; j = i, i += 2) {
    const a = (points[j] - px) * -uz + (points[j + 1] - pz) * ux;
    const b = (points[i] - px) * -uz + (points[i + 1] - pz) * ux;
    if (a > 0 === b > 0) continue;
    const t = a / (a - b);
    cuts.push((points[j] + (points[i] - points[j]) * t - px) * ux + (points[j + 1] + (points[i + 1] - points[j + 1]) * t - pz) * uz);
  }
  cuts.sort((a, b) => a - b);
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < cuts.length; i += 2) out.push([cuts[i], cuts[i + 1]]);
  return out;
}

/** Repère de l'îlot : centre, grand axe, puis intérieur en retrait des trottoirs. */
function yard(f: Face, margin: number): { box: Obb; inner: number[] } {
  const inner = inset(simplify(f.inner).points, margin).points;
  return { box: orientedBox(inner), inner };
}

/** Arbres au hasard dans l'îlot, loin de ce qui est réservé. */
function scatter(c: CityBuilder, inner: readonly number[], rng: Rng, count: number, gap: number, put: (x: number, z: number) => void): void {
  const b = boundsOf(inner);
  const taken: [number, number][] = [];
  for (let i = 0; i < count * 8 && taken.length < count; i++) {
    const x = rng.range(b.minX, b.maxX);
    const z = rng.range(b.minZ, b.maxZ);
    if (!contains(inner, x, z) || taken.some(([a, q]) => Math.hypot(a - x, q - z) < gap)) continue;
    if (c.isReserved(rectangle(x, z, 1, 0, 1.2, 1.2)) || c.buildings.some((h) => contains(h.footprint, x, z))) continue;
    taken.push([x, z]);
    put(x, z);
  }
}

// --- Faubourg Nord ----------------------------------------------------------------

/** Gare de triage : voies parallèles, rames de wagons, butoirs. */
function rail(c: CityBuilder, f: Face): void {
  const rng = c.rng.fork(`rail${f.id}`);
  const { box, inner } = yard(f, 3.2);
  const [ux, uz] = [box.ux, box.uz];
  const rows = Math.floor((box.short * 2 - 3) / 5.6);
  for (let i = 0; i < rows; i++) {
    const off = (i - (rows - 1) / 2) * 5.6;
    const [ox, oz] = [box.x - uz * off, box.z + ux * off];
    for (const [a, b] of chords(inner, ox, oz, ux, uz)) {
      if (b - a < 18) continue;
      const at = (t: number, d: number): [number, number] => [ox + ux * t - uz * d, oz + uz * t + ux * d];
      const m = c.detail(...at((a + b) / 2, 0));
      for (const d of [-0.72, 0.72]) {
        const [x, z] = at((a + b) / 2, d);
        m.box(x, 0, z, ux, uz, (b - a) / 2, 0.05, 0.11, 0x8b8076, LAYER.metal);
      }
      for (let t = a + 0.6; t < b; t += 1.5) {
        const [x, z] = at(t, 0);
        c.detail(x, z).box(x, 0, z, -uz, ux, 1.25, 0.12, 0.05, 0x4c4137, LAYER.planks);
      }
      for (const t of [a, b]) {
        const [x, z] = at(t, 0);
        c.detail(x, z).box(x, 0, z, -uz, ux, 1.2, 0.3, 1.05, 0xb8493a, LAYER.paint);
      }
      // Une rame sur deux, avec un trou pour passer entre les wagons.
      for (let t = a + rng.range(3, 14); t + 13 < b - 2; ) {
        const n = rng.int(1, 3);
        const tint = rng.pick(WAGONS);
        for (let k = 0; k < n && t + 12.4 < b - 1; k++, t += 12.7) wagon(c, ...at(t + 6, 0), ux, uz, rng.chance(0.7) ? tint : rng.pick(WAGONS), rng.int(0, 2));
        t += rng.range(9, 26);
      }
    }
  }
}

function wagon(c: CityBuilder, x: number, z: number, ux: number, uz: number, tint: number, kind: number): void {
  const m = c.sector(x, z).solid;
  const h = kind === 1 ? 1.5 : 2.75;
  m.box(x, 0.95, z, ux, uz, 5.9, 1.3, 0.22, 0x24282a, LAYER.metal, undefined, undefined, true);
  if (kind === 2) {
    // Citerne couchée.
    m.tube([x - ux * 5.4, 2.45, z - uz * 5.4, x + ux * 5.4, 2.45, z + uz * 5.4], 1.28, 12, shade(tint, 1.15), LAYER.paint, 1.28, true);
    m.box(x, 3.6, z, ux, uz, 0.5, 0.5, 0.45, 0x3a4044, LAYER.metal);
  } else {
    m.box(x, 1.17, z, ux, uz, 5.8, 1.32, h, tint, LAYER.corrugated, kind === 1 ? 0x2b2622 : shade(tint, 0.8), kind === 1 ? LAYER.gravel : LAYER.metal);
    for (const s of [-1, 1]) m.box(x - uz * s * 1.34, 1.3, z + ux * s * 1.34, ux, uz, 1.2, 0.03, h - 0.3, shade(tint, 0.72), LAYER.metal);
  }
  for (const a of [-4.3, 4.3]) c.detail(x, z).box(x + ux * a, 0.1, z + uz * a, ux, uz, 1.1, 1, 0.85, 0x1b1d1f, LAYER.metal);
  c.wallBox(x, 1.9, z, 1.32, 1.95, 6, Math.atan2(ux, uz));
  c.buildings.push({ footprint: rectangle(x, z, ux, uz, 5.9, 1.3), y0: 0, y1: 1.2 + h, zone: 'port' });
}

/** Stade du Faubourg : pelouse, tribunes en gradins, quatre mâts d'éclairage. */
function stadium(c: CityBuilder, f: Face): void {
  const { box } = yard(f, 3);
  const [ux, uz] = [box.ux, box.uz];
  const [L, W] = [box.long - 3, box.short - 3];
  const m = c.sector(box.x, box.z).solid;
  const at = (a: number, b: number): [number, number] => [box.x + ux * a - uz * b, box.z + uz * a + ux * b];
  const depth = 10;
  const pitch = (a: number, b: number, half: number, wide: number, h: number, tint: number, layer: number): void => {
    const [x, z] = at(a, b);
    m.box(x, CURB, z, ux, uz, half, wide, h, tint, layer);
  };
  const [PL, PW] = [L - depth - 1.5, W - depth - 1.5];
  for (let i = 0; i < 8; i++) pitch(-PL + ((i + 0.5) * PL) / 4, 0, PL / 8, PW, 0.03, i % 2 ? 0x4f7a3a : 0x5d8a44, LAYER.grass);
  for (const [a, b, l, w] of [[0, PW - 1, PL - 1, 0.06], [0, -PW + 1, PL - 1, 0.06], [PL - 1, 0, 0.06, PW - 1], [-PL + 1, 0, 0.06, PW - 1], [0, 0, 0.06, PW - 1]]) pitch(a, b, l, w, 0.045, 0xe8e8e0, LAYER.paint);
  const steps = 6;
  // Tribunes : longueur, position, sens de la pente. L'angle sud-ouest reste ouvert : c'est l'entrée.
  for (const [a, b, half, along] of [[0, W - depth / 2, L, 1], [depth / 2, -(W - depth / 2), L - depth / 2, -1]] as const) {
    for (let i = 0; i < steps; i++) {
      const d = b + along * (-depth / 2 + ((i + 0.5) * depth) / steps);
      const [x, z] = at(a, d);
      m.box(x, 0, z, ux, uz, half, depth / steps / 2, 1 + i * 0.95, i % 2 ? 0xb9b4a8 : 0xa9443a, LAYER.concrete);
    }
    const [x, z] = at(a, b);
    c.wallBox(x, 3.4, z, depth / 2, 3.5, half, Math.atan2(ux, uz));
    c.buildings.push({ footprint: rectangle(x, z, ux, uz, half, depth / 2), y0: 0, y1: 6.6, zone: 'business' });
    // Toit en porte-à-faux.
    const [rx, rz] = at(a, b + along * 1.6);
    m.box(rx, 9.6, rz, ux, uz, half, depth / 2 + 0.4, 0.35, 0xd8d5cc, LAYER.corrugated, undefined, undefined, true);
    for (let k = 0; k <= 6; k++) {
      const [px, pz] = at(a - half + 1 + (k * (half * 2 - 2)) / 6, b + along * (depth / 2 - 0.4));
      column(m, px, pz, 0, 9.7, 0.16, 0.16, 6, 0x59666c, LAYER.metal, false);
    }
  }
  for (const s of [-1, 1]) {
    for (const t of [-1, 1]) {
      const [x, z] = at(s * (L + 1.2), t * (W + 1.2));
      column(m, x, z, 0, 27, 0.5, 0.28, 8, 0x8b949a, LAYER.metal, false);
      const [nx, nz] = [box.x - x, box.z - z];
      const l = Math.hypot(nx, nz);
      m.box(x, 26, z, -nz / l, nx / l, 2.6, 0.25, 3, 0x3a4246, LAYER.metal);
      m.box(x + (nx / l) * 0.3, 26.2, z + (nz / l) * 0.3, -nz / l, nx / l, 2.4, 0.05, 2.6, 0xfff2d8, LAYER.light);
      c.walls.push({ shape: 'cylinder', x, y: 4, z, radius: 0.5, half: 4.2, low: false });
    }
  }
}

/** Barres d'immeubles posées dans l'herbe, le long des rues de l'îlot. */
function slabs(c: CityBuilder, f: Face): void {
  const rng = c.rng.fork(`cite${f.id}`);
  const poly = simplify(f.inner);
  const inner = inset(poly.points, 2.5).points;
  const spec = ZONES.faubourg;
  const n = poly.points.length / 2;
  const sides = Array.from({ length: n }, (_, i) => {
    const j = (i + 1) % n;
    const [ax, az, bx, bz] = [poly.points[i * 2], poly.points[i * 2 + 1], poly.points[j * 2], poly.points[j * 2 + 1]];
    return { ax, az, ux: (bx - ax) / (Math.hypot(bx - ax, bz - az) || 1), uz: (bz - az) / (Math.hypot(bx - ax, bz - az) || 1), l: Math.hypot(bx - ax, bz - az) };
  }).sort((a, b) => b.l - a.l);
  const placed: number[][] = [];
  for (const s of sides.slice(0, 4)) {
    for (const share of [0.62, 0.45, 0.3]) {
      const half = Math.min(27, (s.l * share) / 2);
      if (half < 7) break;
      const back = 9.5;
      const x = s.ax + s.ux * (s.l / 2) - s.uz * back;
      const z = s.az + s.uz * (s.l / 2) + s.ux * back;
      const points = rectangle(x, z, s.ux, s.uz, half, 5.6);
      let ok = !c.isReserved(points, 1) && !placed.some((p) => overlap(p, points));
      for (let i = 0; i < 8 && ok; i += 2) ok = contains(inner, points[i], points[i + 1]);
      if (!ok) continue;
      const style = spec.styles[2];
      emitBuilding(c, { points, owner: [0, 0, 0, 0], style: { ...style, shops: false, ground: 'lobbyA', balconies: 'slab' }, zone: 'faubourg', tint: rng.pick([0xc9c2b2, 0xb9b0a2, 0xa8b0ae]), roofTint: 0x5b5d5e, storeys: rng.int(5, 9), floor: CURB, seed: rng.int(0, 255) }, rng);
      placed.push(points);
      break;
    }
  }
  scatter(c, inner, rng, 12, 8, (x, z) => c.prop(rng.chance(0.6) ? 'tree' : rng.chance(0.5) ? 'treeSmall' : 'bench', x, z, rng.range(0, 6), rng.range(0.85, 1.2)));
}

const overlap = (a: readonly number[], b: readonly number[]): boolean => {
  for (let i = 0; i < a.length; i += 2) if (contains(b, a[i], a[i + 1])) return true;
  for (let i = 0; i < b.length; i += 2) if (contains(a, b[i], b[i + 1])) return true;
  return false;
};

/** Friche Vasseur : murs de brique éventrés, gravats, et les deux cheminées visibles de toute la ville. */
function waste(c: CityBuilder, f: Face): void {
  const rng = c.rng.fork(`friche${f.id}`);
  const { box, inner } = yard(f, 4);
  fence(c, f, 1.9, 'hoarding');
  const m = c.sector(box.x, box.z).solid;
  const chimneys = contains(inner, 412, -582);
  if (chimneys) {
    for (const [x, z, h] of [[406, -585, 52], [423, -578, 44]] as const) {
      const bands = 9;
      for (let i = 0; i < bands; i++) {
        const [a, b] = [i / bands, (i + 1) / bands];
        column(m, x, z, h * a, h * b, 2.6 - a * 1.2, 2.6 - b * 1.2, 14, i >= bands - 4 ? (i % 2 ? 0xd8d2c4 : 0xa8392b) : 0x8e5442, i >= bands - 4 ? LAYER.paint : LAYER.stone, i === bands - 1);
      }
      c.walls.push({ shape: 'cylinder', x, y: 6, z, radius: 2.6, half: 6.4, low: false });
      c.buildings.push({ footprint: rectangle(x, z, 1, 0, 2.3, 2.3), y0: 0, y1: h, zone: 'port' });
      c.reserved.push(rectangle(x, z, 1, 0, 4, 4));
      c.beacons.push(x, h + 0.7, z);
    }
  }
  // Murs d'ateliers : travées de brique de hauteur inégale.
  const rows = Math.max(1, Math.floor((box.short * 2) / 19));
  for (let i = 0; i < rows; i++) {
    const off = (i - (rows - 1) / 2) * 17;
    const [ox, oz] = [box.x - box.uz * off, box.z + box.ux * off];
    for (const [a, b] of chords(inner, ox, oz, box.ux, box.uz)) {
      for (let t = a + 1; t + 5 < b; t += 5) {
        if (rng.chance(0.42)) continue;
        const [x, z] = [ox + box.ux * (t + 2.5), oz + box.uz * (t + 2.5)];
        if (c.isReserved(rectangle(x, z, box.ux, box.uz, 2.5, 0.4))) continue;
        const h = rng.range(1.4, 5.2);
        m.box(x, -0.1, z, box.ux, box.uz, 2.5, 0.22, h, shade(0x8a4f3e, rng.range(0.85, 1.1)), LAYER.stone);
        c.wallBox(x, h / 2, z, 0.24, h / 2 + 0.1, 2.5, Math.atan2(box.ux, box.uz), h < 2.2);
      }
    }
  }
  scatter(c, inner, rng, 14, 7, (x, z) => c.prop(rng.pick(['rock', 'barrel', 'pallet', 'bush', 'spool'] as const), x, z, rng.range(0, 6), rng.range(0.8, 1.3), 0xffffff, 0));
}

// --- Le Val -----------------------------------------------------------------------

/** Rangs de vigne : haies basses, avec un passage tous les cinq mètres. */
function vineyard(c: CityBuilder, f: Face): void {
  const rng = c.rng.fork(`vigne${f.id}`);
  const { box, inner } = yard(f, 4.5);
  const rows = Math.floor((box.short * 2) / 5.2);
  const green = [0x5d7332, 0x68803a, 0x546a2e] as const;
  for (let i = 0; i < rows; i++) {
    const off = (i - (rows - 1) / 2) * 5.2;
    const [ox, oz] = [box.x - box.uz * off, box.z + box.ux * off];
    for (const [a, b] of chords(inner, ox, oz, box.ux, box.uz)) {
      const n = Math.floor((b - a) / 11);
      for (let k = 0; k < n; k++) {
        // Un trou au milieu du rang : on peut couper à travers.
        if (n > 4 && k === Math.floor(n / 2)) continue;
        const t = a + ((k + 0.5) * (b - a)) / n;
        const half = (b - a) / n / 2 - 0.5;
        const [x, z] = [ox + box.ux * t, oz + box.uz * t];
        if (c.isReserved(rectangle(x, z, box.ux, box.uz, half, 0.6))) continue;
        const y = [t - half, t, t + half].map((s) => terrainHeight(ox + box.ux * s, oz + box.uz * s));
        const low = Math.min(...y);
        const h = 1.25 + Math.max(...y) - low + CURB;
        c.detail(x, z).box(x, low, z, box.ux, box.uz, half, 0.32, h, rng.pick(green), LAYER.hedge);
        c.wallBox(x, low + h / 2, z, 0.3, h / 2, half, Math.atan2(box.ux, box.uz), true);
      }
    }
  }
}

/** Champ fauché : bottes de foin, quelques arbres isolés. On peut y rouler. */
function field(c: CityBuilder, f: Face): void {
  const rng = c.rng.fork(`champ${f.id}`);
  const { inner } = yard(f, 7);
  scatter(c, inner, rng, 11, 15, (x, z) => {
    const a = rng.range(0, Math.PI);
    const [ux, uz] = [Math.cos(a), Math.sin(a)];
    const y = terrainHeight(x, z) + CURB + 0.72;
    c.detail(x, z).tube([x - ux * 0.62, y, z - uz * 0.62, x + ux * 0.62, y, z + uz * 0.62], 0.78, 12, 0xc4a45c, LAYER.hedge, 0.78, true);
    c.wallBox(x, y, z, 0.66, 0.75, 0.62, Math.atan2(ux, uz), true);
  });
  scatter(c, inner, rng, 12, 12, (x, z) => c.prop(rng.chance(0.5) ? 'pine' : 'tree', x, z, rng.range(0, 6), rng.range(0.9, 1.35), rng.pick([0xffffff, 0xf0e8c8])));
}

/** Petit avion à hélice, posé sur ses roues. */
function plane(c: CityBuilder, x: number, z: number, yaw: number, tint: number): void {
  const m = c.detail(x, z);
  const [ux, uz] = [Math.sin(yaw), Math.cos(yaw)];
  const at = (a: number, h: number, b: number): [number, number, number] => [x + ux * a + uz * b, CURB + h, z + uz * a - ux * b];
  m.tube([...at(-3.6, 1.55, 0), ...at(-1.6, 1.3, 0), ...at(1.4, 1.25, 0), ...at(2.5, 1.25, 0)], 0.32, 10, 0xe8e6dc, LAYER.paint, 0.55, true);
  m.box(...at(0.6, 1.9, 0), uz, -ux, 5, 0.75, 0.13, tint, LAYER.paint, undefined, undefined, true);
  m.box(...at(-3.4, 1.6, 0), uz, -ux, 1.6, 0.42, 0.08, tint, LAYER.paint, undefined, undefined, true);
  m.box(...at(-3.45, 1.6, 0), ux, uz, 0.45, 0.05, 1.25, tint, LAYER.paint);
  m.box(...at(0.7, 1.35, 0), ux, uz, 0.85, 0.52, 0.58, 0x27383f, LAYER.glass);
  m.box(...at(2.62, 0.4, 0), uz, -ux, 0.06, 0.03, 1.7, 0x1b1d1f, LAYER.metal);
  for (const [a, b] of [[1.9, 0], [-0.2, 0.9], [-0.2, -0.9]]) {
    m.tube([...at(a, 0.24, b - 0.08), ...at(a, 0.24, b + 0.08)], 0.24, 9, 0x17191b, LAYER.plain, 0.24, true);
    beam(m, ...at(a, 0.3, b), ...at(a, 1.1, b * 0.5), 0.04, 0x8b949a, LAYER.metal);
  }
  c.wallBox(x, 1, z, 0.7, 1, 3.6, yaw, true);
}

/** Aérodrome : hangars le long de la piste, avions, tour de contrôle et manche à air. */
function airfield(c: CityBuilder, f: Face): void {
  const rng = c.rng.fork('aerodrome');
  const m = c.sector(-905, 0).solid;
  let i = 0;
  for (const z of [-58, -28, 34]) {
    const points = rectangle(-899, z, 0, 1, 11, 9);
    if (c.isReserved(points, 1)) continue;
    emitBuilding(c, { points, owner: [0, 0, 0, 0], style: ZONES.port.styles[0], zone: 'port', tint: [0x9aa6a2, 0x6f8890, 0xb0a890][i++ % 3], roofTint: 0x7a8488, storeys: 0, floor: CURB, seed: rng.int(0, 255) }, rng);
  }
  for (const [z, yaw, tint] of [[-70, 1.9, 0xb8493a], [-44, 1.6, 0x2f7f86], [-14, 1.75, 0xd9a441], [48, 1.5, 0x35506a]] as const) plane(c, -921, z, -yaw, tint);
  // Tour de contrôle.
  const [tx, tz] = [-903, 4];
  column(m, tx, tz, 0, 11, 2.2, 1.9, 8, 0xd8d3c6, LAYER.concrete, false);
  column(m, tx, tz, 11, 11.5, 3.6, 3.6, 8, 0x9aa0a0, LAYER.concrete);
  column(m, tx, tz, 11.5, 14, 3, 3.4, 8, 0x3f5b63, LAYER.glass, false);
  column(m, tx, tz, 14, 14.6, 3.8, 3.8, 8, 0xb8493a, LAYER.paint);
  beam(m, tx, 14.6, tz, tx, 19, tz, 0.06, 0x8b949a, LAYER.metal);
  c.beacons.push(tx, 19.3, tz);
  c.walls.push({ shape: 'cylinder', x: tx, y: 5, z: tz, radius: 2.2, half: 5.4, low: false });
  c.buildings.push({ footprint: rectangle(tx, tz, 1, 0, 2, 2), y0: 0, y1: 15, zone: 'port' });
  // Manche à air.
  column(m, -930, 74, 0, 6, 0.08, 0.06, 6, 0xd8d3c6, LAYER.paint, false);
  m.tube([-930, 5.7, 74, -928.6, 5.5, 74.6, -927, 5.1, 75.2], 0.34, 8, 0xd06a34, LAYER.paint, 0.16);
  void f;
}

/** Moulin du Val, au sommet de la colline, au milieu de sa vigne. */
function mill(c: CityBuilder, f: Face): void {
  const [x, z] = [VAL_HILL.x - 6, VAL_HILL.z + 14];
  const y = terrainHeight(x, z);
  const m = c.sector(x, z).solid;
  c.reserved.push(rectangle(x, z, 1, 0, 9, 9));
  lathe(m, x, z, [[3.7, y - 0.6], [3.5, y + 1], [2.8, y + 9], [2.9, y + 9.2]], 18, 0xe6dfcf, LAYER.concrete);
  lathe(m, x, z, [[3.2, y + 9.1], [1.7, y + 11.4], [0, y + 12.4]], 18, 0x5b4a3c, LAYER.tiles);
  const hub = y + 9.6;
  beam(m, x, hub, z, x - 0.6, hub + 0.1, z - 3.7, 0.16, 0x4c4137, LAYER.planks);
  for (let i = 0; i < 4; i++) {
    const a = 0.4 + (i * Math.PI) / 2;
    const [dx, dy] = [Math.cos(a), Math.sin(a)];
    const [hx, hz] = [x - 0.6, z - 3.7];
    beam(m, hx, hub, hz, hx + dx * 8, hub + dy * 8, hz, 0.09, 0x4c4137, LAYER.planks);
    // Voilure : une toile claire de part et d'autre du bras.
    const [nx, ny] = [-dy, dx];
    const p = (r: number, w: number): [number, number, number] => [hx + dx * r + nx * w, hub + dy * r + ny * w, hz + 0.05];
    for (const [q0, q1, q2, q3] of [[p(1.6, 0.1), p(1.6, 1.5), p(7.8, 1.5), p(7.8, 0.1)]] as const) {
      m.face(...q0, ...q1, ...q2, ...q3, 0xd8cdb4, LAYER.fence);
      m.face(...q3, ...q2, ...q1, ...q0, 0xd8cdb4, LAYER.fence);
    }
  }
  c.walls.push({ shape: 'cylinder', x, y: y + 4, z, radius: 3.6, half: 5, low: false });
  c.buildings.push({ footprint: rectangle(x, z, 1, 0, 3, 3), y0: y, y1: y + 11, zone: 'val' });
  vineyard(c, f);
}

// --- Les Hauts --------------------------------------------------------------------

/** Observatoire : coupole fendue, aile basse, et l'antenne qui domine la ville. */
function observatory(c: CityBuilder, f: Face): void {
  const rng = c.rng.fork('observatoire');
  const [x, z] = [-462, -752];
  const y = terrainHeight(x, z) + CURB;
  const m = c.sector(x, z).solid;
  column(m, x, z, y - 0.6, y + 6.4, 9.4, 9.2, 28, 0xded6c4, LAYER.concrete, false);
  column(m, x, z, y + 6.4, y + 7, 9.9, 9.9, 28, 0xb9b0a0, LAYER.concrete);
  const R = 8.7;
  const dome: [number, number][] = [];
  for (let i = 0; i <= 7; i++) dome.push([R * Math.cos((i / 7) * (Math.PI / 2)), y + 7 + R * 0.94 * Math.sin((i / 7) * (Math.PI / 2))]);
  lathe(m, x, z, dome, 28, 0xc9d0cf, LAYER.metal);
  // Fente de la coupole, tournée vers la mer.
  for (let i = 0; i < 5; i++) {
    const [r0, h0] = dome[i];
    const [r1, h1] = dome[i + 1];
    m.face(x - 0.9, h0, z + r0 + 0.08, x + 0.9, h0, z + r0 + 0.08, x + 0.9, h1, z + r1 + 0.08, x - 0.9, h1, z + r1 + 0.08, 0x1b2226, LAYER.plain);
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const [px, pz] = [x + Math.cos(a) * 9.35, z + Math.sin(a) * 9.35];
    m.box(px, y + 2, pz, -Math.sin(a), Math.cos(a), 0.7, 0.08, 2.6, 0xd8a45a, LAYER.light);
  }
  c.walls.push({ shape: 'cylinder', x, y: y + 4, z, radius: 9.4, half: 5, low: false });
  c.buildings.push({ footprint: rectangle(x, z, 1, 0, 8, 8), y0: y, y1: y + 14, zone: 'hauts' });
  c.reserved.push(rectangle(x, z, 1, 0, 12, 12));
  // Antenne : quatre tronçons de treillis.
  const [ax, az] = [-484, -778];
  const ay = terrainHeight(ax, az);
  for (const [i, half] of [2.4, 1.8, 1.2, 0.7].entries()) lattice(m, ax, az, ay + i * 15, ay + (i + 1) * 15, half, i % 2 ? 0xd8d2c4 : 0xa8392b, LAYER.lattice);
  beam(m, ax, ay + 60, az, ax, ay + 68, az, 0.09, 0xd8d2c4, LAYER.metal);
  for (const h of [30, 60.5, 68.3]) c.beacons.push(ax, ay + h, az);
  c.wallBox(ax, ay + 4, az, 2.4, 4.5, 2.4);
  c.reserved.push(rectangle(ax, az, 1, 0, 5, 5));
  const { inner } = yard(f, 4);
  scatter(c, inner, rng, 26, 8, (px, pz) => c.prop(rng.chance(0.7) ? 'pine' : 'bench', px, pz, rng.range(0, 6), rng.range(0.9, 1.3)));
}

/** Carrière : tas de pierre, concasseur et son tapis roulant. */
function quarry(c: CityBuilder, f: Face): void {
  const rng = c.rng.fork(`carriere${f.id}`);
  const { box, inner } = yard(f, 5);
  const m = c.sector(box.x, box.z).solid;
  const spec: [number, number][] = [];
  scatter(c, inner, rng, 5, 17, (x, z) => void spec.push([x, z]));
  for (const [i, [x, z]] of spec.entries()) {
    const y = terrainHeight(x, z);
    if (i === 0) {
      block(m, x - 3, z - 2.4, x + 3, z + 2.4, y, y + 7.5, 0xb0752f, LAYER.corrugated);
      c.wallBox(x, y + 3.6, z, 3, 3.9, 2.4);
      c.buildings.push({ footprint: rectangle(x, z, 1, 0, 3, 2.4), y0: y, y1: y + 7.5, zone: 'port' });
      const [bx, bz] = [x + (box.x > x ? 14 : -14), z + 2];
      beam(m, x, y + 7, z, bx, y + 1, bz, 0.4, 0x3a4044, LAYER.metal);
      for (const t of [0.35, 0.7]) beam(m, x + (bx - x) * t, y, z + (bz - z) * t, x + (bx - x) * t, y + 7 - 6 * t, z + (bz - z) * t, 0.1, 0x3a4044, LAYER.metal);
      continue;
    }
    const r = rng.range(5, 8);
    const h = rng.range(3, 5.4);
    lathe(m, x, z, [[r, y - 0.2], [r * 0.62, y + h * 0.5], [r * 0.16, y + h], [0, y + h * 1.03]], 13, rng.pick([0xb8ab94, 0xa69a86, 0xc4b89f]), LAYER.gravel);
    c.walls.push({ shape: 'cylinder', x, y: y + h * 0.4, z, radius: r * 0.72, half: h * 0.6, low: false });
    c.reserved.push(rectangle(x, z, 1, 0, r, r));
  }
  scatter(c, inner, rng, 9, 7, (x, z) => c.prop(rng.pick(['rock', 'rock', 'pallet', 'barrel', 'cone'] as const), x, z, rng.range(0, 6), rng.range(0.8, 1.6), 0xffffff, terrainHeight(x, z)));
}

/** Prairie boisée : pins clairsemés, on roule entre les troncs. */
function pinewood(c: CityBuilder, f: Face): void {
  const rng = c.rng.fork(`pinede${f.id}`);
  scatter(c, yard(f, 4).inner, rng, 24, 9, (x, z) => c.prop(rng.chance(0.75) ? 'pine' : 'bush', x, z, rng.range(0, 6), rng.range(0.9, 1.4)));
}

const BUILDERS: Partial<Record<BlockKind, (c: CityBuilder, f: Face) => void>> = {
  rail, stadium, waste, cite: slabs, vineyard, field, airfield, mill, observatory, quarry,
};

/** Construit un îlot particulier des nouveaux quartiers. Faux si ce n'en est pas un. */
export function buildOutskirt(c: CityBuilder, f: Face, kind: BlockKind): boolean {
  // Les prés du coteau d'origine restent nus.
  if (kind === 'meadow' && f.z < -585) {
    pinewood(c, f);
    return true;
  }
  const build = BUILDERS[kind];
  build?.(c, f);
  return !!build;
}
