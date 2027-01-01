import { PATROL } from '../config/patrol';
import { ALERT, DISPATCH, MEMORY, PERCEPTION, POLICE_THINK, ROADBLOCK, SEARCH, SPAWN, TACTICS, UNIT } from '../config/police';
import { TRAFFIC } from '../config/traffic';
import { POLICE_CARS, type VehicleSpec } from '../config/vehicles';
import { Emitter } from '../core/events';
import { clamp01, wrapAngle } from '../core/math';
import type { Rng } from '../core/rng';
import { Vehicle } from '../physics/vehicle';
import type { PhysicsWorld } from '../physics/world';
import { roadPoint, sample, type RoadEdge, type RoadGraph } from '../world/graph';
import { ArrestGauge } from './arrest';
import type { Mover } from './driver';
import type { StreetMemory } from './memory';
import { Offences, type Offence } from './offences';
import { inSight, sightRange, type Visibility } from './perception';
import { Prediction } from './prediction';
import { layoutBlock, onSpikes, roadblockScore, type Spikes } from './roadblock';
import { SearchZone } from './searchZone';
import { PoliceUnit, type Contact, type UnitState, type UnitWorld } from './unit';

/** Situation d'ensemble : avant l'alarme, recherche, poursuite, joueur semé. */
export type PoliceMode = 'idle' | 'search' | 'pursuit' | 'lost';

export type RadioCode = 'alarm' | 'witness' | 'spotted' | 'again' | 'lostSight' | 'level2' | 'level3' | 'roadblock' | 'escaped' | 'heard' | 'delayed' | 'stolen' | Offence | 'joined';
export type Compass = 'north' | 'south' | 'east' | 'west';

export interface RadioMessage {
  code: RadioCode;
  /** Rue concernée, vide si aucune. */
  street: string;
  heading: Compass | null;
}

export interface PoliceEvents {
  mode: { mode: PoliceMode; from: PoliceMode };
  level: { level: number };
  radio: RadioMessage;
  /** Le joueur a pris un segment sous les yeux de la police. */
  learned: { edge: number };
  /** Une unité vient d'entrer en scène, loin et hors de vue. */
  deployed: { unit: number; x: number; y: number; z: number; yaw: number; distance: number };
  /** Une patrouille ordinaire vient de voir une infraction : l'unité `unit` prend la place de sa voiture `car`. */
  joined: { unit: number; car: object; offence: Offence };
}

/** Moyens de la police pour ce contrat : des nombres, puis des facteurs autour de 1. */
export interface Force {
  /** Unités en plus à chaque niveau d'alerte, et poursuivants directs en plus. */
  units: number;
  chasers: number;
  /** Niveau d'alerte où arrivent les barrages et les contacts coordonnés. */
  toughFrom: number;
  /** Couple des moteurs et adhérence des pneus de ses voitures. */
  power: number;
  grip: number;
  /** Portée de vue. */
  sight: number;
  /** Temps à passer hors de vue, vitesse de la zone de recherche, durée d'une arrestation. */
  hidden: number;
  growth: number;
  arrest: number;
  /** Répit entre deux barrages, et entre deux contacts coordonnés. */
  blocks: number;
  rams: number;
}

/** Voiture de police préparée pour ce contrat. */
export const prepared = (spec: VehicleSpec, { power, grip }: Pick<Force, 'power' | 'grip'>): VehicleSpec => ({
  ...spec,
  engine: { ...spec.engine, torque: spec.engine.torque.map(([rpm, nm]) => [rpm, nm * power] as const) },
  tires: { ...spec.tires, gripFront: spec.tires.gripFront * grip, gripRear: spec.tires.gripRear * grip },
});

/** Ce dont la police a besoin du monde. */
export interface PoliceGround {
  readonly graph: RoadGraph;
  readonly physics: PhysicsWorld;
  readonly parked: { clear(x: number, z: number, radius: number): void };
  passable(e: RoadEdge): boolean;
}

export interface Block {
  edge: number;
  s: number;
  /** Sens d'arrivée attendu du joueur sur la rue. */
  dir: number;
  x: number;
  y: number;
  z: number;
  units: PoliceUnit[];
  spikes: Spikes;
  /** Milieu du passage laissé libre. */
  gapX: number;
  gapZ: number;
  age: number;
}

interface Spot {
  edge: number;
  s: number;
  score: number;
}

/** Points vérifiés sur une voiture : le centre et les quatre coins (part de la demi-longueur, de la demi-largeur). */
const OUTLINE: readonly (readonly [number, number])[] = [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]];

const s0 = sample();
const aheadTmp = { edge: 0, s: 0, dir: 1 };

const compass = (vx: number, vz: number): Compass | null => {
  if (Math.hypot(vx, vz) < 2) return null;
  return Math.abs(vx) > Math.abs(vz) ? (vx > 0 ? 'east' : 'west') : vz > 0 ? 'south' : 'north';
};

/**
 * Le central. Il ne connaît que la dernière observation des unités (`contact`) et la mémoire des rues.
 * La position réelle du joueur ne sert qu'à deux choses : vérifier ce que voit chaque unité, et interdire
 * toute apparition proche ou visible.
 */
export class Police implements UnitWorld {
  readonly graph: RoadGraph;
  readonly physics: PhysicsWorld;
  readonly events = new Emitter<PoliceEvents>();
  readonly units: PoliceUnit[] = [];
  readonly blocks: Block[] = [];
  readonly zone = new SearchZone();
  readonly gauge = new ArrestGauge();
  readonly memory: StreetMemory;
  readonly prediction: Prediction;
  readonly contact: Contact = { x: 0, y: 0, z: 0, vx: 0, vz: 0, yaw: 0, edge: 0, s: 0, dir: 0, age: 0, known: false };
  readonly visibility: Visibility = { night: false, rain: false, headlights: true, disguised: false, notice: 1 };
  /** Fausses plaques : la vue de la police baisse pendant la recherche seulement. */
  falsePlates = false;
  /** Retard imposé aux renforts après chaque montée d'alerte (s). */
  reinforceDelay = 0;
  mode: PoliceMode = 'idle';
  level = 1;
  /** Poursuite cumulée (s). */
  pursuitTime = 0;
  /** Poursuite cumulée depuis l'alarme (s) : fatigue des équipages. Jamais remise à zéro en cours de fuite. */
  chased = 0;
  /** Accélère la montée d'alerte de certains contrats. */
  ramp = 1;
  /** Adresse des équipages au début du contrat (1 : normale). */
  baseSkill = 1;
  /** Quelqu'un devant le lieu du braquage peut voir partir la voiture. */
  witnesses = true;
  /** Le joueur est vu en ce moment par au moins une unité. */
  seen = false;
  /** Infractions du joueur : la seule chose qui fait réagir un équipage qui ne le cherche pas. */
  readonly offences = new Offences();
  /** Écarte la circulation d'un lieu (rayon vidé, rayon à libérer). `false` : la place est prise. */
  vacate: (x: number, z: number, radius: number, must: number) => boolean = () => true;
  /** Barrage en préparation : connu du scanner avant l'annonce. */
  planned: { edge: number; x: number; z: number; wait: number } | null = null;

