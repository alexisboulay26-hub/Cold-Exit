import { Group, Matrix4 } from 'three';
import { CIVIL_DIMS } from '../../config/carShapes';
import { LOOP } from '../../config/loop';
import type { CarLook } from '../../config/looks';
import { CREW, FIGURE, GAIT, WALKERS } from '../../config/people';
import { RELAY_COLOR, SCENERY } from '../../config/scenery';
import { POSTS } from '../../config/targets';
import { TRAFFIC } from '../../config/traffic';
import { POLICE_CARS, type PlayerCarId, type VehicleId } from '../../config/vehicles';
import { VIEW } from '../../config/view';
import { DEG, lerp, nlerpQuat, quat, TAU, wrapAngle, yawQuat } from '../../core/math';
import type { CityWorld } from '../../gameplay/cityWorld';
import { crewAt, type CrewPose } from '../../gameplay/crew';
import type { CarCondition } from '../../gameplay/damage';
import type { PropHit } from '../../gameplay/props';
import type { Run } from '../../gameplay/run';
import { smokeColor } from '../cars/dress';
import { carLights, dimsOf, Fleet, poseMatrix, type CarLights, type WheelPose } from '../cars/fleet';
import { ChaseCamera } from '../chaseCamera';
import type { CityView } from '../city/cityView';
import { Effects } from '../effects/effects';
import { EndCamera } from '../endCamera';
import { Glows } from '../glows';
import { People } from '../people';
import { aimHeadlights, cameraTarget, followVehicle, VehiclePose } from '../playerCar';
import { BEACONS, shared } from '../shared';
import type { Stage } from '../stage';
import { ArrivalMarker } from './arrivalMarker';
import { Barriers } from './barriers';
import { LooseProps } from './looseProps';
import { RelayMarker } from './relayMarker';
import { Showcase, type Scenery } from './showcase';
import { SignalLenses } from './signalLenses';
import { SpikeStrips } from './spikes';

const matrix = new Matrix4();
const turn = quat();

/** Roues au repos des voitures sans simulation. */
const restingWheels = (id: VehicleId): WheelPose[] => {
  const d = dimsOf(id);
  const pose = (x: number, z: number): WheelPose => ({ x, z, lift: 0, steer: 0, spin: 0 });
  return [pose(d.trackFront / 2, d.wheelbase / 2), pose(-d.trackFront / 2, d.wheelbase / 2), pose(d.trackRear / 2, -d.wheelbase / 2), pose(-d.trackRear / 2, -d.wheelbase / 2)];
};

/** Personnes affichées en même temps, au plus. */
const PEOPLE = 48;

/**
 * Affichage d'une fuite : voitures, police, mobilier renversé, portes, repères. Lit la simulation,
 * ne la modifie jamais.
 */
export class RunView {
  readonly group = new Group();
  readonly chase: ChaseCamera;
  readonly finale: EndCamera;
  readonly fleet: Fleet;
  readonly pose = new VehiclePose();
  readonly glows = new Glows(260);
  readonly people = new People(PEOPLE);
  readonly effects: Effects;
  /** Décor des menus, quand aucune fuite n'est en cours. */
  readonly showcase = new Showcase();
  /** Gyrophares adoucis (option « flash réduits »). */
  calmFlashes = false;

  private readonly stage: Stage;
  private readonly city: CityView;
  private readonly world: CityWorld;
  private readonly barriers: Barriers;
  private readonly loose: LooseProps;
  private readonly lenses: SignalLenses;
  private readonly marker: ArrivalMarker;
  private readonly spikes: SpikeStrips;
  private readonly relay: RelayMarker;
  private readonly target = cameraTarget();
  private readonly lights = carLights();
  private readonly unitPoses: VehiclePose[] = [];
  private readonly twinPose = new VehiclePose();
  private readonly crew: CrewPose = { x: 0, y: 0, z: 0, yaw: 0, visible: false, stride: 0, atDoor: 0 };
  private readonly resting = new Map<VehicleId, WheelPose[]>();
  /** Roues des voitures en circulation, par rang. */
  private readonly civilWheels: WheelPose[][] = [];
  private readonly beaconRank: { d: number; x: number; y: number; z: number; red: number; blue: number }[] = [];
  private run: Run | null = null;
  /** Le joueur a pris la voiture relais : ses bosses sont restées sur l'autre. */
  private swapped = false;
  private carId: PlayerCarId = 'marlo';
  /** Voitures du joueur déjà dessinées, la dernière en tête. */
  private viewed: PlayerCarId[] = [];
  // Demi-plans latéraux de la caméra, pour écarter ce qui n'est pas à l'image.
  private cx = 0;
  private cz = 0;
  private fx = 0;
  private fz = 1;
  private tan = 1;

