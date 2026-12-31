import { beforeAll, describe, expect, it } from 'vitest';
import type { CivilCar } from '../../src/ai/civilCar';
import { StreetMemory } from '../../src/ai/memory';
import { PATROL } from '../../src/config/patrol';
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

/** Une ville calme. Par défaut, l'équipe n'arrive jamais : le joueur attend. */
function quiet(seed: number, patrols: number, traffic = 0, wait = 1e6): Run {
  const { setup } = escapeSetup(world, new StreetMemory(world.graph.edges.length), seed, { level: 1, night: false, rain: false, setup: { wait, traffic, people: 0, patrols, witnesses: false } });
  return new Run(world, setup);
}

const play = (run: Run, seconds: number, each: () => boolean | void = () => undefined, intent = driverIntent()): number => {
  for (let i = 0; i < seconds * 60; i++) {
    run.step(DT, intent);
    if (each() === true) return i * DT;
  }
  return seconds;
};

/** Longues rues droites et plates : la patrouille et le joueur s'y voient de face. */
const straights = (): number[] =>
  world.lanes.ways.filter((w) => {
    const e = world.lanes.edge(w);
    const [a, b, m] = [{ x: 0, z: 0 }, { x: 0, z: 0 }, { x: 0, z: 0 }];
    if (world.lanes.to[w] - world.lanes.from[w] < 110) return false;
    world.lanes.point(w, 5, 0, a);
    world.lanes.point(w, e.length - 5, 0, b);
    world.lanes.point(w, e.length / 2, 0, m);
    return Math.hypot((a.x + b.x) / 2 - m.x, (a.z + b.z) / 2 - m.z) < 0.5;
  });

/** Le joueur a semé tout le monde. Une patrouille roule vers lui dans une longue rue. */
function face(seed: number): { run: Run; patrol: CivilCar } {
  const run = quiet(seed, 0, 0, 0.1);
  const { police, traffic, car } = run;
  play(run, 0.5);
  for (const u of police.units) if (u.active) u.retire();
  police.mode = 'lost';
  const { lanes } = world;
  const ways = straights();
  const way = ways[seed % ways.length];
  const patrol = traffic.patrols[0];
  traffic.beat = 1;
  patrol.way = way;
  patrol.lane = 0;
  patrol.s = lanes.from[way] + patrol.tail + 2;
  patrol.pace = 0.9;
  patrol.next = lanes.exits[way][0];
  patrol.enter(lanes, 8);
  const at = { x: 0, z: 0 };
  const back = way ^ 1;
  const s = lanes.from[back] + 12;
  lanes.point(back, s, lanes.offset(back, 0), at);
  const ahead = { x: 0, z: 0 };
  lanes.point(back, s + 1, lanes.offset(back, 0), ahead);
  car.teleport(at.x, lanes.height(back, at.x, at.z) + 0.1, at.z, Math.atan2(ahead.x - at.x, ahead.z - at.z));
  return { run, patrol };
}

