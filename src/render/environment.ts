import { BoxGeometry, Color, DoubleSide, Euler, InstancedMesh, Matrix4, MeshBasicMaterial, PMREMGenerator, Quaternion, Scene, Vector3, type Texture, type WebGLRenderer, type WebGLRenderTarget } from 'three';
import type { Atmosphere } from '../config/atmosphere';
import { SCENERY } from '../config/scenery';
import { Rng } from '../core/rng';
import { Sky } from './sky';

/** Reflets du décor, et reflets des carrosseries. */
export interface Environments {
  city: Texture;
  cars: Texture;
}

const matrix = new Matrix4();
const place = new Vector3();
const turn = new Quaternion();
const euler = new Euler();
const size = new Vector3();

/** Des pavés de couleur unie, dessinés en un seul appel. */
class Blocks {
  readonly mesh: InstancedMesh;

  constructor(box: BoxGeometry, material: MeshBasicMaterial, capacity: number) {
    this.mesh = new InstancedMesh(box, material, capacity);
    this.mesh.frustumCulled = false;
    this.mesh.setColorAt(0, new Color());
    this.clear();
  }

  clear(): void {
    this.mesh.count = 0;
    this.mesh.rotation.y = 0;
    this.mesh.visible = false;
  }

  add(color: Color, x: number, y: number, z: number, sx: number, sy: number, sz: number, yaw = 0): void {
    const { mesh } = this;
    const i = mesh.count++;
    mesh.visible = true;
    mesh.setMatrixAt(i, matrix.compose(place.set(x, y, z), turn.setFromEuler(euler.set(0, yaw, 0)), size.set(sx, sy, sz)));
    mesh.setColorAt(i, color);
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }
}

/** Façades, lampadaires et sol de la ville stylisée : au plus 26 façades de 5 fenêtres et 12 lampadaires. */
const CAPACITY = { solids: 32, lights: 150 };

/**
 * Reflets d'environnement : le ciel du moment, plus une ville stylisée. Les carrosseries reçoivent en
 * plus des fenêtres et des lampadaires fictifs ; le sol, lui, reflète les vrais lampadaires de la rue.
 * La scène est gardée d'un ciel à l'autre : rien n'est recompilé quand l'heure change.
 */
export class EnvironmentMaker {
  private readonly pmrem: PMREMGenerator;
  private readonly scene = new Scene();
  private readonly sky = new Sky();
  private readonly box = new BoxGeometry(1, 1, 1);
  private readonly material = new MeshBasicMaterial({ side: DoubleSide, fog: false });
  private readonly solids = new Blocks(this.box, this.material, CAPACITY.solids);
  private readonly lights = new Blocks(this.box, this.material, CAPACITY.lights);
  private targets: WebGLRenderTarget[] = [];
  private indoor: WebGLRenderTarget | null = null;

  constructor(renderer: WebGLRenderer) {
    this.pmrem = new PMREMGenerator(renderer);
    this.scene.add(this.sky.mesh, this.solids.mesh, this.lights.mesh);
  }

  make(a: Atmosphere): Environments {
    const { scene, sky, solids, lights } = this;
    solids.clear();
    lights.clear();
    sky.mesh.visible = true;
    sky.apply(a);
    // Le disque solaire est déjà rendu par la lumière principale : pas de double reflet.
    sky.mesh.material.uniforms.uSunColor.value.setRGB(0, 0, 0);

    const rng = new Rng('reflets');
    const facade = new Color(a.fog.color).multiplyScalar(0.42 * a.sky.level);
    const day = 1 - a.night;
    for (let i = 0; i < 26; i++) {
      const an = (i / 26) * Math.PI * 2 + rng.range(-0.05, 0.05);
      const d = rng.range(20, 34);
      const h = rng.range(5, 15);
      const x = Math.sin(an) * d;
      const z = Math.cos(an) * d;
      const shade = rng.range(0.6, 1.3);
      solids.add(facade.clone().multiplyScalar(shade), x, h / 2 - 2, z, rng.range(5, 9), h, 2, an);
      if (a.night > 0.2) {
        for (let w = 0; w < 5; w++) {
          const c = new Color(rng.chance(0.6) ? 0xffc27a : 0x7fd0dc).multiplyScalar(a.night * rng.range(0.3, 1.2));
          lights.add(c, x * 0.94 + rng.range(-2, 2), rng.range(0, h - 3), z * 0.94, rng.range(0.4, 1.4), 0.5, 0.2, an);
        }
      }
    }
    if (a.night > 0.2) {
      for (let i = 0; i < 12; i++) {
        const an = (i / 12) * Math.PI * 2 + 0.26;
        const c = new Color(i % 3 ? 0xffa75c : 0x9fd6e0).multiplyScalar(9 * a.night);
        lights.add(c, Math.sin(an) * 13, 6.2, Math.cos(an) * 13, 1.3, 0.16, 0.4, an);
      }
    }
    // Sol : assombrit le bas des carrosseries.
    solids.add(new Color(a.sky.ground).multiplyScalar(0.35 + 0.4 * day), 0, -2.2, 0, 90, 0.1, 90);

    const cars = this.pmrem.fromScene(scene, 0.012, 0.1, 100);
    lights.mesh.visible = false;
    const city = this.pmrem.fromScene(scene, 0.012, 0.1, 100);
    for (const t of this.targets) t.dispose();
    this.targets = [cars, city];
    return { cars: cars.texture, city: city.texture };
  }

  /** Reflets d'atelier : deux tubes au plafond, la porte vers la rue, des murs sombres. `yaw` : cap du fond de la pièce. */
  workshop(yaw: number): Texture {
    const G = SCENERY.garage.glare;
    const { scene, sky, solids, lights } = this;
    solids.clear();
    lights.clear();
    sky.mesh.visible = false;
    solids.mesh.rotation.y = lights.mesh.rotation.y = yaw;
    const wall = new Color(G.wall);
    for (const x of [-4.4, 4.4]) solids.add(wall, x, 0.8, 0, 0.1, 5, 14);
    solids.add(wall, 0, 0.8, 5.6, 9, 5, 0.1);
    solids.add(wall.clone().multiplyScalar(0.7), 0, 3.4, 0, 9, 0.1, 14);
    solids.add(new Color(G.floor), 0, -0.8, 0, 9, 0.1, 14);
    solids.add(wall.clone().multiplyScalar(0.4), 0, 0.8, -6.8, 9, 5, 0.1);
    for (const z of [-3, 1.6]) lights.add(new Color().setRGB(G.tube[0], G.tube[1], G.tube[2]), 0, 3.1, z, 3.4, 0.08, 0.42);
    for (const x of [-3.6, 3.6]) lights.add(new Color().setRGB(G.street[0], G.street[1], G.street[2]), x, 0.9, -5.4, 0.25, 2.6, 0.1);
    const target = this.pmrem.fromScene(scene, 0.006, 0.1, 40);
    this.indoor?.dispose();
    this.indoor = target;
    return target.texture;
  }

  dispose(): void {
    for (const t of this.targets) t.dispose();
    this.indoor?.dispose();
    this.pmrem.dispose();
    this.sky.dispose();
    this.solids.mesh.dispose();
    this.lights.mesh.dispose();
    this.box.dispose();
    this.material.dispose();
  }
}