  constructor(stage: Stage, city: CityView, world: CityWorld) {
    this.stage = stage;
    this.city = city;
    this.world = world;
    this.chase = new ChaseCamera(world.physics);
    this.finale = new EndCamera(world.physics);
    this.fleet = new Fleet(stage.spec.carTexture, stage.spec.anisotropy);
    this.effects = new Effects(this.fleet.dents, world.parked);
    this.effects.setDensity(stage.spec.particles);
    this.barriers = new Barriers(world, city.solidMany);
    this.loose = new LooseProps(world.city, city.solidMany);
    this.lenses = new SignalLenses(world.city);
    this.marker = new ArrivalMarker(city.solid);
    this.spikes = new SpikeStrips(city.solidMany);
    this.relay = new RelayMarker(city.solid);
    this.group.add(
      this.fleet.group, this.people.mesh, this.barriers.group, this.loose.group, this.lenses.mesh, this.marker.group, this.relay.group, this.spikes.mesh, this.glows.mesh, this.effects.group,
    );
  }

  /** Branche l'affichage sur une nouvelle fuite. */
  attach(run: Run, car: PlayerCarId, look: CarLook): void {
    this.showcase.release(this.stage.camera);
    this.run = run;
    this.carId = car;
    this.swapped = false;
    this.effects.clear();
    this.wear(car, look);
    this.fleet.prepare(car);
    this.fleet.dents.clearAll();
    this.wound(run.car, run.damage.state);
    while (this.unitPoses.length < run.police.units.length) this.unitPoses.push(new VehiclePose());
    this.civilWheels.length = 0;
    for (const c of run.traffic.cars) this.civilWheels.push(restingWheels(c.kind));
    // Une patrouille qui se lance à la poursuite du joueur garde ses bosses.
    run.police.events.on('joined', ({ unit, car: from }) => this.fleet.dents.give(from, run.police.units[unit].car));
    this.marker.setPlace(run.hideout, this.world.physics);
    this.chase.reset();
    this.finale.reset();
  }

  /** Peinture, jantes, motif et fumée choisis par le joueur. */
  wear(car: PlayerCarId, look: CarLook): void {
    this.viewed = [car, ...this.viewed.filter((id) => id !== car)];
    for (const id of this.viewed.splice(VIEW.playerCars)) this.fleet.release(id);
    this.fleet.dress(car, look);
    this.effects.setSmoke(smokeColor(look));
  }

  detach(): void {
    this.run = null;
    this.marker.hide();
    for (const c of shared.uBeaconColor.value) c.setRGB(0, 0, 0);
    shared.uHeadPower.value.set(0, 0, shared.uHeadPower.value.z);
    this.city.restoreProps();
    this.lenses.restore();
  }

  /** Carrosserie marquée par l'état de la voiture. */
  private wound(car: object, state: CarCondition): void {
    const d = dimsOf(this.carId);
    this.fleet.dents.restore(car, state, d.length, d.width);
  }

  /** Après chaque pas de la simulation. */
  stepped(run: Run, dt: number): void {
    const { dents } = this.fleet;
    if (run.leftBehind && run.twin && !this.swapped) {
      this.swapped = true;
      dents.give(run.car, run.twin);
    }
    this.effects.step(run, dt);
  }

  /** Montre un décor de menu. */
  present(s: Scenery): void {
    this.effects.clear();
    this.fleet.dents.clearAll();
    if (s.kind === 'garage') {
      this.carId = s.car;
      this.wear(s.car, s.look);
      this.wound(this.showcase, s.condition);
    }
    this.showcase.release(this.stage.camera);
    this.showcase.show(s);
  }

  /** Objets renversés pendant ce pas : ils quittent le décor fixe. */
  knocked(hits: readonly PropHit[]): void {
    for (const h of hits) {
      this.city.hideProp(h.index);
      if (h.kind === 'signal') this.lenses.hide(h.index);
    }
  }

  /** Vrai si une voiture placée là peut apparaître à l'image (ou y porter une ombre). */
  private inView(x: number, z: number): boolean {
    const dx = x - this.cx;
    const dz = z - this.cz;
    const f = dx * this.fx + dz * this.fz;
    return f > -VIEW.behind && Math.abs(dx * this.fz - dz * this.fx) < Math.max(0, f) * this.tan + VIEW.behind;
  }

