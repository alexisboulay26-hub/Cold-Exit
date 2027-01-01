import type { Remembered } from '../../ai/memory';
import { ASSET_IDS, type AssetId, type Jokers } from '../../config/assets';
import { ZONE_TAGS, ZONE_IDS } from '../../config/outskirts';
import { PATROL } from '../../config/patrol';
import { zoneLevel } from '../../gameplay/experience';
import { assetLimit, chosenHideout, gateServes, shortWay, type Briefing, type Choice } from '../../gameplay/planning';
import type { CityMap } from '../cityMap';
import { contractName, goalText, hideoutName, SKY_ICON } from '../describe';
import { el, icon } from '../dom';
import { t, type TextKey } from '../i18n';
import { badge, button, empty, live, pick, Screen, tr } from '../kit';
import { frameOf, MapBoard } from '../mapBoard';
import { layers, paintLine, paintMemory, routeLine } from '../routePainter';
import { distanceText, speedText } from '../units';

export interface PrepareView {
  briefing: Briefing;
  choice: Choice;
  /** Toutes les rues que la police connaît. */
  memory: Remembered[];
  /** Jokers en réserve. */
  jokers: Readonly<Jokers>;
  /** Nombre de jokers que le joueur peut prendre. */
  slots: number;
  /** Paliers dont la récompense attend encore d'être récupérée. */
  pending: readonly number[];
  /** Explication à donner une seule fois. */
  lesson: TextKey | null;
}

export interface PrepareActions {
  start(choice: Choice): void;
  back(): void;
}

const LETTERS = ['A', 'B', 'C'] as const;
/** Un appui sur le plan choisit le repère le plus proche, à moins de cette distance (en em). */
const TOUCH_REACH = 3.2;

type Pin = { kind: 'post' | 'hideout' | 'relay'; rank: number; x: number; z: number };

/** Préparation : le plan et la mémoire de la police à gauche, les choix à droite. */
export class PrepareScreen extends Screen {
  private readonly actions: PrepareActions;
  private readonly board: MapBoard;
  private readonly side: HTMLElement;
  private readonly map: CityMap;
  private view: PrepareView | null = null;
  private info: HTMLElement;
  private pins: Pin[] = [];

  constructor(parent: Element, map: CityMap, actions: PrepareActions) {
    super(parent, 'prepare split');
    this.map = map;
    this.actions = actions;
    this.board = new MapBoard(this.root, map);
    this.side = el('div', 'side', this.root);
    this.info = el('p', 'info');
    this.board.root.addEventListener('click', (e) => this.touch(e));
  }

  fill(view: PrepareView): void {
    this.view = view;
    const { briefing: b } = view;
    const points = [b.target, ...b.posts.map((o) => o.pose), ...b.hideouts, ...b.relays.map((o) => o.pose), ...b.hideouts.filter(gateServes).map((o) => o.gate)];
    this.board.set(frameOf(points, 70, 420), null);
    this.draw();
    this.say(() => (b.contract.rule ? t(`rule.${b.contract.rule}`) : b.contract.goal ? t('run.goal', { goal: goalText(b.contract.goal) }) : ''));
    this.teach(view.lesson);
  }

  override show(): void {
    super.show();
    this.board.redraw();
    this.root.querySelector<HTMLElement>('.lesson .btn')?.focus({ preventScroll: true });
  }

  override back(): boolean {
    this.actions.back();
    return true;
  }

  private say(text: () => string): void {
    live(this.info, text);
  }

  /** Explication posée sur le plan, une seule fois. */
  private teach(key: TextKey | null): void {
    const { root } = this.board;
    root.querySelector('.lesson')?.remove();
    delete root.dataset.lesson;
    if (!key) return;
    root.dataset.lesson = key;
    const box = el('div', 'lesson', root);
    live(el('p', '', box), () => t(key, { v: speedText(PATROL.limit / 3.6) }));
    button(box, 'plain', 'lesson.ok', () => {
      box.remove();
      delete root.dataset.lesson;
      this.focus();
    });
  }

  private change(edit: (c: Choice) => void, text: () => string): void {
    if (!this.view) return;
    edit(this.view.choice);
    this.rebuild(() => this.draw());
    this.say(text);
  }

