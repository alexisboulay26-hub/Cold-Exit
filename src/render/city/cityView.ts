import { BufferAttribute, BufferGeometry, Group, Mesh, type Material, type MeshStandardMaterial, type Texture } from 'three';
import { STREAM } from '../../config/display';
import type { QualitySpec } from '../../config/quality';
import { smoothstep } from '../../core/math';
import { CELL, SECTOR } from '../../world/build';
import type { City } from '../../world/city';
import { roadPoint } from '../../world/graph';
import { terrainHeight } from '../../world/terrain';
import { triangleHeight, type FacadeMesh, type SurfaceMesh } from '../../world/mesh';
import { castNearShadow, makeShadowMaterial, onlyShadow } from '../shadows';
import { shared } from '../shared';
import { makeCityMaps, type CityMaps } from './cityMaps';
import { makeFacadeMaterial } from './facadeMaterial';
import { makeFacadeTextures } from './facadeTexture';
import { Halos } from './halos';
import { makeHorizon } from './horizon';
import { makeLighthouseBeam } from './lighthouse';
import { makeSigns } from './signs';
import { cityUniforms, makeGroundMaterial, makeSolidMaterial } from './surfaceMaterial';
import { makeSurfaceTexture } from './surfaceTexture';
import { makeWater } from './water';

function index(count: number, indices: readonly number[]): BufferAttribute {
  return new BufferAttribute(count > 65535 ? new Uint32Array(indices) : new Uint16Array(indices), 1);
}

/**
 * Portions du tampon d'indices d'un maillage du décor. L'ordre des triangles est : feuillages
 * détaillés, petits détails, base, feuillages simplifiés. Changer de finesse ne coûte donc rien.
 */
interface Spans {
  near: [number, number];
  far: [number, number];
  /** Ce qui porte une ombre aux abords du joueur : tout sauf les arbres, traités avec les bâtiments. */
  shadow: [number, number];
}

function spans(m: SurfaceMesh): Spans {
  const [lush, fine, base, coarse] = [m.lush, m.fine, m.indices, m.coarse].map((l) => l.length);
  return { near: [0, lush + fine + base], far: [lush + fine, base + coarse], shadow: [lush, fine + base] };
}

/** Normales sur trois octets : quatre fois moins de mémoire, sans différence visible. */
function normals(source: readonly number[]): BufferAttribute {
  const n = source.length / 3;
  const out = new Int8Array(n * 4);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) out[i * 4 + k] = Math.round(source[i * 3 + k] * 127);
  return new BufferAttribute(out, 4, true);
}

export function surfaceGeometry(m: SurfaceMesh): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(m.positions), 3));
  g.setAttribute('normal', normals(m.normals));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(m.uvs), 2));
  g.setAttribute('tint', new BufferAttribute(new Uint8Array(m.tints), 4));
  if (m.roads) g.setAttribute('road', new BufferAttribute(new Float32Array(m.roads), 4));
  g.setIndex(index(m.count, [...m.lush, ...m.fine, ...m.indices, ...m.coarse]));
  g.setDrawRange(...spans(m).near);
  return g;
}

/** Sommets et triangles d'une forme d'ombre. */
interface ShadowShape {
  positions: number[];
  indices: number[];
  /** Nouveau numéro de chaque sommet repris, par maillage d'origine. */
  map: Map<number, number>;
}

/**
 * Formes d'ombre de la ville, par carré de `CELL` mètres : façades, toits et arbres simplifiés, sans
 * aucun petit relief. Les arbres loin des routes n'y sont pas : personne ne voit leur ombre.
 */
class ShadowShapes {
  private readonly shapes = new Map<number, ShadowShape>();
  private readonly roads = new Map<number, boolean>();
  private readonly point = roadPoint();
  private readonly city: City;

  constructor(city: City) {
    this.city = city;
  }

