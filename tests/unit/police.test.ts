import { describe, expect, it } from 'vitest';
import { ArrestGauge } from '../../src/ai/arrest';
import { StreetMemory } from '../../src/ai/memory';
import { detects, inSight, sightRange, type Visibility } from '../../src/ai/perception';
import { Prediction } from '../../src/ai/prediction';
import { footprint, layoutBlock, onSpikes, roadblockScore } from '../../src/ai/roadblock';
import { SearchZone } from '../../src/ai/searchZone';
import { UNIT_TRANSITIONS, type UnitState } from '../../src/ai/unit';
import { ROAD_TYPES } from '../../src/config/city';
import { ARREST, MEMORY, PERCEPTION, ROADBLOCK, SEARCH } from '../../src/config/police';
import { POLICE_CARS } from '../../src/config/vehicles';
import { StateMachine } from '../../src/core/fsm';
import { DEG } from '../../src/core/math';
import { RoadGraph } from '../../src/world/graph';

const clear: Visibility = { night: false, rain: false, headlights: true, disguised: false, notice: 1 };
const see = (): boolean => true;
const at = (x: number, z: number): { x: number; y: number; z: number } => ({ x, y: 0, z });

describe('détection', () => {
  it('voit jusqu’à 90 m droit devant, pas au-delà', () => {
    expect(detects(at(0, 0), 0, at(0, 89), clear, see)).toBe(true);
    expect(detects(at(0, 0), 0, at(0, 91), clear, see)).toBe(false);
  });

  it('a un cône de 120° au total', () => {
    const p = (deg: number): [number, number] => [Math.sin(deg * DEG) * 50, Math.cos(deg * DEG) * 50];
    expect(inSight(0, 0, 0, ...p(59), 90)).toBe(true);
    expect(inSight(0, 0, 0, ...p(-59), 90)).toBe(true);
    expect(inSight(0, 0, 0, ...p(61), 90)).toBe(false);
    expect(inSight(0, 0, 0, ...p(180), 90)).toBe(false);
  });

  it('voit dans toutes les directions à moins de 15 m, si la vue est dégagée', () => {
    expect(detects(at(0, 0), 0, at(0, -14), clear, see)).toBe(true);
    expect(detects(at(0, 0), 0, at(0, -16), clear, see)).toBe(false);
    expect(detects(at(0, 0), 0, at(0, -14), clear, () => false)).toBe(false);
  });

  it('ne voit rien à travers un mur', () => {
    expect(detects(at(0, 0), 0, at(0, 30), clear, () => false)).toBe(false);
  });

  it('multiplie les malus : nuit, pluie, phares éteints, fausses plaques', () => {
    expect(sightRange(clear)).toBe(90);
    expect(sightRange({ ...clear, night: true })).toBeCloseTo(67.5);
    expect(sightRange({ ...clear, rain: true })).toBeCloseTo(72);
    expect(sightRange({ ...clear, night: true, headlights: false })).toBeCloseTo(47.25);
    expect(sightRange({ ...clear, night: true, rain: true, headlights: false })).toBeCloseTo(37.8);
    expect(sightRange({ ...clear, disguised: true })).toBeCloseTo(67.5);
    // Le jour, éteindre ses phares ne change rien.
    expect(sightRange({ ...clear, headlights: false })).toBe(90);
  });

  it('suit l’orientation de la voiture de police', () => {
    // Cap vers l'est (+x).
    expect(inSight(0, 0, Math.PI / 2, 60, 0, PERCEPTION.range)).toBe(true);
    expect(inSight(0, 0, Math.PI / 2, 0, 60, PERCEPTION.range)).toBe(false);
  });
});

describe('états d’une unité', () => {
  const unit = (from: UnitState): StateMachine<UnitState> => new StateMachine(from, UNIT_TRANSITIONS);

  it('suit la chaîne patrouille, alerte, poursuite, recherche, retour, patrouille', () => {
    const u = unit('patrol');
    for (const s of ['alert', 'pursuit', 'search', 'return', 'patrol'] as const) expect(u.go(s)).toBe(true);
  });

  it('repasse aussitôt en poursuite depuis la recherche', () => {
    const u = unit('search');
    expect(u.go('pursuit')).toBe(true);
    expect(u.state).toBe('pursuit');
  });

  it('refuse les raccourcis interdits', () => {
    expect(unit('patrol').go('search')).toBe(false);
    expect(unit('patrol').go('return')).toBe(false);
    expect(unit('pursuit').go('patrol')).toBe(false);
    expect(unit('return').go('search')).toBe(false);
  });

  it('peut monter un barrage, puis reprendre la poursuite', () => {
    const u = unit('pursuit');
    expect(u.go('roadblock')).toBe(true);
    expect(u.go('pursuit')).toBe(true);
  });

  it('ne reste coincée dans aucun état', () => {
    for (const s of Object.keys(UNIT_TRANSITIONS) as UnitState[]) {
      const seen = new Set<UnitState>([s]);
      const next: UnitState[] = [s];
      while (next.length) for (const t of UNIT_TRANSITIONS[next.pop() as UnitState]) if (!seen.has(t)) next.push((seen.add(t), t));
      expect(seen.has('pursuit'), s).toBe(true);
      expect(seen.has('patrol'), s).toBe(true);
    }
  });
});

