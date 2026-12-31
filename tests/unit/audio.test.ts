import { describe, expect, it } from 'vitest';
import type { Clip } from '../../src/audio/dsp';
import { layerLevels, musicLength, renderLayer, type Layer, type Tension } from '../../src/audio/music';
import { make, SOUND_NAMES } from '../../src/audio/recipes';
import * as wave from '../../src/audio/waves';
import { AUDIO, ENGINE_VOICES } from '../../src/config/audio';
import type { PlayerCarId } from '../../src/config/vehicles';

const sane = (c: Clip): boolean => c.channels.every((x) => x.length === c.channels[0].length && x.every((v) => Number.isFinite(v) && Math.abs(v) <= 1));
const mean = (x: Float32Array): number => x.reduce((a, v) => a + v, 0) / x.length;
const rms = (x: Float32Array): number => Math.sqrt(x.reduce((a, v) => a + v * v, 0) / x.length);

/** Rupture de pente à la jointure d'une boucle, et la plus forte ailleurs : au-delà, on entendrait un claquement. */
const seam = (x: Float32Array): { most: number; join: number } => {
  const n = x.length;
  const bend = (i: number): number => Math.abs(x[(i + 1) % n] - 2 * x[i % n] + x[(i + n - 1) % n]);
  let most = 0;
  for (let i = 1; i < n - 1; i++) most = Math.max(most, bend(i));
  return { most, join: Math.max(bend(0), bend(n - 1)) };
};

/** Énergie autour d'une fréquence (algorithme de Goertzel). */
const power = (x: Float32Array, freq: number, rate: number): number => {
  const k = 2 * Math.cos((2 * Math.PI * freq) / rate);
  let a = 0;
  let b = 0;
  for (const v of x) [a, b] = [v + k * a - b, a];
  return (a * a + b * b - k * a * b) / x.length;
};

const LOOPS = ['wind', 'rain', 'roof', 'roll', 'squeal', 'gravel', 'scrape', 'siren', 'horn', 'chaser'] as const;

describe('sons calculés', () => {
  it.each(SOUND_NAMES)('%s : valide, audible, sans composante continue', (name) => {
    const [clip] = make({ sound: name });
    expect(sane(clip)).toBe(true);
    for (const x of clip.channels) {
      expect(x.some((v) => Math.abs(v) > 0.1)).toBe(true);
      expect(Math.abs(mean(x))).toBeLessThan(0.02);
    }
  });

  it.each(LOOPS)('%s : boucle sans couture', (name) => {
    for (const x of make({ sound: name })[0].channels) {
      const { most, join } = seam(x);
      expect(join).toBeLessThanOrEqual(most);
    }
  });

  it.each(SOUND_NAMES.filter((n) => !(LOOPS as readonly string[]).includes(n) && n !== 'tunnel'))('%s : entre et sort sans claquer', (name) => {
    for (const x of make({ sound: name })[0].channels) {
      expect(Math.abs(x[0])).toBeLessThan(0.02);
      expect(Math.abs(x[x.length - 1])).toBeLessThan(0.02);
    }
  });

  it('garde la sirène ronde : l’aigu strident reste loin derrière', () => {
    const { channels, rate } = make({ sound: 'siren' })[0];
    const band = (freqs: number[]): number => freqs.reduce((a, f) => a + power(channels[0], f, rate), 0);
    const [low, high] = AUDIO.siren.tones;
    expect(band([low, high])).toBeGreaterThan(20 * band([low * 6, high * 5, high * 6]));
  });

  it.each(Object.keys(ENGINE_VOICES) as PlayerCarId[])('moteur %s : boucles valides, calées et sans couture', (id) => {
    const clips = make({ car: id }) as wave.EngineLoop[];
    expect(clips).toHaveLength(AUDIO.engine.anchors.length * 2);
    clips.forEach((c, i) => {
      expect(sane(c)).toBe(true);
      const wanted = AUDIO.engine.anchors[i >> 1];
      expect(Math.abs(c.rpm / wanted - 1)).toBeLessThan(0.001);
      // Un nombre entier de cycles : la hauteur est juste, et les boucles restent ensemble.
      const cycles = (c.channels[0].length / c.rate) * (c.rpm / 120);
      expect(Math.abs(cycles - Math.round(cycles))).toBeLessThan(1e-9);
      for (const x of c.channels) {
        const { most, join } = seam(x);
        expect(join).toBeLessThanOrEqual(most);
        expect(Math.abs(mean(x))).toBeLessThan(0.02);
      }
    });
  });

  it('ne creuse pas le son du moteur entre gaz ouverts et gaz fermés', () => {
    const clips = make({ car: 'marlo' });
    for (let i = 0; i < clips.length; i += 2) {
      const [open, shut] = [clips[i].channels[0], clips[i + 1].channels[0]];
      const half = open.map((v, k) => (v + shut[k]) / 2);
      expect(rms(half)).toBeGreaterThan(0.75 * Math.min(rms(open), rms(shut)));
    }
  });
});

