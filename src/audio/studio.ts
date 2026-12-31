import { AUDIO } from '../config/audio';
import { clamp01, TAU } from '../core/math';
import { Rng } from '../core/rng';
import { filter, samples, toLevel, type Clip, type Samples } from './dsp';

/**
 * Petit studio de musique, en nombres : des voix, une salle et un écho. Tout tourne en boucle, si bien que la
 * fin d'un morceau s'enchaîne sur son début. Chaque note ne coûte que sa propre durée.
 */
const R = AUDIO.rate;

const hz = (note: number): number => 440 * 2 ** ((note - 69) / 12);

/** Filtre qui bouge pendant la note. */
export interface Cut {
  type?: 'low' | 'high' | 'band';
  from: number;
  /** Fréquence atteinte à la fin de l'attaque, si le filtre s'ouvre d'abord. */
  top?: number;
  to: number;
  q?: number;
}

export interface Note {
  attack?: number;
  release?: number;
  /** Côté, de −1 à 1. */
  pan?: number;
  cut?: Cut;
  /** Part envoyée dans la salle et dans l'écho. */
  hall?: number;
  echo?: number;
  /** Deux oscillateurs désaccordés, l'un à gauche, l'autre à droite (centièmes de demi-ton). */
  spread?: number;
  vibrato?: boolean;
  /** S'efface un instant à chaque temps, sous la grosse caisse. */
  duck?: boolean;
}

type Wave = 'sine' | 'triangle' | 'sawtooth';

/** Pas de mise à jour des filtres et du vibrato (échantillons). */
const CONTROL = 16;

/** Arrondit le saut d'une dent de scie : sans cela, l'aigu grésille. */
function blep(p: number, inc: number): number {
  if (p < inc) {
    const t = p / inc;
    return t + t - t * t - 1;
  }
  if (p > 1 - inc) {
    const t = (p - 1) / inc;
    return t * t + t + t + 1;
  }
  return 0;
}

export class Studio {
  readonly length: number;
  private readonly rng: Rng;
  private readonly beat: number;
  private readonly dry: [Samples, Samples];
  private readonly ducked: [Samples, Samples];
  private readonly hall: Samples;
  private readonly echo: Samples;

  /** `length` : durée de la boucle en échantillons ; `beat` : durée d'un temps (s). */
  constructor(seed: string, length: number, beat: number) {
    this.length = length;
    this.beat = beat;
    this.rng = new Rng(seed);
    const track = (): Samples => new Float32Array(length);
    this.dry = [track(), track()];
    this.ducked = [track(), track()];
    this.hall = track();
    this.echo = track();
  }

  /** Une voix : `source` donne l'échantillon brut, puis viennent le filtre, l'enveloppe, la place et les envois. */
  private voice(at: number, time: number, gain: number, o: Note, pan: number, source: (i: number) => number): void {
    const attack = samples(o.attack ?? 0.005);
    const release = (o.release ?? 0.1) * R;
    const held = Math.max(attack, samples(time));
    const end = held + Math.round(release * 1.6);
    const fall = Math.exp(-4.5 / release);
    const start = Math.round(at * R);
    const n = this.length;
    const [L, Rt] = o.duck ? this.ducked : this.dry;
    const angle = ((pan + 1) * Math.PI) / 4;
    const left = Math.cos(angle) * gain;
    const right = Math.sin(angle) * gain;
    const hall = (o.hall ?? 0) * gain;
    const echo = (o.echo ?? 0) * gain;
    const { cut } = o;
    const k = 1 / (cut?.q ?? 0.7);
    const type = cut?.type ?? 'low';
    const moving = held + release * 0.7;
    let a1 = 0;
    let a2 = 0;
    let a3 = 0;
    let s1 = 0;
    let s2 = 0;
    let level = 1;
    for (let i = 0; i < end; i++) {
      let v = source(i);
      if (cut) {
        if (i % CONTROL === 0) {
          const f = cut.top && i < attack ? cut.from * (cut.top / cut.from) ** (i / attack) : (cut.top ?? cut.from) * (cut.to / (cut.top ?? cut.from)) ** clamp01((i - (cut.top ? attack : 0)) / moving);
          const g = Math.tan((Math.PI * Math.min(f, R * 0.4)) / R);
          a1 = 1 / (1 + g * (g + k));
          a2 = g * a1;
          a3 = g * a2;
        }
        const v3 = v - s2;
        const v1 = a1 * s1 + a2 * v3;
        const v2 = s2 + a2 * s1 + a3 * v3;
        s1 = 2 * v1 - s1;
        s2 = 2 * v2 - s2;
        v = type === 'low' ? v2 : type === 'band' ? v1 * k : v - k * v1 - v2;
      }
      if (i < attack) v *= i / attack;
      else if (i > held) v *= level *= fall;
      // Les derniers échantillons descendent jusqu'à zéro.
      if (end - i < 64) v *= (end - i) / 64;
      const p = (start + i) % n;
      L[p] += v * left;
      Rt[p] += v * right;
      this.hall[p] += v * hall;
      this.echo[p] += v * echo;
    }
  }

