import { BLOCKS, type BlockKind } from '../config/blocks';
import { CITY } from '../config/city';
import { GARDEN_ZONES, type Zone } from '../config/facades';
import type { LampKind } from '../config/furniture';
import type { GateId, HideoutId } from '../config/places';
import type { SurfaceId } from '../config/surfaces';
import { Rng } from '../core/rng';
import { RoadGraph } from './graph';
import { FacadeMesh, SurfaceMesh } from './mesh';
import { buildOutline, type Face, type Outline } from './outline';
import { contains, convexOverlap, type Hole } from './polygon';
import type { PropRange } from './propModels';
import type { ClosurePlace } from './closures';
import type { Claim, TargetPlace } from './targets';
import { terrainHeight } from './terrain';

export const SECTOR = 200;
/** Côté des carrés de petits reliefs : plus fin, ils ne s'affichent que de près. */
export const CELL = 100;

export interface Sector {
  /** Coin nord-ouest. */
  x: number;
  z: number;
  ground: SurfaceMesh;
  solid: SurfaceMesh;
  facade: FacadeMesh;
}

/** Petits reliefs et objets d'un carré de ville, affichés de près seulement. */
export interface Cell {
  x: number;
  z: number;
  mesh: SurfaceMesh;
}

/** Collider du décor, en données simples : la physique les crée au chargement. */
export type WallCollider =
  | { shape: 'box'; x: number; y: number; z: number; hx: number; hy: number; hz: number; yaw: number; low: boolean }
  | { shape: 'prism'; points: number[]; y0: number; y1: number }
  | { shape: 'cylinder'; x: number; y: number; z: number; radius: number; half: number; low: boolean }
  | { shape: 'limit'; ax: number; az: number; bx: number; bz: number; y: number };

export interface Lamp {
  x: number;
  y: number;
  z: number;
  /** Direction du bras, en plan. */
  dx: number;
  dz: number;
  kind: LampKind | 'wall';
  color: number;
  /** Hauteur de la source au-dessus de `y`. */
  height: number;
  radius: number;
  power: number;
}

export type PropKind =
  | 'tree' | 'treeSmall' | 'pine' | 'palm' | 'bush' | 'bench' | 'bin' | 'hydrant' | 'meter' | 'cone' | 'barrier' | 'crate' | 'pallet'
  | 'barrel' | 'table' | 'planter' | 'dumpster' | 'kiosk' | 'shelter' | 'mailbox' | 'cabinet' | 'signal' | 'sign' | 'stall' | 'spool' | 'pump'
  | 'bikeRack' | 'rock' | 'forest' | 'boat' | 'bollardQuay' | 'pipe' | 'umbrella' | 'lampStreet' | 'lampBoulevard' | 'lampPort' | 'lantern';

export interface PropPlacement {
  kind: PropKind;
  x: number;
  y: number;
  z: number;
  yaw: number;
  scale: number;
  tint: number;
}

/** Place de stationnement le long d'un trottoir. */
export interface ParkingSpot {
  x: number;
  y: number;
  z: number;
  yaw: number;
  edge: number;
  taken: boolean;
}

export interface Building {
  /** Emprise convexe, sens horaire vu du ciel. */
  footprint: number[];
  y0: number;
  y1: number;
  zone: Zone;
}

export interface SignBoard {
  /** Rang du texte dans la liste des enseignes. */
  text: number;
  x: number;
  y: number;
  z: number;
  /** Direction de lecture (de gauche à droite), en plan. */
  ux: number;
  uz: number;
  width: number;
  height: number;
  /** Enseigne perpendiculaire à la façade, lisible des deux côtés. */
  blade: boolean;
  /** Pictogramme au lieu d'un texte. */
  icon?: number;
  /** Objet qui porte le panneau : s'il casse, le panneau disparaît avec lui. */
  prop?: number;
}

/** Volume couvert (parking, hangar, planque) : la lumière du ciel n'y entre pas. */
export interface Interior {
  points: number[];
  ceiling: number;
  /** Éclairage intérieur permanent, de 0 à 1. */
  light: number;
}

export interface GroundPatch {
  vertices: number[];
  indices: number[];
}

/** Planque construite : entrée, garage, porte. */
export interface HideoutPlace {
  id: HideoutId;
  /** Milieu du seuil, au sol. */
  x: number;
  y: number;
  z: number;
  /** Direction d'entrée, en plan. */
  ix: number;
  iz: number;
  /** Centre du garage, où la voiture s'arrête. */
  cx: number;
  cz: number;
  edge: number;
  s: number;
}

/** Portail d'un raccourci privé : deux par allée. */
export interface GatePlace {
  id: GateId;
  x: number;
  y: number;
  z: number;
  yaw: number;
  width: number;
  edge: number;
  s: number;
}

