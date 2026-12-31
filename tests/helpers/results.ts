import { freshCondition } from '../../src/gameplay/damage';
import type { RunResult } from '../../src/gameplay/run';

/** Fuite parfaite, à modifier selon le test. */
export const result = (over: Partial<RunResult> = {}): RunResult => ({
  won: true,
  reason: null,
  time: 150,
  distance: 2000,
  topSpeed: 30,
  maxLevel: 2,
  spotted: 1,
  condition: freshCondition(),
  wear: 0.05,
  shocks: 0,
  learned: [],
  familiarity: 0,
  shortcuts: 0,
  launch: 'none',
  drift: 0,
  near: 0,
  knocked: 0,
  shaken: 0,
  relayed: false,
  ...over,
});
