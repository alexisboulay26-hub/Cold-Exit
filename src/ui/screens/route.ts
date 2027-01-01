import { ACHIEVEMENTS, LEVELS, XP, type AchievementDef } from '../../config/progression';
import { achievementValue, dailyMissions, rewardsAt, standing } from '../../gameplay/experience';
import type { Progress } from '../../gameplay/progress';
import { achievementName, countProgress, countText, levelRewards, REWARD_ICON, rewardText, xpText } from '../describe';
import { el, icon, type IconName } from '../dom';
import { formatMoney, formatNumber, t } from '../i18n';
import { badge, button, empty, headline, live, pick, Screen, tr } from '../kit';
import { levelBar } from '../levelBar';

export interface RouteActions {
  /** Récupère les récompenses de ces paliers. */
  claim(levels: readonly number[]): void;
  back(): void;
}

type Page = 'rewards' | 'daily' | 'wins';
const PAGES: readonly (readonly [Page, IconName])[] = [['rewards', 'route'], ['daily', 'calendar'], ['wins', 'star']];

/** Route de progression : récompenses palier par palier, missions du jour et succès. */
export class RouteScreen extends Screen {
  private readonly actions: RouteActions;
  private readonly tabs: HTMLElement;
  private readonly top: HTMLElement;
  private readonly page: HTMLElement;
  private readonly footer: HTMLElement;
  private progress: Progress | null = null;
  private day = '';
  private current: Page = 'rewards';
  /** Palier et succès dont le détail est affiché. */
  private level = 2;
  private win: AchievementDef = ACHIEVEMENTS[0];

  constructor(parent: Element, actions: RouteActions) {
    super(parent, 'sheet route');
    this.actions = actions;
    this.top = el('div', 'route-top', this.root);
    this.tabs = el('div', 'tabs', this.root);
    this.page = el('div', 'option-page', this.root);
    this.footer = el('footer', 'actions', this.root);
  }

  /** `day` : date locale, qui choisit les missions du jour. */
  fill(p: Progress, day: string): void {
    this.progress = p;
    this.day = day;
    // Ce qui attend le joueur s'ouvre en premier.
    this.level = p.pending[0] ?? Math.min(standing(p.xp).level + 1, LEVELS.last);
    if (p.pending.length) this.current = 'rewards';
    this.win = ACHIEVEMENTS.find((a) => !p.achievements.includes(a.id)) ?? ACHIEVEMENTS[0];
    this.draw();
  }

  /** Des récompenses viennent d'être récupérées : on passe à la suivante. */
  collected(): void {
    const next = this.progress?.pending[0];
    if (next) this.level = next;
    this.redraw();
  }

  override show(): void {
    super.show();
    this.reveal(false);
  }

  override back(): boolean {
    this.actions.back();
    return true;
  }

  private draw(): void {
    const p = this.progress;
    if (!p) return;
    const { top, tabs, page } = this;
    empty(top);
    headline(top, 'route.title', null);
    levelBar(top, standing(p.xp));
    empty(tabs);
    for (const [id, symbol] of PAGES) {
      const tab = pick(tabs, `page-${id}`, 'tab option-tab', id === this.current, () => {
        this.current = id;
        this.redraw();
      });
      icon(symbol, tab);
      tr(el('b', '', tab), `route.${id}`);
      if (id === 'rewards' && p.pending.length) badge(tab, p.pending.length);
    }
    empty(page);
    page.dataset.page = this.current;
    if (this.current === 'rewards') this.rewards(p);
    else if (this.current === 'daily') this.daily(p);
    else this.wins(p);
    this.drawActions(p);
  }

  /** Une récompense attend : la récupérer est l'action principale. Sinon, c'est le retour au garage. */
  private drawActions(p: Progress): void {
    const { footer, actions, level } = this;
    empty(footer);
    const ready = this.current === 'rewards' && p.pending.length > 0;
    const back = button(footer, ready ? 'quiet' : 'go', 'route.back', actions.back);
    back.root.dataset.key = 'back';
    if (!ready) return;
    if (p.pending.length > 1) button(footer, 'plain', 'reward.claimAll', () => actions.claim([...p.pending])).root.dataset.key = 'claim-all';
    const claim = button(footer, 'go', 'reward.claim', () => actions.claim([level]), 'check');
    claim.root.dataset.key = 'claim';
    claim.root.disabled = !p.pending.includes(level);
  }

  private redraw(): void {
    // La liste reconstruite reprend sa place, puis glisse vers la case choisie.
    const old = this.page.querySelector('.scroller');
    const at = { left: old?.scrollLeft ?? 0, top: old?.scrollTop ?? 0 };
    this.rebuild(() => this.draw());
    this.page.querySelector('.scroller')?.scrollTo(at);
    this.reveal(true);
  }