  private readonly force: Force;
  private readonly ground: PoliceGround;
  private readonly player: Vehicle;
  private readonly playerMover: Mover;
  private readonly rng: Rng;
  private readonly playerRoad = roadPoint();
  /** Heure de la dernière visite de chaque carrefour pendant la recherche. */
  private readonly visited: Float32Array;
  private readonly spots: Spot[] = [];
  private readonly taken = new Set<number>();
  private step = 0;
  private time = 0;
  private orderIn = 0;
  private blockIn = 0;
  private fillIn = 0;
  private fillWait = 0;
  /** Délai avant le prochain appel d'un témoin (s), et temps écoulé depuis l'alarme (s). */
  private witnessIn = Infinity;
  private sinceAlarm = 0;
  /** Une unité a vu la voiture au moins une fois depuis l'alarme. */
  private met = false;
  /** Patrouilles ordinaires entrées dans la poursuite, en plus des unités du niveau. */
  private joined = 0;
  /** Infraction qui vient de trahir le joueur, dite à la radio. */
  private cause: Offence | null = null;

  constructor(ground: PoliceGround, player: Vehicle, playerMover: Mover, memory: StreetMemory, rng: Rng, force: Force) {
    this.ground = ground;
    this.graph = ground.graph;
    this.physics = ground.physics;
    this.player = player;
    this.playerMover = playerMover;
    this.memory = memory;
    this.rng = rng;
    this.force = force;
    this.zone.needed = SEARCH.hiddenTime * force.hidden;
    this.zone.growth = SEARCH.growth * force.growth;
    this.gauge.pace = force.arrest;
    this.prediction = new Prediction(ground.graph);
    this.visited = new Float32Array(ground.graph.nodes.length);
    const total = Math.min(ALERT.most, ALERT.units[ALERT.units.length - 1] + force.units);
    const [patrol, interceptor] = [prepared(POLICE_CARS.patrol, force), prepared(POLICE_CARS.interceptor, force)];
    for (let i = 0; i < total; i++) {
      const car = new Vehicle(ground.physics, i < ALERT.units[1] ? patrol : interceptor, SPAWN.depot + i * 10, 0, SPAWN.depot, 0);
      const unit = new PoliceUnit(i, car, this);
      unit.retire();
      this.units.push(unit);
    }
  }

  /** Adresse du moment : de meilleurs pneus permettent d'aller plus vite, et elle baisse au bout d'une longue poursuite. */
  get skill(): number {
    const { from, full, loss } = TACTICS.tired;
    return this.baseSkill * this.force.grip * (1 - loss * clamp01((this.chased - from) / (full - from)));
  }

  /** Unités à engager au niveau d'alerte courant. */
  private get wanted(): number {
    return Math.min(this.units.length, ALERT.units[this.level - 1] + this.force.units);
  }

  get wet(): boolean {
    return this.physics.wet;
  }

  passable = (e: RoadEdge): boolean => this.ground.passable(e);

  /** Temps à passer encore hors de vue pour semer la police (s), une fois sorti de la zone. */
  get hideLeft(): number {
    const seen = this.zone.needed - this.zone.hidden;
    return Math.max(0, this.met ? seen : Math.max(seen, SEARCH.firstFor - this.sinceAlarm));
  }

  get hotTime(): number {
    return SEARCH.hotTime * Math.max(0, 1 - TACTICS.easyQuit * Math.max(0, 1 - this.skill));
  }

  get activeCount(): number {
    let n = 0;
    for (const u of this.units) if (u.active) n++;
    return n;
  }

  // --- début de contrat -------------------------------------------------------

  /** Prépare la police autour de la cible : patrouilles hors de vue, planques surveillées. */
  begin(target: { x: number; y: number; z: number }, level: number, watched: readonly { x: number; y: number; z: number; edge: number; s: number }[]): void {
    this.level = level;
    const c = this.contact;
    this.graph.nearest(target.x, target.y, target.z, this.playerRoad);
    Object.assign(c, { x: target.x, y: target.y, z: target.z, vx: 0, vz: 0, yaw: 0, edge: this.playerRoad.edge, s: this.playerRoad.s, dir: 0, age: 0, known: true });
    this.prediction.update(c.edge, c.s, 0, this.passable);
    const count = this.wanted;
    // Les unités en plus sont des voitures d'interception : elles viennent de la fin de la liste.
    const base = ALERT.units[level - 1];
    const crew = this.units.map((_, i) => this.units[i < base || i >= count ? i : this.units.length - 1 - (i - base)]);
    let used = 0;
    for (const w of watched) if (used < count && this.placeWatcher(crew[used], w)) used++;
    const rest = count - used;
    const byMemory = Math.floor(rest * MEMORY.patrolShare);
    const max = this.bestRoute(SPAWN.patrolMin, SPAWN.patrolMax);
    // Directions déjà couvertes : les patrouilles arrivent de côtés différents.
    const covered: number[] = [];
    for (let i = 0; i < rest; i++) {
      const memory = i < byMemory;
      const spot = this.findSpot(SPAWN.patrolMin, SPAWN.patrolMax, (e, x, z) => {
        const a = Math.atan2(x - c.x, z - c.z);
        let apart = Math.PI;
        for (const o of covered) apart = Math.min(apart, Math.abs(wrapAngle(a - o)));
        return roadblockScore(this.prediction.edges[e.id] / max, memory ? this.memory.values[e.id] : 0, this.rng.next()) + (covered.length ? (apart / Math.PI) * SPAWN.spread : 0);
      });
      if (spot) {
        this.graph.at(this.graph.edges[spot.edge], spot.s, s0);
        covered.push(Math.atan2(s0.x - c.x, s0.z - c.z));
      }
      const unit = crew[used + i];
      if (spot) this.deploy(unit, spot, 'patrol', 0);
      unit.holding = true;
    }
  }

  /** L'alarme sonne : le central connaît le lieu du braquage, pas la direction de fuite. */
  alarm(): void {
    if (this.mode !== 'idle') return;
    const c = this.contact;
    this.setMode('search');
    this.zone.start(c.x, c.z);
    let slot = 0;
    for (const u of this.units) {
      if (!u.active || u.watcher) continue;
      u.holding = false;
      u.slot = slot++;
      u.state.go('alert');
      u.sendTo(c.edge, c.s);
    }
    this.witnessIn = PERCEPTION.witnessDelay;
    this.sinceAlarm = 0;
    this.say('alarm', c.edge);
  }

