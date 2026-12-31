import { DRIVER } from '../config/ai';
import { FILTER, PHYSICS } from '../config/physics';
import { clamp, clamp01, DEG, lerp, wrapAngle } from '../core/math';
import type { DriverControls, Vehicle } from '../physics/vehicle';
import type { PhysicsWorld } from '../physics/world';
import { Path } from './path';
import type { RoadGraph } from '../world/graph';

/** Tout ce qui bouge et qu'il faut éviter. */
export interface Mover {
  readonly pos: { x: number; y: number; z: number };
  readonly vel: { x: number; z: number };
  readonly yaw: number;
  readonly halfLength: number;
  readonly halfWidth: number;
}

/** Voiture vue comme un obstacle mobile. */
export class CarMover implements Mover {
  readonly pos;
  readonly vel;
  readonly halfLength: number;
  readonly halfWidth: number;
  private readonly car: Vehicle;

  constructor(car: Vehicle) {
    this.car = car;
    this.pos = car.pos;
    this.vel = car.vel;
    this.halfLength = car.spec.length / 2;
    this.halfWidth = car.spec.width / 2;
  }

  get yaw(): number {
    return this.car.yaw;
  }
}

/** Ordres donnés au conducteur. */
export interface DriverOrders {
  /** Plafond de vitesse (m/s). */
  maxSpeed: number;
  /** Véhicule à ne pas éviter (celui que l'on poursuit au contact). */
  ignore: Mover | null;
  /** Décalage latéral voulu par rapport au trajet, vers la droite (m). */
  offset: number;
  /** Peut serrer la limite entre voitures : poursuite rapprochée. */
  bold: boolean;
}

/**
 * Conducteur automatique : suit un trajet ou vise un point, freine avant les virages, évite les autres
 * véhicules et se débloque seul en marche arrière. Il agit seulement sur les commandes de la voiture.
 */
export class AiDriver {
  readonly path: Path;
  readonly orders: DriverOrders = { maxSpeed: DRIVER.flatOut, ignore: null, offset: 0, bold: false };
  /** Position le long du trajet (m) et écart latéral (m). */
  progress = 0;
  offPath = 0;
  /** Nombre de marches arrière de déblocage depuis le dernier mouvement franc. */
  jams = 0;
  /** Temps passé presque immobile alors qu'il faudrait avancer (s). */
  blockedFor = 0;

  private readonly car: Vehicle;
  private readonly physics: PhysicsWorld;
  private readonly controls: DriverControls;
  private index = 0;
  private reversing = 0;
  private reversed = 0;
  private reverseSteer = 0;
  /** Marche arrière d'un demi-tour, interrompue dès que le cap est bon. */
  private turnBack = false;
  /** Demi-tour au frein à main : côté (1 gauche, -1 droite, 0 aucun), cap de départ, durée. */
  private spin = 0;
  private spinFrom = 0;
  private spinTime = 0;
  private shift = 0;
  private freeDistance = 0;

  /** `controls` : pédales et volant commandés, ceux de la voiture par défaut. */
  constructor(car: Vehicle, physics: PhysicsWorld, graph: RoadGraph, controls: DriverControls = car.controls) {
    this.car = car;
    this.physics = physics;
    this.controls = controls;
    this.path = new Path(graph);
  }

  /** À appeler quand le trajet vient d'être reconstruit depuis la position de la voiture. */
  restart(): void {
    this.index = 0;
    this.progress = 0;
  }

  reset(): void {
    this.restart();
    this.path.clear();
    this.reversing = 0;
    this.spin = 0;
    this.blockedFor = 0;
    this.jams = 0;
    this.shift = 0;
    const c = this.controls;
    c.throttle = c.brake = c.steer = c.handbrake = 0;
  }

  get remaining(): number {
    return Math.max(0, this.path.length - this.progress);
  }

