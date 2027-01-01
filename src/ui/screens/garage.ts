import { CAR_IDS, ECONOMY, UPGRADE_IDS, UPGRADES, type UpgradeId } from '../../config/economy';
import { DECALS, LOOK_SLOTS, LOOKS, PAINTS, RIMS, SMOKES, type CarLook, type LookId, type LookSlot } from '../../config/looks';
import { CAR_NAMES, type PlayerCarId } from '../../config/vehicles';
import { wear } from '../../gameplay/damage';
import { carLevel, looksOf, lookLevel, standing } from '../../gameplay/experience';
import type { OwnedCar } from '../../gameplay/ownedCar';
import { needsRepair, repairCost, stockCar, type Progress } from '../../gameplay/progress';
import { ratings, type RatingId } from '../../gameplay/ratings';
import { tunedSpec, upgradePrice } from '../../gameplay/tuning';
import { lookName, readyText, waitingText } from '../describe';
import { el, icon } from '../dom';
import { formatMoney, t } from '../i18n';
import { badge, button, empty, headline, live, pick, pips, Screen, tr } from '../kit';
import { levelBar } from '../levelBar';

export interface GarageActions {
  /** Montre une voiture dans le garage ; la choisit si elle appartient au joueur. */
  look(car: PlayerCarId): void;
  buy(car: PlayerCarId): void;
  repair(): void;
  upgrade(id: UpgradeId): void;
  /** Change l'aspect de la voiture ; `null` remet celui d'origine. */
  style<S extends LookSlot>(slot: S, id: CarLook[S]): void;
  route(): void;
  next(): void;
  options(): void;
}

const RATING_IDS: readonly RatingId[] = ['power', 'speed', 'grip', 'brakes', 'armor', 'stealth'];

/** Garage : la voiture en 3D à gauche, réparations, améliorations et achats à droite. */
export class GarageScreen extends Screen {
  private readonly actions: GarageActions;
  private readonly caption: HTMLElement;
  private readonly panel: HTMLElement;
  private info: HTMLElement;
  private progress: Progress | null = null;
  private shown: PlayerCarId = 'marlo';
  /** Avis du moment : première visite, succès, sauvegarde impossible. */
  private notice: (() => string) | null = null;
  /** Panneau « Style » : emplacement choisi, ou `null` quand l'atelier est affiché. */
  private slot: LookSlot | null = null;
  /** Ce qui défile dans le panneau : la rangée des voitures, ou les échantillons du style. */
  private strip: HTMLElement | null = null;
  private readonly route: HTMLElement;
  private readonly bar: HTMLElement;

  constructor(parent: Element, actions: GarageActions) {
    super(parent, 'scene garage');
    this.actions = actions;
    this.caption = el('div', 'caption', this.root);
    this.panel = el('div', 'panel', this.root);
    this.info = el('p', 'info');
    const tools = el('div', 'garage-tools', this.root);
    const gear = button(tools, 'plain', 'options.title', actions.options, 'gear');
    gear.root.classList.add('btn-icon');
    gear.label.className = 'hidden-text';
    const route = button(tools, 'plain', 'route.title', actions.route, 'route');
    route.root.dataset.key = 'route';
    this.route = route.root;
    route.root.classList.add('btn-route');
    route.label.className = 'hidden-text';
    this.bar = el('span', 'route-level', route.root);
  }

  /** `notice` : première visite, succès, ou sauvegarde impossible. */
  fill(p: Progress, notice: (() => string) | null = null): void {
    this.progress = p;
    this.shown = p.car;
    this.slot = null;
    const { length } = p.pending;
    this.tell(notice || length ? () => [length ? waitingText(length) : '', notice ? notice() : ''].join(' ').trim() : null);
    this.draw();
  }

  /** Avis montré tant qu'aucun élément n'est expliqué. */
  tell(notice: (() => string) | null): void {
    this.notice = notice;
  }

  /** Après un achat : tout est relu, le choix actif reste en place. */
  refresh(): void {
    const at = [this.strip?.scrollLeft ?? 0, this.strip?.scrollTop ?? 0] as const;
    this.rebuild(() => this.draw());
    this.strip?.scrollTo(...at);
    this.reveal('smooth');
  }

  override show(): void {
    super.show();
    this.reveal('auto');
  }