  /**
   * Appels au central, avant tout contact : d'abord un témoin sur les lieux, s'il voit encore la voiture,
   * puis des riverains si elle file dans les rues. Rouler calmement les évite.
   */
  private witness(): void {
    if (this.mode !== 'search' || this.sinceAlarm > PERCEPTION.callUntil) {
      this.witnessIn = Infinity;
      return;
    }
    const first = this.sinceAlarm < PERCEPTION.witnessDelay + 0.5;
    const c = this.contact;
    const { pos, vel } = this.player;
    // Passé le délai, le premier excès de vitesse déclenche l'appel.
    if (!first && Math.hypot(vel.x, vel.z) < PERCEPTION.callSpeed) return;
    this.witnessIn = PERCEPTION.callEvery;
    if (first && (!this.witnesses || Math.hypot(pos.x - c.x, pos.z - c.z) > PERCEPTION.witnessRange)) return;
    this.locatePlayer();
    this.zone.start(c.x, c.z, 0);
    this.orderIn = 0;
    if (!first) this.sendAhead();
    this.say('witness', c.edge, compass(vel.x, vel.z));
  }

  /** La patrouille la moins utile, loin et hors de vue du joueur, est remplacée par une autre qui vient à sa rencontre. */
  private sendAhead(): void {
    const c = this.contact;
    const u = this.idlest();
    if (!u) return;
    this.prediction.update(c.edge, c.s, c.dir, this.passable);
    const spot = this.usefulSpot();
    if (spot) this.deploy(u, spot, 'alert', DISPATCH.arrivalSpeed);
  }

  /** Recopie la position observée du joueur dans la dernière observation, avec sa rue et son sens. */
  private locatePlayer(): void {
    const c = this.contact;
    const { pos, vel, yaw, speed } = this.player;
    c.x = pos.x;
    c.y = pos.y;
    c.z = pos.z;
    c.vx = vel.x;
    c.vz = vel.z;
    c.yaw = yaw;
    c.age = 0;
    const r = this.graph.nearest(pos.x, pos.y, pos.z, this.playerRoad);
    if (r.edge < 0) return;
    this.graph.at(this.graph.edges[r.edge], r.s, s0);
    const along = Math.abs(speed) > DISPATCH.moving ? vel.x * s0.tx + vel.z * s0.tz : Math.sin(yaw) * s0.tx + Math.cos(yaw) * s0.tz;
    c.edge = r.edge;
    c.s = r.s;
    c.dir = along >= 0 ? 1 : -1;
    c.known = true;
  }

  private placeWatcher(u: PoliceUnit, w: { x: number; y: number; z: number; edge: number; s: number }): boolean {
    const e = this.graph.edges[w.edge];
    for (const d of DISPATCH.watch.places) {
      const s = w.s + d;
      if (s < DISPATCH.watch.edge || s > e.length - DISPATCH.watch.edge) continue;
      if (!this.deploy(u, { edge: e.id, s, score: 0 }, 'patrol', 0, w)) continue;
      u.watcher = true;
      return true;
    }
    return false;
  }

  // --- boucle -----------------------------------------------------------------

  /** Avant le pas physique : perception, décisions, puis commandes de chaque voiture. */
  update(dt: number, movers: readonly Mover[]): void {
    if (this.mode === 'idle') {
      for (const u of this.units) if (u.active) u.driver.stop();
      return;
    }
    this.step++;
    this.time += dt;
    const n = POLICE_THINK.slices;
    for (const u of this.units) {
      if (!u.active || (this.step + u.id) % n !== 0) continue;
      u.think(dt * n);
      const sight = this.inView(u.car.pos, u.car.yaw + u.gaze);
      if (this.knows(u)) {
        u.watch.reset();
        u.sees = sight;
      } else {
        u.sees = u.watch.update(sight, this.offences.current, dt * n);
        if (u.sees) this.cause = this.offences.current;
      }
    }
    this.observe(dt);
    this.situation(dt);
    this.orderIn -= dt;
    if (this.orderIn <= 0) {
      this.orderIn = TACTICS.orderEvery;
      this.give();
    }
    const { pos } = this.player;
    for (const u of this.units) {
      if (!u.active) continue;
      const d = Math.hypot(u.car.pos.x - pos.x, u.car.pos.z - pos.z);
      const far = d > POLICE_THINK.nearSteering;
      if (far && (this.step + u.id) % POLICE_THINK.farEvery !== 0) continue;
      u.steer(far ? dt * POLICE_THINK.farEvery : dt, this.player, movers, this.playerMover);
    }
  }

  preStep(dt: number): void {
    for (const u of this.units) if (u.active) u.car.preStep(dt);
  }

  postStep(dt: number): void {
    for (const u of this.units) if (u.active) u.car.postStep(dt);
  }

  // --- perception ---------------------------------------------------------------

  /**
   * L'équipage connaît-il la voiture recherchée ? Oui s'il est lancé à ses trousses, gyrophare allumé, ou s'il surveille
   * une planque. Une fois le joueur semé, chacun retourne en patrouille et ne réagit plus qu'à une infraction.
   */
  knows(u: PoliceUnit): boolean {
    return this.mode !== 'lost' || u.watcher || u.state.is('alert', 'pursuit');
  }

  /** Voit-on le joueur depuis une voiture de police placée là ? Portée, cône, puis trois rayons vers sa voiture. */
  inView(pos: { x: number; y: number; z: number }, gaze: number): boolean {
    const p = this.player;
    if (!inSight(pos.x, pos.z, gaze, p.pos.x, p.pos.z, sightRange(this.visibility))) return false;
    const y = pos.y + PERCEPTION.eye;
    const ty = p.pos.y + PERCEPTION.target;
    if (this.physics.lineOfSight(pos.x, y, pos.z, p.pos.x, ty, p.pos.z)) return true;
    const h = p.spec.length * 0.42;
    const sin = Math.sin(p.yaw) * h;
    const cos = Math.cos(p.yaw) * h;
    return (
      this.physics.lineOfSight(pos.x, y, pos.z, p.pos.x + sin, ty, p.pos.z + cos) ||
      this.physics.lineOfSight(pos.x, y, pos.z, p.pos.x - sin, ty, p.pos.z - cos)
    );
  }

  /** Met à jour la dernière observation partagée, et la mémoire des rues. */
  private observe(dt: number): void {
    const c = this.contact;
    this.seen = false;
    for (const u of this.units) if (u.active && u.sees) this.seen = true;
    if (!this.seen) {
      c.age += dt;
      return;
    }
    // La rue ne se recalcule qu'à 10 Hz, la position à chaque pas.
    if (this.step % POLICE_THINK.slices !== 0) {
      const { pos, vel, yaw } = this.player;
      c.x = pos.x;
      c.y = pos.y;
      c.z = pos.z;
      c.vx = vel.x;
      c.vz = vel.z;
      c.yaw = yaw;
      c.age = 0;
      return;
    }
    this.locatePlayer();
    const r = this.playerRoad;
    if (r.edge < 0) return;
    const e = this.graph.edges[r.edge];
    // Un segment compte quand le joueur s'y engage vraiment, pas quand il traverse un carrefour.
    if (this.mode === 'pursuit' && Math.min(r.s, e.length - r.s) > Math.min(DISPATCH.learn.inside, e.length * DISPATCH.learn.share) && Math.abs(r.d) < e.half + DISPATCH.learn.side && this.memory.witness(e.id)) {
      this.events.emit('learned', { edge: e.id });
    }
  }

