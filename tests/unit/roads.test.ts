import { describe, expect, it } from 'vitest';
import { NODES, ROADS, TUNNEL } from '../../src/config/city';
import { RoadGraph, roadPoint, sample } from '../../src/world/graph';
import { buildOutline, polygonArea } from '../../src/world/outline';

const g = new RoadGraph();
const outline = buildOutline(g);
const drivable = g.edges.filter((e) => e.type !== 'seam');

/** Vrai croisement de deux segments, extrémités exclues. */
function cross(ax: number, az: number, bx: number, bz: number, cx: number, cz: number, dx: number, dz: number): boolean {
  const o = (px: number, pz: number, qx: number, qz: number, rx: number, rz: number): number => (qx - px) * (rz - pz) - (qz - pz) * (rx - px);
  const e = 1e-6;
  return o(ax, az, bx, bz, cx, cz) * o(ax, az, bx, bz, dx, dz) < -e && o(cx, cz, dx, dz, ax, az) * o(cx, cz, dx, dz, bx, bz) < -e;
}

describe('graphe routier de Port-Salin', () => {
  it('est connexe', () => {
    const seen = new Set([0]);
    const todo = [0];
    while (todo.length) {
      const n = todo.pop() as number;
      for (const arm of g.nodes[n].arms) {
        const o = g.other(arm.edge, n);
        if (!seen.has(o)) {
          seen.add(o);
          todo.push(o);
        }
      }
    }
    expect(seen.size).toBe(g.nodes.length);
  });

  it("n'a aucun croisement imprévu : seul le tunnel passe sous d'autres rues", () => {
    const bad: string[] = [];
    for (let i = 0; i < drivable.length; i++) {
      for (let j = i + 1; j < drivable.length; j++) {
        const e = drivable[i];
        const f = drivable[j];
        if (e.type === 'tunnel' || f.type === 'tunnel') continue;
        for (let p = 1; p < e.xs.length; p++) {
          for (let q = 1; q < f.xs.length; q++) {
            if (cross(e.xs[p - 1], e.zs[p - 1], e.xs[p], e.zs[p], f.xs[q - 1], f.zs[q - 1], f.xs[q], f.zs[q])) bad.push(`${e.name} × ${f.name}`);
          }
        }
      }
    }
    expect(bad).toEqual([]);
  });

  it('laisse passer le tunnel assez bas sous les rues et le canal', () => {
    const t = drivable.find((e) => e.type === 'tunnel')!;
    const s = sample();
    for (let d = 0; d <= t.length; d += 2) {
      g.at(t, d, s);
      expect(s.y + TUNNEL.clearance).toBeLessThan(-1.4);
    }
  });

  it('donne au moins deux sorties à chaque intersection, sauf aux impasses signalées', () => {
    for (const n of g.nodes) {
      expect(n.arms.length, n.key).toBeGreaterThanOrEqual(n.deadEnd ? 1 : 2);
      if (n.arms.length === 1) expect(n.deadEnd, n.key).toBe(true);
    }
  });

  it('contient les ouvrages et les raccourcis demandés', () => {
    const named = new Set(ROADS.filter((r) => r.risk).map((r) => r.name));
    expect(named.size).toBeGreaterThanOrEqual(12);
    expect([...named].filter((n) => n.startsWith('parking')).length).toBe(2);
    for (const type of ['tunnel', 'bridge', 'boulevard', 'street', 'alley'] as const) expect(g.edges.some((e) => e.type === type)).toBe(true);
    expect(ROADS.some((r) => r.name.startsWith('chantier'))).toBe(true);
    const xs = Object.values(NODES).map((n) => n[0]);
    const zs = Object.values(NODES).map((n) => n[1]);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(1000);
    expect(Math.max(...zs) - Math.min(...zs)).toBeGreaterThan(1000);
  });

  it('a des angles et des tronçons assez grands pour y rouler', () => {
    for (const n of g.nodes) {
      const arms = n.planar;
      if (arms.length < 2) continue;
      arms.forEach((a, i) => {
        const b = arms[(i + 1) % arms.length];
        let d = b.angle - a.angle;
        if (d <= 0) d += Math.PI * 2;
        expect(d, `${n.key} : ${g.edges[a.edge].name} / ${g.edges[b.edge].name}`).toBeGreaterThan(0.55);
      });
      for (const arm of arms) {
        const e = g.edges[arm.edge];
        const other = g.nodes[g.other(arm.edge, n.id)].planar.find((r) => r.edge === arm.edge && r.dir === -arm.dir)!;
        const free = e.length - outline.cut.get(arm)! - outline.cut.get(other)!;
        expect(free, `${e.name} ${g.nodes[e.a].key}-${g.nodes[e.b].key}`).toBeGreaterThan(4);
        const inner = e.length - outline.cornerAfter.get(arm)!.inner.ta - outline.cornerBefore.get(other)!.inner.tb;
        expect(inner, `trottoir ${e.name} ${g.nodes[e.a].key}-${g.nodes[e.b].key}`).toBeGreaterThan(2);
      }
    }
  });

  it('garde les pentes sous 17 %', () => {
    for (const e of drivable) {
      for (let i = 1; i < e.xs.length; i++) {
        const slope = Math.abs(e.ys[i] - e.ys[i - 1]) / (e.ss[i] - e.ss[i - 1]);
        expect(slope, `${e.name} ${g.nodes[e.a].key}-${g.nodes[e.b].key}`).toBeLessThan(0.17);
      }
    }
  });

  it('découpe des îlots sains : un seul pourtour, polygones simples et bien orientés', () => {
    expect(outline.faces.filter((f) => f.outer).length).toBe(1);
    const planar = g.edges.filter((e) => e.type !== 'tunnel').length;
    // Formule d'Euler : faces = arêtes − sommets + 2 pour un plan connexe.
    expect(outline.faces.length).toBe(planar - g.nodes.length + 2);
    for (const f of outline.faces) {
      if (f.outer) continue;
      for (const poly of [f.curb, f.inner]) {
        expect(polygonArea(poly.points)).toBeGreaterThan(20);
        const p = poly.points;
        const n = p.length / 2;
        for (let i = 0; i < n; i++) {
          for (let j = i + 2; j < n; j++) {
            if (i === 0 && j === n - 1) continue;
            const a = i * 2, b = ((i + 1) % n) * 2, c = j * 2, d = ((j + 1) % n) * 2;
            const hit = cross(p[a], p[a + 1], p[b], p[b + 1], p[c], p[c + 1], p[d], p[d + 1]);
            expect(hit, `îlot ${f.x.toFixed(0)},${f.z.toFixed(0)}`).toBe(false);
          }
        }
      }
    }
  });
});