  private static key(x: number, z: number): number {
    return Math.floor(x / CELL) * 4096 + Math.floor(z / CELL);
  }

  private besideRoad(x: number, z: number): boolean {
    const key = Math.floor(x / 8) * 65536 + Math.floor(z / 8);
    let near = this.roads.get(key);
    if (near === undefined) this.roads.set(key, (near = this.city.graph.nearest(x, terrainHeight(x, z), z, this.point).distance < TREE_SHADOW));
    return near;
  }

  add(from: readonly number[], list: readonly number[], trees: boolean): void {
    for (const s of this.shapes.values()) s.map.clear();
    for (let i = 0; i < list.length; i += 3) {
      const [a, b, c] = [list[i], list[i + 1], list[i + 2]];
      if (triangleHeight(from, a, b, c) < SHADOW_THIN) continue;
      const x = (from[a * 3] + from[b * 3] + from[c * 3]) / 3;
      const z = (from[a * 3 + 2] + from[b * 3 + 2] + from[c * 3 + 2]) / 3;
      if (trees && !this.besideRoad(x, z)) continue;
      const key = ShadowShapes.key(x, z);
      let shape = this.shapes.get(key);
      if (!shape) this.shapes.set(key, (shape = { positions: [], indices: [], map: new Map() }));
      for (const v of [a, b, c]) {
        let w = shape.map.get(v);
        if (w === undefined) {
          w = shape.positions.length / 3;
          shape.map.set(v, w);
          shape.positions.push(from[v * 3], from[v * 3 + 1], from[v * 3 + 2]);
        }
        shape.indices.push(w);
      }
    }
  }

  /** Coin nord-ouest et géométrie de chaque carré. */
  *build(): Generator<[number, number, BufferGeometry]> {
    for (const [key, s] of this.shapes) {
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array(s.positions), 3));
      g.setIndex(index(s.positions.length / 3, s.indices));
      const ix = Math.round(key / 4096);
      yield [ix * CELL, (key - ix * 4096) * CELL, g];
    }
  }
}

export function facadeGeometry(m: FacadeMesh): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(m.positions), 3));
  g.setAttribute('normal', normals(m.normals));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(m.uvs), 2));
  g.setAttribute('tint', new BufferAttribute(new Uint8Array(m.tints), 4));
  g.setAttribute('info', new BufferAttribute(new Uint8Array(m.infos), 4));
  g.setIndex(index(m.count, m.indices));
  return g;
}

/** Carré de ville affiché ou masqué d'un bloc. */
interface Tile {
  x: number;
  z: number;
  half: number;
  /** Petits reliefs : portée réduite. */
  near: boolean;
  meshes: Mesh[];
  /** Maillage à deux finesses, et ses portions. */
  detailed: Mesh | null;
  spans: Spans | null;
  /** Distance au dernier tri (m). */
  distance: number;
  /** Déjà dans la mémoire de la carte graphique. */
  sent: boolean;
}

/**
 * Ordre de dessin : façades, volumes, puis sol. Ce qui cache passe d'abord, et les pixels cachés ne sont pas
 * calculés. Le ciel, lui, vient en dernier.
 */
const ORDER = { facade: 1, solid: 2, ground: 3 } as const;
/** Déplacement de la caméra à partir duquel les secteurs sont triés de nouveau (m). */
const SORT_EVERY = 1.5;
/** Puissance des lampadaires en pleine nuit. */
const LAMP_POWER = 3.1;
/** Un relief plus mince que cela ne porte pas d'ombre visible (m). */
const SHADOW_THIN = 0.3;
/** Un arbre plus éloigné de la route n'y porte pas d'ombre (m). */
const TREE_SHADOW = 26;

/**
 * Affichage de la ville : un maillage par secteur et par matière, une nappe d'eau, un horizon,
 * les enseignes et les halos. Tout est construit une fois, puis masqué ou montré. La carte graphique, elle,
 * ne garde que les environs : un carré lui est envoyé avant d'être visible, et lui est repris une fois loin.
 */