  // --- choix ----------------------------------------------------------------------

  private choosePost(i: number): void {
    const post = this.view?.briefing.posts[i];
    if (post) this.change((c) => (c.post = i), () => t(`post.${i as 0 | 1 | 2}.note`, { s: post.alarmLead }));
  }

  private chooseHideout(i: number): void {
    const h = this.view?.briefing.hideouts[i];
    if (!h) return;
    const name = hideoutName(h.id);
    const useless = this.view?.choice.assets.includes('gate') && !gateServes(h);
    this.change((c) => {
      c.hideout = h.id;
      if (useless) c.assets = c.assets.filter((a) => a !== 'gate');
    }, () => (useless ? t('asset.gate.none') : h.watched ? t('prep.watchedNote', { name }) : t('prep.hideoutNote', { name, d: distanceText(h.distance) })));
  }

  private chooseRelay(i: number): void {
    this.change((c) => (c.relay = i), () => t('asset.relay.note'));
  }

  private toggle(id: AssetId): void {
    const { view } = this;
    if (!view) return;
    const { choice, briefing, jokers, slots } = view;
    const name = t(`asset.${id}`);
    if (!jokers[id]) {
      this.say(() => t('joker.none', { name }));
      return;
    }
    if (id === 'gate' && !gateServes(chosenHideout(briefing, choice))) {
      this.say(() => t('asset.gate.none'));
      return;
    }
    const limit = assetLimit(briefing.contract, slots);
    if (choice.assets.includes(id)) this.change((c) => (c.assets = c.assets.filter((a) => a !== id)), () => t(`asset.${id}.note`));
    else if (choice.assets.length >= limit) this.say(() => (limit > 1 ? t('asset.full', { n: limit }) : t('asset.fullOne')));
    else this.change((c) => c.assets.push(id), () => `${t(`asset.${id}.note`)} ${t('joker.spent')}`);
  }

  /** Appui sur le plan : le repère le plus proche l'emporte. */
  private touch(e: MouseEvent): void {
    if ((e.target as Element).closest('button')) return;
    const { board } = this;
    const box = board.root.getBoundingClientRect();
    let best: Pin | null = null;
    let reach = TOUCH_REACH * Number.parseFloat(getComputedStyle(board.root).fontSize);
    for (const p of this.pins) {
      const [x, y] = board.locate(p.x, p.z);
      const d = Math.hypot(e.clientX - box.left - x, e.clientY - box.top - y);
      if (d < reach) {
        reach = d;
        best = p;
      }
    }
    if (best?.kind === 'post') this.choosePost(best.rank);
    else if (best?.kind === 'hideout') this.chooseHideout(best.rank);
    else if (best?.kind === 'relay') this.chooseRelay(best.rank);
  }

  // --- dessin ----------------------------------------------------------------------

  private draw(): void {
    const { view } = this;
    if (!view) return;
    this.drawSide(view);
    this.drawBoard(view);
  }

