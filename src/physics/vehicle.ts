import RAPIER from '@dimforge/rapier3d-compat';
import { FILTER, PHYSICS } from '../config/physics';
import { SURFACES, type SurfaceId } from '../config/surfaces';
import type { VehicleSpec } from '../config/vehicles';
import { DRIVING } from '../config/driving';
import { MECHANICS } from '../config/mechanics';
import {
  approach,
  clamp,
  clamp01,
  damp,
  DEG,
  lerp,
  quat,
  smoothstep,
  vec3,
  yawOf,
  yawQuat,
  type Quat,
  type Vec3,
} from '../core/math';
import { Powertrain } from './powertrain';
import { puddleAt, reliefAt } from './road';
import { combinedTireForce, makeTireCurve, type TireCurve, type TireForce } from './tire';
import type { GroundHit, PhysicsWorld, RapierBody, RapierCollider } from './world';

export interface DriverControls {
  /** 0 à 1. */
  throttle: number;
  /** 0 à 1. Devient la marche arrière quand la voiture est arrêtée. */
  brake: number;
  /** -1 (gauche) à 1 (droite). */
  steer: number;
  /** 0 à 1. */
  handbrake: number;
}

export interface DriveAssists {
  abs: boolean;
  tcs: boolean;
  countersteer: boolean;
}

export interface WheelState {
  readonly x: number;
  readonly z: number;
  readonly front: boolean;
  readonly left: boolean;
  /** Vitesse de rotation (rad/s) et angle cumulé, pour l'affichage. */
  omega: number;
  spin: number;
  /** Angle de braquage (rad, positif vers la gauche). */
  steer: number;
  /** Enfoncement de la suspension depuis la détente complète (m). */
  compression: number;
  load: number;
  grounded: boolean;
  surface: SurfaceId;
  /** Déformations du pneu : équivalents dynamiques du taux de glissement et de la dérive. */
  slipLong: number;
  slipLat: number;
  /** Glissement combiné normalisé : 1 = pic d'adhérence. */
  slip: number;
  /** Vitesse de glissement au sol (m/s), pour la fumée, les traces et le son. */
  scrub: number;
  /** Adhérence restante du pneu, de 0 à 1 (dégâts, herse). */
  health: number;
  /** Chaleur du pneu, de 0 (froid) à 1 (il fume et glisse). */
  heat: number;
  /** Eau sous la roue, de 0 à 1. */
  water: number;
  /** Point de contact dans le monde. */
  px: number;
  py: number;
  pz: number;
}

/** Choc subi pendant le dernier pas. */
export interface Impact {
  /** Impulsion totale (N·s). */
  impulse: number;
  /** Direction du choc dans le repère de la voiture : vers l'obstacle. */
  dirX: number;
  dirZ: number;
  /** Point de contact dans le monde. */
  x: number;
  y: number;
  z: number;
  /** Obstacle touché. */
  other: number;
}

/** État mécanique modifié par les dégâts. */
export interface VehicleCondition {
  /** Puissance disponible, de 0 à 1. */
  power: number;
  /** Direction qui tire d'un côté (rad). */
  steerPull: number;
  /** Moteur coupé : plus aucune poussée. */
  engineDead: boolean;
  /** Pincement de chaque roue faussée par un choc (rad). */
  toe: [number, number, number, number];
}

const RPM = 60 / (2 * Math.PI);

const enum Gear {
  Reverse = -1,
}

// Tampons partagés : les véhicules sont calculés l'un après l'autre, rien n'est alloué par pas.
const hitTmp: GroundHit = { distance: 0, nx: 0, ny: 1, nz: 0, surface: 'asphalt' };
const forceTmp: TireForce = { long: 0, lat: 0, slip: 0 };
const vTmp: Vec3 = vec3();
const wTmp: Vec3 = vec3();
const impulseTmp: Vec3 = vec3();
const torqueTmp: Vec3 = vec3();
const pointTmp: Vec3 = vec3();
const qTmp: Quat = quat();

interface WheelScratch {
  // Bras de levier entre le centre de masse et le contact.
  rx: number;
  ry: number;
  rz: number;
  // Normale, direction de roulement et direction latérale (vers la gauche).
  nx: number;
  ny: number;
  nz: number;
  fx: number;
  fy: number;
  fz: number;
  lx: number;
  ly: number;
  lz: number;
  grip: number;
  rolling: number;
  /** Rapport entre vitesse normale et vitesse de compression. */
  invUp: number;
  travel: number;
  brake: number;
  /** Part du couple moteur reçue par cette roue. */
  share: number;
  /** Couple du sol et des freins au sous-pas précédent (N·m). */
  pull: number;
  /** Adhérence perdue à cause de la chaleur et du roulis, calculée une fois par pas. */
  loss: number;
}

/**
 * Véhicule complet : suspension par rayons, pneus à déflexion, transmission, aides.
 *
 * Les forces sont intégrées à 480 Hz dans une copie locale des vitesses, puis rendues à Rapier en une
 * seule impulsion par pas. Rapier garde la main sur les collisions et la position.
 */
export class Vehicle {
  readonly body: RapierBody;
  readonly colliders: RapierCollider[] = [];
  readonly wheels: WheelState[] = [];
  readonly controls: DriverControls = { throttle: 0, brake: 0, steer: 0, handbrake: 0 };
  readonly assists: DriveAssists = { abs: true, tcs: true, countersteer: true };
  readonly condition: VehicleCondition = { power: 1, steerPull: 0, engineDead: false, toe: [0, 0, 0, 0] };

  /** Position et orientation des deux derniers pas, pour l'interpolation du rendu. */
  readonly pos: Vec3 = vec3();
  readonly rot: Quat = quat();
  readonly prevPos: Vec3 = vec3();
  readonly prevRot: Quat = quat();
  readonly vel: Vec3 = vec3();
  readonly angVel: Vec3 = vec3();

  /** Cap (rad), 0 vers le sud (+z), positif vers la gauche. */
  yaw = 0;
  /** Vitesse le long de la voiture (m/s), négative en marche arrière. */
  speed = 0;
  /** Vitesse latérale vers la gauche (m/s). */
  lateral = 0;
  /** Accélérations ressenties dans la voiture (m/s²), pour la caméra et le son. */
  accelLong = 0;
  accelLat = 0;

  gear = 1;
  /** Chaleur des freins, de 0 à 1 : au-delà du seuil, la pédale s'allonge. */
  brakeHeat = 0;
  /** Aspiration d'un véhicule devant, de 0 à 1. */
  draft = 0;
  /** Charge moteur de 0 à 1, pour le son. */
  engineLoad = 0;
  shifting = 0;
  steerAngle = 0;
  /** Véhicule maintenu sur place, moteur libre (attente devant la cible). */
  held = false;
  /** Multiplie le couple pendant un court instant (départ réussi). */
  launchBoost = 1;
  /** Dernier choc du pas, impulsion nulle s'il n'y en a pas eu. */
  readonly impact: Impact = { impulse: 0, dirX: 0, dirZ: 0, x: 0, y: 0, z: 0, other: -1 };
  groundedWheels = 0;
  tiltedFor = 0;
  /** Nombre de remises sur roues automatiques. */
  rightings = 0;

