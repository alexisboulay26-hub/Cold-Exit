import { GENERATOR, RISK, STORY, type Contract, type Goal, type GoalId, type RuleId } from '../config/contracts';
import type { ZoneId } from '../config/outskirts';
import { TARGETS, TARGET_IDS, type TargetId } from '../config/targets';
import type { TimeOfDay } from '../config/atmosphere';
import { clamp, clamp01, lerp } from '../core/math';
import { Rng } from '../core/rng';

export const storyContract = (rank: number): Contract => ({ ...STORY[rank], id: `story-${rank}`, story: rank });

const chance = (range: readonly number[], d: number): number => lerp(range[0], range[1], d);
const roundTo = (v: number, step: number): number => Math.round(v / step) * step;

/** Difficulté des contrats générés : 0 au début, 1 au plafond. */
export const difficulty = (won: number): number => clamp01((won - GENERATOR.start) / (GENERATOR.cap - GENERATOR.start));

/** Risque affiché : police plus nerveuse, plus rapide à monter, chaussée glissante. */
export function riskOf(c: Pick<Contract, 'level' | 'ramp' | 'rain' | 'rule' | 'skill'>): number {
  const r = RISK.base + (c.level - 1) * RISK.level + (c.ramp - RISK.usualRamp) * RISK.ramp + (c.rain ? RISK.rain : 0) + (c.rule === 'lone' || c.rule === 'fragile' ? RISK.rule : 0) + (c.skill - RISK.usualSkill) * RISK.skill;
  return clamp(Math.round(r + 0.5), 1, RISK.most);
}

function pickTime(rng: Rng): TimeOfDay {
  let r = rng.next();
  for (const [time, weight] of GENERATOR.times) if ((r -= weight) <= 0) return time;
  return 'day';
}

function pickGoal(rng: Rng, d: number, rule: RuleId | null): Goal {
  const ids = (Object.keys(GENERATOR.goals) as GoalId[]).filter((id) => !(id === 'clean' && rule === 'fragile') && !(id === 'level' && rule !== null));
  const id = rng.pick(ids);
  const list = GENERATOR.goals[id];
  const k = clamp(Math.round(d * (list.length - 1) + rng.range(-GENERATOR.goalNoise, GENERATOR.goalNoise)), 0, list.length - 1);
  return { id, value: list[k], bonus: roundTo(chance(GENERATOR.goalBonus, (k + 1) / list.length), GENERATOR.goalRound) };
}

/** Un contrat généré : lieu, heure, météo, contrainte, objectif bonus. */
export function generateContract(seed: string, d: number, target: TargetId, payLimit = Infinity): Contract {
  const G = GENERATOR;
  const rng = new Rng(seed);
  const rain = rng.chance(chance(G.rainChance, d));
  const rule = rng.chance(chance(G.ruleChance, d)) ? rng.pick(['fragile', 'alerted', 'rising', 'lone'] as const) : null;
  const ramp = chance(G.ramp, d) * (rule === 'rising' ? G.risingRamp : 1);
  const draft = {
    target, time: pickTime(rng), rain, rule, goal: pickGoal(rng, d, rule), level: rule === 'alerted' ? 2 : 1, ramp, skill: chance(G.skill, d),
  };
  const pay = chance([G.payLow, G.payHigh], d) * (rule ? G.rulePay[rule] : 1) * rng.range(1 - G.payNoise, 1 + G.payNoise);
  return { ...draft, id: `side-${seed}`, story: -1, pay: roundTo(Math.min(pay, payLimit), G.payRound), risk: riskOf(draft) };
}

/**
 * Trois contrats au choix : le prochain contrat écrit, tant qu'il en reste, et des contrats générés.
 * Même tableau après un rechargement : la graine ne dépend que du nombre de contrats joués.
 * Les derniers lieux joués ne reviennent pas, et un quartier ouvert a toujours au moins un contrat au tableau.
 */
export function offers(story: number, played: number, won: number, recent: readonly TargetId[] = [], zones: readonly ZoneId[] = []): Contract[] {
  const rng = new Rng(`board-${played}`);
  const out: Contract[] = [];
  if (story < STORY.length) out.push(storyContract(story));
  const limit = story < STORY.length ? STORY[story].pay * GENERATOR.sideShare : Infinity;
  const open = TARGET_IDS.filter((t) => {
    const { zone } = TARGETS[t];
    return !zone || zones.includes(zone);
  });
  const left = open.filter((t) => !recent.includes(t) && !out.some((c) => c.target === t));
  const away = left.filter((t) => TARGETS[t].zone);
  const d = difficulty(won);
  while (out.length < GENERATOR.offers) {
    const last = out.length === GENERATOR.offers - 1;
    const from = last && away.length > 0 && !out.some((c) => TARGETS[c.target].zone) ? away : left;
    const target = from[rng.int(0, from.length - 1)];
    left.splice(left.indexOf(target), 1);
    // Du plus tranquille au plus risqué, pour un vrai choix.
    const spread = story < STORY.length ? GENERATOR.sideSpread[out.length === 1 ? 0 : 1] : (out.length - 1) * GENERATOR.spread;
    out.push(generateContract(`${played}-${out.length}`, clamp01(d + spread), target, limit));
  }
  return out;
}