export class CityView {
  readonly group = new Group();
  private readonly tiles: Tile[] = [];
  private readonly materials: Material[] = [];
  private readonly maps: CityMaps;
  private readonly halos: Halos;
  private readonly signs: Mesh<BufferGeometry, MeshStandardMaterial>;
  private readonly meshes = new Map<SurfaceMesh, Mesh>();
  /** Positions d'origine des objets cassés, pour les remettre en place. */
  private readonly hidden = new Map<number, Float32Array>();
  private readonly boards = new Map<number, { index: number; saved: Float32Array | null }>();
  private readonly lampOf = new Map<number, number>();
  private readonly city: City;
  /** Textures vues de biais : leur netteté suit la qualité. */
  private readonly slanted: readonly Texture[];
  /** Matière des volumes, partagée avec les objets mobiles du décor. */
  readonly solid: MeshStandardMaterial;
  /** La même, pour les objets dessinés en lot : deux programmes distincts, donc deux matières. */
  readonly solidMany = makeSolidMaterial();
  viewDistance = 700;
  propDistance = 190;
  private detailDistance = 60;
  /** Carrés à envoyer d'avance, le plus proche en dernier. */
  private queue: Tile[] = [];
  /** Endroit du dernier tri des secteurs. */
  private sortedX = Infinity;
  private sortedZ = Infinity;

  constructor(city: City, spec: QualitySpec, texture = 256) {
    this.city = city;
    const { anisotropy } = spec;
    const surfaces = makeSurfaceTexture(texture, anisotropy);
    cityUniforms.uSurfaces.value = surfaces;
    const facades = makeFacadeTextures(texture, anisotropy);
    this.maps = makeCityMaps(city, spec.hdr ? 1024 : 512);
    shared.uLampMap.value = this.maps.lamp;
    shared.uLampRect.value.copy(this.maps.rect);
    shared.uCoverMap.value = this.maps.cover;
    cityUniforms.uLampHeads.value = this.maps.heads;
    const ground = makeGroundMaterial();
    const solid = makeSolidMaterial();
    const facade = makeFacadeMaterial(facades.color, facades.mask);
    this.solid = solid;
    const shade = makeShadowMaterial();
    this.materials.push(ground, solid, this.solidMany, facade, shade);

    const shadows = new ShadowShapes(city);
    for (const s of city.sectors) {
      const tile = this.tile(s.x, s.z, SECTOR, false);
      if (s.ground.indices.length) this.add(tile, surfaceGeometry(s.ground), ground).renderOrder = ORDER.ground;
      if (s.solid.count) this.detailed(tile, s.solid, solid);
      if (s.facade.indices.length) this.add(tile, facadeGeometry(s.facade), facade).renderOrder = ORDER.facade;
      shadows.add(s.facade.positions, s.facade.indices, false);
      shadows.add(s.solid.positions, s.solid.indices, false);
      shadows.add(s.solid.positions, s.solid.coarse, true);
    }
    for (const c of city.cells) {
      const tile = this.tile(c.x, c.z, CELL, true);
      const mesh = this.detailed(tile, c.mesh, solid);
      castNearShadow(mesh, ...spans(c.mesh).shadow);
      this.meshes.set(c.mesh, mesh);
      shadows.add(c.mesh.positions, c.mesh.coarse, true);
    }
    for (const s of city.sectors) for (const m of [s.ground, s.solid, s.facade]) m.free();
    for (const c of city.cells) c.mesh.free();
    for (const [x, z, g] of shadows.build()) onlyShadow(this.add(this.tile(x, z, CELL, false), g, shade));
    this.signs = makeSigns(city.signs, anisotropy);
    this.slanted = [surfaces, facades.color, facades.mask, this.signs.material.map as Texture];
    const water = makeWater();
    const horizon = makeHorizon();
    this.halos = new Halos(city);
    const beam = makeLighthouseBeam();
    this.group.add(this.signs, water, horizon, this.halos.mesh, beam);
    this.materials.push(this.signs.material, water.material, horizon.material, beam.material);
    this.group.traverse((o) => o.updateMatrix());

    let rank = 0;
    city.signs.forEach((b) => {
      if (b.prop !== undefined) this.boards.set(b.prop, { index: rank++, saved: null });
    });
    let lamp = 0;
    city.props.forEach((p, i) => {
      if (p.kind.startsWith('lamp') || p.kind === 'lantern') this.lampOf.set(i, lamp++);
    });
    this.setQuality(spec);
  }