  private readonly physics: PhysicsWorld;
  private currentSpec!: VehicleSpec;
  private curveFront!: TireCurve;
  private scratch: WheelScratch[] = [];
  private stepOffset = [0, 0, 0, 0];
  private lastHitY = [0, 0, 0, 0];
  private lastHitX = [0, 0, 0, 0];
  private lastHitZ = [0, 0, 0, 0];

  // Grandeurs dérivées de la fiche technique.
  private springF = 0;
  private springR = 0;
  private bumpF = 0;
  private bumpR = 0;
  private reboundF = 0;
  private reboundR = 0;
  private sagF = 0;
  private sagR = 0;
  private loadF = 0;
  private loadR = 0;
  private comY = 0;
  private comZ = 0;
  /** Masse et inerties avec l'équipe et le butin à bord. */
  private mass = 0;
  private ix = 0;
  private iy = 0;
  private iz = 0;
  private cargo = 0;
  private cargoZ = 0;
  private readonly train = new Powertrain();
  private peakLatF = 0;
  private peakLatR = 0;

  private sinceShift = 1;
  private reverseHold = 0;
  private tcFactor = 1;
  /** Temps passé à accélérer sans avancer (s). */
  private heaving = 0;
  /** Rotation demandée au correcteur de trajectoire (N·m, positive vers la gauche), et sa disponibilité. */
  private yawDemand = 0;
  private yawAssist = 1;
  private readonly expectedVel: Vec3 = vec3();
  private prevSpeed = 0;

  constructor(physics: PhysicsWorld, spec: VehicleSpec, x: number, y: number, z: number, yaw: number) {
    this.physics = physics;
    const desc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(x, y, z)
      .setRotation(yawQuat(yaw))
      .setGravityScale(0) // La gravité est intégrée avec les suspensions, dans les sous-pas.
      .setCanSleep(false)
      .setCcdEnabled(true);
    this.body = physics.world.createRigidBody(desc);
    this.buildColliders(spec);
    for (let i = 0; i < 4; i++) {
      this.scratch.push({
        rx: 0, ry: 0, rz: 0, nx: 0, ny: 1, nz: 0, fx: 0, fy: 0, fz: 1, lx: 1, ly: 0, lz: 0,
        grip: 1, rolling: 0, invUp: 1, travel: 0, brake: 0, share: 0, pull: 0, loss: 0,
      });
    }
    this.applySpec(spec);
    this.teleport(x, y, z, yaw);
  }

  get spec(): VehicleSpec {
    return this.currentSpec;
  }

  /** Régime du moteur (tr/min). */
  get rpm(): number {
    return this.train.rpm;
  }

  /** Masse en ordre de marche, équipe et butin compris (kg). */
  get totalMass(): number {
    return this.mass;
  }

  /** Charge à bord : masse (kg) et position par rapport au milieu des essieux (m, vers l'avant). */
  setCargo(mass: number, z: number): void {
    this.cargo = mass;
    this.cargoZ = z;
    this.weigh();
  }

  /** Hauteur de la roue par rapport à sa position au repos (m) : positive quand la suspension s'enfonce. */
  wheelLift(w: WheelState): number {
    return w.compression - (w.front ? this.sagF : this.sagR);
  }

  /** (Re)calcule tout ce qui dépend de la fiche technique : appelé à la création et par les améliorations. */
  applySpec(spec: VehicleSpec): void {
    this.currentSpec = spec;
    const s = spec.suspension;
    const weight = spec.mass * PHYSICS.gravity;
    this.loadF = (weight * spec.frontWeight) / 2;
    this.loadR = (weight * (1 - spec.frontWeight)) / 2;
    const massF = this.loadF / PHYSICS.gravity;
    const massR = this.loadR / PHYSICS.gravity;
    const wF = 2 * Math.PI * s.frequencyFront;
    const wR = 2 * Math.PI * s.frequencyRear;
    this.springF = massF * wF * wF;
    this.springR = massR * wR * wR;
    this.bumpF = 2 * s.bump * massF * wF;
    this.bumpR = 2 * s.bump * massR * wR;
    this.reboundF = 2 * s.rebound * massF * wF;
    this.reboundR = 2 * s.rebound * massR * wR;
    this.sagF = this.loadF / this.springF;
    this.sagR = this.loadR / this.springR;
    this.peakLatF = Math.tan(spec.tires.peakAngleFront * DEG);
    this.peakLatR = Math.tan(spec.tires.peakAngleRear * DEG);
    this.curveFront = makeTireCurve(spec.tires.slideGrip);

    this.train.setSpec(spec);
    this.weigh();

    if (this.wheels.length === 0) {
      for (let i = 0; i < 4; i++) {
        const front = i < 2;
        const left = i % 2 === 0;
        const track = front ? spec.trackFront : spec.trackRear;
        this.wheels.push({
          x: (left ? 1 : -1) * (track / 2),
          z: (front ? 1 : -1) * (spec.wheelbase / 2),
          front,
          left,
          omega: 0,
          spin: 0,
          steer: 0,
          compression: front ? this.sagF : this.sagR,
          load: front ? this.loadF : this.loadR,
          grounded: false,
          surface: 'asphalt',
          slipLong: 0,
          slipLat: 0,
          slip: 0,
          scrub: 0,
          health: 1,
          heat: 0,
          water: 0,
          px: 0,
          py: 0,
          pz: 0,
        });
      }
    }
  }

  /** Centre de masse et inerties, charge comprise. */
  private weigh(): void {
    const { currentSpec: spec, cargo } = this;
    // L'essieu avant porte `frontWeight` du poids : le centre de masse avance d'autant.
    const z = spec.wheelbase * (spec.frontWeight - 0.5);
    const m = spec.mass + cargo;
    const part = cargo / m;
    const h = MECHANICS.cargo.height;
    this.mass = m;
    this.comZ = z + (this.cargoZ - z) * part;
    this.comY = spec.cgHeight + (h - spec.cgHeight) * part;
    // Théorème de Huygens : la charge éloignée du centre rend la voiture plus lente à tourner.
    const shared = spec.mass * part;
    const dz = (this.cargoZ - z) ** 2;
    const dy = (h - spec.cgHeight) ** 2;
    this.ix = spec.mass * spec.inertia.pitch + shared * (dz + dy);
    this.iy = spec.mass * spec.inertia.yaw + shared * dz;
    this.iz = spec.mass * spec.inertia.roll + shared * dy;
    this.body.setAdditionalMassProperties(m, { x: 0, y: this.comY, z: this.comZ }, { x: this.ix, y: this.iy, z: this.iz }, { x: 0, y: 0, z: 0, w: 1 }, true);
  }

