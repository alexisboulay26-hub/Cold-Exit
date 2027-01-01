import {
  BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, type Material, type MeshStandardMaterial,
} from 'three';
import { CAR_DESIGNS, CIVIL_DIMS, type CarDesign, type CarDims } from '../../config/carShapes';
import type { CarLook } from '../../config/looks';
import { PLAYER_CARS, POLICE_CARS, type PlayerCarId, type VehicleId } from '../../config/vehicles';
import type { Quat } from '../../core/math';
import { castNearShadow, makeShadowMaterial, onlyShadow } from '../shadows';
import { buildCarBody, type CarBody } from './bodyGeometry';
import type { Detail } from './bodySurface';
import { makeCarMaterial, makeWheelMaterial } from './carMaterial';
import { ContactShadows } from './contactShadow';
import { Dents } from './dents';
import { paintCar, type CarTextures } from './carPaint';
import { dress } from './dress';
import type { CarMeshData } from './meshBuilder';
import { buildSilhouette } from './silhouette';
import { buildWheel, type WheelDetail } from './wheelGeometry';

/** Feux et état d'une voiture, valeurs de 0 à 1 ; un phare à -1 est cassé. */
export interface CarLights {
  headLeft: number;
  headRight: number;
  /** 0,3 = feux de position, 1 = freinage. */
  tail: number;
  reverse: number;
  blinkLeft: number;
  blinkRight: number;
  beaconRed: number;
  beaconBlue: number;
  /** Ligne de ses bosses, ou -1. */
  dent: number;
}

export const carLights = (): CarLights => ({
  headLeft: 0, headRight: 0, tail: 0, reverse: 0, blinkLeft: 0, blinkRight: 0, beaconRed: 0, beaconBlue: 0, dent: -1,
});

/** Pose de roue dans le repère de la voiture. */
export interface WheelPose {
  x: number;
  z: number;
  lift: number;
  steer: number;
  spin: number;
}

export const dimsOf = (id: VehicleId): CarDims => {
  if (id in PLAYER_CARS) return PLAYER_CARS[id as keyof typeof PLAYER_CARS];
  if (id in POLICE_CARS) return POLICE_CARS[id as keyof typeof POLICE_CARS];
  return CIVIL_DIMS[id as keyof typeof CIVIL_DIMS];
};

const PLATES: Partial<Record<VehicleId, string>> = {
  marlo: 'M-90 SEL', moineau: 'MO 618', pico: 'RS 212', lumen: 'T 404', bastion: 'BST 41', mastoc: 'MST 88', vesper: 'V-GT 07', ravin: 'R4 WD', tonnerre: 'V8 1969', nocturne: 'N-12', patrol: '27', interceptor: '08', taxi: 'T 118', van: 'LV 530',
};

const m4 = new Matrix4();
const w4 = new Matrix4();
const color = new Color();

/** Géométrie avec attributs d'instance. */
export function toGeometry(mesh: CarMeshData): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(mesh.positions, 3));
  g.setAttribute('normal', new BufferAttribute(mesh.normals, 3));
  g.setAttribute('uv', new BufferAttribute(mesh.uvs, 2));
  g.setAttribute('aLight', new BufferAttribute(mesh.lights, 1));
  g.setIndex(new BufferAttribute(mesh.indices, 1));
  return g;
}

/** Lot d'instances d'une même carrosserie : recompté à chaque image. */
class Batch {
  readonly mesh: InstancedMesh<BufferGeometry, Material>;
  readonly lightsA: InstancedBufferAttribute | null = null;
  readonly lightsB: InstancedBufferAttribute | null = null;
  readonly dent: InstancedBufferAttribute | null = null;
  private readonly capacity: number;

