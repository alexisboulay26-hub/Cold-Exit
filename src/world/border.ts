import { CITY } from '../config/city';
import { GROUND_TINTS } from '../config/facades';
import { clamp, lerp } from '../core/math';
import { hash2 } from '../core/rng';
import type { CityBuilder } from './build';
import { LAYER } from './mesh';
import type { Face } from './outline';
import { terrainHeight } from './terrain';

/** Bords de la ville : plage, quais, coteau boisé. Chaque bord porte un muret et une limite invisible. */
type EdgeKind = 'beach' | 'quay' | 'hill' | 'none';

interface Station {
  x: number;
  z: number;
  /** Direction vers l'extérieur, lissée. */
  ox: number;
  oz: number;
}

/** Profils : distance au bord, altitude relative. */
const BEACH = [[0.4, -0.3], [9, -0.75], [21, -1.6], [33, -2.7], [60, -7]] as const;
const HILLSIDE = [[0.3, 1.3], [5, 3.1], [17, 7.4], [42, 14.5], [85, 20], [150, 17]] as const;
const STEP = 11;

const wobble = (x: number, z: number): number => {
  const f = (a: number, b: number): number => {
    const xi = Math.floor(a);
    const zi = Math.floor(b);
    const u = a - xi;
    const v = b - zi;
    const s = u * u * (3 - 2 * u);
    const t = v * v * (3 - 2 * v);
    return lerp(lerp(hash2(xi, zi, 3), hash2(xi + 1, zi, 3), s), lerp(hash2(xi, zi + 1, 3), hash2(xi + 1, zi + 1, 3), s), t);
  };
  return f(x / 37, z / 37) * 0.7 + f(x / 13, z / 13) * 0.3 - 0.5;
};

function kindOf(f: Face, owner: number, water: boolean): EdgeKind {
  if (owner < 0) return 'none';
  const e = f.sides[owner].edge;
  if (e.type === 'bridge' || e.type === 'seam') return 'none';
  if (water) return 'quay';
  return e.border ?? 'quay';
}

interface Run {
  kind: EdgeKind;
  points: number[];
}

/** Regroupe les côtés consécutifs de même nature. */
function runsOf(f: Face, water: boolean): Run[] {
  const n = f.inner.owner.length;
  const kinds = f.inner.owner.map((o) => kindOf(f, o, water));
  // Un angle prend la nature d'un de ses voisins, quai de préférence.
  for (let i = 0; i < n; i++) {
    if (f.inner.owner[i] >= 0) continue;
    let p = i;
    let q = i;
    while (f.inner.owner[p] < 0) p = (p + n - 1) % n;
    while (f.inner.owner[q] < 0) q = (q + 1) % n;
    const a = kindOf(f, f.inner.owner[p], water);
    const b = kindOf(f, f.inner.owner[q], water);
    kinds[i] = a === b ? a : a === 'none' ? b : b === 'none' ? a : a === 'quay' || b === 'quay' ? 'quay' : a;
  }
  let first = 0;
  for (let i = 0; i < n; i++) {
    if (kinds[i] !== kinds[(i + n - 1) % n]) {
      first = i;
      break;
    }
  }
  const runs: Run[] = [];
  for (let k = 0; k < n; k++) {
    const i = (first + k) % n;
    const j = (i + 1) % n;
    let r = runs[runs.length - 1];
    if (!r || r.kind !== kinds[i]) {
      r = { kind: kinds[i], points: [f.inner.points[i * 2], f.inner.points[i * 2 + 1]] };
      runs.push(r);
    }
    r.points.push(f.inner.points[j * 2], f.inner.points[j * 2 + 1]);
  }
  return runs;
}

