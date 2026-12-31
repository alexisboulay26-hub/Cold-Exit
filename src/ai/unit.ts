import { DRIVER } from '../config/ai';
import { ALERT, PERCEPTION, SEARCH, SPAWN, TACTICS, UNIT } from '../config/police';
import { StateMachine } from '../core/fsm';
import { clamp, DEG, lerp, smoothstep, wrapAngle } from '../core/math';
import type { Vehicle } from '../physics/vehicle';
import type { PhysicsWorld } from '../physics/world';
import { roadPoint, sample, type RoadEdge, type RoadGraph, type RoadPoint, type RouteStep } from '../world/graph';
import { AiDriver, CarMover, type Mover } from './driver';
import { Watch } from './offences';
import type { SearchZone } from './searchZone';

export type UnitState = 'patrol' | 'alert' | 'pursuit' | 'search' | 'return' | 'roadblock';
export type UnitRole = 'chaser' | 'interceptor' | 'blocker' | 'none';

/** Transitions permises. La recherche redevient poursuite dès le premier contact. */
export const UNIT_TRANSITIONS: Readonly<Record<UnitState, readonly UnitState[]>> = {
  patrol: ['alert', 'pursuit', 'roadblock'],
  alert: ['pursuit', 'search', 'return', 'roadblock'],
  pursuit: ['search', 'roadblock'],
  search: ['pursuit', 'return', 'roadblock'],
  return: ['patrol', 'alert', 'pursuit'],
  roadblock: ['pursuit', 'search', 'return'],
};

/** Ce que la police sait du joueur : dernière observation partagée par radio. */
export interface Contact {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  /** Rue et sens de déplacement au moment de l'observation. */
  edge: number;
  s: number;
  dir: number;
  /** Âge de l'observation (s). */
  age: number;
  known: boolean;
}

/** Ce qu'une unité peut consulter pour décider. */
export interface UnitWorld {
  readonly graph: RoadGraph;
  readonly physics: PhysicsWorld;
  readonly contact: Contact;
  readonly level: number;
  /** Adresse des conducteurs pour ce contrat (1 : normale). */
  readonly skill: number;
  /** Durée pendant laquelle le poursuivant garde son élan après avoir perdu la voiture de vue (s). */
  readonly hotTime: number;
  readonly wet: boolean;
  readonly zone: SearchZone;
  passable(e: RoadEdge): boolean;
}

const s0 = sample();

/** Une voiture de police : un état, un rôle, un but, et un conducteur. */
export class PoliceUnit {
  readonly id: number;
  readonly car: Vehicle;
  readonly driver: AiDriver;
  readonly mover: CarMover;
  readonly state: StateMachine<UnitState>;
  role: UnitRole = 'none';
  /** Emplacement autour du joueur quand on l'encercle. */
  slot = 0;
  /** But courant sur le réseau. */
  goalEdge = -1;
  goalS = 0;
  /** Nœud visé, pour qu'aucune autre unité ne vise le même. */
  goalNode = -1;
  active = false;
  /** Voit et reconnaît le joueur en ce moment. */
  sees = false;
  /** Une fois rentrée en patrouille, elle ne réagit plus qu'à une infraction. */
  readonly watch = new Watch();
  siren = false;
  beacons = false;
  /** Durée loin du joueur et sans utilité (s). */
  stale = 0;
  /** Direction du regard, relative au cap de la voiture (rad, positif vers la gauche). */
  gaze = 0;
  /** Temps avant de pouvoir percuter à nouveau (s), et percussion en cours. */
  ramWait = 0;
  ramming = 0;
  /** Reste sur place à surveiller une planque. */
  watcher = false;
  /** Arrivée au but, à l'arrêt. */
  holding = false;
  readonly road: RoadPoint = roadPoint();

  private routeIn = 0;
  private glance = 0;
  private stateTime = 0;
  private readonly world: UnitWorld;

  constructor(id: number, car: Vehicle, world: UnitWorld) {
    this.id = id;
    this.car = car;
    this.world = world;
    this.driver = new AiDriver(car, world.physics, world.graph);
    this.mover = new CarMover(car);
    this.state = this.machine('patrol');
  }

