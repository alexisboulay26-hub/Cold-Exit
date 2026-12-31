import type { CivilCar } from '../ai/civilCar';
import { AUDIO, ENGINE_VOICES } from '../config/audio';
import { FILTER } from '../config/physics';
import { SURFACES } from '../config/surfaces';
import type { PlayerCarId } from '../config/vehicles';
import { clamp01, lerp } from '../core/math';
import { Rng } from '../core/rng';
import type { Run } from '../gameplay/run';
import type { Clip } from './dsp';
import { Forge } from './forge';
import { Knob, Mixer, type Bus, type Volumes } from './mixer';
import { layerLevels, type Layer, type Tension } from './music';
import { SOUND_NAMES, type SoundName } from './recipes';
import { EngineSound, Loop, panOf, Spot, type Ear } from './voices';
import * as wave from './waves';
import type { EngineLoop } from './waves';

const A = AUDIO;

/** Vue de la caméra, sans dépendre du moteur 3D : position et axe horizontal vers la droite. */
export interface Viewpoint {
  x: number;
  y: number;
  z: number;
  rx: number;
  rz: number;
}

/** Détails d'un son ponctuel. */
interface Shot {
  rate?: number;
  /** Côté (−1 à 1). */
  pan?: number;
  bus?: Bus;
  /** Durée tenue (s) : le son tourne alors en boucle. */
  time?: number;
  /** Point de départ dans la boucle, et retard (s). */
  offset?: number;
  at?: number;
}

type Bed = 'wind' | 'rain' | 'roof' | 'roll' | 'squeal' | 'gravel' | 'scrape';

/** Voiture de police entendue de loin. */
interface Voice {
  loop: Loop;
  spot: Spot;
}

/**
 * Tout le son du jeu. Il lit la fuite et ne la modifie jamais ; s'il échoue ou reste bloqué par le navigateur,
 * le jeu continue sans lui. Les sons sont calculés à part ; le contexte audio ne s'ouvre qu'après un geste du joueur.
 */
export class Sound {
  private mixer: Mixer | null = null;
  private forge: Forge | null = null;
  /** Sons calculés, en attente d'un contexte, puis prêts à jouer. */
  private readonly clips = new Map<SoundName, Clip>();
  private readonly buffers = new Map<SoundName, AudioBuffer>();
  private readonly engines = new Map<PlayerCarId, Promise<Clip[]>>();
  private readonly layers: (Clip | null)[] = [null, null, null];
  private readonly layerGains: Knob[] = [];
  private musicFilter: Knob | null = null;
  private forged = false;
  private scored = false;
  private failed = false;
  private volumes: Volumes = { music: 0.7, effects: 0.85, sirens: 0.7 };
  private quiet = false;

  private run: Run | null = null;
  private car: PlayerCarId = 'marlo';
  private readonly beds = new Map<Bed, Loop>();
  private engine: EngineSound | null = null;
  private pursuer: Voice | null = null;
  private readonly sirens = new Map<number, Voice>();
  private readonly ear: Ear = { x: 0, y: 0, z: 0, rx: 1, rz: 0, vx: 0, vz: 0 };
  private readonly rng = new Rng('son');
  private readonly tension: Tension = { menu: true, spotted: false, level: 0, nearest: Infinity, arrest: 0 };
  private readonly levels = [0, 0, 0];
  /** Volumes demandés aux couches de musique au dernier réglage. */
  private readonly shown = [0, 0, 0];
  private readonly touch = window.matchMedia('(pointer: coarse)').matches;

  // Chocs relevés depuis la dernière image.
  private hit = 0;
  private rubbing = 0;
  private hitIn = 0;
  private otherHit = { impulse: 0, x: 0, z: 0 };
  private otherIn = 0;
  private lamps = 2;
  private whooshIn = 0;
  private alarmIn = 0;
  private coverIn = 0;
  private covered = 0;
  private speaking = 0;
  private time = 0;
  private previewIn = 0;
  /** Temps écoulé depuis le dernier réglage du mixage (s). */
  private owed = 0;
  private playing = 0;

  constructor() {
    if (typeof AudioContext === 'undefined') this.failed = true;
    for (const type of ['pointerdown', 'pointerup', 'touchend', 'keydown'] as const) window.addEventListener(type, this.unlock, { capture: true, passive: true });
  }

