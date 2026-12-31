import { CIVIL_COLORS } from '../config/carShapes';
import { PATROL } from '../config/patrol';
import { TRAFFIC } from '../config/traffic';
import { Emitter } from '../core/events';
import { clamp, damp } from '../core/math';
import type { Rng } from '../core/rng';
import type { PhysicsWorld } from '../physics/world';
import { bend, CivilCar, curve } from './civilCar';
import type { Mover } from './driver';
import type { LaneNet } from './lanes';
import { roadPoint } from '../world/graph';
import { lightAt, type Light } from './signals';

/** Véhicule prioritaire tel que l'entendent les automobilistes. */
export interface Siren {
  readonly active: boolean;
  readonly siren: boolean;
  readonly mover: Mover;
}

export interface TrafficEvents {
  /** Coup de klaxon. */
  honk: { car: CivilCar };
  /** Une voiture vient d'être percutée. */
  crash: { car: CivilCar };
}

const T = TRAFFIC;
const STRAIGHT = 0.5;

/** Trajectoire de la voiture qui réfléchit : points, distance depuis l'essieu avant, vitesse permise. */
const px = new Float64Array(T.points);
const pz = new Float64Array(T.points);
const pd = new Float64Array(T.points);
const pv = new Float64Array(T.points);
let count = 0;

/** Résultat de la recherche du point le plus proche sur cette trajectoire. */
const hit = { along: 0, side: 0, dx: 0, dz: 1 };
const point = { x: 0, z: 0 };
const bent = curve();
const road = roadPoint();

/** Accélération qui mène à `gap` mètres d'un obstacle sans jamais le toucher. */
export function follow(v: number, gap: number, closing: number, rest: number): number {
  const wish = rest + Math.max(0, v * T.headway + (v * closing) / (2 * Math.sqrt(T.accel * T.brake)));
  const r = wish / Math.max(gap, 0.1);
  return T.accel * (1 - r * r);
}

/** Point de la trajectoire le plus proche de (x, z). */
function project(x: number, z: number): void {
  let best = Infinity;
  for (let i = 0; i + 1 < count; i++) {
    const dx = px[i + 1] - px[i];
    const dz = pz[i + 1] - pz[i];
    const l = Math.hypot(dx, dz) || 1;
    const along = ((x - px[i]) * dx + (z - pz[i]) * dz) / l;
    // Avant le premier point et après le dernier, on prolonge en ligne droite.
    const t = clamp(along, i === 0 ? -Infinity : 0, i + 2 === count ? Infinity : l);
    const ex = x - px[i] - (dx / l) * t;
    const ez = z - pz[i] - (dz / l) * t;
    const d = ex * ex + ez * ez;
    if (d >= best) continue;
    best = d;
    hit.along = pd[i] + t;
    hit.dx = dx / l;
    hit.dz = dz / l;
    hit.side = ez * hit.dx - ex * hit.dz;
  }
}

/** Distance d'un point au segment (ax, az)-(bx, bz), au carré. */
function toSegment(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
  return (x - ax - dx * t) ** 2 + (z - az - dz * t) ** 2;
}

/** Deux chemins de carrefour se gênent-ils ? */
function crossed(a: Float64Array, b: Float64Array): boolean {
  const near = T.conflict * T.conflict;
  for (let i = 0; i < a.length; i += 2) {
    for (let j = 0; j + 3 < b.length; j += 2) {
      if (toSegment(a[i], a[i + 1], b[j], b[j + 1], b[j + 2], b[j + 3]) < near) return true;
    }
  }
  return false;
}

/** Le véhicule `m` touche-t-il un rectangle attaché à la voiture ? */
function within(car: CivilCar, m: Mover, left: number, right: number, back: number, ahead: number): boolean {
  if (Math.abs(m.pos.y - car.pos.y) > 5) return false;
  const x = m.pos.x - car.pos.x;
  const z = m.pos.z - car.pos.z;
  const f = x * car.dx + z * car.dz;
  const r = z * car.dx - x * car.dz;
  return f > back - m.halfLength && f < ahead + m.halfLength && r > left - m.halfWidth && r < right + m.halfWidth;
}

/**
 * Circulation civile : quelques dizaines de voitures autour du joueur, qui respectent voies, feux et
 * priorités, freinent devant ce qui gêne et se rangent quand une sirène approche. Celles que personne
 * ne voit plus reviennent ailleurs.
 */
export class Traffic {
  /** Toutes les voitures : civiles d'abord, puis patrouilles ordinaires. */
  readonly cars: CivilCar[] = [];
  readonly patrols: CivilCar[] = [];
  readonly events = new Emitter<TrafficEvents>();
  /** Nombre de voitures civiles, puis de patrouilles, voulu. Les autres s'en vont dès qu'on ne les voit plus. */
  limit: number;
  beat: number;