  /** Suit le trajet courant. */
  follow(dt: number, movers: readonly Mover[]): void {
    const p = this.path;
    if (p.count < 2) return this.stop();
    this.project();
    const v = Math.abs(this.car.speed);
    const aim = clamp(DRIVER.aimBase + v * DRIVER.aimTime, DRIVER.aimMin, DRIVER.aimMax);
    const d = Math.min(p.length, this.progress + aim);
    const i = p.find(d, this.index);
    const t = clamp((d - p.s[i]) / Math.max(0.01, p.s[i + 1] - p.s[i]), 0, 1.5);
    const dx = p.x[i + 1] - p.x[i];
    const dz = p.z[i + 1] - p.z[i];
    const l = Math.hypot(dx, dz) || 1;
    const [rx, rz] = [-dz / l, dx / l];
    // Vitesse permise un peu plus loin, pour freiner à temps.
    const ahead = p.find(Math.min(p.length, this.progress + 1 + v * DRIVER.speedLead), this.index);
    let speed = Math.min(p.v[ahead], this.orders.maxSpeed);
    // Loin de la ligne, on la rejoint sans précipitation.
    const R = DRIVER.rejoin;
    if (this.offPath > R.from) speed = Math.min(speed, lerp(R.speed[0], R.speed[1], clamp01((this.offPath - R.from) / R.over)));
    const room = Math.max(0, p.w[i] - DRIVER.sideMargin);
    const side = clamp(this.orders.offset, -room, room);
    const x = p.x[i] + dx * t + rx * side;
    const z = p.z[i] + dz * t + rz * side;
    speed = this.avoid(x, z, room - side, room + side, speed, movers, dt);
    this.drive(x + rx * this.shift, z + rz * this.shift, speed, dt, this.offPath > p.w[i] - DRIVER.edgeCare);
  }

  /** Vise directement un point du monde : approche finale, contact, manœuvre. */
  steerTo(x: number, z: number, speed: number, dt: number, movers: readonly Mover[]): void {
    const s = this.avoid(x, z, DRIVER.directRoom, DRIVER.directRoom, speed, movers, dt);
    const { pos } = this.car;
    const l = Math.hypot(x - pos.x, z - pos.z) || 1;
    this.drive(x - ((z - pos.z) / l) * this.shift, z + ((x - pos.x) / l) * this.shift, s, dt, true);
  }

  /** Freine jusqu'à l'arrêt et y reste. */
  stop(): void {
    const c = this.controls;
    c.throttle = 0;
    c.steer *= DRIVER.halt.steer;
    c.handbrake = Math.abs(this.car.speed) < DRIVER.halt.handbrake ? 1 : 0;
    // Le frein maintenu à l'arrêt engagerait la marche arrière.
    c.brake = this.car.speed > DRIVER.halt.brake ? 1 : 0;
    this.blockedFor = 0;
    this.reversing = 0;
  }

  /** Projette la voiture sur le trajet, en avançant seulement. */
  private project(): void {
    const p = this.path;
    const { x, z } = this.car.pos;
    let best = Infinity;
    let at = this.index;
    const end = Math.min(p.count - 2, this.index + DRIVER.projectAhead);
    for (let i = this.index; i <= end; i++) {
      const dx = p.x[i + 1] - p.x[i];
      const dz = p.z[i + 1] - p.z[i];
      const l2 = dx * dx + dz * dz;
      const t = clamp01(((x - p.x[i]) * dx + (z - p.z[i]) * dz) / l2);
      const d = Math.hypot(x - p.x[i] - dx * t, z - p.z[i] - dz * t);
      // À égalité, on préfère le début : un trajet qui se recoupe ne saute pas d'étape.
      if (d < best - DRIVER.projectBias) {
        best = d;
        at = i;
        this.progress = p.s[i] + (p.s[i + 1] - p.s[i]) * t;
      }
    }
    this.index = at;
    this.offPath = best;
  }

  /**
   * Autres véhicules : passe du côté le plus libre, ou ralentit derrière. Met à jour `shift`, le décalage
   * latéral vers la droite, et renvoie la vitesse permise.
   */
  private avoid(tx: number, tz: number, right: number, left: number, speed: number, movers: readonly Mover[], dt: number): number {
    const car = this.car;
    const { pos, vel } = car;
    const dx = tx - pos.x;
    const dz = tz - pos.z;
    const l = Math.hypot(dx, dz) || 1;
    const fx = dx / l;
    const fz = dz / l;
    const own = vel.x * fx + vel.z * fz;
    const hw = car.spec.width / 2;
    const hl = car.spec.length / 2;
    let wanted = 0;
    let urgency = 0;
    let limit = speed;
    for (const m of movers) {
      if (m.pos === pos || m === this.orders.ignore) continue;
      const rx = m.pos.x - pos.x;
      const rz = m.pos.z - pos.z;
      const ahead = rx * fx + rz * fz;
      if (ahead < 0 || ahead > DRIVER.avoidRange || Math.abs(m.pos.y - pos.y) > DRIVER.sameLevel) continue;
      const closing = own - (m.vel.x * fx + m.vel.z * fz);
      const c = Math.abs(Math.cos(m.yaw) * fz + Math.sin(m.yaw) * fx);
      const s = Math.sqrt(Math.max(0, 1 - c * c));
      const gap = ahead - hl - (m.halfLength * c + m.halfWidth * s);
      const time = gap / Math.max(closing, DRIVER.avoidClosing);
      if (time > DRIVER.avoidTime && gap > DRIVER.avoidNear) continue;
      // Écart latéral prévu à la rencontre, positif si l'autre est à droite.
      const side = -rx * fz + rz * fx + (-m.vel.x * fz + m.vel.z * fx) * clamp(time, 0, DRIVER.avoidAhead);
      const need = hw + m.halfWidth * c + m.halfLength * s + DRIVER.avoidMargin;
      if (Math.abs(side) >= need) continue;
      // Deux façons de passer : par la gauche ou par la droite.
      const goRight = side + need;
      const goLeft = side - need;
      const canRight = goRight <= right;
      const canLeft = -goLeft <= left;
      let move = 0;
      if (canRight && canLeft) move = Math.abs(goRight) < Math.abs(goLeft) ? goRight : goLeft;
      else if (canRight) move = goRight;
      else if (canLeft) move = goLeft;
      else if (closing > DRIVER.tail.closing) {
        // Pas la place : on se cale derrière.
        const follow = own - closing + Math.max(0, gap - DRIVER.tail.gap) * DRIVER.tail.gain;
        limit = Math.min(limit, Math.max(0, follow));
      }
      const u = 1 / Math.max(DRIVER.avoidUrgent, time);
      if (move !== 0 && u > urgency) {
        urgency = u;
        wanted = move;
      }
    }
    const step = DRIVER.avoidRate * dt;
    this.shift += clamp(wanted - this.shift, -step, step);
    return limit;
  }

