import type { StreetMemory } from '../ai/memory';
import { Sound } from '../audio/sound';
import type { AssetId } from '../config/assets';
import type { Contract } from '../config/contracts';
import { DISPLAY } from '../config/display';
import { GAME } from '../config/game';
import { ADS } from '../config/platform';
import { LEVELS } from '../config/progression';
import type { Options } from '../config/options';
import type { QualitySetting } from '../config/quality';
import { POSTS } from '../config/targets';
import type { PlayerCarId } from '../config/vehicles';
import { StateMachine } from '../core/fsm';
import { storyContract } from '../gameplay/contracts';
import { wear } from '../gameplay/damage';
import { fragileLoss } from '../gameplay/economy';
import { assetSlots, claimLevel, dayOf, levelOf, zonesOf } from '../gameplay/experience';
import { aimEarned, objectivesOf } from '../gameplay/objectives';
import { brief, defaultChoice, mostRemembered, planRun, type Briefing, type Choice } from '../gameplay/planning';
import {
  board, buyCar, buyUpgrade, chooseCar, claimAtGarage, currentCar, currentSpec, doublePay, keepMemory, policeMemory, repair, setLook, settleContract, spendJokers, stockCar, teach, watchedHideouts,
  type Progress, type Settlement,
} from '../gameplay/progress';
import type { Run, RunResult } from '../gameplay/run';
import { Tutorial } from '../gameplay/tutorial';
import { acting } from '../input/intent';
import type { Platform } from '../platform/platform';
import { Session, type AdStage } from '../platform/session';
import { SaveStore, type Loaded, type LoadStatus, type SaveData, type Vault } from '../save/save';
import { achievementName, goalText, jokerText, xpText } from '../ui/describe';
import { DisplayNotice } from '../ui/displayNotice';
import { el, setText } from '../ui/dom';
import { canFill, toggleFull } from '../ui/fullscreen';
import { detectLanguage, language, setLanguage, t, type TextKey } from '../ui/i18n';
import { actionLabel, layoutFor } from '../ui/keyLabels';
import type { Screen } from '../ui/kit';
import { Navigator } from '../ui/navigator';
import { trailOf } from '../ui/routePainter';
import { ContractsScreen } from '../ui/screens/contracts';
import { GarageScreen } from '../ui/screens/garage';
import { OptionsScreen } from '../ui/screens/options';
import { PauseScreen } from '../ui/screens/pause';
import { RouteScreen } from '../ui/screens/route';
import { PrepareScreen } from '../ui/screens/prepare';
import { ResultScreen, verdictKey, type Offer, type Outcome } from '../ui/screens/result';
import { WelcomeScreen } from '../ui/screens/welcome';
import { TurnNotice } from '../ui/turnNotice';
import '../ui/screens.css';
import { setUnits } from '../ui/units';
import { BootScreen } from './bootScreen';
import { relaunch, relaunches } from './relaunch';
import { Engine } from './engine';

export type GameState = 'idle' | 'welcome' | 'garage' | 'route' | 'contracts' | 'prepare' | 'drive' | 'pause' | 'options' | 'ending' | 'result';

const TRANSITIONS: Record<GameState, readonly GameState[]> = {
  idle: ['welcome', 'drive', 'garage'],
  welcome: ['drive', 'garage'],
  garage: ['contracts', 'options', 'route'],
  route: ['garage'],
  contracts: ['garage', 'prepare'],
  prepare: ['contracts', 'drive'],
  drive: ['pause', 'ending', 'result'],
  pause: ['drive', 'result', 'options'],
  options: ['garage', 'pause'],
  ending: ['result'],
  result: ['drive', 'garage', 'prepare'],
};

/** États où le monde est figé derrière l'écran. */
const STILL: readonly GameState[] = ['pause', 'prepare', 'result'];