  tone(wave: Wave, note: number, at: number, time: number, gain: number, o: Note = {}): void {
    for (const side of o.spread ? [-1, 1] : [0]) {
      const base = (hz(note) * 2 ** ((side * (o.spread ?? 0)) / 1200)) / R;
      const rise = Math.max(0.12, time) * R;
      let inc = base;
      let p = o.spread ? this.rng.next() : 0;
      this.voice(at, time, gain, o, Math.max(-1, Math.min(1, (o.pan ?? 0) + side * 0.45)), (i) => {
        if (o.vibrato && i % CONTROL === 0) inc = base * (1 + 0.0052 * Math.min(1, i / rise) * Math.sin((TAU * 5.4 * i) / R));
        p += inc;
        if (p >= 1) p -= 1;
        if (wave === 'sine') return Math.sin(TAU * p);
        if (wave === 'triangle') return p < 0.25 ? 4 * p : p < 0.75 ? 2 - 4 * p : 4 * p - 4;
        return 2 * p - 1 - blep(p, inc);
      });
    }
  }

  /** Lame frappée : une onde pure, brillante un court instant. */
  bell(note: number, at: number, gain: number, pan: number, ring = 0.9): void {
    const f = hz(note) / R;
    let depth = 1.38;
    const settle = Math.exp(-1 / (0.05 * R));
    this.voice(at, 0, gain, { attack: 0.004, release: ring, hall: 0.3, echo: 0.42 }, pan, (i) => {
      depth *= settle;
      return Math.sin(TAU * f * i + (0.12 + depth) * 0.5 * Math.sin(TAU * f * 2 * i));
    });
  }

  /** Percussion grave : la hauteur tombe d'un coup. */
  thump(at: number, from: number, to: number, time: number, gain: number, pan = 0): void {
    const drop = time * 0.3 * R;
    let p = 0;
    this.voice(at, 0.02, gain, { attack: 0.002, release: time }, pan, (i) => {
      p += (from * (to / from) ** Math.min(1, i / drop)) / R;
      return Math.sin(TAU * p);
    });
  }

  hit(at: number, cut: Cut, time: number, gain: number, pan = 0, hall = 0): void {
    const { rng } = this;
    this.voice(at, 0.0035, gain, { attack: 0.0015, release: time, cut, hall }, pan, () => rng.next() * 2 - 1);
  }

  /** Grosse caisse : un coup rond, une attaque feutrée. */
  kick(at: number, gain: number): void {
    this.thump(at, 128, 49, 0.26, gain);
    this.hit(at, { from: 2600, to: 900 }, 0.012, gain * 0.2);
  }

  /** Caisse claire : un corps, un timbre, et un peu de salle. */
  snare(at: number, gain: number): void {
    this.thump(at, 235, 172, 0.09, gain * 0.55);
    this.hit(at, { type: 'band', from: 1900, to: 1500, q: 0.55 }, 0.13, gain * 1.3, 0, 0.3);
    this.hit(at + 0.004, { type: 'high', from: 4600, to: 4600 }, 0.07, gain * 0.3, 0, 0.1);
  }

  /** Charley : souffle très court, en retrait. */
  hat(at: number, time: number, gain: number, pan: number): void {
    this.hit(at, { type: 'high', from: 6800, to: 7600 }, time, gain, pan);
  }

  /** Salle moyenne : des échos de plus en plus serrés, dont les aigus s'éteignent d'abord. */
  private room(): void {
    const n = this.length;
    const from = -Math.min(n, samples(2.2));
    const x = filter(this.hall, 'high', 190, { loop: true });
    [0, 1].forEach((side) => {
      const combs = [1557, 1617, 1491, 1422, 1277, 1356].map((d) => ({ line: new Float32Array(Math.round(d * (R / 44100)) + side * 25), at: 0, low: 0 }));
      const smears = [225, 556, 441].map((d) => ({ line: new Float32Array(Math.round(d * (R / 44100)) + side * 17), at: 0 }));
      const out = this.dry[side];
      for (let i = from; i < n; i++) {
        const v = x[i < 0 ? i + n : i];
        let y = 0;
        for (const c of combs) {
          const o = c.line[c.at];
          c.low = o * 0.62 + c.low * 0.38;
          c.line[c.at] = v + c.low * 0.8;
          if (++c.at === c.line.length) c.at = 0;
          y += o;
        }
        for (const s of smears) {
          const o = s.line[s.at];
          s.line[s.at] = y + o * 0.5;
          y = o - y * 0.5;
          if (++s.at === s.line.length) s.at = 0;
        }
        if (i >= 0) out[i] += y * 0.16;
      }
    });
  }

  /** Écho en croches pointées, de plus en plus sourd, qui passe d'un côté à l'autre. */
  private repeats(): void {
    const n = this.length;
    const d = samples(this.beat * 0.75);
    const lines = [new Float32Array(d), new Float32Array(d)];
    const k = 1 - Math.exp((-TAU * 1900) / R);
    let low = 0;
    let at = 0;
    for (let i = -Math.min(n, d * 8); i < n; i++) {
      const [l, r] = [lines[0][at], lines[1][at]];
      low += (this.echo[i < 0 ? i + n : i] + r * 0.36 - low) * k;
      lines[0][at] = low;
      lines[1][at] = l;
      if (++at === d) at = 0;
      if (i < 0) continue;
      this.dry[0][i] += l * 0.85 + r * 0.3;
      this.dry[1][i] += r * 0.85 + l * 0.3;
    }
  }

  /** Mélange final, au niveau demandé. */
  mix(rms: number, peak: number): Clip {
    this.repeats();
    this.room();
    const span = this.beat * R;
    this.ducked.forEach((x, side) => {
      const out = this.dry[side];
      for (let i = 0; i < x.length; i++) out[i] += x[i] * (0.62 + 0.38 * Math.min(1, (i % span) / (span * 0.55)));
      filter(out, 'high', 30, { loop: true });
    });
    return { channels: toLevel(this.dry, rms, peak), rate: R };
  }
}
