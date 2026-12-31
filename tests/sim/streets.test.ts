import { beforeAll, describe, expect, it } from 'vitest';
import type { CivilCar } from '../../src/ai/civilCar';
import { StreetMemory } from '../../src/ai/memory';
import { lightAt } from '../../src/ai/signals';
import { TRAFFIC } from '../../src/config/traffic';
import { escapeSetup } from '../../src/dev/simulate';
import { CityWorld } from '../../src/gameplay/cityWorld';
import { Run } from '../../src/gameplay/run';
import { driverIntent } from '../../src/input/intent';
import { initPhysics } from '../../src/physics/world';
import { buildCity } from '../../src/world/city';

const DT = 1 / 60;
let world: CityWorld;
beforeAll(async () => {
  await initPhysics();
  world = new CityWorld(buildCity());
});

/** Une rue animée : la voiture du joueur attend, l'équipe n'arrive jamais. */
function street(seed: number): Run {
  const { setup } = escapeSetup(world, new StreetMemory(world.graph.edges.length), seed, { level: 1, night: false, rain: false, setup: { wait: 1e6 } });
  return new Run(world, setup);
}

const play = (run: Run, seconds: number, each: () => void = () => undefined): void => {
  const idle = driverIntent();
  for (let i = 0; i < seconds * 60; i++) {
    run.step(DT, idle);
    each();
  }
};

/** Vrai si un point est dans l'emprise d'un véhicule. */
const inside = (p: { x: number; z: number }, m: { pos: { x: number; z: number }; yaw: number; halfLength: number; halfWidth: number }): boolean => {
  const x = p.x - m.pos.x;
  const z = p.z - m.pos.z;
  const s = Math.sin(m.yaw);
  const c = Math.cos(m.yaw);
  return Math.abs(x * s + z * c) < m.halfLength && Math.abs(x * c - z * s) < m.halfWidth;
};

