import type { Contract } from '../config/contracts';
import { UPGRADE_IDS, UPGRADES } from '../config/economy';
import { ASSET_IDS, MAX_ASSETS, MAX_STOCK } from '../config/assets';
import type { LookId } from '../config/looks';
import type { ZoneId } from '../config/outskirts';
import type { HideoutId } from '../config/places';
import type { PlayerCarId } from '../config/vehicles';
import {
  ACHIEVEMENTS, BEST_COUNTS, COUNT_IDS, DAILY, LEVELS, PERKS, ROUTE, SCORE, TALLY, XP, type AchievementDef, type AchievementId, type CountId, type JokerGift, type PerkId, type Reward,
} from '../config/progression';
import { clamp01, lerp } from '../core/math';
import { Rng } from '../core/rng';
import { aimReached, objectivesOf, type Objective } from './objectives';
import { newCar } from './ownedCar';
import type { Progress } from './progress';
import type { RunResult } from './run';

export type Counts = Record<CountId, number>;
export const noCounts = (): Counts => Object.fromEntries(COUNT_IDS.map((id) => [id, 0])) as Counts;

// --- paliers --------------------------------------------------------------------------

/** XP à gagner pour passer du palier `n` au suivant, lue sur la courbe. */
export function stepOf(n: number): number {
  const { curve } = XP;
  const i = curve.findIndex(([at]) => at >= n);
  if (i < 0) return curve[curve.length - 1][1];
  if (i === 0) return curve[0][1];
  const [[a, from], [b, to]] = [curve[i - 1], curve[i]];
  return Math.round(lerp(from, to, (n - a) / (b - a)));
}

export interface Standing {
  level: number;
  /** XP gagnée depuis le début de ce palier, et XP qu'il demande. */
  into: number;
  step: number;
}

export function standing(xp: number): Standing {
  let level = 1;
  let into = xp;
  while (into >= stepOf(level)) into -= stepOf(level++);
  return { level, into, step: stepOf(level) };
}

export const levelOf = (p: Progress): number => standing(p.xp).level;

/** Récompenses d'un palier. Après la route, chaque palier rapporte encore de l'argent et un joker. */
export const rewardsAt = (level: number): readonly Reward[] =>
  ROUTE[level] ?? (level > LEVELS.last ? [{ kind: 'money', amount: LEVELS.beyondPay }, { kind: 'joker', gifts: [[ASSET_IDS[level % ASSET_IDS.length], 1]] }] : []);

/** Ce que le joueur possède pour de bon, d'une ancienne route de récompenses. */
export interface Kept {
  zones: ZoneId[];
  looks: LookId[];
  perks: PerkId[];
}
export const nothingKept = (): Kept => ({ zones: [], looks: [], perks: [] });

/** Récompenses déjà récupérées par le joueur. */
function* claimed(p: Progress): Generator<Reward> {
  for (let n = 2; n <= Math.min(p.paidLevel, LEVELS.last); n++) if (!p.pending.includes(n)) yield* rewardsAt(n);
}

export function zonesOf(p: Progress): ZoneId[] {
  const out = new Set(p.kept.zones);
  for (const r of claimed(p)) if (r.kind === 'zone') out.add(r.zone);
  return [...out];
}

export function looksOf(p: Progress): Set<LookId> {
  const out = new Set(p.kept.looks);
  for (const r of claimed(p)) if (r.kind === 'look') for (const id of r.ids) out.add(id);
  return out;
}

export function hasPerk(p: Progress, perk: PerkId): boolean {
  for (const r of claimed(p)) if (r.kind === 'perk' && r.perk === perk) return true;
  return p.kept.perks.includes(perk);
}

/** Nombre de jokers que le joueur peut prendre pour un contrat ordinaire. */
export const assetSlots = (p: Progress): number => MAX_ASSETS + (hasPerk(p, 'slot') ? PERKS.slot : 0);

/** Palier où une récompense s'obtient. */
export function levelFor(wanted: (r: Reward) => boolean): number {
  for (let n = 2; n <= LEVELS.last; n++) if (rewardsAt(n).some(wanted)) return n;
  return Infinity;
}
export const zoneLevel = (zone: ZoneId): number => levelFor((r) => r.kind === 'zone' && r.zone === zone);
export const lookLevel = (id: LookId): number => levelFor((r) => r.kind === 'look' && r.ids.includes(id));
export const carLevel = (car: PlayerCarId): number => levelFor((r) => r.kind === 'car' && r.car === car);

