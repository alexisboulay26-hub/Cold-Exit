import { PREDICTION, TACTICS } from '../config/police';
import type { Arm, RoadEdge, RoadGraph } from '../world/graph';

const APPEAL: Partial<Record<RoadEdge['type'], number>> = PREDICTION.appeal;
/** Taille de la file de calcul, largement au-dessus du besoin. */
const QUEUE = 1200;

/**
 * Trajet probable du joueur : à partir de la dernière position et direction connues, répartit une
 * probabilité sur les rues en aval. Rien ici ne lit la position réelle du joueur.
 */
export class Prediction {
  /** Probabilité de passage par rue, 0 à 1. */
  readonly edges: Float32Array;
  /** Distance estimée jusqu'à chaque nœud (m), infinie s'il n'est pas atteint. */
  readonly distance: Float32Array;
  /** Probabilité de passage par nœud. */
  readonly nodes: Float32Array;
  /** Sens de parcours probable de chaque rue (1 : a → b). */
  readonly heading: Int8Array;
  private readonly graph: RoadGraph;
  // File d'attente à plat : aucun objet créé à chaque calcul.
  private readonly qNode = new Int32Array(QUEUE);
  private readonly qFrom = new Int32Array(QUEUE);
  private readonly qDir = new Int8Array(QUEUE);
  private readonly qP = new Float32Array(QUEUE);
  private readonly qD = new Float32Array(QUEUE);
  private readonly qx = new Float32Array(QUEUE);
  private readonly qz = new Float32Array(QUEUE);
  private count = 0;

  constructor(graph: RoadGraph) {
    this.graph = graph;
    this.edges = new Float32Array(graph.edges.length);
    this.distance = new Float32Array(graph.nodes.length);
    this.nodes = new Float32Array(graph.nodes.length);
    this.heading = new Int8Array(graph.edges.length);
  }

  /** Arrivée au bout d'une rue parcourue dans le sens `dir`. */
  private push(edge: number, dir: number, p: number, d: number): void {
    if (p <= 0 || this.count >= QUEUE) return;
    const e = this.graph.edges[edge];
    const node = dir > 0 ? e.b : e.a;
    const i = this.count++;
    this.qNode[i] = node;
    this.qFrom[i] = edge;
    this.qDir[i] = dir;
    this.qP[i] = p;
    this.qD[i] = d;
    // Direction d'arrivée : l'inverse du départ de cette rue vue depuis le nœud.
    this.qx[i] = 0;
    this.qz[i] = 1;
    for (const a of this.graph.nodes[node].arms) {
      if (a.edge !== edge || a.dir !== -dir) continue;
      this.qx[i] = -a.dx;
      this.qz[i] = -a.dz;
    }
  }

  /**
   * `edge`, `s` : dernière position connue ; `dir` : sens de déplacement (1 : a → b, 0 : inconnu).
   * `passable` écarte les rues fermées.
   */
  update(edge: number, s: number, dir: number, passable: (e: RoadEdge) => boolean): void {
    const g = this.graph;
    this.edges.fill(0);
    this.nodes.fill(0);
    this.distance.fill(Infinity);
    this.heading.fill(0);
    this.count = 0;
    const e = g.edges[edge];
    this.edges[edge] = 1;
    this.heading[edge] = dir < 0 ? -1 : 1;
    // Un demi-tour reste possible, mais peu probable.
    const forward = dir === 0 ? 0.5 : PREDICTION.forward;
    this.push(edge, 1, dir < 0 ? 1 - forward : forward, e.length - s);
    this.push(edge, -1, dir < 0 ? forward : 1 - forward, s);

    for (let k = 0; k < this.count; k++) {
      const node = this.qNode[k];
      const p = this.qP[k];
      const d = this.qD[k];
      this.nodes[node] = Math.min(1, this.nodes[node] + p);
      if (d < this.distance[node]) this.distance[node] = d;
      if (d > TACTICS.horizon || p < TACTICS.minProbability) continue;
      const arms = g.nodes[node].arms;
      let total = 0;
      for (const a of arms) total += this.appeal(a, k, passable);
      if (total <= 0) continue;
      for (const a of arms) {
        const w = this.appeal(a, k, passable) / total;
        if (w <= 0) continue;
        const share = p * w;
        if (share > this.edges[a.edge] * 0.5) this.heading[a.edge] = a.dir;
        this.edges[a.edge] = Math.min(1, this.edges[a.edge] + share);
        this.push(a.edge, a.dir, share, d + g.edges[a.edge].length);
      }
    }
  }

  private appeal(a: Arm, k: number, passable: (e: RoadEdge) => boolean): number {
    if (a.edge === this.qFrom[k] && a.dir === -this.qDir[k]) return 0;
    const e = this.graph.edges[a.edge];
    if (!passable(e)) return 0;
    const c = a.dx * this.qx[k] + a.dz * this.qz[k];
    // Tout droit d'abord, puis les virages, jamais presque en arrière.
    let straight: number = PREDICTION.back;
    for (const [from, value] of PREDICTION.turns) {
      if (c <= from) continue;
      straight = value;
      break;
    }
    return straight * (APPEAL[e.type] ?? 1);
  }

  /**
   * Avance de `distance` mètres depuis une position, par la suite la plus probable.
   * Écrit la rue et la position atteintes dans `out`.
   */
  ahead(edge: number, s: number, dir: number, distance: number, out: { edge: number; s: number; dir: number }): void {
    const g = this.graph;
    let e = g.edges[edge];
    let way = dir < 0 ? -1 : 1;
    let left = distance;
    let room = way > 0 ? e.length - s : s;
    let from = way > 0 ? s : e.length - s;
    for (let k = 0; k < PREDICTION.steps && left > room; k++) {
      const node = way > 0 ? e.b : e.a;
      let best: Arm | null = null;
      for (const a of g.nodes[node].arms) {
        if (a.edge === e.id) continue;
        if (!best || this.edges[a.edge] > this.edges[best.edge]) best = a;
      }
      if (!best || this.edges[best.edge] <= 0) {
        left = room;
        break;
      }
      left -= room;
      e = g.edges[best.edge];
      way = best.dir;
      room = e.length;
      from = 0;
    }
    const along = Math.min(e.length, from + Math.max(0, left));
    out.edge = e.id;
    out.s = way > 0 ? along : e.length - along;
    out.dir = way;
  }
}