  private readonly net: LaneNet;
  private readonly physics: PhysicsWorld;
  private readonly player: Mover;
  private readonly rng: Rng;
  /** Vrai si le joueur peut voir une voiture placée là. */
  private readonly visible: (x: number, y: number, z: number, yaw: number) => boolean;
  private readonly wet: boolean;
  /** Joueur, police, voiture relais : tout ce qui roule hors de la circulation. */
  private vehicles: readonly Mover[] = [];
  private sirens: readonly Siren[] = [];
  private blocked: readonly { edge: number }[] = [];
  /** Obstacles immobiles qui ne figurent pas parmi les véhicules : voitures garées déplacées. */
  private debris: readonly Mover[] = [];
  private clock = 0;
  private step = 0;
  private cursor = 0;
  private spawnIn = 0;
  /** Direction de marche du joueur, lissée : les voitures arrivent plutôt devant lui. */
  private leadX = 0;
  private leadZ = 0;
  // Ce que l'examen des obstacles a trouvé pour la voiture qui réfléchit.
  private accel = 0;
  private nearest = 0;
  private lead: Mover | null = null;
  private leadCar: CivilCar | null = null;

  constructor(net: LaneNet, physics: PhysicsWorld, player: Mover, limit: number, wet: boolean, rng: Rng, visible: (x: number, y: number, z: number, yaw: number) => boolean, beat = 0) {
    this.net = net;
    this.physics = physics;
    this.player = player;
    this.limit = limit;
    this.beat = beat;
    this.wet = wet;
    this.rng = rng;
    this.visible = visible;
    for (let i = 0; i < T.max; i++) this.cars.push(this.build(i));
    for (let i = 0; i < PATROL.max; i++) this.patrols.push(new CivilCar(T.max + i, 'patrol', 0xffffff, physics));
    this.cars.push(...this.patrols);
  }

  private build(index: number): CivilCar {
    let dice = this.rng.next();
    let kind = T.kinds[0][0];
    for (const [id, share] of T.kinds) {
      kind = id;
      dice -= share;
      if (dice < 0) break;
    }
    return new CivilCar(index, kind, this.rng.pick(CIVIL_COLORS), this.physics);
  }

  /** Cette voiture doit-elle rouler ? */
  private wanted(car: CivilCar): boolean {
    return car.police ? car.index - T.max < this.beat : car.index < this.limit;
  }

  /** Remplit les rues au départ : le joueur n'a encore rien vu, mais aucune patrouille n'est sous ses yeux. */
  fill(vehicles: readonly Mover[]): void {
    this.vehicles = vehicles;
    for (const car of this.cars) {
      if (!this.wanted(car)) continue;
      for (let n = 0; n < 12 && !car.active; n++) this.spawn(car, T.spawn.first, car.police);
    }
  }

  // --- boucle ----------------------------------------------------------------------

  /** Avant le pas physique : réflexion d'un sixième des voitures, puis avance de toutes. */
  update(dt: number, clock: number, vehicles: readonly Mover[], sirens: readonly Siren[], blocked: readonly { edge: number }[], debris: readonly Mover[]): void {
    this.clock = clock;
    this.vehicles = vehicles;
    this.sirens = sirens;
    this.blocked = blocked;
    this.debris = debris;
    this.step = (this.step + 1) % T.slices;
    const { vel } = this.player;
    this.leadX = damp(this.leadX, vel.x, 1, dt);
    this.leadZ = damp(this.leadZ, vel.z, 1, dt);
    for (const car of this.cars) {
      if (!car.active || car.free) continue;
      if (car.index % T.slices === this.step) this.think(car, dt * T.slices);
      if (car.advance(this.net, dt)) this.entered(car);
    }
    this.recycle(dt);
  }

  /** Après le pas physique. */
  postStep(dt: number): void {
    for (const car of this.cars) if (car.active && car.check(dt)) this.events.emit('crash', { car });
  }

  // --- trajet -----------------------------------------------------------------------

  private closed(way: number): boolean {
    for (const b of this.blocked) if (b.edge === way >> 1) return true;
    return false;
  }

  /** Tire au sort une sortie du sens `way`, sur les axes fréquentés et plutôt tout droit. */
  private pickExit(way: number): number {
    const exits = this.net.exits[way];
    const angles = this.net.angles[way];
    let total = 0;
    for (let pass = 0; pass < 2; pass++) {
      let dice = pass ? this.rng.next() * total : 0;
      for (let i = 0; i < exits.length; i++) {
        const w = this.closed(exits[i]) ? 0.001 : T.appeal[this.net.edge(exits[i]).type] * (Math.abs(angles[i]) < STRAIGHT ? T.straight : 1);
        if (!pass) total += w;
        else if ((dice -= w) <= 0) return i;
      }
    }
    return exits.length - 1;
  }

  /** Choisit la rue qui suivra `next`, et la file à prendre dans `next`. */
  private plan(car: CivilCar): void {
    const i = this.pickExit(car.next);
    car.after = this.net.exits[car.next][i];
    car.nextAngle = this.net.angles[car.next][i];
    car.nextLane = this.net.laneFor(car.next, car.nextAngle, this.rng.next());
  }

