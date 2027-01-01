import type { Remembered } from '../../ai/memory';
import type { AssetId } from '../../config/assets';
import type { Contract } from '../../config/contracts';
import { rewardsAt } from '../../gameplay/experience';
import { aimReached } from '../../gameplay/objectives';
import type { Settlement } from '../../gameplay/progress';
import type { RunResult } from '../../gameplay/run';
import type { CityMap } from '../cityMap';
import { contractName, goalText, hideoutName, levelRewards, readyText, REWARD_ICON, xpLineText, xpText } from '../describe';
import { el, icon, type IconName } from '../dom';
import { formatMoney, formatTime, t, type TextKey } from '../i18n';
import { button, empty, fact, live, Screen, tr } from '../kit';
import { levelBar } from '../levelBar';
import { frameOf, MapBoard } from '../mapBoard';
import { layers, paintDot, paintMemory, paintTrail, type Trail } from '../routePainter';
import { distanceText, speedText } from '../units';

/** Vidéo facultative : doubler le gain, ou réparer la voiture. Une seule des deux, une seule fois. */
export type Offer = 'double' | 'repair';

/** Tout ce que montre le résultat, figé à la fin de la fuite. */
export interface Outcome {
  contract: Contract;
  result: RunResult;
  settlement: Settlement;
  trail: Trail;
  start: { x: number; z: number };
  end: { x: number; z: number };
  /** Rues les plus mémorisées par la police. */
  remembered: Remembered[];
  /** Après un échec : les autres choix que « Recommencer » sont-ils déjà connus du joueur ? */
  choices: boolean;
  /** Récompense proposée contre une vidéo, puis ce qu'elle a donné : `none` si elle n'est pas allée au bout. */
  offer: Offer | null;
  reward: Offer | 'none' | null;
  /** Paliers dont la récompense attend le joueur, et ceux qu'il vient de récupérer ici. */
  pending: number[];
  taken: number[];
  /** Jokers dépensés au départ de cette fuite. */
  spent: readonly AssetId[];
}

export interface ResultActions {
  again(): void;
  replan(): void;
  next(): void;
  reward(): void;
  /** Récupère la récompense d'un palier. */
  claim(level: number): void;
}

/** Verdict d'une fuite, en quelques mots. */
export const verdictKey = (r: RunResult): TextKey =>
  r.won ? 'end.won' : r.reason === 'engine' ? 'end.engine' : r.reason === 'abandoned' ? 'end.abandoned' : 'end.arrested';

/** Résultat d'un contrat : trajet et rues apprises à gauche, gains et dégâts à droite. */
export class ResultScreen extends Screen {
  private readonly board: MapBoard;
  private readonly learned: HTMLElement;
  private readonly side: HTMLElement;
  private readonly map: CityMap;
  private readonly actions: ResultActions;

  constructor(parent: Element, map: CityMap, actions: ResultActions) {
    super(parent, 'result split');
    this.map = map;
    this.actions = actions;
    const left = el('div', 'left', this.root);
    this.board = new MapBoard(left, map);
    this.learned = el('div', 'learned', left);
    this.side = el('div', 'side', this.root);
  }

  fill(o: Outcome): void {
    this.drawSide(o);
    this.drawMap(o);
  }

  /** La vidéo est finie : le gain, la réparation ou le refus s'affichent. */
  settle(o: Outcome): void {
    this.drawSide(o);
    if (this.visible) this.focus();
  }

  /** Une récompense vient d'être récupérée. */
  collected(o: Outcome): void {
    this.rebuild(() => this.drawSide(o));
  }

  private drawSide(o: Outcome): void {
    const { side, actions } = this;
    const { result: r, settlement: s, contract } = o;
    empty(side);
    const head = el('header', `verdict ${r.won ? 'won' : 'lost'}`, side);
    tr(el('h1', 'plaque', head), verdictKey(r));
    live(el('p', '', head), () => contractName(contract));
    const body = el('div', 'side-body', side);

    if (r.won) {
      const pay = el('div', 'pay', body);
      for (const line of s.lines) {
        const row = el('div', 'pay-line', pay);
        row.dataset.tone = line.amount < 0 ? 'bad' : line.id === 'base' ? 'plain' : 'good';
        tr(el('span', '', row), `pay.${line.id}`);
        live(el('b', '', row), () => `${line.id !== 'base' && line.amount > 0 ? '+' : ''}${formatMoney(line.amount)}`);
      }
      if (s.doubled) {
        const row = el('div', 'pay-line', pay);
        row.dataset.tone = 'good';
        tr(el('span', '', row), 'pay.video');
        live(el('b', '', row), () => `+${formatMoney(s.total)}`);
      }
      const total = el('div', 'pay-total', pay);
      tr(el('span', '', total), 'pay.total');
      live(el('b', '', total), () => formatMoney(s.doubled ? s.total * 2 : s.total));
    } else tr(el('p', 'pay-none', body), 'pay.none');

    this.drawRewards(body, o);
    this.drawXp(body, o);
    const notes = el('ul', 'notes', body);
    const note = (symbol: IconName, tone: string, text: () => string): void => {
      const li = el('li', tone, notes);
      icon(symbol, li);
      live(el('span', '', li), text);
    };
    if (o.reward === 'repair') note('wrench', 'good', () => t('result.repaired'));
    else if (o.reward === 'none') note('cross', 'dim', () => t('result.noReward'));
    const { goal } = contract;
    if (r.won && goal && !aimReached(goal, r)) note('cross', 'dim', () => t('result.goalMissed', { goal: goalText(goal) }));
    const names = (ids: readonly AssetId[]): string => ids.map((id) => t(`asset.${id}`)).join(', ');
    if (o.spent.length > s.returned.length) note('joker', 'dim', () => t('result.jokerSpent', { names: names(o.spent.filter((id) => !s.returned.includes(id))) }));
    if (s.returned.length) note('joker', 'good', () => t('result.jokerBack', { names: names(s.returned) }));
    if (o.spent.length && !r.won) note('joker', 'dim', () => t('result.jokerNone'));
    const { watched } = s;
    if (watched) note('alert', 'bad', () => t('result.watched', { name: hideoutName(watched) }));
    if (s.finale) note('star', 'good', () => t('result.finale'));

    const facts = el('div', 'facts', body);
    fact(facts, 'result.damage', () => t('unit.percent', { n: Math.round(r.wear * 100) }));
    fact(facts, 'result.level', () => String(r.maxLevel));
    fact(facts, 'result.time', () => formatTime(r.time));
    fact(facts, 'result.speed', () => speedText(r.topSpeed));
    fact(facts, 'result.distance', () => distanceText(r.distance));

    // Le bouton vert reste à côté de la vidéo, à la même taille : elle est toujours facultative.
    const bar = el('footer', `actions${o.offer ? ' offering' : ''}`, side);
    const offer = (): void => {
      if (o.offer) button(bar, 'reward', `result.${o.offer}`, actions.reward, 'video');
    };
    if (r.won) {
      offer();
      button(bar, 'go', 'result.continue', actions.next);
    } else {
      if (o.choices) {
        button(bar, 'quiet', 'garage.title', actions.next);
        button(bar, 'plain', 'result.replan', actions.replan);
      }
      offer();
      button(bar, 'go', 'end.again', actions.again);
    }
  }