export interface Signal {
  node: number;
  /** Sens de circulation arrêté par ce feu : arête et bout. */
  edge: number;
  atEnd: boolean;
  group: 0 | 1;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

/** Contexte partagé par les constructeurs de la ville. */
export class CityBuilder {
  readonly graph: RoadGraph;
  readonly outline: Outline;
  readonly rng: Rng;
  readonly sectors: Sector[] = [];
  readonly cells: Cell[] = [];
  readonly walls: WallCollider[] = [];
  readonly ground = new Map<SurfaceId, GroundPatch>();
  readonly lamps: Lamp[] = [];
  readonly props: PropPlacement[] = [];
  /** Plage de sommets de chaque objet, dans le même ordre que `props`. */
  readonly propRanges: PropRange[] = [];
  readonly spots: ParkingSpot[] = [];
  readonly buildings: Building[] = [];
  readonly signs: SignBoard[] = [];
  readonly interiors: Interior[] = [];
  /** Points lumineux rouges de signalisation (grues, pylônes, tour). */
  readonly beacons: number[] = [];
  /** Emprises réservées (planques, hangars, places) : ni bâtiment, ni mobilier. */
  readonly reserved: number[][] = [];
  /** Emprises à retirer des parcelles bâties : demi-plans, côtés d'abord. */
  readonly holes: Hole[] = [];
  readonly hideouts: HideoutPlace[] = [];
  readonly gates: GatePlace[] = [];
  /** Barrages à l'entrée des quartiers fermés. */
  readonly closures: ClosurePlace[] = [];
  /** Façades prises par les lieux de contrat, puis ces lieux une fois construits. */
  readonly claims: Claim[] = [];
  readonly targets: TargetPlace[] = [];
  readonly signals: Signal[] = [];
  readonly kinds: BlockKind[] = [];
  private readonly grid = new Map<number, Sector>();
  private readonly fine = new Map<number, Cell>();

  constructor(graph = new RoadGraph()) {
    this.graph = graph;
    this.outline = buildOutline(graph);
    this.rng = new Rng(CITY.seed);
    for (const f of this.outline.faces) this.kinds.push(this.kindOf(f));
  }

  private kindOf(f: Face): BlockKind {
    if (f.outer) return 'water';
    for (const b of BLOCKS) if (contains(f.curb.points, b.at[0], b.at[1])) return b.kind;
    return GARDEN_ZONES.has(zoneOf(f.x, f.z)) ? 'houses' : 'buildings';
  }

  sector(x: number, z: number): Sector {
    const ix = Math.floor(x / SECTOR);
    const iz = Math.floor(z / SECTOR);
    const key = ix * 1024 + iz;
    let s = this.grid.get(key);
    if (!s) {
      s = { x: ix * SECTOR, z: iz * SECTOR, ground: new SurfaceMesh(true), solid: new SurfaceMesh(), facade: new FacadeMesh() };
      this.grid.set(key, s);
      this.sectors.push(s);
    }
    return s;
  }

  /** Maillage des petits reliefs autour d'un point. */
  detail(x: number, z: number): SurfaceMesh {
    const ix = Math.floor(x / CELL);
    const iz = Math.floor(z / CELL);
    const key = ix * 1024 + iz;
    let c = this.fine.get(key);
    if (!c) {
      c = { x: ix * CELL, z: iz * CELL, mesh: new SurfaceMesh() };
      this.fine.set(key, c);
      this.cells.push(c);
    }
    return c.mesh;
  }

  /** Recopie les triangles ajoutés depuis `from` dans le collider de sol du revêtement. */
  drivable(mesh: SurfaceMesh, from: number, surface: SurfaceId): void {
    let patch = this.ground.get(surface);
    if (!patch) this.ground.set(surface, (patch = { vertices: [], indices: [] }));
    const map = new Map<number, number>();
    for (let i = from; i < mesh.indices.length; i++) {
      const v = mesh.indices[i];
      let w = map.get(v);
      if (w === undefined) {
        w = patch.vertices.length / 3;
        map.set(v, w);
        patch.vertices.push(mesh.positions[v * 3], mesh.positions[v * 3 + 1], mesh.positions[v * 3 + 2]);
      }
      patch.indices.push(w);
    }
  }

  wallBox(x: number, y: number, z: number, hx: number, hy: number, hz: number, yaw = 0, low = false): void {
    this.walls.push({ shape: 'box', x, y, z, hx, hy, hz, yaw, low });
  }

  /** Mur bas ou haut de (ax, az) à (bx, bz), avec son épaisseur centrée. */
  wallLine(ax: number, az: number, bx: number, bz: number, y: number, height: number, thickness: number, low: boolean): void {
    const dx = bx - ax;
    const dz = bz - az;
    const l = Math.hypot(dx, dz);
    if (l < 0.05) return;
    this.wallBox((ax + bx) / 2, y + height / 2, (az + bz) / 2, thickness / 2, height / 2, l / 2, Math.atan2(dx, dz), low);
  }

  /** Boîte de collision alignée sur les axes, de (x0, z0) à (x1, z1). */
  wallBlock(x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, low = false): void {
    this.wallBox((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, Math.abs(x1 - x0) / 2, (y1 - y0) / 2, Math.abs(z1 - z0) / 2, 0, low);
  }

  prop(kind: PropKind, x: number, z: number, yaw = 0, scale = 1, tint = 0xffffff, y = terrainHeight(x, z) + CITY.curb): void {
    this.props.push({ kind, x, y, z, yaw, scale, tint });
  }

  /** Vrai si un rectangle convexe empiète sur une zone réservée. */
  isReserved(points: readonly number[], margin = 0): boolean {
    return this.reserved.some((r) => convexOverlap(r, points, margin));
  }
}

export function zoneOf(x: number, z: number): Zone {
  if (x < -575 && z > -240) return 'val';
  if (x < -150 && z < -585) return 'hauts';
  if (x > -160 && z < Math.min(-505, -505 + (x - 210) * 0.25)) return 'faubourg';
  if (x > 210 && z < -505 + (x - 210) * 0.25) return 'faubourg';
  if (x < -118 && z < -215) return 'hill';
  if (x > 300 || (x > 210 && z < -215)) return z > 336 && x < 440 ? 'old' : 'port';
  if (z > 345 || (x < -470 && z > 230)) return 'coast';
  if (x < -118) return 'old';
  return 'business';
}
