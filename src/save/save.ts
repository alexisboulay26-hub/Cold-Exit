import { ASSET_IDS, FIRST_JOKERS, MAX_STOCK } from '../config/assets';
import { GENERATOR, STORY } from '../config/contracts';
import { CAR_IDS, ECONOMY, UPGRADE_IDS, UPGRADES } from '../config/economy';
import { DAMAGE } from '../config/damage';
import { DEFAULT_OPTIONS, SENSITIVITY, type Options } from '../config/options';
import { DECALS, LOOK_SLOTS, LOOKS, PAINTS, RIMS, SMOKES, stockLook, type CarLook, type LookId, type LookSlot } from '../config/looks';
import { ZONE_IDS, type ZoneId } from '../config/outskirts';
import { HIDEOUTS } from '../config/places';
import { PRESSURE } from '../config/pressure';
import { ACHIEVEMENTS, COUNT_IDS, DAILY, ROUTE, XP, type PerkId } from '../config/progression';
import { TARGET_IDS } from '../config/targets';
import { freshCondition, type CarCondition } from '../gameplay/damage';
import { levelOf, looksOf } from '../gameplay/experience';
import type { OwnedCar } from '../gameplay/ownedCar';
import { pastPressure } from '../gameplay/pressure';
import { newProgress, type Lesson, type Progress } from '../gameplay/progress';
import { noUpgrades } from '../gameplay/tuning';
import { readKeys } from '../input/bindings';
import { asArray, asBoolean, asInteger, asList, asNumber, asObject, asOneOf, isObject, type Raw } from './read';

/** Contenu enregistré. */
export interface SaveData {
  progress: Progress;
  options: Options;
}

export const SAVE = {
  key: 'cold-exit.save',
  /** Copie d'une sauvegarde illisible, gardée à part. */
  broken: 'cold-exit.broken',
  version: 4,
  maxMoney: 99_999_999,
} as const;

export const newSave = (): SaveData => ({ progress: newProgress(), options: { ...DEFAULT_OPTIONS } });

/** Ce que donnait pour de bon la route de 25 niveaux de la version 3. */
const OLD_ROUTE: Readonly<Record<number, { zone?: ZoneId; perk?: PerkId; looks?: readonly LookId[] }>> = {
  2: { looks: ['azur', 'ivoire', 'sapin'] },
  3: { zone: 'faubourg' },
  6: { zone: 'val' },
  7: { looks: ['bandes', 'etoile'] },
  9: { looks: ['corail', 'ardoise', 'lagon'] },
  10: { zone: 'hauts' },
  11: { looks: ['minuit', 'rayons'] },
  12: { perk: 'repair' },
  13: { looks: ['bleue', 'verte'] },
  15: { perk: 'slot' },
  16: { looks: ['duo', 'damier'] },
  17: { looks: ['cuivre', 'nuit', 'mercure'] },
  19: { looks: ['blanches', 'massives'] },
  21: { looks: ['charbon', 'sable', 'olive'] },
  22: { looks: ['eclair', 'numero'] },
  23: { looks: ['rose', 'violette'] },
  24: { looks: ['bronze'] },
  25: { looks: ['aurore', 'or'] },
};

/**
 * Nouvelle route de 50 paliers : tout ce que le joueur avait lui reste. Les paliers déjà passés s'ouvrent à nouveau s'ils
 * donnent maintenant quelque chose qu'il n'a pas ; leur argent et leurs bons, déjà touchés, ne sont pas versés deux fois.
 * La police de la version 4 est bien plus forte : la pression enregistrée est ramenée à la même difficulté, un peu au-dessus.
 */