describe('zone de recherche', () => {
  const run = (zone: SearchZone, seconds: number, x: number): string => {
    let r = 'searching';
    for (let t = 0; t < seconds * 60 && r === 'searching'; t++) r = zone.update(1 / 60, x, 0);
    return r;
  };

  it('part de 80 m et grandit de 4 m/s jusqu’à 260 m', () => {
    const z = new SearchZone();
    z.start(0, 0);
    expect(z.radius).toBe(80);
    run(z, 10, 0);
    expect(z.radius).toBeCloseTo(120, 0);
    z.radius = 259;
    z.update(1, 0, 0);
    z.update(1, 0, 0);
    expect(z.radius).toBe(260);
  });

  it('demande 12 s hors de vue ET la sortie de la zone', () => {
    const z = new SearchZone();
    z.start(0, 0);
    expect(run(z, 11.9, 500)).toBe('searching');
    expect(run(z, 0.3, 500)).toBe('escaped');
    const inside = new SearchZone();
    inside.start(0, 0);
    expect(run(inside, 30, 10)).toBe('searching');
  });

  it('s’arrête après 45 s sans contact, même dans la zone', () => {
    const z = new SearchZone();
    z.start(0, 0);
    expect(run(z, 44.8, 10)).toBe('searching');
    expect(run(z, 0.5, 10)).toBe('abandoned');
    expect(SEARCH.giveUpAfter).toBe(45);
  });
});

describe('arrestation', () => {
  const hold = (near: number, speed = 0): number => {
    const g = new ArrestGauge();
    let t = 0;
    while (!g.update(speed, near, 1 / 60) && t < 10) t += 1 / 60;
    return t;
  };

  it('prend 3 s à deux unités, 5 s à une seule, jamais sans police', () => {
    expect(hold(2)).toBeCloseTo(3, 1);
    expect(hold(4)).toBeCloseTo(3, 1);
    expect(hold(1)).toBeCloseTo(5, 1);
    expect(hold(0)).toBeGreaterThan(9);
  });

  it('demande une vitesse sous 5 km/h', () => {
    expect(hold(2, 4.9 / 3.6)).toBeCloseTo(3, 1);
    expect(hold(2, 5.1 / 3.6)).toBeGreaterThan(9);
  });

  it('redescend quand le joueur se dégage', () => {
    const g = new ArrestGauge();
    for (let i = 0; i < 120; i++) g.update(0, 2, 1 / 60);
    expect(g.value).toBeCloseTo(2 / 3, 1);
    for (let i = 0; i < 60; i++) g.update(10, 2, 1 / 60);
    expect(g.value).toBeCloseTo(2 / 3 - 1 / ARREST.release, 1);
  });
});

describe('mémoire des rues', () => {
  it('ajoute 0,25 une seule fois par fuite, avec un maximum de 1', () => {
    const m = new StreetMemory(3);
    expect(m.witness(1)).toBe(true);
    expect(m.witness(1)).toBe(false);
    expect(m.values[1]).toBeCloseTo(0.25);
    for (let i = 0; i < 12; i++) {
      m.learned.clear();
      m.witness(1);
    }
    expect(m.values[1]).toBe(1);
  });

  it('fait les ajouts d’abord, la baisse ensuite', () => {
    const m = new StreetMemory(3, [[0, 0.8]]);
    m.witness(0);
    m.settle();
    // (0,8 + 0,25 → 1) × 0,7, et non 0,8 × 0,7 + 0,25.
    expect(m.values[0]).toBeCloseTo(0.7);
    expect(m.learned.size).toBe(0);
  });

  it('s’estompe jusqu’à zéro sans nouvel ajout', () => {
    const m = new StreetMemory(1, [[0, 1]]);
    m.settle();
    expect(m.values[0]).toBeCloseTo(MEMORY.decay);
    for (let i = 0; i < 20; i++) m.settle();
    expect(m.values[0]).toBe(0);
  });

  it('classe les trois rues les plus mémorisées', () => {
    const m = new StreetMemory(6, [[0, 0.2], [2, 0.9], [3, 0.5], [5, 0.6]]);
    expect(m.top().map((r) => r.edge)).toEqual([2, 5, 3]);
  });

  it('se sauvegarde et se relit, valeurs aberrantes corrigées', () => {
    const m = new StreetMemory(4, [[0, 0.33333], [2, 5], [99, 1], [1, -3]]);
    expect(m.values[2]).toBe(1);
    expect(m.values[1]).toBe(0);
    const again = new StreetMemory(4, m.serialize());
    expect(again.values[0]).toBeCloseTo(0.333, 3);
    expect(again.values[2]).toBe(1);
  });
});