  /** Calcule les sons à l'écart du jeu. À lancer dès le début du chargement. */
  async prepare(car: PlayerCarId): Promise<void> {
    if (this.failed || this.forged) return;
    this.forged = true;
    try {
      this.forge = new Forge();
      const { forge } = this;
      const first = this.voiceOf(car);
      const all = SOUND_NAMES.map(async (name) => {
        const [clip] = await forge.make({ sound: name });
        this.clips.set(name, clip);
      });
      // La musique est le plus long : elle passe en dernier.
      const music = ([0, 1, 2] as Layer[]).map(async (layer) => {
        [this.layers[layer]] = await forge.make({ music: layer });
        await this.playMusic();
      });
      await Promise.all([first, ...all, ...music]);
    } catch {
      this.giveUp();
    }
  }

  private voiceOf(id: PlayerCarId): Promise<Clip[]> {
    let v = this.engines.get(id);
    if (!v) this.engines.set(id, (v = (this.forge ??= new Forge()).make({ car: id })));
    return v;
  }

  /** Premier geste : on ouvre le contexte. Les suivants le réveillent s'il s'est endormi. */
  private readonly unlock = (): void => {
    if (this.failed) return;
    try {
      if (!this.mixer) {
        this.mixer = new Mixer(this.touch ? A.reserve.touch : A.reserve.desktop);
        this.mixer.setVolumes(this.volumes);
        if (this.quiet) this.mixer.mute(true);
        this.playMusic().catch(() => this.giveUp());
        this.wire();
      }
      void this.mixer.wake();
    } catch {
      this.giveUp();
    }
  };

  /** Son impossible sur cette machine : le jeu continue en silence. */
  private giveUp(): void {
    this.failed = true;
    this.mixer?.mute(true);
    this.mixer = null;
    this.forge?.close();
    this.beds.clear();
    this.engine = null;
    this.pursuer = null;
    this.sirens.clear();
  }

  /** Un son prêt à jouer, ou `null` s'il n'est pas encore calculé. */
  private sound(name: SoundName): AudioBuffer | null {
    const ready = this.buffers.get(name);
    if (ready) return ready;
    const clip = this.clips.get(name);
    if (!clip || !this.mixer) return null;
    const b = this.mixer.buffer(clip);
    this.buffers.set(name, b);
    this.clips.delete(name);
    return b;
  }

  private async playMusic(): Promise<void> {
    const { mixer, layers } = this;
    if (!mixer || this.scored || !layers.every((l) => l)) return;
    this.scored = true;
    // Vingt mégaoctets à copier : une couche à la fois, pour ne pas retenir une image.
    const buffers: AudioBuffer[] = [];
    for (const layer of layers as Clip[]) {
      buffers.push(mixer.buffer(layer));
      await new Promise((r) => setTimeout(r, 0));
    }
    layers.fill(null);
    if (this.mixer !== mixer) return;
    const { ctx } = mixer;
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.Q.value = 0.5;
    tone.frequency.value = A.music.menuFilter;
    this.musicFilter = new Knob(mixer, tone.frequency, 0.02);
    const level = ctx.createGain();
    level.gain.value = A.music.level;
    tone.connect(level).connect(mixer.buses.music);
    const at = ctx.currentTime + 0.1;
    for (const buffer of buffers) {
      const s = ctx.createBufferSource();
      s.buffer = buffer;
      s.loop = true;
      const g = ctx.createGain();
      g.gain.value = 0;
      s.connect(g).connect(tone);
      s.start(at);
      this.layerGains.push(new Knob(mixer, g.gain));
    }
  }

  // --- réglages ----------------------------------------------------------------------

  setVolumes(v: Volumes): void {
    this.volumes = { music: v.music, effects: v.effects, sirens: v.sirens };
    this.mixer?.setVolumes(this.volumes);
  }

  /** Perte de focus ou publicité : plus aucun son. */
  mute(on: boolean): void {
    this.quiet = on;
    this.mixer?.mute(on);
  }

  // --- fuite -------------------------------------------------------------------------

  attach(run: Run, car: PlayerCarId): void {
    this.detach();
    this.run = run;
    this.car = car;
    this.lamps = run.damage.state.lights.filter(Boolean).length;
    run.events.on('board', () => this.shot('door', A.door.level, { rate: this.rng.range(0.92, 1.06) }));
    run.events.on('puncture', () => {
      this.shot('light2', 0.6, { rate: 0.7 });
      this.shot('close', 0.5, { rate: 0.6 });
    });
    run.police.events.on('radio', () => this.radio());
    run.traffic.events.on('honk', ({ car: c }) => this.honk(c));
    this.wire();
  }

