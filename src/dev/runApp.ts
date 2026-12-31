import { StreetMemory } from '../ai/memory';
import { Engine } from '../app/engine';
import type { TimeOfDay } from '../config/atmosphere';
import { LOOP } from '../config/loop';
import { stockLook } from '../config/looks';
import type { QualityLevel } from '../config/quality';
import type { HideoutId } from '../config/places';
import type { TargetId } from '../config/targets';
import type { PlayerCarId } from '../config/vehicles';
import { freshCondition } from '../gameplay/damage';
import type { Run } from '../gameplay/run';
import { detectLanguage, setLanguage, type Language } from '../ui/i18n';
import { Bot } from './bot';
import { escapeSetup } from './simulate';

/** Décor de menu : `?decor=garage&planque=four&voiture=vesper` ou `?decor=orsel&heure=night&pluie`. */
export async function startScenery(canvas: HTMLCanvasElement, ui: HTMLElement, params: URLSearchParams): Promise<void> {
  const engine = await Engine.create(canvas, ui, (params.get('qualite') ?? 'high') as QualityLevel, async () => undefined);
  const { city } = engine.world;
  const show = (what: string, time: TimeOfDay, rain: boolean, car: PlayerCarId, seconds = 0): object => {
    const place = city.targets.find((o) => o.id === (what as TargetId));
    if (place) engine.present({ kind: 'place', place }, { time, rain });
    else engine.present({ kind: 'garage', place: city.hideouts.find((h) => h.id === ((params.get('planque') ?? 'tanneurs') as HideoutId)) ?? city.hideouts[0], car, condition: freshCondition(), look: stockLook() }, { time: 'night', rain: false });
    engine.draw(seconds, 3);
    engine.draw(0, 3);
    return engine.stage.stats;
  };
  Object.assign(window, { __show: show });
  const stats = show(params.get('decor') ?? 'garage', (params.get('heure') ?? 'day') as TimeOfDay, params.has('pluie'), (params.get('voiture') ?? 'marlo') as PlayerCarId);
  Object.assign(window, { __ready: true, __stats: stats });
}

/**
 * Fuite de développement : `?fuite=3&heure=night&pluie&niveau=2&bot`. Avec `bot`, la simulation n'avance
 * que sur demande (`__run.advance(secondes)`) : les captures sont reproductibles sans carte graphique.
 */
export async function startRun(canvas: HTMLCanvasElement, ui: HTMLElement, params: URLSearchParams): Promise<void> {
  setLanguage((params.get('langue') as Language) ?? detectLanguage());
  const engine = await Engine.create(canvas, ui, (params.get('qualite') ?? 'high') as QualityLevel, async () => undefined);
  const memory = new StreetMemory(engine.world.graph.edges.length);
  const car = (params.get('voiture') ?? 'marlo') as PlayerCarId;
  const time = (params.get('heure') ?? 'day') as TimeOfDay;
  const rain = params.has('pluie');
  let run: Run;
  let bot: Bot;
  const begin = (seed: number): void => {
    const { setup, skill, rng } = escapeSetup(engine.world, memory, seed, {
      car, night: time !== 'day', rain, level: Number(params.get('niveau') ?? 1), skill: Number(params.get('adresse') ?? 0.95),
    });
    if (params.has('attente')) setup.wait = Number(params.get('attente'));
    if (params.has('scanner')) setup.assets.scanner = true;
    run = engine.start(setup, car, stockLook(), { time, rain });
    bot = new Bot(run, skill, rng);
  };
  begin(Number(params.get('fuite') || 1));
  let sim = 0;
  /** Avance la simulation sans dessiner, puis affiche une seule image. */
  const advance = (seconds: number, until?: string, show = true): object => {
    const stop = until ? (new Function('run', `return ${until}`) as (r: Run) => boolean) : null;
    const n = Math.round(seconds / LOOP.step);
    for (let i = 0; i < n; i++) {
      sim += LOOP.step;
      bot.update(LOOP.step);
      engine.simulate(LOOP.step, bot.intent);
      // La caméra suit au même rythme que le jeu, une image sur deux.
      if (i % 2 === 1) engine.follow(LOOP.step * 2, sim);
      if (stop?.(run)) break;
    }
    if (show) engine.draw(LOOP.step, sim);
    const { pos } = run.car;
    return {
      t: Number(run.time.toFixed(1)), phase: run.phase, mode: run.police.mode, level: run.police.level, kmh: Math.round(run.car.speedKmh), x: Math.round(pos.x), z: Math.round(pos.z),
      units: run.police.units.filter((u) => u.active).map((u) => `${u.state.state} ${Math.round(Math.hypot(u.car.pos.x - pos.x, u.car.pos.z - pos.z))}`), ...engine.stage.stats,
    };
  };
  /** Rejoue des fuites jusqu'à ce que la condition soit remplie. */
  const hunt = (until: string, seeds: number, limit: number): object => {
    const reached = new Function('run', `return ${until}`) as (r: Run) => boolean;
    for (let k = 0; k < seeds; k++) {
      const seed = Number(params.get('fuite') || 1) + k;
      if (k > 0) begin(seed);
      while (!run.ended && run.time < limit) {
        advance(0.5, until, false);
        if (reached(run)) return { seed, ...advance(0) };
      }
    }
    return { introuvable: until };
  };
  if (params.has('bot')) advance(1);
  else engine.play();
  Object.assign(window, { __ready: true, __stats: engine.stage.stats, __run: { advance, hunt, begin, engine, get run() { return run; } } });
}