describe('barrages', () => {
  it('note : 0,5 trajet + 0,35 mémoire + 0,15 hasard', () => {
    expect(roadblockScore(1, 0, 0)).toBeCloseTo(0.5);
    expect(roadblockScore(0, 1, 0)).toBeCloseTo(0.35);
    expect(roadblockScore(0, 0, 1)).toBeCloseTo(0.15);
    expect(roadblockScore(1, 1, 1)).toBeCloseTo(1);
  });

  const { length, width } = POLICE_CARS.interceptor;
  for (const [name, half] of [['rue', ROAD_TYPES.street.half], ['boulevard', ROAD_TYPES.boulevard.half], ['tranchée', ROAD_TYPES.trench.half]] as const) {
    for (const side of [1, -1] as const) {
      it(`laisse toujours un passage : ${name}, côté ${side > 0 ? 'droit' : 'gauche'}`, () => {
        const b = layoutBlock(half, side, length, width);
        expect(b.gap.to - b.gap.from).toBeCloseTo(ROADBLOCK.gap, 5);
        // Une voiture du joueur fait moins de 2 m : la marge est large.
        expect(b.gap.to - b.gap.from).toBeGreaterThan(2 + 1.5);
        for (const c of b.cars) {
          const w = footprint(length, width, c.angle) / 2;
          expect(Math.max(0, Math.min(b.gap.to, c.d + w) - Math.max(b.gap.from, c.d - w))).toBeLessThan(0.05);
          expect(Math.abs(c.d) - w).toBeLessThan(half);
        }
        expect(Math.max(0, Math.min(b.gap.to, b.spikes.to) - Math.max(b.gap.from, b.spikes.from))).toBeLessThan(0.05);
        expect(b.spikes.to).toBeGreaterThan(b.spikes.from);
      });
    }
  }

  it('ne crève que sur la bande de la herse', () => {
    const s = { ax: 0, az: 0, bx: 4, bz: 0, y: 0, edge: 0 };
    expect(onSpikes(s, 2, 0.2)).toBe(true);
    expect(onSpikes(s, 2, 0.6)).toBe(false);
    expect(onSpikes(s, 4.5, 0)).toBe(false);
  });
});

describe('trajet probable', () => {
  const g = new RoadGraph();
  const p = new Prediction(g);
  const e = g.between('c5', 'c6');

  it('donne des probabilités entre 0 et 1, plus fortes devant que derrière', () => {
    const dir = g.nodes[e.a].key === 'c5' ? 1 : -1;
    p.update(e.id, e.length / 2, dir, () => true);
    for (const v of p.edges) expect(v).toBeGreaterThanOrEqual(0), expect(v).toBeLessThanOrEqual(1);
    expect(p.nodes[g.node('c6').id]).toBeGreaterThan(p.nodes[g.node('c5').id] * 4);
    expect(p.edges[g.between('c6', 'c7').id]).toBeGreaterThan(p.edges[g.between('c4', 'c5').id]);
  });

  it('ignore les rues fermées', () => {
    p.update(e.id, e.length / 2, 1, (o) => !o.gate);
    for (const o of g.edges) if (o.gate) expect(p.edges[o.id]).toBe(0);
  });

  it('avance le long de la suite la plus probable', () => {
    p.update(e.id, e.length / 2, 1, () => true);
    const out = { edge: 0, s: 0, dir: 1 };
    p.ahead(e.id, e.length / 2, 1, 10, out);
    expect(out.edge).toBe(e.id);
    expect(out.s).toBeCloseTo(e.length / 2 + 10);
    p.ahead(e.id, e.length / 2, 1, e.length, out);
    expect(out.edge).not.toBe(e.id);
  });
});
