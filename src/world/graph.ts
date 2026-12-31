import { DEAD_ENDS, NODES, ROADS, ROAD_TYPES, type Risk, type RoadDef, type RoadType } from '../config/city';
import type { ZoneId } from '../config/outskirts';
import type { SurfaceId } from '../config/surfaces';
import { clamp, pointSegment2d } from '../core/math';
import { bridgeHeight, terrainHeight, tunnelHeight } from './terrain';

/** Bout de rue vu depuis un nœud. */
export interface Arm {
  edge: number;
  /** 1 si la rue part de ce nœud, -1 si elle y arrive. */
  dir: 1 | -1;
  /** Direction de départ, en plan. */
  dx: number;
  dz: number;
  angle: number;
}

export interface RoadNode {
  id: number;
  key: string;
  x: number;
  y: number;
  z: number;
  /** Rues praticables, triées par angle. */
  arms: Arm[];
  /** Rues et coutures du plan au sol (sans le tunnel), triées par angle. */
  planar: Arm[];
  deadEnd: boolean;
  /** Vrai carrefour : au moins trois rues ouvertes aux civils. */
  crossing: boolean;
}

export interface RoadEdge {
  id: number;
  a: number;
  b: number;
  name: string;
  type: RoadType;
  risk: Risk | null;
  gate: boolean;
  surface: SurfaceId;
  half: number;
  sidewalk: number;
  lanes: number;
  speed: number;
  corner: number;
  cost: number;
  border: RoadDef['edge'] | null;
  borderWidth: number;
  /** Quartier à débloquer, et vrai tant qu'il est fermé. */
  zone: ZoneId | null;
  closed: boolean;
  /** Axe de la rue : points, distances cumulées. */
  xs: Float64Array;
  ys: Float64Array;
  zs: Float64Array;
  ss: Float64Array;
  length: number;
}

/** Position le long d'une rue. */
export interface RoadPoint {
  edge: number;
  /** Distance depuis le nœud `a` (m). */
  s: number;
  /** Écart latéral signé, positif vers la gauche dans le sens a → b. */
  d: number;
  distance: number;
}

export interface Sample {
  x: number;
  y: number;
  z: number;
  /** Tangente unitaire en plan, dans le sens a → b. */
  tx: number;
  tz: number;
}

export interface RouteStep {
  edge: number;
  dir: 1 | -1;
}

export interface Route {
  steps: RouteStep[];
  length: number;
  cost: number;
}

export interface RouteOptions {
  /** Multiplicateur de coût d'une rue ; `Infinity` l'interdit. */
  weight?: (edge: RoadEdge) => number;
  /** Sens de départ imposé ou pénalisé : 1, -1, ou 0 sans préférence. */
  heading?: number;
  /** Coût d'un demi-tour au départ (m). */
  turnBack?: number;
}

export const sample = (): Sample => ({ x: 0, y: 0, z: 0, tx: 0, tz: 1 });
export const roadPoint = (): RoadPoint => ({ edge: -1, s: 0, d: 0, distance: Infinity });

const CELL = 40;
const segTmp = { d: 0, t: 0 };

/** Tangentes d'une courbe douce passant par les points. */
function tangents(points: readonly (readonly [number, number])[]): [number, number][] {
  const n = points.length;
  const dirs: [number, number][] = [];
  for (let i = 0; i < n - 1; i++) {
    const dx = points[i + 1][0] - points[i][0];
    const dz = points[i + 1][1] - points[i][1];
    const l = Math.hypot(dx, dz);
    dirs.push([dx / l, dz / l]);
  }
  const out: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const p = dirs[Math.max(0, i - 1)];
    const q = dirs[Math.min(n - 2, i)];
    const l = Math.hypot(p[0] + q[0], p[1] + q[1]);
    out.push([(p[0] + q[0]) / l, (p[1] + q[1]) / l]);
  }
  // Aux extrémités, la courbure du premier tronçon se prolonge.
  const mirror = (end: [number, number], next: [number, number]): [number, number] => {
    const k = 2 * (end[0] * next[0] + end[1] * next[1]);
    return [k * end[0] - next[0], k * end[1] - next[1]];
  };
  if (n > 2) {
    out[0] = mirror(dirs[0], out[1]);
    out[n - 1] = mirror(dirs[n - 2], out[n - 2]);
  }
  return out;
}