  /** Choisit les deux prochaines rues depuis le sens et la file actuels. */
  private route(car: CivilCar): void {
    const { net } = this;
    const exits = net.exits[car.way];
    let i = this.pickExit(car.way);
    // La file impose le côté : à gauche on ne tourne pas à droite, et l'inverse.
    for (let n = 0; n < exits.length && net.laneCount(car.way) > 1; n++) {
      const a = net.angles[car.way][i];
      if (car.lane === 0 ? a <= STRAIGHT : a >= -STRAIGHT) break;
      i = (i + 1) % exits.length;
    }
    car.next = exits[i];
    car.angle = net.angles[car.way][i];
    this.plan(car);
  }

  private entered(car: CivilCar): void {
    car.next = car.after;
    car.angle = car.nextAngle;
    this.plan(car);
  }

  /** Change de file sans saut : la voiture garde sa place et glisse vers sa nouvelle voie. */
  private changeLane(car: CivilCar, lane: number): void {
    const { net } = this;
    car.shift += net.offset(car.way, car.lane) - net.offset(car.way, lane);
    car.lane = lane;
    car.wantedShift = 0;
    car.stuck = 0;
    this.route(car);
  }

  // --- réflexion ----------------------------------------------------------------------

  private think(car: CivilCar, dt: number): void {
    const { net } = this;
    if (car.node >= 0 && !car.turning) {
      // Carrefour libéré une fois l'arrière sorti, ou rendu si quelque chose empêche d'y entrer.
      const left = net.end[car.way] !== car.node;
      if (left ? car.clearOf(net) > 0.5 : car.stuck > T.standoff) {
        car.node = -1;
        if (!left) this.route(car);
      }
    }
    if (!car.turning && car.node < 0 && this.closed(car.next) && net.exits[car.way].length > 1) this.route(car);
    this.listen(car, dt);
    car.ignoreFor -= dt;
    if (car.ignoreFor <= 0) car.ignored = null;
    car.honkIn -= dt;

    const v = car.speed;
    this.trace(car, T.look.base + v * T.look.time + (v * v) / (2 * T.brake));
    // Vitesse permise ici, en tenant compte des virages et des rues qui suivent.
    let allowed = pv[0];
    for (let i = 1; i < count; i++) allowed = Math.min(allowed, Math.sqrt(pv[i] * pv[i] + 2 * T.brake * Math.max(0, pd[i] - 1)));
    if (car.passing) allowed = Math.min(allowed, T.pass.speed);
    if (car.yielding) allowed = this.pulledOver(car) ? 0 : Math.min(allowed, T.siren.speed);
    let accel = v > allowed ? -T.brake * Math.min(T.settle.most, T.settle.base + (v - allowed) / T.settle.down) : T.accel * Math.min(1, (allowed - v) / T.settle.up);

    const line = this.junction(car, dt);
    accel = Math.min(accel, line);
    this.scan(car);
    accel = Math.min(accel, this.accel);
    car.accel = clamp(accel, -T.hardBrake, T.accel);

    // Attente derrière quelqu'un, et non à un feu ou à un carrefour.
    if (v < 0.3 && this.accel < 0.15 && this.accel <= line && !car.yielding) {
      car.stuck += dt;
      if (this.lead && !car.passing) this.unblock(car, this.lead, dt);
    } else if (v > 1) car.stuck = 0;
    const turnSoon = car.turning || net.to[car.way] - car.s < T.signal.before;
    car.blink = turnSoon && Math.abs(car.angle) > STRAIGHT ? Math.sign(car.angle) : car.yielding || car.shift > T.signal.shift ? 1 : car.passing || car.shift < -T.signal.shift ? -1 : 0;
  }

  /** Rangée sur le côté, on reste à l'arrêt tant que la sirène est proche. */
  private pulledOver(car: CivilCar): boolean {
    if (car.turning || Math.abs(car.wantedShift - car.shift) > 0.08) return false;
    for (const s of this.sirens) {
      if (s.active && s.siren && Math.hypot(s.mover.pos.x - car.pos.x, s.mover.pos.z - car.pos.z) < T.siren.wait) return true;
    }
    return false;
  }

  /** Sirènes : chacun réagit avec son délai, se range à droite, puis repart quand c'est calme. */
  private listen(car: CivilCar, dt: number): void {
    const { net } = this;
    let near = false;
    for (const s of this.sirens) {
      if (!s.active || !s.siren) continue;
      const { pos } = s.mover;
      if (Math.hypot(pos.x - car.pos.x, pos.z - car.pos.z) < T.siren.range && Math.abs(pos.y - car.pos.y) < T.siren.height) near = true;
    }
    if (near) {
      car.alerted += dt;
      car.calm = 0;
    } else {
      car.calm += dt;
      if (car.calm > T.siren.resume) car.alerted = 0;
    }
    const yielding = car.alerted > car.reaction;
    if (yielding && !car.turning && !car.passing) {
      if (car.lane < net.laneCount(car.way) - 1 && this.laneFree(car, car.lane + 1)) this.changeLane(car, car.lane + 1);
      car.wantedShift = this.curbShift(car);
    } else if (car.yielding && !yielding) car.wantedShift = 0;
    car.yielding = yielding;
  }

