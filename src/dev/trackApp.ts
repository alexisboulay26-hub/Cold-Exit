import { atmosphereFor, type TimeOfDay } from '../config/atmosphere';
import { CAR_DESIGNS } from '../config/carShapes';
import type { QualityLevel } from '../config/quality';
import { PLAYER_CARS, type PlayerCarId } from '../config/vehicles';
import { FixedStepper } from '../core/loop';
import { Input } from '../input/input';
import { DriverHands } from '../input/intent';
import { Vehicle } from '../physics/vehicle';
import { initPhysics } from '../physics/world';
import { carLights, Fleet } from '../render/cars/fleet';
import { ChaseCamera } from '../render/chaseCamera';
import { aimHeadlights, cameraTarget, followVehicle, VehiclePose } from '../render/playerCar';
import { shared } from '../render/shared';
import { Stage } from '../render/stage';
import { TestTrack } from './track';
import './track.css';

/** Piste d'essai (développement seulement) : pour régler la conduite avec des chiffres sous les yeux. */
export async function startTrack(canvas: HTMLCanvasElement, ui: HTMLElement, params: URLSearchParams): Promise<void> {
  await Promise.all([initPhysics(), document.fonts.load('700 40px "Barlow Condensed"')]);
  const id = (params.get('voiture') ?? 'marlo') as PlayerCarId;
  const spec = PLAYER_CARS[id];
  const rain = params.has('pluie');
  const stage = new Stage(canvas, (params.get('qualite') ?? 'high') as QualityLevel);
  stage.setAtmosphere(atmosphereFor((params.get('heure') ?? 'day') as TimeOfDay, rain));
  const track = new TestTrack();
  track.physics.wet = rain;
  stage.scene.add(track.group);
  const fleet = new Fleet(stage.spec.carTexture, 8);
  stage.scene.add(fleet.group);
  const car = new Vehicle(track.physics, spec, 0, 0, 0, 0);
  const pose = new VehiclePose();
  const chase = new ChaseCamera(track.physics);
  const target = cameraTarget();
  const input = new Input();
  const hands = new DriverHands();
  const lights = carLights();
  const stepper = new FixedStepper();
  let headlights = params.get('heure') === 'night';
  let paused = false;

  const hud = document.createElement('div');
  hud.className = 'track-hud';
  hud.innerHTML = '<div class="track-speed"><b>0</b><span>km/h</span></div><pre class="track-data"></pre><div class="track-pause" hidden>PAUSE<small>Échap ou P pour reprendre</small></div>';
  ui.append(hud);
  const speedEl = hud.querySelector('b') as HTMLElement;
  const dataEl = hud.querySelector('.track-data') as HTMLElement;
  const pauseEl = hud.querySelector('.track-pause') as HTMLElement;

  const setPaused = (p: boolean): void => {
    paused = p;
    pauseEl.hidden = !p;
    input.blocked = p;
  };
  input.events.on('lights', () => (headlights = !headlights));
  input.events.on('pause', () => setPaused(!paused));
  input.events.on('blur', () => setPaused(true));

  // Chronomètres : 0 à 100, puis distance de freinage depuis 100.
  let launch = -1;
  let best = 0;
  let brakeFrom = -1;
  let brakeX = 0;
  let brakeZ = 0;
  let stopped = 0;
  const measure = (dt: number): void => {
    const v = car.speedKmh;
    if (v < 1) launch = 0;
    else if (launch >= 0) {
      launch += dt;
      if (v >= 100) {
        best = launch;
        launch = -1;
      }
    }
    if (car.controls.brake > 0.5 && brakeFrom < 0 && v > 95 && v < 101) {
      brakeFrom = v;
      brakeX = car.pos.x;
      brakeZ = car.pos.z;
    }
    if (brakeFrom > 0 && v < 1) {
      stopped = Math.hypot(car.pos.x - brakeX, car.pos.z - brakeZ);
      brakeFrom = -1;
    }
    if (car.controls.brake < 0.2) brakeFrom = -1;
  };

  const step = (dt: number): void => {
    hands.apply(car, input.intent, dt);
    car.preStep(dt);
    track.physics.step();
    car.postStep(dt);
    if (car.impact.impulse > 0) chase.hit(car.impact.impulse);
    measure(dt);
  };

  const resize = (): void => stage.resize(window.innerWidth, window.innerHeight);
  window.addEventListener('resize', resize);
  resize();
  shared.uWet.value = rain ? 1 : 0;

  let last = performance.now();
  let frame = 0;
  const loop = (now: number): void => {
    requestAnimationFrame(loop);
    const elapsed = (now - last) / 1000;
    last = now;
    input.update(elapsed);
    if (!paused) stepper.advance(elapsed, step);
    pose.update(car, stepper.alpha, 1 / 60);
    chase.lookBack = input.lookBack;
    followVehicle(chase, stage.camera, car, pose, target, Math.min(elapsed, 0.1));
    track.update();
    lights.headLeft = lights.headRight = headlights ? 1 : 0;
    lights.tail = car.controls.brake > 0.05 && car.gear >= 0 ? 1 : headlights ? 0.3 : 0;
    lights.reverse = car.gear < 0 ? 1 : 0;
    aimHeadlights(car, pose, lights.headLeft, lights.headRight, 9);
    fleet.begin();
    fleet.draw(id, 2, pose.matrix, CAR_DESIGNS[id].details.color, lights);
    fleet.drawWheels(id, pose.matrix, pose.wheels, 2);
    fleet.end();
    stage.render(now / 1000);
    if (frame++ % 6 === 0) {
      speedEl.textContent = String(Math.round(car.speedKmh));
      const s = stage.stats;
      const slip = (Math.atan2(car.lateral, Math.max(1, Math.abs(car.speed))) * 180) / Math.PI;
      dataEl.textContent = [
        `rapport ${car.gear < 0 ? 'R' : car.gear}   ${Math.round(car.rpm)} tr/min`,
        `latéral ${(car.accelLat / 9.81).toFixed(2)} g   dérive ${slip.toFixed(1)}°`,
        `0-100   ${best ? best.toFixed(1) + ' s' : '-'}`,
        `100-0   ${stopped ? stopped.toFixed(1) + ' m' : '-'}`,
        `sol     ${car.wheels.map((w) => (w.grounded ? w.surface.slice(0, 4) : 'air')).join(' ')}`,
        `rendu   ${s.calls} appels, ${(s.triangles / 1000).toFixed(0)} k triangles`,
      ].join('\n');
    }
  };
  requestAnimationFrame(loop);
  Object.assign(window, { __track: { car, stage, input, ready: true } });
}