function toLongRoute(p: Raw): Raw {
  const paid = asInteger(p.paidLevel, 1, 1e6, 1);
  const waiting = asArray(p.pending);
  const kept: { zones: string[]; looks: string[]; perks: string[] } = { zones: [], looks: [], perks: [] };
  for (const [level, { zone, perk, looks }] of Object.entries(OLD_ROUTE)) {
    if (Number(level) > paid || waiting.includes(Number(level))) continue;
    if (zone) kept.zones.push(zone);
    if (perk) kept.perks.push(perk);
    kept.looks.push(...(looks ?? []));
  }
  const pending = Object.entries(ROUTE).filter(([level, rewards]) => Number(level) <= paid && (waiting.includes(Number(level)) || rewards.some((r) =>
    r.kind === 'joker' || r.kind === 'car' || (r.kind === 'zone' && !kept.zones.includes(r.zone)) || (r.kind === 'perk' && !kept.perks.includes(r.perk)) || (r.kind === 'look' && r.ids.some((id) => !kept.looks.includes(id))))));
  // Les succès déjà réussis donnent eux aussi leurs jokers.
  const jokers = { ...FIRST_JOKERS };
  const wins = asArray(p.achievements);
  for (const a of ACHIEVEMENTS) if (wins.includes(a.id)) jokers[a.joker[0]] += a.joker[1];
  const pressure = asNumber(p.pressure, 0, 1, NaN) * PRESSURE.older;
  return { ...p, kept, jokers, ...(Number.isFinite(pressure) ? { pressure } : {}), pending: pending.map(([level]) => Number(level)) };
}

/**
 * Passage d'une version à la suivante : `MIGRATIONS[1]` transforme la version 1 en version 2.
 * La version 1 (essais de la phase 2) ne gardait que l'argent, le nombre de contrats et la mémoire, à plat.
 * La version 2 n'avait ni XP, ni succès, ni apparence des voitures.
 * La version 3 avait une route de 25 niveaux, et des atouts sans limite.
 */
export const MIGRATIONS: Readonly<Record<number, (old: Raw) => Raw>> = {
  1: (old) => ({ progress: { money: old.money, story: old.story, played: old.story, won: old.story, memory: old.memory }, options: old.options }),
  2: (old) => {
    const p = asObject(old.progress);
    const won = asInteger(p.won, 0, 1e6, 0);
    // Les contrats déjà réussis comptent ; l'argent des niveaux ainsi atteints est versé à l'ouverture.
    return { ...old, progress: { ...p, xp: won * XP.perOldWin, counts: { wins: won } } };
  },
  3: (old) => (isObject(old.progress) ? { ...old, progress: toLongRoute(old.progress) } : old),
};

export type LoadStatus = 'new' | 'loaded' | 'broken' | 'unavailable';

export interface Loaded {
  data: SaveData;
  status: LoadStatus;
}

function readCondition(v: unknown): CarCondition {
  const o = asObject(v);
  const c = freshCondition();
  const part = (list: unknown[], i: number): number => asNumber(list[i], 0, 1, 1);
  const zones = asArray(o.zones);
  const tires = asArray(o.tires);
  const lights = asArray(o.lights);
  const bent = asArray(o.bent);
  for (let i = 0; i < 4; i++) {
    c.zones[i] = part(zones, i);
    c.tires[i] = part(tires, i);
    c.bent[i] = asNumber(bent[i], -1, 1, 0);
  }
  c.engine = asNumber(o.engine, 0, 1, 1);
  c.lights = [asBoolean(lights[0], true), asBoolean(lights[1], true)];
  c.pull = asNumber(o.pull, -DAMAGE.pullMax, DAMAGE.pullMax, 0);
  return c;
}

function readCar(v: unknown): OwnedCar {
  const o = asObject(v);
  const levels = asObject(o.upgrades);
  const upgrades = noUpgrades();
  for (const id of UPGRADE_IDS) upgrades[id] = asInteger(levels[id], 0, UPGRADES.max, 0);
  return { condition: readCondition(o.condition), upgrades, look: readLook(o.look) };
}

const LOOK_TABLES: Record<LookSlot, object> = { paint: PAINTS, rims: RIMS, decal: DECALS, smoke: SMOKES };