/** Déroulement du jeu : garage, contrats, préparation, conduite, résultat, et ce que le joueur garde. */
export class Game {
  readonly engine: Engine;
  readonly store: SaveStore;
  readonly data: SaveData;
  readonly session: Session;
  private readonly platform: Platform;
  private readonly status: LoadStatus;
  private readonly machine: StateMachine<GameState>;
  private readonly welcome: WelcomeScreen;
  private readonly garage: GarageScreen;
  private readonly route: RouteScreen;
  private readonly contracts: ContractsScreen;
  private readonly preparation: PrepareScreen;
  private readonly pause: PauseScreen;
  private readonly options: OptionsScreen;
  private readonly result: ResultScreen;
  private readonly ending: HTMLElement;
  private readonly turn: TurnNotice;
  private readonly display: DisplayNotice;
  /** Le joueur vient de se connecter : sa partie est peut-être une autre, à relire dès qu'il ne conduit plus. */
  private otherAccount = false;
  /** Nombre de fois où l'affichage 3D a été perdu. */
  private losses = 0;
  /** Raisons de se taire : le son ne revient que lorsqu'il n'en reste aucune. */
  private readonly silences = new Set<'away' | 'ad' | 'portal' | 'display'>();
  private readonly navigator: Navigator;
  private readonly screens: Partial<Record<GameState, Screen>>;
  /** Contrat en cours : ses données, les choix du joueur, puis son bilan. */
  private briefing: Briefing;
  private choice: Choice;
  /** Jokers dépensés au départ de la fuite en cours. */
  private spent: AssetId[] = [];
  private settlement: Settlement | null = null;
  private outcome: Outcome | null = null;
  /** Une publicité passe avant ce départ : un second appui ne compte pas. */
  private leaving = false;
  private memory: StreetMemory;
  /** Décor affiché derrière les menus, et le prochain, attendu un instant pendant que le joueur parcourt la liste. */
  private decor = '';
  private nextDecor: Contract | null = null;
  private decorIn = 0;
  private endingLeft = 0;
  /** Objectifs de la fuite en cours, relus à courte période. */
  private checkAims: () => void = () => undefined;
  private aimsIn = 0;
  private endingFor = 0;

  constructor(engine: Engine, ui: HTMLElement, store: SaveStore, loaded: Loaded, platform: Platform) {
    this.engine = engine;
    this.platform = platform;
    this.session = new Session(platform);
    this.store = store;
    this.data = loaded.data;
    this.status = loaded.status;
    // Niveaux et succès déjà atteints par une ancienne sauvegarde : leurs récompenses sont versées maintenant.
    claimAtGarage(this.progress);
    this.openZones();
    this.memory = this.freshMemory();
    this.briefing = this.brief(storyContract(0));
    this.choice = defaultChoice(this.briefing);
    this.ending = el('div', 'ending', ui);
    this.ending.setAttribute('role', 'status');
    this.garage = new GarageScreen(ui, {
      look: (car) => this.lookAtCar(car),
      buy: (car) => this.trade(buyCar(this.progress, car)),
      repair: () => this.trade(repair(this.progress)),
      upgrade: (id) => this.trade(buyUpgrade(this.progress, id)),
      style: (slot, id) => this.restyle(setLook(this.progress, slot, id)),
      route: () => this.toRoute(),
      next: () => this.toContracts(),
      options: () => this.toOptions(),
    });
    this.welcome = new WelcomeScreen(ui, { change: (patch) => this.changeOptions(patch), play: () => this.begin() });
    this.route = new RouteScreen(ui, { claim: (levels) => this.claimOnRoute(levels), back: () => this.toGarage() });
    this.contracts = new ContractsScreen(ui, { look: (c) => this.lookAtPlace(c), prepare: (c) => this.toPrepare(c), back: () => this.toGarage() });
    this.preparation = new PrepareScreen(ui, engine.map, { start: () => this.depart(), back: () => this.toContracts() });
    this.pause = new PauseScreen(ui, { resume: () => this.resume(), abandon: () => engine.run?.abandon(), options: () => this.toOptions(), steering: (touchSteering) => this.changeOptions({ touchSteering }) });
    this.options = new OptionsScreen(ui, {
      change: (patch) => this.changeOptions(patch),
      preview: (bus) => engine.sound.preview(bus),
      back: () => this.leaveOptions(),
    }, this.fills);
    this.result = new ResultScreen(ui, engine.map, {
      again: () => this.depart(),
      replan: () => this.toPrepare(this.briefing.contract, true),
      next: () => this.toGarage(),
      reward: () => void this.watchVideo(),
      claim: (level) => this.claimOnResult(level),
    });
    this.screens = { welcome: this.welcome, garage: this.garage, route: this.route, contracts: this.contracts, prepare: this.preparation, pause: this.pause, options: this.options, result: this.result };
    this.machine = new StateMachine<GameState>('idle', TRANSITIONS, (to, from) => this.changed(to, from));
    this.navigator = new Navigator(() => (engine.input.frozen ? null : this.screen));
    this.turn = new TurnNotice(ui);
    this.display = new DisplayNotice(ui);
    this.session.onAd = (stage) => this.duringAd(stage);
    platform.onMute = () => this.silence('portal', platform.muted);
    platform.onAccount = () => {
      this.otherAccount = true;
      if (!engine.run && !this.leaving) this.reopen();
    };
    engine.onDisplay = (lost) => this.displayLost(lost);
    engine.input.events.on('pause', () => this.pauseKey());
    engine.input.events.on('fullscreen', () => this.fills && toggleFull());
    engine.input.events.on('blur', () => {
      this.silence('away', true);
      this.session.leave(true);
      if (this.machine.is('drive')) this.machine.go('pause');
    });
    engine.input.events.on('menu', ({ action }) => {
      if (this.machine.is('ending')) this.skip();
      else this.navigator.pad(action);
    });
    engine.input.events.on('device', () => this.showDevice());
    window.addEventListener('resize', () => this.checkTurn());
    engine.input.events.on('focus', () => {
      this.silence('away', false);
      this.session.leave(false);
    });
    ui.addEventListener('click', (e) => {
      if ((e.target as Element).closest('button')) engine.sound.ui('ok');
    });
    engine.onFrame = (dt) => this.frame(dt);
    window.addEventListener('pointerdown', this.skip);
    window.addEventListener('keydown', this.skipKey);
    ui.dataset.portal = platform.id;
    if (platform.handheld !== null) engine.input.prefer(platform.handheld);
    this.silence('portal', platform.muted);
    this.applyOptions();
    this.showDevice();
  }

