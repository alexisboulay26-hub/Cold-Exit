import type { PerspectiveCamera } from 'three';
import { Matrix4 } from 'three';
import { SURFACES } from '../config/surfaces';
import { lerp, nlerpQuat, quat, vec3, yawOf, type Quat, type Vec3 } from '../core/math';
import type { Vehicle } from '../physics/vehicle';
import { poseMatrix, type WheelPose } from './cars/fleet';
import type { CameraTarget, ChaseCamera } from './chaseCamera';
import { shared } from './shared';

/** Pose affichée d'un véhicule : interpolée entre les deux derniers pas de la simulation. */
export class VehiclePose {
  readonly pos: Vec3 = vec3();
  readonly rot: Quat = quat();
  readonly matrix = new Matrix4();
  readonly wheels: WheelPose[] = [0, 1, 2, 3].map(() => ({ x: 0, z: 0, lift: 0, steer: 0, spin: 0 }));
  yaw = 0;

  update(car: Vehicle, alpha: number, dt: number): void {
    const { pos, rot, prevPos, prevRot } = car;
    this.pos.x = lerp(prevPos.x, pos.x, alpha);
    this.pos.y = lerp(prevPos.y, pos.y, alpha);
    this.pos.z = lerp(prevPos.z, pos.z, alpha);
    nlerpQuat(prevRot, rot, alpha, this.rot);
    this.yaw = yawOf(this.rot);
    poseMatrix(this.pos.x, this.pos.y, this.pos.z, this.rot, this.matrix);
    for (let i = 0; i < 4; i++) {
      const w = car.wheels[i];
      const p = this.wheels[i];
      p.x = w.x;
      p.z = w.z;
      p.lift = car.wheelLift(w);
      p.steer = w.steer;
      p.spin = w.spin - w.omega * dt * (1 - alpha);
    }
  }
}

/** Remplit la cible de caméra à partir d'un véhicule et de sa pose affichée. */
export function followVehicle(chase: ChaseCamera, camera: PerspectiveCamera, car: Vehicle, pose: VehiclePose, target: CameraTarget, dt: number): void {
  target.x = pose.pos.x;
  target.y = pose.pos.y;
  target.z = pose.pos.z;
  target.yaw = pose.yaw;
  const { x, y, z, w } = pose.rot;
  target.pitch = Math.asin(Math.max(-1, Math.min(1, 2 * (y * z - w * x))));
  target.vx = car.vel.x;
  target.vz = car.vel.z;
  target.speed = car.speed;
  target.yawRate = car.angVel.y;
  target.accelLong = car.accelLong;
  target.halfLength = car.spec.length / 2;
  target.height = car.spec.height;
  let rough = 0;
  for (const wheel of car.wheels) if (wheel.grounded) rough = Math.max(rough, SURFACES[wheel.surface].roughness);
  target.roughness = rough;
  chase.update(camera, target, dt);
}

export const cameraTarget = (): CameraTarget => ({
  x: 0, y: 0, z: 0, yaw: 0, pitch: 0, vx: 0, vz: 0, speed: 0, yawRate: 0, accelLong: 0, halfLength: 2, height: 1.4, roughness: 0,
});

/** Oriente le faisceau des phares du joueur. Puissances de 0 à 1, par optique. */
export function aimHeadlights(car: Vehicle, pose: VehiclePose, left: number, right: number, power: number): void {
  const e = pose.matrix.elements;
  const z = car.spec.wheelbase / 2 + car.spec.frontOverhang - 0.1;
  const y = 0.62;
  shared.uHeadPos.value.set(e[12] + e[4] * y + e[8] * z, e[13] + e[5] * y + e[9] * z, e[14] + e[6] * y + e[10] * z);
  // Faisceau légèrement plongeant, dans l'axe de la voiture.
  shared.uHeadDir.value.set(e[8] - e[4] * 0.035, e[9] - e[5] * 0.035, e[10] - e[6] * 0.035).normalize();
  shared.uHeadSide.value.set(e[0], e[1], e[2]);
  shared.uHeadPower.value.set(left * power, right * power, car.spec.width * 0.34);
}