  /** Bruit violent : l'unité la plus proche va voir, sans connaître la position du joueur. */
  hear(x: number, y: number, z: number): void {
    if (this.mode !== 'search' && this.mode !== 'lost') return;
    let best: PoliceUnit | null = null;
    let near: number = PERCEPTION.hearing;
    for (const u of this.units) {
      if (!u.active || u.sees || u.state.is('roadblock')) continue;
      const d = Math.hypot(u.car.pos.x - x, u.car.pos.z - z);
      if (d < near) {
        near = d;
        best = u;
      }
    }
    if (!best) return;
    const r = this.graph.nearest(x, y, z, roadPoint());
    if (r.edge < 0) return;
    if (best.state.is('return', 'patrol')) best.state.go('alert');
    best.holding = false;
    best.watcher = false;
    best.sendTo(r.edge, r.s);
    this.say('heard', r.edge);
  }

  // --- situation d'ensemble -----------------------------------------------------

  private setMode(mode: PoliceMode): void {
    if (mode === this.mode) return;
    const from = this.mode;
    this.mode = mode;
    this.orderIn = 0;
    this.events.emit('mode', { mode, from });
  }

  private say(code: RadioCode, edge = -1, heading: Compass | null = null): void {
    this.events.emit('radio', { code, street: edge >= 0 ? this.graph.edges[edge].name : '', heading });
  }

  private situation(dt: number): void {
    const c = this.contact;
    this.fillWait = Math.max(0, this.fillWait - dt);
    this.sinceAlarm += dt;
    this.witnessIn -= dt;
    if (this.witnessIn <= 0) this.witness();
    this.visibility.disguised = this.falsePlates && this.mode === 'search';
    if (this.seen && this.mode !== 'pursuit') {
      const code = this.cause ?? (this.mode === 'lost' ? 'again' : 'spotted');
      this.cause = null;
      this.met = true;
      this.witnessIn = Infinity;
      this.zone.stop();
      this.setMode('pursuit');
      for (const u of this.units) {
        if (!u.active || u.state.is('roadblock')) continue;
        u.watcher = false;
        u.state.go('pursuit');
      }
      this.say(code, c.edge, compass(c.vx, c.vz));
    } else if (this.mode === 'pursuit') {
      this.pursuitTime += dt;
      this.chased += dt;
      if (c.age > ALERT.grace) {
        this.setMode('search');
        this.zone.start(c.x, c.z, c.age);
        this.visited.fill(-1e6);
        for (const u of this.units) if (u.active) u.state.go('search');
        this.say('lostSight', c.edge, compass(c.vx, c.vz));
      }
    } else if (this.mode === 'search') {
      const { pos } = this.player;
      const result = this.zone.update(dt, pos.x, pos.z);
      if (result === 'abandoned' || (result === 'escaped' && this.hideLeft <= 0)) {
        this.zone.stop();
        this.setMode('lost');
        this.joined = 0;
        this.planned = null;
        this.dismissBlocks();
        for (const u of this.units) {
          if (!u.active) continue;
          u.state.go('return');
          u.goalNode = -1;
          u.goalEdge = -1;
        }
        this.say('escaped');
        this.relax();
      }
    }
    // Montée d'alerte.
    if (this.level < 3 && this.pursuitTime * this.ramp >= ALERT.level3After) this.raise(3);
    else if (this.level < 2 && this.pursuitTime * this.ramp >= ALERT.level2After) this.raise(2);
  }

  private raise(level: number): void {
    if (level <= this.level) return;
    this.level = level;
    this.blockIn = 0;
    this.fillIn = 0;
    this.fillWait = this.reinforceDelay;
    this.events.emit('level', { level });
    this.say(level === 3 ? 'level3' : 'level2');
    if (this.reinforceDelay > 0) this.say('delayed');
  }

  /** Police semée : l'alerte retombe d'un niveau, et une partie des renforts rentre. */
  private relax(): void {
    if (this.level <= 1) return;
    this.level--;
    this.pursuitTime = this.level === 2 ? ALERT.level2After / this.ramp : 0;
    this.events.emit('level', { level: this.level });
  }

  /** Changement de voiture hors de vue : l'alerte retombe au niveau 1, les renforts se dispersent. */
  calm(edge: number): void {
    this.level = 1;
    this.pursuitTime = 0;
    this.planned = null;
    this.dismissBlocks();
    this.events.emit('level', { level: 1 });
    this.say('stolen', edge);
  }

  // --- patrouilles ordinaires ------------------------------------------------------

  /**
   * Une patrouille ordinaire vient de voir une infraction : elle se lance à la poursuite du joueur, de l'endroit exact où elle
   * est. Renvoie son unité, ou `null` si la poursuite compte déjà assez de monde.
   */
  join(from: Mover, offence: Offence): PoliceUnit | null {
    if (this.mode === 'idle' || this.joined >= PATROL.join) return null;
    const patrol = (u: PoliceUnit): boolean => u.car.spec.id === 'patrol' && !u.state.is('roadblock');
    const u = this.units.find((o) => o.car.spec.id === 'patrol' && !o.active) ?? this.idlest(patrol);
    if (!u) return null;
    const { pos, vel, yaw } = from;
    u.deploy(pos.x, pos.y, pos.z, yaw, Math.max(0, vel.x * Math.sin(yaw) + vel.z * Math.cos(yaw)), 'pursuit');
    u.sees = true;
    this.joined++;
    this.events.emit('joined', { unit: u.id, car: from, offence });
    if (this.mode === 'pursuit') {
      const r = this.graph.nearest(pos.x, pos.y, pos.z, roadPoint());
      this.say('joined', r.edge);
    } else this.cause = offence;
    return u;
  }

  /** Une patrouille qui ne peut pas poursuivre signale l'infraction : le central envoie ses unités sur place. */
  tip(offence: Offence): void {
    if (this.mode !== 'lost' && this.mode !== 'search') return;
    this.locatePlayer();
    const c = this.contact;
    this.zone.start(c.x, c.z, 0);
    this.visited.fill(-1e6);
    this.setMode('search');
    let slot = 0;
    for (const u of this.units) {
      if (!u.active || u.watcher || u.state.is('roadblock', 'pursuit')) continue;
      u.slot = slot++;
      if (u.state.is('return', 'patrol')) u.state.go('alert');
      u.sendTo(c.edge, c.s);
    }
    this.orderIn = 0;
    this.say(offence, c.edge, compass(c.vx, c.vz));
  }