  private machine(initial: UnitState): StateMachine<UnitState> {
    return new StateMachine<UnitState>(initial, UNIT_TRANSITIONS, () => {
      this.stateTime = 0;
      this.routeIn = 0;
      this.holding = false;
      this.goalNode = -1;
    });
  }

  /** Met l'unité en service à un endroit, à l'arrêt ou lancée. */
  deploy(x: number, y: number, z: number, yaw: number, speed: number, state: UnitState): void {
    this.car.body.setEnabled(true);
    this.car.teleport(x, y + 0.03, z, yaw);
    for (const w of this.car.wheels) w.health = 1;
    this.car.condition.power = 1;
    this.car.condition.steerPull = 0;
    this.car.condition.engineDead = false;
    if (speed > 0) this.car.launchAt(speed);
    this.driver.reset();
    (this as { state: StateMachine<UnitState> }).state = this.machine(state);
    this.role = 'none';
    this.active = true;
    this.sees = false;
    this.watch.reset();
    this.stale = 0;
    this.ramWait = TACTICS.ramCooldown;
    this.ramming = 0;
    this.watcher = false;
    this.goalEdge = -1;
    this.goalNode = -1;
    this.holding = false;
    this.routeIn = 0;
    this.stateTime = 0;
    this.locate();
  }

  /** Retire l'unité du monde : corps désactivé, garé loin de la ville. */
  retire(): void {
    this.active = false;
    this.sees = this.siren = this.beacons = false;
    this.car.teleport(SPAWN.depot + this.id * 10, 0, SPAWN.depot, 0);
    this.car.body.setEnabled(false);
  }

  locate(): void {
    const { pos } = this.car;
    this.world.graph.nearest(pos.x, pos.y, pos.z, this.road);
  }

  /** Sens de la voiture sur sa rue : 1 (a → b) ou -1. */
  get heading(): number {
    if (this.road.edge < 0) return 1;
    const e = this.world.graph.edges[this.road.edge];
    this.world.graph.at(e, this.road.s, s0);
    return Math.sin(this.car.yaw) * s0.tx + Math.cos(this.car.yaw) * s0.tz >= 0 ? 1 : -1;
  }

  /** Donne un but sur le réseau. Le trajet n'est recalculé que si le but change vraiment. */
  sendTo(edge: number, s: number, node = -1): void {
    if (edge !== this.goalEdge || Math.abs(s - this.goalS) > UNIT.route.moved) this.routeIn = Math.min(this.routeIn, UNIT.route.soon);
    this.goalEdge = edge;
    this.goalS = s;
    this.goalNode = node;
    this.holding = false;
  }

  sendToNode(node: number): void {
    const n = this.world.graph.nodes[node];
    // On rejoint le nœud par la rue la plus carrossable.
    let best = n.arms[0];
    for (const a of n.arms) {
      const e = this.world.graph.edges[a.edge];
      const b = this.world.graph.edges[best.edge];
      if (this.world.passable(e) && (!this.world.passable(b) || e.cost < b.cost)) best = a;
    }
    const e = this.world.graph.edges[best.edge];
    this.sendTo(best.edge, best.dir > 0 ? 0.5 : e.length - 0.5, node);
  }

  /** Calcule le trajet vers le but courant. */
  private plan(): void {
    const { graph, level, wet } = this.world;
    if (this.goalEdge < 0 || this.road.edge < 0) return;
    const quick = this.state.is('pursuit', 'alert');
    const route = graph.route(this.road.edge, this.road.s, this.goalEdge, this.goalS, {
      heading: Math.abs(this.car.speed) > UNIT.rolling || quick ? this.heading : 0,
      turnBack: UNIT.route.turnBack[quick ? 0 : 1],
      weight: (e) => (this.world.passable(e) ? (quick ? 1 + (e.cost - 1) * UNIT.route.reluctance : e.cost) : Infinity),
    });
    if (!route) {
      this.driver.path.clear();
      return;
    }
    // Un trajet déjà parcouru repart de la position actuelle.
    const steps: RouteStep[] = route.steps;
    const skill = (quick ? TACTICS.skill[level - 1] : TACTICS.calmSkill) * this.world.skill;
    this.driver.path.build(steps, this.road.s, this.goalS, wet, skill, this.laneOffset());
    this.driver.restart();
  }