  /** Le plein écran est l'affaire du jeu seulement hors d'un portail. */
  private get fills(): boolean {
    return this.platform.id === 'local' && canFill();
  }

  get state(): GameState {
    return this.machine.state;
  }

  get progress(): Progress {
    return this.data.progress;
  }

  /** Écran affiché par-dessus le jeu, s'il y en a un. */
  get screen(): Screen | null {
    return this.screens[this.machine.state] ?? null;
  }

  private changed(to: GameState, from: GameState): void {
    if (from === 'drive') this.session.halt();
    const { run } = this.engine;
    if (to === 'pause' && run) this.pause.fill(this.briefing.contract, run.tally);
    if (to === 'pause') this.offerSteering();
    this.screens[from]?.hide();
    const { engine } = this;
    engine.input.release();
    engine.input.blocked = to !== 'drive';
    engine.paused = this.still;
    engine.hud.show(to === 'drive');
    engine.touch.show(to === 'drive' && engine.input.device === 'touch');
    this.ending.dataset.on = to === 'ending' ? '1' : '0';
    this.screens[to]?.show();
  }

  /** Le monde est figé derrière l'écran. */
  private get still(): boolean {
    return STILL.includes(this.machine.state) || (this.machine.is('options') && this.engine.run !== null) || this.turn.visible || this.display.visible;
  }

  // --- portail : son, publicités, affichage perdu -------------------------------------

  private silence(why: 'away' | 'ad' | 'portal' | 'display', on: boolean): void {
    if (on) this.silences.add(why);
    else this.silences.delete(why);
    this.engine.sound.mute(this.silences.size > 0);
  }

  /** Publicité demandée : plus rien ne répond. Affichée : le son se coupe aussi. Finie : tout revient. */
  private duringAd(stage: AdStage): void {
    const { input, ui } = this.engine;
    const busy = stage !== 'none';
    input.release();
    input.frozen = busy;
    ui.inert = busy;
    ui.classList.toggle('waiting', stage === 'asked');
    this.silence('ad', stage === 'showing');
    // Une publicité arrivée trop tard ne passe jamais par-dessus la conduite.
    if (stage === 'showing' && this.machine.is('drive')) this.machine.go('pause');
    if (busy) return;
    window.focus();
    this.screen?.focus();
  }

  /** L'affichage 3D a disparu, puis revient : la fuite attend en pause, rien n'est perdu. */
  private displayLost(lost: boolean): void {
    const { engine } = this;
    // L'affichage revient puis lâche encore : la version légère a plus de chances de tenir.
    if (lost && ++this.losses >= DISPLAY.losses && !engine.run && relaunch(false)) return;
    if (lost && this.machine.is('drive')) this.machine.go('pause');
    this.display.show(lost);
    this.silence('display', lost);
    engine.input.frozen = lost;
    engine.paused = this.still;
    if (!lost) this.screen?.focus();
  }

