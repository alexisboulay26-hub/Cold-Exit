import { GAIT, LOOK, WALKERS, WARDROBE, type Outfit } from '../config/people';
import { FILTER } from '../config/physics';
import { CITY } from '../config/city';
import { approach, clamp, lerp, TAU, vec3, wrapAngle } from '../core/math';
import type { Rng } from '../core/rng';
import type { PhysicsWorld } from '../physics/world';
import { terrainHeight } from '../world/terrain';
import type { Walk, Walks } from '../world/walks';
import type { Mover } from './driver';

const W = WALKERS;
const AWAY = -400;
/** Rayon d'un piéton (m), et hauteur où l'on cherche un mur avant de plonger. */
const BODY = 0.3;
const CHEST = 0.75;

export type WalkerState = 'walk' | 'stand' | 'dive' | 'back';

const found = { i: 0 };
const spot = { x: 0, z: 0 };

/** Un passant. Il n'a pas de corps physique : rien ne peut le heurter. */
export class Walker implements Mover {
  readonly index: number;
  readonly outfit: Outfit;
  readonly halfLength = BODY;
  readonly halfWidth = BODY;
  active = false;
  state: WalkerState = 'walk';
  readonly pos = vec3(0, AWAY, 0);
  readonly prevPos = vec3(0, AWAY, 0);
  readonly vel = { x: 0, z: 0 };
  yaw = 0;
  prevYaw = 0;
  /** Foulée (rad), allure (0 à 2), plongeon (0 debout, 1 à plat). */
  phase = 0;
  gait = 0;
  dive = 0;
  prevDive = 0;

  walk: Walk | null = null;
  /** Point quitté, avancée vers le suivant (m), sens du tour, place entre la façade et la chaussée (0 à 1). */
  i = 0;
  s = 0;
  dir: 1 | -1 = 1;
  lane = 0.5;
  pace = 1.3;
  speed = 0;
  /** Temps dans l'état courant, durée d'un arrêt, frayeur restante (s). */
  time = 0;
  wait = 0;
  scared = 0;
  /** Direction et distance restante du plongeon. */
  dx = 0;
  dz = 0;
  left = 0;
  rush = 0;
  /** Hors du trottoir, sur la chaussée : les voitures doivent s'arrêter. */
  onRoad = false;

  constructor(index: number, outfit: Outfit) {
    this.index = index;
    this.outfit = outfit;
  }
}

/** Place sur le trottoir : point du trajet et passage libre à cet endroit. */
function place(w: Walker, out: { x: number; z: number }): void {
  const walk = w.walk as Walk;
  const j = (w.i + 1) % walk.count;
  const t = clamp(w.s / (walk.length[w.i] || 1), 0, 1);
  const oa = lerp(walk.lo[w.i], walk.hi[w.i], w.lane);
  const ob = lerp(walk.lo[j], walk.hi[j], w.lane);
  out.x = lerp(walk.x[w.i] + walk.nx[w.i] * oa, walk.x[j] + walk.nx[j] * ob, t);
  out.z = lerp(walk.z[w.i] + walk.nz[w.i] * oa, walk.z[j] + walk.nz[j] * ob, t);
}

/**
 * Les passants autour du joueur. Ils font le tour des pâtés de maisons sans traverser, s'arrêtent devant
 * les vitrines, et plongent hors de la trajectoire de tout véhicule qui monte vers eux.
 */
export class Walkers {
  readonly list: Walker[] = [];
  /** Passants tombés sur la chaussée : un obstacle pour la circulation. */
  readonly onRoad: Walker[] = [];
  /** Nombre voulu. */
  limit: number;
  /** Sauvetages de dernière seconde (mesure de développement). */
  saves = 0;

  private readonly walks: Walks;
  private readonly physics: PhysicsWorld;
  private readonly player: Mover;
  private readonly rng: Rng;
  private readonly visible: (x: number, y: number, z: number, yaw: number) => boolean;
  private vehicles: readonly Mover[] = [];
  /** Voitures civiles percutées ou déplacées, qui glissent peut-être encore ; puis toutes celles qui roulent. */
  private wrecks: readonly Mover[] = [];
  private traffic: readonly Mover[] = [];
  private step = 0;
  private cursor = 0;
  private spawnIn = 0;

