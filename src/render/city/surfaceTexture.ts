import { DataArrayTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat } from 'three';
import { fbm, noise, puddleRelief } from '../../core/noise';
import { hash2 } from '../../core/rng';

/** Taille réelle d'un carreau de texture (m), par couche. La couche 0 est un bruit doux à grande échelle. */
export const LAYER_SIZE = [48, 4, 2.4, 3, 6, 3, 5, 5, 2, 2.2, 3, 2, 3.2, 2] as const;
const LAYERS = LAYER_SIZE.length;

const smooth = (t: number): number => t * t * (3 - 2 * t);

/** Bloc arrondi dans une cellule : 0 dans le joint, 1 au centre. */
function pad(fx: number, fy: number, jx: number, jy: number, round: number): number {
  const x = Math.min(fx, 1 - fx);
  const y = Math.min(fy, 1 - fy);
  const a = Math.min(1, Math.max(0, (x - jx) / round));
  const b = Math.min(1, Math.max(0, (y - jy) / round));
  return smooth(Math.min(a, b) * 0.6 + a * b * 0.4);
}

/** Pour chaque couche : [clarté relative, hauteur]. */
const PAINTERS: ((u: number, v: number) => [number, number])[] = [
  // Bruit à grande échelle, pour casser la répétition et creuser les flaques.
  (u, v) => [0.5 + (fbm(u, v, 3, 5, 11) - 0.5) * 1.1, puddleRelief(u, v)],
  // Enrobé : grain fin, quelques gravillons clairs.
  (u, v) => {
    const g = noise(u * 128, v * 128, 128, 3);
    const c = fbm(u, v, 4, 4, 5);
    const pebble = g > 0.86 ? 0.18 : 0;
    return [0.44 + (g - 0.5) * 0.16 + (c - 0.5) * 0.18 + pebble, g * 0.5 + 0.25];
  },
  // Pavés décalés, bombés.
  (u, v) => {
    const row = Math.floor(v * 12);
    const x = u * 12 + (row % 2) * 0.5;
    const cx = Math.floor(x) % 12;
    const h = pad(x - Math.floor(x), v * 12 - row, 0.05, 0.05, 0.26);
    const t = hash2(cx, row, 9);
    return [0.24 + h * (0.2 + t * 0.2) + (noise(u * 64, v * 64, 64, 2) - 0.5) * 0.08, h];
  },
  // Dalles de trottoir, pose à joints décalés.
  (u, v) => {
    const row = Math.floor(v * 6);
    const x = u * 4 + (row % 2) * 0.5;
    const cx = Math.floor(x) % 4;
    const h = pad(x - Math.floor(x), v * 6 - row, 0.008, 0.012, 0.03);
    const t = hash2(cx, row, 21);
    return [0.3 + h * (0.16 + t * 0.09) + (fbm(u, v, 8, 4, 23) - 0.5) * 0.16, 0.2 + h * 0.6 + noise(u * 100, v * 100, 100, 6) * 0.1];
  },
  // Béton coulé, joints de dilatation et taches.
  (u, v) => {
    const joint = pad((u * 2) % 1, (v * 2) % 1, 0.003, 0.003, 0.008);
    const c = fbm(u, v, 3, 5, 31);
    return [0.3 + joint * 0.18 + (c - 0.5) * 0.3 + (noise(u * 110, v * 110, 110, 4) - 0.5) * 0.06, 0.3 + joint * 0.4 + c * 0.2];
  },
  // Herbe.
  (u, v) => {
    const a = noise(u * 90, v * 60, 30, 8);
    const c = fbm(u, v, 4, 5, 41);
    return [0.3 + a * 0.2 + (c - 0.5) * 0.4 + 0.08, a];
  },
  // Terre et cailloux.
  (u, v) => {
    const c = fbm(u, v, 5, 5, 51);
    const p = noise(u * 46, v * 46, 46, 52);
    return [0.42 + (c - 0.5) * 0.42 + (p > 0.8 ? 0.16 : 0), c * 0.6 + (p > 0.8 ? 0.4 : 0)];
  },
  // Sable ridé.
  (u, v) => {
    const w = Math.sin((v * 22 + fbm(u, v, 3, 3, 61) * 2.4) * Math.PI * 2) * 0.5 + 0.5;
    return [0.44 + w * 0.06 + (noise(u * 120, v * 120, 120, 63) - 0.5) * 0.14, w * 0.6 + 0.2];
  },
  // Planches.
  (u, v) => {
    const k = Math.floor(u * 14);
    const f = u * 14 - k;
    const joint = Math.min(1, Math.min(f, 1 - f) / 0.06);
    const grain = noise(u * 120, v * 5 + k * 1.7, 120, 71);
    const t = hash2(k, 0, 72);
    return [0.2 + joint * (0.2 + t * 0.12) + (grain - 0.5) * 0.14, joint * 0.8 + grain * 0.2];
  },
  // Tuiles : rangs superposés, ondulées.
  (u, v) => {
    const row = Math.floor(v * 7);
    const f = v * 7 - row;
    const x = u * 10 + (row % 2) * 0.5;
    const w = Math.abs(Math.sin(x * Math.PI));
    const t = hash2(Math.floor(x) % 10, row, 81);
    const lip = f < 0.1 ? f / 0.1 : 1;
    return [0.24 + lip * (0.12 + w * 0.12) + t * 0.1 + (fbm(u, v, 4, 3, 82) - 0.5) * 0.14, (1 - f) * 0.5 + w * 0.45];
  },
  // Gravier de toiture.
  (u, v) => {
    const g = noise(u * 84, v * 84, 84, 91);
    return [0.34 + g * 0.24 + (fbm(u, v, 3, 4, 92) - 0.5) * 0.24, g];
  },
  // Tôle ondulée, coulures.
  (u, v) => {
    const w = Math.sin(u * 10 * Math.PI * 2) * 0.5 + 0.5;
    const drip = noise(u * 40, v * 2, 40, 101);
    return [0.36 + w * 0.14 + (drip - 0.5) * 0.14, w];
  },
  // Pierre de taille.
  (u, v) => {
    const row = Math.floor(v * 8);
    const x = u * 4 + (row % 2) * 0.5;
    const cx = Math.floor(x) % 4;
    const h = pad(x - Math.floor(x), v * 8 - row, 0.012, 0.03, 0.08);
    const t = hash2(cx, row, 111);
    const c = fbm(u, v, 10, 4, 112);
    return [0.22 + h * (0.18 + t * 0.14) + (c - 0.5) * 0.26, h * 0.7 + c * 0.3];
  },
  // Haie taillée.
  (u, v) => {
    const a = noise(u * 34, v * 34, 34, 121);
    const b = noise(u * 68, v * 68, 68, 122);
    return [0.2 + a * 0.3 + b * 0.22, a * 0.6 + b * 0.4];
  },
];

