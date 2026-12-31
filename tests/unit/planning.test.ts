import { beforeAll, describe, expect, it } from 'vitest';
import { ASSETS } from '../../src/config/assets';
import { TARGETS, type TargetId } from '../../src/config/targets';
import { PLAYER_CARS } from '../../src/config/vehicles';
import { generateContract, storyContract } from '../../src/gameplay/contracts';
import { freshCondition } from '../../src/gameplay/damage';
import { assetLimit, brief, defaultChoice, gateServes, mostRemembered, planRun, shortWay, type Briefing } from '../../src/gameplay/planning';
import { keepMemory, newProgress, policeMemory, teach } from '../../src/gameplay/progress';
import { StreetMemory } from '../../src/ai/memory';
import { buildCity, type City } from '../../src/world/city';

let city: City;
let briefings: Briefing[];
beforeAll(() => {
  city = buildCity();
  briefings = (Object.keys(TARGETS) as TargetId[]).map((id) => brief(city.graph, city, generateContract(`plan-${id}`, 0.5, id), []));
});

const flat = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.hypot(a.x - b.x, a.z - b.z);

describe('préparation d’un contrat', () => {
  it('propose partout trois places d’attente et trois planques, ni trop près ni trop loin', () => {
    for (const b of briefings) {
      const where = b.contract.target;
      expect(b.posts, where).toHaveLength(3);
      expect(b.hideouts, where).toHaveLength(3);
      for (const [i, p] of b.posts.entries()) {
        expect(flat(p.pose, b.target), `${where} place ${i}`).toBeLessThan(i === 0 ? 25 : 190);
        // Attendre loin coûte du temps, mais personne ne voit partir la voiture.
        expect(p.witnesses).toBe(i === 0);
        expect(p.wait).toBeGreaterThanOrEqual(5);
        expect(p.wait).toBeLessThanOrEqual(10);
      }
      for (const h of b.hideouts) {
        expect(h.distance, `${where} vers ${h.id}`).toBeGreaterThan(420);
        expect(h.distance, `${where} vers ${h.id}`).toBeLessThan(2000);
      }
    }
  });

  it('cache la voiture relais à trois endroits au plus, à distance de la cible', () => {
    for (const b of briefings) {
      expect(b.relays.length).toBeGreaterThan(0);
      expect(b.relays.length).toBeLessThanOrEqual(3);
      for (const r of b.relays) expect(flat(r.pose, b.target)).toBeGreaterThan(100);
    }
  });

  it('n’impose jamais une planque surveillée', () => {
    const { graph } = city;
    const c = storyContract(1);
    const free = brief(graph, city, c, []);
    const watched = brief(graph, city, c, [free.hideouts[0].id]);
    expect(watched.hideouts[0].watched).toBe(true);
    expect(defaultChoice(watched).hideout).not.toBe(free.hideouts[0].id);
  });

  it('l’atout « Portail ouvert » offre un vrai raccourci à chaque contrat écrit, et presque partout ailleurs', () => {
    const useful = (b: Briefing, gain: number): number => b.hideouts.filter((h) => h.distance - h.gate.distance >= gain).length;
    for (let rank = 1; rank < 6; rank++) {
      const b = brief(city.graph, city, storyContract(rank), []);
      expect(useful(b, 30), b.contract.target).toBeGreaterThanOrEqual(1);
    }
    for (const b of briefings) if (!TARGETS[b.contract.target].zone) expect(useful(b, -120), b.contract.target).toBeGreaterThanOrEqual(1);
  });

  it('le trajet conseillé passe par le portail ouvert quand il est utile', () => {
    const b = brief(city.graph, city, storyContract(2), []);
    for (const h of b.hideouts) {
      const way = shortWay(city.graph, city, b.target, h, h.gate.id);
      expect(way.length).toBeCloseTo(h.gate.distance, 0);
      expect(way.steps.some((s) => city.graph.edges[s.edge].gate)).toBe(true);
      expect(shortWay(city.graph, city, b.target, h).steps.some((s) => city.graph.edges[s.edge].gate)).toBe(false);
    }
  });

  it('l’atout « Portail ouvert » ne part jamais avec une planque où aucun passage privé ne mène', () => {
    const far = briefings.flatMap((b) => b.hideouts.map((h) => ({ b, h }))).filter(({ h }) => !gateServes(h));
    expect(far.length).toBeGreaterThan(0);
    const memory = new StreetMemory(city.graph.edges.length);
    for (const { b, h } of far) {
      const run = planRun(b, { ...defaultChoice(b), hideout: h.id, assets: ['gate'] }, { spec: PLAYER_CARS.marlo, condition: freshCondition() }, { memory, watched: [], pressure: 0.5 }, 'x');
      expect(run.assets.gate, `${b.contract.target} vers ${h.id}`).toBeNull();
    }
  });

  it('transmet chaque choix à la fuite', () => {
    const [b] = briefings;
    const choice = { ...defaultChoice(b), post: 2, hideout: b.hideouts[2].id, assets: ASSETS.map((a) => a.id), relay: 0 };
    const memory = new StreetMemory(city.graph.edges.length);
    const run = planRun(b, choice, { spec: PLAYER_CARS.marlo, condition: freshCondition() }, { memory, watched: [], pressure: 0.5 }, 'x');
    expect(run).toMatchObject({ hideout: choice.hideout, wait: b.posts[2].wait, witnesses: false, start: b.posts[2].pose });
    expect(run.assets).toEqual({ scanner: true, gate: b.hideouts[2].gate.id, fakeAlert: true, falsePlates: true, relay: b.relays[0].pose });
    const bare = planRun(b, defaultChoice(b), { spec: PLAYER_CARS.marlo, condition: freshCondition() }, { memory, watched: [], pressure: 0.5 }, 'x');
    expect(bare.assets).toEqual({ scanner: false, gate: null, fakeAlert: false, falsePlates: false, relay: null });
  });

  it('deux atouts au plus, un seul pour un contrat en solo', () => {
    const c = storyContract(1);
    expect(assetLimit(c)).toBe(2);
    expect(assetLimit({ ...c, rule: 'lone' })).toBe(1);
  });
});