describe('patrouilles ordinaires', () => {
  it('croisent le joueur sans le reconnaître tant qu’il ne commet aucune infraction', () => {
    let looked = 0;
    for (const seed of [1, 2, 3, 4]) {
      const { run, patrol } = face(seed);
      let watched = 0;
      play(run, 12, () => {
        if (patrol.watch.sight) watched++;
        if (run.beat.eye === 'watched') looked++;
      });
      expect(watched, `rue ${seed} : la patrouille a eu le joueur sous les yeux`).toBeGreaterThan(30);
      expect(run.police.mode).toBe('lost');
      expect(run.police.units.some((u) => u.active)).toBe(false);
      run.dispose();
    }
    expect(looked).toBeGreaterThan(100);
  });

  it('se lancent à la poursuite du joueur, de l’endroit même où elles sont, quand il roule trop vite', () => {
    const { run, patrol } = face(2);
    const { police, car } = run;
    const codes: string[] = [];
    let joined: { moved: number; unit: number } | null = null;
    police.events.on('radio', (r) => codes.push(r.code));
    police.events.on('joined', ({ unit, car: from, offence }) => {
      expect(from).toBe(patrol);
      expect(offence).toBe('speeding');
      const u = police.units[unit].car;
      joined = { unit, moved: Math.hypot(u.pos.x - patrol.pos.x, u.pos.z - patrol.pos.z) };
    });
    let over = -1;
    const full = { ...driverIntent(), throttle: 1 };
    const at = play(run, 14, () => {
      if (over < 0 && Math.round(car.speed * 3.6) > PATROL.limit) over = run.clock;
      return police.mode === 'pursuit';
    }, full);
    expect(at).toBeLessThan(14);
    expect(over).toBeGreaterThan(0);
    expect(joined).not.toBeNull();
    expect(joined!.moved).toBeLessThan(0.5);
    expect(patrol.active).toBe(false);
    expect(codes).toContain('speeding');
    // Une seule voiture : la patrouille est devenue l'unité, sans dédoublement.
    expect(run.traffic.patrols.filter((c) => c.active).length).toBe(0);
    const chaser = police.units[joined!.unit];
    expect(police.units.filter((u) => u.active && Math.hypot(u.car.pos.x - chaser.car.pos.x, u.car.pos.z - chaser.car.pos.z) < 8)).toEqual([chaser]);
    expect(chaser.state.is('pursuit')).toBe(true);
    run.dispose();
  });

  it('réagissent à un accident sous leurs yeux, mais pas dans leur dos', () => {
    const { run, patrol } = face(3);
    const { police } = run;
    play(run, 10, () => patrol.watch.sight);
    police.offences.crashed();
    expect(play(run, 3, () => police.mode === 'pursuit')).toBeLessThan(1.5);
    run.dispose();

    const other = face(3);
    const { lanes } = world;
    const p = { x: 0, z: 0 };
    const c = other.patrol;
    // Elle est passée : le joueur est loin derrière elle.
    play(other.run, 6, () => c.s > lanes.from[c.way] + 45);
    lanes.point(c.way, c.s - 40, lanes.offset(c.way, 0), p);
    other.run.car.teleport(p.x, lanes.height(c.way, p.x, p.z) + 0.1, p.z, c.yaw);
    play(other.run, 0.3);
    play(other.run, 3, () => {
      other.run.police.offences.crashed();
      expect(c.watch.sight).toBe(false);
    });
    expect(other.run.police.mode).toBe('lost');
    other.run.dispose();
  });

  it('une unité rentrée en patrouille oublie la voiture, une unité à gyrophare la reconnaît', () => {
    const { run, patrol } = face(4);
    const { police } = run;
    const u = police.units[0];
    const { car } = run;
    // À 45 m devant le joueur, tournée vers lui.
    const [fx, fz] = [Math.sin(car.yaw), Math.cos(car.yaw)];
    const [x, z, yaw] = [car.pos.x + fx * 45, car.pos.z + fz * 45, car.yaw + Math.PI];
    const y = world.lanes.height(patrol.way, x, z);
    patrol.leave();
    run.traffic.beat = 0;
    u.deploy(x, y, z, yaw, 0, 'return');
    let watched = 0;
    play(run, 6, () => {
      if (u.watch.sight) watched++;
    });
    expect(watched).toBeGreaterThan(10);
    expect(police.mode).toBe('lost');
    u.deploy(x, y, z, yaw, 0, 'alert');
    expect(play(run, 4, () => police.mode === 'pursuit')).toBeLessThan(4);
    run.dispose();
  });

  it('sont réparties autour du joueur, n’apparaissent ni près de lui ni sous ses yeux, et respectent les règles', () => {
    for (const seed of [21, 22]) {
      const run = quiet(seed, PATROL.max, TRAFFIC.max);
      const { traffic, car } = run;
      const was = traffic.patrols.map(() => false);
      let births = 0;
      let nearest = Infinity;
      const check = (): void => {
        for (const [i, c] of traffic.patrols.entries()) {
          if (c.active && !was[i]) {
            births++;
            nearest = Math.min(nearest, Math.hypot(c.pos.x - car.pos.x, c.pos.z - car.pos.z));
          }
          was[i] = c.active;
        }
      };
      run.step(DT, driverIntent());
      check();
      let crashes = 0;
      traffic.events.on('crash', () => crashes++);
      play(run, 40, check);
      expect(traffic.patrols.filter((c) => c.active).length).toBeGreaterThanOrEqual(PATROL.max - 1);
      expect(crashes).toBe(0);
      expect(births).toBeGreaterThanOrEqual(PATROL.max - 1);
      expect(nearest).toBeGreaterThan(119);
      expect(run.police.mode).toBe('idle');
      run.dispose();
    }
  });
});
