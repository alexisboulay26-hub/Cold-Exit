import { Matrix4 } from 'three';
import { atmosphereFor, type TimeOfDay } from '../config/atmosphere';
import { CAR_DESIGNS } from '../config/carShapes';
import { ZONE_IDS } from '../config/outskirts';
import { QUALITY, type QualityLevel } from '../config/quality';
import type { PlayerCarId } from '../config/vehicles';
import { yawQuat } from '../core/math';
import { carLights, Fleet, poseMatrix } from '../render/cars/fleet';
import { CityView } from '../render/city/cityView';
import { ClosureMeshes } from '../render/run/closureMeshes';
import { shared } from '../render/shared';
import { Stage } from '../render/stage';
import { buildCity } from '../world/city';

/** Une prise de vue : position, cible, heure. */
export interface Shot {
  x: number;
  y: number;
  z: number;
  tx: number;
  ty: number;
  tz: number;
  fov?: number;
  hour?: TimeOfDay;
  rain?: boolean;
  time?: number;
  /** Montre les barrages des quartiers fermés. */
  closed?: boolean;
  /** Voitures posées pour juger une place. */
  cars?: { id: PlayerCarId; x: number; y: number; z: number; yaw: number; color?: number }[];
}

/** Vue libre de la ville (développement) : `?ville&x=0&y=60&z=80&tx=0&ty=0&tz=0&heure=dusk`. */
export async function startCity(canvas: HTMLCanvasElement, params: URLSearchParams): Promise<void> {
  const num = (k: string, d: number): number => Number(params.get(k) ?? d);
  const level = (params.get('qualite') ?? 'high') as QualityLevel;
  const stage = new Stage(canvas, level);
  const t0 = performance.now();
  const city = buildCity();
  const t1 = performance.now();
  await document.fonts.load('700 40px "Barlow Condensed"');
  const t2 = performance.now();
  const view = new CityView(city, QUALITY[level]);
  const fleet = new Fleet(QUALITY[level].carTexture, 8);
  const closures = new ClosureMeshes(city, view.solidMany);
  stage.scene.add(view.group, fleet.group, closures.group);
  const lights = carLights();
  const t3 = performance.now();
  const shoot = (s: Shot): object => {
    const hour = s.hour ?? 'day';
    const atmosphere = atmosphereFor(hour, s.rain ?? false);
    stage.setAtmosphere(atmosphere);
    view.setNight(shared.uNight.value);
    shared.uWet.value = s.rain ? 1 : 0;
    const c = stage.camera;
    c.position.set(s.x, s.y, s.z);
    c.lookAt(s.tx, s.ty, s.tz);
    c.fov = s.fov ?? 60;
    c.updateProjectionMatrix();
    view.update(s.x, s.z);
    closures.update(s.closed ? [] : ZONE_IDS, s.x, s.z);
    fleet.begin();
    for (const o of s.cars ?? []) fleet.draw(o.id, 2, poseMatrix(o.x, o.y, o.z, yawQuat(o.yaw), new Matrix4()), o.color ?? CAR_DESIGNS[o.id].details.color, lights);
    fleet.end();
    stage.resize(window.innerWidth, window.innerHeight);
    stage.render(s.time ?? 1);
    stage.render(s.time ?? 1);
    return { ...stage.stats };
  };
  const stats = shoot({
    x: num('x', 0), y: num('y', 60), z: num('z', 80), tx: num('tx', 0), ty: num('ty', 0), tz: num('tz', 0),
    fov: num('fov', 60), hour: (params.get('heure') ?? 'day') as TimeOfDay, rain: params.has('pluie'),
  });
  Object.assign(window, { __ready: true, __shoot: shoot, __stats: { ...stats, ville: Math.round(t1 - t0), polices: Math.round(t2 - t1), affichage: Math.round(t3 - t2) } });
}
