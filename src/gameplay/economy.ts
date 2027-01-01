import { FRAGILE, type Contract } from '../config/contracts';
import { DAMAGE } from '../config/damage';
import { ECONOMY } from '../config/economy';
import { MEMORY } from '../config/police';
import { PERKS } from '../config/progression';
import type { PlayerCarId } from '../config/vehicles';
import { clamp, clamp01 } from '../core/math';
import { wear, type CarCondition } from './damage';
import { aimReached } from './objectives';
import type { RunResult } from './run';

export type PayLineId = 'base' | 'intact' | 'quiet' | 'fresh' | 'goal' | 'fence' | 'broken';

export interface PayLine {
  id: PayLineId;
  amount: number;
}

export interface Payout {
  lines: PayLine[];
  total: number;
}

/** Part du gain perdue quand l'objet transporté est fragile. */
export const fragileLoss = (shocks: number): number => clamp(shocks * FRAGILE.loss, 0, FRAGILE.most);

/** Gain d'un contrat réussi, ligne par ligne. Un échec ne rapporte rien. `fence` : le joueur a un meilleur receleur. */
export function payout(c: Contract, r: RunResult, fence = false): Payout {
  if (!r.won) return { lines: [], total: 0 };
  const B = ECONOMY.bonus;
  const lines: PayLine[] = [{ id: 'base', amount: c.pay }];
  const add = (id: PayLineId, share: number): void => {
    lines.push({ id, amount: Math.round(c.pay * share) });
  };
  if (r.wear < DAMAGE.serious) add('intact', B.intact);
  if (r.maxLevel < 3) add('quiet', B.quiet);
  if (r.familiarity < MEMORY.freshBelow) add('fresh', B.fresh);
  if (c.goal && aimReached(c.goal, r)) add('goal', c.goal.bonus);
  if (fence) add('fence', PERKS.fence);
  if (c.rule === 'fragile' && r.shocks > 0) {
    const loss = fragileLoss(r.shocks);
    if (loss > 0.005) add('broken', -loss);
  }
  return { lines, total: Math.max(0, lines.reduce((s, l) => s + l.amount, 0)) };
}

/** Prix de la remise à neuf, plafonné à une part du gain du dernier contrat. */
export function repairPrice(car: PlayerCarId, c: CarCondition, lastPay: number): number {
  const w = wear(c);
  if (w < 0.005) return 0;
  const R = ECONOMY.repairRound;
  const full = Math.max(R, Math.round((ECONOMY.repairFull[car] * w) / R) * R);
  return Math.min(full, Math.floor((lastPay * ECONOMY.repairCap) / R) * R);
}

/** Remise en état gratuite : après n'importe quel contrat, la voiture roule. */
export function patchUp(c: CarCondition): void {
  const P = ECONOMY.patch;
  c.engine = clamp01(Math.max(c.engine, P.engine));
  c.tires = c.tires.map((t) => Math.max(t, P.tires)) as CarCondition['tires'];
  c.zones = c.zones.map((z) => Math.max(z, P.zones)) as CarCondition['zones'];
  c.pull = clamp(c.pull, -P.pull, P.pull);
  c.bent = c.bent.map((b) => clamp(b, -P.bent, P.bent)) as CarCondition['bent'];
}