  constructor(walks: Walks, physics: PhysicsWorld, player: Mover, limit: number, rng: Rng, visible: (x: number, y: number, z: number, yaw: number) => boolean) {
    this.walks = walks;
    this.physics = physics;
    this.player = player;
    this.limit = limit;
    this.rng = rng;
    this.visible = visible;
    for (let i = 0; i < W.max; i++) this.list.push(new Walker(i, this.dress()));
  }

  private dress(): Outfit {
    const { rng } = this;
    const look = (rng.chance(WARDROBE.longHair) ? LOOK.longHair : 0) + (rng.chance(WARDROBE.coat) ? LOOK.coat : 0) + (rng.chance(WARDROBE.bag) ? LOOK.bag : 0);
    return { skin: rng.pick(WARDROBE.skin), hair: rng.pick(WARDROBE.hair), top: rng.pick(WARDROBE.top), low: rng.pick(WARDROBE.low), look };
  }

  /** Peuple les abords au départ. */
  fill(vehicles: readonly Mover[]): void {
    this.vehicles = vehicles;
    for (const w of this.list) {
      if (w.index >= this.limit) break;
      for (let n = 0; n < 10 && !w.active; n++) this.spawn(w, W.spawn.first, false);
    }
  }

  update(dt: number, vehicles: readonly Mover[], wrecks: readonly Mover[], traffic: readonly Mover[]): void {
    this.vehicles = vehicles;
    this.wrecks = wrecks;
    this.traffic = traffic;
    this.step = (this.step + 1) % 3;
    this.onRoad.length = 0;
    for (const w of this.list) {
      if (!w.active) continue;
      w.prevPos.x = w.pos.x;
      w.prevPos.y = w.pos.y;
      w.prevPos.z = w.pos.z;
      w.prevYaw = w.yaw;
      w.prevDive = w.dive;
      w.time += dt;
      if (w.index % 3 === this.step) this.watch(w);
      if (w.state === 'dive') this.tumble(w, dt);
      else this.stroll(w, dt);
      this.keepOut(w);
      w.vel.x = (w.pos.x - w.prevPos.x) / dt;
      w.vel.z = (w.pos.z - w.prevPos.z) / dt;
      if (w.onRoad) this.onRoad.push(w);
    }
    this.recycle(dt);
  }

  // --- promenade -------------------------------------------------------------------

  private stroll(w: Walker, dt: number): void {
    const { rng } = this;
    w.scared = Math.max(0, w.scared - dt);
    w.dive = 0;
    if (w.state === 'back') {
      // Relevé loin de son trajet : il rejoint le trottoir.
      place(w, spot);
      const dx = spot.x - w.pos.x;
      const dz = spot.z - w.pos.z;
      const l = Math.hypot(dx, dz);
      w.speed = approach(w.speed, w.scared > 0 ? W.run : w.pace * W.hurry, 6 * dt);
      const d = Math.min(l, w.speed * dt);
      if (l > 0.02) {
        w.pos.x += (dx / l) * d;
        w.pos.z += (dz / l) * d;
        this.face(w, Math.atan2(dx, dz), dt);
      }
      if (l < 0.12) {
        w.state = 'walk';
        w.onRoad = false;
      }
      this.stand(w);
      return this.stride(w, d, dt);
    }
    if (w.state === 'stand') {
      w.speed = 0;
      if (w.time > w.wait || w.scared > 0) w.state = 'walk';
      return this.stride(w, 0, dt);
    }
    if (w.scared <= 0 && rng.next() < W.stop.chance * dt) {
      w.state = 'stand';
      w.time = 0;
      w.wait = rng.range(W.stop.time[0], W.stop.time[1]);
      return;
    }
    w.speed = approach(w.speed, w.scared > 0 ? W.run : w.pace, W.start * dt);
    this.advance(w, w.speed * dt);
    place(w, spot);
    const dx = spot.x - w.pos.x;
    const dz = spot.z - w.pos.z;
    const d = Math.hypot(dx, dz);
    w.pos.x = spot.x;
    w.pos.z = spot.z;
    if (d > 0.002) this.face(w, Math.atan2(dx, dz), dt);
    this.stand(w);
    this.stride(w, d, dt);
  }

