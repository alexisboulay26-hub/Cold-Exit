import { AUDIO } from '../config/audio';
import type { Clip } from './dsp';
import { Studio } from './studio';

const M = AUDIO.music;
const BEAT = 60 / M.tempo;
const STEP = BEAT / 4;
const BAR = BEAT * 4;
/** Durée d'une phrase, en échantillons : chaque couche en contient un nombre entier, elles restent donc ensemble. */
const PHRASE = Math.round(BAR * M.phrase * AUDIO.rate);
export const musicLength = (layer: Layer): number => (PHRASE * M.bars[layer]) / M.phrase;

/** Couches : pouls sourd, puis rythme et basse, puis poursuite. */
export type Layer = 0 | 1 | 2;

/** Grille d'accords en ré mineur : fondamentale grave, notes de l'accord, et la note qui le colore. */
const CHORDS = [
  { root: 38, notes: [62, 65, 69], color: 76 },
  { root: 38, notes: [62, 65, 69], color: 72 },
  { root: 34, notes: [62, 65, 70], color: 72 },
  { root: 34, notes: [60, 65, 70], color: 69 },
  { root: 31, notes: [62, 67, 70], color: 69 },
  { root: 31, notes: [62, 67, 70], color: 74 },
  { root: 33, notes: [61, 64, 69], color: 67 },
  { root: 33, notes: [61, 64, 69], color: 70 },
] as const;

function calm(d: Studio, bar: number): void {
  const c = CHORDS[bar % M.phrase];
  const t = bar * BAR;
  const second = bar >= M.phrase;
  // Nappe : l'accord et sa couleur, qui s'ouvre et se referme lentement.
  if (bar % 2 === 0) {
    [...c.notes, c.color].forEach((n, i) => d.tone('sawtooth', n - (i === 3 ? 0 : 12), t, BAR * 1.75, i === 3 ? 0.02 : 0.034, { attack: 1.1, release: 1.5, spread: 6, pan: (i - 1.5) * 0.3, cut: { from: 420, top: 1350, to: 560, q: 0.5 }, hall: 0.5 }));
  }
  // Pouls grave en croches, un temps sur deux plus discret.
  for (let i = 0; i < 8; i++) {
    const soft = i % 2 ? 0.5 : i % 4 === 0 ? 1 : 0.8;
    const at = t + i * BEAT * 0.5;
    d.tone('sine', c.root, at, 0.13, 0.1 * soft, { attack: 0.008, release: 0.16 });
    d.tone('triangle', c.root + 12, at, 0.08, 0.13 * soft, { attack: 0.006, release: 0.16, cut: { from: 1600, to: 380 } });
  }
  for (let s = 2; s < 16; s += 2) if (s % 4 === 2 || s === 12) d.hat(t + s * STEP, 0.03, s % 4 === 2 ? 0.03 : 0.017, s % 8 === 2 ? 0.35 : -0.3);
  // Motif de lames : la seconde phrase répond à la première.
  const N = [c.notes[0], c.notes[1], c.notes[2], c.color] as const;
  const line = bar % 2 === 0 ? (second ? [[2, 3], [5, 2], [8, 1]] : bar % 4 === 0 ? [[4, 2], [7, 3]] : []) : second ? [[0, 1], [3, 2], [6, 3], [10, 2], [14, 1]] : [[3, 0], [6, 1], [10, 2], [13, 1]];
  for (const [s, k] of line) d.bell(N[k], t + s * STEP, 0.12, k % 2 ? 0.25 : -0.25);
}

function tense(d: Studio, bar: number): void {
  const pattern = [0, -1, 12, 0, -1, 12, 0, 10, 0, -1, 12, 0, 7, -1, 10, 12];
  const c = CHORDS[bar % M.phrase];
  const t = bar * BAR;
  for (const b of [0, 1, 2, 3]) d.kick(t + b * BEAT, 0.34);
  for (const b of [1, 3]) d.snare(t + b * BEAT, 0.2);
  for (let s = 0; s < 16; s++) {
    const at = t + s * STEP;
    const accent = s % 4 === 0 ? 1 : s % 2 === 0 ? 0.8 : 0.62;
    d.hat(at, s % 4 === 2 ? 0.075 : 0.026, (s % 4 === 2 ? 0.05 : 0.026) * accent, s % 2 ? -0.3 : 0.3);
    if (pattern[s] < 0) continue;
    const note = c.root + pattern[s];
    // Basse : une corde qui claque, et la même note pure dessous.
    d.tone('sawtooth', note, at, STEP * 0.7, 0.13 * accent, { release: 0.07, duck: true, cut: { from: 1900 * accent + bar * 50, to: 320, q: 1.8 } });
    d.tone('sine', note, at, STEP * 0.75, 0.1 * accent, { release: 0.07, duck: true });
  }
  // Cordes étouffées, en fond, qui se répondent.
  for (const [s, k] of [[2, 0], [5, 1], [8, 2], [11, 1], [14, 2]] as const) d.tone('sawtooth', c.notes[k], t + s * STEP, 0.06, 0.062, { release: 0.17, pan: k % 2 ? 0.5 : -0.5, duck: true, cut: { from: 1800, to: 480, q: 1.2 }, hall: 0.22, echo: 0.2 });
}

