import { BoxGeometry, Color, Mesh, MeshBasicMaterial, PMREMGenerator, Scene, type Texture, type WebGLRenderer, type WebGLRenderTarget } from 'three';
import type { Atmosphere } from '../config/atmosphere';
import { Rng } from '../core/rng';
import { Sky } from './sky';

/**
 * Reflets d'environnement : le ciel du moment, plus une ville stylisée (façades, fenêtres,
 * lampadaires) pour que les carrosseries accrochent des lumières crédibles.
 */
export class EnvironmentMaker {
  private readonly pmrem: PMREMGenerator;
  private target: WebGLRenderTarget | null = null;

  constructor(renderer: WebGLRenderer) {
    this.pmrem = new PMREMGenerator(renderer);
  }

  make(a: Atmosphere): Texture {
    const scene = new Scene();
    const sky = new Sky();
    sky.apply(a);
    // Le disque solaire est déjà rendu par la lumière principale : pas de double reflet.
    sky.mesh.material.uniforms.uSunColor.value.setRGB(0, 0, 0);
    scene.add(sky.mesh);

    const rng = new Rng('reflets');
    const box = new BoxGeometry(1, 1, 1);
    const materials: MeshBasicMaterial[] = [];
    const add = (color: Color, x: number, y: number, z: number, sx: number, sy: number, sz: number, yaw: number): void => {
      const m = new MeshBasicMaterial({ color, fog: false });
      materials.push(m);
      const mesh = new Mesh(box, m);
      mesh.position.set(x, y, z);
      mesh.scale.set(sx, sy, sz);
      mesh.rotation.y = yaw;
      scene.add(mesh);
    };
    const facade = new Color(a.fog.color).multiplyScalar(0.42 * a.sky.level);
    const day = 1 - a.night;
    for (let i = 0; i < 26; i++) {
      const an = (i / 26) * Math.PI * 2 + rng.range(-0.05, 0.05);
      const d = rng.range(20, 34);
      const h = rng.range(5, 15);
      const x = Math.sin(an) * d;
      const z = Math.cos(an) * d;
      const shade = rng.range(0.6, 1.3);
      add(facade.clone().multiplyScalar(shade), x, h / 2 - 2, z, rng.range(5, 9), h, 2, an);
      if (a.night > 0.2) {
        for (let w = 0; w < 5; w++) {
          const c = new Color(rng.chance(0.6) ? 0xffc27a : 0x7fd0dc).multiplyScalar(a.night * rng.range(0.3, 1.2));
          add(c, x * 0.94 + rng.range(-2, 2), rng.range(0, h - 3), z * 0.94, rng.range(0.4, 1.4), 0.5, 0.2, an);
        }
      }
    }
    if (a.night > 0.2) {
      for (let i = 0; i < 12; i++) {
        const an = (i / 12) * Math.PI * 2 + 0.26;
        const c = new Color(i % 3 ? 0xffa75c : 0x9fd6e0).multiplyScalar(9 * a.night);
        add(c, Math.sin(an) * 13, 6.2, Math.cos(an) * 13, 1.3, 0.16, 0.4, an);
      }
    }
    // Sol : assombrit le bas des carrosseries.
    add(new Color(a.sky.ground).multiplyScalar(0.35 + 0.4 * day), 0, -2.2, 0, 90, 0.1, 90, 0);

    const next = this.pmrem.fromScene(scene, 0.012, 0.1, 100);
    this.target?.dispose();
    this.target = next;
    sky.dispose();
    box.dispose();
    for (const m of materials) m.dispose();
    return next.texture;
  }

  dispose(): void {
    this.target?.dispose();
    this.pmrem.dispose();
  }
}