  /** Avance le long du tour, et fait demi-tour devant un passage fermé. */
  private advance(w: Walker, d: number): void {
    const walk = w.walk as Walk;
    w.s += d * w.dir;
    if (w.s > walk.length[w.i]) {
      const next = (w.i + 1) % walk.count;
      if (walk.shut[next]) {
        w.dir = -1;
        w.s = walk.length[w.i];
      } else {
        w.s -= walk.length[w.i];
        w.i = next;
      }
    } else if (w.s < 0) {
      const before = (w.i + walk.count - 1) % walk.count;
      if (walk.shut[before]) {
        w.dir = 1;
        w.s = 0;
      } else {
        w.i = before;
        w.s += walk.length[before];
      }
    }
  }

  private face(w: Walker, yaw: number, dt: number): void {
    w.yaw = wrapAngle(w.yaw + clamp(wrapAngle(yaw - w.yaw), -W.turnRate * dt, W.turnRate * dt));
  }

  private stride(w: Walker, d: number, dt: number): void {
    const v = d / dt;
    w.gait = approach(w.gait, v < 0.2 ? 0 : v > 2.4 ? 2 : 1, 5 * dt);
    w.phase = (w.phase + (d / lerp(GAIT.walkStride, GAIT.runStride, clamp(w.gait - 1, 0, 1))) * TAU) % TAU;
  }

  /** Pose les pieds au sol : le trottoir, ou la chaussée. */
  private stand(w: Walker): void {
    const y = terrainHeight(w.pos.x, w.pos.z);
    w.pos.y = w.onRoad ? (this.physics.groundHeight(w.pos.x, y + 1, w.pos.z, 3) ?? y) : y + CITY.curb;
  }

  // --- danger ------------------------------------------------------------------------

  /** Cherche un véhicule dont la trajectoire passe trop près. */
  private watch(w: Walker): void {
    if (w.state === 'dive' && w.time < W.dive.leap) return;
    for (const m of this.vehicles) if (this.threat(w, m)) return;
    for (const m of this.wrecks) if (this.threat(w, m)) return;
  }

  private threat(w: Walker, m: Mover): boolean {
    const D = W.danger;
    const x = w.pos.x - m.pos.x;
    const z = w.pos.z - m.pos.z;
    if (x > D.range || x < -D.range || z > D.range || z < -D.range || Math.abs(w.pos.y - m.pos.y) > 2.5) return false;
    const v = Math.hypot(m.vel.x, m.vel.z);
    if (v < D.speed) return false;
    const dx = m.vel.x / v;
    const dz = m.vel.z / v;
    const ahead = x * dx + z * dz;
    const side = z * dx - x * dz;
    if (v > W.fright.speed && Math.hypot(x, z) < W.fright.distance) w.scared = W.scared;
    const c = Math.abs(Math.sin(m.yaw) * dx + Math.cos(m.yaw) * dz);
    const s = Math.sqrt(Math.max(0, 1 - c * c));
    const long = m.halfLength * c + m.halfWidth * s;
    const need = m.halfWidth * c + m.halfLength * s + BODY + D.margin;
    if (ahead < -long || ahead - long > v * D.time || Math.abs(side) > need) return false;
    this.leap(w, dx, dz, side, need, Math.max(0, ahead - long) / v);
    return true;
  }

