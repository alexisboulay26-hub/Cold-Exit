import { AiDriver, type Mover } from '../ai/driver';
import { PATROL } from '../config/patrol';
import { FILTER } from '../config/physics';
import type { Run } from '../gameplay/run';
import { driverIntent, type DriverIntent } from '../input/intent';
import { clamp01, DEG } from '../core/math';
import type { Rng } from '../core/rng';
import type { RoadEdge } from '../world/graph';

/**
 * Pilote automatique (développement seulement) : joue une fuite avec les mêmes commandes qu'un joueur.
 * Il fuit les voitures de police, cherche à quitter la zone, puis rejoint la planque.
 */
export class Bot {
  readonly intent: DriverIntent = { ...driverIntent(), analogSteer: true };
  readonly driver: AiDriver;
  /** Ce que le pilote est en train de faire, pour les rapports. */
  goal: 'flee' | 'home' | 'enter' = 'flee';
  /** Durée maximale passée au même endroit (s). */
  stillFor = 0;
  worstStill = 0;

  private readonly run: Run;
  private readonly rng: Rng;
  private readonly skill: number;
  private readonly launchError: number;
  private planIn = 0;
  private node = -1;
  private ax = 0;
  private az = 0;
  private nextSlip = 8;
  private slipTime = 0.4;
  /** Manœuvre de dégagement en cours : durée restante (s), sens et volant. */
  private stuckFor = 0;
  private wayOut = 0;
  private wayDir = 1;
  private waySteer = 0;
  /** Chemin de retour vers la chaussée, quand un mur sépare la voiture de la rue la plus proche. */
  private wayBack: { x: number; z: number }[] = [];
  /** Temps passé à viser le même point de ce chemin (s) : trop long, il en cherche un autre. */
  private wayBackFor = 0;
  /** Rue bouchée dont il renonce à sortir par l'avant, et temps de mémoire restant (s). */
  private jam = -1;
  private jamFor = 0;

  constructor(run: Run, skill: number, rng: Rng) {
    this.run = run;
    this.skill = skill;
    this.rng = rng;
    this.launchError = rng.range(-0.5, 0.5);
    this.driver = new AiDriver(run.car, run.world.physics, run.world.graph, this.intent);
  }

  update(dt: number): void {
    const { run, intent } = this;
    if (run.phase === 'wait') {
      intent.throttle = run.waitLeft < this.launchError ? 1 : 0;
      return;
    }
    if (run.ended) return;
    this.watch(dt);
    this.jamFor = Math.max(0, this.jamFor - dt);
    if (this.getOut(dt)) return;
    this.planIn -= dt;
    if (this.planIn <= 0) {
      this.planIn = 0.6;
      this.decide();
    }
    const { car, hideout: h } = run;
    if (this.wayBack.length > 0 && this.goal !== 'enter') {
      const [p] = this.wayBack;
      this.wayBackFor += dt;
      if (this.wayBackFor > 5) this.wayBack = [];
      else if (Math.hypot(p.x - car.pos.x, p.z - car.pos.z) < 3.5) {
        this.wayBack.shift();
        this.wayBackFor = 0;
      }
      this.driver.steerTo(p.x, p.z, 6.5, dt, run.movers);
      return;
    }
    if (this.goal === 'enter') {
      // Repère de la porte : `side` le long de la façade, `front` vers la rue.
      const front = -((car.pos.x - h.x) * h.ix + (car.pos.z - h.z) * h.iz);
      const side = (car.pos.x - h.x) * h.iz - (car.pos.z - h.z) * h.ix;
      const facing = Math.sin(car.yaw) * h.ix + Math.cos(car.yaw) * h.iz;
      let at = 6;
      let across = 0;
      let speed = 4;
      if (front < 1.5 && Math.abs(side) > 2.2) {
        // Le long du mur : on ressort dans la rue.
        across = side;
        at = -8;
      } else if (Math.abs(side) > 6.5) {
        across = side * 0.4;
        at = -7;
        speed = 6;
      } else if (facing < 0.75 || Math.abs(side) > 1.7) at = 1.5;
      this.driver.steerTo(h.x + h.ix * at + h.iz * across, h.z + h.iz * at - h.ix * across, speed, dt, run.movers);
      return;
    }
    // Vers la planque, on arrive assez lentement pour tourner devant la porte.
    this.driver.orders.maxSpeed = Math.min(this.goal === 'home' ? Math.max(5, Math.sqrt(9 * Math.max(0, this.driver.remaining - 7))) : 60, this.behave());
    this.driver.follow(dt, run.movers);
    this.slip(dt);
  }

