import { ROAD_TYPES } from '../config/city';
import { LANES, TRAFFIC } from '../config/traffic';
import type { City } from '../world/city';
import type { Arm, RoadEdge, RoadGraph } from '../world/graph';
import { offsetAt } from '../world/outline';
import { roadHeight } from '../world/roads';

/** Au-delà de cet angle (rad), ce n'est plus un virage mais un demi-tour. */
const U_TURN = 2.5;
/** Sous cet angle (rad), on continue tout droit. */
const STRAIGHT = 0.5;

/**
 * Voies ouvertes aux civils. Un « sens » est une rue parcourue dans une direction, numérotée
 * 2 × rue + (0 de a vers b, 1 sinon). Les distances partent toujours de l'entrée de la rue.
 */
export class LaneNet {
  readonly graph: RoadGraph;
  /** Sens praticables sans jamais finir dans une impasse. */
  readonly ways: number[] = [];
  /** Partie droite de la rue, entre ses deux carrefours, et arrêt du nez avant le second (m). */
  readonly from: Float32Array;
  readonly to: Float32Array;
  readonly stop: Float32Array;
  /** Nœud d'arrivée, feu rencontré (0 : aucun, sinon axe + 1), et vrai carrefour au bout. */
  readonly end: Int16Array;
  readonly light: Uint8Array;
  readonly crossing: Uint8Array;
  /** Bords de la chaussée libre, vers la droite de l'axe : trottoir ou voitures garées (m). */
  readonly leftEdge: Float32Array;
  readonly rightEdge: Float32Array;
  /** Sens possibles au bout de chaque sens, et angle de chacun (rad, positif à droite). */
  readonly exits: number[][] = [];
  readonly angles: number[][] = [];
  private readonly lanes: (readonly number[])[] = [];
  private readonly heights: ((x: number, z: number) => number)[] = [];

  constructor(city: City) {
    const g = city.graph;
    this.graph = g;
    const n = g.edges.length * 2;
    this.from = new Float32Array(n);
    this.to = new Float32Array(n);
    this.stop = new Float32Array(n);
    this.end = new Int16Array(n);
    this.light = new Uint8Array(n);
    this.crossing = new Uint8Array(n);
    this.leftEdge = new Float32Array(n);
    this.rightEdge = new Float32Array(n);
    const { cut } = city.outline;
    const armOf = (node: number, edge: number, dir: number): Arm | undefined => g.nodes[node].arms.find((a) => a.edge === edge && a.dir === dir);
    const cutOf = (arm: Arm | undefined): number => (arm && cut.get(arm)) || 0.3;
    for (const e of g.edges) {
      this.heights.push(roadHeight(e));
      for (const back of [0, 1]) {
        const w = e.id * 2 + back;
        const [start, end] = back ? [e.b, e.a] : [e.a, e.b];
        const leave = armOf(start, e.id, back ? -1 : 1);
        const arrive = armOf(end, e.id, back ? 1 : -1);
        this.end[w] = end;
        this.from[w] = Math.min(cutOf(leave), e.length * 0.45);
        this.to[w] = Math.max(e.length - cutOf(arrive), e.length * 0.55);
        this.crossing[w] = g.nodes[end].crossing ? 1 : 0;
        const painted = this.crossing[w] && (e.type === 'boulevard' || e.type === 'street' || e.type === 'lane');
        this.stop[w] = this.to[w] - (painted ? TRAFFIC.stopLine : TRAFFIC.stopEdge);
        const { parkingLeft, parkingRight } = ROAD_TYPES[e.type];
        this.leftEdge[w] = -(e.half - (back ? parkingRight : parkingLeft));
        this.rightEdge[w] = e.half - (back ? parkingLeft : parkingRight);
        this.lanes.push(lanesOf(e, back));
      }
    }
    for (const s of city.signals) this.light[s.edge * 2 + (s.atEnd ? 0 : 1)] = s.group + 1;
    this.link();
  }

  /** Un quartier vient d'ouvrir ou de fermer : les voies praticables changent. */
  refresh(): void {
    this.ways.length = this.exits.length = this.angles.length = 0;
    this.link();
  }

  /** Sorties de chaque sens, en retirant peu à peu tout ce qui mène à une impasse. */
  private link(): void {
    const { graph: g } = this;
    const open = new Uint8Array(this.from.length);
    for (const e of g.edges) if (e.lanes > 0 && !e.gate && !e.closed && e.type !== 'seam') open[e.id * 2] = open[e.id * 2 + 1] = 1;
    const turn = (w: number, arm: Arm): number => {
      const e = g.edges[w >> 1];
      const back = g.nodes[this.end[w]].arms.find((a) => a.edge === e.id && a.dir === (w & 1 ? 1 : -1)) as Arm;
      const [tx, tz] = [-back.dx, -back.dz];
      return Math.atan2(-tz * arm.dx + tx * arm.dz, tx * arm.dx + tz * arm.dz);
    };
    const exits = (w: number): Arm[] => g.nodes[this.end[w]].arms.filter((a) => a.edge !== w >> 1 && open[a.edge * 2 + (a.dir > 0 ? 0 : 1)] && Math.abs(turn(w, a)) < U_TURN);
    for (let again = true; again; ) {
      again = false;
      for (let w = 0; w < open.length; w++) {
        if (open[w] && !exits(w).length) {
          open[w] = 0;
          again = true;
        }
      }
    }
    for (let w = 0; w < open.length; w++) {
      const list = open[w] ? exits(w) : [];
      this.exits.push(list.map((a) => a.edge * 2 + (a.dir > 0 ? 0 : 1)));
      this.angles.push(list.map((a) => turn(w, a)));
      if (open[w]) this.ways.push(w);
    }
  }

  edge(way: number): RoadEdge {
    return this.graph.edges[way >> 1];
  }

  laneCount(way: number): number {
    return this.lanes[way].length;
  }

  /** Axe d'une voie, vers la droite du sens de marche (m). */
  offset(way: number, lane: number): number {
    const l = this.lanes[way];
    return l[Math.min(lane, l.length - 1)];
  }

  /** Voie à prendre pour tourner : à gauche on serre à gauche, à droite on serre à droite. */
  laneFor(way: number, angle: number, dice: number): number {
    const n = this.lanes[way].length;
    if (n === 1) return 0;
    if (angle < -STRAIGHT) return 0;
    if (angle > STRAIGHT) return n - 1;
    return Math.min(n - 1, Math.floor(dice * n));
  }

  /** Point du sens `way`, à `s` mètres de son entrée et décalé vers la droite. */
  point(way: number, s: number, right: number, out: { x: number; z: number }): void {
    const e = this.graph.edges[way >> 1];
    if (way & 1) offsetAt(e, e.length - s, right, out);
    else offsetAt(e, s, -right, out);
  }

  height(way: number, x: number, z: number): number {
    return this.heights[way >> 1](x, z);
  }
}

function lanesOf(e: RoadEdge, back: number): readonly number[] {
  const key = e.type === 'lane' && back ? 'laneBack' : e.type;
  const list = key in LANES ? LANES[key as keyof typeof LANES] : [];
  // Une rue plus étroite que son type garde ses voitures sur la chaussée.
  return list.map((d) => Math.min(d, e.half - 1.25));
}