  private tile(x: number, z: number, side: number, near: boolean): Tile {
    const tile: Tile = { x: x + side / 2, z: z + side / 2, half: side / 2, near, meshes: [], detailed: null, spans: null, distance: Infinity, sent: false };
    this.tiles.push(tile);
    return tile;
  }

  private detailed(tile: Tile, m: SurfaceMesh, material: Material): Mesh {
    tile.detailed = this.add(tile, surfaceGeometry(m), material);
    tile.detailed.renderOrder = ORDER.solid;
    tile.spans = spans(m);
    return tile.detailed;
  }

  private add(tile: Tile, g: BufferGeometry, m: Material): Mesh {
    const mesh = new Mesh(g, m);
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    this.group.add(mesh);
    tile.meshes.push(mesh);
    return mesh;
  }

  setQuality(spec: QualitySpec): void {
    this.viewDistance = spec.viewDistance;
    this.propDistance = spec.propDistance;
    this.detailDistance = spec.detailDistance;
    this.sortedX = this.sortedZ = Infinity;
    for (const t of this.slanted) {
      if (t.anisotropy === spec.anisotropy) continue;
      t.anisotropy = spec.anisotropy;
      t.needsUpdate = true;
    }
  }

  /** Lampadaires selon l'heure. */
  setNight(night: number): void {
    shared.uLampPower.value = LAMP_POWER * smoothstep(0.3, 0.85, night);
  }

  /** Masque les secteurs trop lointains et simplifie ceux qui s'éloignent. */
  update(x: number, z: number): void {
    // Quelques centaines de secteurs : on ne les trie que si la caméra a vraiment bougé.
    if (Math.abs(x - this.sortedX) + Math.abs(z - this.sortedZ) < SORT_EVERY) return;
    this.sortedX = x;
    this.sortedZ = z;
    this.queue.length = 0;
    for (const t of this.tiles) {
      const dx = Math.max(0, Math.abs(t.x - x) - t.half);
      const dz = Math.max(0, Math.abs(t.z - z) - t.half);
      const d = Math.sqrt(dx * dx + dz * dz);
      const range = t.near ? this.propDistance : this.viewDistance;
      const visible = d < range;
      t.distance = d;
      if (t.sent) {
        if (d > range + STREAM.ahead + STREAM.keep) this.release(t);
      } else if (d < range + STREAM.ahead) this.queue.push(t);
      for (const m of t.meshes) m.visible = visible;
      if (visible && t.detailed && t.spans) {
        const [start, count] = d < this.detailDistance ? t.spans.near : t.spans.far;
        t.detailed.geometry.setDrawRange(start, count);
      }
    }
    if (this.queue.length > 1) this.queue.sort((a, b) => b.distance - a.distance);
  }

  /** Reprend un carré à la carte graphique. Il y repartira tout seul s'il redevient visible. */
  private release(t: Tile): void {
    for (const m of t.meshes) m.geometry.dispose();
    t.sent = false;
  }

  /** Carrés encore à envoyer d'avance. */
  get waiting(): number {
    return this.queue.length;
  }

  /** La carte graphique a tout oublié. */
  forget(): void {
    for (const t of this.tiles) t.sent = false;
    this.sortedX = this.sortedZ = Infinity;
  }