  /** Plonge du côté où il y a la place, assez vite pour être dehors à temps. */
  private leap(w: Walker, dx: number, dz: number, side: number, need: number, time: number): void {
    const V = W.dive;
    const y = w.pos.y + CHEST;
    // Vers la droite de la trajectoire : (-dz, dx).
    const reach = need * 2 + V.extra;
    const right = this.physics.clearDistance(w.pos.x, y, w.pos.z, -dz, 0, dx, reach, FILTER.rayWalls);
    const left = this.physics.clearDistance(w.pos.x, y, w.pos.z, dz, 0, -dx, reach, FILTER.rayWalls);
    const toRight = need - side + V.extra;
    const toLeft = need + side + V.extra;
    const okRight = right > toRight + BODY;
    const okLeft = left > toLeft + BODY;
    let sign = side >= 0 ? 1 : -1;
    if (okRight !== okLeft) sign = okRight ? 1 : -1;
    else if (!okRight) sign = right - toRight > left - toLeft ? 1 : -1;
    // Aucun côté libre : on se jette dans l'embrasure la plus proche.
    w.left = sign > 0 ? Math.min(toRight, okRight ? toRight : right + W.doorway) : Math.min(toLeft, okLeft ? toLeft : left + W.doorway);
    w.dx = -dz * sign;
    w.dz = dx * sign;
    w.rush = clamp((w.left / Math.max(time, 0.1)) * V.haste, V.min, V.max);
    w.state = 'dive';
    w.time = 0;
    w.scared = W.scared;
    w.yaw = Math.atan2(w.dx, w.dz);
  }

  private tumble(w: Walker, dt: number): void {
    const V = W.dive;
    const d = Math.min(w.left, w.rush * dt * (w.time < V.leap ? 1 : V.slide));
    w.left -= d;
    w.pos.x += w.dx * d;
    w.pos.z += w.dz * d;
    w.onRoad = this.offCurb(w);
    this.stand(w);
    w.gait = 0;
    w.speed = 0;
    const t = w.time;
    if (t < V.leap) w.dive = Math.max(w.dive, Math.min(1, t / (V.leap * 0.45)));
    else if (t < V.leap + V.down) w.dive = 1;
    else w.dive = Math.max(0, 1 - (t - V.leap - V.down) / V.rise);
    if (t >= V.leap + V.down + V.rise) {
      w.state = 'back';
      w.time = 0;
    }
  }

  /** A-t-il quitté le trottoir ? */
  private offCurb(w: Walker): boolean {
    const walk = w.walk as Walk;
    const o = (w.pos.x - walk.x[w.i]) * walk.nx[w.i] + (w.pos.z - walk.z[w.i]) * walk.nz[w.i];
    return o > walk.hi[w.i] + W.walk.curb;
  }

  /** Dernier recours : personne ne se trouve jamais dans l'emprise d'un véhicule. */
  private keepOut(w: Walker): void {
    // Un second passage sort celui que la première voiture a poussé vers une autre.
    for (let pass = 0; pass < 2; pass++) {
      let moved = false;
      for (const m of this.vehicles) moved = this.expel(w, m) || moved;
      for (const m of this.wrecks) moved = this.expel(w, m) || moved;
      for (const m of this.traffic) moved = this.expel(w, m) || moved;
      if (!moved) return;
    }
  }

  private expel(w: Walker, m: Mover): boolean {
    const x = w.pos.x - m.pos.x;
    const z = w.pos.z - m.pos.z;
    const r = m.halfLength + W.keepOut;
    if (x > r || x < -r || z > r || z < -r || Math.abs(w.pos.y - m.pos.y) > 2) return false;
    const s = Math.sin(m.yaw);
    const c = Math.cos(m.yaw);
    const along = x * s + z * c;
    const side = x * c - z * s;
    const wide = m.halfWidth + W.keepOut;
    if (Math.abs(along) >= r || Math.abs(side) >= wide) return false;
    const across = (side >= 0 ? wide : -wide) - side;
    const forth = (along >= 0 ? r : -r) - along;
    const moving = Math.hypot(m.vel.x, m.vel.z) > W.danger.speed;
    // Une voiture qui roule : toujours de côté. À l'arrêt : par le bord le plus proche, on la contourne.
    if (moving || Math.abs(across) <= Math.abs(forth)) {
      w.pos.x += c * across;
      w.pos.z -= s * across;
      if (Math.abs(across) > 0.3) this.saves++;
    } else {
      w.pos.x += s * forth + c * Math.sign(side || 1) * 0.02;
      w.pos.z += c * forth - s * Math.sign(side || 1) * 0.02;
    }
    if (moving && w.state !== 'dive') this.leap(w, s, c, -side, wide + W.danger.margin, 0.1);
    return true;
  }

