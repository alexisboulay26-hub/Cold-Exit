import { DataTexture, FloatType, NearestFilter, RGBAFormat, type IUniform, type Texture } from 'three';
import { EFFECTS } from '../../config/effects';
import { clamp01, lerp } from '../../core/math';
import type { CarCondition } from '../../gameplay/damage';

const D = EFFECTS.dent;
const WIDTH = D.max * 2;

/** Une bosse : centre, rayon, sens de l'enfoncement et profondeur, dans le repère de la voiture. */
const STRIDE = 8;

/**
 * Tôle froissée. Chaque voiture cabossée occupe une ligne de texture : le shader y lit ses bosses et
 * déplace les sommets proches. Effacer une ligne rend la carrosserie neuve ; aucun appel de rendu en plus.
 */
export class Dents {
  readonly texture: IUniform<Texture>;
  private readonly data = new Float32Array(WIDTH * D.cars * 4);
  private readonly map: DataTexture;
  private readonly rows = new Map<object, number>();
  /** Voiture de chaque ligne, et nombre de bosses. */
  private readonly owners: (object | null)[] = Array.from({ length: D.cars }, () => null);
  private readonly counts = new Uint8Array(D.cars);
  private next = 0;

  constructor() {
    this.map = new DataTexture(this.data, WIDTH, D.cars, RGBAFormat, FloatType);
    this.map.magFilter = this.map.minFilter = NearestFilter;
    this.map.needsUpdate = true;
    this.texture = { value: this.map };
  }

  /** Ligne d'une voiture, ou -1 si elle n'a rien. */
  row(car: object): number {
    return this.rows.get(car) ?? -1;
  }

  private open(car: object): number {
    const known = this.rows.get(car);
    if (known !== undefined) return known;
    // Plus de place : la plus ancienne voiture cabossée redevient lisse, elle est loin.
    const row = this.next;
    this.next = (row + 1) % D.cars;
    const old = this.owners[row];
    if (old) this.rows.delete(old);
    this.owners[row] = car;
    this.rows.set(car, row);
    this.wipe(row);
    return row;
  }

  private wipe(row: number): void {
    this.counts[row] = 0;
    this.data.fill(0, row * WIDTH * 4, (row + 1) * WIDTH * 4);
    this.map.needsUpdate = true;
  }

  /**
   * Enfonce la tôle autour d'un point local (x vers la gauche, y vers le haut, z vers l'avant), dans la
   * direction locale (dx, dz). `force` va de 0 à 1.
   */
  hit(car: object, x: number, y: number, z: number, dx: number, dz: number, force: number): void {
    if (force <= 0) return;
    const row = this.open(car);
    const { data } = this;
    const base = row * WIDTH * 4;
    const l = Math.hypot(dx, dz) || 1;
    // Un flanc s'enfonce moins qu'un pare-chocs : les roues sont juste derrière.
    const depth = lerp(D.depth[0], D.depth[1], force) * (Math.abs(dx) > Math.abs(dz) ? D.side : 1);
    const radius = lerp(D.radius[0], D.radius[1], Math.sqrt(force));
    let slot = -1;
    let near: number = D.merge;
    const n = this.counts[row];
    for (let i = 0; i < n; i++) {
      const o = base + i * STRIDE;
      const d = Math.hypot(data[o] - x, (data[o + 1] - y) * 0.6, data[o + 2] - z);
      if (d < near || (n === D.max && slot < 0)) {
        near = Math.min(near, d);
        slot = i;
      }
    }
    if (slot < 0) {
      slot = n;
      this.counts[row] = n + 1;
      const o = base + slot * STRIDE;
      data[o] = x;
      data[o + 1] = y;
      data[o + 2] = z;
      data[o + 3] = radius;
      data[o + 4] = dx / l;
      data[o + 5] = -0.12;
      data[o + 6] = dz / l;
      data[o + 7] = depth;
    } else {
      // Même endroit : la bosse se creuse et s'élargit, sans dépasser la limite.
      const o = base + slot * STRIDE;
      data[o + 3] = Math.min(D.radius[1], Math.max(data[o + 3], radius) + 0.03);
      data[o + 7] = Math.min(D.limit * (Math.abs(dx) > Math.abs(dz) ? D.side : 1), data[o + 7] + depth * 0.5);
    }
    this.map.needsUpdate = true;
  }

