import { Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry } from 'three';
import { atmosphereFor, type TimeOfDay } from '../config/atmosphere';
import { CAR_DESIGNS } from '../config/carShapes';
import type { VehicleId } from '../config/vehicles';
import { quat, yawQuat } from '../core/math';
import { carLights, dimsOf, Fleet, poseMatrix } from '../render/cars/fleet';
import type { Detail } from '../render/cars/bodySurface';
import { applyCityLight } from '../render/shared';
import { Stage } from '../render/stage';

/** Studio photo de développement : `?studio=marlo,pico&cap=35&heure=night`. */
export async function startStudio(canvas: HTMLCanvasElement, params: URLSearchParams): Promise<void> {
  await document.fonts.load('700 40px "Barlow Condensed"');
  const num = (k: string, d: number): number => Number(params.get(k) ?? d);
  const stage = new Stage(canvas, 'high');
  const time = (params.get('heure') ?? 'day') as TimeOfDay;
  stage.setAtmosphere(atmosphereFor(time, params.has('pluie')));
  const m = new MeshStandardMaterial({ color: 0x55585a, roughness: params.has('pluie') ? 0.25 : 0.85 });
  m.onBeforeCompile = applyCityLight;
  const floor = new Mesh(new PlaneGeometry(300, 300).rotateX(-Math.PI / 2), m);
  floor.receiveShadow = true;
  stage.scene.add(floor);
  const fleet = new Fleet(num('ppm', 170), 8);
  stage.scene.add(fleet.group);
  const ids = (params.get('studio') || 'marlo').split(',') as VehicleId[];
  const lights = carLights();
  if (time !== 'day' || params.has('feux')) {
    lights.headLeft = lights.headRight = 1;
    lights.tail = params.has('frein') ? 1 : 0.35;
  }
  if (params.has('gyro')) {
    lights.beaconRed = 1;
    lights.beaconBlue = 0.8;
  }
  const yaw = (num('cap', 35) * Math.PI) / 180;
  const matrix = new Matrix4();
  const gap = num('ecart', 2.6);
  fleet.begin();
  ids.forEach((id, i) => {
    const x = (i - (ids.length - 1) / 2) * gap;
    poseMatrix(x, 0, 0, yawQuat(yaw, quat()), matrix);
    fleet.draw(id, num('detail', 2) as Detail, matrix, CAR_DESIGNS[id].details.color, lights);
    const d = dimsOf(id);
    fleet.drawWheels(
      id, matrix,
      [1, -1].flatMap((f) => [1, -1].map((s) => ({ x: (s * (f > 0 ? d.trackFront : d.trackRear)) / 2, z: (f * d.wheelbase) / 2, lift: 0, steer: f > 0 ? (num('braquage', 0) * Math.PI) / 180 : 0, spin: 0.4 }))),
      false,
    );
  });
  fleet.end();
  stage.camera.fov = num('fov', 30);
  const dist = num('dist', 9);
  const h = num('haut', 1.9);
  stage.camera.position.set(0, h, dist);
  stage.camera.lookAt(0, num('vise', 0.62), 0);
  const resize = (): void => stage.resize(window.innerWidth, window.innerHeight);
  resize();
  stage.render(1);
  stage.render(1);
  Object.assign(window, { __ready: true, __stats: stage.stats });
}
