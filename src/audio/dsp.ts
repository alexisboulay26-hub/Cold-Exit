import { AUDIO } from '../config/audio';
import { TAU } from '../core/math';
import { Rng } from '../core/rng';

/** Outils de calcul du son, en nombres : aucun navigateur requis. */

/** Son calculé : un ou deux canaux, et leur fréquence d'échantillonnage. */
export interface Clip {
  channels: Float32Array<ArrayBuffer>[];
  rate: number;
}

export type Samples = Float32Array<ArrayBuffer>;

export const samples = (time: number, rate: number = AUDIO.rate): number => Math.max(1, Math.round(time * rate));

export type Shape = 'low' | 'high' | 'band' | 'peak';

export interface FilterOptions {
  q?: number;
  /** Pour `peak` : force de la bosse (dB). */
  gain?: number;
  /** Le son tourne en boucle : le filtre arrive au début dans l'état où il finit. */
  loop?: boolean;
  rate?: number;
}

/** Filtre du second ordre, appliqué sur place. */
export function filter(x: Samples, shape: Shape, freq: number, o: FilterOptions = {}): Samples {
  const rate = o.rate ?? AUDIO.rate;
  const w = (TAU * Math.min(freq, rate * 0.45)) / rate;
  const cos = Math.cos(w);
  const alpha = Math.sin(w) / (2 * (o.q ?? Math.SQRT1_2));
  const A = 10 ** ((o.gain ?? 0) / 40);
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let a0 = 1 + alpha;
  let a2 = 1 - alpha;
  const a1 = -2 * cos;
  if (shape === 'low') {
    b1 = 1 - cos;
    b0 = b2 = b1 / 2;
  } else if (shape === 'high') {
    b1 = -(1 + cos);
    b0 = b2 = -b1 / 2;
  } else if (shape === 'band') {
    b0 = alpha;
    b2 = -alpha;
  } else {
    b0 = 1 + alpha * A;
    b1 = -2 * cos;
    b2 = 1 - alpha * A;
    a0 = 1 + alpha / A;
    a2 = 1 - alpha / A;
  }
  const [B0, B1, B2, A1, A2] = [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
  let z1 = 0;
  let z2 = 0;
  const n = x.length;
  const tour = (from: number, write: boolean): void => {
    for (let i = from; i < n; i++) {
      const v = x[i];
      const y = B0 * v + z1;
      z1 = B1 * v - A1 * y + z2;
      z2 = B2 * v - A2 * y;
      if (write) x[i] = y;
    }
  };
  if (o.loop) tour(Math.max(0, n - samples(0.4, rate)), false);
  tour(0, true);
  return x;
}

export function white(n: number, rng: Rng): Samples {
  const x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = rng.range(-1, 1);
  return x;
}

/** Bruit rose, en boucle : même énergie dans chaque octave, bien plus doux à l'oreille qu'un bruit blanc. */
export function pink(n: number, rng: Rng): Samples {
  const src = white(n, rng);
  const x = new Float32Array(n);
  let a = 0;
  let b = 0;
  let c = 0;
  const from = Math.max(0, n - 12000);
  for (let k = from - n; k < n; k++) {
    const v = src[k < 0 ? k + n : k];
    a = 0.99765 * a + v * 0.099046;
    b = 0.963 * b + v * 0.2965164;
    c = 0.57 * c + v * 1.0526913;
    if (k >= 0) x[k] = (a + b + c + v * 0.1848) * 0.22;
  }
  return x;
}

/** Pas de calcul des modulations lentes (échantillons). */
const COARSE = 32;

/**
 * Fluctuation lente et irrégulière, de moyenne nulle et d'écart type 1, qui boucle sans couture : une somme
 * d'ondes faisant chacune un nombre entier de tours.
 */
export function wander(n: number, low: number, high: number, rng: Rng, rate: number = AUDIO.rate): (i: number) => number {
  const length = n / rate;
  const m = Math.max(4, Math.ceil(n / COARSE));
  const curve = new Float32Array(m);
  const waves = 9;
  for (let k = 0; k < waves; k++) {
    const turns = Math.max(1, Math.round(rng.range(low, high) * length));
    const phase = rng.range(0, TAU);
    for (let i = 0; i < m; i++) curve[i] += Math.sin(phase + (TAU * turns * i) / m) * Math.sqrt(2 / waves);
  }
  const scale = m / n;
  return (i) => {
    const at = i * scale;
    const k = Math.floor(at);
    const a = curve[k % m];
    return a + (curve[(k + 1) % m] - a) * (at - k);
  };
}

/** Ajoute à `out` une version de `x` retardée et assourdie, repliée en boucle si besoin : un mur qui renvoie le son. */
export function reflect(out: Samples, x: Samples, delay: number, gain: number, loop: boolean): void {
  const d = samples(delay);
  const n = out.length;
  let y = 0;
  // En boucle, le filtre arrive au début dans l'état où il finit.
  for (let i = loop ? -Math.min(n - d, 480) : d; i < n; i++) {
    const k = i - d;
    y += (x[k < 0 ? k + n : k] - y) * 0.16;
    if (i >= 0) out[i] += y * gain;
  }
}

const peakOf = (channels: readonly Samples[]): number => {
  let m = 1e-9;
  for (const x of channels) for (const v of x) m = Math.max(m, Math.abs(v));
  return m;
};

const scale = (channels: readonly Samples[], k: number): void => {
  for (const x of channels) for (let i = 0; i < x.length; i++) x[i] *= k;
};

/** Ramène la crête à `peak`, la même échelle pour tous les canaux. */
export function toPeak<C extends readonly Samples[]>(channels: C, peak: number): C {
  scale(channels, peak / peakOf(channels));
  return channels;
}

/** Ramène le niveau moyen à `rms`, sans que la crête dépasse `most`. */
export function toLevel<C extends readonly Samples[]>(channels: C, rms: number, most = 0.98): C {
  let sum = 0;
  let n = 0;
  for (const x of channels) {
    n += x.length;
    for (const v of x) sum += v * v;
  }
  scale(channels, Math.min(rms / Math.sqrt(sum / n + 1e-18), most / peakOf(channels)));
  return channels;
}

/** Retire la composante continue. */
export function center(x: Samples): Samples {
  let m = 0;
  for (const v of x) m += v;
  m /= x.length;
  for (let i = 0; i < x.length; i++) x[i] -= m;
  return x;
}

/** Arrondit les crêtes comme un haut-parleur qui force. `amount` : 0 pour ne rien changer. */
export function warm(x: Samples, amount: number): Samples {
  const k = 1 + amount;
  const top = Math.tanh(k);
  for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * k) / top;
  return x;
}

/** Fondu d'entrée et de sortie, pour qu'un son ponctuel ne claque pas (s). */
export function edges(x: Samples, enter: number, leave: number): Samples {
  const a = samples(enter);
  const b = samples(leave);
  const n = x.length;
  for (let i = 0; i < a && i < n; i++) x[i] *= i / a;
  for (let i = 0; i < b && i < n; i++) x[n - 1 - i] *= i / b;
  return x;
}
