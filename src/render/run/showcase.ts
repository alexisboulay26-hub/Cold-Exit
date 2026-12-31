import type { PerspectiveCamera } from 'three';
import type { CarLook } from '../../config/looks';
import { SCENERY } from '../../config/scenery';
import type { PlayerCarId } from '../../config/vehicles';
import { DEG } from '../../core/math';
import type { CarCondition } from '../../gameplay/damage';
import type { HideoutPlace } from '../../world/build';
import type { TargetPlace } from '../../world/targets';
import { shared } from '../shared';

/** Décor affiché derrière un menu : une planque qui sert de garage, ou la façade d'un contrat. */
export type Scenery = { kind: 'garage'; place: HideoutPlace; car: PlayerCarId; condition: CarCondition; look: CarLook } | { kind: 'place'; place: TargetPlace };

/** Cadre lentement un décor de menu, centré dans la partie de l'écran que le panneau laisse libre. */
export class Showcase {
  scenery: Scenery | null = null;
  private time = 0;

  show(s: Scenery | null): void {
    this.scenery = s;
    this.time = 0;
  }

  /** Point local d'un lieu : `a` vers la droite de la façade, `b` vers l'intérieur. */
  private at(a: number, b: number): [number, number] {
    const { x, z, ix, iz } = (this.scenery as Scenery).place;
    return [x - iz * a + ix * b, z + ix * a + iz * b];
  }

  /** Position et cap de la voiture dans le garage : nez vers la rue, de trois quarts. */
  car(): { x: number; y: number; z: number; yaw: number } {
    const { place } = this.scenery as Scenery;
    const G = SCENERY.garage;
    const [x, z] = this.at(0, G.car.b);
    return { x, y: place.y, z, yaw: Math.atan2(place.ix, place.iz) + Math.PI + G.car.turn * DEG };
  }

  update(camera: PerspectiveCamera, dt: number): void {
    const { scenery } = this;
    if (!scenery) return;
    this.time += dt;
    const { place } = scenery;
    if (scenery.kind === 'garage') {
      const G = SCENERY.garage;
      const [x, z] = this.at(G.eye.a + Math.sin(this.time * G.pace) * G.sway, G.eye.b);
      const [tx, tz] = this.at(G.look.a, G.look.b);
      camera.position.set(x, place.y + G.eye.h, z);
      camera.lookAt(tx, place.y + G.look.h, tz);
      this.lens(camera, G.fov);
      G.lamps.forEach((l, i) => {
        const [lx, lz] = this.at(l.a, l.b);
        shared.uBeaconPos.value[i].set(lx, place.y + l.h, lz, l.reach);
        shared.uBeaconColor.value[i].setRGB(l.color[0], l.color[1], l.color[2]);
      });
    } else {
      const P = SCENERY.place;
      const [x, z] = this.at(P.side + Math.sin(this.time * P.pace) * P.sway, -P.back);
      camera.position.set(x, place.y + P.h, z);
      camera.lookAt(place.x, place.y + P.lookH, place.z);
      this.lens(camera, P.fov);
    }
  }

  /** Champ de vision, et décentrage vers la gauche du panneau. */
  private lens(camera: PerspectiveCamera, fov: number): void {
    const { aspect } = camera;
    camera.fov = fov;
    camera.setViewOffset(aspect, 1, (aspect * SCENERY.panel) / 2, 0, aspect, 1);
  }

  /** Rend à la caméra son cadrage centré, et éteint les plafonniers. */
  release(camera: PerspectiveCamera): void {
    this.scenery = null;
    if (camera.view?.enabled) camera.clearViewOffset();
    for (const c of shared.uBeaconColor.value) c.setRGB(0, 0, 0);
  }
}