  /** Choc violent entre le joueur et une voiture de police. */
  violent(): void {
    if (this.level < 2 && this.mode !== 'idle') this.raise(2);
  }

  // --- ordres ---------------------------------------------------------------------

  private give(): void {
    const c = this.contact;
    this.prediction.update(c.edge, c.s, c.dir, this.passable);
    this.manageBlocks();
    this.fill();
    if (this.mode === 'pursuit') this.orderPursuit();
    else if (this.mode === 'search') this.orderSearch();
    else this.orderPatrol();
    this.relocate();
  }

  /** Distance d'une unité au dernier contact (m). */
  private toContact(u: PoliceUnit): number {
    return Math.hypot(u.car.pos.x - this.contact.x, u.car.pos.z - this.contact.z);
  }

  private orderPursuit(): void {
    const c = this.contact;
    this.taken.clear();
    const list = this.units.filter((u) => u.active && !u.state.is('roadblock'));
    // Les plus proches poursuivent ; un léger avantage évite les changements incessants.
    const rank = (u: PoliceUnit): number => this.toContact(u) - (u.role === 'chaser' ? DISPATCH.chaserBias : 0);
    list.sort((a, b) => rank(a) - rank(b));
    const speed = Math.hypot(c.vx, c.vz);
    const near = TACTICS.chasers[this.level - 1] + this.force.chasers;
    list.forEach((u, i) => {
      u.state.go('pursuit');
      u.slot = i;
      if (i < near) {
        u.role = 'chaser';
        u.holding = false;
        // Le second poursuivant vise plus loin devant : jamais le même point que le premier.
        this.prediction.ahead(c.edge, c.s, c.dir, speed * DISPATCH.chase.time[i] + DISPATCH.chase.extra[i], aheadTmp);
        u.sendTo(aheadTmp.edge, aheadTmp.s);
        return;
      }
      const role = (i - near) % 2 === 0 ? 'interceptor' : 'blocker';
      const keep = u.goalNode >= 0 && u.role === role && this.useful(u.goalNode, role) && !this.taken.has(u.goalNode);
      const node = keep ? u.goalNode : role === 'interceptor' ? this.interceptNode(u, speed) : this.blockNode(u);
      u.role = role;
      if (node < 0) {
        this.prediction.ahead(c.edge, c.s, c.dir, DISPATCH.spare.from + i * DISPATCH.spare.step, aheadTmp);
        u.sendTo(aheadTmp.edge, aheadTmp.s);
        u.holding = false;
        return;
      }
      this.taken.add(node);
      if (node !== u.goalNode) u.sendToNode(node);
      else if (u.arrived) u.holding = true;
    });
    this.ram(list);
  }

  /** Un seul contact à la fois, donné par l'unité la mieux placée. */
  private ram(list: readonly PoliceUnit[]): void {
    if (this.level < this.force.toughFrom || Math.hypot(this.contact.vx, this.contact.vz) < TACTICS.ramSpeed) return;
    for (const u of list) if (u.ramming > 0) return;
    for (const u of list) {
      if (u.role !== 'chaser' || !u.sees || u.ramWait > 0 || this.toContact(u) > TACTICS.ramRange) continue;
      u.ramming = UNIT.ram.time;
      for (const o of list) o.ramWait = TACTICS.ramCooldown * this.force.rams;
      return;
    }
  }

  /** Un carrefour reste un bon but tant que le joueur peut encore y passer. */
  private useful(node: number, role: 'interceptor' | 'blocker'): boolean {
    const n = this.graph.nodes[node];
    const c = this.contact;
    const d = Math.hypot(n.x - c.x, n.z - c.z);
    if (role === 'interceptor') return this.prediction.nodes[node] > DISPATCH.intercept.keep && this.prediction.distance[node] < TACTICS.horizon;
    const v = Math.hypot(c.vx, c.vz) || 1;
    return d < DISPATCH.block.keep && ((n.x - c.x) * c.vx + (n.z - c.z) * c.vz) / v > DISPATCH.block.passed;
  }

  /** Carrefour où couper la route : probable, et atteint avant le joueur. */
  private interceptNode(u: PoliceUnit, speed: number): number {
    const p = this.prediction;
    const I = DISPATCH.intercept;
    let best = -1;
    let score: number = I.choose;
    for (const n of this.graph.nodes) {
      const d = p.distance[n.id];
      if (this.taken.has(n.id) || d < I.min || d > TACTICS.horizon || p.nodes[n.id] <= 0) continue;
      const player = d / Math.max(speed, I.player);
      const unit = (Math.hypot(n.x - u.car.pos.x, n.z - u.car.pos.z) * I.detour) / I.unit;
      const time = clamp01((player - unit + I.slack) / (TACTICS.interceptLead + I.slack));
      const s = p.nodes[n.id] * time;
      if (s > score) {
        score = s;
        best = n.id;
      }
    }
    return best;
  }

  /** Rue parallèle à fermer : sur le côté du joueur, un peu en avant. */
  private blockNode(u: PoliceUnit): number {
    const c = this.contact;
    const B = DISPATCH.block;
    const v = Math.hypot(c.vx, c.vz);
    const ux = v > B.moving ? c.vx / v : Math.sin(c.yaw);
    const uz = v > B.moving ? c.vz / v : Math.cos(c.yaw);
    let best = -1;
    let score = 0;
    for (const n of this.graph.nodes) {
      if (this.taken.has(n.id) || n.arms.length < B.arms) continue;
      const rx = n.x - c.x;
      const rz = n.z - c.z;
      const ahead = rx * ux + rz * uz;
      const side = Math.abs(rx * uz - rz * ux);
      if (ahead < 0 || ahead > B.ahead || side < B.side[0] || side > B.side[1]) continue;
      const near = Math.hypot(n.x - u.car.pos.x, n.z - u.car.pos.z);
      const s = B.base - Math.abs(ahead - B.ideal[0]) / B.spread[0] - Math.abs(side - B.ideal[1]) / B.spread[1] - near / B.reach + (n.crossing ? B.crossing : 0);
      if (s > score) {
        score = s;
        best = n.id;
      }
    }
    return best;
  }

