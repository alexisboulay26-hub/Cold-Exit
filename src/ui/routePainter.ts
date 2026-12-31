import { clamp, lerp, TAU } from '../core/math';
import type { Run } from '../gameplay/run';
import type { RoadGraph, RouteStep } from '../world/graph';
import { CityMap } from './cityMap';
import type { MapPainter } from './mapBoard';

const INK = '#0d1114';
const PAPER = '#f1ede2';
export const ROUTE = {
  free: { color: '#8fe9ee', dash: [] as number[] },
  search: { color: '#f3b04c', dash: [7, 5] },
  pursuit: { color: '#ff5b4d', dash: [2, 5] },
} as const;

/** Ligne continue d'un itinéraire : x, z, x, z… `from` et `to` : départ et arrivée le long des rues du bout. */
export function routeLine(graph: RoadGraph, steps: readonly RouteStep[], from: number, to: number): number[] {
  const out: number[] = [];
  steps.forEach((step, i) => {
    const e = graph.edges[step.edge];
    const a = i === 0 ? from : step.dir > 0 ? 0 : e.length;
    const b = i === steps.length - 1 ? to : step.dir > 0 ? e.length : 0;
    const at = (s: number): void => {
      let k = 1;
      while (k < e.ss.length - 1 && e.ss[k] < s) k++;
      const f = clamp((s - e.ss[k - 1]) / (e.ss[k] - e.ss[k - 1] || 1), 0, 1);
      out.push(lerp(e.xs[k - 1], e.xs[k], f), lerp(e.zs[k - 1], e.zs[k], f));
    };
    if (i === 0) at(a);
    const inside = [...e.ss.keys()].filter((k) => e.ss[k] > Math.min(a, b) && e.ss[k] < Math.max(a, b));
    if (a > b) inside.reverse();
    for (const k of inside) out.push(e.xs[k], e.zs[k]);
    at(b);
  });
  return out;
}

/** Trajet conseillé, en pointillés clairs. */
export function paintLine(line: readonly number[]): MapPainter {
  return (c, px, py, u) => {
    if (line.length < 4) return;
    c.save();
    c.lineCap = c.lineJoin = 'round';
    c.beginPath();
    for (let i = 0; i < line.length; i += 2) c.lineTo(px(line[i]), py(line[i + 1]));
    c.strokeStyle = INK;
    c.lineWidth = 5.4 * u;
    c.stroke();
    c.setLineDash([3 * u, 6 * u]);
    c.strokeStyle = ROUTE.free.color;
    c.lineWidth = 2.8 * u;
    c.stroke();
    c.restore();
  };
}

/** Trajet simplifié d'une fuite, copié pour survivre à la partie. */
export interface Trail {
  points: Float32Array;
  modes: Uint8Array;
}

export const trailOf = (run: Run): Trail => ({ points: run.trace.slice(0, run.traceCount * 2), modes: run.traceMode.slice(0, run.traceCount) });

/** Trace le trajet : trait plein libre, tirets recherché, points repéré. La couleur double le motif. */
export function paintTrail(trail: Trail): MapPainter {
  return (c, px, py, u) => {
    const { points: p, modes } = trail;
    const n = modes.length;
    if (n < 2) return;
    c.lineCap = c.lineJoin = 'round';
    const stroke = (from: number, to: number, width: number, color: string, dash: readonly number[]): void => {
      c.beginPath();
      for (let i = from; i <= to; i++) c.lineTo(px(p[i * 2]), py(p[i * 2 + 1]));
      c.lineWidth = width * u;
      c.strokeStyle = color;
      c.setLineDash(dash.map((d) => d * u));
      c.stroke();
      c.setLineDash([]);
    };
    stroke(0, n - 1, 6.4, INK, []);
    let from = 0;
    for (let i = 1; i <= n; i++) {
      if (i < n && modes[i] === modes[from]) continue;
      const s = modes[from] === 2 ? ROUTE.pursuit : modes[from] === 1 ? ROUTE.search : ROUTE.free;
      stroke(from, Math.min(i, n - 1), 3.2, s.color, s.dash);
      from = i;
    }
  };
}

/** Surligne des rues mémorisées : plus la valeur est forte, plus le trait est large et rouge. */
export function paintMemory(graph: RoadGraph, streets: readonly { edge: number; value: number }[], alpha = 1): MapPainter {
  return (c, px, py, u) => {
    c.save();
    c.lineCap = c.lineJoin = 'round';
    for (const m of streets) {
      const e = graph.edges[m.edge];
      c.beginPath();
      CityMap.trace(c, e, px, py);
      c.lineWidth = (5 + 9 * m.value) * u;
      c.globalAlpha = alpha * (0.28 + 0.5 * m.value);
      c.strokeStyle = m.value > 0.55 ? '#ff3b2f' : m.value > 0.28 ? '#ff7a35' : '#ffb347';
      c.stroke();
    }
    c.restore();
  };
}

/** Pastille ronde avec un signe. */
export function paintDot(x: number, z: number, fill: string, sign: 'start' | 'cross' | 'check'): MapPainter {
  return (c, px, py, u) => {
    const [cx, cy] = [px(x), py(z)];
    c.beginPath();
    c.arc(cx, cy, 8.4 * u, 0, TAU);
    c.fillStyle = fill;
    c.fill();
    c.lineWidth = 2 * u;
    c.strokeStyle = INK;
    c.stroke();
    c.strokeStyle = sign === 'start' ? INK : PAPER;
    c.lineWidth = 2.6 * u;
    c.lineCap = c.lineJoin = 'round';
    c.beginPath();
    if (sign === 'cross') {
      for (const s of [1, -1]) {
        c.moveTo(cx - 3.2 * u, cy - 3.2 * u * s);
        c.lineTo(cx + 3.2 * u, cy + 3.2 * u * s);
      }
    } else if (sign === 'check') {
      c.moveTo(cx - 3.8 * u, cy + 0.2 * u);
      c.lineTo(cx - 1 * u, cy + 3 * u);
      c.lineTo(cx + 4 * u, cy - 3 * u);
    } else {
      c.moveTo(cx - 1.8 * u, cy - 3.6 * u);
      c.lineTo(cx + 3 * u, cy);
      c.lineTo(cx - 1.8 * u, cy + 3.6 * u);
    }
    c.stroke();
  };
}

/** Enchaîne plusieurs peintures. */
export const layers = (...list: MapPainter[]): MapPainter => (c, px, py, u) => {
  for (const p of list) p(c, px, py, u);
};