  /** Coque en deux volumes aux angles coupés : elle glisse le long des murs au lieu de s'y accrocher. */
  private buildColliders(spec: VehicleSpec): void {
    const w = spec.width / 2;
    const l = spec.length / 2;
    // Le milieu des essieux n'est pas le milieu de la carrosserie.
    const zc = spec.wheelbase / 2 + spec.frontOverhang - l;
    const bottom = spec.clearance;
    const belt = spec.height * 0.64;
    const cx = Math.min(0.3, w * 0.4);
    const cz = Math.min(0.42, l * 0.25);
    const ring = (y: number, inset: number): number[] => {
      const a = w - inset;
      const b = l - inset;
      return [
        a, y, zc + b - cz, a - cx, y, zc + b, -a + cx, y, zc + b, -a, y, zc + b - cz,
        -a, y, zc - b + cz, -a + cx, y, zc - b, a - cx, y, zc - b, a, y, zc - b + cz,
      ];
    };
    const body = new Float32Array([...ring(bottom, 0.08), ...ring(bottom + 0.16, 0), ...ring(belt - 0.08, 0), ...ring(belt, 0.07)]);
    const cw = w - 0.1;
    const rw = w - 0.24;
    const cabin = new Float32Array([
      cw, belt - 0.05, zc + l * 0.3, -cw, belt - 0.05, zc + l * 0.3, cw, belt - 0.05, zc - l * 0.72, -cw, belt - 0.05, zc - l * 0.72,
      rw, spec.height, zc + l * 0.08, -rw, spec.height, zc + l * 0.08, rw, spec.height, zc - l * 0.5, -rw, spec.height, zc - l * 0.5,
    ]);
    for (const points of [body, cabin]) {
      const d = RAPIER.ColliderDesc.convexHull(points);
      if (!d) throw new Error(`Coque invalide : ${spec.id}`);
      d.setDensity(0)
        .setCollisionGroups(FILTER.vehicle)
        .setFriction(PHYSICS.contact.bodyFriction)
        .setRestitution(PHYSICS.contact.bodyRestitution);
      this.colliders.push(this.physics.world.createCollider(d, this.body));
    }
  }

  /** Pose la voiture à l'arrêt, sans élan ni mémoire des pneus. */
  /** Donne une petite impulsion à la caisse (vitesse en m/s) : portière, passager qui monte. */
  nudge(vx: number, vy: number, vz: number): void {
    const m = this.mass;
    this.body.applyImpulse({ x: vx * m, y: vy * m, z: vz * m }, true);
  }

