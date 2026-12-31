import RAPIER from '@dimforge/rapier3d-compat';
import { CIVIL_DIMS, type CarDims } from '../config/carShapes';
import { FILTER } from '../config/physics';
import { TRAFFIC } from '../config/traffic';
import { POLICE_CARS, type TrafficCarId } from '../config/vehicles';
import { clamp, quat, vec3, wrapAngle, yawOf } from '../core/math';
import type { PhysicsWorld, RapierBody, RapierCollider } from '../physics/world';
import type { Mover } from './driver';
import type { LaneNet } from './lanes';
import { Watch } from './offences';

/** Loin sous la ville : là où attendent les voitures qui ne servent pas. */
const AWAY = -400;
/** Distance entre deux points qui donne la direction d'une voie (m). */
const NEAR = 0.6;

/** Virage dans un carrefour : départ, point de contrôle, arrivée. */
export interface Curve {
  ax: number;
  az: number;
  cx: number;
  cz: number;
  bx: number;
  bz: number;
  length: number;
}

export const curve = (): Curve => ({ ax: 0, az: 0, cx: 0, cz: 0, bx: 0, bz: 0, length: 1 });

const p0 = { x: 0, z: 0 };
const p1 = { x: 0, z: 0 };
const push = { x: 0, y: 0, z: 0 };
const spinning = { x: 0, y: 0, z: 0 };

/** Relie un point quitté dans la direction (dx, dz) à l'entrée d'une voie. */
export function bend(o: Curve, net: LaneNet, ax: number, az: number, dx: number, dz: number, next: number, lane: number): void {
  const right = net.offset(next, lane);
  const from = net.from[next];
  net.point(next, from, right, p0);
  net.point(next, from + NEAR, right, p1);
  const ex = p1.x - p0.x;
  const ez = p1.z - p0.z;
  const span = Math.hypot(p0.x - ax, p0.z - az);
  const det = (dx * ez - dz * ex) / NEAR;
  // Point de contrôle : là où les deux voies se croisent, sinon à mi-chemin.
  let k = span / 2;
  if (Math.abs(det) > 0.05) k = clamp(((p0.x - ax) * ez - (p0.z - az) * ex) / NEAR / det, 0.2 * span, span);
  o.ax = ax;
  o.az = az;
  o.bx = p0.x;
  o.bz = p0.z;
  o.cx = ax + dx * k;
  o.cz = az + dz * k;
  o.length = Math.max(0.5, (span + k + Math.hypot(o.bx - o.cx, o.bz - o.cz)) / 2);
}

/**
 * Une voiture de la circulation, civile ou de patrouille. Elle suit sa voie comme sur un rail : l'essieu avant tient la ligne, l'arrière suit.
 * Au premier choc sérieux, la physique la reprend et elle ne roule plus.
 */
export class CivilCar implements Mover {
  readonly index: number;
  readonly kind: TrafficCarId;
  /** Patrouille ordinaire, et ce que voit son équipage. */
  readonly police: boolean;
  readonly watch = new Watch();
  readonly color: number;
  readonly dims: CarDims;
  /** Encombrement et masse, comme pour les voitures simulées. */
  readonly spec: { length: number; width: number; mass: number };
  readonly halfLength: number;
  readonly halfWidth: number;
  /** De l'essieu avant au nez, et de l'essieu avant à l'arrière (m). */
  readonly nose: number;
  readonly tail: number;

  /** Présente dans la ville. */
  active = false;
  /** Percutée : elle reste où le choc l'a laissée. */
  free = false;
  readonly pos = vec3(0, AWAY, 0);
  readonly rot = quat();
  readonly prevPos = vec3(0, AWAY, 0);
  readonly prevRot = quat();
  readonly vel = vec3();
  yaw = 0;
  speed = 0;
  accel = 0;
  /** Braquage (rad, positif à gauche) et rotation des roues, pour l'affichage. */
  steer = 0;
  spin = 0;
  prevSpin = 0;

  /** Allure personnelle et temps de réaction (s). */
  pace = 1;
  reaction = 1;

  // Trajet : sens courant, voie, distance de l'essieu avant depuis l'entrée de la rue, puis les deux sens suivants.
  way = -1;
  lane = 0;
  s = 0;
  next = -1;
  nextLane = 0;
  after = -1;
  /** Angles des deux prochains virages (rad, positif à droite). */
  angle = 0;
  nextAngle = 0;
  /** Écart vers la droite de l'axe de la voie, et écart voulu (m). */
  shift = 0;
  wantedShift = 0;
  /** Virage en cours, et part déjà parcourue. */
  readonly curve = curve();
  turning = false;
  t = 0;