function heightOn(type: RoadType, x: number, z: number): number {
  if (type === 'bridge') return bridgeHeight(x);
  if (type === 'tunnel' || type === 'trench') return tunnelHeight(x);
  return terrainHeight(x, z);
}

export class RoadGraph {
  readonly nodes: RoadNode[] = [];
  readonly edges: RoadEdge[] = [];
  private readonly byKey = new Map<string, number>();
  private readonly cells = new Map<number, number[]>();

  constructor(nodes: Readonly<Record<string, readonly [number, number]>> = NODES, roads: readonly RoadDef[] = ROADS) {
    for (const key of Object.keys(nodes)) {
      const [x, z] = nodes[key];
      this.byKey.set(key, this.nodes.length);
      this.nodes.push({ id: this.nodes.length, key, x, y: terrainHeight(x, z), z, arms: [], planar: [], deadEnd: DEAD_ENDS.includes(key), crossing: false });
    }
    for (const road of roads) this.addRoad(road);
    this.link();
    for (const e of this.edges) if (e.type !== 'seam') this.index(e);
  }

  /** Quartier encore fermé ? */
  closed(zone: ZoneId): boolean {
    return this.edges.some((e) => e.zone === zone && e.closed);
  }

  /** Ouvre ces quartiers et ferme les autres. Vrai si quelque chose a changé. */
  setZones(open: readonly ZoneId[]): boolean {
    let changed = false;
    for (const e of this.edges) {
      const closed = e.zone !== null && !open.includes(e.zone);
      if (closed !== e.closed) changed = true;
      e.closed = closed;
    }
    return changed;
  }

  /** Nœud par son nom dans le plan. */
  node(key: string): RoadNode {
    const id = this.byKey.get(key);
    if (id === undefined) throw new Error(`nœud inconnu : ${key}`);
    return this.nodes[id];
  }

  /** Rue entre deux nœuds nommés. */
  between(a: string, b: string): RoadEdge {
    const na = this.node(a);
    const nb = this.node(b);
    const arm = na.arms.find((r) => this.other(r.edge, na.id) === nb.id);
    if (!arm) throw new Error(`aucune rue entre ${a} et ${b}`);
    return this.edges[arm.edge];
  }

  other(edge: number, node: number): number {
    const e = this.edges[edge];
    return e.a === node ? e.b : e.a;
  }

  private addRoad(road: RoadDef): void {
    const ids = road.path.split(' ').map((k) => this.node(k).id);
    const pts = ids.map((i) => [this.nodes[i].x, this.nodes[i].z] as const);
    const tan = road.smooth ? tangents(pts) : null;
    const spec = ROAD_TYPES[road.type];
    for (let i = 0; i < ids.length - 1; i++) {
      const p = pts[i];
      const q = pts[i + 1];
      const chord = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const at = (u: number): [number, number] => {
        if (!tan) return [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u];
        const u2 = u * u;
        const u3 = u2 * u;
        const h00 = 2 * u3 - 3 * u2 + 1;
        const h10 = (u3 - 2 * u2 + u) * chord;
        const h01 = 3 * u2 - 2 * u3;
        const h11 = (u3 - u2) * chord;
        const [t0, t1] = [tan[i], tan[i + 1]];
        return [h00 * p[0] + h10 * t0[0] + h01 * q[0] + h11 * t1[0], h00 * p[1] + h10 * t0[1] + h01 * q[1] + h11 * t1[1]];
      };
      // Pas serré dès que la rue tourne ou monte.
      let bumpy = !!tan || road.type === 'bridge' || road.type === 'trench' || road.type === 'tunnel';
      const y0 = heightOn(road.type, p[0], p[1]);
      for (let k = 1; k <= 12 && !bumpy; k++) {
        const [x, z] = at(k / 12);
        if (Math.abs(heightOn(road.type, x, z) - y0) > 0.02) bumpy = true;
      }
      const count = Math.max(1, Math.ceil(chord / (bumpy ? 5 : 22)));
      const xs = new Float64Array(count + 1);
      const ys = new Float64Array(count + 1);
      const zs = new Float64Array(count + 1);
      const ss = new Float64Array(count + 1);
      for (let k = 0; k <= count; k++) {
        const [x, z] = at(k / count);
        xs[k] = x;
        zs[k] = z;
        ys[k] = heightOn(road.type, x, z);
        ss[k] = k ? ss[k - 1] + Math.hypot(x - xs[k - 1], z - zs[k - 1]) : 0;
      }
      this.edges.push({
        id: this.edges.length,
        a: ids[i],
        b: ids[i + 1],
        name: road.name,
        type: road.type,
        risk: road.risk ?? null,
        gate: road.risk === 'gate',
        surface: road.surface ?? spec.surface,
        half: road.half ?? spec.half,
        sidewalk: spec.sidewalk,
        lanes: spec.lanes,
        speed: spec.speed,
        corner: spec.corner,
        cost: spec.cost,
        border: road.edge ?? null,
        borderWidth: road.edgeWidth ?? spec.sidewalk,
        zone: road.zone ?? null,
        closed: false,
        xs, ys, zs, ss,
        length: ss[count],
      });
    }
  }