  /** Erreurs humaines : de temps en temps, un virage ou un freinage pris trop tard. */
  private slip(dt: number): void {
    const { intent } = this;
    this.nextSlip -= dt * clamp01(Math.abs(this.run.car.speed) / 10);
    if (this.nextSlip > 0) return;
    if (this.nextSlip > -this.slipTime) {
      intent.steer *= 0.25;
      intent.brake *= 0.2;
      return;
    }
    this.nextSlip = this.rng.range(6, 16) * (0.4 + this.skill * this.skill);
    this.slipTime = this.rng.range(0.25, 0.75) * (1.6 - this.skill);
  }

  /** Immobilisé : comme un joueur, il prend l'arc le plus dégagé, en avant ou en arrière. */
  private getOut(dt: number): boolean {
    const { intent, run } = this;
    const { car } = run;
    if (this.wayOut <= 0) {
      // Sans police au contact, le conducteur finit ses manœuvres tranquillement.
      const pressed = this.crowded || this.stillFor > 4;
      this.stuckFor = pressed && Math.abs(car.speed) < 1.3 && this.goal !== 'enter' ? this.stuckFor + dt : 0;
      if (this.stuckFor < 0.5 + (1 - this.skill)) return false;
      this.pickWayOut();
    }
    this.wayOut -= dt;
    intent.handbrake = 0;
    intent.steer = this.waySteer;
    intent.throttle = this.wayDir > 0 ? 1 : 0;
    intent.brake = this.wayDir > 0 ? 0 : 1;
    // Une fois lancé en marche arrière, il se retourne ou repart selon la route : le trajet est recalculé.
    if (this.wayOut <= 0) {
      this.stuckFor = 0;
      this.planIn = 0;
      this.driver.restart();
    }
    return true;
  }

  private pickWayOut(): void {
    const { car, movers } = this.run;
    let best = -Infinity;
    for (const dir of [1, -1]) {
      for (const steer of [0, 0.5, -0.5, 1, -1]) {
        const free = this.arc(car.pos.x, car.pos.z, dir, steer, movers);
        const score = free + this.rng.next() * 1.2;
        if (score <= best) continue;
        best = score;
        this.wayDir = dir;
        this.waySteer = steer;
      }
    }
    this.wayOut = Math.min(2.1, 0.7 + Math.max(0, best) * 0.17);
  }

  /** Longueur libre d'un arc (m), jusqu'à 9 m : murs devant les coins, puis autres voitures. */
  private arc(x: number, z: number, dir: number, steer: number, movers: readonly Mover[]): number {
    const { car, world } = this.run;
    const { spec } = car;
    const bend = Math.tan(spec.steering.maxAngle * DEG * steer * 0.85) / spec.wheelbase;
    const y = car.pos.y + 0.6;
    const hl = spec.length / 2;
    const hw = spec.width / 2;
    let yaw = car.yaw;
    const step = 0.9;
    for (let s = 0; s < 9; s += step) {
      const fx = Math.sin(yaw);
      const fz = Math.cos(yaw);
      for (const side of [-1, 1]) {
        const cx = x + fx * hl * dir + fz * hw * side;
        const cz = z + fz * hl * dir - fx * hw * side;
        if (world.physics.clearDistance(x + fz * hw * 0.8 * side, y, z - fx * hw * 0.8 * side, fx * dir, 0, fz * dir, hl + step, FILTER.rayClear, car.body) < hl + step * 0.6) return s;
        for (const m of movers) {
          if (m.pos === car.pos) continue;
          const rx = cx + fx * step * dir - m.pos.x;
          const rz = cz + fz * step * dir - m.pos.z;
          const along = Math.abs(rx * Math.sin(m.yaw) + rz * Math.cos(m.yaw));
          const across = Math.abs(rx * Math.cos(m.yaw) - rz * Math.sin(m.yaw));
          if (along < m.halfLength && across < m.halfWidth) return s;
        }
      }
      x += fx * step * dir;
      z += fz * step * dir;
      yaw -= bend * step * dir;
    }
    return 9;
  }