  /** Retrouve l'allure d'une voiture déjà abîmée à partir de son état : avant, arrière, gauche, droite. */
  restore(car: object, c: CarCondition, length: number, width: number): void {
    this.clear(car);
    const hl = length / 2;
    const hw = width / 2;
    const lost = c.zones.map((v) => clamp01(1 - v));
    const both = (loss: number, put: (side: 1 | -1, force: number) => void, left = 1, right = 1): void => {
      if (loss < 0.04) return;
      put(1, clamp01(loss * left));
      put(-1, clamp01(loss * right));
    };
    // Du côté d'un phare cassé, l'avant est plus enfoncé.
    both(lost[0], (s, f) => this.hit(car, s * hw * 0.72, 0.62, hl, -s * 0.25, -1, f), c.lights[0] ? 0.7 : 1.15, c.lights[1] ? 0.7 : 1.15);
    both(lost[1], (s, f) => this.hit(car, s * hw * 0.55, 0.66, -hl, 0, 1, f));
    // Sur les portes, entre les roues : un flanc enfoncé ne laisse pas la roue dehors.
    both(lost[2], (s, f) => this.hit(car, hw, 0.6, s * hl * 0.2, -1, 0, f * 0.8));
    both(lost[3], (s, f) => this.hit(car, -hw, 0.6, s * hl * 0.2, 1, 0, f * 0.8));
  }

  /** Changement de voiture : `to` reprend les bosses de `from`, qui redevient lisse. */
  give(from: object, to: object): void {
    this.clear(to);
    const row = this.rows.get(from);
    if (row === undefined) return;
    this.rows.delete(from);
    this.owners[row] = to;
    this.rows.set(to, row);
  }

  clear(car: object): void {
    const row = this.rows.get(car);
    if (row === undefined) return;
    this.rows.delete(car);
    this.owners[row] = null;
    this.wipe(row);
  }

  clearAll(): void {
    this.rows.clear();
    this.owners.fill(null);
    this.counts.fill(0);
    this.data.fill(0);
    this.next = 0;
    this.map.needsUpdate = true;
  }

  dispose(): void {
    this.map.dispose();
  }
}

/** Déplacement des sommets et de leur normale ; `vDent` dit à quel point la tôle est marquée. */
export const DENT_VERTEX = /* glsl */ `
attribute float iDent;
uniform highp sampler2D uDents;
varying vec4 vDent;
vec3 dented;
void crumple( inout vec3 n ) {
  dented = position;
  vDent = vec4( position, 0.0 );
  if ( iDent < 0.0 ) return;
  int row = int( iDent + 0.5 );
  for ( int i = 0; i < ${D.max}; i ++ ) {
    vec4 a = texelFetch( uDents, ivec2( i * 2, row ), 0 );
    if ( a.w <= 0.0 ) break;
    vec4 b = texelFetch( uDents, ivec2( i * 2 + 1, row ), 0 );
    vec3 d = position - a.xyz;
    d.y *= 0.75;
    float q = dot( d, d ) / ( a.w * a.w );
    if ( q >= 1.0 ) continue;
    float f = ( 1.0 - q ) * ( 1.0 - q );
    // Plis de la tôle : l'enfoncement n'est pas lisse.
    float fold = sin( position.x * 21.0 + position.y * 9.0 ) * sin( position.z * 17.0 - position.y * 23.0 );
    dented += b.xyz * b.w * f * ( 1.0 + 0.4 * fold );
    vec3 slope = d * ( - 4.0 * ( 1.0 - q ) / ( a.w * a.w ) ) * b.w;
    slope += f * b.w * 3.2 * vec3( cos( position.x * 21.0 + position.y * 9.0 ), 0.4, cos( position.z * 17.0 - position.y * 23.0 ) );
    n -= slope * dot( b.xyz, n );
    vDent.w = max( vDent.w, f * smoothstep( 0.02, 0.2, b.w ) );
  }
  n = normalize( n );
}
`;