  /** Amène le choix actif dans la partie visible : une voiture au milieu de la rangée, un échantillon au plus près. */
  private reveal(behavior: ScrollBehavior): void {
    const { strip } = this;
    const on = strip?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!strip || !on) return;
    if (!this.slot) strip.scrollTo({ left: on.offsetLeft - (strip.clientWidth - on.offsetWidth) / 2, behavior });
    else if (on.offsetTop < strip.scrollTop) strip.scrollTo({ top: on.offsetTop, behavior });
    else if (on.offsetTop + on.offsetHeight > strip.scrollTop + strip.clientHeight) strip.scrollTo({ top: on.offsetTop + on.offsetHeight - strip.clientHeight, behavior });
  }

  private look(car: PlayerCarId): void {
    if (car === this.shown) return;
    this.shown = car;
    this.actions.look(car);
    this.refresh();
  }

  private draw(): void {
    const p = this.progress;
    if (!p) return;
    const owned = p.cars[this.shown];
    empty(this.bar);
    const level = levelBar(this.bar, standing(p.xp));
    const { length } = p.pending;
    this.route.dataset.ready = length ? '1' : '0';
    if (length) {
      tr(el('span', 'ready', level), 'route.ready');
      badge(this.bar, length, () => readyText(length));
    }
    if (this.slot && owned) return this.drawStyle(p, owned, this.slot);
    this.slot = null;
    this.drawCaption(owned ?? stockCar);
    const { panel, shown } = this;
    empty(panel);
    headline(panel, 'garage.title', p.money);

    const tabs = el('div', 'cars scroller', panel);
    this.strip = tabs;
    // La molette fait défiler les voitures.
    tabs.addEventListener('wheel', (e) => tabs.scrollBy(e.deltaX + e.deltaY, 0), { passive: true });
    for (const id of CAR_IDS) {
      const tab = pick(tabs, `car-${id}`, 'tab', id === shown, () => this.look(id));
      el('b', '', tab, CAR_NAMES[id]);
      const mine = p.cars[id];
      const price = ECONOMY.prices[id];
      live(el('small', '', tab), () => (id === p.car ? t('garage.chosen') : mine ? t('garage.owned') : price === null ? t('garage.byRoute', { n: carLevel(id) }) : formatMoney(price)));
    }
    if (owned) this.drawWorkshop(p, owned);
    else this.drawOffer(p);
    this.info = el('p', 'info', panel);
    this.say(null);

    const actions = el('footer', 'actions', panel);
    if (owned) {
      const style = button(actions, 'plain', 'garage.style', () => this.openStyle('paint'), 'brush');
      style.root.dataset.key = 'style';
    }
    const go = button(actions, 'go', 'garage.next', this.actions.next);
    go.root.dataset.key = 'go';
  }

  /** Texte d'explication : le dernier élément touché, sinon l'avis du moment. */
  private say(text: (() => string) | null): void {
    const { notice, info } = this;
    live(info, text ?? notice ?? (() => ''));
  }

  private drawCaption(car: OwnedCar): void {
    const { caption, shown } = this;
    empty(caption);
    el('h2', '', caption, CAR_NAMES[shown]);
    tr(el('p', '', caption), `car.${shown}.note`);
    const now = ratings(tunedSpec(shown, car.upgrades));
    const gauges = el('div', 'gauges', caption);
    for (const id of RATING_IDS) {
      const row = el('div', 'rate', gauges);
      row.dataset.rate = id;
      tr(el('span', '', row), `rate.${id}`);
      const bar = el('span', 'gauge', row);
      el('i', 'gain', bar).style.transform = 'scaleX(0)';
      el('i', '', bar).style.transform = `scaleX(${now[id].toFixed(3)})`;
    }
  }

  /** Montre sur les jauges ce que changerait le prochain niveau. */
  private preview(id: UpgradeId | null): void {
    const car = this.progress?.cars[this.shown];
    if (!car) return;
    const up = { ...car.upgrades };
    if (id && up[id] < UPGRADES.max) up[id]++;
    const next = ratings(tunedSpec(this.shown, up));
    for (const row of this.caption.querySelectorAll<HTMLElement>('.rate')) {
      const gain = row.querySelector<HTMLElement>('.gain');
      if (gain) gain.style.transform = `scaleX(${id ? next[row.dataset.rate as RatingId].toFixed(3) : 0})`;
    }
  }

  private drawWorkshop(p: Progress, car: OwnedCar): void {
    const { panel, shown } = this;
    const repair = el('div', 'repair', panel);
    const state = el('div', 'condition', repair);
    const health = 1 - wear(car.condition);
    tr(el('span', '', state), 'garage.condition');
    live(el('b', '', state), () => t('unit.percent', { n: Math.round(health * 100) }));
    el('i', '', el('span', 'gauge', state)).style.transform = `scaleX(${health.toFixed(3)})`;
    const broken = needsRepair(p, shown);
    const fix = button(repair, 'plain', broken ? 'garage.repair' : 'garage.fine', this.actions.repair, 'wrench');
    fix.root.dataset.key = 'repair';
    fix.root.disabled = !broken;
    if (broken) live(el('b', 'price', fix.root), () => formatMoney(repairCost(p, shown)));

    const tiles = el('div', 'upgrades', panel);
    for (const id of UPGRADE_IDS) {
      const level = car.upgrades[id];
      const price = upgradePrice(shown, level);
      const free = price !== null && p.vouchers > 0;
      const poor = price !== null && !free && price > p.money;
      const tile = pick(tiles, `up-${id}`, 'upgrade', false, () => {
        if (price !== null && !poor) this.actions.upgrade(id);
        else explain();
      });
      tile.removeAttribute('aria-pressed');
      tile.setAttribute('aria-disabled', String(price === null || poor));
      icon(id, tile);
      tr(el('b', '', tile), `up.${id}`);
      pips(tile, level, UPGRADES.max, `${level}/${UPGRADES.max}`);
      live(el('small', '', tile), () => (price === null ? t('garage.max') : free ? t('garage.free') : formatMoney(price)));
      if (free) tile.dataset.free = '1';
      const explain = (): void => {
        this.preview(id);
        this.say(() => `${t(`up.${id}.note`, { n: upgradePercent(id) })}${poor && price !== null ? ` ${t('garage.missing', { m: formatMoney(price - p.money) })}` : ''}`);
      };
      const forget = (): void => {
        this.preview(null);
        this.say(null);
      };
      tile.addEventListener('focus', explain);
      tile.addEventListener('pointerenter', explain);
      tile.addEventListener('blur', forget);
      tile.addEventListener('pointerleave', forget);
    }
  }

  private openStyle(slot: LookSlot | null): void {
    this.slot = slot;
    this.rebuild(() => this.draw());
    this.reveal('auto');
    if (!slot) this.focus();
  }

  /** Aspect de la voiture : quatre emplacements, et tout ce que la route débloque pour chacun. */
  private drawStyle(p: Progress, car: OwnedCar, slot: LookSlot): void {
    const { panel } = this;
    empty(panel);
    this.drawCaption(car);
    headline(panel, 'garage.style', null);
    const tabs = el('div', 'tabs', panel);
    for (const id of LOOK_SLOTS) tr(el('b', '', pick(tabs, `slot-${id}`, 'tab', id === slot, () => this.openStyle(id))), `look.${id}`);

    const open = looksOf(p);
    const grid = el('div', `swatches scroller ${slot}`, panel);
    this.strip = grid;
    const add = (id: LookId | null): void => {
      const locked = id !== null && !open.has(id);
      const name = (): string => (id === null ? t('look.stock') : lookName(id));
      const tile = pick(grid, `look-${id ?? 'stock'}`, 'swatch', car.look[slot] === id, () => {
        if (!locked) this.actions.style(slot, id as CarLook[LookSlot] as never);
        explain();
      });
      const chip = el('i', 'chip', tile);
      if (id !== null) paintChip(chip, slot, id);
      if (locked) {
        tile.setAttribute('aria-disabled', 'true');
        icon('lock', chip);
      }
      live(el('small', '', tile), name);
      const explain = (): void => this.say(() => (locked && id !== null ? `${name()}. ${t('garage.locked', { n: lookLevel(id) })}` : name()));
      tile.addEventListener('focus', explain);
      tile.addEventListener('pointerenter', explain);
    };
    add(null);
    for (const id of LOOKS[slot]) add(id);

    this.info = el('p', 'info', panel);
    this.say(() => t('garage.styleNote'));
    const actions = el('footer', 'actions', panel);
    button(actions, 'go', 'options.done', () => this.openStyle(null)).root.dataset.key = 'done';
  }

  /** Échap ou B : on quitte le style, puis rien. */
  override back(): boolean {
    if (!this.slot) return false;
    this.openStyle(null);
    return true;
  }

  /** Voiture que le joueur n'a pas : son prix, ou le palier qui la donne. */
  private drawOffer(p: Progress): void {
    const { panel, shown } = this;
    const price = ECONOMY.prices[shown];
    const box = el('div', 'purchase', panel);
    if (price === null) {
      const level = carLevel(shown);
      const ready = p.pending.includes(level);
      live(el('b', 'price', box), () => t('garage.byRoute', { n: level }));
      button(box, 'plain', 'route.title', this.actions.route, 'route').root.dataset.key = 'to-route';
      live(el('p', '', box), () => (ready ? t('garage.byRouteReady') : t('garage.byRouteNote', { n: level })));
      return;
    }
    const poor = price > p.money;
    live(el('b', 'price', box), () => formatMoney(price));
    const buy = button(box, 'plain', 'garage.buy', () => this.actions.buy(shown), 'check');
    buy.root.dataset.key = 'buy';
    buy.root.disabled = poor;
    if (poor) live(el('p', '', box), () => t('garage.missing', { m: formatMoney(price - p.money) }));
  }
}

/** Aperçu d'un choix : sa couleur, ou son dessin. */
function paintChip(chip: HTMLElement, slot: LookSlot, id: LookId): void {
  const color = slot === 'paint' ? PAINTS[id as keyof typeof PAINTS].color : slot === 'rims' ? RIMS[id as keyof typeof RIMS].color : slot === 'smoke' ? SMOKES[id as keyof typeof SMOKES] : null;
  if (color !== null) chip.style.setProperty('--chip', `#${color.toString(16).padStart(6, '0')}`);
  if (slot === 'decal') chip.dataset.decal = DECALS[id as keyof typeof DECALS];
  if (slot === 'rims') chip.dataset.rims = RIMS[id as keyof typeof RIMS].style;
}

/** Pourcentage cité par l'explication d'une amélioration. */
const upgradePercent = (id: UpgradeId): number =>
  id === 'engine' ? Math.round(UPGRADES.engine.torque * 100) : id === 'tires' ? Math.round(UPGRADES.tires.grip * 100) : id === 'armor' ? Math.round((1 - 1 / (1 + UPGRADES.armor.toughness)) * 100) : 0;
