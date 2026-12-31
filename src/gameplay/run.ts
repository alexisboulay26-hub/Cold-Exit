import { Beat } from '../ai/beat';
import { AiDriver, CarMover, type Mover } from '../ai/driver';
import { Police, type Force } from '../ai/dispatch';
import type { StreetMemory } from '../ai/memory';
import { Traffic } from '../ai/traffic';
import { Walkers } from '../ai/walkers';
import { PATROL } from '../config/patrol';
import { WALKERS } from '../config/people';
import { ALERT, ARREST, MEMORY, PERCEPTION, ROADBLOCK } from '../config/police';
import { HIDEOUT, type GateId, type HideoutId } from '../config/places';
import { LOOP } from '../config/loop';
import { MECHANICS } from '../config/mechanics';
import { RUN } from '../config/run';
import { POSTS } from '../config/targets';
import type { VehicleSpec } from '../config/vehicles';
import { Emitter } from '../core/events';
import { clamp01, damp } from '../core/math';
import { Rng } from '../core/rng';
import { DriverHands, driverIntent, type DriverIntent } from '../input/intent';
import { Vehicle } from '../physics/vehicle';
import type { HideoutPlace } from '../world/build';
import { roadPoint } from '../world/graph';
import type { CityWorld } from './cityWorld';
import type { CrewPath } from './crew';
import { copyCondition, Damage, freshCondition, type CarCondition } from './damage';
import { Feats } from './feats';

export type RunPhase = 'wait' | 'escape' | 'won' | 'lost';
export type LossReason = 'arrested' | 'engine' | 'abandoned';
export type LaunchGrade = 'perfect' | 'good' | 'none';