  private readCamera(): void {
    const { camera } = this.stage;
    const e = camera.matrixWorld.elements;
    const l = Math.hypot(e[8], e[10]) || 1;
    this.cx = camera.position.x;
    this.cz = camera.position.z;
    this.fx = -e[8] / l;
    this.fz = -e[10] / l;
    // Le cadrage décentré des menus voit plus loin d'un côté.
    this.tan = Math.tan((camera.fov / 2) * DEG) * camera.aspect * (camera.view?.enabled ? 1 + SCENERY.panel : 1);
  }

  frame(alpha: number, dt: number, time: number): void {
    const { run, stage, showcase } = this;
    if (run) {
      const { car } = run;
      this.pose.update(car, alpha, LOOP.step);
      if (run.ended) this.finale.update(stage.camera, run, this.pose.pos.x, this.pose.pos.y, this.pose.pos.z, dt);
      else followVehicle(this.chase, stage.camera, car, this.pose, this.target, dt);
    } else if (showcase.scenery) showcase.update(stage.camera, dt);
    else return;
    stage.camera.updateMatrixWorld();
    this.readCamera();
    this.city.update(this.cx, this.cz);
    this.lenses.update(run ? run.clock : time);
    this.barriers.update(this.cx, this.cz);
    this.loose.update(this.world.props);
    if (!run || run.ended) this.marker.hide();
    else this.marker.update(stage.camera, run.closed, time, dt);
    this.relay.update(stage.camera, run?.twin && !run.leftBehind && !run.ended ? run.twin.pos : null, time);
    this.effects.update(stage.camera, alpha, dt);
    this.fleet.begin();
    this.glows.begin();
    this.people.begin();
    if (run) {
      this.drawPlayer(run);
      this.drawTwin(run, alpha);
      this.drawCrew(run, alpha);
      this.drawPolice(run, alpha, time);
      this.drawTraffic(run, alpha, time);
      this.drawWalkers(run, alpha);
      this.spikes.update(run.police.blocks, this.glows, shared.uNight.value, time);
    } else if (showcase.scenery?.kind === 'garage') this.drawExhibit(showcase.scenery.car, showcase.scenery.condition);
    this.drawParked(time);
    this.fleet.end();
    this.glows.end();
    this.people.end();
  }

  /**
   * Prépare tout ce qu'une fuite peut montrer : voitures de police et de la circulation, roues, passants. Rend la
   * main après chaque modèle, avec la part déjà faite. Le tout est posé devant la caméra, prêt pour une première image de chauffe.
   */
  *warm(): Generator<number> {
    const { x, z } = this.stage.camera.position;
    this.fleet.begin();
    this.people.begin();
    this.clear(this.lights);
    const models = [...Object.keys(POLICE_CARS), ...Object.keys(CIVIL_DIMS)] as VehicleId[];
    for (const [i, id] of models.entries()) {
      this.fleet.warm(id, poseMatrix(x, 0, z, yawQuat(0, turn), matrix), this.wheelsOf(id), this.lights);
      yield (i + 1) / models.length;
    }
    this.people.add(poseMatrix(x, 0, z, yawQuat(0, turn), matrix), CREW[0], 0, 1);
    this.fleet.end();
    this.people.end();
  }

  /** Voiture présentée dans le garage. */
  private drawExhibit(id: PlayerCarId, state: CarCondition): void {
    const { x, y, z, yaw } = this.showcase.car();
    this.clear(this.lights);
    this.lights.dent = this.fleet.dents.row(this.showcase);
    if (!state.lights[0]) this.lights.headLeft = -1;
    if (!state.lights[1]) this.lights.headRight = -1;
    poseMatrix(x, y, z, yawQuat(yaw, turn), matrix);
    this.fleet.draw(id, 2, matrix, this.fleet.colorOf(id), this.lights);
    this.fleet.drawWheels(id, matrix, this.wheelsOf(id), 2);
    this.fleet.drawContact(id, matrix);
  }

  private wheelsOf(id: VehicleId): WheelPose[] {
    let wheels = this.resting.get(id);
    if (!wheels) this.resting.set(id, (wheels = restingWheels(id)));
    return wheels;
  }