function readLook(v: unknown): CarLook {
  const o = asObject(v);
  const look = stockLook();
  for (const slot of LOOK_SLOTS) {
    const id = o[slot];
    if (typeof id === 'string' && Object.hasOwn(LOOK_TABLES[slot], id)) Object.assign(look, { [slot]: id });
  }
  return look;
}

const LESSONS: readonly Lesson[] = ['drive', 'prepare', 'memory', 'garage', 'watched', 'patrols'];
const HIDEOUT_IDS = HIDEOUTS.map((h) => h.id);

const LOOK_IDS: readonly LookId[] = LOOK_SLOTS.flatMap((slot) => [...LOOKS[slot]] as LookId[]);
const PERK_IDS: readonly PerkId[] = ['repair', 'slot', 'fence', 'recover'];
const ACHIEVEMENT_IDS = ACHIEVEMENTS.map((a) => a.id);
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** XP, compteurs, succès, missions du jour. Une apparence pas encore débloquée est retirée. */
function readExperience(o: Raw, p: Progress): void {
  p.xp = asInteger(o.xp, 0, 1e8, 0);
  p.paidLevel = asInteger(o.paidLevel, 1, levelOf(p), 1);
  // Une partie enregistrée quand tout se récupérait tout seul n'a rien en attente.
  p.pending = [...new Set(asArray(o.pending))].filter((n): n is number => Number.isInteger(n) && (n as number) > 1 && (n as number) <= p.paidLevel).sort((a, b) => a - b);
  p.vouchers = asInteger(o.vouchers, 0, 99, 0);
  const kept = asObject(o.kept);
  p.kept = { zones: asList(kept.zones, ZONE_IDS, ZONE_IDS.length), looks: asList(kept.looks, LOOK_IDS, LOOK_IDS.length), perks: asList(kept.perks, PERK_IDS, PERK_IDS.length) };
  const jokers = asObject(o.jokers);
  for (const id of ASSET_IDS) p.jokers[id] = asInteger(jokers[id], 0, MAX_STOCK, FIRST_JOKERS[id]);
  const counts = asObject(o.counts);
  for (const id of COUNT_IDS) p.counts[id] = asNumber(counts[id], 0, 1e12, 0);
  p.counts.wins = Math.max(p.counts.wins, p.won);
  p.seenHideouts = asList(o.seenHideouts, HIDEOUT_IDS, HIDEOUT_IDS.length);
  p.seenTargets = asList(o.seenTargets, TARGET_IDS, TARGET_IDS.length);
  p.achievements = asList(o.achievements, ACHIEVEMENT_IDS, ACHIEVEMENT_IDS.length);
  const daily = asObject(o.daily);
  if (typeof daily.day === 'string' && DAY.test(daily.day)) {
    const done = asArray(daily.done);
    p.daily = { day: daily.day, done: Array.from({ length: DAILY.count }, (_, i) => asNumber(done[i], 0, 1e9, 0)) };
  }
  const open = looksOf(p);
  for (const car of Object.values(p.cars)) for (const slot of LOOK_SLOTS) if (car.look[slot] !== null && !open.has(car.look[slot])) car.look[slot] = null;
}

export function readProgress(v: unknown): Progress {
  const o = asObject(v);
  const p = newProgress();
  p.money = asInteger(o.money, 0, SAVE.maxMoney, 0);
  p.story = asInteger(o.story, 0, STORY.length, 0);
  p.won = asInteger(o.won, p.story, 1e6, p.story);
  p.played = asInteger(o.played, p.won, 1e6, p.won);
  p.pressure = asNumber(o.pressure, 0, 1, pastPressure(p.won, p.played));
  const cars = asObject(o.cars);
  // La voiture offerte est toujours là : le joueur n'est jamais sans voiture.
  for (const id of CAR_IDS) if (isObject(cars[id]) || ECONOMY.prices[id] === 0) p.cars[id] = readCar(cars[id]);
  const car = asOneOf(o.car, CAR_IDS, 'marlo');
  p.car = p.cars[car] ? car : 'marlo';
  p.lastPay = asInteger(o.lastPay, 0, 1e6, p.lastPay);
  p.recent = asList(o.recent, TARGET_IDS, GENERATOR.recent);
  p.hideouts = asList(o.hideouts, HIDEOUT_IDS, 2, false);
  p.lessons = asList(o.lessons, LESSONS, LESSONS.length);
  readExperience(o, p);
  for (const m of asArray(o.memory)) {
    const [edge, value] = asArray(m);
    if (typeof edge === 'number' && Number.isInteger(edge) && edge >= 0 && typeof value === 'number' && value > 0) p.memory.push([edge, Math.min(1, value)]);
  }
  return p;
}