describe('circulation civile', () => {
  it('roule sans s’accrocher, s’arrête aux feux et change de rue', () => {
    const run = street(5);
    const { traffic } = run;
    const { lanes } = world;
    let crashes = 0;
    let late = 0;
    let turns = 0;
    let moved = 0;
    traffic.events.on('crash', () => crashes++);
    const nose = new Float64Array(traffic.cars.length);
    const turning = new Uint8Array(traffic.cars.length);
    let step = 0;
    let touching = 0;
    play(run, 60, () => {
      const cars = traffic.cars.filter((c) => c.active);
      for (const c of cars) {
        moved += c.speed * DT;
        if (c.turning && !turning[c.index]) turns++;
        turning[c.index] = c.turning ? 1 : 0;
        // Franchir la ligne plus d'une seconde après la fin de l'orange est interdit.
        const over = c.turning ? 9 : c.s + c.nose - lanes.stop[c.way];
        const g = lanes.light[c.way];
        if (g && over > 0.3 && nose[c.index] <= 0.3 && !c.turning) {
          const group = (g - 1) as 0 | 1;
          if (lightAt(lanes.end[c.way], group, run.clock) === 'red' && lightAt(lanes.end[c.way], group, run.clock - 1) === 'red') late++;
        }
        nose[c.index] = over;
      }
      if (step++ % 30 === 0) for (const a of cars) for (const b of cars) if (a !== b && inside(a.pos, b) && Math.abs(a.pos.y - b.pos.y) < 2) touching++;
    });
    expect(traffic.active).toBeGreaterThan(20);
    expect(crashes).toBe(0);
    expect(touching).toBe(0);
    expect(late).toBe(0);
    expect(turns).toBeGreaterThan(40);
    expect(moved / traffic.active).toBeGreaterThan(200);
    run.dispose();
  });

  it('freine devant une voiture arrêtée sans la toucher, puis la contourne ou klaxonne', () => {
    const ahead = (c: CivilCar): number => world.lanes.stop[c.way] - c.s;
    const find = (r: Run): CivilCar => r.traffic.cars.filter((o) => o.active && !o.turning && o.speed > 5).sort((a, b) => ahead(b) - ahead(a))[0];
    // Première rue où une voiture a devant elle la place de freiner.
    let run = street(5);
    play(run, 2);
    for (let seed = 6; seed < 16 && ahead(find(run)) <= 40; seed++) {
      run.dispose();
      run = street(seed);
      play(run, 2);
    }
    const { traffic, car } = run;
    const c = find(run);
    expect(ahead(c)).toBeGreaterThan(40);
    const at = { x: 0, z: 0 };
    world.lanes.point(c.way, c.s + 34, world.lanes.offset(c.way, c.lane), at);
    car.held = true;
    car.teleport(at.x, c.pos.y + 0.1, at.z, c.yaw);
    let slowest = Infinity;
    let touched = false;
    traffic.events.on('crash', (e) => (touched ||= e.car === c));
    const { x, z } = { x: at.x, z: at.z };
    play(run, 14, () => {
      if (Math.hypot(c.pos.x - x, c.pos.z - z) < 16) slowest = Math.min(slowest, c.speed);
    });
    expect(slowest).toBeLessThan(6);
    expect(touched).toBe(false);
    run.dispose();
  });

  it('une voiture à peine bousculée repart, une épave reste sur place', () => {
    const run = street(5);
    const { traffic } = run;
    play(run, 5);
    // Assez de rue devant elles pour s'arrêter avant le carrefour.
    const room = (c: CivilCar): number => world.lanes.to[c.way] - c.s;
    const [light, wreck] = traffic.cars.filter((c) => c.active && !c.free && !c.turning && c.speed > 3).sort((a, b) => room(b) - room(a));
    for (const c of [light, wreck]) c.loosen(true);
    light.shock = 1;
    wreck.shock = TRAFFIC.recover.shock + 1;
    // Le retrait hors de vue est mis de côté : on regarde seulement qui repart.
    let back = -1;
    let jump = 0;
    let t = 0;
    play(run, 25, () => {
      t += DT;
      light.hiddenFor = wreck.hiddenFor = 0;
      if (light.free || back >= 0) return;
      back = t;
      jump = Math.hypot(light.pos.x - light.prevPos.x, light.pos.z - light.prevPos.z);
    });
    expect(back).toBeGreaterThan(TRAFFIC.recover.after);
    expect(jump).toBeLessThan(0.3);
    expect(light.active && light.speed + light.waited + light.stuck).toBeGreaterThan(0);
    expect(wreck.free).toBe(true);
    run.dispose();
  });

  it('se range à droite après un temps de réaction quand une sirène approche', () => {
    const run = street(5);
    const { traffic, police } = run;
    play(run, 2);
    const c = traffic.cars.filter((o) => o.active && !o.turning && o.speed > 5 && world.lanes.stop[o.way] - o.s > 30).sort((a, b) => world.lanes.stop[b.way] - b.s - world.lanes.stop[a.way] + a.s)[0];
    const unit = police.units[0];
    // Une voiture de police, sirène hurlante, juste derrière.
    const siren = { active: true, siren: true, mover: { pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, z: 0 }, yaw: 0, halfLength: 2.3, halfWidth: 0.9 } };
    expect(unit.siren).toBe(false);
    const heard: number[] = [];
    for (let t = 0; t < 4; t += DT) {
      Object.assign(siren.mover.pos, { x: c.pos.x - Math.sin(c.yaw) * 30, y: c.pos.y, z: c.pos.z - Math.cos(c.yaw) * 30 });
      traffic.update(DT, run.clock, run.vehicles, [siren], [], []);
      world.physics.step();
      traffic.postStep(DT);
      if (c.yielding) heard.push(t);
    }
    expect(heard[0]).toBeGreaterThan(TRAFFIC.siren.reaction[0] - 0.1);
    expect(heard[0]).toBeLessThan(TRAFFIC.siren.reaction[1] + 0.3);
    expect(c.speed).toBeLessThan(TRAFFIC.siren.speed + 0.2);
    run.dispose();
  });

  it('ne fait jamais apparaître ni disparaître une voiture sous les yeux du joueur', () => {
    const run = street(8);
    const { traffic, police } = run;
    const was = traffic.cars.map((c) => ({ active: c.active, x: c.pos.x, y: c.pos.y, z: c.pos.z, yaw: c.yaw }));
    let changes = 0;
    let seen = 0;
    play(run, 45, () => {
      for (const c of traffic.cars) {
        const w = was[c.index];
        const jumped = c.active && w.active && Math.hypot(c.pos.x - w.x, c.pos.z - w.z) > 3;
        if (c.active !== w.active || jumped) {
          changes++;
          if ((!c.active || jumped) && police.visibleToPlayer(w.x, w.y, w.z, w.yaw)) seen++;
          if (c.active && police.visibleToPlayer(c.pos.x, c.pos.y, c.pos.z, c.yaw)) seen++;
        }
        Object.assign(w, { active: c.active, x: c.pos.x, y: c.pos.y, z: c.pos.z, yaw: c.yaw });
      }
    });
    expect(changes).toBeGreaterThan(3);
    expect(seen).toBe(0);
    run.dispose();
  });

  it('rend ses corps physiques à la fin de la fuite', () => {
    // Une première fuite réveille ou rendort des voitures garées : on compare deux fins de fuite.
    const left: number[] = [];
    for (let k = 0; k < 4; k++) {
      const run = street(2);
      play(run, 1);
      run.dispose();
      left.push(world.physics.bodyCount());
    }
    expect(new Set(left).size).toBe(1);
  });
});

