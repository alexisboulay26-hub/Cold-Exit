import type { PerspectiveCamera } from 'three';
import { CAMERA as C } from '../config/camera';
import { FILTER } from '../config/physics';
import { clamp, damp, DEG, invLerp, lerp, smoothstep, wrapAngle } from '../core/math';
import type { PhysicsWorld } from '../physics/world';

/** Ce que la caméra lit de la voiture suivie, déjà interpolé pour l'image. */
export interface CameraTarget {
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Tangage de la voiture (rad), positif quand elle monte. */
  pitch: number;
  /** Vitesse dans le plan. */
  vx: number;
  vz: number;
  speed: number;
  yawRate: number;
  accelLong: number;
  halfLength: number;
  height: number;
  /** Secousses : rugosité du sol sous les roues (0 à 1). */
  roughness: number;
}

/** Caméra de poursuite à ressorts amortis. Ne traverse jamais le décor. */
export class ChaseCamera {
  lookBack = false;
  shakeEnabled = true;

  private yaw = 0;
  private pitch = 0;
  private y = 0;
  private surge = 0;
  private reach = 0;
  private fov: number = C.fovSlow;
  private trauma = 0;
  private time = 0;
  private started = false;
  private side = 0;

  private readonly physics: PhysicsWorld;

  constructor(physics: PhysicsWorld) {
    this.physics = physics;
  }

  /** Replace la caméra derrière la voiture sans transition. */
  reset(): void {
    this.started = false;
  }

  /** Secousse d'un choc, proportionnelle à son impulsion (N·s). */
  hit(impulse: number): void {
    this.trauma = Math.min(1, this.trauma + impulse / C.shake.impactImpulse);
  }

  update(camera: PerspectiveCamera, t: CameraTarget, dt: number): void {
    this.time += dt;
    const fast = smoothstep(C.speedLow, C.speedHigh, Math.abs(t.speed));
    const planar = Math.hypot(t.vx, t.vz);

    // Cap suivi : celui de la voiture, tiré vers la direction réelle quand elle glisse.
    let heading = t.yaw;
    if (planar > C.driftFrom && t.speed > 0) heading += clamp(wrapAngle(Math.atan2(t.vx, t.vz) - t.yaw), -C.driftMax, C.driftMax) * C.driftShare;

    if (!this.started) {
      this.started = true;
      this.yaw = heading;
      this.y = t.y;
      this.pitch = t.pitch;
      this.surge = 0;
      this.reach = Infinity;
      this.trauma = 0;
      this.fov = lerp(C.fovSlow, C.fovFast, fast);
    }
    const rate = lerp(C.yawRateSlow, C.yawRate, smoothstep(0, C.yawRateAt, planar));
    this.yaw += wrapAngle(heading - this.yaw) * (1 - Math.exp(-rate * dt));
    this.y = damp(this.y, t.y, C.heightRate, dt);
    this.pitch = damp(this.pitch, clamp(t.pitch, -C.pitchMax, C.pitchMax), C.pitchRate, dt);
    this.surge = damp(this.surge, clamp(t.accelLong * C.surge, -C.surgeMax, C.surgeMax), C.surgeRate, dt);
    this.fov = damp(this.fov, lerp(C.fovSlow, C.fovFast, fast), C.fovRate, dt);
    this.side = damp(this.side, clamp(t.yawRate * C.turnLook, -C.turnLookMax * DEG, C.turnLookMax * DEG), C.turnLookRate, dt);

    const back = this.lookBack ? Math.PI : 0;
    const camYaw = this.yaw + back;
    const sin = Math.sin(camYaw);
    const cos = Math.cos(camYaw);
    const wanted = t.halfLength + C.distance + C.distanceFast * fast + this.surge;
    const rise = C.height + C.heightFast * fast;
    const pitch = this.lookBack ? -this.pitch : this.pitch;

    // Départ du rayon : au-dessus du toit, jamais dans un mur puisque la voiture y tient.
    const hx = t.x;
    const hy = this.y + t.height * 0.82;
    const hz = t.z;
    let dx = -sin * wanted;
    let dy = this.y + rise - Math.sin(pitch) * wanted * 0.72 - hy;
    let dz = -cos * wanted;
    const full = Math.hypot(dx, dy, dz);
    dx /= full;
    dy /= full;
    dz /= full;
    const free = this.physics.clearSphere(hx, hy, hz, dx, dy, dz, C.radius, full, FILTER.rayCamera);
    // Un obstacle rapproche la caméra tout de suite ; elle repart doucement.
    const target = Math.max(C.minDistance, free);
    if (target < this.reach) this.reach = Math.min(target, full);
    else this.reach = damp(this.reach, target, C.releaseRate, dt);

    let px = hx + dx * this.reach;
    let py = hy + dy * this.reach;
    let pz = hz + dz * this.reach;
    const ground = this.physics.groundHeight(px, py + 0.6, pz, 6);
    if (ground !== null) py = Math.max(py, ground + C.minGround);

    if (this.shakeEnabled) {
      this.trauma = Math.max(0, this.trauma - this.trauma * C.shake.decay * dt - 0.02 * dt);
      const s = C.shake;
      const amp = s.speed * fast * fast + s.surface * t.roughness * invLerp(2, 18, planar) + s.impact * this.trauma * this.trauma;
      const w = this.time * s.frequency;
      px += amp * (Math.sin(w * 1.13) + 0.6 * Math.sin(w * 2.71 + 1.3));
      py += amp * (Math.sin(w * 1.37 + 0.7) + 0.6 * Math.sin(w * 3.1 + 2.1));
      pz += amp * (Math.sin(w * 0.93 + 2.4) + 0.6 * Math.sin(w * 2.33 + 0.4));
    }

    const ahead = C.lookAhead + C.lookAheadFast * fast;
    const lookYaw = camYaw + (this.lookBack ? 0 : this.side);
    camera.position.set(px, py, pz);
    camera.lookAt(t.x + Math.sin(lookYaw) * ahead, this.y + C.lookHeight + Math.sin(pitch) * ahead, t.z + Math.cos(lookYaw) * ahead);
    if (Math.abs(camera.fov - this.fov) > 0.01) {
      camera.fov = this.fov;
      camera.updateProjectionMatrix();
    }
  }
}