/**
 * Textures de sol et de volumes, calculées au chargement.
 * Rouge : clarté (0,5 = neutre). Vert, bleu : pente. Alpha : hauteur.
 */
export function makeSurfaceTexture(size: number, anisotropy: number): DataArrayTexture {
  const data = new Uint8Array(size * size * 4 * LAYERS);
  const height = new Float32Array(size * size);
  for (let layer = 0; layer < LAYERS; layer++) {
    const paint = PAINTERS[layer];
    const base = layer * size * size * 4;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const [l, h] = paint((x + 0.5) / size, (y + 0.5) / size);
        const i = y * size + x;
        height[i] = h;
        data[base + i * 4] = Math.max(0, Math.min(255, l * 255));
        data[base + i * 4 + 3] = Math.max(0, Math.min(255, h * 255));
      }
    }
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = y * size + x;
        const dx = height[y * size + ((x + 1) % size)] - height[y * size + ((x + size - 1) % size)];
        const dy = height[((y + 1) % size) * size + x] - height[((y + size - 1) % size) * size + x];
        data[base + i * 4 + 1] = Math.max(0, Math.min(255, 127.5 - dx * 127));
        data[base + i * 4 + 2] = Math.max(0, Math.min(255, 127.5 - dy * 127));
      }
    }
  }
  const t = new DataArrayTexture(data, size, size, LAYERS);
  t.format = RGBAFormat;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = anisotropy;
  t.needsUpdate = true;
  return t;
}