describe('ce que la police garde d’un contrat à l’autre', () => {
  it('les rues vues comptent, puis s’estompent de 30 % à chaque contrat', () => {
    const p = newProgress();
    const first = policeMemory(p, 40);
    first.witness(7);
    first.witness(9);
    keepMemory(p, first);
    const second = policeMemory(p, 40);
    expect(second.values[7]).toBeCloseTo(0.25 * 0.7, 3);
    second.witness(7);
    keepMemory(p, second);
    const third = policeMemory(p, 40);
    expect(third.values[7]).toBeCloseTo((0.25 * 0.7 + 0.25) * 0.7, 2);
    expect(third.values[9]).toBeCloseTo(0.25 * 0.49, 3);
  });

  it('le résultat cite au plus trois rues, de noms différents quand elles se valent', () => {
    const { graph } = city;
    const memory = new StreetMemory(graph.edges.length);
    const same = graph.edges.filter((e) => e.name === graph.edges[0].name).slice(0, 3);
    const other = graph.edges.filter((e) => e.name !== graph.edges[0].name).slice(0, 4);
    for (const e of [...same, ...other]) memory.witness(e.id);
    const top = mostRemembered(graph, memory);
    expect(top).toHaveLength(3);
    expect(new Set(top.map((m) => graph.edges[m.edge].name)).size).toBeGreaterThan(1);
  });

  it('chaque explication n’est donnée qu’une fois', () => {
    const p = newProgress();
    expect(teach(p, 'memory')).toBe(true);
    expect(teach(p, 'memory')).toBe(false);
  });
});