  private link(): void {
    const s = sample();
    for (const e of this.edges) {
      for (const [node, dir] of [[e.a, 1], [e.b, -1]] as const) {
        this.at(e, dir > 0 ? 0 : e.length, s);
        const dx = s.tx * dir;
        const dz = s.tz * dir;
        const arm: Arm = { edge: e.id, dir, dx, dz, angle: Math.atan2(dz, dx) };
        if (e.type !== 'seam') this.nodes[node].arms.push(arm);
        if (e.type !== 'tunnel') this.nodes[node].planar.push(arm);
      }
    }
    for (const n of this.nodes) {
      n.arms.sort((p, q) => p.angle - q.angle);
      n.planar.sort((p, q) => p.angle - q.angle);
      n.crossing = n.arms.filter((r) => this.edges[r.edge].lanes > 0).length > 2;
      const arm = n.arms[0];
      if (arm) {
        const e = this.edges[arm.edge];
        n.y = arm.dir > 0 ? e.ys[0] : e.ys[e.ys.length - 1];
      }
    }
  }

  // --- géométrie ------------------------------------------------------------

  /** Position et tangente à la distance `s` du nœud `a`. Prolonge en ligne droite hors de la rue. */
  at(e: RoadEdge, s: number, out: Sample): Sample {
    const n = e.ss.length - 1;
    let i = 1;
    if (n > 8 && s > 0) i = Math.max(1, Math.min(n, Math.floor((s / e.length) * n) - 1));
    while (i > 1 && e.ss[i - 1] > s) i--;
    while (i < n && e.ss[i] < s) i++;
    const l = e.ss[i] - e.ss[i - 1];
    const t = (s - e.ss[i - 1]) / l;
    out.tx = (e.xs[i] - e.xs[i - 1]) / l;
    out.tz = (e.zs[i] - e.zs[i - 1]) / l;
    out.x = e.xs[i - 1] + (e.xs[i] - e.xs[i - 1]) * t;
    out.z = e.zs[i - 1] + (e.zs[i] - e.zs[i - 1]) * t;
    out.y = e.ys[i - 1] + (e.ys[i] - e.ys[i - 1]) * clamp(t, 0, 1);
    return out;
  }

  private index(e: RoadEdge): void {
    const pad = e.half + 8;
    for (let i = 1; i < e.xs.length; i++) {
      const x0 = Math.floor((Math.min(e.xs[i - 1], e.xs[i]) - pad) / CELL);
      const x1 = Math.floor((Math.max(e.xs[i - 1], e.xs[i]) + pad) / CELL);
      const z0 = Math.floor((Math.min(e.zs[i - 1], e.zs[i]) - pad) / CELL);
      const z1 = Math.floor((Math.max(e.zs[i - 1], e.zs[i]) + pad) / CELL);
      for (let cx = x0; cx <= x1; cx++) {
        for (let cz = z0; cz <= z1; cz++) {
          const key = cx * 4096 + cz;
          let list = this.cells.get(key);
          if (!list) this.cells.set(key, (list = []));
          if (!list.includes(e.id)) list.push(e.id);
        }
      }
    }
  }

