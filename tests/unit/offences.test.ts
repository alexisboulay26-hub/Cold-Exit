import { describe, expect, it } from 'vitest';
import { LaneNet } from '../../src/ai/lanes';
import { Offences, tooFast, Watch } from '../../src/ai/offences';
import { lightAt } from '../../src/ai/signals';
import { PATROL } from '../../src/config/patrol';
import { buildCity } from '../../src/world/city';
import { roadPoint } from '../../src/world/graph';

const net = new LaneNet(buildCity());
const { graph } = net;
const DT = 1 / 60;

/** Traverse le carrefour au bout d'un sens à 8 m/s, en partant 20 m avant. Renvoie `true` si un feu a été grillé. */
function cross(way: number, clock: number, into: number, speed = 8): boolean {
  const o = new Offences();
  const p = { x: 0, z: 0 };
  const q = { x: 0, z: 0 };
  const road = roadPoint();
  let ran = false;
  const at = (w: number, s: number): void => {
    net.point(w, s, 1.5, p);
    net.point(w, s + 0.5, 1.5, q);
    const d = Math.hypot(q.x - p.x, q.z - p.z);
    graph.nearest(p.x, net.height(w, p.x, p.z), p.z, road);
    const car = { pos: { x: p.x, z: p.z }, vel: { x: ((q.x - p.x) / d) * speed, z: ((q.z - p.z) / d) * speed }, speed };
    ran = o.follow(car, road, net, clock) || ran;
  };
  for (let s = net.to[way] - 20; s < net.edge(way).length; s += 0.8) at(way, s);
  for (let s = 0; s < net.from[into] + 15; s += 0.8) at(into, s);
  expect(o.current).toBe(ran ? 'redLight' : null);
  return ran;
}

describe('infractions', () => {
  it('la limite est celle du compteur : 50 passe, 51 non, dans les deux sens de marche', () => {
    expect(PATROL.limit).toBe(50);
    expect([50 / 3.6, 50.4 / 3.6, 50.6 / 3.6, 51 / 3.6, -60 / 3.6, 0].map(tooFast)).toEqual([false, false, true, true, true, false]);
  });

  it('un feu rouge est grillé en entrant dans le carrefour, jamais au vert, à l’orange ou en sortant', () => {
    const ways = net.ways.filter((w) => net.light[w] && net.edge(w).length > 45 && net.exits[w].length);
    expect(ways.length).toBeGreaterThan(20);
    let red = 0;
    for (const w of ways) {
      const group = (net.light[w] - 1) as 0 | 1;
      for (const clock of [3, 11, 19, 27, 35]) {
        for (const into of net.exits[w]) {
          const light = lightAt(net.end[w], group, clock);
          expect(cross(w, clock, into), `sens ${w} vers ${into}, ${light}`).toBe(light === 'red');
          if (light === 'red') red++;
        }
      }
    }
    expect(red).toBeGreaterThan(40);
  });

  it('avancer au pas jusqu’à la ligne n’est pas une infraction', () => {
    const w = net.ways.find((o) => net.light[o] && net.edge(o).length > 45 && net.exits[o].length)!;
    for (const clock of [3, 11, 19, 27, 35]) expect(cross(w, clock, net.exits[w][0], 1)).toBe(false);
  });

  it('un choc ou un feu grillé se remarquent encore un moment, un excès de vitesse cesse aussitôt', () => {
    const o = new Offences();
    o.update(DT, 20);
    expect(o.current).toBe('speeding');
    o.update(DT, 10);
    expect(o.current).toBeNull();
    o.crashed();
    for (let t = 0; t < PATROL.fresh.accident - 0.1; t += DT) o.update(DT, 10);
    expect(o.current).toBe('accident');
    for (let t = 0; t < 0.2; t += DT) o.update(DT, 10);
    expect(o.current).toBeNull();
  });
});

describe('attention d’une patrouille', () => {
  const watch = (sight: boolean, offence: 'speeding' | null, seconds: number, w = new Watch()): boolean => {
    let hit = false;
    for (let t = 0; t < seconds; t += 0.1) hit = w.update(sight, offence, 0.1) || hit;
    return hit;
  };

  it('ne réagit ni sans infraction, ni sans voir, ni à une infraction entrevue', () => {
    expect(watch(true, null, 60)).toBe(false);
    expect(watch(false, 'speeding', 60)).toBe(false);
    expect(watch(true, 'speeding', PATROL.react - 0.15)).toBe(false);
    expect(watch(true, 'speeding', PATROL.react + 0.2)).toBe(true);
  });
});
