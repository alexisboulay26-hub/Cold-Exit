import { AUDIO, type EngineVoice } from '../config/audio';
import { clamp, clamp01, lerp, smoothstep, TAU } from '../core/math';
import { Rng } from '../core/rng';
import { center, edges, filter, pink, reflect, samples, toLevel, toPeak, wander, warm, white, type Clip, type Samples } from './dsp';

/** Synthèse des sons courts et des boucles, en nombres : aucun navigateur requis. */
const R = AUDIO.rate;

const clip = (channels: Samples[], rate: number = R): Clip => ({ channels, rate });

/** Deux canaux tirés de la même recette, avec leur propre hasard : le son prend de la largeur. */
const both = (make: (side: 0 | 1) => Samples): Samples[] => [make(0), make(1)];

/** Ajoute un son bref dans une boucle, en repassant par le début. */
function drop(x: Samples, at: number, long: number, wave: (i: number, u: number) => number): void {
  const n = x.length;
  for (let i = 0; i < long; i++) x[(at + i) % n] += wave(i, i / long);
}

// --- moteurs ---------------------------------------------------------------------------

export interface EngineLoop extends Clip {
  /** Régime exact de la boucle (tr/min) : un nombre entier de cycles dans un nombre entier d'échantillons. */
  rpm: number;
}

/**
 * Une boucle de moteur à un régime donné, gaz ouverts (`power`) ou fermés. Chaque explosion fait sonner
 * l'échappement : une bouffée grave, puis ses résonances. Les deux versions d'un même régime partagent leurs
 * irrégularités, et toutes les boucles commencent au même point du cycle : on passe de l'une à l'autre sans
 * que rien ne s'annule.
 */
export function engineLoop(voice: EngineVoice, rpm: number, power: boolean, seed: string): EngineLoop {
  const E = AUDIO.engine;
  const { cylinders } = voice;
  const cycles = Math.max(2, Math.round((E.loop * rpm) / 120));
  const n = Math.round((cycles * 120 * R) / rpm);
  const gap = n / (cycles * cylinders);
  // La force de chaque cylindre appartient au moteur ; les irrégularités, au régime.
  const own = new Rng(`${seed}-cylindres`);
  const force = Array.from({ length: cylinders }, () => own.range(0.8, 1.12));
  const rng = new Rng(`${seed}-${rpm}`);
  const sway = power ? 0.05 : 0.12;
  const shots = Array.from({ length: cycles * cylinders }, (_, k) => {
    const c = k % cylinders;
    return { at: (((k + (c % 2 ? voice.uneven : 0) + rng.range(-0.008, 0.008)) * gap) % n + n) % n, force: force[c] * (1 + sway * rng.range(-1, 1)) };
  });
  const puff = samples(power ? 0.0026 : 0.0044);
  const channels = both((side) => {
    const x = new Float32Array(n);
    // Réponse de l'échappement à une explosion. Les aigus diffèrent un peu d'un côté à l'autre.
    const long = samples(0.05);
    const ring = new Float32Array(long);
    for (let i = 0; i < puff; i++) ring[i] = Math.sin((Math.PI * i) / puff) * (1 - i / puff) * 1.3;
    voice.pipe.forEach(([freq, gain, ms], k) => {
      const f = freq * (1 + (side ? 1 : -1) * 0.004 * k);
      const g = gain * (power ? 1 : (voice.pipe[0][0] / freq) ** 0.55);
      const decay = (ms / 1000) * R;
      for (let i = 0; i < long; i++) ring[i] += Math.sin((TAU * f * i) / R) * Math.exp(-i / decay) * g;
    });
    for (let i = 0; i < 480; i++) ring[long - 1 - i] *= i / 480;
    for (const { at, force: a } of shots) {
      const k = Math.floor(at);
      const t = at - k;
      let last = 0;
      for (let i = 0; i < long; i++) {
        x[(k + i) % n] += a * (ring[i] * (1 - t) + last * t);
        last = ring[i];
      }
    }
    // Souffle des gaz : il respire avec les explosions.
    const breath = filter(filter(white(n, new Rng(`${seed}-souffle-${side}`)), 'low', power ? 2600 : 1100, { loop: true }), 'high', 260, { loop: true });
    const fade = Math.exp(-1 / (0.0035 * R));
    const push = new Float32Array(n);
    for (const s of shots) push[Math.floor(s.at) % n] += s.force;
    let e = 0;
    const level = voice.growl * (power ? 1.5 : 0.7);
    for (let i = -Math.min(n, samples(0.05)); i < n; i++) {
      e = e * fade + push[i < 0 ? i + n : i];
      if (i >= 0) x[i] += breath[i] * e * level;
    }
    return x;
  });
  for (const x of channels) {
    filter(x, 'high', 42, { loop: true });
    filter(x, 'low', power ? voice.bright : voice.bright * 0.36, { loop: true, q: 0.62 });
  }
  toPeak(channels, 0.9);
  if (power) for (const x of channels) warm(x, voice.growl);
  for (const x of channels) center(x);
  return { ...clip(toLevel(channels, power ? E.rms.power : E.rms.coast)), rpm: (120 * cycles * R) / n };
}