  teleport(x: number, y: number, z: number, yaw: number): void {
    const q = yawQuat(yaw, qTmp);
    this.body.setTranslation({ x, y, z }, true);
    this.body.setRotation(q, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    Object.assign(this.pos, { x, y, z });
    Object.assign(this.prevPos, this.pos);
    Object.assign(this.rot, q);
    Object.assign(this.prevRot, q);
    Object.assign(this.vel, { x: 0, y: 0, z: 0 });
    Object.assign(this.angVel, { x: 0, y: 0, z: 0 });
    Object.assign(this.expectedVel, this.vel);
    this.yaw = yaw;
    this.speed = 0;
    this.lateral = 0;
    this.prevSpeed = 0;
    this.gear = 1;
    this.steerAngle = 0;
    this.tiltedFor = 0;
    this.impact.impulse = 0;
    this.brakeHeat = 0;
    this.train.reset();
    for (let i = 0; i < 4; i++) {
      const wheel = this.wheels[i];
      wheel.omega = 0;
      wheel.slipLong = 0;
      wheel.slipLat = 0;
      wheel.slip = 0;
      wheel.scrub = 0;
      wheel.grounded = false;
      wheel.heat = 0;
      this.scratch[i].pull = 0;
      this.stepOffset[i] = 0;
    }
  }

  /** Donne une vitesse initiale vers l'avant (véhicules lancés, tests). */
  launchAt(speed: number): void {
    const v = { x: Math.sin(this.yaw) * speed, y: 0, z: Math.cos(this.yaw) * speed };
    this.body.setLinvel(v, true);
    Object.assign(this.vel, v);
    Object.assign(this.expectedVel, v);
    this.speed = speed;
    this.prevSpeed = speed;
    for (const w of this.wheels) w.omega = speed / this.spec.wheelRadius;
    const top = this.spec.gearbox.ratios.length;
    this.gear = top;
    for (let g = 1; g <= top; g++) {
      if (this.rpmAt(g, speed) < this.spec.gearbox.upshift.full * 0.9) {
        this.gear = g;
        break;
      }
    }
    this.train.reset(Math.max(this.spec.engine.idle, this.rpmAt(this.gear, speed)));
  }

  dispose(): void {
    this.physics.world.removeRigidBody(this.body);
  }

  get speedKmh(): number {
    return Math.hypot(this.vel.x, this.vel.z) * 3.6;
  }

  private rpmAt(gear: number, speed: number): number {
    const g = this.spec.gearbox;
    const ratio = (gear === Gear.Reverse ? g.reverse : g.ratios[gear - 1]) * g.final;
    return ((Math.abs(speed) / this.spec.wheelRadius) * ratio * 60) / (2 * Math.PI);
  }

  // --- pas de simulation ----------------------------------------------------

  /** Avant `world.step()` : calcule toutes les forces et les confie à Rapier. */
  preStep(dt: number): void {
    const spec = this.spec;
    const P = this.body.translation(this.pos);
    const Q = this.body.rotation(this.rot);
    const V = this.body.linvel(vTmp);
    const W = this.body.angvel(wTmp);

    // Axes de la voiture dans le monde : gauche, haut, avant.
    const { x: qx, y: qy, z: qz, w: qw } = Q;
    const lx = 1 - 2 * (qy * qy + qz * qz);
    const ly = 2 * (qx * qy + qw * qz);
    const lz = 2 * (qx * qz - qw * qy);
    const ux = 2 * (qx * qy - qw * qz);
    const uy = 1 - 2 * (qx * qx + qz * qz);
    const uz = 2 * (qy * qz + qw * qx);
    const fx = 2 * (qx * qz + qw * qy);
    const fy = 2 * (qy * qz - qw * qx);
    const fz = 1 - 2 * (qx * qx + qy * qy);

    const cx = P.x + ux * this.comY + fx * this.comZ;
    const cy = P.y + uy * this.comY + fy * this.comZ;
    const cz = P.z + uz * this.comY + fz * this.comZ;

    const vLong = V.x * fx + V.y * fy + V.z * fz;
    const vLat = V.x * lx + V.y * ly + V.z * lz;
    const yawRate = W.x * ux + W.y * uy + W.z * uz;

    this.updateDriveline(dt, vLong);
    this.updateSteering(dt, vLong, vLat, yawRate);
    this.runEngine(dt, vLong);
    this.placeBrakes(dt, vLong);

    // --- Contact de chaque roue avec le sol ---
    const top = PHYSICS.suspension.rayTop;
    const step = (PHYSICS.suspension.stepSlope * Math.hypot(V.x, V.z) + PHYSICS.suspension.stepRate) * dt;
    const R = MECHANICS;
    const pace = Math.hypot(V.x, V.z);
    const bumps = smoothstep(R.reliefFrom[0], R.reliefFrom[1], pace);
    const float = this.physics.wet ? smoothstep(R.puddle.from, R.puddle.full, pace) : 0;
    this.groundedWheels = 0;
    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i];
      const s = this.scratch[i];
      w.heat *= 1 - dt / R.tyre.cooling;
      const sag = w.front ? this.sagF : this.sagR;
      const ox = P.x + lx * w.x + ux * top + fx * w.z;
      const oy = P.y + ly * w.x + uy * top + fy * w.z;
      const oz = P.z + lz * w.x + uz * top + fz * w.z;
      const reach = top + sag;
      const hit = this.physics.rayGround(ox, oy, oz, -ux, -uy, -uz, reach, hitTmp);
      const nUp = hit ? hitTmp.nx * ux + hitTmp.ny * uy + hitTmp.nz * uz : 0;
      if (!hit || nUp < 0.25) {
        w.grounded = false;
        w.compression = Math.max(0, w.compression - 4 * dt);
        w.load = 0;
        w.slip = 0;
        w.scrub = 0;
        w.slipLong = 0;
        w.slipLat = 0;
        w.water = 0;
        s.pull = 0;
        this.stepOffset[i] = 0;
        continue;
      }

      const px = ox - ux * hitTmp.distance;
      const py = oy - uy * hitTmp.distance;
      const pz = oz - uz * hitTmp.distance;
      // Une bordure de trottoir est une marche : la roue la monte sur quelques centimètres, pas d'un coup.
      if (w.grounded) {
        const slope = -(hitTmp.nx * (px - this.lastHitX[i]) + hitTmp.nz * (pz - this.lastHitZ[i])) / Math.max(hitTmp.ny, 0.3);
        const jump = py - (this.lastHitY[i] + slope);
        if (Math.abs(jump) > 0.012) this.stepOffset[i] = clamp(this.stepOffset[i] - jump, -0.3, 0.3);
      }
      this.stepOffset[i] = approach(this.stepOffset[i], 0, step);
      this.lastHitX[i] = px;
      this.lastHitY[i] = py;
      this.lastHitZ[i] = pz;

      w.compression = reach - hitTmp.distance + this.stepOffset[i] * uy + reliefAt(hitTmp.surface, px, pz) * bumps;
      w.grounded = w.compression > 0;
      w.surface = hitTmp.surface;
      w.px = px;
      w.py = py;
      w.pz = pz;
      if (!w.grounded) {
        w.compression = 0;
        w.load = 0;
        s.pull = 0;
        continue;
      }
      this.groundedWheels++;

      s.rx = px - cx;
      s.ry = py - cy;
      s.rz = pz - cz;
      s.nx = hitTmp.nx;
      s.ny = hitTmp.ny;
      s.nz = hitTmp.nz;
      s.invUp = 1 / nUp;
      s.travel = 0;
      // Direction de la roue, ramenée dans le plan du sol.
      const aim = w.steer + this.condition.toe[i];
      const cs = Math.cos(aim);
      const sn = Math.sin(aim);
      let dx = fx * cs + lx * sn;
      let dy = fy * cs + ly * sn;
      let dz = fz * cs + lz * sn;
      const dn = dx * s.nx + dy * s.ny + dz * s.nz;
      dx -= s.nx * dn;
      dy -= s.ny * dn;
      dz -= s.nz * dn;
      const inv = 1 / (Math.hypot(dx, dy, dz) || 1);
      s.fx = dx * inv;
      s.fy = dy * inv;
      s.fz = dz * inv;
      s.lx = s.ny * s.fz - s.nz * s.fy;
      s.ly = s.nz * s.fx - s.nx * s.fz;
      s.lz = s.nx * s.fy - s.ny * s.fx;
      const surface = SURFACES[w.surface];
      const crawl = surface.spray !== 'none' && this.gas > 0.05 && this.isDriven(w) ? DRIVING.crawl.grip * clamp01(1 - Math.abs(vLong) / DRIVING.crawl.speed) : 0;
      w.water = float > 0 && surface.spray === 'none' ? puddleAt(px, pz) : 0;
      const mate = this.wheels[i ^ 1];
      const lean = mate.grounded ? Math.abs(w.compression - mate.compression) / (w.front ? spec.trackFront : spec.trackRear) : 0;
      const hot = clamp01((w.heat - R.tyre.hotFrom) / (1 - R.tyre.hotFrom));
      s.loss = (1 - R.puddle.loss * w.water * float) * (1 - R.tyre.hotLoss * hot) * (1 - Math.min(0.2, R.tyre.rollLoss * lean));
      s.grip = s.loss * Math.max(this.physics.gripOf(w.surface), crawl) * (w.front ? spec.tires.gripFront : spec.tires.gripRear) * lerp(DRIVING.flatTireGrip, 1, w.health) * (1 + (spec.brakes.bite - 1) * this.stop);
      s.rolling = surface.rolling + (1 - w.health) * DRIVING.flatTireDrag + w.water * float * R.puddle.drag + (Math.abs(this.condition.toe[i]) / R.bent.toe) * R.bent.drag;
    }

