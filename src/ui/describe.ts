import { ASSET_IDS } from '../config/assets';
import type { TimeOfDay } from '../config/atmosphere';
import type { Aim, Contract } from '../config/contracts';
import type { LookId } from '../config/looks';
import type { HideoutId } from '../config/places';
import type { AchievementDef, AchievementStat, JokerGift, Reward } from '../config/progression';
import { TARGETS } from '../config/targets';
import { CAR_NAMES } from '../config/vehicles';
import { rewardsAt, type XpLine } from '../gameplay/experience';
import type { IconName } from './dom';
import { formatMoney, formatNumber, formatTime, t } from './i18n';
import { distanceText, speedText } from './units';

/** Phrases qui décrivent un contrat, dans la langue du moment. */
export const contractName = (c: Contract): string => t(`target.${c.target}`);
export const contractDistrict = (c: Contract): string => t(`district.${TARGETS[c.target].district}`);
export const contractPitch = (c: Contract): string => (c.story >= 0 ? t(`story.${c.story as 0 | 1 | 2 | 3 | 4 | 5}`) : t(`side.${c.target}`));

export const SKY_ICON: Record<TimeOfDay, IconName> = { day: 'sun', dusk: 'dusk', night: 'moon' };
export const skyText = (c: Contract): string => t(`sky.${c.time}`) + (c.rain ? `, ${t('sky.rain').toLowerCase()}` : '');

/** Objectif d'un contrat, bonus ou XP. */
export function goalText(g: Aim): string {
  switch (g.id) {
    case 'time':
      return t('goal.time', { v: formatTime(g.value) });
    case 'speed':
      return t('goal.speed', { v: speedText(g.value / 3.6) });
    case 'shortcuts':
      return g.value === 1 ? t('goal.shortcut') : t('goal.shortcuts', { v: g.value });
    case 'launch':
      return t(g.value > 1 ? 'goal.launch2' : 'goal.launch1');
    case 'shaken':
      return g.value === 1 ? t('goal.shaken1') : t('goal.shaken', { v: g.value });
    default:
      return t(`goal.${g.id}`, { v: g.value });
  }
}

/** Ce que demande un succès ou une mission du jour. */
export function countText(id: AchievementStat, value: number): string {
  switch (id) {
    case 'wins':
    case 'launch':
    case 'clean':
    case 'quiet':
    case 'maxed':
      return value === 1 ? t(`count.${id}1`) : t(`count.${id}`, { v: value });
    case 'earned':
      return t('count.earned', { v: formatMoney(value) });
    case 'distance':
      return t('count.distance', { v: t('unit.km', { n: formatNumber(value / 1000) }) });
    case 'drift':
      return t('count.drift', { v: distanceText(value) });
    case 'speed':
      return t('count.speed', { v: speedText(value / 3.6) });
    default:
      return t(`count.${id}`, { v: formatNumber(value) });
  }
}

/** Avancée écrite d'un compteur : « 3 sur 10 ». Les distances sont en kilomètres. */
export function countProgress(id: AchievementStat, done: number, value: number): string {
  const now = Math.min(done, value);
  const show = (v: number): string => (id === 'distance' || id === 'drift' ? distanceText(v) : id === 'earned' ? formatMoney(Math.floor(v)) : id === 'speed' ? speedText(v / 3.6) : formatNumber(Math.floor(v)));
  return t('route.winsCount', { n: show(now), v: show(value) });
}

export const achievementName = (a: Pick<AchievementDef, 'id'>): string => t(`win.${a.id}`);
export const lookName = (id: LookId): string => t(`look.${id}`);

export const REWARD_ICON: Record<Reward['kind'], IconName> = { zone: 'gate', money: 'coins', look: 'brush', joker: 'joker', car: 'car', voucher: 'wrench', perk: 'gem' };

/** Un joker de chaque sorte, ni plus ni moins. */
const oneOfEach = (gifts: readonly JokerGift[]): boolean => gifts.length === ASSET_IDS.length && gifts.every(([, n]) => n === 1);

/** « Scanner, Fausses plaques ×2 », ou « Un joker de chaque ». */
export const jokerText = (gifts: readonly JokerGift[]): string =>
  oneOfEach(gifts) ? t('joker.each') : gifts.map(([id, n]) => (n === 1 ? t(`asset.${id}`) : t('joker.many', { name: t(`asset.${id}`), n }))).join(', ');

/** Récompense, en une phrase courte. `long` : ce qu'elle apporte. */
export function rewardText(r: Reward, long = false): string {
  switch (r.kind) {
    case 'zone': {
      const name = t(`district.${r.zone}`);
      return long ? t('reward.zone', { name }) : name;
    }
    case 'money':
      return formatMoney(r.amount);
    case 'look':
      return r.ids.map(lookName).join(', ');
    case 'joker':
      return long && !oneOfEach(r.gifts) ? t('reward.joker', { names: jokerText(r.gifts) }) : jokerText(r.gifts);
    case 'car':
      return long ? t('reward.car', { name: CAR_NAMES[r.car] }) : CAR_NAMES[r.car];
    case 'voucher':
      return r.count === 1 ? t('reward.voucher1') : t('reward.voucher', { n: r.count });
    case 'perk':
      return t(`reward.perk.${r.perk}`);
  }
}

/** Tout ce que rapporte un palier. */
export const levelRewards = (level: number, long = false): string => rewardsAt(level).map((r) => rewardText(r, long)).join(long ? '. ' : ', ');

/** « 2 récompenses à récupérer », en titre ou en phrase. */
export const readyText = (n: number): string => (n === 1 ? t('reward.ready1') : t('reward.ready', { n }));
export const waitingText = (n: number): string => (n === 1 ? t('reward.waiting1') : t('reward.waiting', { n }));

export const xpText = (n: number): string => t('xp.amount', { n: formatNumber(n) });

/** Origine d'un gain d'XP. */
export function xpLineText(l: XpLine, rate: number): string {
  switch (l.kind) {
    case 'contract':
      return t('xp.contract', { n: rate });
    case 'objective':
      return goalText(l.aim);
    case 'daily':
      return countText(l.mission.count, l.mission.value);
    case 'achievement':
      return t('xp.achievement', { name: achievementName(l), joker: jokerText([l.joker]) });
    default:
      return t(`xp.${l.kind}`);
  }
}

export const hideoutName = (id: HideoutId): string => t(`hideout.${id}`);
