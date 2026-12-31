import {
  BoxGeometry, CanvasTexture, CylinderGeometry, Group, Mesh, MeshStandardMaterial, PlaneGeometry, RepeatWrapping, SRGBColorSpace, type BufferGeometry,
} from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { FILTER } from '../config/physics';
import type { SurfaceId } from '../config/surfaces';
import { quat, type Quat, type Vec3 } from '../core/math';
import { PhysicsWorld, type RapierBody } from '../physics/world';
import { castShadow } from '../render/shadows';
import { applyCityLight } from '../render/shared';

const tilt = (deg: number): Quat => {
  const a = (deg * Math.PI) / 180;
  return quat(Math.sin(-a / 2), 0, 0, Math.cos(-a / 2));
};

const COLORS: Record<SurfaceId, number> = {
  asphalt: 0x4a4d50, cobble: 0x7c7468, sidewalk: 0x9a9a94, grass: 0x4f6a35, dirt: 0x7a6248, metal: 0x7d878c, wood: 0x8a6a45, sand: 0xc2ac7d,
};

const lit = (color: number, roughness = 0.9): MeshStandardMaterial => {
  const m = new MeshStandardMaterial({ color, roughness });
  m.onBeforeCompile = applyCityLight;
  return m;
};

/** Piste d'essai de développement : lignes droites, revêtements, slalom, bosses, murs, ruelle, tunnel. */
export class TestTrack {
  readonly physics = new PhysicsWorld();
  readonly group = new Group();
  private readonly cones: { body: RapierBody; mesh: Mesh }[] = [];

  constructor() {
    this.ground();
    // Bandes de revêtement à droite de la ligne droite principale.
    this.pad('cobble', -30, 60, 9, 60);
    this.pad('grass', -52, 60, 11, 60);
    this.pad('dirt', -74, 60, 9, 60);
    this.pad('sidewalk', -100, 60, 14, 40, 0.13);

    // Tremplin, pente à 14 %, dos d'âne.
    this.slab('wood', { x: 34, y: 0.42, z: 70 }, { x: 4, y: 0.4, z: 8 }, tilt(12.5));
    this.slab('asphalt', { x: 60, y: -1.2, z: 90 }, { x: 10, y: 3, z: 50 }, tilt(8));
    // Murs : bout de ligne droite, ruelle de 3,4 m, tunnel.
    this.wall({ x: 0, y: 2, z: 420 }, { x: 40, y: 2, z: 0.5 });
    for (const x of [94, 98.4]) this.wall({ x, y: 4, z: 70 }, { x: 0.5, y: 4, z: 60 });
    for (const x of [120, 131]) this.wall({ x, y: 2.5, z: 70 }, { x: 0.5, y: 2.5, z: 40 });
    this.wall({ x: 125.5, y: 5.3, z: 70 }, { x: 6, y: 0.3, z: 40 });

    for (let i = 0; i < 9; i++) this.cone(i % 2 ? 1.2 : -1.2, 60 + i * 18);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      this.cone(-60 + Math.cos(a) * 18, -60 + Math.sin(a) * 18);
    }
    this.physics.step();
  }

  private ground(): void {
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const g = c.getContext('2d');
    if (!g) throw new Error('canvas 2d indisponible');
    g.fillStyle = '#4b4e51';
    g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 9000; i++) {
      const v = 60 + Math.random() * 45;
      g.fillStyle = `rgba(${v},${v + 2},${v + 5},0.35)`;
      g.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
    }
    g.strokeStyle = '#8b8f8f';
    g.lineWidth = 2;
    for (let i = 0; i < 2; i++) g.strokeRect(i * 256, i * 256, 256, 256);
    g.strokeStyle = '#d8d4c4';
    g.lineWidth = 5;
    g.strokeRect(0, 0, 512, 512);
    const t = new CanvasTexture(c);
    t.colorSpace = SRGBColorSpace;
    t.wrapS = t.wrapT = RepeatWrapping;
    t.repeat.set(80, 80);
    t.anisotropy = 8;
    const m = lit(0xffffff, 0.86);
    m.map = t;
    const mesh = new Mesh(new PlaneGeometry(1600, 1600).rotateX(-Math.PI / 2), m);
    mesh.receiveShadow = true;
    this.group.add(mesh);
    this.physics.addGroundBox({ x: 0, y: -1, z: 0 }, { x: 800, y: 1, z: 800 }, 'asphalt');
  }

  private box(p: Vec3, h: Vec3, material: MeshStandardMaterial, q?: Quat): void {
    const mesh = new Mesh(new BoxGeometry(h.x * 2, h.y * 2, h.z * 2), material);
    mesh.position.set(p.x, p.y, p.z);
    if (q) mesh.quaternion.set(q.x, q.y, q.z, q.w);
    castShadow(mesh).receiveShadow = true;
    this.group.add(mesh);
  }

  private pad(surface: SurfaceId, x: number, z: number, hx: number, hz: number, y = 0.012): void {
    this.slab(surface, { x, y: y - 0.25, z }, { x: hx, y: 0.25, z: hz });
  }

  private slab(surface: SurfaceId, p: Vec3, h: Vec3, q?: Quat): void {
    this.physics.addGroundBox(p, h, surface, q);
    this.box(p, h, lit(COLORS[surface]), q);
  }

  private wall(p: Vec3, h: Vec3): void {
    this.physics.addWallBox(p, h);
    this.box(p, h, lit(0x8f8a80));
  }

  private cone(x: number, z: number): void {
    const body = this.physics.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, 0.36, z).setCanSleep(true));
    this.physics.world.createCollider(RAPIER.ColliderDesc.cylinder(0.35, 0.17).setMass(3).setCollisionGroups(FILTER.prop).setFriction(0.6), body);
    const mesh = new Mesh<BufferGeometry, MeshStandardMaterial>(new CylinderGeometry(0.05, 0.2, 0.7, 14), lit(0xe2661b, 0.6));
    castShadow(mesh);
    this.group.add(mesh);
    this.cones.push({ body, mesh });
  }

  update(): void {
    for (const c of this.cones) {
      const p = c.body.translation();
      const r = c.body.rotation();
      c.mesh.position.set(p.x, p.y, p.z);
      c.mesh.quaternion.set(r.x, r.y, r.z, r.w);
    }
  }

}
