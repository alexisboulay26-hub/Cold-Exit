import type { CarDesign, CarDims, Profile } from '../../config/carShapes';
import { clamp, clamp01, lerp, smoothstep } from '../../core/math';

/** Finesse d'une carrosserie : 0 trafic, 1 intermédiaire, 2 voiture du joueur et police. */
export type Detail = 0 | 1 | 2;

/** Colonne du contour : un point vu de dessus, sa normale et sa position le long du contour. */
export interface Column {
  x: number;
  z: number;
  nx: number;
  nz: number;
  /** Distance au centre de la face avant, le long du contour (m). */
  s: number;
  bottom: number;
  top: number;
  /** Hauteur du passage de roue au-dessus de cette colonne, 0 s'il n'y en a pas. */
  arch: number;
  front: number;
  rear: number;
}

export interface SurfacePoint {
  x: number;
  y: number;
  z: number;
  nx: number;
  nz: number;
}

/** Colonne de la partie vitrée : pied et haut. */
export interface CabinColumn {
  bx: number;
  by: number;
  bz: number;
  tx: number;
  ty: number;
  tz: number;
  /** Normale moyenne, vue de dessus. */
  nx: number;
  nz: number;
  s: number;
}

const sample = (p: Profile, f: number): number => {
  if (f <= p[0][0]) return p[0][1];
  for (let i = 1; i < p.length; i++) {
    if (f <= p[i][0]) return lerp(p[i - 1][1], p[i][1], (f - p[i - 1][0]) / (p[i][0] - p[i - 1][0]));
  }
  return p[p.length - 1][1];
};

const BLEND = 0.1;

/**
 * Peau d'une voiture, sous forme de fonctions : la moitié gauche (x > 0) est décrite, l'autre est son
 * miroir. Le maillage, les feux et la peinture lisent tous la même définition, donc ils coïncident.
 */
export class BodySurface {
  readonly dims: CarDims;
  readonly design: CarDesign;
  readonly columns: Column[] = [];
  readonly cabin: CabinColumn[] = [];
  /** Longueur du demi-contour (m). */
  readonly half: number;
  readonly halfWidth: number;
  readonly zFront: number;
  readonly zRear: number;
  readonly archRadius: number;
  readonly cabinHalf: number;
  /** Hauteur développée des vitres, du pied au toit. */
  readonly cabinHeight: number;
  private readonly topHalfWidth: number;

  constructor(dims: CarDims, design: CarDesign, detail: Detail) {
    this.dims = dims;
    this.design = design;
    const sh = design.shape;
    this.halfWidth = dims.width / 2;
    this.zFront = dims.wheelbase / 2 + dims.frontOverhang;
    this.zRear = this.zFront - dims.length;
    this.archRadius = dims.wheelRadius + sh.archGap;
    this.topHalfWidth = this.halfWidth * 0.93;
    this.buildContour(detail);
    this.half = this.columns[this.columns.length - 1].s;
    this.buildCabin(detail);
    this.cabinHalf = this.cabin[this.cabin.length - 1].s;
    const mid = this.cabin[Math.floor(this.cabin.length / 2)];
    this.cabinHeight = Math.hypot(mid.tx - mid.bx, mid.ty - mid.by, mid.tz - mid.bz);
  }

  // --- lignes caractéristiques ------------------------------------------------

  /** Hauteur de la ligne d'épaule à la position z. */
  topLine(z: number): number {
    const s = this.design.shape;
    if (z >= s.cowlZ) return s.cowlY + (s.noseY - s.cowlY) * Math.pow(clamp01((z - s.cowlZ) / (this.zFront - s.cowlZ)), 1.7);
    if (z >= s.deckZ) return lerp(s.beltY, s.cowlY, (z - s.deckZ) / (s.cowlZ - s.deckZ));
    return lerp(s.beltY, s.tailY, clamp01((s.deckZ - z) / Math.max(0.05, s.deckZ - this.zRear)));
  }

  /** Dessus de la carrosserie (capot, auvent, coffre), légèrement bombé. */
  deckHeight(x: number, z: number): number {
    const u = Math.min(1, Math.abs(x) / this.topHalfWidth);
    return this.topLine(z) + this.design.shape.crown * (1 - u * u);
  }

