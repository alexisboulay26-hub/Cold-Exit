import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import { StreetMemory } from '../../src/ai/memory';
import { FILTER } from '../../src/config/physics';
import { escapeSetup } from '../../src/dev/simulate';
import { CityWorld } from '../../src/gameplay/cityWorld';
import { Run } from '../../src/gameplay/run';
import { NODES, TUNNEL } from '../../src/config/city';
import { PLAYER_CARS } from '../../src/config/vehicles';
import { driverIntent } from '../../src/input/intent';
import { initPhysics } from '../../src/physics/world';
import { buildCity } from '../../src/world/city';
import { findPockets } from '../helpers/pockets';

let world: CityWorld;
beforeAll(async () => {
  await initPhysics();
  world = new CityWorld(buildCity());
});

describe('terrain de jeu', () => {
  it('n’a pas de recoin où une voiture entrerait sans pouvoir ressortir', () => {
    // Une cour fermée par des immeubles n'est pas un piège : aucune voiture n'y entre. Un muret, lui, se saute.
    const closed = findPockets(world, 25, FILTER.walls);
    const yards = findPockets(world, 25, FILTER.tallWalls);
    const traps = closed.filter((p) => !yards.some((q) => Math.abs(q.area - p.area) < 20 && Math.hypot(q.x - p.x, q.z - p.z) < 2));
    expect(traps.map((p) => `${Math.round(p.area)} m² vers ${Math.round(p.x)}, ${Math.round(p.z)}`)).toEqual([]);
  });

  it('les trottoirs en cul-de-sac au-dessus de la rampe du tunnel sont fermés aux voitures', () => {
    const [x] = TUNNEL.bollard;
    const spec = PLAYER_CARS.pico;
    const body = new RAPIER.Cuboid(spec.length / 2, 0.3, spec.width / 2);
    const [, z] = NODES.tw;
    for (const side of [-1, 1]) {
      for (let across = 6.1; across <= 7.8; across += 0.05) {
        let hit = false;
        world.physics.world.intersectionsWithShape({ x, y: 0.7, z: z + side * across }, { x: 0, y: 0, z: 0, w: 1 }, body, () => {
          hit = true;
          return false;
        });
        expect(hit, `côté ${side}, à ${across.toFixed(2)} m`).toBe(true);
      }
    }
  });

  it('la police se lasse d’une longue poursuite, sans effet au début', () => {
    const { setup } = escapeSetup(world, new StreetMemory(world.graph.edges.length), 3, { level: 1, night: false, rain: false });
    const run = new Run(world, setup);
    const { police } = run;
    const start = police.skill;
    police.chased = 120;
    expect(police.skill).toBe(start);
    police.chased = 210;
    const later = police.skill;
    expect(later).toBeLessThan(start);
    police.chased = 900;
    expect(police.skill).toBeLessThan(later);
    expect(police.skill).toBeGreaterThan(start * 0.55);
    run.dispose();
  });

  it('semer la police fait retomber l’alerte d’un niveau, et une partie des voitures rentre', () => {
    const { setup } = escapeSetup(world, new StreetMemory(world.graph.edges.length), 3, { level: 3, night: false, rain: false });
    const run = new Run(world, { ...setup, traffic: 0, people: 0 });
    const { police, car } = run;
    const intent = driverIntent();
    const levels: number[] = [];
    police.events.on('level', ({ level }) => levels.push(level));
    // La voiture attend dans un parking couvert, loin de la cible et de toute patrouille.
    const far = world.city.hideouts.reduce((a, b) => (Math.hypot(a.x - setup.target.x, a.z - setup.target.z) > Math.hypot(b.x - setup.target.x, b.z - setup.target.z) ? a : b));
    for (let k = 0; k < 60 * 150 && police.mode !== 'lost'; k++) {
      if (run.time > 1) car.teleport(far.x + far.ix * 6, far.y + 0.05, far.z + far.iz * 6, Math.atan2(-far.ix, -far.iz));
      run.step(1 / 60, intent);
      if (run.ended) break;
    }
    expect(police.mode).toBe('lost');
    expect(police.level).toBe(2);
    expect(levels).toEqual([2]);
    for (let k = 0; k < 60 * 20; k++) run.step(1 / 60, intent);
    expect(police.activeCount).toBeLessThanOrEqual(4);
    run.dispose();
  });

  it('le joueur peut dégager une voiture civile en travers, même sous la pluie', () => {
    const e = world.graph.edges.filter((o) => o.type === 'boulevard').sort((a, b) => b.length - a.length)[0];
    const p = { x: 0, y: 0, z: 0, tx: 0, tz: 1 };
    world.graph.at(e, e.length * 0.3, p);
    const yaw = Math.atan2(p.tx, p.tz);
    for (const spec of [PLAYER_CARS.marlo, PLAYER_CARS.pico]) {
      for (const rain of [false, true]) {
        const { setup } = escapeSetup(world, new StreetMemory(world.graph.edges.length), 3, { night: false, rain });
        const run = new Run(world, { ...setup, spec, start: { x: p.x, y: p.y + 0.03, z: p.z, yaw }, target: p, people: 0, wait: 0.1 });
        const intent = driverIntent();
        for (let k = 0; k < 60; k++) run.step(1 / 60, intent);
        for (const c of run.traffic.cars) if (c.active) c.leave();
        run.traffic.limit = 0;
        const other = run.traffic.cars.find((c) => c.kind === 'sedan')!;
        const { pos } = run.car;
        const ahead = spec.length / 2 + other.halfWidth + 0.15;
        const across = yaw + Math.PI / 2;
        other.active = true;
        other.body.setEnabled(true);
        other.loosen(true);
        other.body.setTranslation({ x: pos.x + Math.sin(yaw) * ahead, y: pos.y + 0.05, z: pos.z + Math.cos(yaw) * ahead }, true);
        other.body.setRotation({ x: 0, y: Math.sin(across / 2), z: 0, w: Math.cos(across / 2) }, true);
        const from = { ...pos };
        intent.throttle = 1;
        for (let k = 0; k < 60 * 5; k++) run.step(1 / 60, intent);
        expect(Math.hypot(pos.x - from.x, pos.z - from.z), `${spec.id}${rain ? ' sous la pluie' : ''}`).toBeGreaterThan(2.5);
        run.dispose();
      }
    }
  });
});
