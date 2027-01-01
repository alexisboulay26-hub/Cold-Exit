import type { Remembered, StreetMemory } from '../ai/memory';
import { MAX_ASSETS, type AssetId } from '../config/assets';
import type { Contract } from '../config/contracts';
import type { GateId, HideoutId } from '../config/places';
import { WALKERS } from '../config/people';
import { MEMORY } from '../config/police';
import { PRESSURE } from '../config/pressure';
import { POSTS, RELAYS, TARGETS, type CurbSpot, type RelayId } from '../config/targets';
import { CITY, ROAD_TYPES } from '../config/city';
import { TRAFFIC } from '../config/traffic';
import type { VehicleSpec } from '../config/vehicles';
import { wrapAngle } from '../core/math';
import { Rng } from '../core/rng';
import type { City } from '../world/city';
import { terrainHeight } from '../world/terrain';
import { roadPoint, sample, type RoadEdge, type RoadGraph, type RouteStep } from '../world/graph';
import { crewPath, type CrewPath } from './crew';
import type { CarCondition } from './damage';
import { effect, forceOf } from './pressure';
import { noAssets, type Pose, type RunSetup } from './run';

/** Point d'une rue décrite de nœud à nœud, quel que soit le sens interne de l'arête. */
export interface StreetSpot {
  edge: RoadEdge;
  s: number;
  /** Sens de circulation qui a le lieu à sa droite : 1 vers le nœud `b`, -1 vers le nœud `a`. */
  heading: 1 | -1;
}

export function streetSpot(g: RoadGraph, t: CurbSpot): StreetSpot {
  const edge = g.between(t.from, t.to);
  const forward = g.nodes[edge.a].key === t.from;
  const s = edge.length * (forward ? t.at : 1 - t.at);
  const right = (t.side === -1) === forward;
  return { edge, s, heading: right ? 1 : -1 };
}

/** Voiture en double file, juste à côté des places de stationnement : la voie est libre devant elle. */
export function doubleParked(g: RoadGraph, spot: StreetSpot, back = 0): Pose {
  const p = sample();
  const parking = ROAD_TYPES[spot.edge.type][spot.heading > 0 ? 'parkingRight' : 'parkingLeft'];
  g.at(spot.edge, spot.s - back * spot.heading, p);
  const tx = p.tx * spot.heading;
  const tz = p.tz * spot.heading;
  const off = spot.edge.half - parking - 1.25;
  return { x: p.x - tz * off, y: p.y + 0.03, z: p.z + tx * off, yaw: Math.atan2(tx, tz) };
}

/**
 * Rues à montrer au joueur : les plus mémorisées. À valeur égale, une rue de nom différent passe
 * devant, pour ne pas citer trois fois le même boulevard.
 */
export function mostRemembered(g: RoadGraph, memory: StreetMemory): Remembered[] {
  const left = memory.top(g.edges.length);
  const out: Remembered[] = [];
  const names = new Set<string>();
  while (out.length < MEMORY.shown && left.length) {
    const best = left[0].value;
    let i = left.findIndex((m) => best - m.value < 0.02 && !names.has(g.edges[m.edge].name));
    if (i < 0) i = 0;
    const [m] = left.splice(i, 1);
    names.add(g.edges[m.edge].name);
    out.push(m);
  }
  return out;
}

// --- préparation d'un contrat -----------------------------------------------------

/** Un endroit où attendre l'équipe. */
export interface Post {
  pose: Pose;
  wait: number;
  alarmLead: number;
  /** Devant la porte : la voiture se fait remarquer au départ. */
  witnesses: boolean;
  crew: CrewPath;
}

export interface HideoutOption {
  id: HideoutId;
  x: number;
  y: number;
  z: number;
  /** Trajet le plus court depuis la cible (m). */
  distance: number;
  watched: boolean;
  /** Passage privé le plus utile vers cette planque, pour le joker « Portail ouvert ». */
  gate: GateSpot;
}

export interface GateSpot {
  id: GateId;
  /** Milieu du passage. */
  x: number;
  z: number;
  /** Trajet de la cible à la planque en passant par là (m). */
  distance: number;
}

export interface RelaySpot {
  id: RelayId;
  pose: Pose;
}

/** Tout ce que l'écran de préparation montre, et tout ce qu'il faut pour lancer la fuite. */
export interface Briefing {
  contract: Contract;
  target: { x: number; y: number; z: number };
  posts: Post[];
  hideouts: HideoutOption[];
  relays: RelaySpot[];
}