  /** Recherche : chaque unité fouille un carrefour probable, jamais le même qu'une autre. */
  private orderSearch(): void {
    this.taken.clear();
    const F = DISPATCH.search;
    const list = this.units.filter((u) => u.active && !u.watcher && !u.state.is('roadblock'));
    for (const u of list) {
      if (u.state.is('alert')) {
        // D'abord vers le lieu signalé, chacun son point d'arrivée, puis on ratisse.
        if (u.arrived || this.toContact(u) < F.arrived || this.zone.hidden > SEARCH.rushTime) u.state.go('search');
        else {
          const c = this.contact;
          const run = Math.max(F.pace, Math.hypot(c.vx, c.vz)) * Math.min(this.zone.hidden, TACTICS.driftTime) * TACTICS.drift;
          this.prediction.ahead(c.edge, c.s, c.dir, c.dir === 0 ? 0 : F.ahead + u.slot * F.step + run, aheadTmp);
          u.sendTo(aheadTmp.edge, aheadTmp.s);
          continue;
        }
      }
      u.state.go('search');
      if (u.role === 'chaser' && u.slot === 0 && this.zone.hidden < this.hotTime) {
        // Le poursuivant ne s'arrête pas au coin de la rue : il continue là où le joueur a dû passer.
        const c = this.contact;
        const run = Math.max(F.pace, Math.hypot(c.vx, c.vz)) * this.zone.hidden * TACTICS.drift;
        this.prediction.ahead(c.edge, c.s, c.dir, F.ahead + run, aheadTmp);
        u.sendTo(aheadTmp.edge, aheadTmp.s);
        continue;
      }
      if (u.goalNode >= 0) {
        const n = this.graph.nodes[u.goalNode];
        if (Math.hypot(n.x - u.car.pos.x, n.z - u.car.pos.z) < F.done || u.arrived) {
          this.visited[u.goalNode] = this.time;
          u.goalNode = -1;
        }
      }
      if (u.goalNode < 0 || this.taken.has(u.goalNode) || !this.zone.contains(this.graph.nodes[u.goalNode].x, this.graph.nodes[u.goalNode].z)) {
        const node = this.searchNode(u);
        if (node >= 0) u.sendToNode(node);
      }
      if (u.goalNode >= 0) this.taken.add(u.goalNode);
    }
  }

  private searchNode(u: PoliceUnit): number {
    const { nodes } = this.graph;
    const p = this.prediction;
    const c = this.contact;
    const W = DISPATCH.searchScore;
    // Juste après la perte de vue, on vise les carrefours où le joueur devrait passer maintenant.
    const fresh = clamp01(1 - this.zone.hidden / TACTICS.driftTime);
    const pace = Math.max(W.pace, Math.hypot(c.vx, c.vz) * TACTICS.drift);
    let best = -1;
    let score = -Infinity;
    for (const n of nodes) {
      if (this.taken.has(n.id) || !this.zone.contains(n.x, n.z)) continue;
      const since = this.time - this.visited[n.id];
      const d = Math.hypot(n.x - u.car.pos.x, n.z - u.car.pos.z);
      if (d < W.min) continue;
      const gap = Math.abs(p.distance[n.id] / pace - this.zone.hidden - (d * W.detour) / W.unit);
      const timing = fresh * clamp01(1 - gap / W.window) * (p.nodes[n.id] > W.likely ? 1 : 0);
      const s = p.nodes[n.id] * W.route + timing * W.timing - d / W.reach + (since < SEARCH.revisit ? W.seen : 0) + (n.crossing ? W.crossing : 0) + this.memoryAround(n.id) * W.memory + this.rng.next() * W.chance;
      if (s > score) {
        score = s;
        best = n.id;
      }
    }
    return best;
  }

  /** Mémoire moyenne des rues qui partent d'un carrefour. */
  private memoryAround(node: number): number {
    const arms = this.graph.nodes[node].arms;
    let sum = 0;
    for (const a of arms) sum += this.memory.values[a.edge];
    return arms.length ? sum / arms.length : 0;
  }

  /** Joueur semé : les unités rentrent, puis patrouillent. Elles peuvent encore le croiser. */
  private orderPatrol(): void {
    this.taken.clear();
    for (const u of this.units) {
      if (!u.active || u.watcher || u.state.is('roadblock')) continue;
      // Partie voir un bruit : elle va d'abord sur place, puis rentre.
      if (u.state.is('alert')) {
        if (!u.arrived) continue;
        u.state.go('return');
      }
      if (u.goalNode >= 0 && !u.arrived) {
        this.taken.add(u.goalNode);
        continue;
      }
      let best = -1;
      let score = -Infinity;
      for (const n of this.graph.nodes) {
        if (this.taken.has(n.id) || !n.crossing) continue;
        const d = Math.hypot(n.x - u.car.pos.x, n.z - u.car.pos.z);
        if (d < DISPATCH.patrol.min || d > DISPATCH.patrol.max) continue;
        const s = this.memoryAround(n.id) * DISPATCH.patrol.memory + this.rng.next();
        if (s > score) {
          score = s;
          best = n.id;
        }
      }
      if (best < 0) continue;
      u.sendToNode(best);
      this.taken.add(best);
    }
  }

  // --- renforts et apparitions ------------------------------------------------------

  /**
   * Le joueur pourrait-il voir une voiture placée ici ? Vérifié depuis son siège et depuis la caméra, dans
   * tous les sens, vers le centre et les quatre coins de la voiture.
   */
  visibleToPlayer(x: number, y: number, z: number, yaw: number): boolean {
    const p = this.player;
    const { spec } = this.units[0].car;
    const lx = Math.sin(yaw) * spec.length * 0.5;
    const lz = Math.cos(yaw) * spec.length * 0.5;
    const wx = Math.cos(yaw) * spec.width * 0.5;
    const wz = -Math.sin(yaw) * spec.width * 0.5;
    for (let seat = 0; seat < 2; seat++) {
      const back = seat === 0 ? SPAWN.eyeBack : 0;
      const ex = p.pos.x - Math.sin(p.yaw) * back;
      const ey = p.pos.y + (seat === 0 ? SPAWN.eye : SPAWN.eyeSeat);
      const ez = p.pos.z - Math.cos(p.yaw) * back;
      for (const [l, w] of OUTLINE) {
        if (this.physics.lineOfSight(ex, ey, ez, x + lx * l + wx * w, y + SPAWN.roof, z + lz * l + wz * w)) return true;
      }
    }
    return false;
  }

  /** Une unité peut-elle entrer en scène ici ? Jamais à moins de 120 m, jamais en vue. */
  canAppear(x: number, y: number, z: number, yaw: number, min: number = SPAWN.minDistance): boolean {
    const p = this.player.pos;
    if (Math.hypot(x - p.x, z - p.z) < min) return false;
    for (const u of this.units) if (u.active && Math.hypot(u.car.pos.x - x, u.car.pos.z - z) < DISPATCH.entry.apart) return false;
    return !this.visibleToPlayer(x, y, z, yaw);
  }

  private bestRoute(min: number, max: number): number {
    const c = this.contact;
    let best: number = DISPATCH.entry.likely;
    for (const e of this.graph.edges) {
      if (e.lanes === 0 || e.closed) continue;
      this.graph.at(e, e.length / 2, s0);
      const d = Math.hypot(s0.x - c.x, s0.z - c.z);
      if (d >= min && d <= max) best = Math.max(best, this.prediction.edges[e.id]);
    }
    return best;
  }

