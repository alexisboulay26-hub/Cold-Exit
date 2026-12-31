import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, Vector4 } from 'three';
import { CITY } from '../../config/city';
import { lampArm } from '../../config/furniture';
import type { City } from '../../world/city';
import { terrainHeight } from '../../world/terrain';
import { LAMP_MAP_HEIGHT } from '../shared';

/** Cartes de la ville vues de dessus : lumière des lampadaires, leurs têtes (reflets), volumes couverts. */
export interface CityMaps {
  lamp: DataTexture;
  heads: DataTexture;
  cover: DataTexture;
  rect: Vector4;
  dispose(): void;
}

const B = CITY.bounds;
const SPAN = B.maxX - B.minX;

/** Remplit un polygone dans une grille. */
function fill(points: readonly number[], size: number, put: (i: number) => void): void {
  const k = size / SPAN;
  let z0 = Infinity;
  let z1 = -Infinity;
  for (let i = 1; i < points.length; i += 2) {
    z0 = Math.min(z0, points[i]);
    z1 = Math.max(z1, points[i]);
  }
  const r0 = Math.max(0, Math.floor((z0 - B.minZ) * k));
  const r1 = Math.min(size - 1, Math.ceil((z1 - B.minZ) * k));
  for (let r = r0; r <= r1; r++) {
    const z = (r + 0.5) / k + B.minZ;
    const xs: number[] = [];
    for (let i = 0, j = points.length - 2; i < points.length; j = i, i += 2) {
      const za = points[j + 1];
      const zb = points[i + 1];
      if (za > z !== zb > z) xs.push(points[j] + ((z - za) / (zb - za)) * (points[i] - points[j]));
    }
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const c0 = Math.max(0, Math.ceil((xs[i] - B.minX) * k - 0.5));
      const c1 = Math.min(size - 1, Math.floor((xs[i + 1] - B.minX) * k - 0.5));
      for (let c = c0; c <= c1; c++) put(r * size + c);
    }
  }
}

/** Flou en boîte, séparé en deux passes. */
function blur(src: Float32Array, size: number, radius: number): Float32Array {
  const tmp = new Float32Array(src.length);
  const out = new Float32Array(src.length);
  const n = radius * 2 + 1;
  for (let y = 0; y < size; y++) {
    let s = 0;
    for (let x = -radius; x < size; x++) {
      s += x + radius < size ? src[y * size + x + radius] : 0;
      if (x - radius - 1 >= 0) s -= src[y * size + x - radius - 1];
      if (x >= 0) tmp[y * size + x] = s / n;
    }
  }
  for (let x = 0; x < size; x++) {
    let s = 0;
    for (let y = -radius; y < size; y++) {
      s += y + radius < size ? tmp[(y + radius) * size + x] : 0;
      if (y - radius - 1 >= 0) s -= tmp[(y - radius - 1) * size + x];
      if (y >= 0) out[y * size + x] = s / n;
    }
  }
  return out;
}

function texture(data: Uint8Array<ArrayBuffer>, size: number, mipmaps: boolean): DataTexture {
  const t = new DataTexture(data, size, size, RGBAFormat);
  t.magFilter = LinearFilter;
  t.minFilter = mipmaps ? LinearMipmapLinearFilter : LinearFilter;
  t.generateMipmaps = mipmaps;
  t.needsUpdate = true;
  return t;
}

const byte = (v: number): number => Math.max(0, Math.min(255, Math.round(v * 255)));