// --- boucles d'ambiance ------------------------------------------------------------------

/** Les sons graves n'ont pas besoin de tous les échantillons. */
const LOW_RATE = R / 2;

/** Vent sur la carrosserie : un souffle rose, qui forcit et retombe. */
export function wind(length: number, seed: string): Clip {
  const n = samples(length, LOW_RATE);
  return clip(toLevel(both((side) => {
    const rng = new Rng(`${seed}-${side}`);
    const o = { loop: true, rate: LOW_RATE };
    const x = filter(filter(filter(pink(n, rng), 'low', 1100, o), 'high', 110, o), 'peak', 430, { ...o, q: 0.9, gain: 5 });
    const gust = wander(n, 0.25, 1.6, rng, LOW_RATE);
    for (let i = 0; i < n; i++) x[i] *= 1 + 0.16 * gust(i);
    return x;
  }), 0.2), LOW_RATE);
}

/** Roulement des pneus : grave, avec le grain de la chaussée. */
export function rolling(length: number, seed: string): Clip {
  const n = samples(length, LOW_RATE);
  return clip(toLevel(both((side) => {
    const rng = new Rng(`${seed}-${side}`);
    const o = { loop: true, rate: LOW_RATE };
    const x = filter(filter(pink(n, rng), 'low', 420, o), 'high', 48, o);
    const grain = wander(n, 5, 24, rng, LOW_RATE);
    for (let i = 0; i < n; i++) x[i] *= 1 + 0.18 * grain(i);
    return x;
  }), 0.2), LOW_RATE);
}

/** Pluie sur la ville : un rideau doux, et des gouttes proches réparties à gauche et à droite. */
export function rainfall(length: number, seed: string): Clip {
  const n = samples(length);
  return clip(toLevel(both((side) => {
    const rng = new Rng(`${seed}-${side}`);
    const x = filter(filter(pink(n, rng), 'low', 6200, { loop: true }), 'high', 650, { loop: true });
    for (let k = 0; k < length * 55; k++) {
      const f = rng.range(900, 3400);
      const a = rng.range(0.15, 0.7) ** 2 * 0.5;
      // Une goutte monte un peu en s'écrasant.
      drop(x, Math.floor(rng.next() * n), samples(rng.range(0.004, 0.014)), (i, u) => Math.sin((TAU * f * (1 + u * 0.35) * i) / R) * a * Math.sin(Math.PI * Math.min(1, u * 5) * 0.5) * (1 - u) ** 2);
    }
    return x;
  }), 0.16));
}

/** Gouttes sur le toit de la voiture : petits coups sourds et serrés. */
export function roofRain(length: number, seed: string): Clip {
  const n = samples(length, LOW_RATE);
  return clip(toLevel(both((side) => {
    const rng = new Rng(`${seed}-${side}`);
    const x = new Float32Array(n);
    for (let k = 0; k < length * 210; k++) {
      const f = rng.range(170, 640);
      const a = rng.range(0.1, 1) ** 2;
      const decay = rng.range(0.004, 0.012) * LOW_RATE;
      drop(x, Math.floor(rng.next() * n), Math.floor(decay * 5), (i) => Math.sin((TAU * f * i) / LOW_RATE) * Math.exp(-i / decay) * a);
    }
    return filter(x, 'low', 1500, { loop: true, rate: LOW_RATE });
  }), 0.16, 0.9), LOW_RATE);
}

