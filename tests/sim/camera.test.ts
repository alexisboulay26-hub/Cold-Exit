import { PerspectiveCamera } from 'three';
import { describe, expect, it } from 'vitest';
import { CAMERA } from '../../src/config/camera';
import { FILTER } from '../../src/config/physics';
import { ChaseCamera } from '../../src/render/chaseCamera';
import { cameraTarget, followVehicle, VehiclePose } from '../../src/render/playerCar';
import { bench, pedals, type Bench } from '../helpers/track';

function rig(b: Bench): { camera: PerspectiveCamera; chase: ChaseCamera; tick: () => void } {
  const camera = new PerspectiveCamera(60, 16 / 9, 0.3, 500);
  const chase = new ChaseCamera(b.physics);
  chase.shakeEnabled = false;
  const pose = new VehiclePose();
  const target = cameraTarget();
  return {
    camera,
    chase,
    tick: () => {
      pose.update(b.car, 1, 1 / 60);
      followVehicle(chase, camera, b.car, pose, target, 1 / 60);
    },
  };
}

/** Vrai si un mur sépare la voiture de la caméra. */
function blocked(b: Bench, camera: PerspectiveCamera): boolean {
  const { x, y, z } = b.car.pos;
  return !b.physics.lineOfSight(x, y + 1.15, z, camera.position.x, camera.position.y, camera.position.z);
}

describe('caméra de poursuite', () => {
  it('ne traverse pas les murs : ruelle, angle, marche arrière, regard arrière', async () => {
    const b = await bench({
      build: (p) => {
        for (const x of [-1.9, 1.9]) p.addWallBox({ x, y: 4, z: 20 }, { x: 0.2, y: 4, z: 30 });
        p.addWallBox({ x: 0, y: 4, z: -9 }, { x: 40, y: 4, z: 0.3 }, 0, FILTER.building);
        p.addWallBox({ x: 0, y: 3.2, z: 30 }, { x: 2, y: 0.2, z: 12 });
      },
    });
    const r = rig(b);
    let behindWall = 0;
    let steps = 0;
    b.run(12, (t) => {
      if (t < 4) pedals(b.car, 0.7);
      else if (t < 7) pedals(b.car, 0, 1);
      else pedals(b.car, 0, 1, t % 2 < 1 ? 0.5 : -0.5);
      r.chase.lookBack = t % 3 > 2.2;
      r.tick();
      steps++;
      if (blocked(b, r.camera)) behindWall++;
    });
    expect(steps).toBeGreaterThan(600);
    expect(behindWall).toBe(0);
    b.free();
  });

  it('élargit le champ de vision de 60° à 72° avec la vitesse, et reste stable derrière la voiture', async () => {
    const b = await bench();
    const r = rig(b);
    b.run(1, () => r.tick());
    expect(r.camera.fov).toBeCloseTo(CAMERA.fovSlow, 0);
    b.car.launchAt(50);
    let wobble = 0;
    b.run(5, (t) => {
      pedals(b.car, 1);
      r.tick();
      if (t > 1) wobble = Math.max(wobble, Math.abs(r.camera.position.x - b.car.pos.x));
    });
    expect(r.camera.fov).toBeGreaterThan(71);
    expect(r.camera.fov).toBeLessThanOrEqual(CAMERA.fovFast);
    expect(wobble).toBeLessThan(0.02);
    b.free();
  });
});