  /** Conduit vers un point à une vitesse donnée. `careful` : tâte aussi le décor devant. */
  private drive(tx: number, tz: number, speed: number, dt: number, careful: boolean): void {
    const car = this.car;
    const c = this.controls;
    const v = car.speed;
    let angle = wrapAngle(Math.atan2(tx - car.pos.x, tz - car.pos.z) - car.yaw);
    if (this.reversing > 0) {
      this.reversing -= dt;
      this.reversed += dt;
      c.throttle = 0;
      c.brake = DRIVER.reverse.brake[v < -DRIVER.reverse.fast ? 1 : 0];
      c.handbrake = 0;
      c.steer = this.reverseSteer;
      // Mur derrière, ou cap retrouvé : inutile d'insister.
      if (this.reversed > DRIVER.reverse.least && (v > -DRIVER.reverse.wall || (this.turnBack && Math.abs(angle) < DRIVER.reverse.done))) this.reversing = 0;
      return;
    }
    if (this.spin !== 0) return this.spinAround(angle, dt);
    let target = speed;
    const turning = Math.abs(angle) > DRIVER.turnAngle;
    const S = DRIVER.spin;
    if (Math.abs(angle) > S.angle && v > S.minSpeed && speed > S.minSpeed && this.path.w[this.index] > S.wide) {
      if (v < S.maxSpeed) {
        this.spin = this.spinSide(angle);
        this.spinFrom = car.yaw;
        this.spinTime = 0;
        if (this.spin !== 0) return this.spinAround(angle, dt);
      } else {
        // Trop vite pour pivoter : freinage en ligne d'abord.
        c.throttle = 0;
        c.brake = 1;
        c.steer *= S.look;
        c.handbrake = 0;
        return;
      }
    }
    if (careful || turning) {
      const turned = this.whisk(angle, v);
      if (turning) {
        // Demi-tour en plusieurs fois : on braque à fond, et on recule dès que la place manque.
        target = Math.min(target, DRIVER.turnSpeed);
        if (this.freeDistance < DRIVER.turnRoom && v < DRIVER.freeSpeed && target > 1) {
          this.back(DRIVER.reverseTime * DRIVER.turnBackTime, angle > 0 ? 1 : -1, true);
          return;
        }
        target = Math.min(target, Math.max(DRIVER.crawl.turning[1], this.freeDistance * DRIVER.crawl.turning[0]));
      } else {
        angle += turned;
        target = Math.min(target, Math.max(DRIVER.crawl.normal[1], this.freeDistance * DRIVER.crawl.normal[0]));
      }
    }
    const distance = Math.max(DRIVER.steer.nearest, Math.hypot(tx - car.pos.x, tz - car.pos.z));
    const wheel = Math.atan((2 * car.spec.wheelbase * Math.sin(clamp(angle, -DRIVER.steer.most, DRIVER.steer.most))) / distance);
    // La dérive demande un peu plus d'angle à haute vitesse.
    const grip = this.physics.wet ? DRIVER.steer.wetGrip : 1;
    const geometric = Math.atan((car.spec.wheelbase * grip * PHYSICS.gravity) / Math.max(v * v, 1));
    const limit = Math.min(car.spec.steering.maxAngle * DEG, geometric + car.spec.tires.peakAngleFront * DEG);
    c.steer = clamp((-wheel * (1 + v * v * DRIVER.steer.drift)) / limit, -1, 1);

    const error = target - v;
    if (error >= 0 || v < DRIVER.pedal.rolling) {
      c.throttle = target < DRIVER.pedal.wish ? 0 : clamp01(DRIVER.pedal.idle + error / DRIVER.throttleBand);
      c.brake = 0;
    } else {
      c.throttle = 0;
      c.brake = clamp01((-error - DRIVER.pedal.coast) / DRIVER.brakeBand);
    }
    c.handbrake = 0;

    // Bloqué : recule en braquant de l'autre côté.
    if (target > DRIVER.stuckWish && Math.abs(v) < DRIVER.stuckSpeed) this.blockedFor += dt;
    else if (Math.abs(v) > DRIVER.freeSpeed) {
      this.blockedFor = 0;
      if (this.progress > DRIVER.freeAfter) this.jams = 0;
    }
    if (this.blockedFor > DRIVER.stuckTime) {
      this.blockedFor = 0;
      this.jams++;
      const side = angle > 0 ? 1 : -1;
      const M = DRIVER.reverseMore;
      this.back(DRIVER.reverseTime * (1 + M.share * Math.min(M.most, this.jams - 1)), this.jams % M.swap === 0 ? -side : side, false);
    }
  }

