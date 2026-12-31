import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Mesh, ShaderMaterial } from 'three';
import { lightAt } from '../../ai/signals';
import type { City } from '../../world/city';

const VERTEX = /* glsl */ `
attribute float state;
varying vec2 vUv;
varying float vState;
void main() {
  vUv = uv;
  vState = state;
  gl_Position = projectionMatrix * viewMatrix * vec4( position, 1.0 );
}
`;

/** Trois disques, du haut vers le bas : rouge, orange, vert. Un seul est allumé. */
const FRAGMENT = /* glsl */ `
varying vec2 vUv;
varying float vState;
void main() {
  float row = floor( vUv.y * 3.0 );
  vec2 q = vec2( vUv.x - 0.5, fract( vUv.y * 3.0 ) - 0.5 ) * vec2( 0.26, 0.3 );
  float r = length( q ) / 0.1;
  float on = 1.0 - step( 0.5, abs( row - vState ) );
  vec3 c = row < 0.5 ? vec3( 0.04, 1.0, 0.32 ) : row < 1.5 ? vec3( 1.0, 0.42, 0.02 ) : vec3( 1.0, 0.05, 0.03 );
  if ( r > 1.0 ) discard;
  float grain = 0.82 + 0.18 * cos( q.x * 260.0 ) * cos( q.y * 260.0 );
  gl_FragColor = vec4( c * ( on * ( 5.5 - 2.5 * r ) * grain + 0.02 ), 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const ROW = { green: 0, amber: 1, red: 2 } as const;

/** Lentilles de tous les feux tricolores : un seul maillage, mis à jour quand un feu change. */
export class SignalLenses {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly state: BufferAttribute;
  private readonly city: City;
  /** Rang du feu porté par chaque poteau du mobilier. */
  private readonly byProp = new Map<number, number>();
  private readonly broken: Uint8Array;
  private cursor = 0;

  constructor(city: City) {
    this.city = city;
    const n = city.signals.length;
    this.broken = new Uint8Array(n);
    const pos = new Float32Array(n * 12);
    const uv = new Float32Array(n * 8);
    const index = new Uint16Array(n * 6);
    city.signals.forEach((s, i) => {
      const sin = Math.sin(s.yaw);
      const cos = Math.cos(s.yaw);
      [[-0.13, 2.47], [0.13, 2.47], [0.13, 3.37], [-0.13, 3.37]].forEach(([x, y], k) => {
        const z = 0.285;
        pos.set([s.x + x * cos + z * sin, s.y + y, s.z - x * sin + z * cos], (i * 4 + k) * 3);
        uv.set([k === 1 || k === 2 ? 1 : 0, k > 1 ? 1 : 0], (i * 4 + k) * 2);
      });
      index.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
    });
    let rank = 0;
    city.props.forEach((p, i) => {
      if (p.kind === 'signal') this.byProp.set(i, rank++);
    });
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3));
    g.setAttribute('uv', new BufferAttribute(uv, 2));
    this.state = new BufferAttribute(new Float32Array(n * 4).fill(-1), 1).setUsage(DynamicDrawUsage);
    g.setAttribute('state', this.state);
    g.setIndex(new BufferAttribute(index, 1));
    this.mesh = new Mesh(g, new ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT }));
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
  }

  /** Relit une partie des feux à chaque image : un changement s'affiche en un dixième de seconde. */
  update(time: number): void {
    const { signals } = this.city;
    const batch = Math.ceil(signals.length / 6);
    let changed = false;
    for (let k = 0; k < batch; k++) {
      this.cursor = (this.cursor + 1) % signals.length;
      const i = this.cursor;
      const s = signals[i];
      const v = this.broken[i] ? -9 : ROW[lightAt(s.node, s.group, time)];
      if (this.state.getX(i * 4) === v) continue;
      for (let c = 0; c < 4; c++) this.state.setX(i * 4 + c, v);
      changed = true;
    }
    if (changed) this.state.needsUpdate = true;
  }

  /** Un feu renversé s'éteint et disparaît. */
  hide(prop: number): void {
    const i = this.byProp.get(prop);
    if (i === undefined) return;
    this.broken[i] = 1;
    const p = this.mesh.geometry.getAttribute('position') as BufferAttribute;
    for (let c = 0; c < 4; c++) p.setY(i * 4 + c, p.getY(i * 4 + c) - 60);
    p.needsUpdate = true;
  }

  restore(): void {
    const p = this.mesh.geometry.getAttribute('position') as BufferAttribute;
    this.broken.forEach((b, i) => {
      if (!b) return;
      this.broken[i] = 0;
      for (let c = 0; c < 4; c++) p.setY(i * 4 + c, p.getY(i * 4 + c) + 60);
      p.needsUpdate = true;
    });
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