  constructor(geometry: BufferGeometry, material: Material, capacity: number, withLights: boolean, tinted = true) {
    this.capacity = capacity;
    if (withLights) {
      this.lightsA = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(DynamicDrawUsage);
      this.lightsB = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(DynamicDrawUsage);
      this.dent = new InstancedBufferAttribute(new Float32Array(capacity).fill(-1), 1).setUsage(DynamicDrawUsage);
      geometry.setAttribute('iDent', this.dent);
      geometry.setAttribute('iLightsA', this.lightsA);
      geometry.setAttribute('iLightsB', this.lightsB);
    }
    this.mesh = new InstancedMesh(geometry, material, capacity);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    if (tinted) this.mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(capacity * 3).fill(1), 3).setUsage(DynamicDrawUsage);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
  }

  push(matrix: Matrix4, tint: Color | null, lights: CarLights | null): void {
    const i = this.mesh.count;
    if (i >= this.capacity) return;
    this.mesh.count = i + 1;
    this.mesh.setMatrixAt(i, matrix);
    if (tint) this.mesh.setColorAt(i, tint);
    if (lights && this.lightsA && this.lightsB && this.dent) {
      this.dent.setX(i, lights.dent);
      this.lightsA.setXYZW(i, lights.headLeft, lights.headRight, lights.tail, lights.reverse);
      this.lightsB.setXYZW(i, lights.blinkLeft, lights.blinkRight, lights.beaconRed, lights.beaconBlue);
    }
  }

  commit(): void {
    const n = this.mesh.count;
    this.mesh.visible = n > 0;
    if (n === 0) return;
    const send = (a: InstancedBufferAttribute | null, size: number): void => {
      if (!a) return;
      a.clearUpdateRanges();
      a.addUpdateRange(0, n * size);
      a.needsUpdate = true;
    };
    send(this.mesh.instanceMatrix as InstancedBufferAttribute, 16);
    send(this.mesh.instanceColor, 3);
    send(this.lightsA, 4);
    send(this.lightsB, 4);
    send(this.dent, 1);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.dispose();
  }
}

interface Model {
  design: CarDesign;
  dims: CarDims;
  bodies: Map<Detail, CarBody>;
  batches: Map<Detail, Batch>;
  shadow: Batch | null;
  material: MeshStandardMaterial | null;
  /** Ce que la peinture actuelle montre : on ne repeint que si cela change. */
  painted: string;
}

/** Tout ce qui est peint dans la texture ; la couleur, elle, vient de l'instance. */
const paintKey = ({ details: d }: CarDesign): string => [d.livery, d.accent, d.metallic, d.rough, d.wear].join();

/** Limites d'instances par lot. */
const CAPACITY = { body: 72, wheels: 288 } as const;

/**
 * Dessine toutes les voitures. À chaque image : `begin()`, un `draw()` par voiture visible, `end()`.
 * Une carrosserie = un appel de rendu par modèle et par finesse, quel que soit le nombre de voitures.
 */
export class Fleet {
  readonly group = new Group();
  readonly dents = new Dents();
  private readonly models = new Map<VehicleId, Model>();
  private readonly wheels = new Map<string, Batch>();
  private readonly contact = new ContactShadows(CAPACITY.body);
  private readonly wheelMaterial = makeWheelMaterial();
  private readonly shadowMaterial = makeShadowMaterial();
  private readonly ppm: number;
  private readonly anisotropy: number;

  constructor(ppm: number, anisotropy: number) {
    this.ppm = ppm;
    this.anisotropy = anisotropy;
    this.group.add(this.contact.mesh);
  }

  private model(id: VehicleId): Model {
    let m = this.models.get(id);
    if (!m) {
      m = { design: CAR_DESIGNS[id], dims: dimsOf(id), bodies: new Map(), batches: new Map(), shadow: null, material: null, painted: '' };
      this.models.set(id, m);
    }
    return m;
  }

  body(id: VehicleId, detail: Detail): CarBody {
    const m = this.model(id);
    let b = m.bodies.get(detail);
    if (!b) {
      // La forme vient toujours du modèle : une peinture choisie par le joueur n'enlève pas l'enseigne d'un taxi.
      b = buildCarBody(m.dims, CAR_DESIGNS[id], detail, detail === 2 ? undefined : this.body(id, 2));
      m.bodies.set(detail, b);
    }
    return b;
  }

  /** Matière d'un modèle, peinte au premier usage. */
  material(id: VehicleId): MeshStandardMaterial {
    const m = this.model(id);
    if (!m.material) m.material = makeCarMaterial(this.paint(id, m), this.anisotropy, this.dents);
    return m.material;
  }