/** Ajoute des jokers à la réserve du joueur. */
function giveJokers(p: Progress, gifts: readonly JokerGift[]): void {
  for (const [id, n] of gifts) p.jokers[id] = Math.min(MAX_STOCK, p.jokers[id] + n);
}

/** Met de côté les récompenses des niveaux qui viennent d'être atteints : c'est au joueur de les récupérer. Renvoie ces niveaux. */
export function shelveLevels(p: Progress): number[] {
  const out: number[] = [];
  const level = levelOf(p);
  while (p.paidLevel < level) out.push(++p.paidLevel);
  p.pending.push(...out);
  return out;
}

/** Le joueur récupère la récompense d'un palier : argent, bons, jokers et voiture sont donnés, le reste s'ouvre. `false` s'il n'y a rien à prendre. */
export function claimLevel(p: Progress, level: number): boolean {
  const i = p.pending.indexOf(level);
  if (i < 0) return false;
  p.pending.splice(i, 1);
  for (const r of rewardsAt(level)) {
    if (r.kind === 'money') p.money += r.amount;
    else if (r.kind === 'voucher') p.vouchers += r.count;
    else if (r.kind === 'joker') giveJokers(p, r.gifts);
    else if (r.kind === 'car') p.cars[r.car] ??= newCar();
  }
  return true;
}

// --- taux de réussite -------------------------------------------------------------------

/** Taux de réussite d'un contrat gagné, de 0 à 100. `aims` : part des objectifs atteints. */
export function successRate(r: RunResult, aims: number): number {
  if (!r.won) return 0;
  const S = SCORE;
  const level = Math.min(S.calmBy.length, Math.max(1, Math.floor(r.maxLevel)));
  return Math.round(
    S.done + S.car * clamp01(1 - r.wear / S.wear) + S.calm * S.calmBy[level - 1] + S.unseen * clamp01(1 - Math.max(0, r.spotted - S.free) * S.each) + S.aims * aims,
  );
}

// --- succès -----------------------------------------------------------------------------

/** Où en est le joueur sur un succès. */
export function achievementValue(p: Progress, a: AchievementDef): number {
  switch (a.stat) {
    case 'story':
      return p.story;
    case 'hideouts':
      return p.seenHideouts.length;
    case 'targets':
      return p.seenTargets.length;
    case 'cars':
      return Object.keys(p.cars).length;
    case 'maxed':
      return Object.values(p.cars).filter((c) => UPGRADE_IDS.every((id) => c.upgrades[id] >= UPGRADES.max)).length;
    default:
      return p.counts[a.stat];
  }
}

/** Accorde les succès qui viennent d'être atteints, avec leur XP et leurs jokers. */
export function claimAchievements(p: Progress): AchievementDef[] {
  const out: AchievementDef[] = [];
  for (const a of ACHIEVEMENTS) {
    if (p.achievements.includes(a.id) || achievementValue(p, a) < a.value) continue;
    p.achievements.push(a.id);
    p.xp += a.xp;
    giveJokers(p, [a.joker]);
    out.push(a);
  }
  return out;
}

// --- missions du jour -------------------------------------------------------------------------

export interface DailyMission {
  count: CountId;
  value: number;
  xp: number;
}

/** Missions du jour du joueur : la date, et l'avancée de chacune. */
export interface DailyState {
  day: string;
  done: number[];
}

/** Date locale, « 2026-12-31 ». */
export const dayOf = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Trois missions différentes, les mêmes toute la journée. */
export function dailyMissions(day: string): DailyMission[] {
  const rng = new Rng(`missions-${day}`);
  const pool = Object.keys(DAILY.pool) as (keyof typeof DAILY.pool)[];
  return Array.from({ length: DAILY.count }, (_, i) => {
    const count = pool.splice(rng.int(0, pool.length - 1), 1)[0];
    return { count, value: DAILY.pool[count][i], xp: DAILY.xp[i] };
  });
}

/** Un nouveau jour remet les missions à zéro. */
export function refreshDaily(p: Progress, day: string): void {
  if (p.daily.day !== day) p.daily = { day, done: new Array<number>(DAILY.count).fill(0) };
}

// --- fin de contrat ----------------------------------------------------------------------------