  private watch(dt: number): void {
    const { pos } = this.run.car;
    if (Math.hypot(pos.x - this.ax, pos.z - this.az) > 6) {
      this.ax = pos.x;
      this.az = pos.z;
      this.stillFor = 0;
    } else this.stillFor += dt;
    this.worstStill = Math.max(this.worstStill, this.stillFor);
    if (this.stillFor <= 7) return;
    this.node = -1;
    this.jam = this.run.road.edge;
    this.jamFor = 25;
  }

  private decide(): void {
    const { run } = this;
    const { police, hideout: h, car, world } = run;
    const d = Math.hypot(car.pos.x - h.x, car.pos.z - h.z);
    const free = police.mode === 'lost' || (police.mode === 'search' && !run.closed && police.zone.hidden > 3 && (!police.zone.contains(car.pos.x, car.pos.z) || d < 90));
    if (free) {
      this.node = -1;
      if (d < 15) {
        this.goal = 'enter';
        return;
      }
      this.goal = 'home';
      this.go(h.edge, h.s);
      return;
    }
    this.goal = 'flee';
    if (this.node < 0 || this.near(this.node, 25) || this.threat(this.node) > 0.5) this.node = this.choose();
    const n = world.graph.nodes[this.node];
    const arm = n.arms[0];
    const e = world.graph.edges[arm.edge];
    this.go(arm.edge, arm.dir > 0 ? 0.5 : e.length - 0.5);
  }

  /** Personne ne le poursuit : comme un joueur, il reste sous la limite tant qu'une patrouille est en vue. */
  private behave(): number {
    const { run } = this;
    return run.police.mode !== 'pursuit' && run.beat.eye !== 'none' ? (PATROL.limit - 3) / 3.6 : Infinity;
  }

  /** Une voiture de police est tout près. */
  private get crowded(): boolean {
    const { pos } = this.run.car;
    for (const u of this.run.police.units) if (u.active && Math.hypot(u.car.pos.x - pos.x, u.car.pos.z - pos.z) < 15) return true;
    return false;
  }

  /** Une voiture de police le suit de près : faire demi-tour devant elle serait se livrer. */
  private get tailed(): boolean {
    const { car, police } = this.run;
    for (const u of police.units) {
      if (!u.active) continue;
      const rx = u.car.pos.x - car.pos.x;
      const rz = u.car.pos.z - car.pos.z;
      if (Math.hypot(rx, rz) < 55 && rx * Math.sin(car.yaw) + rz * Math.cos(car.yaw) < 4) return true;
    }
    return false;
  }

  private near(node: number, r: number): boolean {
    const n = this.run.world.graph.nodes[node];
    return Math.hypot(n.x - this.run.car.pos.x, n.z - this.run.car.pos.z) < r;
  }

  /** Présence policière autour d'un point, 0 à quelques unités. */
  private threatAt(x: number, z: number): number {
    let sum = 0;
    for (const u of this.run.police.units) {
      if (!u.active || !this.aware(u.car.pos.x, u.car.pos.z)) continue;
      sum += Math.max(0, 1 - Math.hypot(u.car.pos.x - x, u.car.pos.z - z) / 90);
    }
    return sum;
  }

  /** Un joueur ne connaît que les sirènes proches. */
  private aware(x: number, z: number): boolean {
    const { pos } = this.run.car;
    return Math.hypot(x - pos.x, z - pos.z) < 110;
  }

  private threat(node: number): number {
    const n = this.run.world.graph.nodes[node];
    return this.threatAt(n.x, n.z);
  }

  /** Destination de fuite : loin de la police et du dernier contact, dans un rayon raisonnable. */
  private choose(): number {
    const { car, police, world, hideout } = this.run;
    let best = 0;
    let score = -Infinity;
    for (const n of world.graph.nodes) {
      const d = Math.hypot(n.x - car.pos.x, n.z - car.pos.z);
      if (d < 140 || d > 620) continue;
      let near = 400;
      for (const u of police.units) if (u.active && this.aware(u.car.pos.x, u.car.pos.z)) near = Math.min(near, Math.hypot(u.car.pos.x - n.x, u.car.pos.z - n.z));
      const zone = Math.hypot(n.x - police.contact.x, n.z - police.contact.z);
      const home = Math.hypot(n.x - hideout.x, n.z - hideout.z);
      const s = near / 200 + Math.min(zone, 420) / 300 - home / 900 + this.rng.next() * 0.7;
      if (s > score) {
        score = s;
        best = n.id;
      }
    }
    return best;
  }