export interface Pose {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface RunAssets {
  scanner: boolean;
  gate: GateId | null;
  fakeAlert: boolean;
  falsePlates: boolean;
  /** Voiture relais, garée là où l'équipe l'a cachée. */
  relay: Pose | null;
}

export const noAssets = (): RunAssets => ({ scanner: false, gate: null, fakeAlert: false, falsePlates: false, relay: null });

export interface RunSetup {
  spec: VehicleSpec;
  condition: CarCondition;
  start: Pose;
  /** Lieu du braquage : ce que le central apprend quand l'alarme sonne. */
  target: { x: number; y: number; z: number };
  hideout: HideoutId;
  /** Planques surveillées par la police. */
  watched: readonly HideoutId[];
  level: number;
  /** Vitesse de montée de l'alerte, et adresse des policiers (1 : normales). */
  ramp: number;
  skill: number;
  /** Moyens de la police. */
  force: Force;
  night: boolean;
  rain: boolean;
  /** Phares allumés au départ. */
  lights: boolean;
  /** Attente de l'équipe (s), et avance de l'alarme sur le départ (s). */
  wait: number;
  alarmLead: number;
  /** Quelqu'un devant la cible peut signaler la voiture au départ. */
  witnesses: boolean;
  assets: RunAssets;
  /** Course de l'équipe jusqu'à la voiture : purement visuel. */
  crew: CrewPath | null;
  /** Poids du butin (kg). */
  loot: number;
  /** Voitures civiles et passants autour du joueur, puis patrouilles ordinaires. */
  traffic: number;
  people: number;
  patrols: number;
  seed: string;
  memory: StreetMemory;
}

/** Ce qui se compte pendant la fuite, et ne redescend jamais. */
export interface RunTally {
  launch: LaunchGrade;
  /** Mètres en glisse, voitures frôlées, mobilier renversé. */
  drift: number;
  near: number;
  knocked: number;
  /** Poursuites semées : la police n'a plus de visuel. */
  shaken: number;
  topSpeed: number;
  /** Raccourcis différents empruntés. */
  shortcuts: number;
}

export interface RunResult extends RunTally {
  won: boolean;
  reason: LossReason | null;
  /** Durée de la fuite (s) et distance (m). */
  time: number;
  distance: number;
  maxLevel: number;
  /** Nombre de fois où la police a repéré le joueur. */
  spotted: number;
  condition: CarCondition;
  /** Usure ajoutée pendant ce contrat (0 à 1), et somme des chocs encaissés. */
  wear: number;
  shocks: number;
  /** Rues apprises par la police pendant la fuite. */
  learned: number[];
  /** Mémoire moyenne, avant la fuite, des rues empruntées (0 : itinéraire neuf). */
  familiarity: number;
  /** Le joueur a fini dans la voiture relais : la sienne a été récupérée par l'équipe. */
  relayed: boolean;
}

export interface RunEvents {
  phase: { phase: RunPhase };
  /** Un membre de l'équipe monte et claque sa portière. */
  board: { who: number };
  launch: { grade: LaunchGrade };
  /** Voiture relais : on nous regarde, on change de voiture, c'est fait. */
  relay: { stage: 'watched' | 'leave' | 'enter' };
  crash: { severity: number; impulse: number; x: number; y: number; z: number; police: boolean };
  puncture: { wheel: number };
  /** Moteur à zéro : 20 s de ralenti. */
  limp: { seconds: number };
  /** La planque refuse le joueur poursuivi, ou recherché dans ce quartier. */
  refused: { hideout: HideoutId };
  end: RunResult;
}

const coast = driverIntent();
coast.brake = 1;
/** Frein à main seul : arrêté, sans passer la marche arrière. */
const hold = driverIntent();
hold.handbrake = 1;

/** Temps restant avant le départ quand un membre de l'équipe monte (s). */
export const boardingTime = (who: number): number => POSTS.boardLead + (POSTS.crew - 1 - who) * POSTS.boardGap;

/**
 * Une fuite complète, du moteur au ralenti devant la cible jusqu'à la planque ou l'arrestation.
 * Simulation pure : ni affichage, ni son, ni SDK.
 */
export class Run {
  readonly events = new Emitter<RunEvents>();
  readonly setup: RunSetup;
  readonly world: CityWorld;
  readonly car: Vehicle;
  readonly damage: Damage;
  readonly police: Police;
  readonly hands = new DriverHands();
  readonly playerMover: CarMover;
  readonly traffic: Traffic;
  /** Patrouilles ordinaires : elles ne réagissent qu'aux infractions. */
  readonly beat: Beat;
  readonly walkers: Walkers;
  /** Joueur, police et voiture relais, puis avec la circulation : tout ce que l'IA doit éviter. */
  readonly vehicles: Mover[] = [];
  readonly movers: Mover[] = [];
  /** Voitures civiles percutées ou déplacées ; avec les passants tombés sur la chaussée, ce qui gêne la circulation. */
  private readonly wrecks: Mover[] = [];
  private readonly hazards: Mover[] = [];
  readonly hideout: HideoutPlace;
  phase: RunPhase = 'wait';
  headlights: boolean;
  /** Temps d'attente restant, puis durée de la fuite (s). */
  waitLeft: number;
  /** Horloge du monde (s) : feux tricolores, circulation. */
  clock = 0;
  time = 0;
  distance = 0;
  topSpeed = 0;
  maxLevel: number;
  spotted = 0;
  shocks = 0;
  shaken = 0;
  launch: LaunchGrade = 'none';
  readonly feats = new Feats();
  reason: LossReason | null = null;
  result: RunResult | null = null;
  /** La voiture relais, puis, après l'échange, celle que le joueur a laissée. */
  readonly twin: Vehicle | null = null;
  /** État de la voiture laissée sur place. */
  leftBehind: CarCondition | null = null;
  /** Temps restant du changement de voiture (s) ; 0 quand on conduit. */
  swapping = 0;
  /** Membres de l'équipe déjà montés. */
  aboard = 0;
  /** Rue où se trouve le joueur. */
  readonly road = roadPoint();
  /** Trajet enregistré : x, z, puis situation (0 : libre, 1 : recherché, 2 : repéré). */
  readonly trace = new Float32Array(RUN.tracePoints * 2);
  readonly traceMode = new Uint8Array(RUN.tracePoints);
  traceCount = 0;