describe('itinéraires', () => {
  const p = roadPoint();
  it('retrouve la rue la plus proche, et distingue le tunnel de la surface', () => {
    g.nearest(57, 0, 20, p);
    expect(g.edges[p.edge].name).toBe('boulevard Carnot');
    g.nearest(210, -8, 241, p);
    expect(g.edges[p.edge].type).toBe('tunnel');
    g.nearest(210, 0, 236, p);
    expect(g.edges[p.edge].name).toBe('quai Ouest');
  });

  it('donne le signe de l’écart latéral : positif à gauche', () => {
    const e = g.between('b6', 'c6');
    // b6 → c6 va vers l'est : la gauche est au nord.
    g.nearest(12, 0, -23, p);
    expect(p.edge).toBe(e.id);
    expect(p.d).toBeCloseTo(3, 1);
  });

  it('trouve un chemin continu entre deux bouts de la ville et respecte les interdictions', () => {
    const from = g.between('h00', 'h01');
    const to = g.between('p11', 'n11');
    const open = g.route(from.id, 10, to.id, 40)!;
    const check = (steps: typeof open.steps): void => {
      for (let i = 1; i < steps.length; i++) {
        const u = g.edges[steps[i - 1].edge];
        const v = g.edges[steps[i].edge];
        expect(steps[i - 1].dir > 0 ? u.b : u.a).toBe(steps[i].dir > 0 ? v.a : v.b);
      }
    };
    check(open.steps);
    const noBridge = g.route(from.id, 10, to.id, 40, { weight: (e) => (e.type === 'bridge' ? Infinity : e.cost) })!;
    check(noBridge.steps);
    expect(noBridge.steps.some((s) => g.edges[s.edge].type === 'bridge')).toBe(false);
    expect(noBridge.cost).toBeGreaterThanOrEqual(open.cost - 1e-6);
  });

  it('fait demi-tour seulement si le détour coûte plus cher', () => {
    const e = g.between('c6', 'c7');
    const same = g.route(e.id, 50, e.id, 20, { heading: 1, turnBack: 5 })!;
    expect(same.steps[0].dir).toBe(-1);
    const next = g.between('b6', 'c6');
    const back = g.route(next.id, 60, g.between('ng1', 'b6').id, 10, { heading: 1, turnBack: 5000 })!;
    expect(back.steps[0].dir).toBe(1);
    expect(back.steps.length).toBeGreaterThan(3);
  });
});