/** Gravier et terre sous les roues. */
export function gravel(length: number, seed: string): Clip {
  const n = samples(length);
  return clip(toLevel(both((side) => {
    const rng = new Rng(`${seed}-${side}`);
    const x = filter(pink(n, rng), 'low', 700, { loop: true });
    for (let k = 0; k < length * 260; k++) {
      const a = rng.next() ** 3 * 1.3;
      drop(x, Math.floor(rng.next() * n), samples(rng.range(0.003, 0.014)), (_, u) => rng.range(-1, 1) * a * Math.min(1, u * 8) * (1 - u) ** 2);
    }
    return filter(filter(x, 'low', 2700, { loop: true }), 'high', 90, { loop: true });
  }), 0.18, 0.92));
}

/**
 * Crissement de pneu : la gomme accroche et relâche plusieurs centaines de fois par seconde. Une note instable
 * et ses harmoniques, un peu rugueuse, doublée d'une deuxième roue qui glisse autrement.
 */
export function squeal(length: number, seed: string): Clip {
  const n = samples(length);
  const out = both(() => new Float32Array(n));
  const wheels = [[690, 1, 0.3], [872, 0.62, 0.72], [1046, 0.3, 0.5]] as const;
  wheels.forEach(([pitch, gain, side], k) => {
    const rng = new Rng(`${seed}-${k}`);
    const bend = wander(n, 0.7, 5, rng);
    const shiver = wander(n, 18, 46, rng);
    const rough = wander(n, 26, 75, rng);
    const swell = wander(n, 1, 6, rng);
    // Un nombre entier de périodes sur la boucle, quelles que soient les variations.
    let turns = 0;
    const freq = (i: number): number => pitch * (1 + 0.028 * bend(i) + 0.007 * shiver(i));
    for (let i = 0; i < n; i++) turns += freq(i) / R;
    const fit = Math.round(turns) / turns;
    let phase = 0;
    for (let i = 0; i < n; i++) {
      phase += (freq(i) / R) * fit;
      const p = TAU * phase;
      const v = Math.sin(p) + 0.5 * Math.sin(2 * p + 0.6) + 0.3 * Math.sin(3 * p + 1.9) + 0.13 * Math.sin(4 * p + 0.4) + 0.07 * Math.sin(5 * p);
      const a = gain * Math.max(0.12, 1 + 0.22 * rough(i) + 0.2 * swell(i));
      out[0][i] += v * a * Math.cos((side * Math.PI) / 2);
      out[1][i] += v * a * Math.sin((side * Math.PI) / 2);
    }
  });
  out.forEach((x, side) => {
    const air = filter(white(n, new Rng(`${seed}-air-${side}`)), 'band', 1500, { q: 0.6, loop: true });
    for (let i = 0; i < n; i++) x[i] += air[i] * 0.55;
    filter(x, 'low', 3400, { loop: true });
  });
  return clip(toLevel(out, 0.2));
}

/** Tôle qui frotte contre un mur. */
export function scraping(length: number, seed: string): Clip {
  const n = samples(length);
  return clip(toLevel(both((side) => {
    const rng = new Rng(`${seed}-${side}`);
    const src = pink(n, rng);
    const out = new Float32Array(n);
    for (const [f, q, g] of [[310, 3, 1.4], [640, 6, 1.6], [1130, 9, 1.5], [1790, 10, 1.1], [2560, 9, 0.6]] as const) {
      const band = filter(Float32Array.from(src), 'band', f * (side ? 1.03 : 1), { q, loop: true });
      // Chaque résonance accroche et relâche à son rythme.
      const grip = wander(n, 9, 34, rng);
      for (let i = 0; i < n; i++) out[i] += band[i] * g * Math.max(0, 0.75 + 0.45 * grip(i));
    }
    return filter(out, 'low', 3800, { loop: true });
  }), 0.18, 0.92));
}