export interface Choice {
  post: number;
  hideout: HideoutId;
  assets: AssetId[];
  relay: number;
}

interface Point {
  x: number;
  y: number;
  z: number;
}

/** Trajet le plus court : ses rues, puis où il commence et finit le long de la première et de la dernière. */
export interface ShortWay {
  steps: RouteStep[];
  from: number;
  to: number;
  length: number;
}

/** Trajet le plus court entre deux points de la carte, portails fermés sauf `gate`, préféré à longueur presque égale. */
export function shortWay(g: RoadGraph, city: City, from: Point, to: Point, gate: GateId | null = null): ShortWay {
  const a = g.nearest(from.x, from.y, from.z, roadPoint());
  const b = g.nearest(to.x, to.y, to.z, roadPoint());
  const open = new Set(city.gates.filter((o) => o.id === gate).map((o) => o.edge));
  const r = g.route(a.edge, a.s, b.edge, b.s, { weight: (e) => (e.closed ? Infinity : open.has(e.id) ? POSTS.gateCost : e.gate ? Infinity : 1) });
  return { steps: r?.steps ?? [], from: a.s, to: b.s, length: r?.length ?? Infinity };
}

/** Distance par la route de chaque carrefour à un lieu, portails fermés (m). */
function reach(g: RoadGraph, p: Point): Float64Array {
  const at = g.nearest(p.x, p.y, p.z, roadPoint());
  return g.distances(at.edge, at.s, (e) => (e.gate || e.closed ? Infinity : 1));
}

/** Passage privé par lequel le trajet de la cible à la planque est le plus court. */
function bestGate(g: RoadGraph, city: City, fromTarget: Float64Array, fromHideout: Float64Array): GateSpot {
  const mid = sample();
  let best: GateSpot | null = null;
  for (const gate of city.gates) {
    const e = g.edges[gate.edge];
    if (e.closed) continue;
    const distance = e.length + Math.min(fromTarget[e.a] + fromHideout[e.b], fromTarget[e.b] + fromHideout[e.a]);
    if (best && distance >= best.distance) continue;
    g.at(e, e.length / 2, mid);
    best = { id: gate.id, x: mid.x, z: mid.z, distance };
  }
  if (!best) throw new Error('la ville n’a aucun passage privé');
  return best;
}

/**
 * Trois planques tirées au sort parmi celles que la route permet d'atteindre : ni trop près, ni trop loin,
 * et dans des directions différentes. Même tirage à chaque affichage du contrat.
 */
export function drawHideouts(g: RoadGraph, city: City, target: Point, away: Float64Array, seed: string): HideoutId[] {
  const H = POSTS.hideouts;
  const rng = new Rng(`hideouts-${seed}`);
  const all = city.hideouts.map((h) => {
    const e = g.edges[h.edge];
    const far = e.closed ? Infinity : Math.min(away[e.a] + h.s, away[e.b] + e.length - h.s);
    return { id: h.id, far, angle: Math.atan2(h.z - target.z, h.x - target.x), rank: rng.next() };
  });
  // De la plus tentante à la moins bonne : dans la fourchette d'abord, puis la moins loin en dehors.
  const miss = (far: number): number => Math.max(0, H.near - far, far - H.far);
  const left = all.filter((h) => Number.isFinite(h.far)).sort((a, b) => miss(a.far) - miss(b.far) || a.rank - b.rank);
  const out: typeof left = [];
  for (let apart: number = H.apart; out.length < H.count && left.length > 0; apart -= H.apart / 4) {
    for (let i = 0; i < left.length && out.length < H.count; i++) {
      const h = left[i];
      if (apart > 0 && (miss(h.far) > 0 || out.some((o) => Math.abs(wrapAngle(o.angle - h.angle)) < apart))) continue;
      out.push(h);
      left.splice(i--, 1);
    }
  }
  return out.map((h) => h.id);
}