  /** Remplit la trajectoire devant l'essieu avant, avec la vitesse que permet chaque point. */
  private trace(car: CivilCar, reach: number): void {
    const { net } = this;
    let stage = car.turning ? 1 : 0;
    let way = car.way;
    let from = car.turning ? car.t : car.s;
    let c = car.turning ? car.curve : bent;
    let span = car.turning ? c.length * (1 - car.t) : net.to[way] - car.s;
    let lane = car.lane;
    let base = 0;
    const cruise = car.pace * (this.wet ? T.wetPace : 1);
    count = 0;
    for (let i = 0; i < T.points; i++) {
      const d = i * T.step;
      if (d > reach && i > 2) break;
      while (d - base > span && stage < 5) {
        base += span;
        stage++;
        if (stage === 1 || stage === 3) {
          const next = stage === 1 ? car.next : car.after;
          const nextLane = stage === 1 ? car.nextLane : Math.min(car.nextLane, net.laneCount(next) - 1);
          const right = net.offset(way, lane);
          net.point(way, net.to[way], right, point);
          const { x, z } = point;
          net.point(way, net.to[way] + T.step / 5, right, point);
          const l = Math.hypot(point.x - x, point.z - z) || 1;
          c = bent;
          bend(c, net, x, z, (point.x - x) / l, (point.z - z) / l, next, nextLane);
          from = 0;
          span = c.length;
          way = next;
          lane = nextLane;
        } else {
          // Entrée dans la rue suivante : `way` et `lane` la désignent déjà.
          if (stage === 2) {
            way = car.next;
            lane = car.nextLane;
          }
          from = net.from[way];
          span = net.to[way] - from;
        }
      }
      if (stage >= 5) break;
      const u = d - base;
      if (stage & 1) {
        const t = Math.min(1, from + u / c.length);
        const k = 1 - t;
        px[i] = k * k * c.ax + 2 * k * t * c.cx + t * t * c.bx;
        pz[i] = k * k * c.az + 2 * k * t * c.cz + t * t * c.bz;
      } else {
        // L'écart voulu est atteint après quelques mètres.
        const right = net.offset(way, lane) + (stage === 0 ? car.wantedShift + (car.shift - car.wantedShift) * Math.exp(-d / 7) : 0);
        net.point(way, from + u, right, point);
        px[i] = point.x;
        pz[i] = point.z;
      }
      pd[i] = d;
      pv[i] = net.edge(way).speed * cruise;
      count = i + 1;
    }
    // Virages : vitesse selon le rayon mesuré sur trois points.
    for (let i = 1; i + 1 < count; i++) {
      const ax = px[i] - px[i - 1];
      const az = pz[i] - pz[i - 1];
      const bx = px[i + 1] - px[i];
      const bz = pz[i + 1] - pz[i];
      const angle = Math.abs(Math.atan2(az * bx - ax * bz, ax * bx + az * bz));
      if (angle > 0.04) pv[i] = Math.min(pv[i], Math.max(T.turnSpeed, Math.sqrt((T.lateral * T.step) / angle)));
    }
  }

  // --- obstacles -----------------------------------------------------------------------

  /** Examine tout ce qui gêne sur la trajectoire : `accel`, `lead` et `leadCar` en gardent le résultat. */
  private scan(car: CivilCar): void {
    this.accel = T.accel;
    this.nearest = Infinity;
    this.lead = this.leadCar = null;
    for (const o of this.cars) if (o !== car && o.active) this.weigh(car, o, o);
    for (const m of this.vehicles) this.weigh(car, m, null);
    for (const m of this.debris) this.weigh(car, m, null);
    // Danger passé : on revient dans l'axe.
    if (!car.passing && !car.yielding && !car.turning && this.accel > 0) car.wantedShift = 0;
  }