  // --- apparition et retrait -------------------------------------------------------------

  private recycle(dt: number): void {
    this.spawnIn -= dt;
    if (this.spawnIn > 0) return;
    this.spawnIn = W.spawn.every;
    const n = this.list.length;
    this.cursor = (this.cursor + 1) % n;
    const w = this.list[this.cursor];
    if (w.active && w.state !== 'dive') {
      const { pos } = this.player;
      const far = Math.hypot(w.pos.x - pos.x, w.pos.z - pos.z) > W.spawn.far;
      if ((far || w.index >= this.limit) && !this.visible(w.pos.x, w.pos.y, w.pos.z, w.yaw)) {
        w.active = false;
        w.pos.y = w.prevPos.y = AWAY;
        w.vel.x = w.vel.z = 0;
      }
    }
    for (let i = 0; i < this.limit; i++) {
      const o = this.list[i];
      if (o.active) continue;
      this.spawn(o, W.spawn.min, true);
      break;
    }
  }

  private spawn(w: Walker, min: number, unseen: boolean): void {
    const { rng, player } = this;
    const v = Math.hypot(player.vel.x, player.vel.z);
    for (let n = 0; n < W.spawn.tries; n++) {
      // Tout autour, et plutôt devant quand le joueur roule.
      const angle = v > 5 ? Math.atan2(player.vel.x, player.vel.z) + rng.range(-1, 1) * (rng.chance(0.7) ? 0.9 : Math.PI) : rng.range(0, TAU);
      const d = rng.range(min, W.spawn.max);
      const walk = this.walks.pick(player.pos.x + Math.sin(angle) * d, player.pos.z + Math.cos(angle) * d, rng.next(), found);
      if (!walk) continue;
      w.walk = walk;
      w.i = found.i;
      w.s = 0;
      w.lane = rng.next();
      place(w, spot);
      if (Math.hypot(spot.x - player.pos.x, spot.z - player.pos.z) < min || !this.apart(spot.x, spot.z)) continue;
      const y = terrainHeight(spot.x, spot.z) + CITY.curb;
      if (unseen && this.visible(spot.x, y, spot.z, 0)) continue;
      w.active = true;
      w.pos.x = w.prevPos.x = spot.x;
      w.pos.y = w.prevPos.y = y;
      w.pos.z = w.prevPos.z = spot.z;
      w.dir = rng.chance(0.5) ? 1 : -1;
      w.pace = rng.range(W.pace[0], W.pace[1]);
      w.phase = rng.range(0, TAU);
      w.state = rng.chance(W.standing) ? 'stand' : 'walk';
      w.time = 0;
      w.wait = rng.range(W.stop.time[0], W.stop.time[1]);
      w.scared = w.dive = w.prevDive = w.gait = w.speed = 0;
      w.onRoad = false;
      // Les flâneurs regardent la vitrine ; les autres, leur chemin.
      const facing = Math.atan2(-walk.nx[w.i], -walk.nz[w.i]);
      w.yaw = w.prevYaw = w.state === 'stand' ? facing : wrapAngle(facing + (Math.PI / 2) * w.dir);
      return;
    }
  }

  private apart(x: number, z: number): boolean {
    for (const o of this.list) if (o.active && Math.hypot(o.pos.x - x, o.pos.z - z) < W.apart[0]) return false;
    for (const m of this.vehicles) if (Math.hypot(m.pos.x - x, m.pos.z - z) < W.apart[1]) return false;
    return true;
  }
}