    this.integrate(dt, V, W, lx, ly, lz, ux, uy, uz, fx, fy, fz, vLong);
  }

  /** Sous-pas : suspension, pneus et rotation des roues, sur une copie locale des vitesses. */
  private integrate(
    dt: number, V: Vec3, W: Vec3,
    lx: number, ly: number, lz: number,
    ux: number, uy: number, uz: number,
    fx: number, fy: number, fz: number,
    vLong: number,
  ): void {
    const spec = this.spec;
    const n = PHYSICS.vehicleSubsteps;
    const h = dt / n;
    const { mass: m, ix, iy, iz, train } = this;
    const R = spec.wheelRadius;
    const susp = spec.suspension;
    const tires = spec.tires;
    const cfg = PHYSICS.suspension;
    const low = PHYSICS.tire;

    let vx = V.x;
    let vy = V.y;
    let vz = V.z;
    // Vitesses angulaires dans le repère de la voiture : tangage (x), lacet (y), roulis (z).
    let ax = W.x * lx + W.y * ly + W.z * lz;
    let ay = W.x * ux + W.y * uy + W.z * uz;
    let az = W.x * fx + W.y * fy + W.z * fz;
    const ax0 = ax;
    const ay0 = ay;
    const az0 = az;

    const speed = Math.hypot(vx, vy, vz);
    // L'air : la voiture est profilée de face, pas de côté. Portance ou appui à chaque essieu.
    const air = 0.5 * PHYSICS.airDensity * speed;
    const dragF = air * spec.dragArea * (1 - MECHANICS.draft.gain * this.draft);
    const dragL = air * spec.dragArea * MECHANICS.air.side;
    const dragU = air * spec.dragArea * MECHANICS.air.under;
    const flow = 0.5 * PHYSICS.airDensity * vLong * vLong;
    const liftF = flow * spec.lift.front;
    const liftR = flow * spec.lift.rear;
    const pitchLift = liftR * (spec.wheelbase / 2 + this.comZ) - liftF * (spec.wheelbase / 2 - this.comZ);
    // Arbre côté roues : vitesse, et inertie des roues motrices ramenée à travers la boîte.
    const g = spec.gearbox;
    const ratio = (this.gear === Gear.Reverse ? -g.reverse : g.ratios[this.gear - 1]) * g.final;
    let inverse = 0;
    for (const s of this.scratch) inverse += (s.share * s.share * ratio * ratio) / spec.wheelInertia;
    const airborne = this.groundedWheels === 0;
    // Voiture couchée : un couple l'aide à retomber sur ses roues, sans jamais la retourner d'un coup.
    const right = PHYSICS.selfRight;
    const tilt = Math.acos(clamp(uy, -1, 1));
    const rightTorque = tilt > right.startDeg * DEG && this.groundedWheels < 3 ? right.torquePerKg * m * Math.min(1, tilt) : 0;

    for (let k = 0; k < n; k++) {
      // Rotation dans le monde.
      const wx = lx * ax + ux * ay + fx * az;
      const wy = ly * ax + uy * ay + fy * az;
      const wz = lz * ax + uz * ay + fz * az;
      const af = -dragF * (vx * fx + vy * fy + vz * fz);
      const al = -dragL * (vx * lx + vy * ly + vz * lz);
      const au = -dragU * (vx * ux + vy * uy + vz * uz) + liftF + liftR;
      let Fx = af * fx + al * lx + au * ux;
      let Fy = af * fy + al * ly + au * uy - m * PHYSICS.gravity;
      let Fz = af * fz + al * lz + au * uz;
      let Tx = 0;
      let Ty = 0;
      let Tz = 0;

      let shaft = 0;
      let pull = 0;
      for (let i = 0; i < 4; i++) {
        const { share, pull: p } = this.scratch[i];
        shaft += share * this.wheels[i].omega;
        pull += share * p;
      }
      const passed = train.step(h, shaft * ratio, (pull * ratio) / spec.wheelInertia, inverse) * ratio;

      for (let i = 0; i < 4; i++) {
        const w = this.wheels[i];
        const s = this.scratch[i];
        let reaction = 0;
        let rolling = 0;

        if (w.grounded) {
          const front = w.front;
          const cvx = vx + wy * s.rz - wz * s.ry;
          const cvy = vy + wz * s.rx - wx * s.rz;
          const cvz = vz + wx * s.ry - wy * s.rx;
          const vn = cvx * s.nx + cvy * s.ny + cvz * s.nz;
          const rate = -vn * s.invUp;
          const x = Math.max(0, w.compression + s.travel);
          const spring = front ? this.springF : this.springR;
          const damper = rate > 0 ? (front ? this.bumpF : this.bumpR) : front ? this.reboundF : this.reboundR;
          let load = spring * x + damper * clamp(rate, -cfg.maxDamperSpeed, cfg.maxDamperSpeed);
          const mate = this.wheels[i ^ 1];
          const mateX = mate.grounded ? mate.compression + this.scratch[i ^ 1].travel : 0;
          load += (front ? susp.antiRollFront : susp.antiRollRear) * (x - mateX);
          if (x > susp.travel) load += spring * cfg.bumpStopRatio * (x - susp.travel);
          const nominal = front ? this.loadF : this.loadR;
          load = clamp(load, 0, nominal * cfg.maxForceRatio);
          s.travel += rate * h;
          w.load = load;

          const vl = cvx * s.fx + cvy * s.fy + cvz * s.fz;
          const vt = cvx * s.lx + cvy * s.ly + cvz * s.lz;
          const slipV = w.omega * R - vl;
          const roll = Math.abs(vl);
          // Le pneu est un ressort qui se relâche en roulant : à l'arrêt, il retient la voiture.
          w.slipLong = (w.slipLong + (slipV / tires.relaxLong) * h) / (1 + (roll / tires.relaxLong) * h);
          w.slipLat = (w.slipLat - (vt / tires.relaxLat) * h) / (1 + (roll / tires.relaxLat) * h);
          const peakLat = front ? this.peakLatF : this.peakLatR;
          const rho = Math.hypot(w.slipLong / tires.peakRatio, w.slipLat / peakLat);
          if (rho > low.maxCombinedSlip) {
            const r = low.maxCombinedSlip / rho;
            w.slipLong *= r;
            w.slipLat *= r;
          }
          const fade = roll < low.lowSpeed ? (1 - roll / low.lowSpeed) ** 2 : 0;
          const sl = w.slipLong + (fade * low.lowSpeedDampingLong * slipV) / tires.relaxLong;
          const st = w.slipLat - (fade * low.lowSpeedDampingLat * vt) / tires.relaxLat;
          const charge = clamp(load / nominal, low.loadRatioMin, low.loadRatioMax);
          const sliding = 1 - MECHANICS.tyre.slideLoss * Math.min(1, w.scrub / MECHANICS.tyre.slideSpeed);
          const maxForce = s.grip * sliding * Math.pow(charge, -tires.loadSensitivity) * load;
          combinedTireForce(this.curveFront, sl, st, tires.peakRatio, peakLat, maxForce, forceTmp);
          w.slip = forceTmp.slip;
          w.scrub = Math.hypot(slipV, vt);
          const fl = forceTmp.long;
          const ft = forceTmp.lat;
          w.heat = Math.min(1, w.heat + (w.scrub * Math.hypot(fl, ft) * h) / MECHANICS.tyre.heatEnergy);
          reaction = fl * R;
          rolling = s.rolling * load * R;

          const nfx = s.nx * load;
          const nfy = s.ny * load;
          const nfz = s.nz * load;
          const lfx = s.fx * fl;
          const lfy = s.fy * fl;
          const lfz = s.fz * fl;
          const tfx = s.lx * ft;
          const tfy = s.ly * ft;
          const tfz = s.lz * ft;
          Fx += nfx + lfx + tfx;
          Fy += nfy + lfy + tfy;
          Fz += nfz + lfz + tfz;
          // Couple : la charge s'applique au contact, les efforts du pneu aux centres de tangage et de roulis.
          const ax1 = s.rx + ux * susp.pitchCenter;
          const ay1 = s.ry + uy * susp.pitchCenter;
          const az1 = s.rz + uz * susp.pitchCenter;
          const ax2 = s.rx + ux * susp.rollCenter;
          const ay2 = s.ry + uy * susp.rollCenter;
          const az2 = s.rz + uz * susp.rollCenter;
          Tx += s.ry * nfz - s.rz * nfy + ay1 * lfz - az1 * lfy + ay2 * tfz - az2 * tfy;
          Ty += s.rz * nfx - s.rx * nfz + az1 * lfx - ax1 * lfz + az2 * tfx - ax2 * tfz;
          Tz += s.rx * nfy - s.ry * nfx + ax1 * lfy - ay1 * lfx + ax2 * tfy - ay2 * tfx;
        }

        // Rotation de la roue : moteur, réaction du sol, puis freins qui peuvent la bloquer net.
        const inertia = spec.wheelInertia;
        let drive = passed * s.share;
        if (s.share > 0) {
          const other = this.wheels[i ^ 1];
          drive -= clamp((w.omega - other.omega) * spec.diffLock, -DRIVING.diffLockMax, DRIVING.diffLockMax);
        }
        const before = w.omega;
        w.omega += ((drive - reaction) / inertia) * h;
        let brake = s.brake;
        if (brake > 0 && this.assists.abs && Math.abs(vLong) > DRIVING.abs.minSpeed && !(this.controls.handbrake > 0.1 && !w.front)) {
          const excess = -w.slipLong * Math.sign(vLong) - tires.peakRatio * DRIVING.abs.target;
          if (excess > 0) brake *= clamp(1 - excess / (tires.peakRatio * DRIVING.abs.band), DRIVING.abs.minimum, 1);
        }
        const stop = ((brake + rolling) / inertia) * h;
        w.omega = Math.abs(w.omega) <= stop ? 0 : w.omega - Math.sign(w.omega) * stop;
        s.pull = ((w.omega - before) / h) * inertia - passed * s.share;
        w.spin += w.omega * h;
      }

      vx += (Fx / m) * h;
      vy += (Fy / m) * h;
      vz += (Fz / m) * h;

      // L'air allège l'avant ou l'arrière : un couple de tangage.
      Tx += lx * pitchLift;
      Ty += ly * pitchLift;
      Tz += lz * pitchLift;
      if (rightTorque > 0) {
        // Axe qui ramène le toit vers le ciel : up × (0,1,0).
        Tx += -uz * rightTorque;
        Tz += ux * rightTorque;
      }
      const tl = Tx * lx + Ty * ly + Tz * lz;
      const tu = Tx * ux + Ty * uy + Tz * uz;
      const tf = Tx * fx + Ty * fy + Tz * fz;
      const nax = ax + ((tl - (iz - iy) * ay * az) / ix) * h;
      const nay = ay + ((tu - (ix - iz) * az * ax) / iy) * h;
      const naz = az + ((tf - (iy - ix) * ax * ay) / iz) * h;
      ax = nax;
      ay = nay;
      az = naz;
      if (airborne || rightTorque > 0) {
        const d = Math.exp(-(rightTorque > 0 ? right.angularDamping : DRIVING.airAngularDamping) * h);
        ax *= d;
        ay *= d;
        az *= d;
      }
    }

    impulseTmp.x = (vx - V.x) * m;
    impulseTmp.y = (vy - V.y) * m;
    impulseTmp.z = (vz - V.z) * m;
    const jx = (ax - ax0) * ix;
    const jy = (ay - ay0) * iy;
    const jz = (az - az0) * iz;
    torqueTmp.x = lx * jx + ux * jy + fx * jz;
    torqueTmp.y = ly * jx + uy * jy + fy * jz;
    torqueTmp.z = lz * jx + uz * jy + fz * jz;
    this.body.applyImpulse(impulseTmp, true);
    this.body.applyTorqueImpulse(torqueTmp, true);
    this.expectedVel.x = vx;
    this.expectedVel.y = vy;
    this.expectedVel.z = vz;
  }

  /** Après `world.step()` : lit le résultat et détecte les chocs. */
  postStep(dt: number): void {
    // `pos` et `rot` contiennent encore l'état d'avant le pas.
    Object.assign(this.prevPos, this.pos);
    Object.assign(this.prevRot, this.rot);
    const P = this.body.translation(this.pos);
    const Q = this.body.rotation(this.rot);
    const V = this.body.linvel(this.vel);
    this.body.angvel(this.angVel);

    const { x: qx, y: qy, z: qz, w: qw } = Q;
    const fx = 2 * (qx * qz + qw * qy);
    const fz = 1 - 2 * (qx * qx + qy * qy);
    const fy = 2 * (qy * qz - qw * qx);
    const lx = 1 - 2 * (qy * qy + qz * qz);
    const ly = 2 * (qx * qy + qw * qz);
    const lz = 2 * (qx * qz - qw * qy);
    const uy = 1 - 2 * (qx * qx + qz * qz);
    this.yaw = yawOf(Q);
    this.speed = V.x * fx + V.y * fy + V.z * fz;
    this.lateral = V.x * lx + V.y * ly + V.z * lz;
    this.accelLong = damp(this.accelLong, (this.speed - this.prevSpeed) / dt, 12, dt);
    this.accelLat = damp(this.accelLat, this.angVel.y * this.speed, 12, dt);
    this.prevSpeed = this.speed;

    // Tout écart entre la vitesse prévue et la vitesse obtenue vient d'un contact de carrosserie.
    const dx = V.x - this.expectedVel.x;
    const dy = V.y - this.expectedVel.y;
    const dz = V.z - this.expectedVel.z;
    const impulse = Math.hypot(dx, dy, dz) * this.mass;
    const I = this.impact;
    I.impulse = 0;
    if (impulse > DRIVING.impact.minImpulse) {
      const flat = Math.hypot(dx, dz) || 1;
      I.impulse = impulse;
      I.dirX = -(dx * lx + dy * ly + dz * lz) / flat;
      I.dirZ = -(dx * fx + dy * fy + dz * fz) / flat;
      this.locateImpact(P, lx, lz, fx, fz);
    }

    // Sur le toit ou le flanc, à l'arrêt : on remet la voiture sur ses roues.
    const reset = PHYSICS.selfRight;
    const tilted = uy < Math.cos(reset.resetTiltDeg * DEG) && Math.hypot(V.x, V.y, V.z) < reset.resetSpeed;
    this.tiltedFor = tilted ? this.tiltedFor + dt : 0;
    if (this.tiltedFor > reset.resetAfter) {
      this.rightings++;
      const ground = this.physics.groundHeight(P.x, P.y + 1, P.z) ?? P.y;
      this.teleport(P.x, ground + 0.35, P.z, this.yaw);
    }
  }

  /** Retrouve le point de contact le plus chargé ; à défaut, le bord de la voiture côté choc. */
  private locateImpact(P: Vec3, lx: number, lz: number, fx: number, fz: number): void {
    const I = this.impact;
    const world = this.physics.world;
    let best = 0;
    I.other = -1;
    for (const c of this.colliders) {
      world.contactPairsWith(c, (other) => {
        world.contactPair(c, other, (manifold) => {
          for (let i = 0; i < manifold.numSolverContacts(); i++) {
            const j = i < manifold.numContacts() ? manifold.contactImpulse(i) : 0;
            if (j >= best && manifold.solverContactPoint(i, pointTmp)) {
              best = j;
              I.x = pointTmp.x;
              I.y = pointTmp.y;
              I.z = pointTmp.z;
              I.other = other.handle;
            }
          }
        });
      });
    }
    if (I.other < 0) {
      const hw = this.spec.width / 2;
      const hl = this.spec.length / 2;
      const k = 1 / Math.max(Math.abs(I.dirX) / hw, Math.abs(I.dirZ) / hl, 1e-3);
      I.x = P.x + (lx * I.dirX + fx * I.dirZ) * k;
      I.y = P.y + 0.5;
      I.z = P.z + (lz * I.dirX + fz * I.dirZ) * k;
    }
  }

  // --- transmission, direction, aides ----------------------------------------

  /** Pédales effectives une fois choisie la marche avant ou arrière. */
  private gas = 0;
  private stop = 0;

  private updateDriveline(dt: number, vLong: number): void {
    const c = this.controls;
    const throttle = clamp01(c.throttle);
    const brake = clamp01(c.brake);
    const g = this.spec.gearbox;
    this.sinceShift += dt;
    this.shifting = Math.max(0, this.shifting - dt);

    if (this.held) {
      this.gear = 1;
      this.gas = 0;
      this.stop = 1;
      return;
    }

    if (this.gear === Gear.Reverse) {
      this.gas = brake;
      this.stop = throttle;
      if (throttle > 0.05 && vLong > -DRIVING.reverse.switchSpeed) {
        this.gear = 1;
        this.reverseHold = 0;
        this.gas = throttle;
        this.stop = 0;
      }
      return;
    }

    this.gas = throttle;
    this.stop = brake;
    // Frein maintenu à l'arrêt : marche arrière.
    if (brake > 0.05 && throttle < 0.05 && vLong < DRIVING.reverse.switchSpeed) {
      this.reverseHold += dt;
      if (this.reverseHold > DRIVING.reverse.holdTime) {
        this.gear = Gear.Reverse;
        this.gas = brake;
        this.stop = 0;
        this.sinceShift = 0;
        return;
      }
    } else {
      this.reverseHold = 0;
    }

    // Voiture qui recule en marche avant (demi-tour raté) : les gaz la freinent d'eux-mêmes.
    if (this.shifting > 0 || this.sinceShift < DRIVING.minShiftInterval) return;
    const demand = Math.max(throttle, brake * DRIVING.shift.brakeDemand);
    const rpm = this.rpmAt(this.gear, vLong);
    const up = lerp(g.upshift.light, g.upshift.full, throttle);
    const down = lerp(g.downshift.light, g.downshift.full, demand);
    if (this.gear < g.ratios.length && ((throttle > 0.05 && rpm > up) || rpm > this.spec.engine.redline * DRIVING.shift.limit)) {
      this.gear++;
      this.shifting = g.shiftTime;
      this.sinceShift = 0;
    } else if (this.gear > 1 && rpm < down) {
      let target = this.gear;
      while (target > 1 && this.rpmAt(target - 1, vLong) < up * DRIVING.shift.after && this.rpmAt(target, vLong) < down) target--;
      if (target !== this.gear) {
        this.gear = target;
        this.shifting = g.shiftTime;
        this.sinceShift = 0;
      }
    }
  }

  /** Prépare le moteur et l'embrayage pour ce pas, après les aides. */
  private runEngine(dt: number, vLong: number): void {
    const { spec, train } = this;
    const g = spec.gearbox;
    const ratio = (this.gear === Gear.Reverse ? -g.reverse : g.ratios[this.gear - 1]) * g.final;

    let shaft = 0;
    let slip = 0;
    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i];
      const s = this.scratch[i];
      s.share = !this.isDriven(w) ? 0 : spec.drive === 'awd' ? (w.front ? (spec.awdFront ?? 0.5) : 1 - (spec.awdFront ?? 0.5)) / 2 : 0.5;
      if (s.share === 0) continue;
      shaft += s.share * w.omega * ratio;
      if (w.grounded) {
        const side = (DRIVING.tcs.sideShare * w.slipLat) / (w.front ? this.peakLatF : this.peakLatR);
        slip = Math.max(slip, Math.hypot(w.slipLong / spec.tires.peakRatio, side));
      }
    }

    // Antipatinage : laisse un peu de glisse, coupe franchement au-delà.
    const tc = DRIVING.tcs;
    this.heaving = this.gas > 0.5 && Math.abs(vLong) < DRIVING.heave.speed ? this.heaving + dt : 0;
    const wanted = this.assists.tcs && this.gas > 0.05 && this.heaving < DRIVING.heave.after ? clamp(1 - (slip - tc.target) / tc.band, tc.minimum, 1) : 1;
    this.tcFactor = damp(this.tcFactor, wanted, wanted < this.tcFactor ? tc.cutRate : tc.returnRate, dt);

    if (this.condition.engineDead) {
      train.die(dt, DRIVING.revs.dying);
      this.engineLoad = 0;
      return;
    }
    const open = this.held || this.shifting > 0 || (this.controls.handbrake > 0.5 && spec.drive !== 'fwd');
    const throttle = this.held ? clamp01(this.controls.throttle) : this.gas;
    const match = this.shifting > 0 && !this.held ? Math.max(shaft, spec.engine.idle / RPM) : -1;
    const power = this.condition.power * (open ? 1 : this.tcFactor * this.launchBoost);
    train.prepare(dt, throttle, shaft, open, power, match);
    this.engineLoad = this.shifting > 0 ? 0.15 : train.cut ? 0.1 : throttle * this.condition.power * (open ? 0.6 : 1);
  }

  private isDriven(w: WheelState): boolean {
    const d = this.spec.drive;
    return d === 'awd' || (d === 'fwd') === w.front;
  }

  /** Répartit la pédale, le frein à main et les corrections des aides sur les quatre roues. */
  private placeBrakes(dt: number, vLong: number): void {
    const { spec } = this;
    const b = spec.brakes;
    const M = MECHANICS;
    // À l'arrêt sans gaz, un léger frein automatique évite de reculer dans les pentes.
    const idle = this.gas < 0.03 && Math.abs(vLong) < DRIVING.autoHoldSpeed ? DRIVING.autoHoldBrake : 0;
    const fade = 1 - M.brakes.fadeLoss * clamp01((this.brakeHeat - M.brakes.fadeFrom) / (1 - M.brakes.fadeFrom));
    const pedal = Math.max(this.stop * fade, idle, this.condition.engineDead ? DRIVING.deadEngineBrake : 0);
    const hand = clamp01(this.controls.handbrake);
    // Le correcteur freine les roues du côté vers lequel il veut ramener le nez.
    const correction = Math.min((Math.abs(this.yawDemand) / (spec.trackFront / 2)) * spec.wheelRadius, b.torque * M.stability.wheel);
    let power = 0;
    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i];
      const s = this.scratch[i];
      s.brake = (pedal * b.torque * (w.front ? b.front : 1 - b.front)) / 2;
      if (correction > 0) {
        const part = correction * (w.front ? M.stability.front : 1 - M.stability.front);
        if (w.left === this.yawDemand > 0) s.brake += part;
        else s.brake = Math.max(0, s.brake - part * M.stability.release);
      }
      // Une roue motrice qui s'emballe seule est freinée : l'autre retrouve du couple.
      if (s.share > 0 && this.assists.tcs && this.gas > 0.05 && w.grounded && this.heaving < DRIVING.heave.after) {
        const extra = Math.abs(w.slipLong) / spec.tires.peakRatio - DRIVING.tcs.target;
        if (extra > 0) s.brake += extra * M.spinBrake * b.torque;
      }
      power += s.brake * Math.abs(w.omega);
      if (!w.front) s.brake += (hand * b.handbrake) / 2;
    }
    this.brakeHeat = clamp01(this.brakeHeat * (1 - dt / M.brakes.cooling) + (power * dt) / (M.brakes.heatEnergy * b.capacity * spec.mass));
  }

  private updateSteering(dt: number, vLong: number, vLat: number, yawRate: number): void {
    const spec = this.spec;
    const st = spec.steering;
    const cfg = DRIVING.steering;
    const v = Math.abs(vLong);
    // Au-delà d'une certaine vitesse, tourner plus ne ferait que glisser : on borne l'angle à ce que
    // les pneus peuvent utiliser (rayon possible + dérive optimale).
    const grip = this.physics.wet ? cfg.wetGrip : cfg.dryGrip;
    const geometric = Math.atan((spec.wheelbase * grip * PHYSICS.gravity) / Math.max(v * v, 1));
    const over = lerp(st.overPeak, cfg.overPeakFast, smoothstep(cfg.slowSpeed, cfg.fastSpeed, v));
    // Dérive de l'essieu arrière : positive quand il part vers la gauche.
    const rearSlip = Math.atan2(vLat - yawRate * (spec.wheelbase / 2 + this.comZ), Math.max(vLong, 0.5));
    const wanted = -clamp(this.controls.steer, -1, 1);
    let limit = geometric + spec.tires.peakAngleFront * DEG * over;
    if (wanted * rearSlip > 0 && vLong > cfg.assistMinSpeed) limit += Math.abs(rearSlip) * cfg.counterBonus;
    let target = wanted * Math.min(st.maxAngle * DEG, limit);

    // Aide au contrebraquage : quand l'arrière part, les roues avant suivent la trajectoire réelle.
    const ya = DRIVING.yawAssist;
    this.yawAssist = this.controls.handbrake > 0.1 ? 0 : Math.min(1, this.yawAssist + ya.returnRate * dt);
    this.yawDemand = 0;
    if (this.assists.countersteer) {
      if (vLong > cfg.assistMinSpeed) {
        const amount = smoothstep(cfg.assistStart * DEG, cfg.assistFull * DEG, Math.abs(rearSlip));
        target += rearSlip * amount * cfg.assistGain;
      }
      // La rotation aggrave la glissade : le correcteur la retient en freinant une roue avant.
      const flat = Math.hypot(vLong, vLat);
      if (flat > ya.minSpeed && yawRate * rearSlip < 0 && this.groundedWheels > 1) {
        const allowed = (ya.margin * grip * PHYSICS.gravity) / flat;
        const excess = clamp01((Math.abs(yawRate) - allowed) / ya.band);
        const fast = smoothstep(ya.slowSpeed, ya.fastSpeed, flat);
        const amount = smoothstep(lerp(ya.start, ya.startFast, fast) * DEG, lerp(ya.full, ya.fullFast, fast) * DEG, Math.abs(rearSlip));
        this.yawDemand = -Math.sign(yawRate) * excess * amount * this.yawAssist * ya.torquePerKg * this.mass;
      }
      if (vLong > ya.slowSpeed && this.groundedWheels > 2) {
        const fast = smoothstep(ya.slowSpeed, ya.fastSpeed, vLong);
        const turn = (vLong * Math.tan(wanted * limit)) / (spec.wheelbase * (1 + (vLong / ya.characteristicSpeed) ** 2));
        const possible = (grip * PHYSICS.gravity) / vLong;
        const error = yawRate - clamp(turn, -possible, possible);
        const beyond = Math.sign(error) * Math.max(0, Math.abs(error) - MECHANICS.stability.slack);
        this.yawDemand -= clamp(beyond / ya.trackBand, -1, 1) * fast * this.yawAssist * ya.trackTorquePerKg * this.mass;
      }
    }
    target += this.condition.steerPull * smoothstep(DRIVING.pullSpeed[0], DRIVING.pullSpeed[1], v);
    const max = st.maxAngle * DEG;
    const rate = lerp(st.rate, st.rateFast, smoothstep(DRIVING.rateSpeed[0], DRIVING.rateSpeed[1], v)) * DEG;
    this.steerAngle = approach(this.steerAngle, clamp(target, -max, max), rate * dt);

    // Géométrie d'Ackermann : la roue intérieure braque davantage.
    const t = Math.tan(this.steerAngle) / spec.wheelbase;
    this.wheels[0].steer = Math.atan((spec.wheelbase * t) / (1 - (t * spec.trackFront) / 2));
    this.wheels[1].steer = Math.atan((spec.wheelbase * t) / (1 + (t * spec.trackFront) / 2));
  }
}