  /** Meilleur emplacement à une distance donnée du dernier contact, hors de vue du joueur. */
  private findSpot(min: number, max: number, score: (e: RoadEdge, x: number, z: number) => number): Spot | null {
    const c = this.contact;
    const { spots } = this;
    const E = DISPATCH.entry;
    spots.length = 0;
    for (const e of this.graph.edges) {
      if (e.lanes === 0 || e.closed || e.length < E.length || e.type === 'tunnel') continue;
      const s = e.length * (E.from + E.span * this.rng.next());
      this.graph.at(e, s, s0);
      const d = Math.hypot(s0.x - c.x, s0.z - c.z);
      if (d < min || d > max) continue;
      spots.push({ edge: e.id, s, score: score(e, s0.x, s0.z) });
    }
    spots.sort((a, b) => b.score - a.score);
    for (let i = 0; i < spots.length && i < E.tries; i++) {
      const e = this.graph.edges[spots[i].edge];
      this.graph.at(e, spots[i].s, s0);
      if (this.canAppear(s0.x, s0.y, s0.z, Math.atan2(s0.tx, s0.tz))) return spots[i];
    }
    return null;
  }

  private deploy(u: PoliceUnit, spot: Spot, state: UnitState, speed: number, face: { x: number; z: number } = this.contact): boolean {
    const e = this.graph.edges[spot.edge];
    this.graph.at(e, spot.s, s0);
    const toward = (face.x - s0.x) * s0.tx + (face.z - s0.z) * s0.tz >= 0 ? 1 : -1;
    const yaw = Math.atan2(s0.tx * toward, s0.tz * toward);
    // Sur la voie de droite.
    const side = Math.min(DISPATCH.entry.side, e.half - DISPATCH.entry.edge);
    const x = s0.x - s0.tz * toward * side;
    const z = s0.z + s0.tx * toward * side;
    const y = s0.y;
    if (!this.canAppear(x, y, z, yaw) || !this.vacate(x, z, TRAFFIC.vacate.unit[0], TRAFFIC.vacate.unit[1])) return false;
    u.deploy(x, y, z, yaw, speed, state);
    this.events.emit('deployed', { unit: u.id, x, y, z, yaw, distance: Math.hypot(x - this.player.pos.x, z - this.player.pos.z) });
    return true;
  }

  /** Amène les renforts du niveau courant, une unité par ordre, et renvoie celles de trop. */
  private fill(): void {
    const wanted = Math.min(this.units.length, this.wanted + this.joined);
    // Alerte retombée : les renforts quittent la scène un par un, hors de vue.
    if (this.activeCount > wanted) this.idlest()?.retire();
    if (this.mode === 'lost' || this.fillWait > 0 || this.activeCount >= wanted) return;
    // Les deux dernières voitures arrivent si possible en barrage.
    if (this.level >= this.force.toughFrom && this.activeCount >= wanted - 2 && !this.blocks.length && this.fillIn < DISPATCH.waitForBlock) {
      this.fillIn++;
      return;
    }
    const u = this.units.find((o) => !o.active);
    if (!u) return;
    const spot = this.usefulSpot();
    if (spot) this.deploy(u, spot, this.mode === 'pursuit' ? 'pursuit' : 'search', DISPATCH.arrivalSpeed);
  }

  /** Unité la plus éloignée du joueur, que personne ne verra quitter la scène. */
  private idlest(fits: (u: PoliceUnit) => boolean = () => true): PoliceUnit | null {
    const p = this.player.pos;
    let far: PoliceUnit | null = null;
    let best: number = SPAWN.minDistance;
    for (const u of this.units) {
      if (!u.active || u.sees || u.watcher || !fits(u)) continue;
      const { pos, yaw } = u.car;
      const d = Math.hypot(pos.x - p.x, pos.z - p.z);
      if (d < best || this.visibleToPlayer(pos.x, pos.y, pos.z, yaw)) continue;
      best = d;
      far = u;
    }
    return far;
  }

  /** Emplacement utile pour une unité qui arrive : en avant du joueur, selon la dernière observation. */
  private usefulSpot(): Spot | null {
    const max = this.bestRoute(SPAWN.reinforceMin, SPAWN.reinforceMax);
    const E = DISPATCH.entry;
    return this.findSpot(SPAWN.reinforceMin, SPAWN.reinforceMax, (e) => (this.prediction.edges[e.id] / max) * E.route + this.rng.next() * E.chance + this.memory.values[e.id] * E.memory);
  }

  /** Une unité semée ou bloquée, loin et hors de vue, est remplacée par une autre mieux placée. */
  private relocate(): void {
    if (this.mode === 'lost') return;
    const p = this.player.pos;
    for (const u of this.units) {
      if (!u.active || u.watcher || u.state.is('roadblock', 'alert')) continue;
      const { pos, yaw } = u.car;
      const stuck = u.driver.jams >= DISPATCH.replace.jams;
      const useless = this.toContact(u) > SPAWN.staleDistance + (this.mode === 'search' ? DISPATCH.replace.search : 0);
      const away = Math.hypot(pos.x - p.x, pos.z - p.z) > SPAWN.minDistance;
      if ((stuck || useless) && away && !this.visibleToPlayer(pos.x, pos.y, pos.z, yaw)) u.stale += TACTICS.orderEvery;
      else u.stale = Math.max(0, u.stale - TACTICS.orderEvery);
      if (u.stale < SPAWN.staleTime) continue;
      const spot = this.usefulSpot();
      if (!spot) continue;
      this.deploy(u, spot, this.mode === 'pursuit' ? 'pursuit' : 'search', DISPATCH.arrivalSpeed);
      return;
    }
  }

  // --- barrages ---------------------------------------------------------------------

  private manageBlocks(): void {
    const c = this.contact;
    for (let i = this.blocks.length - 1; i >= 0; i--) {
      const b = this.blocks[i];
      b.age += TACTICS.orderEvery;
      this.graph.at(this.graph.edges[b.edge], b.s, s0);
      const past = ((c.x - b.x) * s0.tx + (c.z - b.z) * s0.tz) * b.dir;
      const d = Math.hypot(c.x - b.x, c.z - b.z);
      const behind = past > DISPATCH.roadblock.past && d < DISPATCH.roadblock.within;
      if (behind || (b.age > ROADBLOCK.life && d > ROADBLOCK.leaveBehind)) this.dismiss(i);
    }
    if (this.planned) {
      this.planned.wait -= TACTICS.orderEvery;
      if (this.planned.wait > 0) return;
      const { edge } = this.planned;
      this.planned = null;
      const free = this.freeUnits();
      // Le joueur a changé de route entre-temps, ou il arrive déjà : on renonce et on recommence.
      if (this.mode !== 'pursuit' || free.length < 2 || this.prediction.edges[edge] <= 0) this.blockIn = DISPATCH.roadblock.changed;
      else if (this.buildBlock(edge, free[0], free[1])) this.blockIn = ROADBLOCK.cooldown * this.force.blocks;
      else this.blockIn = DISPATCH.roadblock.failed;
      return;
    }
    this.blockIn -= TACTICS.orderEvery;
    if (this.level < this.force.toughFrom || this.mode !== 'pursuit' || this.blocks.length || this.blockIn > 0 || this.fillWait > 0) return;
    if (this.freeUnits().length >= 2) this.planBlock();
  }