  private readonly startWear: number;
  private readonly policeColliders = new Set<number>();
  private readonly learnedEdges: number[] = [];
  private readonly walked = new Set<number>();
  private readonly shortcuts = new Set<string>();
  private familiarSum = 0;
  private familiarLength = 0;
  private traceIn = 0;
  private roadIn = 0;
  private boostLeft = 0;
  private pressed = false;
  private launchDone = false;
  private stoppedFor = 0;
  private refusedFor = 0;
  /** Temps passé hors de vue, près de la voiture relais. */
  private unseen = 0;
  private watchedFor = 0;
  private wornBefore = 0;
  /** Après la victoire, la voiture rentre seule dans le garage. */
  private readonly valet: AiDriver;

  constructor(world: CityWorld, setup: RunSetup) {
    this.world = world;
    this.setup = setup;
    const { start } = setup;
    world.reset();
    world.physics.wet = setup.rain;
    this.headlights = setup.lights;
    this.car = new Vehicle(world.physics, setup.spec, start.x, start.y, start.z, start.yaw);
    this.damage = new Damage(this.car, setup.condition);
    this.startWear = this.damage.wear;
    this.playerMover = new CarMover(this.car);
    this.valet = new AiDriver(this.car, world.physics, world.graph);
    const rng = new Rng(setup.seed);
    this.police = new Police(world, this.car, this.playerMover, setup.memory, rng.fork('police'));
    for (const u of this.police.units) for (const c of u.car.colliders) this.policeColliders.add(c.handle);
    this.vehicles.push(this.playerMover, ...this.police.units.map((u) => u.mover));
    const { relay } = setup.assets;
    if (relay) {
      this.twin = new Vehicle(world.physics, setup.spec, relay.x, relay.y, relay.z, relay.yaw);
      this.twin.held = true;
      this.vehicles.push(new CarMover(this.twin));
      world.parked.clear(relay.x, relay.z, RUN.relay.reach);
    }
    this.maxLevel = setup.level;
    this.waitLeft = setup.wait;
    this.hideout = this.place(setup.hideout);
    world.parked.clear(start.x, start.z, RUN.startClear);

    const v = this.police.visibility;
    v.night = setup.night;
    v.rain = setup.rain;
    v.headlights = this.headlights;
    v.notice = setup.spec.visibility;
    this.police.falsePlates = setup.assets.falsePlates;
    this.police.reinforceDelay = setup.assets.fakeAlert ? RUN.fakeAlertDelay : 0;
    this.police.ramp = setup.ramp;
    this.police.baseSkill = setup.skill;
    this.police.force = setup.force;
    this.police.witnesses = setup.witnesses;
    if (setup.assets.gate) world.setGate(setup.assets.gate, true);
    this.police.events.on('level', ({ level }) => (this.maxLevel = Math.max(this.maxLevel, level)));
    this.police.events.on('mode', ({ mode, from }) => {
      if (mode === 'pursuit') this.spotted++;
      else if (from === 'pursuit') this.shaken++;
    });
    this.police.events.on('learned', ({ edge }) => this.learnedEdges.push(edge));
    const { police } = this;
    const visible = (x: number, y: number, z: number, yaw: number): boolean => police.visibleToPlayer(x, y, z, yaw);
    this.traffic = new Traffic(world.lanes, world.physics, this.playerMover, setup.traffic, setup.rain, rng.fork('traffic'), visible, setup.patrols);
    for (const c of this.traffic.patrols) this.policeColliders.add(c.collider.handle);
    this.beat = new Beat(this.police, this.traffic);
    this.walkers = new Walkers(world.walks, world.physics, this.playerMover, this.passersBy(setup.people), rng.fork('people'), visible);
    this.movers.push(...this.vehicles, ...this.traffic.cars);
    police.vacate = (x, z, radius, must) => this.traffic.vacate(x, z, radius, must);
    this.car.held = true;
    // Un pas à vide pose les voitures et rend les nouveaux corps visibles aux rayons.
    this.settle();
    this.police.begin(setup.target, setup.level, setup.watched.map((id) => this.place(id)));
    this.traffic.fill(this.vehicles);
    this.walkers.fill(this.vehicles);
  }

  private place(id: HideoutId): HideoutPlace {
    const h = this.world.city.hideouts.find((o) => o.id === id);
    if (!h) throw new Error(`planque inconnue : ${id}`);
    return h;
  }

