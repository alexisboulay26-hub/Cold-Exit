import type { Contract } from '../../config/contracts';
import { objectivesOf } from '../../gameplay/objectives';
import { pressureWord } from '../../gameplay/pressure';
import { contractDistrict, contractName, contractPitch, goalText, SKY_ICON, skyText, xpText } from '../describe';
import { el, icon } from '../dom';
import { formatMoney, t } from '../i18n';
import { button, empty, headline, live, pick, pips, Screen } from '../kit';

export interface ContractsActions {
  /** Montre le lieu d'un contrat derrière le menu. */
  look(c: Contract): void;
  prepare(c: Contract): void;
  back(): void;
}

/** Choix du contrat : trois propositions, et le lieu en 3D à gauche. */
export class ContractsScreen extends Screen {
  private readonly actions: ContractsActions;
  private readonly caption: HTMLElement;
  private readonly panel: HTMLElement;
  private contracts: Contract[] = [];
  private money = 0;
  private pressure = 0;
  private chosen = 0;

  constructor(parent: Element, actions: ContractsActions) {
    super(parent, 'scene contracts');
    this.actions = actions;
    this.caption = el('div', 'caption', this.root);
    this.panel = el('div', 'panel', this.root);
  }

  /** `pressure` : moyens que la police met dans les contrats du moment, de 0 à 1. */
  fill(contracts: Contract[], money: number, pressure: number, chosen = 0): void {
    this.contracts = contracts;
    this.money = money;
    this.pressure = pressure;
    this.chosen = chosen;
    this.draw();
  }

  get contract(): Contract {
    return this.contracts[this.chosen];
  }

  private choose(i: number): void {
    if (i === this.chosen) return;
    this.chosen = i;
    this.rebuild(() => this.draw());
    this.actions.look(this.contract);
  }

  private draw(): void {
    const { panel, caption, contract } = this;
    empty(caption);
    live(el('h2', '', caption), () => contractName(contract));
    live(el('p', '', caption), () => contractPitch(contract));

    empty(panel);
    headline(panel, 'contracts.title', this.money);
    const list = el('div', 'offers', panel);
    this.contracts.forEach((c, i) => {
      const row = pick(list, c.id, 'offer', i === this.chosen, () => this.choose(i));
      row.addEventListener('focus', () => this.choose(i));
      live(el('b', 'offer-name', row), () => contractName(c));
      live(el('b', 'offer-pay', row), () => formatMoney(c.pay));
      const sky = el('span', 'offer-sky', row);
      icon(SKY_ICON[c.time], sky);
      if (c.rain) icon('rain', sky);
      live(el('span', '', sky), () => (c.story >= 0 ? t('contracts.story', { n: c.story + 1 }) : contractDistrict(c)));
      pips(row, c.risk, 5, t('contracts.risk', { n: c.risk }), 'risk');
    });

    const about = el('ul', 'about', panel);
    const line = (symbol: Parameters<typeof icon>[0], text: () => string, extra?: () => string): void => {
      const li = el('li', '', about);
      icon(symbol, li);
      live(el('span', '', li), text);
      if (extra) live(el('b', '', li), extra);
    };
    line(SKY_ICON[contract.time], () => `${skyText(contract)}. ${contractDistrict(contract)}`);
    line('cuffs', () => `${t(`contracts.pressure.${pressureWord(this.pressure)}`)}, ${t('contracts.pressure.note')}`);
    const { rule, goal } = contract;
    if (rule) line('alert', () => t(`rule.${rule}`));
    if (goal) line('star', () => goalText(goal), () => `+${t('unit.percent', { n: Math.round(goal.bonus * 100) })}`);
    for (const o of objectivesOf(contract)) line('flag', () => goalText(o), () => xpText(o.xp));

    const actions = el('footer', 'actions', panel);
    const back = button(actions, 'quiet', 'garage.title', this.actions.back, 'back');
    back.root.dataset.key = 'back';
    const go = button(actions, 'go', 'contracts.prepare', () => this.actions.prepare(this.contract));
    go.root.dataset.key = 'go';
  }

  override back(): boolean {
    this.actions.back();
    return true;
  }
}