  /** Côté où il y a la place de pivoter, de préférence celui du but. */
  private spinSide(angle: number): number {
    const { car } = this;
    const want = angle > 0 ? 1 : -1;
    const y = car.pos.y + DRIVER.whiskerHeight;
    const room = (side: number): number => {
      const a = car.yaw + side * DRIVER.spin.side;
      return this.physics.clearDistance(car.pos.x, y, car.pos.z, Math.sin(a), 0, Math.cos(a), DRIVER.spin.room + DRIVER.spin.beyond, FILTER.rayClear, car.body);
    };
    if (room(want) > DRIVER.spin.room) return want;
    return room(-want) > DRIVER.spin.room ? -want : 0;
  }

  /** Frein à main et volant à fond, puis pleins gaz dès que l'avant regarde dans l'autre sens. */
  private spinAround(angle: number, dt: number): void {
    const { car, controls: c } = this;
    const S = DRIVER.spin;
    this.spinTime += dt;
    const turned = Math.abs(wrapAngle(car.yaw - this.spinFrom));
    const sliding = turned < S.release;
    c.steer = sliding ? -this.spin : this.spin * S.straighten;
    c.handbrake = sliding ? 1 : 0;
    c.throttle = sliding ? 0 : 1;
    c.brake = 0;
    const slow = Math.hypot(car.vel.x, car.vel.z) < S.slow;
    if (Math.abs(angle) < S.done || this.spinTime > S.time || (slow && this.spinTime > S.least)) this.spin = 0;
  }

  /** Commence une marche arrière. */
  private back(time: number, steer: number, turn: boolean): void {
    this.reversing = time;
    this.reversed = 0;
    this.reverseSteer = steer;
    this.turnBack = turn;
  }

  /** Rayons devant la voiture : renvoie une correction de cap vers le côté libre. */
  private whisk(angle: number, v: number): number {
    const car = this.car;
    const reach = Math.max(DRIVER.whiskerMin, Math.abs(v) * DRIVER.whiskerTime);
    const hl = car.spec.length / 2;
    const y = car.pos.y + DRIVER.whiskerHeight;
    let turn = 0;
    this.freeDistance = Infinity;
    for (const deg of DRIVER.whiskers) {
      const a = car.yaw + clamp(angle, -DRIVER.whiskerTurn, DRIVER.whiskerTurn) * DRIVER.whiskerTurn + deg * DEG;
      const free = this.physics.clearDistance(car.pos.x, y, car.pos.z, Math.sin(a), 0, Math.cos(a), hl + reach, FILTER.rayClear, car.body) - hl;
      // Rien à portée du rayon : aucune raison de ralentir.
      if (deg === 0) this.freeDistance = free >= reach - 0.01 ? Infinity : Math.max(0, free);
      const danger = clamp01(1 - free / reach);
      if (danger <= 0) continue;
      // Un obstacle à gauche (angle positif) pousse à droite, et inversement.
      if (deg !== 0) turn -= Math.sign(deg) * danger * DRIVER.whiskerPull[Math.abs(deg) < DRIVER.whiskerWide ? 0 : 1];
    }
    return clamp(turn, -DRIVER.whiskerMax, DRIVER.whiskerMax);
  }
}