  /** Récompenses de la route : une ligne par palier, avec son bouton. */
  private drawRewards(body: HTMLElement, o: Outcome): void {
    const levels = [...o.taken, ...o.pending].sort((a, b) => a - b);
    if (!levels.length) return;
    const box = el('div', 'claims', body);
    box.dataset.ready = o.pending.length ? '1' : '0';
    if (o.pending.length) live(el('h2', '', box), () => readyText(o.pending.length));
    for (const n of levels) {
      const row = el('div', 'claim', box);
      icon(REWARD_ICON[rewardsAt(n)[0].kind], row);
      const words = el('span', 'claim-words', row);
      live(el('small', '', words), () => t('xp.level', { n }));
      live(el('b', '', words), () => levelRewards(n, true));
      if (o.taken.includes(n)) {
        const done = el('span', 'claim-done', row);
        icon('check', done);
        tr(el('span', '', done), 'route.got');
      } else button(row, 'plain', 'reward.claim', () => this.actions.claim(n)).root.dataset.key = `claim-${n}`;
    }
  }

  /** XP gagnée : palier, taux de réussite, objectifs, missions du jour et succès. */
  private drawXp(body: HTMLElement, o: Outcome): void {
    const { xp } = o.settlement;
    if (!xp.total && !o.result.won) return;
    const box = el('div', 'xp', body);
    levelBar(box, xp.after, xp.before);
    for (const l of xp.lines) {
      const row = el('div', 'pay-line', box);
      row.dataset.tone = l.kind === 'contract' || l.kind === 'failed' ? 'plain' : 'good';
      live(el('span', '', row), () => xpLineText(l, xp.rate));
      live(el('b', '', row), () => xpText(l.xp));
    }
    if (!o.result.won) return;
    for (const { aim, reached } of xp.objectives) {
      if (reached) continue;
      const row = el('div', 'pay-line', box);
      row.dataset.tone = 'missed';
      live(el('span', '', row), () => t('xp.missed', { goal: goalText(aim) }));
    }
  }

  private drawMap(o: Outcome): void {
    const { board, learned } = this;
    const { result: r, trail, start, end, remembered } = o;
    const { graph } = this.map.city;
    empty(learned);
    tr(el('h2', '', learned), remembered.length ? 'result.learned' : 'result.nothing');
    board.clear();
    // Le plan montre tout : le trajet et les rues retenues.
    const points: { x: number; z: number }[] = [start, end];
    const list = el('ol', '', learned);
    for (const [i, m] of remembered.entries()) {
      const e = graph.edges[m.edge];
      const row = el('li', '', list);
      el('b', 'rank', row, String(i + 1));
      el('span', 'street', row, e.name);
      const gauge = el('span', 'gauge', row);
      el('i', '', gauge).style.transform = `scaleX(${m.value.toFixed(2)})`;
      live(el('span', 'value', row), () => t('unit.percent', { n: Math.round(m.value * 100) }));
      const mid = Math.floor(e.xs.length / 2);
      const x = e.xs.length > 2 ? e.xs[mid] : (e.xs[0] + e.xs[1]) / 2;
      const z = e.xs.length > 2 ? e.zs[mid] : (e.zs[0] + e.zs[1]) / 2;
      board.pin(el('b', 'rank', undefined, String(i + 1)), x, z);
      points.push({ x, z });
    }
    for (let i = 0; i < trail.modes.length; i++) points.push({ x: trail.points[i * 2], z: trail.points[i * 2 + 1] });
    board.set(
      frameOf(points, 60, 420),
      layers(
        paintMemory(graph, remembered),
        paintTrail(trail),
        paintDot(start.x, start.z, '#f09a3c', 'start'),
        paintDot(end.x, end.z, r.won ? '#1d7f88' : '#c9281e', r.won ? 'check' : 'cross'),
      ),
    );
  }

  override show(): void {
    super.show();
    this.board.redraw();
  }
}