  /** Aides et commandes à l'écran selon l'appareil que le joueur vient d'utiliser. */
  private showDevice(): void {
    const { input, hud, touch, ui } = this.engine;
    ui.classList.toggle('touch', input.device === 'touch');
    ui.classList.toggle('pad', input.device === 'gamepad');
    touch.show(this.machine.is('drive') && input.device === 'touch');
    hud.hint.draw();
    const o = this.data.options;
    if (this.machine.is('options')) this.options.fill(o, input.device, input.pad.playstation);
    if (this.machine.is('welcome')) this.welcome.fill(o, input.device, input.pad.playstation);
    this.offerSteering();
    this.engine.resize();
  }

  private offerSteering(): void {
    this.pause.offer(this.engine.input.device === 'touch' ? this.data.options.touchSteering : null);
  }

  /**
   * Fenêtre plus haute que large : le jeu demande de la tourner. Une fuite déjà lancée passe en pause ;
   * si l'équipe n'est pas encore montée, elle reprend seule dès que l'écran est dans le bon sens.
   */
  checkTurn(): void {
    const { engine } = this;
    this.turn.show(engine.upright, engine.input.device === 'touch');
    if (this.turn.visible && this.machine.is('drive') && (engine.run?.time ?? 0) > 0) this.machine.go('pause');
    engine.paused = this.still;
    engine.input.blocked = !this.machine.is('drive') || this.turn.visible;
    if (this.turn.visible) {
      engine.input.release();
      this.session.halt();
    }
  }

  /** Relit la partie du compte qui vient de s'ouvrir, comme au premier chargement. */
  private reopen(): void {
    location.reload();
  }

  /** Première ouverture : la langue. Ensuite, le jeu reprend tout de suite là où il en était. */
  open(): void {
    const { input } = this.engine;
    this.report();
    if (this.data.options.language !== 'auto' || this.platform.direct) return this.begin();
    this.showPlace(this.briefing.contract);
    this.welcome.fill(this.data.options, input.device, input.pad.playstation);
    this.machine.go('welcome');
  }

  /** Au volant tant que le premier contrat n'est pas réussi, au garage ensuite. */
  begin(): void {
    // La langue montrée est celle que le joueur accepte : elle ne sera plus demandée.
    if (this.data.options.language === 'auto' && !this.platform.direct) this.changeOptions({ language: language() });
    if (this.progress.won > 0) this.toGarage();
    else {
      this.drive();
      if (this.status === 'broken') this.engine.hud.announce(t('save.broken'), 'bad', GAME.warningTime);
    }
  }

  save(): void {
    this.store.store(this.data);
  }

  /** Dit au portail où en est le joueur. */
  private report(): void {
    const p = this.progress;
    this.session.report({ level: levelOf(p), last: LEVELS.last, facts: { won: p.won, played: p.played, car: p.car, job: this.briefing.contract.id } });
  }

  /** Répercute les options du joueur partout où elles comptent. */
  applyOptions(): void {
    const { engine } = this;
    const o = this.data.options;
    engine.setQuality(o.quality);
    engine.touch.setSteering(o.touchSteering);
    setUnits(o.units);
    setLanguage(o.language === 'auto' ? detectLanguage(this.platform.locale) : o.language);
    engine.hud.translate();
    const { input } = engine;
    engine.hud.hint.label = (action) => actionLabel(action, input.device, layoutFor(o.keyboard, language()), input.pad.playstation, o.keys);
    input.bind(o.keys);
    engine.hud.hint.draw();
    engine.runView.calmFlashes = o.calmFlashes;
    engine.meter.show(o.showFps);
    engine.runView.chase.shakeEnabled = o.shake;
    engine.sound.setVolumes(o);
    if (engine.run) this.handOver(engine.run);
  }

  /** Réglages de conduite du joueur sur la voiture de cette fuite. */
  private handOver(run: Run): void {
    const o = this.data.options;
    run.hands.sensitivity = o.sensitivity;
    Object.assign(run.car.assists, { abs: o.abs, tcs: o.tcs, countersteer: o.countersteer });
  }