export function readOptions(v: unknown): Options {
  const o = asObject(v);
  const D = DEFAULT_OPTIONS;
  return {
    quality: asOneOf(o.quality, ['auto', 'low', 'medium', 'high'], D.quality),
    music: asNumber(o.music, 0, 1, D.music),
    effects: asNumber(o.effects, 0, 1, D.effects),
    sirens: asNumber(o.sirens, 0, 1, D.sirens),
    language: asOneOf(o.language, ['auto', 'fr', 'en'], D.language),
    keyboard: asOneOf(o.keyboard, ['auto', 'azerty', 'qwerty', 'qwertz'], D.keyboard),
    keys: readKeys(o.keys),
    units: asOneOf(o.units, ['kmh', 'mph'], D.units),
    touchSteering: asOneOf(o.touchSteering, ['wheel', 'arrows'], D.touchSteering),
    sensitivity: asNumber(o.sensitivity, SENSITIVITY.min, SENSITIVITY.max, D.sensitivity),
    abs: asBoolean(o.abs, D.abs),
    tcs: asBoolean(o.tcs, D.tcs),
    countersteer: asBoolean(o.countersteer, D.countersteer),
    shake: asBoolean(o.shake, D.shake),
    calmFlashes: asBoolean(o.calmFlashes, D.calmFlashes),
    showFps: asBoolean(o.showFps, D.showFps),
  };
}

/** Texte enregistré → données sûres, ou `null` si le texte est illisible ou vient d'une version plus récente. */
export function parseSave(text: string, version: number = SAVE.version, migrations = MIGRATIONS): SaveData | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(raw) || typeof raw.v !== 'number') return null;
  let data: Raw = raw;
  for (let v = raw.v; v !== version; v++) {
    const step = migrations[v];
    if (!step) return null;
    data = step(data);
  }
  if (!isObject(data.progress)) return null;
  return { progress: readProgress(data.progress), options: readOptions(data.options) };
}

export const formatSave = (d: SaveData): string => JSON.stringify({ v: SAVE.version, ...d });

/** Ce dont la sauvegarde a besoin d'un stockage : celui du navigateur, celui du portail, ou un faux pour les tests. */
export interface Vault {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/**
 * Sauvegarde automatique. Un stockage absent, plein ou interdit ne bloque jamais le jeu : la partie
 * continue en mémoire et `available` devient faux, pour prévenir le joueur.
 */
export class SaveStore {
  available = true;
  private readonly vault: () => Vault;

  constructor(vault: () => Vault) {
    this.vault = vault;
  }

  load(): Loaded {
    let text: string | null;
    try {
      text = this.vault().getItem(SAVE.key);
      // Un stockage qui se lit mais refuse d'écrire se découvre dès maintenant.
      if (text === null) this.vault().setItem(SAVE.key, formatSave(newSave()));
    } catch {
      this.available = false;
      return { data: newSave(), status: 'unavailable' };
    }
    if (text === null) return { data: newSave(), status: 'new' };
    const data = parseSave(text);
    if (data) return { data, status: 'loaded' };
    try {
      this.vault().setItem(SAVE.broken, text);
    } catch {
      this.available = false;
    }
    return { data: newSave(), status: 'broken' };
  }

  store(d: SaveData): boolean {
    try {
      this.vault().setItem(SAVE.key, formatSave(d));
      this.available = true;
    } catch {
      this.available = false;
    }
    return this.available;
  }
}