export type XpLine =
  | { kind: 'contract' | 'failed' | 'allDaily'; xp: number }
  | { kind: 'objective'; xp: number; aim: Objective }
  | { kind: 'daily'; xp: number; mission: DailyMission }
  | { kind: 'achievement'; xp: number; id: AchievementId; joker: JokerGift };

export interface XpReport {
  /** Taux de réussite, 0 à 100. */
  rate: number;
  lines: XpLine[];
  total: number;
  before: Standing;
  after: Standing;
  /** Paliers gagnés à l'instant : leurs récompenses attendent le joueur. */
  gained: number[];
  objectives: { aim: Objective; reached: boolean }[];
}

/** Ce que ce contrat ajoute aux compteurs de la partie. */
export function tallyOf(c: Contract, r: RunResult, pay: number, objectives: number, rate: number): Counts {
  const won = (yes: boolean): number => (r.won && yes ? 1 : 0);
  return {
    wins: won(true),
    earned: pay,
    distance: r.distance,
    drift: r.drift,
    near: r.near,
    launch: r.launch === 'perfect' ? 1 : 0,
    shaken: r.shaken,
    shortcuts: r.shortcuts,
    knocked: r.knocked,
    clean: won(r.wear < TALLY.clean),
    quiet: won(r.maxLevel < TALLY.quietLevel),
    ghost: won(r.spotted === 0),
    hot: won(r.maxLevel >= TALLY.hotLevel),
    night: won(c.time === 'night'),
    rain: won(c.rain),
    objectives,
    daily: 0,
    speed: r.topSpeed * 3.6,
    rate,
  };
}

/** Compte tout ce que rapporte un contrat fini : XP, objectifs, missions du jour, succès, niveaux. */
export function settleExperience(p: Progress, c: Contract, r: RunResult, hideout: HideoutId, pay: number, day: string): XpReport {
  const before = standing(p.xp);
  const lines: XpLine[] = [];
  const objectives = objectivesOf(c).map((aim) => ({ aim, reached: r.won && aimReached(aim, r) }));
  const wanted = c.goal ? objectives.length + 1 : objectives.length;
  const met = objectives.filter((o) => o.reached).length;
  const rate = successRate(r, (met + (c.goal && aimReached(c.goal, r) ? 1 : 0)) / wanted);
  const base = XP.contract + XP.risk * c.risk;
  if (r.won) lines.push({ kind: 'contract', xp: Math.round(base * (XP.floor + rate / 100)) });
  else if (r.reason !== 'abandoned') lines.push({ kind: 'failed', xp: Math.round(base * XP.failed * Math.min(1, r.time / XP.failedAfter)) });
  for (const { aim, reached: ok } of objectives) if (ok) lines.push({ kind: 'objective', xp: aim.xp, aim });

  const tally = tallyOf(c, r, pay, met, rate);
  // Un contrat abandonné ne compte pour rien : on ne tourne pas en rond pour remplir une mission.
  if (r.reason !== 'abandoned') {
    refreshDaily(p, day);
    const missions = dailyMissions(day);
    const all = (): boolean => missions.every((m, i) => p.daily.done[i] >= m.value);
    const already = all();
    missions.forEach((m, i) => {
      const had = p.daily.done[i];
      p.daily.done[i] = Math.min(m.value, had + tally[m.count]);
      if (had >= m.value || p.daily.done[i] < m.value) return;
      tally.daily++;
      lines.push({ kind: 'daily', xp: m.xp, mission: m });
    });
    if (!already && all()) lines.push({ kind: 'allDaily', xp: XP.allDaily });
    for (const id of COUNT_IDS) p.counts[id] = BEST_COUNTS.includes(id) ? Math.max(p.counts[id], tally[id]) : p.counts[id] + tally[id];
    if (r.won) {
      if (!p.seenHideouts.includes(hideout)) p.seenHideouts.push(hideout);
      if (!p.seenTargets.includes(c.target)) p.seenTargets.push(c.target);
    }
  }
  p.xp += lines.reduce((sum, l) => sum + l.xp, 0);
  // Un succès peut faire passer un niveau, mais jamais en débloquer un autre : un seul passage suffit.
  for (const a of claimAchievements(p)) lines.push({ kind: 'achievement', xp: a.xp, id: a.id, joker: a.joker });
  return { rate, lines, total: lines.reduce((sum, l) => sum + l.xp, 0), before, after: standing(p.xp), gained: shelveLevels(p), objectives };
}
