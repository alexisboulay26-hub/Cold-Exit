import { AUDIO } from '../config/audio';
import type { Clip } from './dsp';

export type Bus = 'music' | 'effects' | 'sirens';

export interface Volumes {
  music: number;
  effects: number;
  sirens: number;
}

/** L'oreille entend les volumes de façon logarithmique : un curseur au carré paraît régulier. */
const taper = (v: number): number => v * v;

/** Branchement que l'on retire quand il ne sert plus : un son muet ne coûte alors plus rien. */
export class Link {
  private readonly node: AudioNode;
  private readonly to: AudioNode;
  private on = false;
  private quietAt = -1;

  constructor(node: AudioNode, to: AudioNode) {
    this.node = node;
    this.to = to;
  }

  /** À appeler à chaque réglage. Le son muet garde un instant pour s'éteindre. */
  hold(active: boolean, now: number): void {
    if (active) {
      this.quietAt = -1;
      if (!this.on) this.node.connect(this.to);
      this.on = true;
    } else if (this.on) {
      if (this.quietAt < 0) this.quietAt = now;
      else if (now - this.quietAt > AUDIO.rest) this.cut();
    }
  }

  cut(): void {
    if (this.on) this.node.disconnect(this.to);
    this.on = false;
    this.quietAt = -1;
  }
}

/** Réglage qui glisse vers sa valeur. Un changement inaudible (`grain`, en part de la valeur) n'est pas transmis. */
export class Knob {
  private readonly mixer: Mixer;
  private readonly param: AudioParam;
  private readonly grain: number;
  private wanted = NaN;

  constructor(mixer: Mixer, param: AudioParam, grain = 0.01) {
    this.mixer = mixer;
    this.param = param;
    this.grain = grain;
  }

  to(value: number, time: number): void {
    if (value === this.wanted || Math.abs(value - this.wanted) < Math.abs(value) * this.grain) return;
    this.wanted = value;
    this.mixer.glide(this.param, value, time);
  }
}

/** Arrondi final : rien ne change sous `soft`, et rien ne dépasse 1. */
function ceiling(): Float32Array<ArrayBuffer> {
  const soft = 0.82;
  const n = 4097;
  return Float32Array.from({ length: n }, (_, i) => {
    const x = (i / (n - 1)) * 2 - 1;
    const a = Math.abs(x);
    return Math.sign(x) * (a <= soft ? a : soft + (1 - soft) * Math.tanh((a - soft) / (1 - soft)));
  });
}

function openContext(reserve: number): AudioContext {
  try {
    return new AudioContext({ latencyHint: reserve, sampleRate: AUDIO.rate });
  } catch {
    // Fréquence refusée par cette machine : elle garde la sienne et convertit.
    return new AudioContext({ latencyHint: 'balanced' });
  }
}

/** Table de mixage : trois volumes séparés, un général, une protection contre la saturation, et une coupure franche. */
export class Mixer {
  readonly ctx: AudioContext;
  readonly buses: Record<Bus, GainNode>;
  /** Envoi vers l'écho du tunnel : branché seulement à couvert. */
  private readonly echo: GainNode;
  private echoLink: Link | null = null;
  private readonly echoKnob: Knob;
  private readonly master: GainNode;
  /** Durée du dernier pas de réglage : les glissements ne sont jamais plus courts, pour ne pas faire de paliers. */
  private pace = 0;
  private silent = false;
  private sleeping = 0;

  constructor(reserve: number) {
    this.ctx = openContext(reserve);
    const { ctx } = this;
    const G = AUDIO.guard;
    this.master = ctx.createGain();
    this.master.gain.value = AUDIO.master;
    const guard = ctx.createDynamicsCompressor();
    guard.threshold.value = G.threshold;
    guard.knee.value = G.knee;
    guard.ratio.value = G.ratio;
    guard.attack.value = G.attack;
    guard.release.value = G.release;
    const trim = ctx.createGain();
    trim.gain.value = G.trim;
    const round = ctx.createWaveShaper();
    round.curve = ceiling();
    this.master.connect(guard).connect(trim).connect(round).connect(ctx.destination);
    const bus = (): GainNode => {
      const g = ctx.createGain();
      g.connect(this.master);
      return g;
    };
    this.buses = { music: bus(), effects: bus(), sirens: bus() };
    this.echo = ctx.createGain();
    this.echo.gain.value = 0;
    this.echoKnob = new Knob(this, this.echo.gain);
    this.buses.effects.connect(this.echo);
    this.buses.sirens.connect(this.echo);
  }

  buffer(clip: Clip): AudioBuffer {
    const { channels, rate } = clip;
    const b = this.ctx.createBuffer(channels.length, channels[0].length, rate);
    channels.forEach((x, i) => b.copyToChannel(x, i));
    return b;
  }

  /** Réponse du tunnel. Un convoluteur n'accepte que la fréquence du contexte : ailleurs, le jeu se passe d'écho. */
  setEcho(response: AudioBuffer): void {
    if (this.echoLink || response.sampleRate !== this.ctx.sampleRate) return;
    const c = this.ctx.createConvolver();
    c.buffer = response;
    c.connect(this.master);
    this.echoLink = new Link(this.echo, c);
  }

  /** Force de l'écho, de 0 (dehors) à 1 (sous un tunnel). */
  shelter(v: number): void {
    this.echoLink?.hold(v > 0, this.ctx.currentTime);
    this.echoKnob.to(v * AUDIO.tunnel.send, 0.15);
  }

  setVolumes(v: Volumes): void {
    for (const k of ['music', 'effects', 'sirens'] as const) this.glide(this.buses[k].gain, taper(v[k]), 0.04);
  }

  /** Début d'un pas de réglage, `dt` secondes après le précédent. */
  step(dt: number): void {
    this.pace = Math.min(dt, 0.12);
  }

  glide(p: AudioParam, value: number, time: number): void {
    p.setTargetAtTime(value, this.ctx.currentTime, Math.max(time, this.pace));
  }

  get muted(): boolean {
    return this.silent;
  }

  /** Coupe tout (perte de focus, publicité), puis endort le contexte. */
  mute(on: boolean): void {
    if (on === this.silent) return;
    this.silent = on;
    window.clearTimeout(this.sleeping);
    const { ctx } = this;
    this.master.gain.cancelScheduledValues(ctx.currentTime);
    if (on) {
      this.master.gain.setTargetAtTime(0, ctx.currentTime, AUDIO.fade / 3);
      this.sleeping = window.setTimeout(() => void ctx.suspend().catch(() => undefined), AUDIO.fade * 1000 * 3);
    } else {
      void this.wake();
      this.master.gain.setTargetAtTime(AUDIO.master, ctx.currentTime, AUDIO.fade);
    }
  }

  /** Certains navigateurs endorment le contexte eux-mêmes : à rappeler à chaque geste. */
  async wake(): Promise<void> {
    if (this.silent || this.ctx.state === 'running') return;
    try {
      await this.ctx.resume();
    } catch {
      // Pas encore de geste reconnu : le prochain réessaiera.
    }
  }
}