  /** Voitures disponibles pour un barrage : pas encore en scène, ou loin et hors de vue. */
  private freeUnits(): PoliceUnit[] {
    const p = this.player.pos;
    const free = this.units.filter((u) => {
      if (!u.active) return true;
      if (u.role === 'chaser' || u.sees || u.state.is('roadblock')) return false;
      const { pos, yaw } = u.car;
      return Math.hypot(pos.x - p.x, pos.z - p.z) > SPAWN.minDistance && !this.visibleToPlayer(pos.x, pos.y, pos.z, yaw);
    });
    return free.sort((a, b) => Number(a.active) - Number(b.active) || b.id - a.id);
  }

  /** Choisit une rue : trajet probable, mémoire, part de hasard. */
  private planBlock(): void {
    const c = this.contact;
    const p = this.prediction;
    const { spots } = this;
    spots.length = 0;
    let max: number = DISPATCH.roadblock.likely;
    const lead = Math.hypot(c.vx, c.vz) * ROADBLOCK.prepare;
    for (const e of this.graph.edges) {
      if (e.lanes === 0 || e.half < ROADBLOCK.minHalf || e.length < DISPATCH.roadblock.length || p.edges[e.id] <= 0) continue;
      const enter = p.distance[p.heading[e.id] > 0 ? e.a : e.b];
      const s = e.length / 2;
      // Assez loin pour rester à distance le temps de la mise en place.
      if (enter + s < ROADBLOCK.min + lead || enter + s > ROADBLOCK.max + lead) continue;
      this.graph.at(e, s, s0);
      if (Math.hypot(s0.x - c.x, s0.z - c.z) < ROADBLOCK.min) continue;
      max = Math.max(max, p.edges[e.id]);
      spots.push({ edge: e.id, s, score: 0 });
    }
    for (const o of spots) o.score = roadblockScore(p.edges[o.edge] / max, this.memory.values[o.edge], this.rng.next());
    spots.sort((x, y) => y.score - x.score);
    for (let i = 0; i < spots.length && i < DISPATCH.roadblock.tries; i++) {
      const e = this.graph.edges[spots[i].edge];
      this.graph.at(e, spots[i].s, s0);
      if (!this.canAppear(s0.x, s0.y, s0.z, Math.atan2(s0.tx, s0.tz) + Math.PI / 2, ROADBLOCK.min)) continue;
      this.planned = { edge: e.id, x: s0.x, z: s0.z, wait: ROADBLOCK.prepare };
      return;
    }
    this.blockIn = DISPATCH.roadblock.changed;
  }

  private buildBlock(edge: number, a: PoliceUnit, b: PoliceUnit): boolean {
    const e = this.graph.edges[edge];
    const dir = this.prediction.heading[e.id] || 1;
    const s = e.length / 2;
    this.graph.at(e, s, s0);
    const tx = s0.tx * dir;
    const tz = s0.tz * dir;
    const { x, y, z } = s0;
    // Droite de l'arrivant.
    const rx = -tz;
    const rz = tx;
    const yaw = Math.atan2(tx, tz);
    // La herse et les voitures doivent être hors de vue, à 150 m au moins.
    if (!this.canAppear(x, y, z, yaw + Math.PI / 2, ROADBLOCK.min) || this.visibleToPlayer(x - tx * DISPATCH.roadblock.setback, y, z - tz * DISPATCH.roadblock.setback, yaw)) return false;
    const spec = a.car.spec;
    const layout = layoutBlock(e.half, this.rng.chance(0.5) ? 1 : -1, spec.length, spec.width);
    const places = layout.cars.map((k) => ({ x: x + rx * k.d + tx * k.s, z: z + rz * k.d + tz * k.s, yaw: yaw + k.angle }));
    if (places.some((q) => this.visibleToPlayer(q.x, y, q.z, q.yaw))) return false;
    if (!this.vacate(x, z, TRAFFIC.vacate.block[0], TRAFFIC.vacate.block[1])) return false;
    this.ground.parked.clear(x, z, e.half + DISPATCH.roadblock.clear);
    const units = [a, b];
    places.forEach((q, i) => {
      const u = units[i];
      u.deploy(q.x, y, q.z, q.yaw, 0, 'roadblock');
      this.events.emit('deployed', { unit: u.id, x: q.x, y, z: q.z, yaw: q.yaw, distance: Math.hypot(q.x - this.player.pos.x, q.z - this.player.pos.z) });
    });
    const sp = layout.spikes;
    const gap = (layout.gap.from + layout.gap.to) / 2;
    this.blocks.push({
      edge: e.id, s, dir, x, y, z, units,
      spikes: { ax: x + rx * sp.from + tx * sp.s, az: z + rz * sp.from + tz * sp.s, bx: x + rx * sp.to + tx * sp.s, bz: z + rz * sp.to + tz * sp.s, y, edge: e.id },
      gapX: x + rx * gap, gapZ: z + rz * gap, age: 0,
    });
    this.say('roadblock', e.id);
    return true;
  }

  private dismiss(i: number): void {
    const b = this.blocks[i];
    this.blocks.splice(i, 1);
    for (const u of b.units) {
      if (!u.active || !u.state.is('roadblock')) continue;
      u.car.controls.handbrake = 0;
      u.state.go(this.mode === 'pursuit' ? 'pursuit' : this.mode === 'search' ? 'search' : 'return');
    }
  }

  private dismissBlocks(): void {
    for (let i = this.blocks.length - 1; i >= 0; i--) this.dismiss(i);
  }

  /** Vrai si un point touche une herse déployée. */
  onSpikes(x: number, z: number): boolean {
    for (const b of this.blocks) if (onSpikes(b.spikes, x, z)) return true;
    return false;
  }

  // --- arrestation --------------------------------------------------------------------

  /** Unités à portée d'arrestation : distance entre le joueur et la carrosserie de l'unité. */
  unitsNear(range: number): number {
    const { pos } = this.player;
    let n = 0;
    for (const u of this.units) {
      if (!u.active || Math.abs(u.car.pos.y - pos.y) > UNIT.sameLevel) continue;
      const dx = pos.x - u.car.pos.x;
      const dz = pos.z - u.car.pos.z;
      const sin = Math.sin(u.car.yaw);
      const cos = Math.cos(u.car.yaw);
      const side = Math.max(0, Math.abs(dx * cos - dz * sin) - u.car.spec.width / 2);
      const along = Math.max(0, Math.abs(dx * sin + dz * cos) - u.car.spec.length / 2);
      if (Math.hypot(side, along) < range) n++;
    }
    return n;
  }

  dispose(): void {
    for (const u of this.units) u.car.dispose();
    this.events.clear();
  }
}