  /**
   * Rue la plus proche d'un point. L'altitude départage le tunnel et ce qui passe au-dessus.
   * Renvoie `out` ; `out.edge` vaut -1 si aucune rue n'est proche.
   */
  nearest(x: number, y: number, z: number, out: RoadPoint, accept?: (e: RoadEdge) => boolean): RoadPoint {
    out.edge = -1;
    out.distance = Infinity;
    const cx = Math.floor(x / CELL);
    const cz = Math.floor(z / CELL);
    for (let ring = 0; ring <= 6; ring++) {
      for (let ix = -ring; ix <= ring; ix++) {
        for (let iz = -ring; iz <= ring; iz++) {
          if (Math.max(Math.abs(ix), Math.abs(iz)) !== ring) continue;
          const list = this.cells.get((cx + ix) * 4096 + cz + iz);
          if (!list) continue;
          for (const id of list) {
            const e = this.edges[id];
            if (accept && !accept(e)) continue;
            for (let i = 1; i < e.xs.length; i++) {
              pointSegment2d(x, z, e.xs[i - 1], e.zs[i - 1], e.xs[i], e.zs[i], segTmp);
              const ey = e.ys[i - 1] + (e.ys[i] - e.ys[i - 1]) * segTmp.t;
              // Une rue large attire autant qu'une ruelle : on compare la distance à la chaussée.
              const score = Math.max(0, segTmp.d - e.half) + segTmp.d * 0.02 + Math.max(0, Math.abs(y - ey) - 2) * 4;
              if (score < out.distance) {
                out.distance = score;
                out.edge = id;
                out.s = e.ss[i - 1] + (e.ss[i] - e.ss[i - 1]) * segTmp.t;
                const dx = e.xs[i] - e.xs[i - 1];
                const dz = e.zs[i] - e.zs[i - 1];
                out.d = ((x - e.xs[i - 1]) * dz - (z - e.zs[i - 1]) * dx) / Math.hypot(dx, dz);
              }
            }
          }
        }
      }
      if (out.edge >= 0 && out.distance < ring * CELL + 1) break;
    }
    return out;
  }

  // --- itinéraires ------------------------------------------------------------

  /** État de recherche : une rue parcourue dans un sens, numérotée 2 × rue + (0 si a → b, 1 sinon). */
  private best = new Float64Array(0);
  private from = new Int32Array(0);
  private readonly heap: number[] = [];
  private readonly heapKey: number[] = [];

