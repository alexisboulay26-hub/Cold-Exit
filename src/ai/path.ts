import { DRIVER } from '../config/ai';
import { ROAD_TYPES } from '../config/city';
import { PHYSICS } from '../config/physics';
import { SURFACES } from '../config/surfaces';
import { sampleCurve } from '../core/math';
import { sample, type RoadEdge, type RoadGraph, type RouteStep } from '../world/graph';

const N = DRIVER.pathPoints;
const s0 = sample();
const s1 = sample();

/**
 * Trajet prêt à conduire : une ligne lissée le long des rues, avec la vitesse permise en chaque point.
 * Les tableaux sont alloués une fois et réécrits à chaque nouveau trajet.
 */
export class Path {
  readonly x = new Float32Array(N);
  readonly y = new Float32Array(N);
  readonly z = new Float32Array(N);
  /** Distance cumulée depuis le début (m). */
  readonly s = new Float32Array(N);
  /** Vitesse maximale (m/s). */
  readonly v = new Float32Array(N);
  /** Demi-largeur praticable. */
  readonly w = new Float32Array(N);
  /** Rue de chaque point. */
  readonly edge = new Int16Array(N);
  count = 0;
  /** Vrai si le trajet va jusqu'au but, sans avoir été coupé. */
  complete = false;
  private readonly grip = new Float32Array(N);
  private narrow = false;
  private readonly graph: RoadGraph;

  constructor(graph: RoadGraph) {
    this.graph = graph;
  }

  get length(): number {
    return this.count ? this.s[this.count - 1] : 0;
  }

  clear(): void {
    this.count = 0;
  }

  private put(x: number, y: number, z: number, e: RoadEdge, wet: boolean): boolean {
    const i = this.count;
    if (i >= N) return false;
    if (i > 0) {
      const d = Math.hypot(x - this.x[i - 1], z - this.z[i - 1]);
      if (d < 0.6) return true;
      this.s[i] = this.s[i - 1] + d;
    } else this.s[0] = 0;
    this.x[i] = x;
    this.y[i] = y;
    this.z[i] = z;
    this.w[i] = e.half;
    this.edge[i] = e.id;
    this.grip[i] = (wet ? SURFACES[e.surface].wet : SURFACES[e.surface].dry) * (this.narrow ? DRIVER.narrowGrip : 1);
    this.v[i] = Math.min(sampleCurve(DRIVER.widthSpeed, e.half), e.risk ? DRIVER.riskSpeed[e.risk] : 99);
    this.count = i + 1;
    return true;
  }

