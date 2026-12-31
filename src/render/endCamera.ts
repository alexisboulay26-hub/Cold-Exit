import { Quaternion, Vector3, type PerspectiveCamera } from 'three';
import { ENDING } from '../config/camera';
import { FILTER } from '../config/physics';
import { smoothstep } from '../core/math';
import type { Run } from '../gameplay/run';
import type { PhysicsWorld } from '../physics/world';
import { sample } from '../world/graph';

/**
 * Dernière scène d'une fuite. Victoire : plan fixe sur la porte de la planque, la voiture entre et le
 * rideau se ferme. Défaite : la caméra tourne lentement autour de la voiture arrêtée.
 */
export class EndCamera {
  private readonly physics: PhysicsWorld;
  private readonly from = new Vector3();
  private readonly fromTurn = new Quaternion();
  private readonly to = new Vector3();
  private readonly look = new Vector3();
  private readonly turn = new Quaternion();
  private readonly axis = sample();
  private time = -1;
  private angle = 0;
  private spin = 1;

  constructor(physics: PhysicsWorld) {
    this.physics = physics;
  }

  reset(): void {
    this.time = -1;
  }

  update(camera: PerspectiveCamera, run: Run, x: number, y: number, z: number, dt: number): void {
    if (this.time < 0) {
      this.time = 0;
      this.from.copy(camera.position);
      this.fromTurn.copy(camera.quaternion);
      this.angle = Math.atan2(camera.position.x - x, camera.position.z - z);
      this.spin = this.openSide(run, x, z);
    }
    this.time += dt;
    if (run.phase === 'won') this.door(run);
    else this.orbit(x, y, z, dt);
    const k = smoothstep(0, ENDING.blend, this.time);
    camera.position.lerpVectors(this.from, this.to, k);
    camera.lookAt(this.look);
    this.turn.copy(camera.quaternion);
    camera.quaternion.slerpQuaternions(this.fromTurn, this.turn, k);
  }

  private door(run: Run): void {
    const h = run.hideout;
    const D = ENDING.door;
    // De l'autre côté de la rue, légèrement de biais, sans quitter la chaussée : au-delà, les stores des
    // boutiques passent devant l'image. Ce qui manque en recul se prend de côté.
    const e = run.world.graph.edges[h.edge];
    const a = run.world.graph.at(e, h.s, this.axis);
    const toAxis = Math.abs((h.x - a.x) * a.tz - (h.z - a.z) * a.tx);
    const back = Math.min(D.back, toAxis + e.half - D.curb - 1);
    const side = Math.sqrt(D.back * D.back + D.side * D.side - back * back);
    this.look.set(h.x, h.y + D.lookHeight, h.z);
    this.place(h.x - h.ix, h.y + D.height, h.z - h.iz, -h.ix * back - h.iz * side, D.rise, -h.iz * back + h.ix * side);
  }

  private orbit(x: number, y: number, z: number, dt: number): void {
    const O = ENDING.orbit;
    this.angle += O.speed * this.spin * dt;
    this.look.set(x, y + O.lookHeight, z);
    this.place(x, y + O.from, z, Math.sin(this.angle) * O.distance, O.rise, Math.cos(this.angle) * O.distance);
  }

  /** Sens de rotation qui garde la caméra au-dessus de la chaussée, loin des arbres et des vitrines. */
  private openSide(run: Run, x: number, z: number): number {
    if (run.road.edge < 0) return 1;
    const a = run.world.graph.at(run.world.graph.edges[run.road.edge], run.road.s, this.axis);
    const far = (turn: number): number =>
      Math.abs((x + Math.sin(this.angle + turn) * ENDING.orbit.distance - a.x) * a.tz - (z + Math.cos(this.angle + turn) * ENDING.orbit.distance - a.z) * a.tx);
    return far(0.7) <= far(-0.7) ? 1 : -1;
  }

  /** Recule depuis un point libre, sans jamais traverser un mur. */
  private place(x: number, y: number, z: number, dx: number, dy: number, dz: number): void {
    const l = Math.hypot(dx, dy, dz);
    const free = this.physics.clearSphere(x, y, z, dx / l, dy / l, dz / l, ENDING.radius, l, FILTER.rayCamera);
    const r = Math.max(ENDING.least, Math.min(l, free)) / l;
    this.to.set(x + dx * r, y + dy * r, z + dz * r);
  }
}