  /** Voiture relais, puis celle que le joueur a laissée à sa place. */
  private drawTwin(run: Run, alpha: number): void {
    const { twin } = run;
    if (!twin) return;
    const d = Math.hypot(twin.pos.x - this.cx, twin.pos.z - this.cz);
    if (d > this.city.viewDistance || !this.inView(twin.pos.x, twin.pos.z)) return;
    this.twinPose.update(twin, alpha, LOOP.step);
    this.clear(this.lights);
    this.lights.dent = this.fleet.dents.row(twin);
    this.drawCar(this.carId, this.twinPose.matrix, this.twinPose.wheels, run.leftBehind ? this.fleet.colorOf(this.carId) : RELAY_COLOR, this.lights, d);
  }

  /** L'équipe court jusqu'à la voiture. */
  private drawCrew(run: Run, alpha: number): void {
    const path = run.setup.crew;
    if (run.phase !== 'wait' || !path) return;
    const left = run.waitLeft + LOOP.step * (1 - alpha);
    for (let who = 0; who < POSTS.crew; who++) {
      const p = crewAt(path, who, left, this.crew);
      if (!p.visible) continue;
      const y = this.world.physics.groundHeight(p.x, p.y + 0.8, p.z, 3) ?? p.y;
      this.people.add(poseMatrix(p.x, y, p.z, yawQuat(p.yaw, turn), matrix), CREW[who], (p.stride / GAIT.runStride) * TAU + who * 1.7, p.atDoor ? 0 : 2);
    }
  }

  private drawWalkers(run: Run, alpha: number): void {
    const reach = VIEW.people[this.stage.level];
    const { lift, leap } = WALKERS.dive;
    for (const w of run.walkers.list) {
      if (!w.active) continue;
      const { pos, prevPos } = w;
      const dx = pos.x - this.cx;
      const dz = pos.z - this.cz;
      if (Math.hypot(dx, dz) > reach || !this.inView(pos.x, pos.z)) continue;
      const yaw = w.prevYaw + wrapAngle(w.yaw - w.prevYaw) * alpha;
      const dive = lerp(w.prevDive, w.dive, alpha);
      // À plat ventre : le corps bascule autour de sa taille, qui reste à la verticale de sa position.
      const tilt = dive * WALKERS.lie;
      const back = Math.sin(tilt) * FIGURE.waist;
      const hop = w.state === 'dive' && w.time < leap ? Math.sin((w.time / leap) * Math.PI) * lift : 0;
      yawQuat(yaw, turn);
      const { y: sy, w: cy } = turn;
      const sp = Math.sin(tilt / 2);
      const cp = Math.cos(tilt / 2);
      turn.x = cy * sp;
      turn.y = sy * cp;
      turn.z = -sy * sp;
      turn.w = cy * cp;
      const x = lerp(prevPos.x, pos.x, alpha) - Math.sin(yaw) * back;
      const z = lerp(prevPos.z, pos.z, alpha) - Math.cos(yaw) * back;
      this.people.add(poseMatrix(x, lerp(prevPos.y, pos.y, alpha) + hop + dive * WALKERS.thickness, z, turn, matrix), w.outfit, w.phase, w.gait, dive);
    }
  }

  private drawPlayer(run: Run): void {
    const { car, damage } = run;
    const { lights: L } = this;
    const [left, right] = damage.state.lights;
    const on = run.headlights;
    const night = shared.uNight.value;
    this.clear(L);
    L.dent = this.fleet.dents.row(car);
    L.headLeft = !left ? -1 : on ? 1 : 0;
    L.headRight = !right ? -1 : on ? 1 : 0;
    L.tail = car.controls.brake > 0.05 && car.gear >= 0 ? 1 : on ? 0.3 : 0;
    L.reverse = car.gear < 0 ? 1 : 0;
    aimHeadlights(car, this.pose, Math.max(0, L.headLeft), Math.max(0, L.headRight), VIEW.headlights.day + (VIEW.headlights.night - VIEW.headlights.day) * night);
    this.fleet.draw(this.carId, 2, this.pose.matrix, run.leftBehind ? RELAY_COLOR : this.fleet.colorOf(this.carId), L);
    this.fleet.drawWheels(this.carId, this.pose.matrix, this.pose.wheels, 2);
    this.fleet.drawContact(this.carId, this.pose.matrix);
  }

  private clear(L: CarLights): void {
    L.headLeft = L.headRight = L.tail = L.reverse = L.blinkLeft = L.blinkRight = L.beaconRed = L.beaconBlue = 0;
    L.dent = -1;
  }