  private changeOptions(patch: Partial<Options>): void {
    Object.assign(this.data.options, patch);
    this.applyOptions();
    this.save();
  }

  private toOptions(): void {
    if (!this.machine.can('options')) return;
    const { input } = this.engine;
    this.options.fill(this.data.options, input.device, input.pad.playstation);
    this.machine.go('options');
  }

  /** Retour à l'écran d'où l'on vient : la fuite en pause, ou le garage. */
  private leaveOptions(): void {
    this.machine.go(this.engine.run ? 'pause' : 'garage');
  }

  /** Quartiers débloqués : barrages, circulation et plan de la ville. */
  private openZones(): void {
    const { world, map } = this.engine;
    const open = zonesOf(this.progress);
    if (world.zones.length === open.length && world.zones.every((z) => open.includes(z))) return;
    world.setZones(open);
    map.refresh();
  }

  private freshMemory(): StreetMemory {
    return policeMemory(this.progress, this.engine.world.graph.edges.length);
  }

  private brief(contract: Contract): Briefing {
    const { graph, city } = this.engine.world;
    return brief(graph, city, contract, watchedHideouts(this.progress));
  }

  // --- garage --------------------------------------------------------------------

  private toGarage(): void {
    if (!this.machine.can('garage')) return;
    if (this.otherAccount) return this.reopen();
    const p = this.progress;
    // La fuite est finie : un quartier gagné s'ouvre avant le prochain contrat.
    this.engine.stop();
    this.openZones();
    const first = teach(p, 'garage');
    if (first) this.save();
    const notice: TextKey | null = !this.store.available ? 'save.unavailable' : first ? 'lesson.garage' : null;
    // Une voiture gagnée sur la route peut compléter un succès.
    this.garage.fill(p, this.winNotice() ?? (notice ? () => t(notice) : null));
    this.showCar(p.car);
    this.machine.go('garage');
  }

  private showCar(car: PlayerCarId): void {
    const id = this.progress.hideouts[0] ?? this.engine.world.city.hideouts[0].id;
    const place = this.engine.world.city.hideouts.find((h) => h.id === id);
    // Une voiture à vendre est neuve ; la sienne montre ses bosses.
    const { condition, look } = this.progress.cars[car] ?? stockCar;
    if (place) this.present(`${id}-${car}-${wear(condition).toFixed(3)}`, () => this.engine.present({ kind: 'garage', place, car, condition, look }, { time: 'night', rain: false }));
  }

  private lookAtCar(car: PlayerCarId): void {
    if (chooseCar(this.progress, car)) this.save();
    this.showCar(car);
  }

  /** Succès atteint sans rouler, par un achat ou une voiture gagnée : il est accordé tout de suite. */
  private winNotice(): (() => string) | null {
    const [first] = claimAtGarage(this.progress);
    if (!first) return null;
    this.save();
    return () => t('garage.won', { name: achievementName(first), xp: xpText(first.xp), joker: jokerText([first.joker]) });
  }

  /** Après un achat accepté : on enregistre tout de suite, puis l'écran se met à jour. */
  private trade(done: boolean): void {
    if (done) {
      const won = this.winNotice();
      if (won) this.garage.tell(won);
      this.save();
      this.openZones();
    }
    this.engine.sound.ui(done ? 'cash' : 'deny');
    this.garage.refresh();
    this.showCar(this.progress.car);
  }

  /** Nouvelle peinture, jantes, motif ou fumée : la voiture change sous les yeux du joueur. */
  private restyle(done: boolean): void {
    if (!done) return;
    this.save();
    const { car } = this.progress;
    this.engine.runView.wear(car, currentCar(this.progress).look);
    this.garage.refresh();
  }

  private toRoute(): void {
    if (!this.machine.can('route')) return;
    this.route.fill(this.progress, dayOf(new Date()));
    this.machine.go('route');
  }

  /** Le joueur récupère des récompenses de la route. Renvoie celles qu'il a vraiment reçues. */
  private claim(levels: readonly number[]): number[] {
    const got = levels.filter((n) => claimLevel(this.progress, n));
    if (got.length) this.save();
    this.engine.sound.ui(got.length ? 'cash' : 'deny');
    return got;
  }

  private claimOnRoute(levels: readonly number[]): void {
    if (!this.claim(levels).length) return;
    this.openZones();
    this.route.collected();
  }

