import { AUDIO } from '../config/audio';
import { clamp } from '../core/math';
import { distanceGain, engineMix } from './waves';
import { Knob, Link, type Bus, type Mixer } from './mixer';

/** Oreille : la caméra, et sa vitesse pour l'effet Doppler. */
export interface Ear {
  x: number;
  y: number;
  z: number;
  /** Vers la droite de l'écran. */
  rx: number;
  rz: number;
  vx: number;
  vz: number;
}

/** Côté d'où vient un son (−1 à gauche, 1 à droite). Tout près, il vient de partout. */
export const panOf = (ear: Ear, x: number, z: number, d: number): number => clamp((((x - ear.x) * ear.rx + (z - ear.z) * ear.rz) / Math.max(d, 6)) * AUDIO.spatial.pan, -1, 1);

/** Boucle dont on règle le volume et la hauteur. Muette, elle se débranche. */
export class Loop {
  private readonly source: AudioBufferSourceNode;
  private readonly filter: BiquadFilterNode | null;
  private readonly mixer: Mixer;
  private readonly link: Link;
  private readonly level: Knob;
  private readonly rate: Knob;
  private readonly tone: Knob | null;

  constructor(mixer: Mixer, buffer: AudioBuffer, to: Bus | AudioNode, filter = false) {
    this.mixer = mixer;
    const { ctx } = mixer;
    this.source = ctx.createBufferSource();
    this.source.buffer = buffer;
    this.source.loop = true;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    this.filter = filter ? ctx.createBiquadFilter() : null;
    if (this.filter) this.source.connect(this.filter).connect(gain);
    else this.source.connect(gain);
    this.link = new Link(gain, typeof to === 'string' ? mixer.buses[to] : to);
    this.level = new Knob(mixer, gain.gain);
    this.rate = new Knob(mixer, this.source.playbackRate, 0.002);
    this.tone = this.filter && new Knob(mixer, this.filter.frequency, 0.02);
    this.source.start(0, Math.random() * buffer.duration);
  }

  set(gain: number, rate = 1, time = 0.05): void {
    this.link.hold(gain > 0, this.mixer.ctx.currentTime);
    this.level.to(gain, time);
    if (gain > 0) this.rate.to(rate, time);
  }

  cut(frequency: number): void {
    this.tone?.to(frequency, 0.08);
  }

  stop(): void {
    this.link.cut();
    this.source.stop();
  }
}

/** Emplacement dans l'espace : volume, aigus et côté selon la position vue de l'oreille. */
export class Spot {
  readonly input: BiquadFilterNode;
  private readonly mixer: Mixer;
  private readonly link: Link;
  private readonly level: Knob;
  private readonly tone: Knob;
  private readonly side: Knob;

  constructor(mixer: Mixer, bus: Bus) {
    this.mixer = mixer;
    const { ctx } = mixer;
    this.input = ctx.createBiquadFilter();
    this.input.type = 'lowpass';
    this.input.Q.value = 0.5;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const pan = ctx.createStereoPanner();
    this.input.connect(gain).connect(pan);
    this.link = new Link(pan, mixer.buses[bus]);
    this.level = new Knob(mixer, gain.gain);
    this.tone = new Knob(mixer, this.input.frequency, 0.02);
    this.side = new Knob(mixer, pan.pan, 0.02);
  }

  place(ear: Ear, x: number, z: number, level: number, near: number, reach: number, time = 0.07): void {
    const d = Math.hypot(x - ear.x, z - ear.z);
    const S = AUDIO.spatial;
    this.link.hold(true, this.mixer.ctx.currentTime);
    this.level.to(level * distanceGain(d, near, reach), time);
    this.tone.to(S.dull + (S.bright - S.dull) * (1 - Math.min(1, d / reach)) ** 2, time);
    this.side.to(panOf(ear, x, z, d), time);
  }

  silence(): void {
    this.link.hold(false, this.mixer.ctx.currentTime);
    this.level.to(0, 0.12);
  }

  release(): void {
    this.link.cut();
  }
}

/** Boucles d'un moteur, prêtes à jouer : le son et son régime exact. */
export interface EngineBuffer {
  buffer: AudioBuffer;
  rpm: number;
}

/**
 * Moteur du joueur : à chaque régime, une boucle gaz ouverts et une gaz fermés. Toutes partent au même instant
 * et tournent au même régime, donc leurs explosions tombent ensemble : les fondus ne creusent jamais le son.
 */
export class EngineSound {
  private readonly voices: { source: AudioBufferSourceNode; rate: Knob; level: Knob; rpm: number }[];
  private readonly tone: Knob;
  private readonly volume: Knob;
  private readonly out: GainNode;
  private readonly link: Link;
  private readonly mix = new Float32Array(AUDIO.engine.anchors.length);
  private readonly mixer: Mixer;
  private readonly voiceGain: number;
  private load = 0;
  private time = 0;

  constructor(mixer: Mixer, loops: readonly EngineBuffer[], gain: number) {
    this.mixer = mixer;
    this.voiceGain = gain;
    const { ctx } = mixer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 0.5;
    filter.frequency.value = AUDIO.engine.dull;
    this.tone = new Knob(mixer, filter.frequency, 0.02);
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.volume = new Knob(mixer, this.out.gain);
    this.link = new Link(filter.connect(this.out), mixer.buses.effects);
    const at = ctx.currentTime + 0.05;
    this.voices = loops.map(({ buffer, rpm }) => {
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      const level = ctx.createGain();
      level.gain.value = 0;
      source.connect(level).connect(filter);
      source.start(at);
      return { source, rate: new Knob(mixer, source.playbackRate, 0), level: new Knob(mixer, level.gain), rpm };
    });
  }

  update(rpm: number, redline: number, load: number, dt: number): void {
    const E = AUDIO.engine;
    this.time += dt;
    this.load += (load - this.load) * (1 - Math.exp(-dt * E.smooth));
    const open = clamp(this.load, 0, 1);
    const high = clamp(rpm / redline, 0, 1);
    // Au ralenti, un moteur ne tourne jamais tout à fait rond.
    const hunt = 1 + 0.012 * (1 - high) ** 3 * (Math.sin(this.time * 5.3) + Math.sin(this.time * 8.9 + 1));
    const turning = Math.max(rpm, 1) * hunt;
    engineMix(rpm, this.mix);
    this.voices.forEach((v, i) => {
      const part = this.mix[i >> 1];
      v.level.to(part * (i % 2 ? 1 - 0.85 * open : open), 0.03);
      // Tous les régimes glissent ensemble, même muets : c'est ce qui garde les boucles calées.
      v.rate.to(clamp(turning, 300, 9000) / v.rpm, 0.03);
    });
    this.tone.to(E.dull + (E.bright - E.dull) * (0.18 * high + 0.82 * open * (0.3 + 0.7 * high)), 0.05);
    // Moteur coupé : le volume suit le régime jusqu'au silence.
    const alive = clamp(rpm / 500, 0, 1);
    this.volume.to(this.voiceGain * E.level * alive * (E.idle + (1 - E.idle) * (0.4 * high + 0.6 * open)), 0.05);
    this.link.hold(true, this.mixer.ctx.currentTime);
  }

  silence(): void {
    this.volume.to(0, 0.08);
    this.link.hold(false, this.mixer.ctx.currentTime);
  }

  stop(): void {
    this.link.cut();
    for (const v of this.voices) v.source.stop();
  }
}