  private paint(id: VehicleId, m: Model): CarTextures {
    m.painted = paintKey(m.design);
    return paintCar(this.body(id, 2), m.design, id in CIVIL_DIMS ? this.ppm * 0.5 : this.ppm, PLATES[id] ?? 'PS 311');
  }

  /** Habille une voiture du joueur. Seul un nouveau motif ou une nouvelle matière demande de repeindre. */
  dress(id: PlayerCarId, look: CarLook): void {
    const m = this.model(id);
    m.design = dress(CAR_DESIGNS[id], look);
    if (!m.material || m.painted === paintKey(m.design)) return;
    const tex = this.paint(id, m);
    for (const [map, image] of [[m.material.map, tex.albedo], [m.material.roughnessMap, tex.params]] as const) {
      if (!map) continue;
      map.image = image;
      map.needsUpdate = true;
    }
  }

  /** Couleur actuelle d'un modèle. */
  colorOf(id: VehicleId): number {
    return this.model(id).design.details.color;
  }

  private batch(id: VehicleId, detail: Detail): Batch {
    const m = this.model(id);
    let b = m.batches.get(detail);
    if (!b) {
      b = new Batch(toGeometry(this.body(id, detail).mesh), this.material(id), CAPACITY.body, true);
      // Seules les voitures toutes proches portent l'ombre de leur vraie forme.
      if (detail === 2) castNearShadow(b.mesh);
      m.batches.set(detail, b);
      this.group.add(b.mesh);
    }
    return b;
  }

  /** Construit et peint un modèle à toutes ses finesses, sans le montrer. */
  prepare(id: VehicleId): void {
    for (const detail of [2, 1, 0] as const) {
      this.batch(id, detail);
      this.wheelBatch(this.model(id).design.details.rim, detail);
    }
    this.shadow(id);
  }

  /**
   * Construit et peint d'avance un modèle à toutes ses finesses, avec ses roues et son ombre, et en place un
   * exemplaire : la première voiture de police aperçue ne doit pas figer l'image.
   */
  warm(id: VehicleId, matrix: Matrix4, wheels: readonly WheelPose[], lights: CarLights): void {
    for (const detail of [2, 1, 0] as const) {
      this.draw(id, detail, matrix, 0xffffff, lights);
      this.drawWheels(id, matrix, wheels, detail);
    }
    this.drawShadow(id, matrix);
    this.drawContact(id, matrix);
  }

  private wheelBatch(rim: CarDesign['details']['rim'], detail: WheelDetail): Batch {
    const key = `${rim}-${detail}`;
    let b = this.wheels.get(key);
    if (!b) {
      b = new Batch(toGeometry(buildWheel(rim, detail)), this.wheelMaterial, CAPACITY.wheels, false);
      if (detail === 2) castNearShadow(b.mesh);
      this.wheels.set(key, b);
      this.group.add(b.mesh);
    }
    return b;
  }

  begin(): void {
    for (const m of this.models.values()) {
      for (const b of m.batches.values()) b.mesh.count = 0;
      if (m.shadow) m.shadow.mesh.count = 0;
    }
    for (const b of this.wheels.values()) b.mesh.count = 0;
    this.contact.begin();
  }

  /** Ombre douce au contact du sol. */
  drawContact(id: VehicleId, matrix: Matrix4): void {
    this.contact.add(matrix, this.model(id).dims);
  }

  /** Carrosserie d'une voiture ordinaire. */
  draw(id: VehicleId, detail: Detail, matrix: Matrix4, tint: number, lights: CarLights): void {
    this.batch(id, detail).push(matrix, color.setHex(tint), lights);
  }

  /** Ombre simplifiée : inutile pour une carrosserie de finesse 2, qui porte déjà la sienne. */
  drawShadow(id: VehicleId, matrix: Matrix4): void {
    this.shadow(id).push(matrix, null, null);
  }

  private shadow(id: VehicleId): Batch {
    const m = this.model(id);
    if (!m.shadow) {
      m.shadow = new Batch(buildSilhouette(this.body(id, 2).surface), this.shadowMaterial, CAPACITY.body, false, false);
      this.group.add(onlyShadow(m.shadow.mesh));
    }
    return m.shadow;
  }