  /** On roule à droite, sauf en pleine poursuite où l'on prend toute la rue. */
  private laneOffset(): number {
    return this.state.is('pursuit') ? UNIT.lane.pursuit[this.slot % 2] : UNIT.lane.calm;
  }

  /** Où regarde le conducteur : vers le dernier contact récent, sinon à gauche et à droite aux carrefours. */
  private look(): void {
    const max = PERCEPTION.headTurn * DEG;
    const { contact, graph } = this.world;
    const { pos, yaw } = this.car;
    if (this.state.is('pursuit') && contact.age < ALERT.grace) {
      const t = contact.age;
      this.gaze = clamp(wrapAngle(Math.atan2(contact.x + contact.vx * t - pos.x, contact.z + contact.vz * t - pos.z) - yaw), -max, max);
      return;
    }
    this.gaze = 0;
    if (this.road.edge < 0) return;
    const e = graph.edges[this.road.edge];
    const n = graph.nodes[this.road.s < e.length / 2 ? e.a : e.b];
    if (n.arms.length < 3 || Math.hypot(n.x - pos.x, n.z - pos.z) > PERCEPTION.crossingLook) return;
    this.glance = (this.glance + 1) % 4;
    this.gaze = this.glance === 0 ? max : this.glance === 2 ? -max : 0;
  }

  /** Réflexion à 10 Hz : position sur le réseau, trajet. */
  think(dt: number): void {
    this.locate();
    this.look();
    this.stateTime += dt;
    this.ramWait = Math.max(0, this.ramWait - dt);
    if (this.state.state === 'return' && this.stateTime > UNIT.returnFor) this.state.go('patrol');
    this.routeIn -= dt;
    if (this.state.is('roadblock') || this.holding) return;
    const lost = this.driver.path.count > 0 && this.driver.offPath > DRIVER.lostDistance;
    if (this.routeIn <= 0 || lost) {
      this.routeIn = this.state.is('pursuit') ? TACTICS.routeEvery : UNIT.route.calmEvery;
      this.plan();
    }
  }

  /** Vrai si le but est atteint. */
  get arrived(): boolean {
    if (this.goalEdge < 0) return true;
    return this.driver.path.count > 1 && this.driver.remaining < UNIT.route.arrived && this.driver.path.complete;
  }

  /** Conduite : `player` n'est lu que si l'unité voit le joueur, sinon la dernière observation fait foi. */
  steer(dt: number, player: Vehicle, movers: readonly Mover[], playerMover: Mover): void {
    const o = this.driver.orders;
    o.ignore = null;
    o.offset = 0;
    o.bold = false;
    o.maxSpeed = UNIT.flatOut;
    this.siren = this.beacons = false;
    switch (this.state.state) {
      case 'roadblock':
        this.beacons = true;
        this.driver.stop();
        this.car.controls.handbrake = 1;
        return;
      case 'patrol':
      case 'return':
        if (this.watcher || this.holding) return this.driver.stop();
        o.maxSpeed = TACTICS.patrolSpeed;
        return this.driver.follow(dt, movers);
      case 'alert':
        this.siren = this.beacons = true;
        o.maxSpeed = TACTICS.alertSpeed;
        return this.driver.follow(dt, movers);
      case 'search':
        this.beacons = true;
        if (this.holding) return this.driver.stop();
        o.maxSpeed = this.world.zone.hidden < this.world.hotTime ? UNIT.flatOut : this.world.zone.hidden < SEARCH.rushTime ? SEARCH.rushSpeed : SEARCH.speed;
        return this.driver.follow(dt, movers);
      case 'pursuit':
        this.siren = this.beacons = true;
        return this.pursue(dt, player, movers, playerMover);
    }
  }

