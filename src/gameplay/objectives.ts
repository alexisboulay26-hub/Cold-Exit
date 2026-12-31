import type { Aim, AimId, Contract } from '../config/contracts';
import { FIRST_AIMS, MISSION_AIMS, XP } from '../config/progression';
import { Rng } from '../core/rng';
import type { RunResult, RunTally } from './run';

/** Objectif de mission : ne rapporte que de l'XP. */
export interface Objective extends Aim {
  xp: number;
}

/** Objectifs qui se comptent en roulant : une fois atteints, ils le restent. */
const COUNTED: Partial<Record<AimId, (r: RunTally) => number>> = {
  launch: (r) => (r.launch === 'perfect' ? 2 : r.launch === 'good' ? 1 : 0),
  drift: (r) => r.drift,
  near: (r) => r.near,
  shaken: (r) => r.shaken,
  speed: (r) => r.topSpeed * 3.6,
  shortcuts: (r) => r.shortcuts,
};

/** Objectif déjà acquis en pleine fuite ? Ceux qui se jugent à l'arrivée répondent toujours non. */
export const aimEarned = (a: Aim, r: RunTally): boolean => (COUNTED[a.id]?.(r) ?? -1) >= a.value;

/** L'objectif est-il atteint, une fois la fuite finie ? */
export function aimReached(a: Aim, r: RunResult): boolean {
  switch (a.id) {
    case 'time':
      return r.time <= a.value;
    case 'level':
      return r.maxLevel < a.value + 1;
    case 'clean':
      return r.wear * 100 <= a.value;
    case 'spotted':
      return r.spotted <= a.value;
    case 'fresh':
      return r.familiarity * 100 <= a.value;
    default:
      return aimEarned(a, r);
  }
}

/** Objectifs qui ne disent rien, ou se contredisent, avec ce que le contrat demande déjà. */
function pointless(id: AimId, c: Contract): boolean {
  if (id === c.goal?.id) return true;
  if (id === 'shaken') return c.goal?.id === 'spotted';
  if (id === 'fresh') return c.story >= 0 && c.story < MISSION_AIMS.freshFrom;
  if (id === 'clean') return c.rule === 'fragile';
  if (id === 'level') return c.level > 1 || c.rule === 'rising';
  return false;
}

/** Les deux objectifs de mission d'un contrat : un de conduite, un de métier. Toujours les mêmes pour le même contrat. */
export function objectivesOf(c: Contract): Objective[] {
  const xp = XP.objective + XP.objectiveRisk * c.risk;
  if (c.story === 0) return FIRST_AIMS.map((a) => ({ ...a, xp }));
  const rng = new Rng(`objectifs-${c.id}`);
  return [MISSION_AIMS.drive, MISSION_AIMS.craft].map((pool: Partial<Record<AimId, readonly number[]>>) => {
    const ids = (Object.keys(pool) as AimId[]).filter((id) => !pointless(id, c));
    const id = rng.pick(ids);
    return { id, value: (pool[id] as readonly number[])[c.risk - 1], xp };
  });
}