  // Essieux et direction de marche.
  fx = 0;
  fy = 0;
  fz = 0;
  rx = 0;
  ry = 0;
  rz = 0;
  dx = 0;
  dz = 1;

  /** Carrefour accordé (-1 : aucun), sens et file d'arrivée, chemin prévu dedans, attente devant lui (s). */
  node = -1;
  origin = -1;
  originLane = 0;
  readonly crossing = new Float64Array(14);
  waited = 0;
  /** Temps passé près d'une sirène, puis loin d'elle (s). */
  alerted = 0;
  calm = 0;
  yielding = false;
  /** Temps arrêté derrière quelqu'un, et avant le prochain coup de klaxon (s). */
  stuck = 0;
  honkIn = 0;
  /** Obstacle immobile en train d'être contourné. */
  passing: Mover | null = null;
  /** Voiture ignorée après une attente mutuelle, et durée restante (s). */
  ignored: Mover | null = null;
  ignoreFor = 0;
  /** Temps passé percutée et cachée, et temps passé immobile après un choc (s). */
  hiddenFor = 0;
  restFor = 0;
  /** Plus fort choc reçu (m/s). */
  shock = 0;
  /** Clignotants : -1 à gauche, 1 à droite, 2 détresse, 0 éteints. */
  blink = 0;

  readonly body: RapierBody;
  readonly collider: RapierCollider;
  /** Poussée lente accumulée. */
  private strain = 0;