  private settle(): void {
    const { car, twin } = this;
    for (let i = 0; i < RUN.settleSteps; i++) {
      car.preStep(LOOP.step);
      twin?.preStep(LOOP.step);
      this.world.physics.step();
      car.postStep(LOOP.step);
      twin?.postStep(LOOP.step);
    }
    for (const c of twin ? [car, twin] : [car]) {
      Object.assign(c.prevPos, c.pos);
      Object.assign(c.prevRot, c.rot);
    }
  }

  /** Passants présents selon l'heure et le temps, pour un effectif de plein jour. */
  private passersBy(people: number): number {
    const { night, rain } = this.setup;
    return Math.round(people * (night ? WALKERS.night : 1) * (rain ? WALKERS.rain : 1));
  }

  /** Nombre de voitures et de passants autour du joueur, réglé par la qualité graphique. */
  setCrowd(traffic: number, people: number): void {
    this.traffic.limit = traffic;
    this.walkers.limit = this.passersBy(people);
  }

  /** Ce que le joueur a accompli jusqu'ici. */
  get tally(): RunTally {
    const { drift, near, knocked } = this.feats;
    return { launch: this.launch, drift, near, knocked, shaken: this.shaken, topSpeed: this.topSpeed, shortcuts: this.shortcuts.size };
  }

  get ended(): boolean {
    return this.phase === 'won' || this.phase === 'lost';
  }

  /** Planque fermée au joueur : on le poursuit, ou la police fouille encore ce quartier. */
  get closed(): boolean {
    const { mode, zone } = this.police;
    return mode === 'pursuit' || (mode === 'search' && zone.contains(this.hideout.x, this.hideout.z));
  }

  private setPhase(phase: RunPhase): void {
    this.phase = phase;
    this.events.emit('phase', { phase });
  }

  /** Avance d'un pas physique. */
  step(dt: number, intent: DriverIntent): void {
    const { car, twin, police, traffic, world } = this;
    this.clock += dt;
    if (this.phase === 'wait') this.waitStep(dt, intent);
    if (this.phase === 'won') this.park(dt);
    else this.hands.apply(car, this.swapping > 0 ? hold : this.ended ? coast : intent, dt);
    if (this.phase === 'lost' && Math.abs(car.speed) < RUN.lostSpeed) {
      car.controls.brake = 0;
      car.controls.handbrake = 1;
    }
    police.visibility.headlights = this.headlights;
    this.beat.update(dt);
    police.update(dt, this.movers);
    car.preStep(dt);
    twin?.preStep(dt);
    police.preStep(dt);
    traffic.update(dt, this.clock, this.vehicles, police.units, police.blocks, this.hazards);
    world.physics.step();
    car.postStep(dt);
    twin?.postStep(dt);
    police.postStep(dt);
    traffic.postStep(dt);
    const knocked = world.props.collide(car);
    this.feats.knocked += knocked;
    if (knocked > 0) police.offences.crashed();
    for (const u of police.units) if (u.active) world.props.collide(u.car);
    for (const c of traffic.cars) if (c.free) world.props.collide(c);
    this.bystanders(dt);
    world.update(car.pos.x, car.pos.z, dt);
    if (this.phase === 'escape') this.escapeStep(dt, intent);
  }

  /** Passants, et liste de ce qui encombre les rues. */
  private bystanders(dt: number): void {
    const { wrecks, hazards, traffic, walkers } = this;
    wrecks.length = hazards.length = 0;
    for (const c of this.world.parked.displaced) {
      wrecks.push(c);
      hazards.push(c);
    }
    for (const c of traffic.cars) if (c.free) wrecks.push(c);
    walkers.update(dt, this.vehicles, wrecks, traffic.cars);
    for (const w of walkers.onRoad) hazards.push(w);
  }

  // --- attente et départ --------------------------------------------------------