function chase(d: Studio, bar: number): void {
  const c = CHORDS[bar % M.phrase];
  const t = bar * BAR;
  // Cordes frottées en doubles croches.
  for (let s = 0; s < 16; s++) {
    const n = [c.notes[0], c.notes[1], c.notes[2], c.notes[1]][s % 4];
    const accent = s % 4 === 0 ? 1 : 0.66;
    d.tone('sawtooth', n + (s % 8 >= 6 ? 12 : 0), t + s * STEP, STEP * 0.55, 0.034 * accent, { attack: 0.012, release: 0.09, spread: 9, cut: { from: 1100, top: 2700, to: 900 }, hall: 0.3 });
  }
  // Cuivres synthétiques, à contretemps : le son s'ouvre pendant l'attaque.
  for (const s of bar % 2 ? [0, 6, 10] : [0, 3, 6]) {
    [c.notes[0] - 12, ...c.notes].forEach((n, i) => d.tone('sawtooth', n, t + s * STEP, STEP * 1.3, i ? 0.034 : 0.045, { attack: 0.022, release: 0.2, spread: 8, pan: (i - 1.5) * 0.25, cut: { from: 500, top: 2400, to: 650, q: 0.8 }, hall: 0.34 }));
  }
  // Mélodie, dans la seconde moitié de la phrase.
  if (bar >= 4) {
    const up = bar % 2 ? 12 : 0;
    for (const [s, k, long] of [[0, 2, 3], [4, 1, 1.6], [6, 2, 2], [8, 0, 3], [12, 1, 3.4]] as const) {
      const note = c.notes[k] + up;
      d.tone('sawtooth', note, t + s * STEP, STEP * long, 0.03, { attack: 0.03, release: 0.24, spread: 5, vibrato: true, cut: { from: 900, top: 2600, to: 1300 }, hall: 0.35, echo: 0.24 });
      d.tone('triangle', note, t + s * STEP, STEP * long, 0.04, { attack: 0.02, release: 0.24, vibrato: true });
    }
  }
  for (const s of [2, 6, 10, 14]) d.hit(t + s * STEP, { type: 'high', from: 5600, to: 6400 }, 0.13, 0.036, 0.2);
  // Toms qui descendent en fin de phrase, cymbale au début de la suivante.
  if (bar % 4 === 3) for (let i = 0; i < 6; i++) d.thump(t + BAR - (6 - i) * STEP, 210 - i * 18, 105 - i * 8, 0.2, 0.13 + i * 0.022, 0.5 - i * 0.2);
  if (bar % 4 === 0) d.hit(t, { type: 'high', from: 5200, to: 3600, q: 0.5 }, 1.5, 0.075, -0.1, 0.3);
}

const SCORES = [calm, tense, chase] as const;

/** Calcule une couche, prête à tourner en boucle. */
export function renderLayer(layer: Layer): Clip {
  const studio = new Studio(`musique-${layer}`, musicLength(layer), BEAT);
  for (let bar = 0; bar < M.bars[layer]; bar++) SCORES[layer](studio, bar);
  return studio.mix(M.rms[layer], M.peak);
}

/** Ce que la musique doit savoir de la fuite. */
export interface Tension {
  /** Menu ou pause : la première couche seule, étouffée. */
  menu: boolean;
  spotted: boolean;
  level: number;
  /** Distance du poursuivant le plus proche (m). */
  nearest: number;
  /** Jauge d'arrestation, de 0 à 1. */
  arrest: number;
}

/** Volume voulu de chaque couche, de 0 à 1. */
export function layerLevels(t: Tension, out: number[]): number[] {
  if (t.menu) {
    out[0] = 1;
    out[1] = out[2] = 0;
    return out;
  }
  const close = t.nearest < M.close;
  out[0] = t.spotted ? 0.75 : 1;
  out[1] = t.spotted ? 1 : t.level >= 3 ? 0.7 : t.level === 2 ? 0.45 : 0;
  out[2] = t.spotted && (t.level >= 2 || close || t.arrest > 0.15) ? 1 : 0;
  return out;
}