  constructor(index: number, kind: TrafficCarId, color: number, physics: PhysicsWorld) {
    const d: CarDims = kind === 'patrol' ? POLICE_CARS.patrol : CIVIL_DIMS[kind];
    const mass = kind === 'patrol' ? POLICE_CARS.patrol.mass : TRAFFIC.mass[kind];
    this.index = index;
    this.kind = kind;
    this.police = kind === 'patrol';
    this.color = color;
    this.dims = d;
    this.spec = { length: d.length, width: d.width, mass };
    this.halfLength = d.length / 2;
    this.halfWidth = d.width / 2;
    this.nose = d.frontOverhang;
    this.tail = d.length - d.frontOverhang;
    this.body = physics.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(index * 8, AWAY, 0).setGravityScale(0).setCanSleep(false));
    const h = d.height * 0.42;
    this.collider = physics.world.createCollider(
      RAPIER.ColliderDesc.roundCuboid(d.width / 2 - 0.12, h - 0.12, d.length / 2 - 0.12, 0.12)
        .setTranslation(0, h + 0.01, d.wheelbase / 2 + d.frontOverhang - d.length / 2)
        .setMass(mass)
        .setCollisionGroups(FILTER.trafficRail)
        .setFriction(TRAFFIC.friction)
        .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
        .setRestitution(0.05),
      this.body,
    );
    this.body.setEnabled(false);
  }

  /** Avance dont l'arrière dépasse l'entrée de la rue (m). */
  clearOf(net: LaneNet): number {
    return this.s - this.tail - net.from[this.way];
  }

  /** Met la voiture en circulation à l'endroit déjà choisi (`way`, `lane`, `s`, `next`). */
  enter(net: LaneNet, speed: number): void {
    this.active = true;
    this.free = this.turning = this.yielding = false;
    this.node = -1;
    this.ignored = this.passing = null;
    this.speed = speed;
    this.accel = this.shift = this.wantedShift = this.waited = this.alerted = this.calm = 0;
    this.stuck = this.hiddenFor = this.restFor = this.shock = this.strain = this.blink = this.steer = this.ignoreFor = 0;
    this.honkIn = 1;
    this.watch.reset();
    // L'essieu arrière part derrière l'avant, sur la même voie.
    net.point(this.way, Math.max(0, this.s - this.dims.wheelbase), net.offset(this.way, this.lane), p0);
    this.rx = p0.x;
    this.rz = p0.z;
    this.guide(net);
    this.settle(net);
    this.pose();
    this.keep();
    this.vel.x = this.dx * speed;
    this.vel.z = this.dz * speed;
    this.vel.y = 0;
    this.body.setEnabled(true);
    this.loosen(false);
    this.body.setTranslation(this.pos, true);
    this.body.setRotation(this.rot, true);
    spinning.y = 0;
    this.body.setLinvel(this.vel, true);
    this.body.setAngvel(spinning, true);
  }

  /**
   * Après un choc sans gravité, le conducteur repart d'où il est : sa place dans la voie est déjà choisie (`way`,
   * `lane`, `s`, `shift`, `next`), et l'essieu arrière reste où il est.
   */
  resume(net: LaneNet): void {
    const back = this.dims.wheelbase / 2;
    this.rx = this.pos.x - Math.sin(this.yaw) * back;
    this.rz = this.pos.z - Math.cos(this.yaw) * back;
    this.speed = this.accel = this.wantedShift = this.waited = this.stuck = this.strain = this.blink = this.restFor = this.hiddenFor = 0;
    this.turning = this.yielding = false;
    this.node = -1;
    this.ignored = this.passing = null;
    this.guide(net);
    this.settle(net);
    this.pose();
    this.loosen(false);
  }

  /** Rend le corps à la physique, ou l'en retire pour le mener sur sa voie. */
  loosen(free: boolean): void {
    this.free = free;
    this.body.setGravityScale(free ? 1 : 0, false);
    this.body.setLinearDamping(free ? TRAFFIC.linearDamping : 0);
    this.body.setAngularDamping(free ? TRAFFIC.angularDamping : 0);
    this.collider.setCollisionGroups(free ? FILTER.trafficFree : FILTER.trafficRail);
  }

  leave(): void {
    this.active = this.free = this.turning = this.yielding = false;
    this.passing = this.ignored = null;
    this.node = -1;
    this.speed = this.accel = 0;
    this.vel.x = this.vel.y = this.vel.z = 0;
    this.pos.y = this.prevPos.y = AWAY;
    this.body.setEnabled(false);
  }

  /** Mémorise la pose avant de la changer, pour l'affichage entre deux pas. */
  private keep(): void {
    const { pos, prevPos, rot, prevRot } = this;
    prevPos.x = pos.x;
    prevPos.y = pos.y;
    prevPos.z = pos.z;
    prevRot.x = rot.x;
    prevRot.y = rot.y;
    prevRot.z = rot.z;
    prevRot.w = rot.w;
  }

  /** Essieu avant sur l'axe de la voie, ou sur la courbe du virage. */
  private guide(net: LaneNet): void {
    if (this.turning) {
      const c = this.curve;
      const { t } = this;
      const u = 1 - t;
      this.fx = u * u * c.ax + 2 * u * t * c.cx + t * t * c.bx;
      this.fz = u * u * c.az + 2 * u * t * c.cz + t * t * c.bz;
      const dx = u * (c.cx - c.ax) + t * (c.bx - c.cx);
      const dz = u * (c.cz - c.az) + t * (c.bz - c.cz);
      const l = Math.hypot(dx, dz) || 1;
      this.dx = dx / l;
      this.dz = dz / l;
      return;
    }
    const right = net.offset(this.way, this.lane) + this.shift;
    net.point(this.way, this.s, right, p0);
    net.point(this.way, this.s + NEAR, right, p1);
    this.fx = p0.x;
    this.fz = p0.z;
    const l = Math.hypot(p1.x - p0.x, p1.z - p0.z) || 1;
    this.dx = (p1.x - p0.x) / l;
    this.dz = (p1.z - p0.z) / l;
  }

  /** L'essieu arrière est tiré par l'avant, puis les deux se posent sur la chaussée. */
  private settle(net: LaneNet): void {
    const dx = this.fx - this.rx;
    const dz = this.fz - this.rz;
    const k = this.dims.wheelbase / (Math.hypot(dx, dz) || 1);
    this.rx = this.fx - dx * k;
    this.rz = this.fz - dz * k;
    this.fy = net.height(this.turning && this.t > 0.5 ? this.next : this.way, this.fx, this.fz);
    this.ry = net.height(this.way, this.rx, this.rz);
  }

  private pose(): void {
    const { pos, rot } = this;
    const dx = this.fx - this.rx;
    const dz = this.fz - this.rz;
    this.yaw = Math.atan2(dx, dz);
    pos.x = (this.fx + this.rx) / 2;
    pos.y = (this.fy + this.ry) / 2 + 0.01;
    pos.z = (this.fz + this.rz) / 2;
    // Cap, puis tangage de la pente autour de l'axe transversal.
    const pitch = -Math.atan2(this.fy - this.ry, Math.hypot(dx, dz));
    const sy = Math.sin(this.yaw / 2);
    const cy = Math.cos(this.yaw / 2);
    const sp = Math.sin(pitch / 2);
    const cp = Math.cos(pitch / 2);
    rot.x = cy * sp;
    rot.y = sy * cp;
    rot.z = -sy * sp;
    rot.w = cy * cp;
  }

  /** Avance d'un pas et donne au corps la vitesse qui l'y mène. Renvoie `true` en entrant dans une nouvelle rue. */
  advance(net: LaneNet, dt: number): boolean {
    const { pos, prevPos, vel } = this;
    this.keep();
    this.prevSpin = this.spin;
    this.speed = Math.max(0, this.speed + this.accel * dt);
    if (this.speed < 0.05 && this.accel <= 0) this.speed = 0;
    const d = this.speed * dt;
    this.spin += d / this.dims.wheelRadius;
    // On ne se décale qu'en roulant, un peu plus franchement pour contourner un obstacle.
    const side = Math.min(TRAFFIC.shiftRate, this.speed * (this.passing ? TRAFFIC.pass.slope : TRAFFIC.shiftSlope)) * dt;
    this.shift += clamp(this.wantedShift - this.shift, -side, side);
    let entered = false;
    if (this.turning) {
      const c = this.curve;
      const u = 1 - this.t;
      const rate = 2 * Math.hypot(u * (c.cx - c.ax) + this.t * (c.bx - c.cx), u * (c.cz - c.az) + this.t * (c.bz - c.cz));
      this.t += d / Math.max(0.5, rate);
      if (this.t >= 1) {
        this.turning = false;
        this.way = this.next;
        this.lane = this.nextLane;
        this.s = net.from[this.way] + (this.t - 1) * rate;
        entered = true;
      }
    } else {
      this.s += d;
      const over = this.s - net.to[this.way];
      if (over >= 0) {
        bend(this.curve, net, this.fx, this.fz, this.dx, this.dz, this.next, this.nextLane);
        this.turning = true;
        this.passing = null;
        this.shift = this.wantedShift = 0;
        this.t = Math.min(0.9, over / this.curve.length);
      }
    }
    this.guide(net);
    this.settle(net);
    const yaw = this.yaw;
    this.pose();
    this.steer = clamp(wrapAngle(Math.atan2(this.dx, this.dz) - this.yaw), -0.6, 0.6);
    vel.x = push.x = (pos.x - prevPos.x) / dt;
    vel.y = push.y = (pos.y - prevPos.y) / dt;
    vel.z = push.z = (pos.z - prevPos.z) / dt;
    spinning.y = wrapAngle(this.yaw - yaw) / dt;
    this.body.setTranslation(prevPos, false);
    this.body.setRotation(this.prevRot, false);
    this.body.setLinvel(push, true);
    this.body.setAngvel(spinning, true);
    return entered;
  }

  /** Après le pas physique. Renvoie `true` si un choc vient de sortir la voiture de sa voie. */
  check(dt: number): boolean {
    if (this.free) {
      this.keep();
      this.body.translation(this.pos);
      this.body.rotation(this.rot);
      push.x = this.vel.x;
      push.z = this.vel.z;
      this.body.linvel(this.vel);
      this.shock = Math.max(this.shock, Math.hypot(this.vel.x - push.x, this.vel.z - push.z));
      this.speed = Math.hypot(this.vel.x, this.vel.z);
      this.yaw = yawOf(this.rot);
      return false;
    }
    this.body.linvel(push);
    const hit = Math.hypot(push.x - this.vel.x, push.z - this.vel.z);
    // Une poussée lente mais tenue finit par déplacer la voiture, comme un choc.
    this.strain = Math.max(0, this.strain - dt * 0.6) + hit * 0.35;
    if (hit < TRAFFIC.hit && this.strain < TRAFFIC.hit * 2) return false;
    this.loosen(true);
    this.shock = hit;
    this.turning = this.yielding = false;
    this.passing = this.ignored = null;
    this.node = -1;
    this.blink = 2;
    this.accel = 0;
    return true;
  }

  dispose(physics: PhysicsWorld): void {
    physics.world.removeRigidBody(this.body);
  }
}