  /** Moteur de la fuite en cours, dès que ses boucles sont calculées. */
  private wire(): void {
    const { run, car } = this;
    if (!this.mixer || !run || this.failed) return;
    void this.voiceOf(car).then((clips) => {
      const { mixer } = this;
      if (this.run !== run || !mixer || this.engine) return;
      const loops = clips.map((c) => ({ buffer: mixer.buffer(c), rpm: (c as EngineLoop).rpm }));
      this.engine = new EngineSound(mixer, loops, ENGINE_VOICES[car].gain);
    }).catch(() => this.giveUp());
  }

  private bed(name: Bed): Loop | null {
    const ready = this.beds.get(name);
    if (ready) return ready;
    const buffer = this.sound(name);
    if (!buffer || !this.mixer) return null;
    const loop = new Loop(this.mixer, buffer, 'effects', name === 'rain');
    this.beds.set(name, loop);
    return loop;
  }

  detach(): void {
    this.run = null;
    for (const l of this.beds.values()) l.stop();
    this.beds.clear();
    this.engine?.stop();
    this.engine = null;
    for (const s of this.pursuer ? [this.pursuer, ...this.sirens.values()] : this.sirens.values()) {
      s.loop.stop();
      s.spot.release();
    }
    this.pursuer = null;
    this.sirens.clear();
    this.mixer?.shelter(0);
    this.hit = this.rubbing = this.otherHit.impulse = 0;
    this.covered = 0;
  }

  /** Après chaque pas de la simulation : on garde le choc le plus fort jusqu'à la prochaine image. */
  stepped(run: Run): void {
    const { impulse } = run.car.impact;
    this.hit = Math.max(this.hit, impulse);
    if (impulse > 0 && Math.abs(run.car.speed) > 3) this.rubbing = A.scrape.hold;
    for (const u of run.police.units) {
      const i = u.car.impact;
      if (u.active && i.impulse > this.otherHit.impulse) Object.assign(this.otherHit, { impulse: i.impulse, x: i.x, z: i.z });
    }
  }

  /** Mobilier renversé. */
  knock(count: number): void {
    for (let i = 0; i < Math.min(2, count); i++) this.shot(this.rng.chance(0.5) ? 'light1' : 'light2', A.knock, { rate: this.rng.range(1.05, 1.5) });
  }

  // --- sons ponctuels ------------------------------------------------------------------

  private shot(name: SoundName, gain: number, o: Shot = {}): void {
    const { mixer } = this;
    if (!mixer || mixer.muted || mixer.ctx.state !== 'running' || this.playing >= A.shots) return;
    const buffer = this.sound(name);
    if (!buffer) return;
    const { ctx } = mixer;
    const s = ctx.createBufferSource();
    s.buffer = buffer;
    s.playbackRate.value = o.rate ?? 1;
    const g = ctx.createGain();
    const start = ctx.currentTime + (o.at ?? 0);
    const nodes: AudioNode[] = [s, g];
    let last: AudioNode = s.connect(g);
    if (o.pan !== undefined) {
      const p = ctx.createStereoPanner();
      p.pan.value = o.pan;
      nodes.push(p);
      last = last.connect(p);
    }
    last.connect(mixer.buses[o.bus ?? 'effects']);
    if (o.time === undefined) {
      g.gain.value = gain;
      s.start(start);
    } else {
      // Son tenu : il tourne en boucle, entre et sort en fondu.
      s.loop = true;
      g.gain.setValueAtTime(0, start);
      g.gain.linearRampToValueAtTime(gain, start + 0.012);
      g.gain.setTargetAtTime(0, start + o.time, 0.025);
      s.start(start, o.offset ?? 0);
      s.stop(start + o.time + 0.2);
    }
    this.playing++;
    s.onended = () => {
      this.playing--;
      for (const n of nodes) n.disconnect();
    };
  }

  /** Son bref placé dans la rue. */
  private shotAt(name: SoundName, x: number, z: number, gain: number, near: number, reach: number, o: Shot = {}): void {
    const { ear } = this;
    const d = Math.hypot(x - ear.x, z - ear.z);
    const level = gain * wave.distanceGain(d, near, reach);
    if (level > 0.01) this.shot(name, level, { ...o, pan: panOf(ear, x, z, d) });
  }

