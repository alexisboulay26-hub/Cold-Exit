import { ACHIEVEMENTS, LEVELS, XP, type AchievementDef } from '../../config/progression';
import { achievementValue, dailyMissions, rewardsAt, standing } from '../../gameplay/experience';
import type { Progress } from '../../gameplay/progress';
import { achievementName, countProgress, countText, REWARD_ICON, rewardText, xpText } from '../describe';
import { el, icon, type IconName } from '../dom';
import { formatMoney, formatNumber, t } from '../i18n';
import { button, empty, headline, live, pick, Screen, tr } from '../kit';
import { levelBar } from '../levelBar';

export interface RouteActions {
  back(): void;
}

type Page = 'rewards' | 'daily' | 'wins';
const PAGES: readonly (readonly [Page, IconName])[] = [['rewards', 'route'], ['daily', 'calendar'], ['wins', 'star']];

/** Route de progression : récompenses niveau par niveau, missions du jour et succès. */
export class RouteScreen extends Screen {
  private readonly actions: RouteActions;
  private readonly tabs: HTMLElement;
  private readonly top: HTMLElement;
  private readonly page: HTMLElement;
  private progress: Progress | null = null;
  private day = '';
  private current: Page = 'rewards';
  /** Niveau et succès dont le détail est affiché. */
  private level = 2;
  private win: AchievementDef = ACHIEVEMENTS[0];

  constructor(parent: Element, actions: RouteActions) {
    super(parent, 'sheet route');
    this.actions = actions;
    this.top = el('div', 'route-top', this.root);
    this.tabs = el('div', 'tabs', this.root);
    this.page = el('div', 'option-page', this.root);
    const footer = el('footer', 'actions', this.root);
    button(footer, 'go', 'route.back', actions.back);
  }

  /** `day` : date locale, qui choisit les missions du jour. */
  fill(p: Progress, day: string): void {
    this.progress = p;
    this.day = day;
    this.level = Math.min(standing(p.xp).level + 1, LEVELS.last);
    this.win = ACHIEVEMENTS.find((a) => !p.achievements.includes(a.id)) ?? ACHIEVEMENTS[0];
    this.draw();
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
    }
    empty(page);
    page.dataset.page = this.current;
    if (this.current === 'rewards') this.rewards(p);
    else if (this.current === 'daily') this.daily(p);
    else this.wins(p);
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

  /** La route : une case par niveau, du deuxième au dernier. */
  private rewards(p: Progress): void {
    const { page } = this;
    const now = standing(p.xp).level;
    const steps = el('div', 'steps scroller', page);
    // La molette fait avancer la route.
    steps.addEventListener('wheel', (e) => steps.scrollBy(e.deltaX + e.deltaY, 0), { passive: true });
    for (let n = 2; n <= LEVELS.last; n++) {
      const state = n <= now ? 'got' : n === now + 1 ? 'next' : 'far';
      const choose = (): void => {
        if (this.level === n) return;
        this.level = n;
        this.redraw();
      };
      const card = pick(steps, `level-${n}`, 'step', n === this.level, choose);
      card.dataset.state = state;
      card.addEventListener('focus', choose);
      el('b', 'step-level', card, String(n));
      const rewards = rewardsAt(n);
      icon(REWARD_ICON[rewards[0].kind], card);
      live(el('span', 'step-text', card), () => rewards.map((r) => rewardText(r)).join(', '));
      if (state === 'got') icon('check', el('i', 'step-mark', card));
    }
    const about = el('p', 'info', page);
    const chosen = this.level;
    live(about, () => {
      const text = rewardsAt(chosen).map((r) => rewardText(r, true)).join('. ');
      return `${text}. ${chosen <= now ? t('route.got') : t('route.at', { n: chosen })}.`;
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
    live(about, () => `${countText(a.stat, a.value)}. ${got ? t('route.got') : countProgress(a.stat, achievementValue(p, a), a.value)}. ${xpText(a.xp)}.`);
    live(el('p', 'info dim', page), () => t('route.winsCount', { n: p.achievements.length, v: ACHIEVEMENTS.length }));
  }
}