  /** Amène la case choisie dans la partie visible. */
  private reveal(smooth: boolean): void {
    const box = this.page.querySelector<HTMLElement>('.scroller');
    const on = box?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!box || !on) return;
    const across = box.classList.contains('steps');
    const behavior = smooth ? 'smooth' : 'auto';
    if (across) box.scrollTo({ left: on.offsetLeft - (box.clientWidth - on.offsetWidth) / 2, behavior });
    else box.scrollTo({ top: on.offsetTop - (box.clientHeight - on.offsetHeight) / 2, behavior });
  }

  /** La route : une case par palier, du deuxième au dernier. */
  private rewards(p: Progress): void {
    const { page } = this;
    const now = standing(p.xp).level;
    const steps = el('div', 'steps scroller', page);
    // La molette fait avancer la route.
    steps.addEventListener('wheel', (e) => steps.scrollBy(e.deltaX + e.deltaY, 0), { passive: true });
    // Au-delà de la route, une case n'apparaît que si sa récompense attend.
    const levels = Array.from({ length: LEVELS.last - 1 }, (_, i) => i + 2).concat(p.pending.filter((n) => n > LEVELS.last));
    for (const n of levels) {
      const state = p.pending.includes(n) ? 'ready' : n <= now ? 'got' : n === now + 1 ? 'next' : 'far';
      const choose = (): void => {
        if (this.level === n) return;
        this.level = n;
        this.redraw();
      };
      const card = pick(steps, `level-${n}`, 'step', n === this.level, choose);
      card.dataset.state = state;
      card.addEventListener('focus', choose);
      el('b', 'step-level', card, String(n));
      icon(REWARD_ICON[rewardsAt(n)[0].kind], card);
      live(el('span', 'step-text', card), () => levelRewards(n));
      if (state === 'got') icon('check', el('i', 'step-mark', card));
      if (state === 'ready') tr(el('span', 'step-ready', card), 'route.ready');
    }
    const about = el('p', 'info', page);
    const chosen = this.level;
    live(about, () => {
      const state = p.pending.includes(chosen) ? t('route.ready') : chosen <= now ? t('route.got') : t('route.at', { n: chosen });
      return `${levelRewards(chosen, true)}. ${state}.`;
    });
    tr(el('p', 'info dim', page), 'route.about');
    live(el('p', 'info dim', page), () => t('route.beyond', { n: LEVELS.last, m: formatMoney(LEVELS.beyondPay) }));
  }

  private daily(p: Progress): void {
    const { page } = this;
    const missions = dailyMissions(this.day);
    const done = p.daily.day === this.day ? p.daily.done : [];
    const list = el('ul', 'missions', page);
    missions.forEach((m, i) => {
      const at = done[i] ?? 0;
      const li = el('li', 'mission', list);
      li.dataset.done = at >= m.value ? '1' : '0';
      icon(at >= m.value ? 'check' : 'calendar', li);
      live(el('b', '', li), () => countText(m.count, m.value));
      live(el('span', 'mission-xp', li), () => xpText(m.xp));
      el('i', '', el('span', 'gauge', li)).style.transform = `scaleX(${Math.min(1, at / m.value).toFixed(3)})`;
      live(el('small', '', li), () => countProgress(m.count, at, m.value));
    });
    const all = missions.every((m, i) => (done[i] ?? 0) >= m.value);
    live(el('p', 'info', page), () => (all ? t('route.dailyDone') : t('route.dailyNote', { n: formatNumber(XP.allDaily) })));
  }

  private wins(p: Progress): void {
    const { page } = this;
    const grid = el('div', 'wins scroller', page);
    for (const a of ACHIEVEMENTS) {
      const got = p.achievements.includes(a.id);
      const choose = (): void => {
        if (this.win.id === a.id) return;
        this.win = a;
        this.redraw();
      };
      const tile = pick(grid, `win-${a.id}`, 'win', a.id === this.win.id, choose);
      tile.dataset.state = got ? 'got' : 'far';
      tile.addEventListener('focus', choose);
      icon(got ? 'check' : 'star', tile);
      live(el('b', '', tile), () => achievementName(a));
      el('i', '', el('span', 'gauge', tile)).style.transform = `scaleX(${got ? 1 : Math.min(1, achievementValue(p, a) / a.value).toFixed(3)})`;
    }
    const a = this.win;
    const got = p.achievements.includes(a.id);
    const about = el('p', 'info', page);
    live(about, () => `${countText(a.stat, a.value)}. ${got ? t('route.got') : countProgress(a.stat, achievementValue(p, a), a.value)}. ${xpText(a.xp)}. ${rewardText({ kind: 'joker', gifts: [a.joker] }, true)}.`);
    live(el('p', 'info dim', page), () => t('route.winsCount', { n: p.achievements.length, v: ACHIEVEMENTS.length }));
  }
}

