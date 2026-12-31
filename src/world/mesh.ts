import { triangulate } from './polygon';

/** Couches de la texture des sols et des volumes. L'ordre est celui de la texture. */
export const LAYER = {
  plain: 0,
  asphalt: 1,
  cobble: 2,
  pavers: 3,
  concrete: 4,
  grass: 5,
  dirt: 6,
  sand: 7,
  planks: 8,
  tiles: 9,
  gravel: 10,
  corrugated: 11,
  stone: 12,
  hedge: 13,
  /** Couches sans texture, dessinées par le shader. */
  railing: 14,
  lattice: 15,
  fence: 16,
  glass: 17,
  /** Surface lumineuse la nuit (lampes, bandeaux). */
  light: 18,
  metal: 19,
  /** Surface lumineuse en permanence. */
  lamp: 20,
  paint: 21,
  /** Feuillage : texture de haie, balancée par le vent. */
  foliage: 22,
} as const;
export type LayerId = keyof typeof LAYER;

/** Marquage au sol d'un ruban de chaussée, lu par le shader. */
export const ROAD_KIND = { none: 0, boulevard: 1, street: 2, lane: 3, old: 4, tunnel: 5, dirt: 6, planks: 7 } as const;
export const CROSS_START = 16;
export const CROSS_END = 32;

/**
 * Maillage de surfaces : position, normale, coordonnées métriques, teinte et couche de matière.
 * Aucune dépendance au moteur de rendu.
 */
export class SurfaceMesh {
  readonly positions: number[] = [];
  readonly normals: number[] = [];
  readonly uvs: number[] = [];
  /** Rouge, vert, bleu (0 à 255), puis couche. */
  readonly tints: number[] = [];
  readonly indices: number[] = [];
  /** Feuillages détaillés, puis petits détails : seulement de près. */
  readonly lush: number[] = [];
  readonly fine: number[] = [];
  /** Feuillages simplifiés : de loin, et pour les ombres. */
  readonly coarse: number[] = [];
  /** Écart latéral, distance, longueur du ruban, type de marquage. Seulement pour les sols. */
  readonly roads: number[] | null;

  constructor(ground = false) {
    this.roads = ground ? [] : null;
  }

  get count(): number {
    return this.positions.length / 3;
  }

  /** Vide les listes, une fois recopiées pour la carte graphique : elles pèsent plus de 100 Mo pour toute la ville. */
  free(): void {
    for (const list of [this.positions, this.normals, this.uvs, this.tints, this.indices, this.lush, this.fine, this.coarse, this.roads]) if (list) list.length = 0;
  }

  vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, tint: number, layer: number): number {
    this.positions.push(x, y, z);
    this.normals.push(nx, ny, nz);
    this.uvs.push(u, v);
    this.tints.push((tint >> 16) & 255, (tint >> 8) & 255, tint & 255, layer);
    this.roads?.push(0, 0, 0, 0);
    return this.positions.length / 3 - 1;
  }

  road(index: number, d: number, s: number, length: number, kind: number): void {
    if (!this.roads) return;
    this.roads[index * 4] = d;
    this.roads[index * 4 + 1] = s;
    // Longueur au huitième de mètre : le shader la retrouve exactement malgré l'interpolation.
    this.roads[index * 4 + 2] = Math.round(length * 8) / 8;
    this.roads[index * 4 + 3] = kind;
  }

  triangle(a: number, b: number, c: number): void {
    this.indices.push(a, b, c);
  }

  /** Quatre sommets donnés dans le sens trigonométrique vu de l'extérieur. */
  quad(a: number, b: number, c: number, d: number): void {
    this.indices.push(a, b, c, a, c, d);
  }

  /** Range les triangles plus minces que `thin` (m) parmi les petits détails. */
  sift(thin: number): void {
    const all = this.indices.splice(0);
    for (let i = 0; i < all.length; i += 3) {
      const list = triangleHeight(this.positions, all[i], all[i + 1], all[i + 2]) < thin ? this.fine : this.indices;
      list.push(all[i], all[i + 1], all[i + 2]);
    }
  }

  /**
   * Quadrilatère plan. Les coins tournent dans le sens trigonométrique vu de l'extérieur.
   * `u0..u1` va de a vers b, `v0..v1` de a vers d.
   */
  face(
    ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number, dx: number, dy: number, dz: number,
    tint: number, layer: number, scale = 1,
  ): void {
    let nx = (by - ay) * (dz - az) - (bz - az) * (dy - ay);
    let ny = (bz - az) * (dx - ax) - (bx - ax) * (dz - az);
    let nz = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    const w = Math.hypot(bx - ax, by - ay, bz - az) * scale;
    const h = Math.hypot(dx - ax, dy - ay, dz - az) * scale;
    // Coordonnées ancrées dans le monde : deux faces voisines se raccordent.
    const horizontal = Math.abs(ny) > 0.7;
    const u0 = horizontal ? ax * scale : (Math.abs(nx) > Math.abs(nz) ? az : ax) * scale;
    const v0 = horizontal ? az * scale : ay * scale;
    this.quad(
      this.vertex(ax, ay, az, nx, ny, nz, u0, v0, tint, layer),
      this.vertex(bx, by, bz, nx, ny, nz, u0 + w, v0, tint, layer),
      this.vertex(cx, cy, cz, nx, ny, nz, u0 + w, v0 + h, tint, layer),
      this.vertex(dx, dy, dz, nx, ny, nz, u0, v0 + h, tint, layer),
    );
  }

  /** Mur vertical de (ax, az) à (bx, bz), vu depuis la droite de ce trajet. */
  wall(ax: number, az: number, bx: number, bz: number, y0a: number, y0b: number, y1a: number, y1b: number, tint: number, layer: number): void {
    const dx = bx - ax;
    const dz = bz - az;
    const l = Math.hypot(dx, dz);
    if (l < 0.001) return;
    // Normale vers la droite du trajet.
    const nx = -dz / l;
    const nz = dx / l;
    const u = Math.abs(nx) > Math.abs(nz) ? az : ax;
    const du = Math.abs(nx) > Math.abs(nz) ? Math.sign(dz || 1) : Math.sign(dx || 1);
    const a = this.vertex(ax, y0a, az, nx, 0, nz, u, y0a, tint, layer);
    const b = this.vertex(bx, y0b, bz, nx, 0, nz, u + l * du, y0b, tint, layer);
    const c = this.vertex(bx, y1b, bz, nx, 0, nz, u + l * du, y1b, tint, layer);
    const d = this.vertex(ax, y1a, az, nx, 0, nz, u, y1a, tint, layer);
    this.quad(a, b, c, d);
  }

  /** Boîte orientée : centre au sol, axe unitaire, demi-dimensions, hauteur. Le dessous est omis. */
  box(x: number, y: number, z: number, ux: number, uz: number, along: number, across: number, height: number, tint: number, layer: number, topTint = tint, topLayer = layer, bottom = false): void {
    const p = (a: number, b: number): [number, number] => [x + ux * a - uz * b, z + uz * a + ux * b];
    const c = [p(-along, -across), p(along, -across), p(along, across), p(-along, across)];
    for (let i = 0; i < 4; i++) {
      const [ax, az] = c[(i + 1) % 4];
      const [bx, bz] = c[i];
      this.wall(ax, az, bx, bz, y, y, y + height, y + height, tint, layer);
    }
    const [q0, q1, q2, q3] = c;
    const t = y + height;
    this.face(q3[0], t, q3[1], q2[0], t, q2[1], q1[0], t, q1[1], q0[0], t, q0[1], topTint, topLayer);
    if (bottom) this.face(q0[0], y, q0[1], q1[0], y, q1[1], q2[0], y, q2[1], q3[0], y, q3[1], tint, layer);
  }

  /** Polygone horizontal ou drapé. `height` donne l'altitude de chaque point. */
  polygon(points: readonly number[], height: (x: number, z: number) => number, normal: ((x: number, z: number) => readonly [number, number, number]) | null, tint: number, layer: number, scale = 1): number {
    const base = this.count;
    for (let i = 0; i < points.length; i += 2) {
      const x = points[i];
      const z = points[i + 1];
      const n = normal ? normal(x, z) : UP;
      this.vertex(x, height(x, z), z, n[0], n[1], n[2], x * scale, z * scale, tint, layer);
    }
    const tri = triangulate(points);
    for (let i = 0; i < tri.length; i += 3) this.orientedUp(base + tri[i], base + tri[i + 1], base + tri[i + 2]);
    return base;
  }

  /** Ajoute un triangle en le tournant vers le haut. */
  orientedUp(a: number, b: number, c: number): void {
    const p = this.positions;
    const k = (p[b * 3] - p[a * 3]) * (p[c * 3 + 2] - p[a * 3 + 2]) - (p[b * 3 + 2] - p[a * 3 + 2]) * (p[c * 3] - p[a * 3]);
    if (k > 0) this.indices.push(a, c, b);
    else this.indices.push(a, b, c);
  }

  /** Tube à section polygonale le long de points donnés en x, y, z. */
  tube(path: readonly number[], radius: number, sides: number, tint: number, layer: number, endRadius = radius, caps = false): void {
    const n = path.length / 3;
    const rings: number[][] = [];
    let px = 0;
    let py = 1;
    let pz = 0;
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1);
      const b = Math.min(n - 1, i + 1);
      let tx = path[b * 3] - path[a * 3];
      let ty = path[b * 3 + 1] - path[a * 3 + 1];
      let tz = path[b * 3 + 2] - path[a * 3 + 2];
      const tl = Math.hypot(tx, ty, tz) || 1;
      tx /= tl;
      ty /= tl;
      tz /= tl;
      if (i === 0) {
        if (Math.abs(ty) > 0.9) [px, py, pz] = [1, 0, 0];
      }
      // Vecteur transversal, transporté le long du trajet.
      const dot = px * tx + py * ty + pz * tz;
      px -= tx * dot;
      py -= ty * dot;
      pz -= tz * dot;
      const pl = Math.hypot(px, py, pz) || 1;
      px /= pl;
      py /= pl;
      pz /= pl;
      const qx = ty * pz - tz * py;
      const qy = tz * px - tx * pz;
      const qz = tx * py - ty * px;
      const r = radius + ((endRadius - radius) * i) / Math.max(1, n - 1);
      const ring: number[] = [];
      for (let k = 0; k <= sides; k++) {
        const an = (k / sides) * Math.PI * 2;
        const c = Math.cos(an);
        const s = Math.sin(an);
        const nx = px * c + qx * s;
        const ny = py * c + qy * s;
        const nz = pz * c + qz * s;
        ring.push(this.vertex(path[i * 3] + nx * r, path[i * 3 + 1] + ny * r, path[i * 3 + 2] + nz * r, nx, ny, nz, (k / sides) * r * 6.28, i, tint, layer));
      }
      rings.push(ring);
    }
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < sides; k++) this.quad(rings[i][k], rings[i][k + 1], rings[i + 1][k + 1], rings[i + 1][k]);
    if (caps) {
      for (const [ring, flip] of [[rings[0], true], [rings[n - 1], false]] as const) {
        for (let k = 1; k < sides - 1; k++) {
          if (flip) this.triangle(ring[0], ring[k + 1], ring[k]);
          else this.triangle(ring[0], ring[k], ring[k + 1]);
        }
      }
    }
  }
}