/** Rééchantillonne une ligne et calcule ses normales vers la droite, lissées sur `window` mètres. */
function stationsOf(points: readonly number[], window: number): Station[] {
  const xs: number[] = [];
  const zs: number[] = [];
  for (let i = 0; i + 3 < points.length; i += 2) {
    const [ax, az, bx, bz] = [points[i], points[i + 1], points[i + 2], points[i + 3]];
    const l = Math.hypot(bx - ax, bz - az);
    if (l < 0.02) continue;
    const n = Math.max(1, Math.round(l / STEP));
    for (let k = 0; k < n; k++) {
      xs.push(ax + ((bx - ax) * k) / n);
      zs.push(az + ((bz - az) * k) / n);
    }
  }
  xs.push(points[points.length - 2]);
  zs.push(points[points.length - 1]);
  const s = [0];
  for (let i = 1; i < xs.length; i++) s.push(s[i - 1] + Math.hypot(xs[i] - xs[i - 1], zs[i] - zs[i - 1]));
  return xs.map((x, i) => {
    let ox = 0;
    let oz = 0;
    for (let k = 0; k + 1 < xs.length; k++) {
      const mid = (s[k] + s[k + 1]) / 2;
      const w = Math.max(0, 1 - Math.abs(mid - s[i]) / window) * (s[k + 1] - s[k]);
      const touching = k === i || k === i - 1 ? 0.001 : 0;
      const l = s[k + 1] - s[k] || 1;
      ox -= ((zs[k + 1] - zs[k]) / l) * (w + touching);
      oz += ((xs[k + 1] - xs[k]) / l) * (w + touching);
    }
    const l = Math.hypot(ox, oz) || 1;
    return { x, z: zs[i], ox: ox / l, oz: oz / l };
  });
}

/** Nappe de terrain le long du bord, suivant un profil. */
function apron(c: CityBuilder, line: readonly Station[], profile: readonly (readonly [number, number])[], relief: number, layer: number, tintOf: (k: number) => number): void {
  const height = (p: Station, k: number): number => {
    const [d, y] = profile[k];
    const x = p.x + p.ox * d;
    const z = p.z + p.oz * d;
    return terrainHeight(p.x, p.z) + y + wobble(x, z) * relief * clamp(d / 20, 0, 1);
  };
  for (let i = 0; i + 1 < line.length; i++) {
    const m = c.sector(line[i].x, line[i].z).ground;
    const ids: number[][] = [];
    for (const p of [line[i], line[i + 1]]) {
      const row: number[] = [];
      profile.forEach(([d], k) => {
        const x = p.x + p.ox * d;
        const z = p.z + p.oz * d;
        const y = height(p, k);
        // Pente transversale : elle suffit à éclairer la nappe.
        const a = Math.max(0, k - 1);
        const b = Math.min(profile.length - 1, k + 1);
        const g = (height(p, b) - height(p, a)) / (profile[b][0] - profile[a][0]);
        const l = Math.hypot(1, g);
        row.push(m.vertex(x, y, z, (-p.ox * g) / l, 1 / l, (-p.oz * g) / l, x, z, tintOf(k), layer));
      });
      ids.push(row);
    }
    for (let k = 0; k + 1 < profile.length; k++) {
      m.orientedUp(ids[0][k], ids[0][k + 1], ids[1][k + 1]);
      m.orientedUp(ids[0][k], ids[1][k + 1], ids[1][k]);
    }
  }
}

/** Muret continu, épaisseur vers l'extérieur, avec son collider. */
function parapet(c: CityBuilder, line: readonly Station[], height: number, thickness: number, tint: number, layer: number, solid: boolean): void {
  for (let i = 0; i + 1 < line.length; i++) {
    const p = line[i];
    const q = line[i + 1];
    const m = c.sector(p.x, p.z).solid;
    const ya = terrainHeight(p.x, p.z) + CITY.curb - 0.05;
    const yb = terrainHeight(q.x, q.z) + CITY.curb - 0.05;
    const h = height + 0.05;
    const l = Math.hypot(q.x - p.x, q.z - p.z);
    const nx = (-(q.z - p.z) / l) * thickness;
    const nz = ((q.x - p.x) / l) * thickness;
    // Intérieur à gauche du trajet : la face côté ville se lit de q vers p.
    m.wall(q.x, q.z, p.x, p.z, yb, ya, yb + h, ya + h, tint, layer);
    m.wall(p.x + nx, p.z + nz, q.x + nx, q.z + nz, ya - 1, yb - 1, ya + h, yb + h, tint, layer);
    m.face(p.x, ya + h, p.z, q.x, yb + h, q.z, q.x + nx, yb + h, q.z + nz, p.x + nx, ya + h, p.z + nz, tint, layer);
    m.face(p.x + nx, ya + h, p.z + nz, q.x + nx, yb + h, q.z + nz, q.x, yb + h, q.z, p.x, ya + h, p.z, tint, layer);
    const y = Math.min(ya, yb);
    if (solid) c.wallLine(p.x + nx / 2, p.z + nz / 2, q.x + nx / 2, q.z + nz / 2, y - 0.6, h + 0.6 + Math.abs(yb - ya), thickness, true);
    c.walls.push({ shape: 'limit', ax: p.x + nx, az: p.z + nz, bx: q.x + nx, bz: q.z + nz, y });
  }
}