  /** Effet d'un véhicule sur la conduite de `car`. `other` : le même, s'il s'agit d'un civil. */
  private weigh(car: CivilCar, m: Mover, other: CivilCar | null): void {
    const ox = m.pos.x - car.pos.x;
    const oz = m.pos.z - car.pos.z;
    const reach = pd[count - 1] + 8;
    if (ox > reach || ox < -reach || oz > reach || oz < -reach) return;
    const far = Math.hypot(ox, oz);
    if (far > reach || Math.abs(m.pos.y - car.pos.y) > 2.6 + far * 0.16) return;
    const v = car.speed;
    project(m.pos.x, m.pos.z);
    const c = Math.abs(Math.sin(m.yaw) * hit.dx + Math.cos(m.yaw) * hit.dz);
    const s = Math.sqrt(Math.max(0, 1 - c * c));
    const need = car.halfWidth + m.halfWidth * c + m.halfLength * s;
    const long = m.halfLength * c + m.halfWidth * s;
    const along = m.vel.x * hit.dx + m.vel.z * hit.dz;
    const gap = hit.along - car.nose - long;
    if (m === car.passing) {
      // Dépassé : on se rabat.
      if (hit.along + long < -car.tail) {
        car.passing = null;
        car.wantedShift = 0;
      }
      return;
    }
    if (m === car.ignored) return;
    if (gap > -1.2 && Math.abs(hit.side) < need + T.margin) {
      const fixed = other ? other.free : Math.abs(along) < 0.6;
      this.accel = Math.min(this.accel, follow(v, gap, v - along, fixed ? T.pass.gap : T.gap));
      if (gap < this.nearest) {
        this.nearest = gap;
        this.lead = m;
        this.leadCar = other;
      }
      // Face à face : on se serre à droite, on freine à fond, on prévient.
      if (along < -3 && gap / (v - along) < T.headOn) {
        this.accel = -T.hardBrake;
        if (!car.turning && !car.passing) car.wantedShift = Math.max(car.wantedShift, this.curbShift(car));
        if (m === this.player) this.honk(car);
      }
      return;
    }
    if (other || Math.hypot(m.vel.x, m.vel.z) < T.foreseeSpeed) return;
    // Un véhicule va couper la route : on freine avant qu'il y soit.
    for (let k = 0; k < T.foresee.length; k++) {
      const t = T.foresee[k];
      project(m.pos.x + m.vel.x * t, m.pos.z + m.vel.z * t);
      const room = hit.along - car.nose - long;
      if (room < 0 || Math.abs(hit.side) >= need) continue;
      const a = follow(v, room, v - Math.max(0, along), T.gap * 0.6);
      this.accel = Math.min(this.accel, a);
      if (m === this.player && a < -T.honkHard.brake && v > T.honkHard.speed) this.honk(car);
    }
  }

  /** Écart qui amène la voiture contre le trottoir ou les voitures garées (m). */
  private curbShift(car: CivilCar): number {
    const { net } = this;
    return Math.max(0, net.rightEdge[car.way] - T.siren.curbGap - car.halfWidth - net.offset(car.way, car.lane));
  }

  private honk(car: CivilCar): void {
    if (car.honkIn > 0 || car.police) return;
    car.honkIn = T.honkEvery;
    this.events.emit('honk', { car });
  }

  /** Arrêtée derrière quelqu'un : klaxon, changement de file, contournement, ou fin d'une attente mutuelle. */
  private unblock(car: CivilCar, lead: Mover, dt: number): void {
    const civil = this.leadCar;
    if (this.nearest > 9) return;
    if (lead === this.player && car.stuck > T.honkAfter) this.honk(car);
    if (civil && !civil.free) {
      // Deux voitures se bloquent l'une l'autre : la première des deux ignore l'autre un instant.
      if (car.stuck > T.standoff + car.index * dt && civil.speed < 0.3 && this.facing(civil, car)) {
        car.ignored = civil;
        car.ignoreFor = T.standoffFor;
      }
      return;
    }
    if (car.stuck < T.pass.after || car.turning || Math.hypot(lead.vel.x, lead.vel.z) > 0.6) return;
    const { net } = this;
    const lanes = net.laneCount(car.way);
    if (lanes > 1) {
      const other = car.lane === 0 ? 1 : 0;
      if (this.laneFree(car, other)) return this.changeLane(car, other);
    }
    this.overtake(car, lead);
  }

  /** L'autre voiture a-t-elle celle-ci devant elle ? */
  private facing(other: CivilCar, car: CivilCar): boolean {
    const dx = car.pos.x - other.pos.x;
    const dz = car.pos.z - other.pos.z;
    const l = Math.hypot(dx, dz) || 1;
    return l < 11 && (dx * other.dx + dz * other.dz) / l > 0.35;
  }

  /** Aucun véhicule sur la file voisine, devant ni derrière. */
  private laneFree(car: CivilCar, lane: number): boolean {
    const { net } = this;
    const side = net.offset(car.way, lane) - net.offset(car.way, car.lane) - car.shift;
    return this.bandFree(car, side - 1.7, side + 1.7, -T.laneRoom.behind, T.laneRoom.ahead, null);
  }

  /** Aucun véhicule dans un rectangle attaché à la voiture : de `left` à `right`, de `back` à `ahead`. */
  private bandFree(car: CivilCar, left: number, right: number, back: number, ahead: number, except: Mover | null): boolean {
    for (const m of this.cars) if (m !== car && m !== except && m.active && within(car, m, left, right, back, ahead)) return false;
    for (const m of this.vehicles) if (m !== except && within(car, m, left, right, back, ahead)) return false;
    for (const m of this.debris) if (m !== except && within(car, m, left, right, back, ahead)) return false;
    return true;
  }