  private readonly weight = (e: RoadEdge): number => {
    const { world, police } = this.run;
    if (!world.passable(e)) return Infinity;
    const g = world.graph;
    const x = (g.nodes[e.a].x + g.nodes[e.b].x) / 2;
    const z = (g.nodes[e.a].z + g.nodes[e.b].z) / 2;
    const block = police.blocks.some((b) => b.edge === e.id) ? 4 : 0;
    // Les raccourcis coupent la ligne de vue : le pilote les préfère un peu quand il est suivi.
    const shortcut = e.risk && police.mode === 'pursuit' ? 0.75 : 1;
    if (this.jamFor > 0 && e.id === this.jam) return 9;
    return shortcut * (1 + this.threatAt(x, z) * 3 + block);
  };

  private go(edge: number, s: number): void {
    const { run } = this;
    const { graph } = run.world;
    const from = graph.nearest(run.car.pos.x, run.car.pos.y, run.car.pos.z, run.road);
    if (from.edge < 0) return;
    const e = graph.edges[from.edge];
    const p = { x: 0, y: 0, z: 0, tx: 0, tz: 1 };
    graph.at(e, from.s, p);
    if (this.wayBack.length > 0) return;
    if (this.walledOff(p.x, p.y, p.z, e.half)) {
      this.wayBack = this.findWayBack();
      this.wayBackFor = 0;
    }
    const heading = Math.sin(run.car.yaw) * p.tx + Math.cos(run.car.yaw) * p.tz >= 0 ? 1 : -1;
    const route = graph.route(from.edge, from.s, edge, s, { heading, turnBack: this.tailed ? 900 : this.jamFor > 0 ? 0 : 70, weight: this.weight });
    if (!route) return;
    this.driver.path.build(route.steps, from.s, s, run.world.physics.wet, this.skill, 0);
    this.driver.restart();
  }

  /** Un mur sépare la voiture de la rue : elle est dans une cour ou au pied d'une rampe. */
  private walledOff(x: number, y: number, z: number, half: number): boolean {
    const { pos } = this.run.car;
    const d = Math.hypot(x - pos.x, z - pos.z);
    if (d < half + 1) return false;
    return this.run.world.physics.clearSphere(pos.x, pos.y + 0.9, pos.z, (x - pos.x) / d, (y - pos.y) / d, (z - pos.z) / d, 0.4, d, FILTER.walls) < d - half;
  }

  /** Cherche des yeux la sortie, comme le ferait un joueur : plus court chemin libre jusqu'à une chaussée. */
  private findWayBack(): { x: number; z: number }[] {
    const { car, world } = this.run;
    const { graph, physics } = world;
    const size = 81;
    const step = 1.6;
    const mid = (size - 1) / 2;
    const at = (c: number): { x: number; z: number } => ({ x: car.pos.x + ((c % size) - mid) * step, z: car.pos.z + (Math.floor(c / size) - mid) * step });
    const start = mid * size + mid;
    const from = new Int32Array(size * size).fill(-1);
    const height = new Float32Array(size * size);
    from[start] = start;
    height[start] = car.pos.y;
    const queue = [start];
    const spot = { ...this.run.road };
    for (let k = 0; k < queue.length; k++) {
      const c = queue[k];
      const { x, z } = at(c);
      graph.nearest(x, height[c], z, spot);
      if (spot.edge >= 0 && Math.abs(spot.d) < graph.edges[spot.edge].half - 1.5) {
        const path: { x: number; z: number }[] = [];
        for (let n = c; n !== start; n = from[n]) path.unshift(at(n));
        return path.filter((_, i) => i % 3 === 2 || i === path.length - 1);
      }
      for (const n of [c % size ? c - 1 : -1, (c + 1) % size ? c + 1 : -1, c - size, c + size]) {
        if (n < 0 || n >= size * size || from[n] >= 0) continue;
        const q = at(n);
        const y = physics.groundHeight(q.x, height[c] + 2, q.z, 5);
        if (y === null || Math.abs(y - height[c]) > 1.1) continue;
        const d = Math.hypot(q.x - x, q.z - z);
        if (physics.clearSphere(x, height[c] + 1.3, z, (q.x - x) / d, 0, (q.z - z) / d, 1, d, FILTER.walls) < d) continue;
        from[n] = c;
        height[n] = y;
        queue.push(n);
      }
    }
    return [];
  }
}
