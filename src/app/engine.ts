import { Sound } from '../audio/sound';
import { atmosphereFor, type TimeOfDay } from '../config/atmosphere';
import { LIGHT, STREAM } from '../config/display';
import { GAME } from '../config/game';
import { HUD } from '../config/hud';
import type { CarLook } from '../config/looks';
import { PROBE, QUALITY, TRIMS, trimmed, trimsOf, type QualityLevel, type QualitySetting } from '../config/quality';
import type { PlayerCarId } from '../config/vehicles';
import { RUN } from '../config/run';
import { FixedStepper } from '../core/loop';
import { smoothstep } from '../core/math';
import { CityWorld } from '../gameplay/cityWorld';
import { Run, type RunSetup } from '../gameplay/run';
import type { Tutorial } from '../gameplay/tutorial';
import { Input } from '../input/input';
import type { DriverIntent } from '../input/intent';
import { initPhysics } from '../physics/world';
import { CityView } from '../render/city/cityView';
import { RunView } from '../render/run/runView';
import type { Scenery } from '../render/run/showcase';
import { shared } from '../render/shared';
import { Stage } from '../render/stage';
import { CityMap } from '../ui/cityMap';
import { FrameMeter } from '../ui/frameMeter';
import { Hud } from '../ui/hud';
import { el } from '../ui/dom';
import { radioText } from '../ui/radioText';
import { t } from '../ui/i18n';
import { uiBase } from '../ui/scale';
import { TouchControls } from '../ui/touchControls';
import { buildCity } from '../world/city';
import { AutoQuality, guessLevel, isSoftware, levelBelow, readDevice, stepFromProbe, type Device } from './autoQuality';

/** Ce que le moteur doit savoir du ciel, en plus de la mise en place de la fuite. */
export interface RunSky {
  time: TimeOfDay;
  rain: boolean;
}

/**
 * Moteur du jeu : possède la scène, le monde et la boucle d'images. Il joue une fuite à la fois, ou montre
 * un décor derrière un menu. Il ne connaît ni les règles des menus, ni l'argent.
 */
export class Engine {
  readonly stage: Stage;
  readonly world: CityWorld;
  readonly cityView: CityView;
  readonly runView: RunView;
  readonly input = new Input();
  readonly sound: Sound;
  readonly hud: Hud;
  readonly touch: TouchControls;
  readonly meter: FrameMeter;
  readonly map: CityMap;
  run: Run | null = null;
  /** Leçons de la première fuite. */
  tutorial: Tutorial | null = null;
  /** Appelé après chaque image, avec sa durée réelle (s). */
  onFrame: (elapsed: number) => void = () => undefined;

  private quality: AutoQuality;
  private readonly device: Device;
  /** Réglage automatique de départ : deviné, puis mesuré au chargement. */
  private guess: { level: QualityLevel; step: number };
  private readonly light: boolean;
  /** Dernier réglage demandé. La version légère n'en tient compte que si le joueur le change. */
  private wanted: QualitySetting = 'auto';
  private readonly stepper = new FixedStepper();
  readonly ui: HTMLElement;
  /** Voile noir entre l'image 3D et l'interface : changements de décor et de voiture. */
  private readonly veil: HTMLElement;
  private veilShown = 0;
  private skyKey = '';
  private last = 0;
  private time = 0;
  private stopped = false;
  private stillIn = 0;
  /** Le navigateur a retiré l'affichage 3D (carte graphique occupée, onglet oublié). */
  private lost = false;
  /** Appelé quand l'affichage est perdu, puis quand il revient. */
  onDisplay: (lost: boolean) => void = () => undefined;

  /**
   * Construit tout. `progress` va de 0 à 1 et rend la main au navigateur entre deux étapes. `light` : version légère,
   * après un plantage de la carte graphique. Elle passe avant le choix du joueur.
   */
  static async create(canvas: HTMLCanvasElement, ui: HTMLElement, wanted: QualitySetting, progress: (p: number) => Promise<void>, sound = new Sound(), light = false): Promise<Engine> {
    const quality = light ? 'auto' : wanted;
    await Promise.all([initPhysics(), document.fonts.load('700 40px "Barlow Condensed"'), document.fonts.load('500 16px "Barlow"')]);
    await progress(0.25);
    const city = buildCity();
    await progress(0.5);
    const world = new CityWorld(city);
    await progress(0.6);
    const device = readDevice();
    const level = light ? 'low' : quality === 'auto' ? guessLevel(device) : quality;
    const stage = new Stage(canvas, level, !light && !QUALITY[level].hdr && !isSoftware(device));
    const cityView = new CityView(city, stage.spec, light ? LIGHT.texture : undefined);
    await progress(0.7);
    const engine = new Engine(stage, world, cityView, ui, quality, device, sound, light);
    engine.wanted = wanted;
    await engine.warm((p) => progress(0.7 + 0.2 * p));
    return engine;
  }