  private impact(): void {
    const I = A.impact;
    const { rng } = this;
    if (this.hitIn <= 0 && this.hit > I.from) {
      const f = wave.impactForce(this.hit);
      const pair = this.hit > I.heavy ? (['heavy1', 'heavy2'] as const) : this.hit > I.medium ? (['medium1', 'medium2'] as const) : (['light1', 'light2'] as const);
      this.shot(rng.pick(pair), I.level * (0.25 + 0.75 * Math.sqrt(f)), { rate: rng.range(0.9, 1.1) });
      this.hitIn = I.every;
    }
    this.hit = 0;
    const o = this.otherHit;
    if (this.otherIn <= 0 && o.impulse > I.from * 2) {
      this.shotAt(o.impulse > I.medium ? 'medium2' : 'light2', o.x, o.z, I.level * I.others, 12, 120, { rate: rng.range(0.85, 1.05) });
      this.otherIn = I.every * 2;
    }
    o.impulse = 0;
  }

  private honk(c: CivilCar): void {
    const H = A.horn;
    this.shotAt('horn', c.pos.x, c.pos.z, H.level, H.near, H.reach, { rate: lerp(H.pitch[0], H.pitch[1], (c.index * 0.37) % 1), time: this.rng.range(H.time[0], H.time[1]) });
  }

  /** Bruitage d'un message : déclic, voix, souffle de fin. Le texte est affiché par le tableau de bord. */
  private radio(): void {
    const N = A.radio;
    if (this.speaking > 0) return;
    const { rng } = this;
    const long = rng.range(N.min, N.max);
    this.speaking = long + 0.4;
    this.shot('open', N.click);
    this.shot(rng.pick(['voice1', 'voice2', 'voice3'] as const), N.level, { rate: rng.range(0.94, 1.08), time: long * 0.9, at: 0.09, offset: rng.range(0, N.max) });
    this.shot('close', N.click, { at: 0.12 + long });
  }

  /** Fait entendre un volume que le joueur règle. */
  preview(bus: 'effects' | 'sirens'): void {
    if (this.previewIn > this.time) return;
    this.previewIn = this.time + 0.35;
    if (bus === 'effects') this.shot('door', A.door.level);
    else this.shot('siren', A.siren.level * 0.5, { bus: 'sirens', time: A.siren.beat * 1.6 });
  }

  /** Retour des menus. */
  ui(kind: 'ok' | 'move' | 'cash' | 'deny'): void {
    const notes = { move: [[659, 0, 0.05]], ok: [[587, 0, 0.09], [880, 0.05, 0.16]], cash: [[1175, 0, 0.12], [1568, 0.07, 0.14], [2093, 0.14, 0.4]], deny: [[220, 0, 0.14], [175, 0.11, 0.22]] }[kind];
    for (const [f, at, time] of notes) this.blip(f, at, time, A.ui.level * (kind === 'move' ? 0.45 : 1), 'effects');
  }

  /** Fin de fuite : accord posé si la planque est atteinte, chute sinon. */
  sting(won: boolean): void {
    const chord = won ? [38, 50, 62, 65, 69, 74] : [26, 38, 50, 53, 56];
    chord.forEach((n, i) => this.blip(440 * 2 ** ((n - 69) / 12), won ? i * 0.085 : 0, won ? 2.2 : 2.6, won ? 0.13 : 0.12, 'music', won ? 1 : 0.94));
    if (!won) this.shot('heavy2', 0.35, { rate: 0.6 });
  }