/** Avertisseur à deux tons, un tour complet : deux trompes légèrement désaccordées, et les façades qui répondent. */
export function twoTone(low: number, high: number, beat: number): Clip {
  const half = samples(beat);
  const n = half * 2;
  const glide = samples(0.02);
  // Distance au changement de ton le plus proche, qui se fait en glissant.
  const mixAt = (i: number): number => {
    const from = i < half ? i : i - half;
    const near = from < half - from ? from : from - half;
    const rise = smoothstep(-glide, glide, near);
    return i < half ? (near < 0 ? rise : 1 - rise) : near < 0 ? 1 - rise : rise;
  };
  const dry = new Float32Array(n);
  [0, 2].forEach((extra, k) => {
    let turns = 0;
    const freq = (i: number): number => lerp(low, high, mixAt(i));
    for (let i = 0; i < n; i++) turns += freq(i) / R;
    const fit = (Math.round(turns) + extra) / turns;
    let phase = k * 0.21;
    for (let i = 0; i < n; i++) {
      const f = freq(i) * fit;
      phase += f / R;
      let v = 0;
      for (let h = 1; h <= 8; h++) {
        const hf = f * h;
        v += (Math.sin(TAU * h * phase + h * h * 0.7) / h ** 0.85) * (1 + 0.5 * Math.exp(-(((hf - 950) / 420) ** 2))) / (1 + (hf / 1900) ** 4);
      }
      const at = i % half;
      const near = Math.min(at, half - at) / glide;
      dry[i] += v * (1 - 0.35 * Math.exp(-near * near));
    }
  });
  const out = Float32Array.from(dry);
  reflect(out, dry, 0.067, 0.34, true);
  reflect(out, dry, 0.151, 0.24, true);
  reflect(out, dry, 0.263, 0.15, true);
  return clip(toLevel([center(out)], 0.25));
}

/** Klaxon : deux notes tenues, en boucle. */
export function horn(): Clip {
  const n = samples(0.5);
  const dry = new Float32Array(n);
  for (const [f, g] of [[372, 1], [468, 0.85]] as const) {
    for (let h = 1; h <= 9; h++) {
      const a = (g / h ** 0.75) / (1 + ((f * h) / 2100) ** 4);
      for (let i = 0; i < n; i++) dry[i] += Math.sin((TAU * f * h * i) / R + h * 1.3) * a;
    }
  }
  const out = Float32Array.from(dry);
  reflect(out, dry, 0.071, 0.22, true);
  return clip(toLevel([out], 0.22));
}

// --- sons ponctuels ------------------------------------------------------------------------

