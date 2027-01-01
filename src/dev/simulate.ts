import type { StreetMemory } from '../ai/memory';
import { WALKERS } from '../config/people';
import { TRAFFIC } from '../config/traffic';
import { PLAYER_CARS, type PlayerCarId } from '../config/vehicles';
import { Rng } from '../core/rng';
import type { CityWorld } from '../gameplay/cityWorld';
import { freshCondition } from '../gameplay/damage';
import { noAssets, Run, type RunResult, type RunSetup } from '../gameplay/run';
import { sample } from '../world/graph';
import { Bot } from './bot';

export interface EscapeOptions {
  /** Adresse du pilote (0 à 1), tirée au sort si absente. */
  skill?: number;
  car?: PlayerCarId;
  level?: number;
  night?: boolean;
  rain?: boolean;
  /** Durée au bout de laquelle la fuite est déclarée sans fin (s). */
  limit?: number;
  details?: boolean;
  setup?: Partial<RunSetup>;
}

export interface EscapeReport {
  seed: number;
  skill: number;
  level: number;
  night: boolean;
  rain: boolean;
  /** « réussite », la cause de la défaite, « sans fin » ou « erreur ». */
  result: string;
  time: number;
  distance: number;
  maxLevel: number;
  spotted: number;
  chases: number[];
  gap: number;
  wear: number;
  blocks: number;
  punctures: number;
  /** Apparitions de police trop proches ou visibles : doit rester à zéro. */
  unfair: number;
  nearest: number;
  still: number;
  msPerStep: number;
  worstMs: number;
  bodies: number;
  error: string;
  log: string[];
  /** Résultat du jeu, `null` si la fuite n'a pas fini. */
  outcome: RunResult | null;
}

const DT = 1 / 60;
/** Patrouilles ordinaires des fuites d'essai. */
const PATROLS = 3;

/** Mise en place tirée au sort : une rue ordinaire comme cible, une planque à distance. */
export function escapeSetup(world: CityWorld, memory: StreetMemory, seed: number, o: EscapeOptions = {}): { setup: RunSetup; skill: number; rng: Rng } {
  const g = world.graph;
  const { city } = world;
  const rng = new Rng(`fuite-${seed}`);
  const s = sample();
  const edge = rng.pick(g.edges.filter((e) => e.type === 'street' && e.length > 60));
  g.at(edge, edge.length / 2, s);
  const side = edge.half - 1.3;
  const far = city.hideouts.filter((h) => Math.hypot(h.x - s.x, h.z - s.z) > 420);
  const hideout = rng.pick(far.length ? far : city.hideouts);
  const skill = o.skill ?? rng.range(0.72, 1);
  const level = o.level ?? (rng.chance(0.2) ? 2 : 1);
  const night = o.night ?? rng.chance(0.4);
  const rain = o.rain ?? rng.chance(0.3);
  const setup: RunSetup = {
    spec: PLAYER_CARS[o.car ?? 'marlo'],
    condition: freshCondition(),
    start: { x: s.x - s.tz * side, y: s.y + 0.03, z: s.z + s.tx * side, yaw: Math.atan2(s.tx, s.tz) },
    target: { x: s.x, y: s.y, z: s.z },
    hideout: hideout.id,
    watched: [],
    level,
    ramp: 1,
    loot: 40,
    skill: 1,
    force: { units: 0, chasers: 0, toughFrom: 3, power: 1, grip: 1, sight: 1, hidden: 1, growth: 1, arrest: 1, blocks: 1, rams: 1 },
    night,
    lights: night || rain,
    rain,
    wait: 2,
    alarmLead: 0,
    witnesses: true,
    assets: noAssets(),
    crew: null,
    traffic: TRAFFIC.max,
    people: WALKERS.max,
    patrols: PATROLS,
    seed: `run-${seed}`,
    memory,
    ...o.setup,
  };
  return { setup, skill, rng };
}

/** Joue une fuite tirée au sort, puis laisse la mémoire de la police s'estomper. */
export function simulateEscape(world: CityWorld, memory: StreetMemory, seed: number, o: EscapeOptions = {}): EscapeReport {
  const { setup, skill, rng } = escapeSetup(world, memory, seed, o);
  const report = playRun(world, setup, skill, rng, { seed, limit: o.limit, details: o.details });
  memory.settle();
  return report;
}