  /** Voiture simulée : finesse selon la distance. */
  private drawCar(id: VehicleId, m: Matrix4, wheels: readonly WheelPose[], color: number, L: CarLights, d: number): void {
    const V = VIEW.car;
    this.fleet.draw(id, d < V.full ? 2 : d < V.middle[this.stage.level] ? 1 : 0, m, color, L);
    if (d < V.wheelsFar) this.fleet.drawWheels(id, m, wheels, d < V.wheelsFull ? 2 : d < V.wheelsMiddle ? 1 : 0);
    if (d < VIEW.contact.reach) this.fleet.drawContact(id, m);
    if (d >= V.full && d < this.stage.spec.shadowDistance) this.fleet.drawShadow(id, m);
  }

  private drawPolice(run: Run, alpha: number, time: number): void {
    const { lights: L, beaconRank, glows } = this;
    const night = shared.uNight.value;
    const B = VIEW.beacon;
    beaconRank.length = 0;
    run.police.units.forEach((u, i) => {
      if (!u.active) return;
      const { pos } = u.car;
      const d = Math.hypot(pos.x - this.cx, pos.z - this.cz);
      if (d > this.city.viewDistance) return;
      const pose = this.unitPoses[i];
      pose.update(u.car, alpha, LOOP.step);
      this.clear(L);
      L.dent = this.fleet.dents.row(u.car);
      L.headLeft = L.headRight = night > 0.25 || u.siren ? 1 : 0;
      L.tail = u.car.controls.brake > 0.1 ? 1 : night > 0.25 ? 0.3 : 0;
      L.reverse = u.car.gear < 0 ? 1 : 0;
      if (u.beacons) {
        const t = (time / B.period + i * 0.37) % 1;
        if (this.calmFlashes) {
          L.beaconRed = 0.32 + 0.22 * Math.sin(time * 1.6 + i);
          L.beaconBlue = 0.32 - 0.22 * Math.sin(time * 1.6 + i);
        } else {
          L.beaconRed = t < B.on ? 1 : 0;
          L.beaconBlue = t > 0.5 && t < 0.5 + B.on ? 1 : 0;
        }
      }
      const e = pose.matrix.elements;
      if (u.beacons) beaconRank.push({ d, x: e[12] + e[4] * B.height, y: e[13] + B.height, z: e[14] + e[6] * B.height, red: L.beaconRed, blue: L.beaconBlue });
      if (!this.inView(pos.x, pos.z)) return;
      this.drawCar(u.car.spec.id, pose.matrix, pose.wheels, 0xffffff, L, d);
      this.policeGlow(pose, L, u.car.spec.height, u.car.spec.wheelbase / 2 + u.car.spec.frontOverhang, u.car.spec.width * 0.36, glows, night);
    });
    // Les quatre gyrophares les plus proches éclairent les façades et la chaussée.
    beaconRank.sort((a, b) => a.d - b.d);
    for (let i = 0; i < BEACONS; i++) {
      const b = beaconRank[i];
      if (!b) {
        shared.uBeaconColor.value[i].setRGB(0, 0, 0);
        continue;
      }
      const power = lerp(B.day, B.night, night) * B.share[i];
      shared.uBeaconPos.value[i].set(b.x, b.y, b.z, B.reach);
      shared.uBeaconColor.value[i].setRGB((b.red + b.blue * 0.05) * power, (b.red * 0.03 + b.blue * 0.13) * power, (b.red * 0.03 + b.blue * 1.15) * power);
    }
  }

  private policeGlow(pose: VehiclePose, L: CarLights, height: number, nose: number, half: number, glows: Glows, night: number): void {
    const e = pose.matrix.elements;
    const at = (x: number, y: number, z: number, size: number, r: number, g: number, b: number): void =>
      glows.add(e[12] + e[0] * x + e[4] * y + e[8] * z, e[13] + e[1] * x + e[5] * y + e[9] * z, e[14] + e[2] * x + e[6] * y + e[10] * z, size, r, g, b);
    const k = 0.55 + 1.1 * night;
    if (L.beaconRed > 0) at(half * 0.85, height + 0.06, -0.15, VIEW.glow.beacon, 2.2 * k * L.beaconRed, 0.08 * k, 0.06 * k);
    if (L.beaconBlue > 0) at(-half * 0.85, height + 0.06, -0.15, VIEW.glow.beacon, 0.1 * k, 0.32 * k * L.beaconBlue, 2.6 * k * L.beaconBlue);
    if (L.headLeft > 0) {
      const h = 0.25 + 0.75 * night;
      at(half, 0.66, nose, VIEW.glow.head, 1.1 * h, 0.98 * h, 0.78 * h);
      at(-half, 0.66, nose, VIEW.glow.head, 1.1 * h, 0.98 * h, 0.78 * h);
    }
  }