  private pursue(dt: number, player: Vehicle, movers: readonly Mover[], playerMover: Mover): void {
    const { contact, level } = this.world;
    const o = this.driver.orders;
    const { pos } = this.car;
    // Position du joueur : vue directe, sinon observation radio prolongée d'un court instant.
    const t = this.sees ? 0 : Math.min(contact.age, ALERT.grace);
    const px = this.sees ? player.pos.x : contact.x + contact.vx * t;
    const py = this.sees ? player.pos.y : contact.y;
    const pz = this.sees ? player.pos.z : contact.z + contact.vz * t;
    const vx = this.sees ? player.vel.x : contact.vx;
    const vz = this.sees ? player.vel.z : contact.vz;
    const yaw = this.sees ? player.yaw : contact.yaw;
    const speed = Math.hypot(vx, vz);
    const distance = Math.hypot(px - pos.x, pz - pos.z);
    const near = distance < TACTICS.directRange && Math.abs(py - pos.y) < UNIT.sameLevel && this.sees;

    // Le joueur arrive de face : à partir du niveau 2, on se met en travers de sa route.
    const coming = speed > UNIT.coming.speed && (vx * (pos.x - px) + vz * (pos.z - pz)) / (speed * Math.max(1, distance)) > UNIT.coming.aligned;
    if (this.sees && coming && level >= 2 && distance < TACTICS.cutRange && Math.abs(py - pos.y) < UNIT.sameLevel) {
      const t = clamp(distance / (speed + UNIT.coming.approach), UNIT.coming.lead, TACTICS.cutLead);
      o.ignore = level >= 3 ? playerMover : null;
      return this.driver.steerTo(px + vx * t, pz + vz * t, TACTICS.cutSpeed[level - 1], dt, movers);
    }

    if (this.role !== 'chaser' && !(near && speed < TACTICS.boxSpeed)) {
      if (this.holding) {
        // En embuscade à un carrefour : on se met face au joueur qui arrive.
        this.driver.stop();
        return;
      }
      o.maxSpeed = UNIT.flatOut;
      return this.driver.follow(dt, movers);
    }

    // Joueur presque arrêté : chaque unité prend sa place autour de lui.
    if (speed < TACTICS.boxSpeed && distance < TACTICS.boxRange && near) {
      const places = level === 1 ? TACTICS.loosePlaces : TACTICS.tightPlaces;
      const [sx, sz] = places[this.slot % places.length];
      const sin = Math.sin(yaw);
      const cos = Math.cos(yaw);
      const tx = px + cos * sx + sin * sz + vx * UNIT.box.lead;
      const tz = pz - sin * sx + cos * sz + vz * UNIT.box.lead;
      const d = Math.hypot(tx - pos.x, tz - pos.z);
      if (d < UNIT.box.done || distance < (level === 1 ? TACTICS.looseStop : TACTICS.tightStop)) return this.driver.stop();
      o.ignore = null;
      return this.driver.steerTo(tx, tz, clamp(d * UNIT.box.gain, UNIT.box.slowest, UNIT.box.fastest), dt, movers);
    }

    const gap = distance - this.car.spec.length / 2 - player.spec.length / 2;
    const follow = TACTICS.followGap[level - 1] * (1 + TACTICS.easyGap * Math.max(0, 1 - this.world.skill));
    const far = smoothstep(UNIT.follow.from, TACTICS.farDistance, gap);
    let max = speed + lerp(TACTICS.closeMargin, TACTICS.farMargin, far) * (gap > follow ? 1 : 0) + Math.min(0, (gap - follow) * UNIT.follow.brake);
    if (gap > TACTICS.farDistance) max = UNIT.flatOut;
    if (this.ramming > 0) {
      this.ramming -= dt;
      max = speed + UNIT.ram.extra;
    }
    o.maxSpeed = Math.max(gap > follow ? UNIT.follow.creep : 0, max);

    if (near) {
      // Contact visuel rapproché : on vise la voiture, pas la rue.
      o.ignore = this.ramming > 0 || gap < follow + 2 ? playerMover : null;
      const lead = clamp(distance / Math.max(UNIT.aim.speed, Math.abs(this.car.speed)), 0, UNIT.aim.lead);
      let tx = px + vx * lead;
      let tz = pz + vz * lead;
      const cos = Math.cos(yaw);
      const sin = Math.sin(yaw);
      const side = this.ramming > 0 ? UNIT.ram.side : this.slot === 0 ? 0 : UNIT.aim.side;
      const s = (pos.x - px) * cos - (pos.z - pz) * sin >= 0 ? 1 : -1;
      const back = this.ramming > 0 ? UNIT.ram.back : UNIT.aim.back;
      tx += cos * side * s + sin * back;
      tz += -sin * side * s + cos * back;
      return this.driver.steerTo(tx, tz, o.maxSpeed, dt, movers);
    }
    this.driver.follow(dt, movers);
  }

}
