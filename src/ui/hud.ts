import type { PoliceMode } from '../ai/dispatch';
import type { Eye } from '../ai/beat';
import { tooFast } from '../ai/offences';
import { HUD } from '../config/hud';
import { PATROL } from '../config/patrol';
import { RUN } from '../config/run';
import { clamp01 } from '../core/math';
import type { Run } from '../gameplay/run';
import { CarState } from './carState';
import type { CityMap } from './cityMap';
import { el, icon, setData, setText, type IconName } from './dom';
import './hud.css';
import { Hint } from './hint';
import { onLanguage, t, type TextKey } from './i18n';
import { Minimap, type MapView } from './minimap';
import { speedText, speedUnit, speedValue } from './units';

const STATUS: Record<Exclude<PoliceMode, 'idle'>, { key: TextKey; icon: IconName }> = {
  pursuit: { key: 'status.pursuit', icon: 'eye' },
  search: { key: 'status.search', icon: 'search' },
  lost: { key: 'status.lost', icon: 'hidden' },
};

/**
 * Affichage de conduite. En permanence : vitesse, état de la voiture, alerte, mini-carte, statut.
 * Le reste apparaît quand il sert, puis s'efface.
 */
export class Hud {
  readonly root: HTMLElement;
  readonly minimap: Minimap;
  /** Colonne du plan : tout ce qui s'ajoute dessous le laisse à sa place. */
  readonly mapBox: HTMLElement;
  /** Aide de la première fuite. */
  readonly hint: Hint;
  private readonly status: HTMLElement;
  private readonly statusText: HTMLElement;
  private readonly statusHint: HTMLElement;
  private readonly statusBar: HTMLElement;
  private readonly icons = new Map<PoliceMode, SVGSVGElement>();
  /** Une patrouille ordinaire regarde le joueur : ce qu'il faut faire pour qu'elle le laisse passer. */
  private readonly eye: HTMLElement;
  private readonly eyeTitle: HTMLElement;
  private readonly eyeRule: HTMLElement;
  private readonly level: HTMLElement;
  private readonly levelText: HTMLElement;
  private readonly speed: HTMLElement;
  private readonly unit: HTMLElement;
  private readonly car: CarState;
  private readonly engine: HTMLElement;
  private readonly distance: HTMLElement;
  private readonly arrest: HTMLElement;
  private readonly arrestBar: HTMLElement;
  private readonly arrestText: HTMLElement;
  private readonly radio: HTMLElement;
  private readonly radioText: HTMLElement;
  private readonly notice: HTMLElement;
  private readonly cue: HTMLElement;
  private readonly cueRing: HTMLElement;
  private readonly cueText: HTMLElement;
  private radioLeft = 0;
  private noticeLeft = 0;
  /** Le conseil reste un peu après que la patrouille a tourné la tête : il ne clignote pas. */
  private eyeLeft = 0;
  private speedIn = 0;
  private readonly unsubscribe: () => void;

  constructor(parent: HTMLElement, map: CityMap) {
    this.root = el('div', 'hud', parent);
    this.root.hidden = true;
    const top = el('div', 'hud-top', this.root);
    this.status = el('div', 'status', top);
    const icons = el('span', 'status-icon', this.status);
    for (const mode of ['pursuit', 'search', 'lost'] as const) this.icons.set(mode, icon(STATUS[mode].icon, icons));
    const words = el('span', 'status-words', this.status);
    this.statusText = el('b', '', words);
    this.statusHint = el('small', '', words);
    this.statusBar = el('i', 'status-bar', this.status);
    this.level = el('div', 'level', top);
    const bars = el('span', 'level-bars', this.level);
    for (let i = 0; i < 3; i++) el('i', '', bars);
    this.levelText = el('b', '', this.level);

    this.eye = el('div', 'patrol-eye', this.root);
    this.eye.setAttribute('role', 'status');
    icon('eye', this.eye);
    const rule = el('span', '', this.eye);
    this.eyeTitle = el('b', '', rule);
    this.eyeRule = el('small', '', rule);

    this.mapBox = el('div', 'map-box', this.root);
    this.minimap = new Minimap(map);
    this.mapBox.append(this.minimap.canvas);
    this.distance = el('span', 'map-distance', this.mapBox);

    const dash = el('div', 'dash', this.root);
    this.car = new CarState(dash);
    const readout = el('div', 'readout', dash);
    this.engine = el('span', 'engine', readout);
    const row = el('div', 'speed', readout);
    this.speed = el('b', '', row, '0');
    this.unit = el('span', '', row);

    this.arrest = el('div', 'arrest', this.root);
    const label = el('span', '', this.arrest);
    icon('cuffs', label);
    this.arrestText = el('b', '', label);
    this.arrestBar = el('i', '', el('span', 'arrest-track', this.arrest));

    this.radio = el('div', 'radio', this.root);
    this.radio.setAttribute('role', 'status');
    icon('radio', this.radio);
    this.radioText = el('span', '', this.radio);
    this.notice = el('div', 'notice', this.root);
    this.hint = new Hint(this.root);

    this.cue = el('div', 'cue', this.root);
    const dial = el('span', 'cue-dial', this.cue);
    this.cueRing = el('i', 'cue-ring', dial);
    el('i', 'cue-target', dial);
    this.cueText = el('b', '', this.cue);
    this.unsubscribe = onLanguage(() => this.translate());
    this.translate();
  }