  /**
   * Construit la ligne pour une suite de rues, de `fromS` sur la première à `toS` sur la dernière.
   * `right` : écart vers la droite du sens de marche ; `skill` : part des limites utilisée.
   */
  build(steps: readonly RouteStep[], fromS: number, toS: number, wet: boolean, skill = 1, right = 0): void {
    const g = this.graph;
    this.count = 0;
    this.complete = false;
    this.narrow = false;
    let cut = 0;
    const last = steps.length - 1;
    for (let k = 0; k <= last; k++) {
      const { edge, dir } = steps[k];
      const e = g.edges[edge];
      // Portion de cette rue, dans le sens de marche : de `a` à `b`, distances depuis son entrée.
      const start = k === 0 ? (dir > 0 ? fromS : e.length - fromS) : cut;
      const goal = k === last ? (dir > 0 ? toS : e.length - toS) : e.length;
      let trim = 0;
      let nextTrim = 0;
      const next = k < last ? g.edges[steps[k + 1].edge] : null;
      if (next) {
        [trim, nextTrim] = corner(e, next);
        trim = Math.min(trim, Math.max(0, (e.length - start) * (k === 0 ? 0.9 : 0.5)));
        nextTrim = Math.min(nextTrim, next.length * 0.48);
      }
      const end = goal - trim;
      const offset = Math.min(right, Math.max(0, e.half - 1.9));
      const n = Math.max(1, Math.ceil(Math.max(0, end - start) / DRIVER.pathStep));
      for (let i = 0; i <= n; i++) {
        const d = start + ((end - start) * i) / n;
        g.at(e, dir > 0 ? d : e.length - d, s0);
        // Droite du sens de marche.
        if (!this.put(s0.x - s0.tz * dir * offset, s0.y, s0.z + s0.tx * dir * offset, e, wet)) return this.plan(skill);
        if (end <= start) break;
      }
      if (this.length > DRIVER.pathLength) return this.plan(skill);
      if (next) {
        const nd = steps[k + 1].dir;
        const no = Math.min(right, Math.max(0, next.half - 1.9));
        g.at(e, dir > 0 ? e.length - trim : trim, s0);
        const ax = s0.x - s0.tz * dir * offset;
        const az = s0.z + s0.tx * dir * offset;
        const ay = s0.y;
        const [atx, atz] = [s0.tx * dir, s0.tz * dir];
        g.at(next, nd > 0 ? nextTrim : next.length - nextTrim, s1);
        const bx = s1.x - s1.tz * nd * no;
        const bz = s1.z + s1.tx * nd * no;
        const [btx, btz] = [s1.tx * nd, s1.tz * nd];
        // Point de contrôle : croisement des deux lignes décalées, sinon le milieu.
        const det = atx * btz - atz * btx;
        let cx = (ax + bx) / 2;
        let cz = (az + bz) / 2;
        if (Math.abs(det) > 0.08) {
          const t = ((bx - ax) * btz - (bz - az) * btx) / det;
          const m = Math.max(0, Math.min(t, trim + nextTrim));
          cx = ax + atx * m;
          cz = az + atz * m;
        }
        const span = Math.hypot(cx - ax, cz - az) + Math.hypot(bx - cx, bz - cz);
        const q = Math.max(2, Math.min(10, Math.ceil(span / 3.2)));
        this.narrow = Math.min(e.half, next.half) < DRIVER.narrowHalf;
        for (let i = 1; i <= q; i++) {
          const t = i / q;
          const u = 1 - t;
          const x = u * u * ax + 2 * u * t * cx + t * t * bx;
          const z = u * u * az + 2 * u * t * cz + t * t * bz;
          if (!this.put(x, ay + (s1.y - ay) * t, z, t < 0.5 ? e : next, wet)) return this.plan(skill);
        }
        this.narrow = false;
        cut = nextTrim;
      }
    }
    this.complete = true;
    this.plan(skill);
  }

  /** Vitesse permise en chaque point : courbure, puis freinage anticipé en remontant le trajet. */
  private plan(skill: number): void {
    const { x, z, v, s, grip, count } = this;
    const lateral = PHYSICS.gravity * DRIVER.cornerGrip * skill;
    for (let i = 1; i < count - 1; i++) {
      const ax = x[i] - x[i - 1];
      const az = z[i] - z[i - 1];
      const bx = x[i + 1] - x[i];
      const bz = z[i + 1] - z[i];
      const la = Math.hypot(ax, az);
      const lb = Math.hypot(bx, bz);
      const turn = Math.abs(Math.atan2(ax * bz - az * bx, ax * bx + az * bz));
      const k = (2 * turn) / (la + lb);
      if (k > 0.001) v[i] = Math.min(v[i], Math.max(DRIVER.minCornerSpeed, Math.sqrt((lateral * grip[i]) / k)));
    }
    if (count > 1) v[0] = Math.min(v[0], v[1]);
    const brake = DRIVER.braking * (0.6 + 0.4 * skill);
    for (let i = count - 2; i >= 0; i--) {
      const max = Math.sqrt(v[i + 1] * v[i + 1] + 2 * brake * grip[i] * (s[i + 1] - s[i]));
      if (v[i] > max) v[i] = max;
    }
  }

  /** Indice du segment qui contient la distance `d`, cherché à partir de `from`. */
  find(d: number, from = 0): number {
    let i = Math.max(0, Math.min(from, this.count - 2));
    while (i > 0 && this.s[i] > d) i--;
    while (i < this.count - 2 && this.s[i + 1] < d) i++;
    return i;
  }
}

/**
 * Distances de coupe avant et après un carrefour : la voiture quitte l'axe d'une rue et rejoint l'autre
 * sans mordre l'angle. `mouth` : là où la rue suivante se referme ; `m` : marge latérale disponible.
 */
function corner(a: RoadEdge, b: RoadEdge): [number, number] {
  const leg = (self: RoadEdge, other: RoadEdge): number => {
    const spec = ROAD_TYPES[self.type];
    const parked = Math.max(spec.parkingLeft, spec.parkingRight) * 0.5;
    const m = Math.max(DRIVER.narrowMargin, self.half - DRIVER.sideMargin - parked);
    const mouth = other.half + (self.sidewalk > 0 ? 0 : other.sidewalk);
    return (Math.sqrt(mouth) + Math.sqrt(m)) ** 2;
  };
  return [leg(a, b), leg(b, a)];
}