export function makeCityMaps(city: City, size: number): CityMaps {
  const k = size / SPAN;
  const light = new Float32Array(size * size * 3);
  const heads = new Float32Array(size * size * 3);
  for (const l of city.lamps) {
    const arm = lampArm(l.kind);
    const x = (l.x + l.dx * arm - B.minX) * k;
    const z = (l.z + l.dz * arm - B.minZ) * k;
    // Couleur en lumière linéaire.
    const c = [16, 8, 0].map((s) => Math.pow(((l.color >> s) & 255) / 255, 2.2) * l.power);
    const splat = (target: Float32Array, radius: number, sharp: number, gain: number): void => {
      const r = radius * k;
      for (let j = Math.max(0, Math.floor(z - r)); j <= Math.min(size - 1, Math.ceil(z + r)); j++) {
        for (let i = Math.max(0, Math.floor(x - r)); i <= Math.min(size - 1, Math.ceil(x + r)); i++) {
          const d2 = ((i + 0.5 - x) ** 2 + (j + 0.5 - z) ** 2) / (r * r);
          if (d2 >= 1) continue;
          const w = Math.pow(1 - d2, sharp) * gain;
          const o = (j * size + i) * 3;
          target[o] += c[0] * w;
          target[o + 1] += c[1] * w;
          target[o + 2] += c[2] * w;
        }
      }
    };
    splat(light, l.radius, 2, 0.9);
    splat(heads, 3, 1.5, 1);
  }

  const a = new Uint8Array(size * size * 4);
  const h = new Uint8Array(size * size * 4);
  // Altitude du sol : échantillonnée sur une grille grossière, puis interpolée.
  const coarse = 129;
  const ground = new Float32Array(coarse * coarse);
  for (let j = 0; j < coarse; j++) for (let i = 0; i < coarse; i++) ground[j * coarse + i] = terrainHeight(B.minX + (SPAN * i) / (coarse - 1), B.minZ + (SPAN * j) / (coarse - 1));
  for (let j = 0; j < size; j++) {
    const v = ((j + 0.5) / size) * (coarse - 1);
    const v0 = Math.min(coarse - 2, Math.floor(v));
    for (let i = 0; i < size; i++) {
      const u = ((i + 0.5) / size) * (coarse - 1);
      const u0 = Math.min(coarse - 2, Math.floor(u));
      const [fu, fv] = [u - u0, v - v0];
      const g0 = ground[v0 * coarse + u0] * (1 - fu) + ground[v0 * coarse + u0 + 1] * fu;
      const g1 = ground[(v0 + 1) * coarse + u0] * (1 - fu) + ground[(v0 + 1) * coarse + u0 + 1] * fu;
      const o = j * size + i;
      a[o * 4] = byte(Math.sqrt(light[o * 3]));
      a[o * 4 + 1] = byte(Math.sqrt(light[o * 3 + 1]));
      a[o * 4 + 2] = byte(Math.sqrt(light[o * 3 + 2]));
      a[o * 4 + 3] = byte((g0 * (1 - fv) + g1 * fv) / LAMP_MAP_HEIGHT);
      h[o * 4] = byte(Math.sqrt(heads[o * 3]));
      h[o * 4 + 1] = byte(Math.sqrt(heads[o * 3 + 1]));
      h[o * 4 + 2] = byte(Math.sqrt(heads[o * 3 + 2]));
      h[o * 4 + 3] = 255;
    }
  }

  // Volumes couverts : altitude du plafond (élargie), obscurité et éclairage (flous), pied des murs.
  const ceiling = new Float32Array(size * size);
  const inside = new Float32Array(size * size);
  const lit = new Float32Array(size * size);
  const wall = new Float32Array(size * size);
  const grow = 4;
  for (const r of city.interiors) {
    fill(r.points, size, (i) => {
      inside[i] = 1;
      lit[i] = r.light;
      const x = i % size;
      const y = Math.floor(i / size);
      for (let dy = -grow; dy <= grow; dy += 2) {
        for (let dx = -grow; dx <= grow; dx += 2) {
          const q = (y + dy) * size + x + dx;
          if (q >= 0 && q < ceiling.length) ceiling[q] = Math.max(ceiling[q], r.ceiling);
        }
      }
    });
  }
  for (const b of city.buildings) if (b.y0 < terrainHeight(b.footprint[0], b.footprint[1]) + 1) fill(b.footprint, size, (i) => (wall[i] = 1));
  const soft = Math.max(1, Math.round(1.6 * k));
  const inside2 = blur(inside, size, soft);
  const lit2 = blur(lit, size, soft);
  const wall2 = blur(blur(wall, size, soft), size, soft);
  const c = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    c[i * 4] = byte(ceiling[i] / LAMP_MAP_HEIGHT);
    c[i * 4 + 1] = byte(inside2[i]);
    c[i * 4 + 2] = byte(lit2[i]);
    c[i * 4 + 3] = byte(wall2[i]);
  }
  const maps = { lamp: texture(a, size, false), heads: texture(h, size, true), cover: texture(c, size, false) };
  return {
    ...maps,
    rect: new Vector4(B.minX, B.minZ, 1 / SPAN, 1 / SPAN),
    dispose: (): void => {
      maps.lamp.dispose();
      maps.heads.dispose();
      maps.cover.dispose();
    },
  };
}