  /** Depuis le résultat : un quartier gagné s'ouvrira au retour au garage, la fuite étant finie. */
  private claimOnResult(level: number): void {
    const { outcome } = this;
    if (!outcome || !this.claim([level]).length) return;
    outcome.pending = [...this.progress.pending];
    outcome.taken.push(level);
    this.result.collected(outcome);
  }

  // --- contrats et préparation -----------------------------------------------------

  private toContracts(): void {
    if (!this.machine.can('contracts')) return;
    const offers = board(this.progress);
    const chosen = this.machine.is('prepare') ? Math.max(0, offers.findIndex((c) => c.id === this.briefing.contract.id)) : 0;
    this.contracts.fill(offers, this.progress.money, this.progress.pressure, chosen);
    this.showPlace(offers[chosen]);
    this.machine.go('contracts');
  }

  private showPlace(c: Contract): void {
    this.nextDecor = null;
    const place = this.engine.world.city.targets.find((o) => o.id === c.target);
    if (place) this.present(`${c.target}-${c.time}-${c.rain}`, () => this.engine.present({ kind: 'place', place }, { time: c.time, rain: c.rain }));
  }

  /** Le décor suit le choix après un court délai : parcourir la liste reste immédiat. */
  private lookAtPlace(c: Contract): void {
    this.nextDecor = c;
    this.decorIn = GAME.decorDelay;
  }

  private present(key: string, show: () => void): void {
    if (key === this.decor) return;
    this.decor = key;
    show();
  }

  private toPrepare(contract: Contract, keep = false): void {
    if (!this.machine.can('prepare')) return;
    const p = this.progress;
    this.nextDecor = null;
    this.briefing = this.brief(contract);
    if (!keep) this.choice = defaultChoice(this.briefing);
    this.memory = this.freshMemory();
    this.preparation.fill({
      briefing: this.briefing,
      choice: this.choice,
      memory: this.memory.top(this.memory.values.length),
      jokers: p.jokers,
      slots: assetSlots(p),
      pending: p.pending,
      lesson: this.lesson(),
    });
    this.save();
    this.machine.go('prepare');
  }

  /** Explication due avant ce contrat : une seule à la fois, et chacune une seule fois. */
  private lesson(): TextKey | null {
    const p = this.progress;
    if (teach(p, 'prepare')) return 'lesson.prepare';
    if (teach(p, 'patrols')) return 'lesson.patrols';
    if (p.won >= GAME.memoryLesson && teach(p, 'memory')) return 'lesson.memory';
    if (this.briefing.hideouts.some((h) => h.watched) && teach(p, 'watched')) return 'lesson.watched';
    return null;
  }

  // --- conduite ----------------------------------------------------------------------

  /** « En place » et « Recommencer » : seul moment où une publicité peut passer, avant que la fuite commence. */
  private depart(): void {
    if (this.leaving || !this.machine.can('drive')) return;
    if (this.otherAccount) return this.reopen();
    if (!this.session.intermissionDue(this.progress.won)) {
      this.drive();
      return;
    }
    this.leaving = true;
    void this.session.intermission().then(() => {
      this.leaving = false;
      this.drive();
    });
  }

  /** Lance (ou relance) la fuite préparée. */
  drive(): void {
    if (!this.machine.can('drive')) return;
    const { engine, progress: p, briefing, choice } = this;
    const { contract } = briefing;
    const guided = p.won === 0;
    this.memory = this.freshMemory();
    // Un joker ne part jamais deux fois sans que le joueur l'ait choisi : « Recommencer » repart sans.
    this.spent = spendJokers(p, choice.assets);
    choice.assets = [];
    if (this.spent.length) this.save();
    const setup = planRun(
      briefing, { ...choice, assets: this.spent }, { spec: currentSpec(p), condition: currentCar(p).condition }, { memory: this.memory, watched: watchedHideouts(p), pressure: p.pressure }, `${contract.id}-${p.played}`, { traffic: engine.stage.spec.traffic, people: engine.stage.spec.pedestrians },
    );
    if (guided) setup.wait = POSTS.firstWait;
    this.decor = '';
    this.settlement = null;
    this.outcome = null;
    this.session.departed();
    const run = engine.start(setup, p.car, currentCar(p).look, { time: contract.time, rain: contract.rain }, guided ? new Tutorial() : null);
    this.handOver(run);
    run.events.on('end', (r) => this.finish(r));
    if (contract.rule === 'fragile') this.watchCargo(run);
    const { goal } = contract;
    if (goal) engine.hud.announce(t('run.goal', { goal: goalText(goal) }), 'plain', GAME.goalTime);
    this.watchAims(run, contract);
    this.machine.go('drive');
  }