/** Joue une fuite déjà préparée avec le pilote automatique et en fait le compte rendu. */
export function playRun(world: CityWorld, setup: RunSetup, skill: number, rng: Rng, o: { seed?: number; limit?: number; details?: boolean } = {}): EscapeReport {
  const { level, night, rain } = setup;
  const run = new Run(world, setup);
  const bot = new Bot(run, skill, rng);
  const { police } = run;
  const log: string[] = [];
  const note = (t: string): void => {
    if (o.details) log.push(`${run.time.toFixed(1).padStart(6)} s  ${t}`);
  };
  let unfair = 0;
  let nearest = Infinity;
  let blocks = 0;
  let punctures = 0;
  let worstMs = 0;
  const chases: number[] = [];
  let chaseFrom = -1;
  let gapSum = 0;
  let gapCount = 0;
  police.events.on('deployed', (d) => {
    nearest = Math.min(nearest, d.distance);
    const visible = run.time > 0 && police.visibleToPlayer(d.x, d.y, d.z, d.yaw);
    if (d.distance < 120 || visible) unfair++;
    note(`unité ${d.unit} arrive à ${d.distance.toFixed(0)} m${visible ? ' EN VUE' : ''} (${police.units[d.unit].state.state})`);
  });
  police.events.on('radio', (r) => {
    if (r.code === 'roadblock') blocks++;
    note(`radio ${r.code} ${r.street} ${r.heading ?? ''}`);
  });
  police.events.on('mode', ({ mode, from }) => {
    if (mode === 'pursuit') chaseFrom = run.time;
    else if (from === 'pursuit') chases.push(Math.round(run.time - chaseFrom));
  });
  run.events.on('puncture', () => punctures++);
  run.events.on('refused', () => note('planque refusée'));
  run.events.on('crash', (c) => {
    if (c.severity > 0.05) note(`choc ${(c.impulse / 1250).toFixed(1)} m/s${c.police ? ' avec la police' : ''}, usure ${(run.damage.wear * 100).toFixed(0)} %`);
  });
  let error = '';
  let steps = 0;
  const limit = o.limit ?? 480;
  const t0 = performance.now();
  try {
    while (!run.ended && run.time < limit) {
      const a = performance.now();
      bot.update(DT);
      run.step(DT, bot.intent);
      world.props.hits.length = 0;
      worstMs = Math.max(worstMs, performance.now() - a);
      steps++;
      const { pos } = run.car;
      if (!Number.isFinite(pos.x) || pos.y < -30) throw new Error(`position impossible ${pos.x} ${pos.y}`);
      if (police.mode === 'pursuit' && steps % 30 === 0) {
        let near = 999;
        for (const u of police.units) if (u.active) near = Math.min(near, Math.hypot(u.car.pos.x - pos.x, u.car.pos.z - pos.z));
        gapSum += near;
        gapCount++;
      }
      if (o.details && steps % 600 === 0) {
        const units = police.units
          .filter((u) => u.active)
          .map((u) => `${u.id}:${u.state.state[0]}${u.role[0]}${u.sees ? '*' : ''}${Math.hypot(u.car.pos.x - pos.x, u.car.pos.z - pos.z).toFixed(0)}`);
        note(`${bot.goal} ${run.car.speedKmh.toFixed(0)} km/h en ${pos.x.toFixed(0)},${pos.z.toFixed(0)} ${police.mode} niv ${police.level} ; ${units.join(' ')}`);
      }
    }
  } catch (e) {
    error = e instanceof Error ? (e.stack ?? e.message) : String(e);
  }
  const ms = (performance.now() - t0) / Math.max(1, steps);
  const r = run.result;
  const report: EscapeReport = {
    seed: o.seed ?? 0,
    skill,
    level,
    night,
    rain,
    result: error ? 'erreur' : r ? (r.won ? 'réussite' : (r.reason as string)) : 'sans fin',
    time: run.time,
    distance: run.distance,
    maxLevel: run.maxLevel,
    spotted: run.spotted,
    chases,
    gap: gapCount ? gapSum / gapCount : 0,
    wear: run.damage.wear,
    blocks,
    punctures,
    unfair,
    nearest,
    still: bot.worstStill,
    msPerStep: ms,
    worstMs,
    bodies: world.physics.bodyCount(),
    error,
    log,
    outcome: r,
  };
  run.dispose();
  return report;
}

/** Résumé d'une fuite sur une ligne. */
export function describeEscape(r: EscapeReport): string {
  const sky = `${r.night ? 'nuit' : 'jour'}${r.rain ? ' pluie' : ''}`;
  return [
    `${String(r.seed).padStart(3)} adresse ${r.skill.toFixed(2)} niv ${r.level}→${r.maxLevel} ${sky} : ${r.result} en ${r.time.toFixed(0)} s, ${(r.distance / 1000).toFixed(1)} km`,
    `repéré ${r.spotted}× (${r.chases.join('+') || 0} s, écart ${r.gap.toFixed(0)} m)`,
    `usure ${(r.wear * 100).toFixed(0)} %`,
    `barrages ${r.blocks}`,
    `crevaisons ${r.punctures}`,
    `apparitions fautives ${r.unfair}`,
    `immobile ${r.still.toFixed(0)} s`,
    `${r.msPerStep.toFixed(2)} ms/pas`,
  ].join(', ') + (r.error ? `\n${r.error}` : '');
}