  private heapPush(state: number, key: number): void {
    const { heap, heapKey } = this;
    let i = heap.length;
    heap.push(state);
    heapKey.push(key);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heapKey[p] <= key) break;
      heap[i] = heap[p];
      heapKey[i] = heapKey[p];
      i = p;
    }
    heap[i] = state;
    heapKey[i] = key;
  }

  private heapPop(): number {
    const { heap, heapKey } = this;
    const top = heap[0];
    const state = heap.pop() as number;
    const key = heapKey.pop() as number;
    const n = heap.length;
    if (n > 0) {
      let i = 0;
      for (;;) {
        let c = i * 2 + 1;
        if (c >= n) break;
        if (c + 1 < n && heapKey[c + 1] < heapKey[c]) c++;
        if (heapKey[c] >= key) break;
        heap[i] = heap[c];
        heapKey[i] = heapKey[c];
        i = c;
      }
      heap[i] = state;
      heapKey[i] = key;
    }
    return top;
  }

  /**
   * Itinéraire le moins coûteux entre deux positions du réseau, ou `null`.
   * Un demi-tour, sur place ou à un carrefour, coûte `turnBack`.
   */
  route(fromEdge: number, fromS: number, toEdge: number, toS: number, options: RouteOptions = {}): Route | null {
    const weight = options.weight ?? ((e: RoadEdge): number => e.cost);
    const heading = options.heading ?? 0;
    const turnBack = options.turnBack ?? 0;
    const start = this.edges[fromEdge];
    const goal = this.edges[toEdge];
    const wStart = Math.min(weight(start), 1e6);
    const wGoal = weight(goal);
    const count = this.edges.length * 2;
    if (this.best.length !== count) {
      this.best = new Float64Array(count);
      this.from = new Int32Array(count);
    }
    const { best, from, heap, heapKey } = this;
    best.fill(Infinity);
    heap.length = heapKey.length = 0;
    const gx = (this.nodes[goal.a].x + this.nodes[goal.b].x) / 2;
    const gz = (this.nodes[goal.a].z + this.nodes[goal.b].z) / 2;
    const slack = goal.length;
    const end = (state: number): number => ((state & 1) === 0 ? this.edges[state >> 1].b : this.edges[state >> 1].a);
    const push = (state: number, g: number, parent: number): void => {
      if (g >= best[state]) return;
      best[state] = g;
      from[state] = parent;
      const n = this.nodes[end(state)];
      this.heapPush(state, g + Math.max(0, Math.hypot(n.x - gx, n.z - gz) - slack) * 0.7);
    };

    let bestCost = Infinity;
    let bestState = -1;
    let bestDir: 1 | -1 = 1;
    if (fromEdge === toEdge) {
      bestDir = toS >= fromS ? 1 : -1;
      bestCost = Math.abs(toS - fromS) * wStart + (heading * bestDir < 0 ? turnBack : 0);
    }
    push(fromEdge * 2, (start.length - fromS) * wStart + (heading < 0 ? turnBack : 0), -1);
    push(fromEdge * 2 + 1, fromS * wStart + (heading > 0 ? turnBack : 0), -1);
    while (heap.length) {
      const f = heapKey[0];
      const state = this.heapPop();
      if (f >= bestCost) break;
      const g = best[state];
      const edge = state >> 1;
      const node = end(state);
      for (const arm of this.nodes[node].arms) {
        const e = this.edges[arm.edge];
        const w = weight(e);
        if (!Number.isFinite(w)) continue;
        const base = g + (arm.edge === edge ? turnBack : 0);
        if (arm.edge === toEdge) {
          const c = base + (arm.dir > 0 ? toS : goal.length - toS) * wGoal;
          if (c < bestCost) {
            bestCost = c;
            bestState = state;
            bestDir = arm.dir;
          }
        }
        push(arm.edge * 2 + (arm.dir > 0 ? 0 : 1), base + e.length * w, state);
      }
    }
    if (bestCost === Infinity) return null;
    if (bestState < 0) return { steps: [{ edge: fromEdge, dir: bestDir }], length: Math.abs(toS - fromS), cost: bestCost };
    const steps: RouteStep[] = [{ edge: toEdge, dir: bestDir }];
    let length = bestDir > 0 ? toS : goal.length - toS;
    for (let s = bestState; s >= 0; s = from[s]) {
      const dir = (s & 1) === 0 ? 1 : -1;
      steps.push({ edge: s >> 1, dir });
      if (from[s] >= 0) length += this.edges[s >> 1].length;
      else length += dir > 0 ? start.length - fromS : fromS;
    }
    steps.reverse();
    return { steps, length, cost: bestCost };
  }

  /** Coût minimal depuis une position vers chaque nœud (Dijkstra), pour les zones et les barrages. */
  distances(fromEdge: number, fromS: number, weight: (e: RoadEdge) => number, heading = 0, turnBack = 0): Float64Array {
    const dist = new Float64Array(this.nodes.length).fill(Infinity);
    const e0 = this.edges[fromEdge];
    dist[e0.b] = (e0.length - fromS) * Math.min(weight(e0), 1e6) + (heading < 0 ? turnBack : 0);
    dist[e0.a] = Math.min(dist[e0.a], fromS * Math.min(weight(e0), 1e6) + (heading > 0 ? turnBack : 0));
    const done = new Uint8Array(this.nodes.length);
    for (;;) {
      let u = -1;
      for (let i = 0; i < dist.length; i++) if (!done[i] && dist[i] < Infinity && (u < 0 || dist[i] < dist[u])) u = i;
      if (u < 0) return dist;
      done[u] = 1;
      for (const arm of this.nodes[u].arms) {
        const w = weight(this.edges[arm.edge]);
        if (!Number.isFinite(w)) continue;
        const v = this.other(arm.edge, u);
        const d = dist[u] + this.edges[arm.edge].length * w;
        if (d < dist[v]) dist[v] = d;
      }
    }
  }
}