  /**
   * Dessine l'image, en y glissant les prochains carrés à envoyer. Un seul triangle de chacun suffit pour que ses
   * volumes entrent dans la carte graphique : l'image ne coûte presque rien de plus.
   */
  sending(most: number, draw: () => void): void {
    const next: Tile[] = [];
    while (next.length < most && this.queue.length) next.push(this.queue.pop() as Tile);
    if (!next.length) return draw();
    const forced: { mesh: Mesh; visible: boolean; start: number; count: number }[] = [];
    for (const t of next) {
      t.sent = true;
      for (const mesh of t.meshes) {
        const { start, count } = mesh.geometry.drawRange;
        forced.push({ mesh, visible: mesh.visible, start, count });
        // À portée de vue, il peut être à l'écran : il garde alors tous ses triangles.
        if (!mesh.visible) mesh.geometry.setDrawRange(0, 3);
        mesh.visible = true;
        mesh.frustumCulled = false;
      }
    }
    draw();
    for (const { mesh, visible, start, count } of forced) {
      mesh.visible = visible;
      mesh.frustumCulled = true;
      mesh.geometry.setDrawRange(start, count);
    }
  }

  /** Efface un objet cassé de son secteur. */
  hideProp(i: number): void {
    if (this.hidden.has(i)) return;
    const r = this.city.propRanges[i];
    const mesh = this.meshes.get(r.mesh);
    if (!mesh) return;
    const a = mesh.geometry.getAttribute('position') as BufferAttribute;
    const array = a.array as Float32Array;
    this.hidden.set(i, array.slice(r.start * 3, (r.start + r.count) * 3));
    this.collapse(a, r.start, r.count);
    const board = this.boards.get(i);
    if (board) {
      const s = this.signs.geometry.getAttribute('position') as BufferAttribute;
      board.saved = (s.array as Float32Array).slice(board.index * 12, board.index * 12 + 12);
      this.collapse(s, board.index * 4, 4);
    }
    const lamp = this.lampOf.get(i);
    if (lamp !== undefined) this.halos.setLamp(lamp, false);
  }

  private collapse(a: BufferAttribute, start: number, count: number): void {
    const array = a.array as Float32Array;
    for (let k = start * 3; k < (start + count) * 3; k += 3) {
      array[k] = array[start * 3];
      array[k + 1] = -40;
      array[k + 2] = array[start * 3 + 2];
    }
    a.addUpdateRange(start * 3, count * 3);
    a.needsUpdate = true;
  }

  /** Remet en place tous les objets cassés : nouvelle partie. */
  restoreProps(): void {
    for (const [i, saved] of this.hidden) {
      const r = this.city.propRanges[i];
      const mesh = this.meshes.get(r.mesh);
      if (!mesh) continue;
      const a = mesh.geometry.getAttribute('position') as BufferAttribute;
      (a.array as Float32Array).set(saved, r.start * 3);
      a.addUpdateRange(r.start * 3, r.count * 3);
      a.needsUpdate = true;
      const board = this.boards.get(i);
      if (board?.saved) {
        const s = this.signs.geometry.getAttribute('position') as BufferAttribute;
        (s.array as Float32Array).set(board.saved, board.index * 12);
        s.addUpdateRange(board.index * 12, 12);
        s.needsUpdate = true;
        board.saved = null;
      }
      const lamp = this.lampOf.get(i);
      if (lamp !== undefined) this.halos.setLamp(lamp, true, this.city.props[i].kind === 'lantern' ? 1.1 : 1.9);
    }
    this.hidden.clear();
  }

  dispose(): void {
    this.group.traverse((o) => {
      if (o instanceof Mesh) (o.geometry as BufferGeometry).dispose();
    });
    for (const m of this.materials) m.dispose();
    this.signs.material.map?.dispose();
    this.maps.dispose();
    this.halos.dispose();
  }
}