describe('musique', () => {
  it.each([0, 1, 2] as Layer[])('couche %i : valide, au bon niveau, sans couture', (layer) => {
    const clip = renderLayer(layer);
    expect(sane(clip)).toBe(true);
    expect(clip.channels[0]).toHaveLength(musicLength(layer));
    // Toutes les couches contiennent un nombre entier de phrases : elles restent ensemble.
    expect(musicLength(layer) % musicLength(1)).toBe(0);
    for (const x of clip.channels) {
      expect(rms(x)).toBeGreaterThan(AUDIO.music.rms[layer] * 0.5);
      const { most, join } = seam(x);
      expect(join).toBeLessThanOrEqual(most);
    }
  });
});

describe('réglages du son', () => {
  it('fond les boucles du moteur sans trou ni bosse', () => {
    const out = new Float32Array(AUDIO.engine.anchors.length);
    let before = wave.engineMix(500, out).slice();
    for (let rpm = 500; rpm < 8000; rpm += 10) {
      const mix = wave.engineMix(rpm, out);
      const sum = mix.reduce((a, v) => a + v, 0);
      const energy = mix.reduce((a, v) => a + v * v, 0);
      // Sons identiques : la somme compte ; sons étrangers : l'énergie. Le fondu ménage les deux.
      expect(sum).toBeLessThan(1.2);
      expect(sum).toBeGreaterThan(0.999);
      expect(energy).toBeGreaterThan(0.7);
      expect(mix.filter((v) => v > 0.001).length).toBeLessThanOrEqual(2);
      mix.forEach((v, i) => expect(Math.abs(v - before[i])).toBeLessThan(0.1));
      before = mix.slice();
    }
  });

  it('monte une sirène qui approche, baisse celle qui s’éloigne, dans des bornes', () => {
    expect(wave.doppler(0)).toBe(1);
    expect(wave.doppler(20)).toBeGreaterThan(1.03);
    expect(wave.doppler(-20)).toBeLessThan(0.97);
    expect(wave.doppler(200)).toBe(AUDIO.siren.limits[1]);
    expect(wave.doppler(-200)).toBe(AUDIO.siren.limits[0]);
  });

  it('baisse avec la distance jusqu’au silence', () => {
    const at = (d: number): number => wave.distanceGain(d, 20, 200);
    expect(at(0)).toBe(1);
    expect(at(50)).toBeLessThan(at(20));
    expect(at(200)).toBe(0);
  });

  it('ajoute les couches de musique avec la tension', () => {
    const calm: Tension = { menu: false, spotted: false, level: 1, nearest: Infinity, arrest: 0 };
    const on = (t: Partial<Tension>): number => layerLevels({ ...calm, ...t }, [0, 0, 0]).filter((v) => v > 0).length;
    expect(on({ menu: true, spotted: true, level: 3, nearest: 5 })).toBe(1);
    expect(on({})).toBe(1);
    expect(on({ level: 2 })).toBe(2);
    expect(on({ spotted: true, nearest: 80 })).toBe(2);
    expect(on({ spotted: true, nearest: 12 })).toBe(3);
    expect(on({ spotted: true, level: 3, nearest: 80 })).toBe(3);
  });
});