  /** Quatre roues, posées dans le repère de la voiture. */
  drawWheels(id: VehicleId, matrix: Matrix4, poses: readonly WheelPose[], detail: WheelDetail): void {
    const m = this.model(id);
    const batch = this.wheelBatch(m.design.details.rim, detail);
    color.setHex(m.design.details.rimColor);
    const r = m.dims.wheelRadius;
    for (const w of poses) {
      wheelMatrix(w, r, m.dims.wheelWidth);
      m4.multiplyMatrices(matrix, w4);
      batch.push(m4, color, null);
    }
  }

  end(): void {
    for (const m of this.models.values()) {
      for (const b of m.batches.values()) b.commit();
      m.shadow?.commit();
    }
    for (const b of this.wheels.values()) b.commit();
    this.contact.end();
  }

  /** Rend la mémoire d'un modèle : il sera reconstruit s'il sert à nouveau. */
  release(id: VehicleId): void {
    const m = this.models.get(id);
    if (!m) return;
    this.models.delete(id);
    for (const b of [...m.batches.values(), m.shadow]) {
      if (!b) continue;
      this.group.remove(b.mesh);
      b.dispose();
    }
    if (!m.material) return;
    m.material.map?.dispose();
    m.material.roughnessMap?.dispose();
    m.material.dispose();
  }

  /** Modèles gardés en mémoire. */
  get loaded(): VehicleId[] {
    return [...this.models.keys()];
  }

  dispose(): void {
    for (const id of this.loaded) this.release(id);
    for (const b of this.wheels.values()) b.dispose();
    this.contact.dispose();
    this.dents.dispose();
    this.wheelMaterial.map?.dispose();
    this.wheelMaterial.roughnessMap?.dispose();
    this.wheelMaterial.dispose();
    this.shadowMaterial.dispose();
  }
}

/** Matrice locale d'une roue : échelle, rotation propre, demi-tour pour le côté droit, braquage, position. */
function wheelMatrix(w: WheelPose, radius: number, width: number): void {
  const side = w.x > 0 ? 1 : -1;
  const cs = Math.cos(w.steer);
  const ss = Math.sin(w.steer);
  const cr = Math.cos(w.spin);
  const sr = Math.sin(w.spin);
  // Colonnes : axe x (essieu), y et z tournés par la rotation propre.
  const e = w4.elements;
  e[0] = cs * side * width;
  e[1] = 0;
  e[2] = -ss * side * width;
  e[3] = 0;
  e[4] = ss * sr * radius;
  e[5] = cr * radius;
  e[6] = cs * sr * radius;
  e[7] = 0;
  e[8] = ss * cr * radius * side;
  e[9] = -sr * radius * side;
  e[10] = cs * cr * radius * side;
  e[11] = 0;
  e[12] = w.x;
  e[13] = radius + w.lift;
  e[14] = w.z;
  e[15] = 1;
}

/** Matrice de pose à partir d'une position et d'un quaternion. */
export function poseMatrix(x: number, y: number, z: number, q: Quat, out: Matrix4): Matrix4 {
  const e = out.elements;
  const x2 = q.x + q.x;
  const y2 = q.y + q.y;
  const z2 = q.z + q.z;
  const xx = q.x * x2;
  const xy = q.x * y2;
  const xz = q.x * z2;
  const yy = q.y * y2;
  const yz = q.y * z2;
  const zz = q.z * z2;
  const wx = q.w * x2;
  const wy = q.w * y2;
  const wz = q.w * z2;
  e[0] = 1 - (yy + zz);
  e[1] = xy + wz;
  e[2] = xz - wy;
  e[3] = 0;
  e[4] = xy - wz;
  e[5] = 1 - (xx + zz);
  e[6] = yz + wx;
  e[7] = 0;
  e[8] = xz + wy;
  e[9] = yz - wx;
  e[10] = 1 - (xx + yy);
  e[11] = 0;
  e[12] = x;
  e[13] = y;
  e[14] = z;
  e[15] = 1;
  return out;
}