  private drawSide(view: PrepareView): void {
    const { side } = this;
    const { briefing: b, choice, jokers, slots } = view;
    const { contract } = b;
    empty(side);
    const head = el('header', 'headline', side);
    live(el('h1', 'plaque', head), () => contractName(contract));
    const sky = el('span', 'sky', head);
    icon(SKY_ICON[contract.time], sky);
    if (contract.rain) icon('rain', sky);

    const posts = this.group('prep.wait', side);
    b.posts.forEach((post, i) => {
      const e = pick(posts, `post-${i}`, '', choice.post === i, () => this.choosePost(i));
      el('i', 'mark post', e, LETTERS[i]);
      tr(el('b', '', e), `post.${i as 0 | 1 | 2}`);
      live(el('small', '', e), () => t('post.wait', { s: post.wait }));
    });

    const hideouts = this.group('prep.hideout', side);
    b.hideouts.forEach((h, i) => {
      const e = pick(hideouts, `hideout-${h.id}`, h.watched ? 'watched' : '', choice.hideout === h.id, () => this.chooseHideout(i));
      el('i', 'mark hideout', e, String(i + 1));
      el('b', '', e, hideoutName(h.id));
      live(el('small', '', e), () => (h.watched ? t('prep.watched') : distanceText(h.distance)));
    });

    const limit = assetLimit(contract, slots);
    const assets = this.group('prep.assets', side, () => ({ n: choice.assets.length, max: limit }));
    assets.classList.add('assets');
    for (const id of ASSET_IDS) {
      const left = jokers[id];
      const off = !left || (id === 'gate' && !gateServes(chosenHideout(b, choice)));
      const e = pick(assets, `asset-${id}`, off ? 'locked' : '', choice.assets.includes(id), () => this.toggle(id));
      if (off) e.setAttribute('aria-disabled', 'true');
      icon(id, e);
      tr(el('b', '', e), `asset.${id}`);
      e.dataset.left = String(left);
      badge(e, left, () => t('joker.left', { name: t(`asset.${id}`), n: left }));
    }

    const said = this.info;
    side.append(said);
    const actions = el('footer', 'actions', side);
    const back = button(actions, 'quiet', 'contracts.title', this.actions.back, 'back');
    back.root.dataset.key = 'back';
    const go = button(actions, 'go', 'prep.start', () => this.actions.start(choice));
    go.root.dataset.key = 'go';
  }

  private group(key: TextKey, parent: Element, vars?: () => Record<string, string | number>): HTMLElement {
    const box = el('section', 'choice', parent);
    live(el('h2', '', box), () => t(key, vars?.()));
    return el('div', 'picks', box);
  }

  private drawBoard(view: PrepareView): void {
    const { board, map } = this;
    const { briefing: b, choice, memory, pending } = view;
    const { graph } = map.city;
    const hideout = chosenHideout(b, choice);
    const { gate } = hideout;
    board.clear();
    this.pins = [];
    const mark = (kind: Pin['kind'], rank: number, text: string, x: number, z: number, on: boolean): void => {
      board.pin(el('i', `mark ${kind}${on ? ' on' : ''}`, undefined, text), x, z);
      this.pins.push({ kind, rank, x, z });
    };
    for (const zone of ZONE_IDS) {
      const [x, z] = ZONE_TAGS[zone];
      if (!graph.closed(zone)) continue;
      const tag = board.pin(el('i', 'zone-tag'), x, z);
      icon('lock', tag);
      const level = zoneLevel(zone);
      live(el('span', '', tag), () => (pending.includes(level) ? t('route.ready') : t('prep.zoneLocked', { n: level })));
    }
    const withGate = choice.assets.includes('gate');
    if (withGate) icon('gate', board.pin(el('i', 'mark gate on'), gate.x, gate.z));
    b.hideouts.forEach((h, i) => mark('hideout', i, String(i + 1), h.x, h.z, h.id === choice.hideout));
    b.posts.forEach((p, i) => mark('post', i, LETTERS[i], p.pose.x, p.pose.z, i === choice.post));
    icon('gem', board.pin(el('i', 'mark target'), b.target.x, b.target.z));
    if (choice.assets.includes('relay')) {
      b.relays.forEach((r, i) => {
        // De vrais boutons : le clavier et la manette y accèdent aussi.
        const e = pick(board.root, `relay-${i}`, `mark relay${i === choice.relay ? ' on' : ''}`, i === choice.relay, () => this.chooseRelay(i));
        icon('relay', e);
        live(e.appendChild(el('span', 'hidden-text')), () => t('asset.relayAt', { n: i + 1 }));
        board.pin(e, r.pose.x, r.pose.z);
        this.pins.push({ kind: 'relay', rank: i, x: r.pose.x, z: r.pose.z });
      });
    }
    const legend = this.root.querySelector<HTMLElement>('.legend') ?? el('div', 'legend', board.root);
    empty(legend);
    if (memory.length) el('i', '', legend);
    tr(el('span', '', legend), memory.length ? 'prep.legend' : 'prep.legendNone');
    board.tuck(legend);
    const way = shortWay(graph, map.city, b.posts[choice.post].pose, hideout, withGate ? gate.id : null);
    board.paint(layers(paintMemory(graph, memory), paintLine(routeLine(graph, way.steps, way.from, way.to))));
  }
}