/** Cachettes de la voiture relais : trois au plus, à portée de la cible mais jamais à côté. */
export function relaySpots(g: RoadGraph, target: { x: number; z: number }): RelaySpot[] {
  const p = sample();
  return RELAYS.filter((r) => !g.between(r.from, r.to).closed).map((r) => {
    const { edge, s } = streetSpot(g, { ...r, side: -1 });
    const forward = g.nodes[edge.a].key === r.from;
    g.at(edge, s, p);
    const dir = forward ? 1 : -1;
    const x = p.x + p.tz * dir * r.off;
    const z = p.z - p.tx * dir * r.off;
    return { id: r.id, pose: { x, y: Math.max(p.y, terrainHeight(x, z) + CITY.curb) + 0.05, z, yaw: Math.atan2(p.tx * dir, p.tz * dir) }, far: Math.hypot(x - target.x, z - target.z) };
  })
    .filter((r) => r.far > POSTS.relayMin)
    .sort((a, b) => a.far - b.far)
    .slice(0, 3)
    .map(({ id, pose }) => ({ id, pose }));
}

export function brief(g: RoadGraph, city: City, contract: Contract, watched: readonly HideoutId[]): Briefing {
  const def = TARGETS[contract.target];
  const target = city.targets.find((o) => o.id === contract.target);
  if (!target) throw new Error(`lieu inconnu : ${contract.target}`);
  const posts = [def, ...def.posts].map((spot, i): Post => {
    const at = streetSpot(g, spot);
    const pose = doubleParked(g, at, i === 0 ? POSTS.setBack : 0);
    return { pose, wait: POSTS.wait[i], alarmLead: POSTS.alarmLead[i], witnesses: i === 0, crew: crewPath(g, at, pose, i === 0 ? target : null) };
  });
  const away = reach(g, target);
  const ids = contract.story >= 0 && def.hideouts ? def.hideouts : drawHideouts(g, city, target, away, contract.id);
  const hideouts = ids.map((id): HideoutOption => {
    const h = city.hideouts.find((o) => o.id === id);
    if (!h) throw new Error(`planque inconnue : ${id}`);
    return { id, x: h.x, y: h.y, z: h.z, distance: shortWay(g, city, target, h).length, watched: watched.includes(id), gate: bestGate(g, city, away, reach(g, h)) };
  });
  // La plus proche d'abord ; une planque surveillée n'est jamais proposée par défaut.
  hideouts.sort((a, b) => a.distance - b.distance);
  return { contract, target, posts, hideouts, relays: relaySpots(g, target) };
}

export const defaultChoice = (b: Briefing): Choice => ({ post: 0, hideout: (b.hideouts.find((h) => !h.watched) ?? b.hideouts[0]).id, assets: [], relay: 0 });

export const chosenHideout = (b: Briefing, choice: Choice): HideoutOption => b.hideouts.find((h) => h.id === choice.hideout) ?? b.hideouts[0];

/** Un passage privé mène-t-il à cette planque sans trop allonger le trajet ? */
export const gateServes = (h: HideoutOption): boolean => h.gate.distance <= h.distance * POSTS.gateDetour;

/** Nombre de jokers permis pour ce contrat. */
export const assetLimit = (c: Contract, slots: number = MAX_ASSETS): number => (c.rule === 'lone' ? 1 : slots);

/** Assemble la fuite à partir des choix du joueur. */
export function planRun(
  b: Briefing, choice: Choice,
  car: { spec: VehicleSpec; condition: CarCondition },
  police: { memory: StreetMemory; watched: readonly HideoutId[]; pressure: number },
  seed: string,
  crowd: { traffic: number; people: number } = { traffic: TRAFFIC.max, people: WALKERS.max },
): RunSetup {
  const { contract: c } = b;
  const post = b.posts[choice.post];
  const has = (id: AssetId): boolean => choice.assets.includes(id);
  return {
    ...car,
    start: post.pose,
    target: b.target,
    hideout: choice.hideout,
    watched: police.watched,
    level: c.level,
    ramp: c.ramp * effect('ramp', police.pressure),
    skill: Math.min(PRESSURE.skillMax, c.skill + effect('skill', police.pressure)),
    force: forceOf(police.pressure),
    night: c.time === 'night',
    lights: c.time !== 'day' || c.rain,
    rain: c.rain,
    wait: post.wait,
    alarmLead: post.alarmLead,
    witnesses: post.witnesses,
    assets: {
      ...noAssets(),
      scanner: has('scanner'),
      gate: has('gate') && gateServes(chosenHideout(b, choice)) ? chosenHideout(b, choice).gate.id : null,
      fakeAlert: has('decoy'),
      falsePlates: has('plates'),
      relay: has('relay') ? b.relays[choice.relay].pose : null,
    },
    crew: post.crew,
    loot: TARGETS[c.target].loot,
    ...crowd,
    patrols: Math.round(effect('patrols', police.pressure)),
    seed,
    memory: police.memory,
  };
}
