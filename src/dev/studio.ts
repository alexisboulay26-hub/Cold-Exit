import { Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry } from 'three';
import { atmosphereFor, type TimeOfDay } from '../config/atmosphere';
import { LOOK_SLOTS, LOOKS, stockLook, type CarLook } from '../config/looks';
import { CREW, LOOK, type Outfit } from '../config/people';
import type { PlayerCarId, VehicleId } from '../config/vehicles';
import { quat, yawQuat } from '../core/math';
import { carLights, dimsOf, Fleet, poseMatrix } from '../render/cars/fleet';
import type { Detail } from '../render/cars/bodySurface';
import type { WheelDetail } from '../render/cars/wheelGeometry';
import { People } from '../render/people';
import { applyCityLight } from '../render/shared';
import { Stage } from '../render/stage';

/** Silhouettes d'essai : arrêt, marche, course, plongeon, vues de face, de profil et de dos. */
function crowd(people: People, yaw: number): void {
  const casual: Outfit = { skin: 0xd9a27c, hair: 0x5a3a22, top: 0xb9483a, low: 0x3d4f63, look: LOOK.longHair };
  const coat: Outfit = { skin: 0x8a5a3c, hair: 0x1c1714, top: 0xc9b48c, low: 0x2c2f35, look: LOOK.coat };
  const poses: [Outfit, number, number, number][] = [
    [CREW[0], 0, 0, 0], [casual, 0, 0, 0], [coat, 0.6, 1, 0], [casual, 1.6, 1, 0], [CREW[0], 0.4, 2, 0], [CREW[1], 1.5, 2, 0], [CREW[0], 2.6, 2, 0], [casual, 0, 0, 1],
  ];
  const m = new Matrix4();
  people.begin();
  poses.forEach(([outfit, phase, gait, dive], i) => people.add(poseMatrix((i - (poses.length - 1) / 2) * 0.95, 0, 0, yawQuat(yaw, quat()), m), outfit, phase, gait, dive));
  people.end();
}

/** Aspect d'essai : `style=azur+bandes+etoile`, les autres emplacements restent d'origine. */
function trialLook(text: string): CarLook {
  const ids = text.split('+');
  const chosen = LOOK_SLOTS.map((slot) => [slot, LOOKS[slot].find((id) => ids.includes(id)) ?? null]);
  return { ...stockLook(), ...Object.fromEntries(chosen) };
}

/** Studio photo de développement : `?studio=marlo,pico&cap=35&heure=night&style=azur+bandes`, ou `?studio&gens` pour les personnages. */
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
  const people = new People(16);
  stage.scene.add(people.mesh);
  if (params.has('gens')) crowd(people, (num('cap', 35) * Math.PI) / 180);
  const ids = (params.has('gens') ? [] : (params.get('studio') || 'marlo').split(',')) as VehicleId[];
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
  if (params.has('style')) for (const id of ids) fleet.dress(id as PlayerCarId, trialLook(params.get('style') ?? ''));
  fleet.begin();
  ids.forEach((id, i) => {
    const x = (i - (ids.length - 1) / 2) * gap;
    poseMatrix(x, 0, 0, yawQuat(yaw, quat()), matrix);
    fleet.draw(id, num('detail', 2) as Detail, matrix, fleet.colorOf(id), lights);
    const d = dimsOf(id);
    fleet.drawWheels(
      id, matrix,
      [1, -1].flatMap((f) => [1, -1].map((s) => ({ x: (s * (f > 0 ? d.trackFront : d.trackRear)) / 2, z: (f * d.wheelbase) / 2, lift: 0, steer: f > 0 ? (num('braquage', 0) * Math.PI) / 180 : 0, spin: 0.4 }))),
      num('roues', 2) as WheelDetail,
    );
    if (params.has('silhouette')) fleet.drawShadow(id, matrix);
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