/** Choc de tôle. `weight` : 0 touchette, 1 collision violente. */
export function crash(weight: number, seed: string): Clip {
  const rng = new Rng(seed);
  const n = samples(lerp(0.34, 1.7, weight));
  const out = both(() => new Float32Array(n));
  const add = (at: number, pan: number, v: number): void => {
    out[0][at] += v * Math.cos((pan * Math.PI) / 2) * Math.SQRT2;
    out[1][at] += v * Math.sin((pan * Math.PI) / 2) * Math.SQRT2;
  };
  // Coup sourd : ce que l'on sent dans le ventre.
  const deep = lerp(0.04, 0.13, weight) * R;
  let phase = 0;
  for (let i = 0; i < n; i++) {
    phase += (TAU * lerp(58, 175, Math.exp(-i / (0.032 * R)))) / R;
    add(i, 0.5, Math.sin(phase) * Math.exp(-i / deep) * lerp(0.4, 0.72, weight));
  }
  // Caisse qui encaisse.
  const body = filter(filter(white(n, rng), 'low', lerp(620, 1150, weight), {}), 'high', 130);
  const thud = lerp(0.02, 0.085, weight) * R;
  for (let i = 0; i < n; i++) add(i, 0.5, body[i] * Math.exp(-i / thud) * 2.6);
  // Tôle qui sonne : des partiels sans rapport entre eux, les aigus s'éteignent plus vite.
  for (let k = 0; k < 16; k++) {
    const f = 190 * 14 ** rng.next();
    const decay = rng.range(0.03, 0.11) * (0.5 + weight) * (300 / (f + 300) + 0.35) * R;
    const a = rng.range(0.1, 0.36) * (400 / (f + 400)) ** 0.4;
    const p = rng.range(0, TAU);
    const pan = rng.range(0.15, 0.85);
    for (let i = 0; i < Math.min(n, decay * 7); i++) add(i, pan, Math.sin(p + (TAU * f * i) / R) * Math.exp(-i / decay) * a);
  }
  // Froissement, serré au début puis de plus en plus rare.
  const folds = both(() => new Float32Array(n));
  for (let k = 0; k < 7 + 75 * weight; k++) {
    const at = Math.floor(rng.next() ** 2.2 * n * 0.55);
    const long = samples(rng.range(0.004, 0.034));
    const a = rng.range(0.15, 0.9) * (1 - (at / n) * 1.4);
    const pan = rng.next();
    for (let i = 0; i < long && at + i < n; i++) {
      const v = rng.range(-1, 1) * a * Math.min(1, i / 40) * (1 - i / long) ** 2;
      folds[0][at + i] += v * (1 - pan);
      folds[1][at + i] += v * pan;
    }
  }
  folds.forEach((x, side) => {
    filter(filter(x, 'low', lerp(1900, 3600, weight)), 'high', 280);
    for (let i = 0; i < n; i++) out[side][i] += x[i] * 2.4;
  });
  // Débris qui retombent après un gros choc.
  if (weight > 0.5) {
    for (let k = 0; k < 34 * weight; k++) {
      const at = samples(rng.range(0.14, 0.95) * lerp(0.6, 1, weight));
      const f = rng.range(1300, 4300);
      const decay = rng.range(0.006, 0.03) * R;
      const a = rng.range(0.02, 0.1) * (1 - at / n);
      const pan = rng.next();
      for (let i = 0; i < decay * 6 && at + i < n; i++) add(at + i, pan, Math.sin((TAU * f * i) / R) * Math.exp(-i / decay) * a);
    }
  }
  for (const x of out) {
    const dry = Float32Array.from(x);
    reflect(x, dry, 0.058, 0.2, false);
    reflect(x, dry, 0.117, 0.12, false);
  }
  toPeak(out, 0.95);
  for (const x of out) edges(warm(x, 0.7), 0.0006, 0.06);
  return clip(toPeak(out, 0.92));
}

/** Verre qui éclate et retombe. */
export function shatter(seed: string): Clip {
  const rng = new Rng(seed);
  const n = samples(1.1);
  const out = both(() => new Float32Array(n));
  for (let k = 0; k < 64; k++) {
    const at = Math.floor(rng.next() ** 2.6 * n * 0.72);
    const f = rng.range(1900, 6400);
    const decay = rng.range(0.008, 0.07) * R;
    const a = rng.range(0.08, 0.5) * (1 - at / n) * (2600 / (f + 1200));
    const pan = rng.next();
    for (let i = 0; i < decay * 6 && at + i < n; i++) {
      const v = Math.sin((TAU * f * i) / R) * Math.exp(-i / decay) * a * Math.min(1, i / 24);
      out[0][at + i] += v * (1 - pan);
      out[1][at + i] += v * pan;
    }
  }
  const burst = filter(filter(white(samples(0.09), rng), 'low', 4600), 'high', 900);
  burst.forEach((v, i) => {
    const e = v * (1 - i / burst.length) ** 2 * 0.7;
    out[0][i] += e;
    out[1][i] += e;
  });
  for (const x of out) edges(filter(x, 'low', 7200), 0.0006, 0.08);
  return clip(toPeak(out, 0.7));
}

/** Portière qui claque : le signal de départ. */
export function door(seed: string): Clip {
  const rng = new Rng(seed);
  const n = samples(0.42);
  const x = new Float32Array(n);
  for (const [f, g, ms] of [[84, 0.8, 52], [138, 0.8, 40], [226, 0.72, 26], [405, 0.46, 16], [720, 0.22, 10]] as const) {
    for (let i = 0; i < n; i++) x[i] += Math.sin((TAU * f * i) / R) * Math.exp((-i / R) * (1000 / ms)) * g;
  }
  const thud = filter(white(n, rng), 'low', 900);
  for (let i = 0; i < n; i++) x[i] += thud[i] * Math.exp(-i / (0.014 * R)) * 2.6;
  // La serrure s'enclenche juste après.
  const latch = filter(filter(white(samples(0.02), rng), 'low', 3200), 'high', 700);
  const at = samples(0.031);
  latch.forEach((v, i) => (x[at + i] += v * (1 - i / latch.length) ** 3 * 0.55));
  const dry = Float32Array.from(x);
  reflect(x, dry, 0.047, 0.2, false);
  return clip(toPeak([edges(x, 0.0008, 0.05)], 0.9));
}