  /** Un objectif atteint en roulant se dit tout de suite, une seule fois. */
  private watchAims(run: Run, contract: Contract): void {
    const left = [...(contract.goal ? [contract.goal] : []), ...objectivesOf(contract)];
    this.checkAims = () => {
      const { tally } = run;
      for (let i = left.length - 1; i >= 0; i--) {
        if (!aimEarned(left[i], tally)) continue;
        const [aim] = left.splice(i, 1);
        this.engine.hud.announce(t('goal.reached', { goal: goalText(aim) }), 'good');
      }
    };
  }

  /** Objet fragile : chaque choc qui coûte de l'argent se voit tout de suite. */
  private watchCargo(run: Run): void {
    let told = 0;
    run.events.on('crash', () => {
      const lost = Math.round(fragileLoss(run.shocks) * 100);
      if (lost <= told) return;
      told = lost;
      this.engine.hud.announce(t('run.fragile', { n: lost }), 'bad');
    });
  }

  private pauseKey(): void {
    if (this.machine.is('drive')) this.machine.go('pause');
    else this.screen?.back();
  }

  private resume(): void {
    if (this.machine.is('pause')) this.machine.go('drive');
  }

  /** La fuite est finie : tout est réglé et enregistré avant même la dernière scène. */
  private finish(r: RunResult): void {
    const p = this.progress;
    this.settlement = settleContract(p, this.briefing.contract, r, this.choice.hideout, dayOf(new Date()), this.spent);
    keepMemory(p, this.memory);
    this.save();
    this.report();
    if (this.settlement.finale) this.session.celebrate();
    setText(this.ending, t(verdictKey(r)));
    this.ending.dataset.won = r.won ? '1' : '0';
    this.endingFor = 0;
    this.endingLeft = r.won ? GAME.endingWon : GAME.endingLost;
    if (r.reason === 'abandoned') this.conclude();
    else {
      this.engine.sound.sting(r.won);
      this.machine.go('ending');
    }
  }

  /** Affiche le résultat, tout de suite. */
  conclude(): void {
    const { run, world } = this.engine;
    const { settlement } = this;
    if (!run?.result || !settlement || !this.machine.can('result')) return;
    const { start } = run.setup;
    this.outcome = {
      contract: this.briefing.contract,
      result: run.result,
      settlement,
      trail: trailOf(run),
      start: { x: start.x, z: start.z },
      end: { x: run.car.pos.x, z: run.car.pos.z },
      remembered: mostRemembered(world.graph, this.freshMemory()),
      choices: this.progress.won > 0,
      offer: this.offer(settlement),
      reward: null,
      pending: [...this.progress.pending],
      taken: [],
      spent: this.spent,
    };
    this.result.fill(this.outcome);
    this.machine.go('result');
  }

  /** Récompense qui vaut la peine après ce résultat : doubler un gain, sinon réparer une voiture bien abîmée. */
  private offer(s: Settlement): Offer | null {
    const wanted = s.total > 0 ? 'double' : wear(currentCar(this.progress).condition) >= ADS.repairWear ? 'repair' : null;
    return this.session.offer(this.progress.won) ? wanted : null;
  }

  /** Vidéo choisie par le joueur. La récompense est versée une fois, et seulement si la vidéo est allée au bout. */
  private async watchVideo(): Promise<void> {
    const { outcome } = this;
    if (!outcome?.offer) return;
    const { offer, settlement } = outcome;
    outcome.offer = null;
    outcome.reward = 'none';
    await this.session.reward(() => {
      const p = this.progress;
      if (offer === 'double' ? !doublePay(p, settlement) : !repair(p, true)) return;
      outcome.reward = offer;
      this.save();
      this.engine.sound.ui('cash');
      if (this.outcome === outcome) this.result.settle(outcome);
      else if (this.machine.is('garage')) this.garage.fill(p, null);
    });
    if (outcome.reward === 'none' && this.outcome === outcome) this.result.settle(outcome);
  }