  /** Contourne un obstacle immobile, par la gauche ou par la droite, si la voie est libre assez loin. */
  private overtake(car: CivilCar, lead: Mover): void {
    const { net } = this;
    const { clear, margin } = T.pass;
    // Il faut avoir fini avant le carrefour.
    if (net.stop[car.way] - car.s < 9) return;
    const x = lead.pos.x - car.fx;
    const z = lead.pos.z - car.fz;
    const base = net.offset(car.way, car.lane);
    const at = z * car.dx - x * car.dz + car.shift;
    const s = Math.abs(Math.sin(lead.yaw - car.yaw));
    const half = lead.halfWidth * Math.sqrt(1 - s * s) + lead.halfLength * s + car.halfWidth + margin;
    const toLeft = at - half;
    const toRight = at + half;
    const canLeft = base + toLeft - car.halfWidth > net.leftEdge[car.way] + 0.2;
    const canRight = base + toRight + car.halfWidth < net.rightEdge[car.way] - 0.1;
    const go = canRight && (!canLeft || toRight < -toLeft) ? toRight : canLeft ? toLeft : 0;
    if (go === 0) return;
    const from = Math.min(go - car.shift, 0) - car.halfWidth;
    const to = Math.max(go - car.shift, 0) + car.halfWidth;
    if (!this.bandFree(car, go < 0 ? from : car.halfWidth, go < 0 ? -car.halfWidth : to, -4, go < 0 ? clear : 14, lead)) return;
    car.passing = lead;
    car.wantedShift = go;
    car.stuck = 0;
  }

  // --- carrefours ------------------------------------------------------------------------

  /** Accélération imposée par le prochain carrefour. */
  private junction(car: CivilCar, dt: number): number {
    const { net } = this;
    if (car.turning || !net.crossing[car.way]) return this.beyond(car);
    const node = net.end[car.way];
    const v = car.speed;
    const gap = net.stop[car.way] - car.s - car.nose;
    if (car.node === node) {
      // Le feu a changé pendant l'approche : on rend le passage si l'on peut encore s'arrêter.
      if (gap < 0 || this.lamp(car.way, node) === 'green' || (v * v) / (2 * T.brake * T.amberBrake) > gap) return this.beyond(car);
      car.node = -1;
    }
    if (gap > (v * v) / (2 * T.brake) + v * T.approach.time + T.approach.base) return T.accel;
    if (car.node < 0 && this.mayEnter(car, node, gap)) {
      car.node = node;
      car.origin = car.way;
      car.originLane = car.lane;
      car.waited = 0;
      return T.accel;
    }
    if (v < 1) car.waited += dt;
    return follow(v, Math.max(gap, 0.02), v, T.lineGap);
  }

  /** Feu de la rue suivante, quand elle est trop courte pour freiner une fois dedans. */
  private beyond(car: CivilCar): number {
    const { net } = this;
    const { next, speed: v } = car;
    if (this.lamp(next, net.end[next]) === 'green') return T.accel;
    let gap = net.stop[next] - net.from[next] - car.nose;
    if (car.turning) gap += (1 - car.t) * car.curve.length;
    else {
      net.point(car.way, net.to[car.way], net.offset(car.way, car.lane), point);
      const { x, z } = point;
      net.point(next, net.from[next], net.offset(next, car.nextLane), point);
      gap += net.to[car.way] - car.s + Math.hypot(point.x - x, point.z - z);
    }
    const needed = (v * v) / (2 * T.brake);
    if (gap > needed + v * T.approach.time + T.approach.base || (needed / T.amberBrake > gap && this.lamp(next, net.end[next]) === 'amber')) return T.accel;
    return follow(v, Math.max(gap, 0.02), v, T.lineGap);
  }

  /** Feu présenté à l'arrivée d'un sens ; vert s'il n'y en a pas. */
  private lamp(way: number, node: number): Light {
    const g = this.net.light[way];
    return g ? lightAt(node, (g - 1) as 0 | 1, this.clock) : 'green';
  }

  private mayEnter(car: CivilCar, node: number, gap: number): boolean {
    const { net } = this;
    const v = car.speed;
    const inside = gap < -1;
    if (car.yielding && !inside) return false;
    if (!inside) {
      const light = this.lamp(car.way, node);
      // À l'orange, on ne passe que s'il est trop tard pour s'arrêter.
      if (light === 'red' || (light === 'amber' && gap > (v * v) / (2 * T.brake * T.amberBrake))) return false;
    }
    if (!this.exitRoom(car)) return false;
    const lost = car.waited > T.patience;
    // Rue suivante plus courte que la voiture, feu rouge au bout : on ne bouche pas le carrefour.
    const { next } = car;
    if (!lost && !inside && net.stop[next] - net.from[next] < car.halfLength * 2 && this.lamp(next, net.end[next]) === 'red') return false;
    this.crossingPath(car);
    for (const o of this.cars) {
      if (o === car || !o.active || o.free) continue;
      if (o.node === node) {
        // Déjà engagée : on ne coupe pas son chemin. Deux voitures de la même file se suivent.
        if ((o.origin !== car.way || o.originLane !== car.lane) && crossed(car.crossing, o.crossing)) return false;
      } else if (!lost && !inside && o.node < 0 && !o.turning && o.way !== car.way && net.end[o.way] === node && this.goesFirst(o, car, node)) return false;
    }
    if (inside) return true;
    // Joueur ou police lancés vers le carrefour : on les laisse passer.
    const n = net.graph.nodes[node];
    for (const m of this.vehicles) {
      const w = Math.hypot(m.vel.x, m.vel.z);
      if (w < T.rush.speed || Math.abs(m.pos.y - n.y) > 4) continue;
      const t = clamp(((n.x - m.pos.x) * m.vel.x + (n.z - m.pos.z) * m.vel.z) / (w * w), 0, T.rush.time);
      if (Math.hypot(m.pos.x + m.vel.x * t - n.x, m.pos.z + m.vel.z * t - n.z) < T.rush.radius) return false;
    }
    return true;
  }