/** Mur de quai jusque sous l'eau, avec un couronnement clair. */
function quayWall(c: CityBuilder, line: readonly Station[]): void {
  for (let i = 0; i + 1 < line.length; i++) {
    const p = line[i];
    const q = line[i + 1];
    const m = c.sector(p.x, p.z).solid;
    const ya = terrainHeight(p.x, p.z) + CITY.curb;
    const yb = terrainHeight(q.x, q.z) + CITY.curb;
    m.wall(p.x, p.z, q.x, q.z, CITY.seaLevel - 1.5, CITY.seaLevel - 1.5, ya - 0.35, yb - 0.35, GROUND_TINTS.quay, LAYER.stone);
    m.wall(p.x, p.z, q.x, q.z, ya - 0.35, yb - 0.35, ya, yb, 0xb0a898, LAYER.concrete);
  }
}

function border(c: CityBuilder, f: Face, water: boolean): void {
  const rng = c.rng.fork(`bord${f.id}`);
  for (const r of runsOf(f, water)) {
    if (r.kind === 'none') continue;
    const line = stationsOf(r.points, r.kind === 'hill' ? 90 : 1);
    if (line.length < 2) continue;
    if (r.kind === 'quay') {
      quayWall(c, line);
      const port = line[line.length >> 1].x > 330;
      parapet(c, line, port ? 0.42 : 0.58, port ? 0.35 : 0.42, port ? 0xb8963f : 0xa89f8f, port ? LAYER.concrete : LAYER.stone, true);
      for (let i = 1; i < line.length; i += 2) c.prop('bollardQuay', line[i].x - line[i].ox * 0.9, line[i].z - line[i].oz * 0.9, 0, 1, 0x2d3236);
    } else if (r.kind === 'beach') {
      parapet(c, line, 0.55, 0.42, 0xc2b69f, LAYER.stone, true);
      apron(c, line, BEACH, 0.5, LAYER.sand, (k) => (k >= 3 ? 0x8f7d5e : k === 2 ? 0xb8a37b : GROUND_TINTS.sand));
      for (let i = 2; i + 2 < line.length; i++) {
        const p = line[i];
        const d = rng.range(6, 24);
        const x = p.x + p.ox * d;
        const z = p.z + p.oz * d;
        const y = -0.35 - d * 0.07;
        if (rng.chance(0.5)) c.prop('umbrella', x, z, rng.range(0, 6), 1, rng.pick([0xc25b3f, 0x2f7f86, 0xd9a441, 0xe8e2d2]), y);
        else if (rng.chance(0.16)) c.prop('boat', x, z, rng.range(0, 6), 1, rng.pick([0x2d6a7a, 0xb8493a, 0xe6dfcf]), y);
      }
    } else {
      parapet(c, line, 1.3, 0.5, 0x8f8674, LAYER.stone, true);
      apron(c, line, HILLSIDE, 5, LAYER.grass, (k) => (k < 2 ? 0x66713f : 0x4d5f36));
      for (const p of line) {
        for (let k = 0; k < 7; k++) {
          const d = 7 + 74 * Math.pow(rng.next(), 1.4);
          const e = rng.range(-6, 6);
          const x = p.x + p.ox * d - p.oz * e;
          const z = p.z + p.oz * d + p.ox * e;
          let y = 0;
          for (let q = 0; q + 1 < HILLSIDE.length; q++) {
            const [d0, y0] = HILLSIDE[q];
            const [d1, y1] = HILLSIDE[q + 1];
            if (d >= d0 && d <= d1) y = lerp(y0, y1, (d - d0) / (d1 - d0));
          }
          y += terrainHeight(p.x, p.z) + wobble(x, z) * 5 * clamp(d / 20, 0, 1) - 0.4;
          c.prop('forest', x, z, rng.range(0, 6.28), rng.range(0.75, 1.5), rng.pick([0x41552f, 0x4d6136, 0x38492b, 0x5a6638]), y);
        }
      }
    }
  }
}

/** Pourtour de la ville et rives du canal. */
export function buildBorder(c: CityBuilder): void {
  c.outline.faces.forEach((f, i) => {
    if (f.outer) border(c, f, false);
    else if (c.kinds[i] === 'water') border(c, f, true);
  });
}