  private waitStep(dt: number, intent: DriverIntent): void {
    this.waitLeft -= dt;
    this.checkLaunch(intent, -this.waitLeft);
    if (this.aboard < POSTS.crew && this.waitLeft <= boardingTime(this.aboard)) {
      this.car.nudge(0, -POSTS.boardDip, 0);
      this.events.emit('board', { who: this.aboard++ });
      this.weigh();
    }
    if (this.waitLeft <= this.setup.alarmLead) this.police.alarm();
    if (this.waitLeft > 0) return;
    this.car.held = false;
    this.setPhase('escape');
  }

  /** L'équipe s'assoit, le butin va au coffre : la voiture s'écrase et devient plus lente. */
  private weigh(): void {
    const C = MECHANICS.cargo;
    const crew = this.aboard * C.crew;
    const loot = this.aboard === POSTS.crew ? this.setup.loot : 0;
    this.car.setCargo(crew + loot, crew + loot > 0 ? (crew * C.seat + loot * C.trunk) / (crew + loot) : 0);
  }

  /** Aspiration : une voiture proche, droit devant et dans le même sens, ouvre la route. */
  private slipstream(dt: number): void {
    const { car } = this;
    const D = MECHANICS.draft;
    let best = 0;
    if (car.speed > D.speed) {
      const fx = Math.sin(car.yaw);
      const fz = Math.cos(car.yaw);
      for (const m of this.movers) {
        if (m === this.playerMover) continue;
        const dx = m.pos.x - car.pos.x;
        const dz = m.pos.z - car.pos.z;
        const ahead = dx * fx + dz * fz;
        if (ahead < 0 || ahead > D.reach || Math.abs(dx * fz - dz * fx) > D.width) continue;
        if (m.vel.x * fx + m.vel.z * fz < D.speed / 2) continue;
        best = Math.max(best, clamp01((D.reach - ahead) / (D.reach - D.near)));
      }
    }
    car.draft = damp(car.draft, best, D.smoothing, dt);
  }

  /** Le premier coup d'accélérateur autour du signal compte : trop tôt ou trop tard, rien. */
  private checkLaunch(intent: DriverIntent, late: number): void {
    const down = intent.throttle > RUN.wait.press;
    const press = down && !this.pressed;
    this.pressed = down;
    if (this.launchDone) return;
    const w = RUN.wait;
    if (press && late > -w.good * w.tooEarly) {
      const off = Math.abs(late);
      this.finishLaunch(off <= w.perfect ? 'perfect' : off <= w.good ? 'good' : 'none');
    } else if (late > w.good) this.finishLaunch('none');
  }

  private finishLaunch(grade: LaunchGrade): void {
    this.launchDone = true;
    this.launch = grade;
    if (grade !== 'none') {
      this.car.launchBoost = grade === 'perfect' ? RUN.wait.boostPerfect : RUN.wait.boostGood;
      this.boostLeft = RUN.wait.boostTime;
    }
    this.events.emit('launch', { grade });
  }

  // --- fuite ---------------------------------------------------------------------

  private escapeStep(dt: number, intent: DriverIntent): void {
    const { car, police } = this;
    this.time += dt;
    if (!this.launchDone) this.checkLaunch(intent, this.time);
    if (this.boostLeft > 0) {
      this.boostLeft -= dt;
      if (this.boostLeft <= 0) car.launchBoost = 1;
    }
    const v = Math.abs(car.speed);
    this.distance += v * dt;
    this.topSpeed = Math.max(this.topSpeed, v);
    this.slipstream(dt);
    this.impacts();
    this.feats.update(dt, car, this.traffic.cars);
    this.spikes();
    this.track(dt);
    police.offences.update(dt, car.speed);
    this.closeGate();
    this.relay(dt);
    if (this.damage.update(dt)) car.controls.throttle = 0;
    this.stoppedFor = car.condition.engineDead && v < RUN.deadSpeed ? this.stoppedFor + dt : 0;

    if (police.mode !== 'idle' && police.gauge.update(car.speed, police.unitsNear(ARREST.range), dt)) return this.finish(false, 'arrested');
    if (this.stoppedFor > RUN.deadStop) return this.finish(false, 'engine');
    this.arrival(dt);
  }