  private frame(elapsed: number): void {
    if (this.machine.is('drive') && !this.session.active && acting(this.engine.input.intent)) this.session.play();
    const dt = Math.min(elapsed, 0.1);
    if (this.nextDecor && this.machine.is('contracts') && (this.decorIn -= elapsed) <= 0) this.showPlace(this.nextDecor);
    if (this.machine.is('drive') && (this.aimsIn -= dt) <= 0) {
      this.aimsIn = GAME.aimsEvery;
      this.checkAims();
    }
    if (!this.machine.is('ending')) return;
    this.endingFor += dt;
    this.endingLeft -= dt;
    if (this.endingLeft <= 0) this.conclude();
  }

  private readonly skip = (): void => {
    if (this.machine.is('ending') && this.endingFor > GAME.skipAfter) this.conclude();
  };

  private readonly skipKey = (e: KeyboardEvent): void => {
    if (!e.repeat && (e.code === 'Enter' || e.code === 'Space' || e.code === 'Escape')) this.skip();
  };
}

const webgl2 = (): boolean => {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    // Un téléphone n'accorde que quelques affichages 3D : celui-ci est rendu tout de suite.
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return gl !== null;
  } catch {
    return false;
  }
};

/** Après des plantages, le navigateur peut interdire la 3D pendant deux minutes : on attend qu'il la rende. */
async function webglBack(boot: BootScreen): Promise<boolean> {
  if (webgl2()) return true;
  boot.say(relaunches() ? 'load.waiting' : 'load.noWebgl');
  for (const end = performance.now() + DISPLAY.patience * 1000; performance.now() < end; ) {
    await new Promise((resolve) => setTimeout(resolve, DISPLAY.retry * 1000));
    if (webgl2()) return true;
  }
  return false;
}

/** Charge la partie enregistrée et le jeu, puis met le joueur au volant ou au garage. */
export async function startGame(canvas: HTMLCanvasElement, ui: HTMLElement, platform: Platform, opening: Promise<void>, forced: QualitySetting | null): Promise<void> {
  await Promise.race([opening, new Promise((resolve) => setTimeout(resolve, platform.patience * 1000))]);
  // Le stockage est choisi une fois : un portail qui répond en retard ne remplace pas la partie en cours.
  let vault: Vault | null = null;
  const store = new SaveStore(() => (vault ??= platform.vault()));
  const loaded = store.load();
  if (forced) loaded.data.options.quality = forced;
  const { language: wanted, quality } = loaded.data.options;
  setLanguage(wanted === 'auto' ? detectLanguage(platform.locale) : wanted);
  const boot = new BootScreen();
  const again = (): void => void relaunch(true);
  if (!(await webglBack(boot))) return relaunches() ? boot.fail('load.displayLost', again) : boot.fail('load.noWebgl');
  try {
    await boot.progress(0.1);
    // Les sons se calculent à côté du chargement : ils sont prêts quand le jeu commence.
    const sound = new Sound();
    void sound.prepare(loaded.data.progress.car);
    const engine = await Engine.create(canvas, ui, quality, (p) => boot.progress(p), sound, relaunches() > 0);
    // La carte graphique a lâché pendant le chargement et n'est pas revenue : le jeu repart plus léger.
    if (!(await engine.displayBack(DISPLAY.loadWait))) return void (relaunch(false) || boot.fail('load.displayLost', again));
    const game = new Game(engine, ui, store, loaded, platform);
    void opening.then(() => game.session.opened());
    game.open();
    game.checkTurn();
    engine.frame(0);
    await engine.fill((p) => boot.progress(0.9 + 0.1 * p));
    if (!(await engine.displayBack(DISPLAY.loadWait))) return void (relaunch(false) || boot.fail('load.displayLost', again));
    await boot.progress(1);
    boot.done();
    engine.play();
    // Perdu pendant les toutes dernières étapes : le jeu ne le savait pas encore.
    if (engine.displayLost) engine.onDisplay(true);
    game.session.finishLoading();
    if (__DEV_TOOLS__) (await import('../dev/hooks')).installHooks(game);
  } catch (e) {
    const gl = canvas.getContext('webgl2');
    if (!gl || gl.isContextLost()) return void (relaunch(false) || boot.fail('load.displayLost', again));
    boot.fail('load.failed');
    throw e;
  }
}