/** Air déplacé par une voiture croisée de près : le souffle passe de l'aigu au grave. */
export function whoosh(seed: string): Clip {
  const n = samples(0.75);
  return clip(toPeak(both((side) => {
    const rng = new Rng(`${seed}-${side}`);
    const come = filter(filter(pink(n, rng), 'low', 1700), 'high', 380);
    const gone = filter(filter(pink(n, rng), 'low', 560), 'high', 90);
    const x = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const u = i / n;
      const pass = smoothstep(0.24, 0.5, u);
      x[i] = (come[i] * (1 - pass) + gone[i] * 1.5 * pass) * Math.exp(-(((u - 0.36) / (u < 0.36 ? 0.15 : 0.24)) ** 2));
    }
    return edges(x, 0.02, 0.1);
  }), 0.8));
}

/** Voyelles : fréquences des trois premières résonances de la bouche (Hz). */
const VOWELS = [[700, 1220, 2500], [390, 2050, 2600], [540, 980, 2350], [330, 2250, 2900], [450, 1520, 2450], [610, 1750, 2500], [360, 800, 2300]] as const;

/**
 * Voix incompréhensible à la radio : une gorge dont la hauteur descend au fil de la phrase, une bouche qui glisse
 * d'une voyelle à l'autre, des consonnes soufflées, le tout serré dans la bande étroite d'un talkie-walkie.
 */
export function babble(length: number, seed: string): Clip {
  const rng = new Rng(seed);
  const n = samples(length);
  const x = new Float32Array(n);
  const sway = wander(n, 2, 7, rng);
  const voice = rng.range(104, 124);
  // Suite de syllabes : instant, bouche visée, force, consonne.
  const beats: { at: number; mouth: readonly [number, number, number]; force: number; hiss: number }[] = [];
  for (let at = 0; at < n; ) {
    const gap = rng.chance(0.14);
    beats.push({ at, mouth: rng.pick(VOWELS), force: gap ? 0 : rng.range(0.65, 1), hiss: rng.chance(0.55) ? rng.range(0.25, 0.7) : 0 });
    at += samples(gap ? rng.range(0.07, 0.13) : rng.range(0.12, 0.23));
  }
  const y = [[0, 0], [0, 0], [0, 0]];
  const width = [90, 120, 180];
  const gains = [0.7, 1.5, 1.3];
  const coef = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  const mouth = [...beats[0].mouth] as number[];
  let phase = 0;
  let glottis = 0;
  let k = 0;
  for (let i = 0; i < n; i++) {
    while (k + 1 < beats.length && beats[k + 1].at <= i) k++;
    const b = beats[k];
    const end = beats[k + 1]?.at ?? n;
    const u = (i - b.at) / Math.max(1, end - b.at);
    if (i % 32 === 0) {
      for (let f = 0; f < 3; f++) {
        mouth[f] += (b.mouth[f] - mouth[f]) * 0.035;
        const r = Math.exp((-Math.PI * width[f]) / R);
        coef[f] = [2 * r * Math.cos((TAU * mouth[f]) / R), -r * r, 1 - r];
      }
    }
    const pitch = voice * (1.14 - 0.26 * (i / n) + 0.05 * sway(i));
    phase += pitch / R;
    const saw = 1 - 2 * (phase % 1);
    glottis += (saw - glottis) * 0.3;
    const open = b.force * Math.sin(Math.PI * clamp01(u * 0.94 + 0.03)) ** 0.7;
    const src = glottis * open + rng.range(-1, 1) * (u < 0.24 ? b.hiss * 0.32 * b.force * Math.sin((Math.PI * u) / 0.24) : 0.012 * open);
    let v = 0;
    for (let f = 0; f < 3; f++) {
      const [a1, a2, g] = coef[f];
      const out = src * g * 6 + a1 * y[f][0] + a2 * y[f][1];
      y[f][1] = y[f][0];
      y[f][0] = out;
      v += out * gains[f];
    }
    x[i] = v;
  }
  toPeak([x], 0.9);
  warm(x, 1.2);
  const line = filter(white(n, rng), 'band', 1500, { q: 0.5 });
  for (let i = 0; i < n; i++) x[i] += line[i] * 0.05;
  for (const q of [0.55, 1.3]) filter(filter(x, 'high', 480, { q }), 'low', 2700, { q });
  return clip(toLevel([edges(x, 0.01, 0.03)], 0.16, 0.8));
}