  private impacts(): void {
    const i = this.car.impact;
    if (i.impulse <= 0) return;
    const byPolice = this.policeColliders.has(i.other);
    const limping = this.damage.limp !== Infinity;
    const severity = this.damage.hit(i);
    this.shocks += severity;
    this.feats.crashed();
    this.events.emit('crash', { severity, impulse: i.impulse, x: i.x, y: i.y, z: i.z, police: byPolice });
    if (i.impulse >= PATROL.crash) this.police.offences.crashed();
    if (byPolice && i.impulse >= ALERT.violentImpulse) this.police.violent();
    if (i.impulse >= PERCEPTION.loudImpulse) this.police.hear(i.x, i.y, i.z);
    if (!limping && this.damage.limp !== Infinity) this.events.emit('limp', { seconds: this.damage.limp });
  }

  private spikes(): void {
    if (!this.police.blocks.length) return;
    this.car.wheels.forEach((w, k) => {
      if (w.grounded && this.police.onSpikes(w.px, w.pz) && this.damage.puncture(k, ROADBLOCK.flatTire)) this.events.emit('puncture', { wheel: k });
    });
  }

  /** Rue courante, trajet enregistré, familiarité de l'itinéraire. */
  private track(dt: number): void {
    const { car } = this;
    this.roadIn -= dt;
    if (this.roadIn <= 0) {
      this.roadIn = RUN.roadEvery;
      this.world.graph.nearest(car.pos.x, car.pos.y, car.pos.z, this.road);
      this.police.offences.follow(car, this.road, this.world.lanes, this.clock);
      const id = this.road.edge;
      if (id >= 0 && !this.walked.has(id)) {
        const e = this.world.graph.edges[id];
        if (Math.min(this.road.s, e.length - this.road.s) > Math.min(RUN.roadInside, e.length * RUN.roadShare)) {
          this.walked.add(id);
          if (e.risk) this.shortcuts.add(e.name);
          // La valeur d'avant ce passage : ce que la police vient d'apprendre ne compte pas contre lui.
          const learned = this.setup.memory.learned.has(id) ? MEMORY.gain : 0;
          this.familiarSum += clamp01(this.setup.memory.values[id] - learned) * e.length;
          this.familiarLength += e.length;
        }
      }
    }
    this.traceIn -= dt;
    if (this.traceIn <= 0 && this.traceCount < RUN.tracePoints) {
      this.traceIn = RUN.traceEvery;
      const n = this.traceCount++;
      this.trace[n * 2] = car.pos.x;
      this.trace[n * 2 + 1] = car.pos.z;
      const { mode } = this.police;
      this.traceMode[n] = mode === 'pursuit' ? 2 : mode === 'search' ? 1 : 0;
    }
  }

  /** Le portail ouvert par l'équipe se referme derrière le joueur. */
  private closeGate(): void {
    const id = this.setup.assets.gate;
    if (!id) return;
    const gate = this.world.gates.get(id);
    if (!gate?.wanted) return;
    const passed = this.world.city.gates.some((g) => g.id === id && this.walked.has(g.edge));
    if (!passed) return;
    const { pos } = this.car;
    if (this.world.city.gates.every((g) => g.id !== id || Math.hypot(g.x - pos.x, g.z - pos.z) > RUN.gateCloseBehind)) {
      const edge = this.world.graph.edges[this.road.edge];
      if (edge && !edge.gate) gate.wanted = false;
    }
  }

  /** Voiture relais : on s'arrête à côté, hors de vue, et on repart dans l'autre. */
  private relay(dt: number): void {
    const { car, twin, police } = this;
    if (!twin || this.leftBehind) {
      this.swapping = Math.max(0, this.swapping - dt);
      return;
    }
    const R = RUN.relay;
    this.unseen = police.seen || police.mode === 'pursuit' ? 0 : this.unseen + dt;
    if (this.swapping > 0) {
      this.swapping -= dt;
      if (this.swapping <= R.time / 2) this.swap(twin);
      return;
    }
    this.watchedFor = Math.max(0, this.watchedFor - dt);
    if (Math.hypot(car.pos.x - twin.pos.x, car.pos.z - twin.pos.z) > R.reach || Math.abs(car.speed) > R.speed) return;
    if (this.unseen >= R.unseenFor) {
      this.swapping = R.time;
      this.events.emit('relay', { stage: 'leave' });
    } else if (this.unseen === 0 && this.watchedFor <= 0) {
      this.watchedFor = R.remind;
      this.events.emit('relay', { stage: 'watched' });
    }
  }