  /** Note douce : une onde pure et son octave, qui s'éteignent comme une lame frappée. */
  private blip(freq: number, at: number, time: number, gain: number, bus: 'effects' | 'music', slide = 1): void {
    const { mixer } = this;
    if (!mixer || mixer.muted || mixer.ctx.state !== 'running') return;
    const { ctx } = mixer;
    const t = ctx.currentTime + at;
    for (const [type, ratio, part, short] of [['triangle', 1, 1, 1], ['sine', 2, 0.28, 0.5], ['sine', 3.01, 0.1, 0.25]] as const) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq * ratio, t);
      if (slide !== 1) o.frequency.exponentialRampToValueAtTime(freq * ratio * slide, t + time);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(gain * part, t + 0.006);
      g.gain.setTargetAtTime(0, t + 0.006, (time * short) / 4);
      o.connect(g).connect(mixer.buses[bus]);
      o.start(t);
      o.stop(t + time * 1.4 + 0.05);
      o.onended = () => g.disconnect();
    }
  }

  // --- à chaque image ------------------------------------------------------------------

  /** `live` : la fuite avance ; sinon menu ou pause, seule la musique reste, étouffée. */
  frame(view: Viewpoint, live: boolean, elapsed: number): void {
    const { mixer, run, tension } = this;
    if (!mixer || mixer.muted) return;
    this.owed += elapsed;
    if (this.owed < 1 / A.pace) return;
    const dt = this.owed;
    this.owed = 0;
    mixer.step(dt);
    this.time += dt;
    tension.menu = !live || !run || run.ended;
    if (run) {
      if (live) this.play(run, view, dt);
      else this.hush();
      tension.spotted = run.police.mode === 'pursuit';
      tension.level = run.police.level;
      tension.arrest = run.police.gauge.value;
    }
    this.score();
  }

  private hush(): void {
    for (const l of this.beds.values()) l.set(0);
    this.engine?.silence();
    this.pursuer?.spot.silence();
    for (const s of this.sirens.values()) s.spot.silence();
    this.hit = this.otherHit.impulse = 0;
  }

  private score(): void {
    if (!this.musicFilter) return;
    const M = A.music;
    const wanted = layerLevels(this.tension, this.levels);
    this.layerGains.forEach((g, i) => {
      // Les couches respirent lentement, chacune à son rythme.
      const drift = 1 - M.drift * (0.5 + 0.5 * Math.sin(this.time * (0.11 + i * 0.037) + i * 2));
      const now = wanted[i] * drift * (this.tension.menu ? M.menu : 1);
      g.to(now, now >= (this.shown[i] ?? 0) ? M.rise / 3 : M.fall / 3);
      this.shown[i] = now;
    });
    this.musicFilter.to(this.tension.menu ? M.menuFilter : M.openFilter, 0.4);
  }

  private play(run: Run, view: Viewpoint, dt: number): void {
    const { ear, rng } = this;
    const { car } = run;
    // La vitesse de l'oreille est celle de la voiture : la caméra la suit, sans ses secousses.
    Object.assign(ear, view);
    ear.vx = car.vel.x;
    ear.vz = car.vel.z;
    this.hitIn -= dt;
    this.otherIn -= dt;
    this.whooshIn -= dt;
    this.alarmIn -= dt;
    this.rubbing = Math.max(0, this.rubbing - dt);
    this.speaking = Math.max(0, this.speaking - dt);
    this.impact();
    const lamps = run.damage.state.lights.filter(Boolean).length;
    if (lamps < this.lamps) this.shot('glass', A.glass, { rate: rng.range(0.92, 1.1) });
    this.lamps = lamps;

    this.engine?.update(car.rpm, car.spec.engine.redline, car.engineLoad, dt);

    // Pneus : crissement sur le dur, gravier ailleurs.
    let slide = 0;
    let loose = 0;
    let rough = 0;
    let grounded = 0;
    for (const w of car.wheels) {
      if (!w.grounded) continue;
      grounded++;
      const s = SURFACES[w.surface];
      rough += s.roughness;
      if (s.spray === 'none') slide = Math.max(slide, w.scrub * clamp01(w.load / 2500));
      else loose = Math.max(loose, w.scrub + Math.abs(car.speed) * 0.35);
    }
    const v = Math.hypot(car.vel.x, car.vel.z);
    const wet = run.setup.rain;
    const T = A.tyres;
    const sliding = clamp01((slide - T.from) / (T.full - T.from));
    this.bed('squeal')?.set(T.level * sliding ** 1.2 * (wet ? T.wet : 1), lerp(T.pitch[0], T.pitch[1], sliding));
    this.bed('gravel')?.set(T.loose * clamp01(loose / 9), 0.8 + v * 0.01);
    const rolling = clamp01(v / A.roll.full) * (grounded / 4);
    this.bed('roll')?.set(A.roll.level * rolling * (0.6 + A.roll.rough * (rough / Math.max(1, grounded)) * 3), 0.75 + v * 0.016);
    const air = clamp01((v - A.wind.from) / (A.wind.full - A.wind.from));
    this.bed('wind')?.set(A.wind.level * air ** 1.5, lerp(A.wind.pitch[0], A.wind.pitch[1], air), 0.1);
    this.bed('scrape')?.set(this.rubbing > 0 ? A.scrape.level * clamp01(v / 14) : 0, 0.85 + v * 0.008);

    this.shelter(run, dt);
    const open = 1 - this.covered;
    const rain = this.bed('rain');
    rain?.set(wet ? A.rain.level * (A.rain.covered + (1 - A.rain.covered) * open) : 0, 1, 0.15);
    rain?.cut(700 + 9000 * open);
    this.bed('roof')?.set(wet ? A.rain.roof * open : 0, 1, 0.15);
    this.others(run);
  }

  /** Tunnel, parking couvert : l'écho monte, la pluie s'éloigne. */
  private shelter(run: Run, dt: number): void {
    this.coverIn -= dt;
    if (this.coverIn > 0 || !this.mixer) return;
    const N = A.tunnel;
    this.coverIn = N.every;
    const { pos } = run.car;
    const up = run.world.physics.clearDistance(pos.x, pos.y + 1.7, pos.z, 0, 1, 0, N.height, FILTER.rayWalls);
    this.covered = up < N.height - 0.1 ? 1 : 0;
    const echo = this.covered && this.sound('tunnel');
    if (echo) this.mixer.setEcho(echo);
    this.mixer.shelter(this.covered);
  }

  private voiceAt(name: SoundName, bus: 'effects' | 'sirens'): Voice | null {
    const { mixer } = this;
    const buffer = this.sound(name);
    if (!mixer || !buffer) return null;
    const spot = new Spot(mixer, bus);
    return { loop: new Loop(mixer, buffer, spot.input), spot };
  }

  /** Tout ce qui sonne autour : sirènes, poursuivant, voitures croisées, alarmes. */
  private others(run: Run): void {
    const { ear, sirens } = this;
    const S = A.siren;
    let nearest = Infinity;
    let chaser: { x: number; z: number; v: number } | null = null;
    const ranked: { i: number; d: number }[] = [];
    run.police.units.forEach((u, i) => {
      if (!u.active) return;
      const d = Math.hypot(u.car.pos.x - ear.x, u.car.pos.z - ear.z);
      if (u.siren) ranked.push({ i, d });
      if (d < nearest) {
        nearest = d;
        chaser = { x: u.car.pos.x, z: u.car.pos.z, v: Math.abs(u.car.speed) };
      }
    });
    this.tension.nearest = nearest;
    ranked.sort((a, b) => a.d - b.d);
    const heard = ranked.slice(0, this.touch ? S.touchVoices : S.voices).filter((r) => r.d < S.reach);
    heard.forEach(({ i, d }, rank) => {
      const s = sirens.get(i) ?? this.voiceAt('siren', 'sirens');
      if (!s) return;
      sirens.set(i, s);
      const { pos, vel } = run.police.units[i].car;
      // Vitesse de rapprochement le long de la ligne qui sépare la voiture de l'oreille.
      const closing = d > 1 ? ((ear.vx - vel.x) * (pos.x - ear.x) + (ear.vz - vel.z) * (pos.z - ear.z)) / d : 0;
      s.loop.set(1, wave.doppler(closing) * (1 + ((i % 3) - 1) * S.detune), 0.08);
      s.spot.place(ear, pos.x, pos.z, S.level * S.crowd ** rank, S.near, S.reach);
    });
    for (const [i, s] of sirens) if (!heard.some((h) => h.i === i)) s.spot.silence();

    const P = A.pursuer;
    const near = chaser as { x: number; z: number; v: number } | null;
    if (near && nearest < P.reach && (this.pursuer ??= this.voiceAt('chaser', 'effects'))) {
      this.pursuer.loop.set(1, 0.6 + near.v * 0.018, 0.1);
      this.pursuer.spot.place(ear, near.x, near.z, P.level, P.near, P.reach);
    } else this.pursuer?.spot.silence();

    const W = A.whoosh;
    const { car } = run;
    if (this.whooshIn <= 0) {
      for (const c of run.traffic.cars) {
        if (!c.active) continue;
        const dx = c.pos.x - car.pos.x;
        const dz = c.pos.z - car.pos.z;
        if (Math.abs(dx) > 5 || Math.abs(dz) > 5 || Math.hypot(dx, dz) > W.side) continue;
        if (Math.hypot(c.vel.x - car.vel.x, c.vel.z - car.vel.z) < W.speed) continue;
        this.shotAt('whoosh', c.pos.x, c.pos.z, W.level, 12, 60, { rate: this.rng.range(0.85, 1.15) });
        this.whooshIn = W.every;
        break;
      }
    }
    if (this.alarmIn <= 0) {
      const { near: close, reach, every, time, level } = A.alarm;
      this.alarmIn = every;
      const ringing = run.world.parked.awake.find((c) => c.alarm > 0);
      if (ringing) this.shotAt('horn', ringing.pos.x, ringing.pos.z, level, close, reach, { rate: 1.25, time });
    }
  }
}
