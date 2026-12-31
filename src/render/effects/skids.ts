import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Mesh, ShaderMaterial, UniformsLib, UniformsUtils, type IUniform } from 'three';
import { EFFECTS } from '../../config/effects';
import { touch } from './pool';

const S = EFFECTS.skid;

const VERTEX = /* glsl */ `
/** Teinte, puis opacité ; travers du pneu (-1 à 1) et instant du passage. */
attribute vec4 aMark;
attribute vec2 aTime;
uniform float uNow;
varying vec4 vMark;
varying float vAcross;
varying float vFogDepth;
void main() {
  vec4 c = viewMatrix * vec4( position, 1.0 );
  vMark = aMark;
  vMark.a *= 1.0 - smoothstep( ${S.hold.toFixed(1)}, ${(S.hold + S.fade).toFixed(1)}, uNow - aTime.y );
  vAcross = aTime.x;
  vFogDepth = - c.z;
  gl_Position = projectionMatrix * c;
}
`;

const FRAGMENT = /* glsl */ `
varying vec4 vMark;
varying float vAcross;
#include <common>
#include <fog_pars_fragment>
void main() {
  // Deux bandes plus noires sur les épaules du pneu.
  float a = abs( vAcross );
  float k = smoothstep( 1.0, 0.82, a ) * ( 0.62 + 0.38 * smoothstep( 0.2, 0.75, a ) );
  float alpha = vMark.a * k * exp( - fogDensity * vFogDepth );
  if ( alpha < 0.004 ) discard;
  gl_FragColor = vec4( vMark.rgb, alpha );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** Bout de trace en cours sous une roue. */
interface Trail {
  /** Les deux bords du dernier segment posé, et son opacité. */
  lx: number;
  lz: number;
  rx: number;
  rz: number;
  y: number;
  alpha: number;
  on: boolean;
}

/** Traces de pneus : un ruban par roue, dans un tampon circulaire commun à toutes les voitures. */
export class SkidMarks {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly position: BufferAttribute;
  private readonly mark: BufferAttribute;
  private readonly time: BufferAttribute;
  private readonly capacity: number;
  private readonly trails = new Map<object, Trail[]>();
  private next = 0;
  private filled = 0;
  private from = 0;
  private dirty = 0;

  constructor(capacity: number, now: IUniform<number>) {
    const n = (this.capacity = Math.max(8, Math.round(capacity)));
    const g = new BufferGeometry();
    this.position = new BufferAttribute(new Float32Array(n * 12), 3).setUsage(DynamicDrawUsage);
    this.mark = new BufferAttribute(new Float32Array(n * 16), 4).setUsage(DynamicDrawUsage);
    this.time = new BufferAttribute(new Float32Array(n * 8), 2).setUsage(DynamicDrawUsage);
    g.setAttribute('position', this.position);
    g.setAttribute('aMark', this.mark);
    g.setAttribute('aTime', this.time);
    const index = new Uint32Array(n * 6);
    for (let i = 0; i < n; i++) index.set([0, 1, 2, 2, 1, 3].map((k) => i * 4 + k), i * 6);
    g.setIndex(new BufferAttribute(index, 1));
    g.setDrawRange(0, 0);
    this.mesh = new Mesh(
      g,
      new ShaderMaterial({
        vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false, fog: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
        uniforms: { ...UniformsUtils.clone(UniformsLib.fog), uNow: now },
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.renderOrder = 5;
  }

  private trail(car: object, wheel: number): Trail {
    let t = this.trails.get(car);
    if (!t) this.trails.set(car, (t = [0, 1, 2, 3].map(() => ({ lx: 0, lz: 0, rx: 0, rz: 0, y: 0, alpha: 0, on: false }))));
    return t[wheel];
  }

  /** Passage d'une roue : `alpha` nul interrompt la trace. (dx, dz) : direction du mouvement. */
  roll(car: object, wheel: number, now: number, x: number, y: number, z: number, dx: number, dz: number, half: number, alpha: number, tint: readonly number[]): void {
    const t = this.trail(car, wheel);
    if (alpha <= 0) {
      t.on = false;
      return;
    }
    const lx = x + dz * half;
    const lz = z - dx * half;
    const rx = x - dz * half;
    const rz = z + dx * half;
    if (t.on) {
      const d = Math.hypot(x - (t.lx + t.rx) / 2, z - (t.lz + t.rz) / 2);
      if (d < S.step) return;
      if (d < 3 && Math.abs(y - t.y) < 0.6) this.segment(t, now, lx, lz, rx, rz, y, alpha, tint);
    }
    t.lx = lx;
    t.lz = lz;
    t.rx = rx;
    t.rz = rz;
    t.y = y;
    // La trace commence en douceur.
    t.alpha = t.on ? alpha : 0;
    t.on = true;
  }

  private segment(t: Trail, now: number, lx: number, lz: number, rx: number, rz: number, y: number, alpha: number, tint: readonly number[]): void {
    const i = this.next;
    const v = i * 4;
    this.next = (i + 1) % this.capacity;
    this.filled = Math.min(this.capacity, this.filled + 1);
    this.dirty = Math.min(this.capacity, this.dirty + 1);
    const { position, mark, time } = this;
    position.setXYZ(v, t.lx, t.y + S.lift, t.lz);
    position.setXYZ(v + 1, t.rx, t.y + S.lift, t.rz);
    position.setXYZ(v + 2, lx, y + S.lift, lz);
    position.setXYZ(v + 3, rx, y + S.lift, rz);
    for (let k = 0; k < 4; k++) {
      mark.setXYZW(v + k, tint[0], tint[1], tint[2], k < 2 ? t.alpha : alpha);
      time.setXY(v + k, k % 2 ? 1 : -1, now);
    }
  }

  flush(): void {
    this.mesh.geometry.setDrawRange(0, this.filled * 6);
    this.mesh.visible = this.filled > 0;
    if (this.dirty === 0) return;
    for (const a of [this.position, this.mark, this.time]) touch(a, this.from, this.dirty, this.capacity, a.itemSize * 4);
    this.from = this.next;
    this.dirty = 0;
  }

  clear(): void {
    this.trails.clear();
    this.next = this.filled = this.dirty = this.from = 0;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