describe('passants', () => {
  it('s’écartent toujours, même d’une voiture folle sur le trottoir', () => {
    const run = street(4);
    const { car, walkers } = run;
    car.held = false;
    let touched = 0;
    let dives = 0;
    let best = walkers.list[0];
    const state = walkers.list.map(() => 'walk');
    const intent = driverIntent();
    run.waitLeft = 0.01;
    for (let i = 0; i < 40 * 60 && !run.ended; i++) {
      let near = 70;
      for (const w of walkers.list) {
        if (!w.active) continue;
        const d = Math.hypot(w.pos.x - car.pos.x, w.pos.z - car.pos.z);
        const a = Math.atan2(w.pos.x - car.pos.x, w.pos.z - car.pos.z) - car.yaw;
        if (d > 4 && d < near && Math.cos(a) > 0.55) {
          near = d;
          best = w;
        }
      }
      const turn = Math.atan2(best.pos.x - car.pos.x, best.pos.z - car.pos.z) - car.yaw;
      intent.throttle = car.speed < 17 ? 1 : 0;
      intent.steer = Math.max(-1, Math.min(1, -Math.atan2(Math.sin(turn), Math.cos(turn)) * 2.5));
      run.step(DT, intent);
      for (const w of walkers.list) {
        if (!w.active) continue;
        if (w.state === 'dive' && state[w.index] !== 'dive') dives++;
        state[w.index] = w.state;
        for (const m of run.movers) if (Math.abs(m.pos.y - w.pos.y) < 2 && inside(w.pos, m)) touched++;
      }
    }
    expect(dives).toBeGreaterThan(3);
    expect(touched).toBe(0);
    run.dispose();
  });

  it('restent sur les trottoirs quand rien ne les menace', () => {
    const run = street(4);
    const { walkers } = run;
    play(run, 30);
    const walking = walkers.list.filter((w) => w.active && !w.onRoad && w.state !== 'dive');
    expect(walking.length).toBeGreaterThan(10);
    for (const w of walking) {
      const road = { edge: -1, s: 0, d: 0, distance: 0 };
      world.graph.nearest(w.pos.x, w.pos.y, w.pos.z, road, (e) => e.lanes > 0);
      const e = world.graph.edges[road.edge];
      const fromNode = Math.min(road.s, e.length - road.s);
      // Près d'un angle, la rue voisine peut être la plus proche.
      if (fromNode > 12) expect(Math.abs(road.d)).toBeGreaterThan(e.half);
    }
    run.dispose();
  });
});