  /** Une autre voiture qui arrive a-t-elle la priorité ? */
  private goesFirst(o: CivilCar, car: CivilCar, node: number): boolean {
    const { net } = this;
    const gap = net.stop[o.way] - o.s - o.nose;
    if (o.yielding || gap / Math.max(o.speed, 2) > T.giveWay || this.lamp(o.way, node) !== 'green') return false;
    const mine = net.edge(car.way);
    const theirs = net.edge(o.way);
    let first: boolean;
    if (net.light[car.way] || net.light[o.way]) first = car.angle < -STRAIGHT && o.angle >= -STRAIGHT;
    else if (theirs.speed !== mine.speed) first = theirs.speed > mine.speed;
    // Rues équivalentes : priorité à droite.
    else first = o.dx * -car.dz + o.dz * car.dx < -0.5;
    if (!first) return false;
    this.crossingPath(o);
    return crossed(car.crossing, o.crossing);
  }

  /** Sept points du chemin de la voiture dans le carrefour. */
  private crossingPath(car: CivilCar): void {
    const { net } = this;
    const right = net.offset(car.way, car.lane);
    net.point(car.way, net.to[car.way], right, point);
    const { x, z } = point;
    net.point(car.way, net.to[car.way] + 0.6, right, point);
    const l = Math.hypot(point.x - x, point.z - z) || 1;
    bend(bent, net, x, z, (point.x - x) / l, (point.z - z) / l, car.next, car.nextLane);
    const out = car.crossing;
    for (let i = 0; i < 7; i++) {
      const t = i / 6;
      const k = 1 - t;
      out[i * 2] = k * k * bent.ax + 2 * k * t * bent.cx + t * t * bent.bx;
      out[i * 2 + 1] = k * k * bent.az + 2 * k * t * bent.cz + t * t * bent.bz;
    }
  }

  /** Assez de place dans la rue suivante pour ne pas bloquer le carrefour ? */
  private exitRoom(car: CivilCar): boolean {
    const { net } = this;
    const length = net.to[car.next] - net.from[car.next];
    let room = length;
    net.point(car.next, net.from[car.next] + 4, net.offset(car.next, car.nextLane), point);
    for (const o of this.cars) {
      if (o === car || !o.active) continue;
      if (o.free) {
        if (Math.hypot(o.pos.x - point.x, o.pos.z - point.z) < 4) return false;
        continue;
      }
      // Une voiture qui avance libère la place.
      if (!o.turning && o.way === car.next && o.lane === car.nextLane) room = Math.min(room, o.clearOf(net) + o.speed * 1.6);
      else if (o.next === car.next && o.nextLane === car.nextLane && (o.turning || o.node === net.end[o.way])) room = Math.min(room, o.speed * 1.6 + 1);
    }
    return room >= Math.min(length, car.halfLength * 2 + T.gap);
  }

  // --- apparition et retrait ----------------------------------------------------------------

  private hidden(car: CivilCar): boolean {
    return !this.visible(car.pos.x, car.pos.y, car.pos.z, car.yaw);
  }

  /** Une voiture par passage : on retire celles qui ne servent plus, on en place d'autres. */
  private recycle(dt: number): void {
    this.spawnIn -= dt;
    if (this.spawnIn > 0) return;
    this.spawnIn = T.spawn.every;
    const n = this.cars.length;
    this.cursor = (this.cursor + 1) % n;
    this.review(this.cars[this.cursor], T.spawn.every * n);
    for (let i = 0; i < n; i++) {
      const car = this.cars[(this.cursor + i) % n];
      if (car.active || !this.wanted(car)) continue;
      this.spawn(car, T.spawn.min, true);
      break;
    }
  }

  /** Retire une voiture trop loin, en trop, bloquée ou percutée, mais seulement si personne ne la voit. */
  private review(car: CivilCar, since: number): void {
    if (!car.active) return;
    if (car.pos.y < -14) return car.leave();
    const { pos } = this.player;
    const far = Math.hypot(car.pos.x - pos.x, car.pos.z - pos.z) > T.spawn.far;
    const useless = far || !this.wanted(car) || car.stuck > T.jammed || (!car.free && this.closed(car.way));
    if (!useless && !car.free) return;
    const hidden = this.hidden(car);
    car.hiddenFor = hidden ? car.hiddenFor + since : 0;
    if (hidden && (useless || car.hiddenFor > T.stale)) return car.leave();
    if (!car.free) return;
    car.restFor = car.speed < T.recover.still ? car.restFor + since : 0;
    if (car.restFor > T.recover.after && car.shock < T.recover.shock) this.rejoin(car);
  }