/** Ouverture ou fermeture du canal radio : un petit choc, et un souffle qui s'éteint. */
export function squelch(length: number, seed: string): Clip {
  const x = filter(filter(white(samples(length), new Rng(seed)), 'low', 2600), 'high', 600);
  const n = x.length;
  for (let i = 0; i < n; i++) x[i] *= (1 - i / n) ** 1.4;
  for (let i = 0; i < 480; i++) x[i] += Math.sin((TAU * 620 * i) / R) * Math.exp(-i / 90) * 0.4;
  return clip(toPeak([edges(x, 0.001, 0.01)], 0.6));
}

/** Réponse d'un tunnel, à gauche et à droite : les graves y traînent, les aigus s'y perdent. */
export function tunnelEcho(length: number, seed: string): Clip {
  const n = samples(length);
  return clip(toPeak(both((side) => {
    const rng = new Rng(`${seed}-${side}`);
    const out = new Float32Array(n);
    for (const [low, high, decay, gain] of [[70, 520, 0.42, 1], [520, 1900, 0.27, 0.6], [1900, 5200, 0.1, 0.35]] as const) {
      const band = filter(filter(white(n, rng), 'low', high), 'high', low);
      for (let i = 0; i < n; i++) out[i] += band[i] * Math.exp(-i / R / decay) * gain;
    }
    // Rien avant que le son n'ait touché un mur, puis les premiers échos.
    const first = samples(0.011);
    for (let i = 0; i < n; i++) out[i] *= smoothstep(first * 0.6, first * 2, i);
    for (const [ms, a] of [[13, 0.7], [23, -0.5], [37, 0.42], [58, -0.3]]) out[samples((ms + side * 3) / 1000)] += a;
    return edges(out, 0, 0.1);
  }), 0.5));
}

// --- lois ----------------------------------------------------------------------------------

/** Force d'un choc, de 0 à 1. */
export const impactForce = (impulse: number): number => clamp01((impulse - AUDIO.impact.from) / (AUDIO.impact.full - AUDIO.impact.from));

/** Hauteur d'une sirène qui s'approche (vitesse positive, m/s) ou s'éloigne. */
export const doppler = (closing: number): number => clamp(343 / (343 - closing * AUDIO.siren.doppler), AUDIO.siren.limits[0], AUDIO.siren.limits[1]);

/** Volume selon la distance : moitié à `near`, nul à `reach`. */
export const distanceGain = (d: number, near: number, reach: number): number => (d >= reach ? 0 : (near / (near + d)) * (1 - d / reach) ** 0.5);

/**
 * Part de chaque boucle de moteur pour un régime : au plus deux sonnent ensemble. Elles sont calées l'une sur
 * l'autre mais leurs souffles ne le sont pas : le fondu est entre celui de deux sons égaux et de deux sons étrangers.
 */
export function engineMix(rpm: number, out: Float32Array): Float32Array {
  const A = AUDIO.engine.anchors;
  out.fill(0);
  if (rpm <= A[0]) out[0] = 1;
  else if (rpm >= A[A.length - 1]) out[A.length - 1] = 1;
  else {
    let i = 0;
    while (rpm > A[i + 1]) i++;
    const t = (rpm - A[i]) / (A[i + 1] - A[i]);
    out[i] = (1 - t) ** AUDIO.engine.blend;
    out[i + 1] = t ** AUDIO.engine.blend;
  }
  return out;
}
