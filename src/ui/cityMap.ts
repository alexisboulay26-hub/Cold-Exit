import type { BlockKind } from '../config/blocks';
import { CITY } from '../config/city';
import type { City } from '../world/city';
import type { RoadEdge } from '../world/graph';

/** Teintes du plan : sombre, routes claires, lisible en petit. */
export const MAP_COLORS = {
  sea: '#10262e',
  land: '#20282c',
  park: '#26352a',
  building: '#333d43',
  walk: '#2b3439',
  road: '#8b979c',
  boulevard: '#c4b389',
  old: '#9c8568',
  shortcut: '#5f9aa2',
  dirt: '#7d7464',
  /** Quartier fermé : rues éteintes, îlots voilés, barrages. */
  closed: '#3c474d',
  veil: 'rgba(14, 24, 29, 0.66)',
  barrier: '#e2574a',
} as const;

/** Îlots dessinés en vert. */
const GREEN: ReadonlySet<BlockKind> = new Set<BlockKind>(['park', 'meadow', 'field', 'vineyard', 'mill', 'observatory']);

const ROAD_COLOR: Partial<Record<RoadEdge['type'], string>> = {
  boulevard: MAP_COLORS.boulevard,
  bridge: MAP_COLORS.boulevard,
  old: MAP_COLORS.old,
  alley: MAP_COLORS.shortcut,
  path: MAP_COLORS.shortcut,
};

/** Plan de la ville dessiné une fois, puis réutilisé par la mini-carte et les écrans. */
export class CityMap {
  readonly canvas = document.createElement('canvas');
  /** Pixels par mètre. */
  readonly scale: number;
  readonly city: City;

  constructor(city: City, scale: number) {
    this.city = city;
    this.scale = scale;
    const b = CITY.bounds;
    this.canvas.width = Math.round((b.maxX - b.minX) * scale);
    this.canvas.height = Math.round((b.maxZ - b.minZ) * scale);
    // La carte graphique a lâché : ce dessin est effacé avec le reste.
    this.canvas.addEventListener('contextrestored', () => this.refresh());
    this.refresh();
  }

  /** Redessine le plan entier : un quartier vient d'ouvrir. */
  refresh(): void {
    const c = this.canvas.getContext('2d');
    if (c) this.paint(c, this.scale, CITY.bounds.minX, CITY.bounds.minZ);
  }

  px(x: number): number {
    return (x - CITY.bounds.minX) * this.scale;
  }

  py(z: number): number {
    return (z - CITY.bounds.minZ) * this.scale;
  }

  /** Trace l'axe d'une rue dans un contexte déjà placé en mètres ou en pixels. */
  static trace(c: CanvasRenderingContext2D, e: RoadEdge, fx: (x: number) => number, fy: (z: number) => number): void {
    c.moveTo(fx(e.xs[0]), fy(e.zs[0]));
    for (let i = 1; i < e.xs.length; i++) c.lineTo(fx(e.xs[i]), fy(e.zs[i]));
  }

  /** Dessine le plan à une échelle donnée (pixels par mètre), le point (x, z) dans le coin haut gauche. */
  paint(c: CanvasRenderingContext2D, scale: number, x0: number, z0: number): void {
    const { city } = this;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = MAP_COLORS.sea;
    c.fillRect(0, 0, c.canvas.width, c.canvas.height);
    c.setTransform(scale, 0, 0, scale, -x0 * scale, -z0 * scale);
    c.lineJoin = c.lineCap = 'round';
    const line = (e: RoadEdge, width: number, color: string): void => {
      c.strokeStyle = color;
      c.lineWidth = width;
      c.beginPath();
      CityMap.trace(c, e, (x) => x, (z) => z);
      c.stroke();
    };
    const roads = city.graph.edges.filter((e) => e.type !== 'seam');
    // Coteau et plage au-delà des rues du bord.
    for (const e of roads) if (e.border === 'hill') line(e, (e.half + 46) * 2, MAP_COLORS.park);
    for (const e of roads) if (e.border === 'beach') line(e, (e.half + 20) * 2, '#4a4636');
    city.outline.faces.forEach((f, i) => {
      if (f.outer || city.kinds[i] === 'water') return;
      c.fillStyle = GREEN.has(city.kinds[i]) ? MAP_COLORS.park : MAP_COLORS.land;
      const p = f.curb.points;
      c.beginPath();
      for (let j = 0; j < p.length; j += 2) c.lineTo(p[j], p[j + 1]);
      c.closePath();
      c.fill();
    });
    for (const e of roads) if (e.type !== 'tunnel') line(e, (e.half + e.sidewalk) * 2, MAP_COLORS.walk);
    c.fillStyle = MAP_COLORS.building;
    for (const h of city.buildings) {
      if (h.y1 - h.y0 < 2.5) continue;
      c.beginPath();
      for (let j = 0; j < h.footprint.length; j += 2) c.lineTo(h.footprint[j], h.footprint[j + 1]);
      c.closePath();
      c.fill();
    }
    c.fillStyle = MAP_COLORS.veil;
    for (const f of city.outline.faces) {
      if (f.outer || !f.sides.some((s) => s.edge.closed)) continue;
      const p = f.curb.points;
      c.beginPath();
      for (let j = 0; j < p.length; j += 2) c.lineTo(p[j], p[j + 1]);
      c.closePath();
      c.fill();
    }
    c.setLineDash([7, 6]);
    for (const e of roads) if (e.type === 'tunnel') line(e, e.half * 1.7, '#6b7478');
    c.setLineDash([]);
    // Les petites voies d'abord, les grandes par-dessus.
    for (const e of [...roads].sort((p, q) => p.half - q.half)) {
      if (e.type === 'tunnel') continue;
      const color = e.closed ? MAP_COLORS.closed : e.surface === 'dirt' ? MAP_COLORS.dirt : (ROAD_COLOR[e.type] ?? MAP_COLORS.road);
      line(e, Math.max(3.4, e.half * 1.7), color);
    }
    c.strokeStyle = MAP_COLORS.barrier;
    c.lineWidth = 5;
    c.lineCap = 'butt';
    for (const o of city.closures) {
      if (!city.graph.edges[o.edge].closed) continue;
      const [ux, uz] = [Math.cos(o.yaw) * (o.half + 1), -Math.sin(o.yaw) * (o.half + 1)];
      c.beginPath();
      c.moveTo(o.x - ux, o.z - uz);
      c.lineTo(o.x + ux, o.z + uz);
      c.stroke();
    }
    c.setTransform(1, 0, 0, 1, 0, 0);
  }
}