  /** Un conducteur à peine bousculé reprend sa route, s'il est resté à peu près dans l'axe de la rue. */
  private rejoin(car: CivilCar): void {
    const { net } = this;
    const R = T.recover;
    const { rot, pos, yaw } = car;
    if (1 - 2 * (rot.x * rot.x + rot.z * rot.z) < R.upright) return;
    const dx = Math.sin(yaw);
    const dz = Math.cos(yaw);
    const x = pos.x + (dx * car.dims.wheelbase) / 2;
    const z = pos.z + (dz * car.dims.wheelbase) / 2;
    const at = net.graph.nearest(x, pos.y, z, road);
    if (at.edge < 0) return;
    const e = net.graph.edges[at.edge];
    for (const back of [0, 1]) {
      const way = e.id * 2 + back;
      const s = back ? e.length - at.s : at.s;
      if (!net.exits[way].length || this.closed(way) || s < net.from[way] + 1 || s > net.stop[way] - car.nose) continue;
      net.point(way, s, 0, point);
      const { x: px, z: pz } = point;
      net.point(way, s + 1, 0, point);
      const l = Math.hypot(point.x - px, point.z - pz) || 1;
      const tx = (point.x - px) / l;
      const tz = (point.z - pz) / l;
      if (dx * tx + dz * tz < Math.cos(R.angle)) continue;
      const right = -(x - px) * tz + (z - pz) * tx;
      let lane = 0;
      for (let i = 1; i < net.laneCount(way); i++) if (Math.abs(net.offset(way, i) - right) < Math.abs(net.offset(way, lane) - right)) lane = i;
      const shift = right - net.offset(way, lane);
      if (Math.abs(shift) > R.side) continue;
      car.way = way;
      car.lane = lane;
      car.s = s;
      car.shift = shift;
      this.route(car);
      car.resume(net);
      return;
    }
  }

  /** Cherche une place hors de vue et y lance la voiture. */
  private spawn(car: CivilCar, near: number, unseen: boolean): void {
    const { net, rng, player } = this;
    const S = T.spawn;
    const min = car.police ? Math.max(near, PATROL.spawn.min) : near;
    for (let n = 0; n < S.tries; n++) {
      const way = net.ways[Math.floor(rng.next() * net.ways.length)];
      const e = net.edge(way);
      if (rng.next() > T.appeal[e.type] || this.closed(way)) continue;
      const from = net.from[way] + car.tail;
      const to = net.stop[way] - car.nose - 7;
      if (to <= from) continue;
      const s = rng.range(from, to);
      const lane = Math.floor(rng.next() * net.laneCount(way));
      net.point(way, s, net.offset(way, lane), point);
      const { x, z } = point;
      const dx = x - player.pos.x;
      const dz = z - player.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < min || d > S.max) continue;
      // Plutôt là où va le joueur.
      const pace = Math.hypot(this.leadX, this.leadZ);
      if (pace > T.spawn.behind.pace && (dx * this.leadX + dz * this.leadZ) / (d * pace) < 0 && rng.next() < T.spawn.behind.skip) continue;
      if (!this.apart(x, z) || (car.police && !this.alone(x, z))) continue;
      net.point(way, s + 1, net.offset(way, lane), point);
      // Vue depuis le milieu de la voiture : `s` est la place de l'essieu avant.
      const back = car.dims.wheelbase / 2;
      const [tx, tz] = [point.x - x, point.z - z];
      if (unseen && this.visible(x - tx * back, net.height(way, x, z), z - tz * back, Math.atan2(tx, tz))) continue;
      car.way = way;
      car.lane = lane;
      car.s = s;
      car.pace = rng.range(T.pace[0], T.pace[1]);
      car.reaction = rng.range(T.siren.reaction[0], T.siren.reaction[1]);
      this.route(car);
      car.enter(net, e.speed * car.pace * T.spawn.speed);
      return;
    }
  }

  private apart(x: number, z: number): boolean {
    for (const o of this.cars) if (o.active && Math.hypot(o.pos.x - x, o.pos.z - z) < T.spawn.apart) return false;
    for (const m of this.vehicles) if (Math.hypot(m.pos.x - x, m.pos.z - z) < T.spawn.apart) return false;
    return true;
  }

  /** Aucune autre patrouille tout près : elles se répartissent dans la ville. */
  private alone(x: number, z: number): boolean {
    for (const o of this.patrols) if (o.active && Math.hypot(o.pos.x - x, o.pos.z - z) < PATROL.spawn.apart) return false;
    return true;
  }

  /** Fait place nette pour la police. `false` si une voiture que le joueur voit occupe les lieux. */
  vacate(x: number, z: number, radius: number, must: number): boolean {
    for (const car of this.cars) {
      if (!car.active) continue;
      const d = Math.hypot(car.pos.x - x, car.pos.z - z);
      if (d > radius) continue;
      if (this.hidden(car)) car.leave();
      else if (d < must) return false;
    }
    return true;
  }

  get active(): number {
    let n = 0;
    for (const c of this.cars) if (c.active) n++;
    return n;
  }

  dispose(): void {
    this.events.clear();
    for (const c of this.cars) c.dispose(this.physics);
    this.cars.length = 0;
  }
}
