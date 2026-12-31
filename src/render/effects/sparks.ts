import { AdditiveBlending, Mesh, ShaderMaterial, type IUniform } from 'three';
import { EFFECTS } from '../../config/effects';
import { Pool } from './pool';

const S = EFFECTS.spark;

const VERTEX = /* glsl */ `
/** Départ et naissance ; vitesse et durée ; altitude du sol, éclat. */
attribute vec4 iStart;
attribute vec4 iMotion;
attribute vec4 iLook;
uniform float uNow;
varying vec2 vUv;
varying vec3 vColor;
vec3 at( float t ) {
  vec3 p = iStart.xyz + iMotion.xyz * ( 1.0 - exp( - 1.4 * t ) ) / 1.4;
  p.y -= 0.5 * ${S.gravity.toFixed(1)} * t * t;
  // Petit rebond sur la chaussée.
  float under = iLook.x + 0.02 - p.y;
  if ( under > 0.0 ) p.y = iLook.x + 0.02 + min( under * 0.35, 0.22 );
  return p;
}
void main() {
  float age = ( uNow - iStart.w ) / iMotion.w;
  if ( age < 0.0 || age >= 1.0 ) { gl_Position = vec4( 0.0, 0.0, 2.0, 1.0 ); return; }
  float t = age * iMotion.w;
  vec4 a = viewMatrix * vec4( at( t ), 1.0 );
  vec4 b = viewMatrix * vec4( at( max( 0.0, t - ${S.tail} ) ), 1.0 );
  vec2 d = a.xy / a.z - b.xy / b.z;
  float l = length( d );
  vec2 dir = l > 0.00001 ? d / l : vec2( 1.0, 0.0 );
  float w = ${S.width} + abs( a.z ) * 0.0011;
  vec4 c = mix( b, a, position.y * 0.5 + 0.5 );
  c.xy += vec2( - dir.y, dir.x ) * position.x * w - dir * position.y * w;
  vUv = position.xy;
  vColor = mix( vec3( 1.0, 0.72, 0.34 ), vec3( 1.0, 0.2, 0.03 ), age ) * iLook.y * ( 1.0 - age ) * exp( a.z * 0.012 );
  gl_Position = projectionMatrix * c;
}
`;

const FRAGMENT = /* glsl */ `
varying vec2 vUv;
varying vec3 vColor;
void main() {
  float k = ( 1.0 - vUv.x * vUv.x ) * ( 0.25 + 0.75 * ( vUv.y * 0.5 + 0.5 ) );
  gl_FragColor = vec4( vColor * k, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** Étincelles : des traits brillants qui retombent et rebondissent. */
export class Sparks {
  readonly mesh: Mesh<Pool['geometry'], ShaderMaterial>;
  private readonly pool: Pool;

  constructor(capacity: number, now: IUniform<number>) {
    this.pool = new Pool(capacity, ['iStart', 'iMotion', 'iLook']);
    this.mesh = new Mesh(
      this.pool.geometry,
      new ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { uNow: now } }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.renderOrder = 205;
  }

  add(now: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, ground: number, power: number): void {
    const { pool } = this;
    const i = pool.take();
    pool.write(i, 0, x, y, z, now);
    pool.write(i, 1, vx, vy, vz, life);
    pool.write(i, 2, ground, power, 0, 0);
  }

  flush(): void {
    this.pool.flush();
    this.mesh.visible = this.pool.geometry.instanceCount > 0;
  }

  clear(): void {
    this.pool.clear();
  }

  dispose(): void {
    this.pool.dispose();
    this.mesh.material.dispose();
  }
}