  /** Dessus du toit. */
  roofHeight(x: number, z: number): number {
    const s = this.design.shape;
    const t = clamp((s.headerZ - z) / (s.headerZ - s.roofEndZ), -0.2, 1.1);
    const u = Math.abs(x) / this.halfWidth;
    return this.dims.height - 0.035 * u * u - s.roofDrop * t * t - 0.02 * (1 - clamp01(t * 4)) ** 2;
  }

  private sideWidth(z: number): number {
    const s = this.design.shape;
    const f = clamp01((z - (this.zFront - 1.05)) / 1.05);
    const r = clamp01((this.zRear + 0.95 - z) / 0.95);
    return this.halfWidth - s.taperF * f * f - s.taperR * r * r;
  }

  private archAt(z: number): number {
    const yc = this.dims.wheelRadius;
    const dz = Math.min(Math.abs(z - this.dims.wheelbase / 2), Math.abs(z + this.dims.wheelbase / 2));
    const r = this.archRadius;
    if (dz >= r) return 0;
    const y = yc + Math.sqrt(r * r - dz * dz);
    return y > this.design.shape.sill ? y : 0;
  }

  // --- contour ----------------------------------------------------------------

  private buildContour(detail: Detail): void {
    const s = this.design.shape;
    const pts: { x: number; z: number; side: boolean }[] = [];
    const cornerPts = detail === 2 ? [0.18, 0.36, 0.54, 0.72, 0.88] : detail === 1 ? [0.3, 0.65] : [0.5];
    const facePts = detail === 2 ? [0, 0.22, 0.44, 0.64, 0.82, 1] : detail === 1 ? [0, 0.5, 1] : [0, 1];

    const zfs = this.zFront - s.bowF - s.cornerF * 1.05;
    const xf = this.sideWidth(zfs);
    const flatF = xf - s.cornerF;
    for (const t of facePts) pts.push({ x: flatF * t, z: this.zFront - s.bowF * t * t, side: false });
    for (const t of cornerPts) {
      const a = (1 - t) * (1 - t);
      const b = 2 * t * (1 - t);
      const c = t * t;
      pts.push({
        x: a * flatF + (b + c) * xf,
        z: a * (this.zFront - s.bowF) + b * (this.zFront - s.bowF * 1.35) + c * zfs,
        side: false,
      });
    }

    const zrs = this.zRear + s.bowR + s.cornerR * 1.05;
    // Flanc : les passages de roue sont échantillonnés en angle, le reste régulièrement.
    const zs = new Set<number>();
    const arc = detail === 2 ? 13 : detail === 1 ? 8 : 5;
    const start = Math.asin(clamp((this.dims.wheelRadius - s.sill) / this.archRadius, -0.9, 0.9));
    const arches: [number, number][] = [];
    for (const sign of [1, -1]) {
      const zc = (sign * this.dims.wheelbase) / 2;
      const span = Math.cos(start) * this.archRadius;
      arches.push([zc - span, zc + span]);
      for (let i = 0; i <= arc; i++) {
        const a = -start + ((Math.PI + 2 * start) * i) / arc;
        const z = zc + Math.cos(a) * this.archRadius;
        if (z < zfs && z > zrs) zs.add(z);
      }
    }
    const step = detail === 2 ? 0.22 : detail === 1 ? 0.45 : 1.1;
    const n = Math.max(2, Math.round((zfs - zrs) / step));
    for (let i = 0; i <= n; i++) {
      const z = lerp(zfs, zrs, i / n);
      const nearArch = arches.some(([a, b]) => z > a - 0.05 && z < b + 0.05);
      if (i === 0 || i === n || !nearArch) zs.add(z);
    }
    for (const z of [...zs].sort((a, b) => b - a)) pts.push({ x: this.sideWidth(z), z, side: true });

    const xr = this.sideWidth(zrs);
    const flatR = xr - s.cornerR;
    for (const t of [...cornerPts].reverse()) {
      const a = (1 - t) * (1 - t);
      const b = 2 * t * (1 - t);
      const c = t * t;
      pts.push({
        x: a * flatR + (b + c) * xr,
        z: a * (this.zRear + s.bowR) + b * (this.zRear + s.bowR * 1.35) + c * zrs,
        side: false,
      });
    }
    for (const t of [...facePts].reverse()) pts.push({ x: flatR * t, z: this.zRear + s.bowR * t * t, side: false });

    let along = 0;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(pts.length - 1, i + 1)];
      // Normale : perpendiculaire à la corde des voisins. Sur l'axe, la face est droite.
      let nx = a.z - b.z;
      let nz = b.x - a.x;
      if (i === 0) [nx, nz] = [0, 1];
      if (i === pts.length - 1) [nx, nz] = [0, -1];
      const l = Math.hypot(nx, nz) || 1;
      nx /= l;
      nz /= l;
      if (i > 0) along += Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z);
      const front = Math.max(0, nz) ** 1.5;
      const rear = Math.max(0, -nz) ** 1.5;
      const lip = s.sill * (1 - front - rear) + s.frontLip * front + s.rearLip * rear;
      const inset = this.insetAt(1, front, rear);
      const top = this.deckHeight(p.x - nx * inset, p.z - nz * inset);
      this.columns.push({ x: p.x, z: p.z, nx, nz, s: along, bottom: lip, top, arch: p.side ? this.archAt(p.z) : 0, front, rear });
    }
  }

  private insetAt(f: number, front: number, rear: number): number {
    const s = this.design.shape;
    return (1 - front - rear) * sample(s.side, f) + front * sample(s.front, f) + rear * sample(s.rear, f);
  }

  /** Point de la peau sur une colonne, à la hauteur y. */
  pointOn(c: Column, y: number, out: SurfacePoint, outset = 0): SurfacePoint {
    const f = clamp01((y - c.bottom) / (c.top - c.bottom));
    let d = outset - this.insetAt(f, c.front, c.rear);
    const side = 1 - c.front - c.rear;
    if (side > 0.5) {
      const dz = Math.min(Math.abs(c.z - this.dims.wheelbase / 2), Math.abs(c.z + this.dims.wheelbase / 2));
      const r = Math.hypot(dz, y - this.dims.wheelRadius);
      d += this.design.shape.flare * side * smoothstep(this.archRadius + BLEND, this.archRadius, r);
    }
    out.x = c.x + c.nx * d;
    out.y = y;
    out.z = c.z + c.nz * d;
    out.nx = c.nx;
    out.nz = c.nz;
    return out;
  }

  /** Point de la peau à la distance `s` du centre avant, à la hauteur y. */
  pointAt(s: number, y: number, out: SurfacePoint, outset = 0): SurfacePoint {
    const cols = this.columns;
    let i = 1;
    while (i < cols.length - 1 && cols[i].s < s) i++;
    const a = cols[i - 1];
    const b = cols[i];
    const t = clamp01((s - a.s) / (b.s - a.s || 1));
    this.pointOn(a, y, out, outset);
    const { x, z, nx, nz } = out;
    this.pointOn(b, y, out, outset);
    out.x = lerp(x, out.x, t);
    out.z = lerp(z, out.z, t);
    out.nx = lerp(nx, out.nx, t);
    out.nz = lerp(nz, out.nz, t);
    return out;
  }

  /** Position `s` d'un point du flanc situé à l'abscisse z. */
  sAtZ(z: number): number {
    const cols = this.columns;
    for (let i = 1; i < cols.length; i++) {
      if (cols[i].z <= z && cols[i - 1].z >= z) {
        const t = (cols[i - 1].z - z) / (cols[i - 1].z - cols[i].z || 1);
        return lerp(cols[i - 1].s, cols[i].s, t);
      }
    }
    return z > 0 ? 0 : this.half;
  }

  // --- partie vitrée ------------------------------------------------------------

  private buildCabin(detail: Detail): void {
    const s = this.design.shape;
    const hw = this.sideWidth(0) - sample(s.side, 1) - s.shoulderInset + 0.03;
    const face = detail === 2 ? [0, 0.3, 0.6, 0.85, 1] : detail === 1 ? [0, 0.55, 1] : [0, 1];
    const corner = detail === 2 ? [0.25, 0.5, 0.75] : detail === 1 ? [0.5] : [];
    const sideN = detail === 2 ? 8 : detail === 1 ? 4 : 2;

    const contour = (zF: number, zR: number, w: number, cF: number, bF: number, cR: number, bR: number): [number, number][] => {
      const pts: [number, number][] = [];
      for (const t of face) pts.push([(w - cF) * t, zF + bF * (1 - t * t)]);
      for (const t of corner) {
        const c = t * t;
        const b = 2 * t * (1 - t);
        pts.push([(w - cF) * (1 - t) * (1 - t) + w * (b + c), zF * ((1 - t) * (1 - t) + b) + (zF - cF * 1.2) * c]);
      }
      for (let i = 0; i <= sideN; i++) pts.push([w, lerp(zF - cF * 1.2, zR + cR * 1.2, i / sideN)]);
      for (const t of [...corner].reverse()) {
        const c = t * t;
        const b = 2 * t * (1 - t);
        pts.push([(w - cR) * (1 - t) * (1 - t) + w * (b + c), zR * ((1 - t) * (1 - t) + b) + (zR + cR * 1.2) * c]);
      }
      for (const t of [...face].reverse()) pts.push([(w - cR) * t, zR - bR * (1 - t * t)]);
      return pts;
    };

    const base = contour(s.cowlZ, s.deckZ, hw, 0.09, 0.13, 0.09, 0.07);
    const top = contour(s.headerZ, s.roofEndZ, hw - s.tumble, 0.13, 0.07, 0.13, 0.05);
    let along = 0;
    let px = 0;
    let pz = 0;
    for (let i = 0; i < base.length; i++) {
      const [bx, bz] = base[i];
      const [tx, tz] = top[i];
      const mx = (bx + tx) / 2;
      const mz = (bz + tz) / 2;
      if (i > 0) along += Math.hypot(mx - px, mz - pz);
      px = mx;
      pz = mz;
      const a = Math.max(0, i - 1);
      const b = Math.min(base.length - 1, i + 1);
      let nx = base[a][1] + top[a][1] - base[b][1] - top[b][1];
      let nz = base[b][0] + top[b][0] - base[a][0] - top[a][0];
      if (i === 0) [nx, nz] = [0, 1];
      if (i === base.length - 1) [nx, nz] = [0, -1];
      const l = Math.hypot(nx, nz) || 1;
      this.cabin.push({
        bx, by: this.deckHeight(bx, bz) - 0.03, bz,
        tx, ty: this.roofHeight(tx, tz) - 0.034, tz,
        nx: nx / l, nz: nz / l, s: along,
      });
    }
  }

  /** Position `s` le long de la partie vitrée pour un z donné, à mi-hauteur. */
  cabinSAtZ(z: number): number {
    const c = this.cabin;
    for (let i = 1; i < c.length; i++) {
      const za = (c[i - 1].bz + c[i - 1].tz) / 2;
      const zb = (c[i].bz + c[i].tz) / 2;
      if (zb <= z && za >= z) return lerp(c[i - 1].s, c[i].s, (za - z) / (za - zb || 1));
    }
    return z > 0 ? 0 : this.cabinHalf;
  }

  /** Début et fin du flanc vitré le long du contour : hors montants avant et arrière. */
  cabinSideRange(): [number, number] {
    let a = 0;
    let b = 0;
    for (const c of this.cabin) {
      if (c.nx > 0.93) {
        if (a === 0) a = c.s;
        b = c.s;
      }
    }
    return [a, b];
  }

  /** Demi-largeur du pare-brise et de la lunette, mesurée le long du contour. */
  cabinFaceWidth(rear: boolean): number {
    const list = rear ? [...this.cabin].reverse() : this.cabin;
    let last = 0;
    for (const c of list) {
      if (Math.abs(c.nz) < 0.75) break;
      last = rear ? this.cabinHalf - c.s : c.s;
    }
    return last;
  }
}