  /** Les deux voitures échangent leur place : le joueur garde ses commandes, l'ancienne reste là. */
  private swap(twin: Vehicle): void {
    const { car, damage } = this;
    const [here, there] = [car, twin].map((c) => ({ ...c.pos, yaw: c.yaw }));
    this.leftBehind = copyCondition(damage.state);
    this.wornBefore = damage.wear - this.startWear;
    twin.teleport(here.x, here.y, here.z, here.yaw);
    car.teleport(there.x, there.y, there.z, there.yaw);
    damage.replace(freshCondition());
    this.hands.reset(car);
    this.police.calm(this.road.edge);
    this.events.emit('relay', { stage: 'enter' });
  }

  /** Planque : porte, refus, arrivée. */
  private arrival(dt: number): void {
    const { hideout: h, car, police } = this;
    const door = this.world.doors.get(h.id);
    const H = RUN.hideout;
    const { closed } = this;
    const d = Math.hypot(car.pos.x - h.x, car.pos.z - h.z);
    const inside = Math.hypot(car.pos.x - h.cx, car.pos.z - h.cz);
    if (door) door.wanted = inside < H.clear || (!closed && d < H.open);
    this.refusedFor = Math.max(0, this.refusedFor - dt);
    if (closed && d < H.refuse && this.refusedFor <= 0) {
      this.refusedFor = H.remind;
      this.events.emit('refused', { hideout: h.id });
    }
    // Repère de la porte : `front` vers la rue, `side` le long de la façade.
    const front = -((car.pos.x - h.x) * h.ix + (car.pos.z - h.z) * h.iz);
    const side = Math.abs((car.pos.x - h.x) * h.iz - (car.pos.z - h.z) * h.ix);
    if (!closed && police.mode !== 'idle' && side < H.side && front < H.front && front > -HIDEOUT.depth && Math.abs(car.speed) < H.speed) this.finish(true, null);
  }

  /** Entrée automatique dans la planque : la voiture avance jusqu'au fond, la porte se referme. */
  private park(dt: number): void {
    const { car, hideout: h } = this;
    const depth = (car.pos.x - h.x) * h.ix + (car.pos.z - h.z) * h.iz;
    const door = this.world.doors.get(h.id);
    if (door) door.wanted = depth < car.spec.length / 2 + RUN.hideout.closeBehind;
    if (depth > HIDEOUT.depth * RUN.hideout.stopAt) this.valet.stop();
    else this.valet.steerTo(h.cx, h.cz, RUN.hideout.parkSpeed, dt, this.movers);
  }

  /** Le joueur renonce depuis la pause. */
  abandon(): void {
    if (!this.ended) this.finish(false, 'abandoned');
  }

  private finish(won: boolean, reason: LossReason | null): void {
    this.reason = reason;
    this.car.held = false;
    this.car.launchBoost = 1;
    this.result = {
      won,
      reason,
      time: this.time,
      distance: this.distance,
      ...this.tally,
      maxLevel: this.maxLevel,
      spotted: this.spotted,
      condition: copyCondition(this.leftBehind ?? this.damage.state),
      wear: Math.max(0, this.leftBehind ? this.wornBefore + this.damage.wear : this.damage.wear - this.startWear),
      shocks: this.shocks,
      learned: [...this.learnedEdges],
      familiarity: this.familiarLength > 0 ? this.familiarSum / this.familiarLength : 0,
      relayed: this.leftBehind !== null,
    };
    this.setPhase(won ? 'won' : 'lost');
    this.events.emit('end', this.result);
  }

  /** Retire du monde tout ce que cette fuite a créé. Le décor reste en place pour la suivante. */
  dispose(): void {
    this.events.clear();
    this.police.dispose();
    this.traffic.dispose();
    this.car.dispose();
    this.twin?.dispose();
    this.world.reset();
  }
}