  private drawTraffic(run: Run, alpha: number, time: number): void {
    const { lights: L, glows } = this;
    const night = shared.uNight.value;
    const lit = night > 0.25 || shared.uWet.value > 0.5;
    for (const c of run.traffic.cars) {
      if (!c.active) continue;
      const d = Math.hypot(c.pos.x - this.cx, c.pos.z - this.cz);
      if (d > this.city.viewDistance || !this.inView(c.pos.x, c.pos.z)) continue;
      const { pos, prevPos } = c;
      const m = poseMatrix(lerp(prevPos.x, pos.x, alpha), lerp(prevPos.y, pos.y, alpha), lerp(prevPos.z, pos.z, alpha), nlerpQuat(c.prevRot, c.rot, alpha, turn), matrix);
      const wheels = this.civilWheels[c.index];
      for (let i = 0; i < 4; i++) {
        wheels[i].spin = lerp(c.prevSpin, c.spin, alpha);
        wheels[i].steer = i < 2 ? c.steer : 0;
      }
      this.clear(L);
      L.dent = this.fleet.dents.row(c);
      const flash = (time * TRAFFIC.blinkRate + c.index * 0.37) % 1 < 0.5 ? 1 : 0;
      if (c.blink === 2 || c.blink === -1) L.blinkLeft = flash;
      if (c.blink === 2 || c.blink === 1) L.blinkRight = flash;
      const braking = !c.free && (c.accel < -0.7 || c.speed < 0.2);
      if (lit && !c.free) L.headLeft = L.headRight = 1;
      L.tail = braking ? 1 : lit ? 0.3 : 0;
      this.drawCar(c.kind, m, wheels, c.color, L, c.police ? d : Math.max(d, VIEW.car.full + 1));
      if (lit && !c.free) this.civilGlow(m, c.halfWidth * 0.78, c.dims.wheelbase / 2 + c.nose, c.dims.wheelbase / 2 - c.tail, night, braking, glows);
    }
  }

  /** Halos des phares et des feux arrière d'une voiture civile. */
  private civilGlow(m: Matrix4, half: number, front: number, rear: number, night: number, braking: boolean, glows: Glows): void {
    const e = m.elements;
    const G = VIEW.glow;
    const h = 0.2 + 0.6 * night;
    const r = (braking ? 1.1 : 0.4) * (0.3 + 0.7 * night);
    for (let side = -1; side <= 1; side += 2) {
      const x = half * side;
      glows.add(e[12] + e[0] * x + e[4] * 0.66 + e[8] * front, e[13] + e[1] * x + e[5] * 0.66 + e[9] * front, e[14] + e[2] * x + e[6] * 0.66 + e[10] * front, G.head, 1.1 * h, 0.96 * h, 0.72 * h);
      glows.add(e[12] + e[0] * x + e[4] * 0.8 + e[8] * rear, e[13] + e[1] * x + e[5] * 0.8 + e[9] * rear, e[14] + e[2] * x + e[6] * 0.8 + e[10] * rear, G.tail, r, 0.03 * r, 0.02 * r);
    }
  }

  private drawParked(time: number): void {
    const { lights: L } = this;
    const reach = VIEW.parked[this.stage.level];
    for (const c of this.world.parked.cars) {
      if (c.gone) continue;
      const dx = c.pos.x - this.cx;
      const dz = c.pos.z - this.cz;
      if (dx > reach || dx < -reach || dz > reach || dz < -reach) continue;
      const d = Math.hypot(dx, dz);
      if (d > reach || !this.inView(c.pos.x, c.pos.z)) continue;
      this.clear(L);
      L.dent = this.fleet.dents.row(c);
      if (c.alarm > 0) L.blinkLeft = L.blinkRight = Math.sin(time * 9) > 0 ? 1 : 0;
      this.drawCar(c.id, poseMatrix(c.pos.x, c.pos.y, c.pos.z, c.rot, matrix), this.wheelsOf(c.id), c.color, L, Math.max(d, VIEW.car.full + 1));
    }
  }

  dispose(): void {
    this.effects.dispose();
    this.fleet.dispose();
    this.people.dispose();
    this.relay.dispose();
    this.barriers.dispose();
    this.loose.dispose();
    this.lenses.dispose();
    this.marker.dispose();
    this.spikes.dispose();
    this.glows.dispose();
  }
}