  /** Textes fixes : à rappeler quand l'unité de vitesse change. */
  translate(): void {
    setText(this.arrestText, t('hud.arrest'));
    setText(this.unit, speedUnit());
    setText(this.eyeTitle, t('eye.title'));
    setText(this.eyeRule, t('eye.rule', { v: speedText(PATROL.limit / 3.6) }));
  }

  show(visible: boolean): void {
    this.root.hidden = !visible;
  }

  /** `guided` : première fuite, où les aides remplacent le signal du départ. */
  reset(guided = false): void {
    setData(this.root, 'guided', guided ? '1' : '0');
    this.radioLeft = this.noticeLeft = this.speedIn = this.eyeLeft = 0;
    setData(this.radio, 'on', '0');
    setData(this.notice, 'on', '0');
    this.hint.show(null);
    this.minimap.reset();
  }

  /** Une seule phrase radio à la fois : la dernière compte. */
  say(text: string): void {
    setText(this.radioText, text);
    this.radioLeft = HUD.radioTime;
    // Relance l'animation d'entrée.
    this.radio.dataset.on = '0';
    void this.radio.offsetWidth;
    this.radio.dataset.on = '1';
  }

  announce(text: string, tone: 'good' | 'bad' | 'plain' = 'plain', seconds: number = HUD.noticeTime): void {
    setText(this.notice, text);
    this.notice.dataset.tone = tone;
    this.notice.dataset.on = '1';
    this.noticeLeft = seconds;
  }

  update(run: Run, view: MapView, dt: number, time: number): void {
    const { police } = run;
    this.minimap.update(view, dt, time);
    this.updateStatus(run);
    this.updateEye(run, dt);
    setData(this.level, 'level', String(police.level));
    setText(this.levelText, t('hud.level', { n: police.level }));

    this.speedIn -= dt;
    if (this.speedIn <= 0) {
      this.speedIn = HUD.speedEvery;
      setText(this.speed, String(speedValue(Math.abs(run.car.speed))));
      this.car.update(run.damage.state);
      const { engine } = run.damage.state;
      const limp = run.damage.limp;
      setText(this.engine, limp !== Infinity ? t('hud.engineDead', { s: Math.ceil(limp) }) : engine < HUD.engineWarn ? t('hud.engine', { n: Math.round(engine * 100) }) : '');
      setData(this.engine, 'bad', engine < 0.35 ? '1' : '0');
      const h = run.hideout;
      const d = Math.hypot(h.x - run.car.pos.x, h.z - run.car.pos.z);
      setText(this.distance, t('hud.hideout', { d: d > 95 ? Math.round(d / 10) * 10 : Math.round(d) }));
    }

    const g = police.gauge.value;
    setData(this.arrest, 'on', g > 0.02 ? '1' : '0');
    if (g > 0.02) this.arrestBar.style.transform = `scaleX(${g.toFixed(3)})`;

    if (this.radioLeft > 0 && (this.radioLeft -= dt) <= 0) this.radio.dataset.on = '0';
    if (this.noticeLeft > 0 && (this.noticeLeft -= dt) <= 0) this.notice.dataset.on = '0';
    this.updateCue(run);
  }

  private updateEye(run: Run, dt: number): void {
    const eye: Eye = run.ended ? 'none' : run.beat.eye;
    this.eyeLeft = eye === 'none' ? Math.max(0, this.eyeLeft - dt) : HUD.eyeTime;
    const shown = this.eyeLeft > 0 && run.police.mode !== 'pursuit';
    setData(this.eye, 'on', shown ? '1' : '0');
    setData(this.eye, 'eye', eye);
    // Le compteur rougit : c'est lui qu'il faut faire baisser.
    setData(this.speed, 'over', shown && tooFast(run.car.speed) ? '1' : '0');
  }

  private updateStatus(run: Run): void {
    const { police, car } = run;
    const { mode, zone } = police;
    setData(this.status, 'mode', mode);
    if (mode === 'idle') return;
    setText(this.statusText, t(STATUS[mode].key));
    for (const [k, svg] of this.icons) svg.style.display = k === mode ? '' : 'none';
    let hint = '';
    let bar = 0;
    if (mode === 'search') {
      const left = police.hideLeft;
      hint = zone.contains(car.pos.x, car.pos.z) ? t('status.leaveZone') : t('status.stayHidden', { s: Math.ceil(left) });
      bar = clamp01(zone.hidden / (zone.hidden + left));
    } else if (mode === 'lost') hint = t('status.goHome');
    setText(this.statusHint, hint);
    this.statusBar.style.transform = `scaleX(${bar.toFixed(2)})`;
  }

  /** Attente devant la cible : un cercle se referme jusqu'au signal du départ. */
  private updateCue(run: Run): void {
    const waiting = run.phase === 'wait';
    const near = run.waitLeft < RUN.wait.cue;
    setData(this.cue, 'on', waiting ? '1' : '0');
    if (!waiting) return;
    setData(this.cue, 'near', near ? '1' : '0');
    setText(this.cueText, near ? t('run.cue') : t('run.wait'));
    this.cueRing.style.transform = `scale(${(1 + 1.7 * clamp01(run.waitLeft / RUN.wait.cue)).toFixed(3)})`;
  }

  dispose(): void {
    this.unsubscribe();
    this.root.remove();
  }
}