  private constructor(stage: Stage, world: CityWorld, cityView: CityView, ui: HTMLElement, quality: QualitySetting, device: Device, sound: Sound, light: boolean) {
    this.stage = stage;
    this.world = world;
    this.cityView = cityView;
    this.ui = ui;
    this.device = device;
    this.sound = sound;
    this.guess = { level: stage.level, step: light ? TRIMS.length - 1 : 0 };
    this.light = light;
    this.quality = this.pace(quality);
    this.veil = el('div', 'veil', ui);
    this.runView = new RunView(stage, cityView, world);
    this.map = new CityMap(world.city, HUD.minimap.detail[stage.level]);
    this.hud = new Hud(ui, this.map);
    this.touch = new TouchControls(ui, this.input);
    this.meter = new FrameMeter(this.hud.mapBox);
    stage.scene.add(cityView.group, this.runView.group);
    window.addEventListener('resize', this.resize);
    const { domElement } = stage.renderer;
    domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.display(true);
    });
    domElement.addEventListener('webglcontextrestored', () => this.display(false));
    this.resize();
    this.input.events.on('lights', () => {
      if (this.run && !this.paused) this.run.headlights = !this.run.headlights;
    });
  }

  private pace(setting: QualitySetting): AutoQuality {
    return new AutoQuality(setting, this.guess.level, this.guess.step, this.device.touch);
  }

  /**
   * Fin du chargement, derrière l'écran d'attente : la machine est mesurée sur une vraie rue, puis tout ce qu'une
   * fuite peut montrer est construit, compilé et dessiné une fois. Rien de tout cela ne figera l'image en jeu.
   */
  private async warm(progress: (p: number) => Promise<void>): Promise<void> {
    const { stage, cityView, runView, world } = this;
    this.setSky({ time: 'day', rain: false });
    const { edges } = world.graph;
    const road = edges.filter((e) => e.type === PROBE.road).reduce((a, b) => (b.length > a.length ? b : a));
    const i = road.xs.length >> 1;
    const { camera } = stage;
    camera.position.set(road.xs[i], road.ys[i] + PROBE.height, road.zs[i]);
    camera.lookAt(road.xs[0], road.ys[0] + PROBE.height, road.zs[0]);
    camera.updateMatrixWorld();
    cityView.update(camera.position.x, camera.position.z);
    await stage.compile(PROBE.patience);
    stage.render(0);
    await progress(0.25);
    if (this.light) this.applyDetail();
    else if (this.quality.setting === 'auto') await this.probe();
    await progress(0.4);
    for (const done of runView.warm()) await progress(0.4 + 0.4 * done);
    await stage.compile(PROBE.patience);
    await progress(1);
  }

  /** Envoie les environs à la carte graphique par petits morceaux, une image à la fois. */
  async fill(progress: (p: number) => Promise<void>): Promise<void> {
    const { cityView, stage } = this;
    const { x, z } = stage.camera.position;
    cityView.update(x, z);
    for (const all = cityView.waiting; cityView.waiting > 0 && !this.lost; ) {
      cityView.sending(STREAM.loading[stage.level], () => stage.render(this.time));
      await progress(1 - cityView.waiting / all);
    }
  }

  /** L'affichage 3D est perdu en ce moment. */
  get displayLost(): boolean {
    return this.lost;
  }

  /** Attend le retour d'un affichage perdu. Faux s'il n'est pas revenu à temps (s). */
  async displayBack(seconds: number): Promise<boolean> {
    // Le signal de perte arrive entre deux tâches : on lui laisse le temps de passer.
    await new Promise((resolve) => setTimeout(resolve));
    for (const end = performance.now() + seconds * 1000; this.lost && performance.now() < end; ) await new Promise((resolve) => setTimeout(resolve, 100));
    return !this.lost;
  }

  /** Choisit le réglage qui rendra le jeu fluide dès la première seconde. */
  private async probe(): Promise<void> {
    const { stage } = this;
    for (;;) {
      const step = stepFromProbe(stage.level, stage.measure(PROBE.frames, PROBE.time));
      if (step !== null) {
        this.guess = { level: stage.level, step };
        this.quality = this.pace('auto');
        return this.applyDetail();
      }
      this.guess = { level: levelBelow(stage.level), step: 0 };
      this.quality = this.pace('auto');
      this.applyDetail();
      await stage.compile(PROBE.patience);
      stage.render(0);
    }
  }

  private display(lost: boolean): void {
    this.lost = lost;
    // Un affichage perdu devient un rectangle blanc : mieux vaut le fond sombre de la page.
    this.stage.renderer.domElement.style.visibility = lost ? 'hidden' : '';
    if (!lost) {
      this.cityView.forget();
      this.map.refresh();
      this.stage.restore();
      // La carte graphique vient de lâcher : on lui demande moins.
      if (this.quality.relieve()) this.applyDetail();
      this.stillIn = 0;
    }
    this.onDisplay(lost);
  }

  /** Choix du joueur : un niveau fixe, ou `auto`. */
  setQuality(setting: QualitySetting): void {
    if (setting === this.wanted) return;
    this.wanted = setting;
    this.quality = this.pace(setting);
    this.applyDetail();
  }

  private applyDetail(): void {
    const { level, step } = this.quality;
    const trim = trimsOf(level)[step];
    const spec = trimmed(level, trim);
    this.stage.setDetail(level, spec, trim.resolution);
    this.cityView.setQuality(spec);
    this.runView.effects.setDensity(spec.particles);
    this.run?.setCrowd(spec.traffic, spec.pedestrians);
    this.stillIn = 0;
  }

  /** En pause : la simulation s'arrête et l'image reste figée derrière le menu. */
  get paused(): boolean {
    return this.stopped;
  }

  set paused(v: boolean) {
    if (v === this.stopped) return;
    this.stopped = v;
    this.stillIn = 0;
    this.stepper.reset();
  }

  /** Fenêtre plus haute que large : le jeu demande de la tourner et s'arrête derrière. */
  get upright(): boolean {
    return window.innerHeight > window.innerWidth;
  }

  readonly resize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.stage.resize(w, h);
    this.ui.style.fontSize = `${uiBase(w, h).toFixed(2)}px`;
    const { canvas } = this.hud.minimap;
    this.hud.minimap.resize((canvas.clientWidth || uiBase(w, h) * 11.4) * Math.min(2, window.devicePixelRatio || 1));
    this.stillIn = 0;
  };

  setSky(sky: RunSky): void {
    const key = `${sky.time}${sky.rain}`;
    if (key === this.skyKey) return;
    this.skyKey = key;
    this.stage.setAtmosphere(atmosphereFor(sky.time, sky.rain));
    this.cityView.setNight(shared.uNight.value);
    shared.uWet.value = sky.rain ? 1 : 0;
  }

  /** Coupe franche : l'image part du noir et s'éclaircit. */
  private fadeIn(): void {
    const { style } = this.veil;
    style.transition = 'none';
    style.opacity = '1';
    void this.veil.offsetWidth;
    style.transition = `opacity ${GAME.fade}s ease-out`;
    style.opacity = '0';
    this.veilShown = 0;
  }

  /** Voile imposé par la fuite, sans transition : changement de voiture. */
  private setVeil(v: number): void {
    if (v === this.veilShown) return;
    this.veilShown = v;
    this.veil.style.transition = 'none';
    this.veil.style.opacity = v.toFixed(2);
  }

  /** Lumière du garage : ni heure, ni météo. */
  private setWorkshop(yaw: number): void {
    const key = `garage${yaw.toFixed(2)}`;
    if (key === this.skyKey) return;
    this.skyKey = key;
    this.stage.setWorkshop(yaw);
    this.cityView.setNight(1);
    shared.uWet.value = 0;
  }

  /** Montre un décor derrière un menu. La fuite précédente est retirée du monde. */
  present(scenery: Scenery, sky: RunSky): void {
    this.stop();
    if (scenery.kind === 'garage') this.setWorkshop(Math.atan2(scenery.place.ix, scenery.place.iz));
    else this.setSky(sky);
    this.runView.present(scenery);
    this.stillIn = 0;
    this.fadeIn();
  }

  /** Lance une fuite. La précédente est entièrement retirée du monde. */
  start(setup: RunSetup, car: PlayerCarId, look: CarLook, sky: RunSky, tutorial: Tutorial | null = null): Run {
    this.stop();
    this.tutorial = tutorial;
    this.setSky(sky);
    const run = new Run(this.world, setup);
    this.run = run;
    this.runView.attach(run, car, look);
    this.sound.attach(run, car);
    this.stepper.reset();
    this.hud.reset(tutorial !== null);
    this.hud.show(true);
    this.resize();
    this.fadeIn();
    run.police.events.on('radio', (m) => this.hud.say(radioText(m)));
    run.events.on('launch', ({ grade }) => {
      if (grade !== 'none') this.hud.announce(t(grade === 'perfect' ? 'run.perfect' : 'run.good'), 'good');
    });
    run.events.on('refused', () => this.hud.announce(t('run.refused'), 'bad'));
    run.events.on('puncture', () => this.hud.announce(t('run.puncture'), 'bad'));
    run.events.on('limp', ({ seconds }) => this.hud.announce(t('run.limp', { s: Math.round(seconds) }), 'bad'));
    run.events.on('relay', ({ stage }) => {
      if (stage === 'watched') this.hud.announce(t('relay.watched'), 'bad');
      else if (stage === 'enter') {
        this.hud.announce(t('relay.enter'), 'good');
        this.runView.chase.reset();
      }
    });
    return run;
  }

  stop(): void {
    if (this.quality.between()) this.applyDetail();
    if (!this.run) return;
    this.runView.detach();
    this.sound.detach();
    this.run.dispose();
    this.run = null;
    this.hud.show(false);
  }

  private readonly step = (dt: number): void => this.simulate(dt, this.input.intent);

  /** Un pas de simulation et ses effets sur le décor. */
  simulate(dt: number, intent: DriverIntent): void {
    const { run } = this;
    if (!run) return;
    run.step(dt, intent);
    this.runView.stepped(run, dt);
    this.sound.stepped(run);
    this.tutorial?.update(dt, run, intent);
    const { hits } = this.world.props;
    if (hits.length) {
      this.runView.knocked(hits);
      this.sound.knock(hits.length);
      hits.length = 0;
    }
    if (run.car.impact.impulse > 0) this.runView.chase.hit(run.car.impact.impulse);
  }

  /** Affichage : voitures, caméra, tableau de bord. */
  follow(dt: number, time: number): void {
    const { run } = this;
    this.runView.frame(this.stepper.alpha, dt, time);
    if (!run) return;
    // Noir complet à mi-chemin du changement de voiture.
    this.setVeil(run.swapping > 0 ? smoothstep(0, 0.42, 0.5 - Math.abs(run.swapping / RUN.relay.time - 0.5)) : 0);
    const { pos, yaw } = this.runView.pose;
    const hint = this.tutorial?.hint ?? null;
    this.hud.hint.show(hint);
    this.touch.highlight(hint);
    this.hud.update(run, { run, x: pos.x, z: pos.z, yaw, speed: Math.abs(run.car.speed), scanner: run.setup.assets.scanner }, dt, time);
  }

  draw(dt: number, time: number): void {
    this.follow(dt, time);
    if (!this.lost) this.cityView.sending(STREAM.playing, () => this.stage.render(time));
  }

  /** Une image : commandes, simulation, affichage. */
  frame(elapsed: number): void {
    this.input.update(elapsed);
    if (this.stopped) {
      this.stillIn -= elapsed;
      if (this.stillIn <= 0) {
        this.stillIn = GAME.stillEvery;
        this.draw(0, this.time);
      }
    } else {
      const dt = Math.min(elapsed, 0.1);
      this.time += dt;
      const { run } = this;
      if (run) {
        this.stepper.advance(elapsed, this.step);
        this.runView.chase.lookBack = this.input.lookBack && !run.ended;
      }
      this.draw(dt, this.time);
      if (this.quality.frame(elapsed)) this.applyDetail();
    }
    this.listen(Math.min(elapsed, 0.1));
    if (!this.stopped) this.meter.frame(elapsed, this.stage.pixels, this.quality.level, this.quality.step);
    this.onFrame(elapsed);
  }

  /** Le son suit la caméra ; en pause, seule la musique reste. */
  private listen(dt: number): void {
    const { camera } = this.stage;
    const e = camera.matrixWorld.elements;
    const l = Math.hypot(e[0], e[2]) || 1;
    const { x, y, z } = camera.position;
    this.sound.frame({ x, y, z, rx: e[0] / l, rz: e[2] / l }, this.run !== null && !this.stopped, dt);
  }

  /** Démarre la boucle d'images. */
  play(): void {
    this.last = performance.now();
    const loop = (now: number): void => {
      requestAnimationFrame(loop);
      const elapsed = Math.max(0, (now - this.last) / 1000);
      this.last = now;
      this.frame(elapsed);
    };
    requestAnimationFrame(loop);
  }
}