const UP: readonly [number, number, number] = [0, 1, 0];

/** Plus petite hauteur d'un triangle : sa minceur, en mètres. */
export function triangleHeight(p: readonly number[], a: number, b: number, c: number): number {
  const [ax, ay, az] = [p[a * 3], p[a * 3 + 1], p[a * 3 + 2]];
  const [ux, uy, uz] = [p[b * 3] - ax, p[b * 3 + 1] - ay, p[b * 3 + 2] - az];
  const [vx, vy, vz] = [p[c * 3] - ax, p[c * 3 + 1] - ay, p[c * 3 + 2] - az];
  const area = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
  const longest = Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz), Math.hypot(vx - ux, vy - uy, vz - uz));
  return longest > 0 ? area / longest : 0;
}

/**
 * Façades : les coordonnées comptent les travées et les étages. Le shader choisit la fenêtre,
 * l'allume la nuit et varie les vitres.
 */
export class FacadeMesh {
  readonly positions: number[] = [];
  readonly normals: number[] = [];
  /** Travée, étage. */
  readonly uvs: number[] = [];
  /** Teinte du mur (0 à 255), puis couche du module. */
  readonly tints: number[] = [];
  /** Nombre de variantes, graine, part de fenêtres éclairées, éclat des vitres (0 à 255). */
  readonly infos: number[] = [];
  readonly indices: number[] = [];

  get count(): number {
    return this.positions.length / 3;
  }

  /** Vide les listes, une fois recopiées pour la carte graphique. */
  free(): void {
    for (const list of [this.positions, this.normals, this.uvs, this.tints, this.infos, this.indices]) list.length = 0;
  }

  /** Pan de mur de (ax, az) à (bx, bz), vu depuis la droite de ce trajet. */
  wall(
    ax: number, az: number, bx: number, bz: number, y0: number, y1: number,
    columns: number, rows: number, row0: number,
    tint: number, layer: number, variants: number, seed: number, lit: number, gloss: number,
  ): void {
    const dx = bx - ax;
    const dz = bz - az;
    const l = Math.hypot(dx, dz);
    if (l < 0.01 || y1 - y0 < 0.01) return;
    const nx = -dz / l;
    const nz = dx / l;
    const base = this.count;
    const put = (x: number, y: number, z: number, u: number, v: number): void => {
      this.positions.push(x, y, z);
      this.normals.push(nx, 0, nz);
      this.uvs.push(u, v);
      this.tints.push((tint >> 16) & 255, (tint >> 8) & 255, tint & 255, layer);
      this.infos.push(variants, seed & 255, Math.round(lit * 255), Math.round(gloss * 255));
    };
    // Vu de l'extérieur, a est à gauche et b à droite.
    put(ax, y0, az, 0, row0);
    put(bx, y0, bz, columns, row0);
    put(bx, y1, bz, columns, row0 + rows);
    put(ax, y1, az, 0, row0 + rows);
    this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
}
