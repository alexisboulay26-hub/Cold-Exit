import { CustomBlending, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, UniformsLib, UniformsUtils, type IUniform } from 'three';
import { CITY_LIGHT, NOISE_GLSL, noiseMap, shared } from '../shared';
import { Pool } from './pool';

const VERTEX = /* glsl */ `
/** Départ et naissance ; vitesse et durée ; tailles, opacité, tirage ; teinte et accélération verticale. */
attribute vec4 iStart;
attribute vec4 iMotion;
attribute vec4 iLook;
attribute vec4 iTint;
uniform float uNow;
varying vec2 vUv;
varying vec4 vColor;
varying float vSeed;
varying float vLift;
varying float vFogDepth;
${CITY_LIGHT}
void main() {
  float age = ( uNow - iStart.w ) / iMotion.w;
  if ( age < 0.0 || age >= 1.0 ) { gl_Position = vec4( 0.0, 0.0, 2.0, 1.0 ); return; }
  float t = age * iMotion.w;
  vec3 p = iStart.xyz + iMotion.xyz * ( 1.0 - exp( - 2.4 * t ) ) / 2.4;
  p.y = max( iStart.y - 0.1, p.y + 0.5 * iTint.w * t * t );
  float size = mix( iLook.x, iLook.y, 1.0 - ( 1.0 - age ) * ( 1.0 - age ) );
  vec4 c = viewMatrix * vec4( p, 1.0 );
  float a = iLook.w * 6.283 + age * ( iLook.w - 0.5 ) * 2.4;
  vec2 q = mat2( cos( a ), sin( a ), - sin( a ), cos( a ) ) * position.xy;
  c.xy += q * size;
  // Un peu vers la caméra : la bouffée ne tranche pas la carrosserie qui la crache.
  c.z += min( size * 0.4, - c.z * 0.5 );
  vUv = position.xy;
  vSeed = iLook.w;
  vLift = ( inverse( viewMatrix ) * c ).y - iStart.y + 0.12;
  vec4 lamp = cityLamp( p );
  vec3 light = uAir * cityCover( p, lamp ).x + cityIrradiance( p + vec3( 0.0, 0.4, 0.0 ), vec3( 0.0, 1.0, 0.0 ), lamp ) * 0.32;
  float fade = min( 1.0, age * 9.0 ) * ( 1.0 - age ) * ( 1.0 - age * 0.35 );
  vColor = vec4( iTint.rgb * light, iLook.z * fade * smoothstep( 0.4, 1.6, - c.z ) );
  vFogDepth = - c.z;
  gl_Position = projectionMatrix * c;
}
`;

const FRAGMENT = /* glsl */ `
varying vec2 vUv;
varying vec4 vColor;
varying float vSeed;
varying float vLift;
#include <common>
#include <fog_pars_fragment>
${NOISE_GLSL}
void main() {
  float r = dot( vUv, vUv );
  if ( r > 1.0 ) discard;
  float n = noise( vUv * 1.9 + vSeed * 37.0 ) * 0.65 + noise( vUv * 4.6 + vSeed * 91.0 ) * 0.35;
  float body = ( 1.0 - r ) * ( 1.0 - r );
  float a = vColor.a * clamp( body * ( 0.45 + 1.25 * n ), 0.0, 1.0 ) * smoothstep( 0.0, 0.4, vLift );
  // Éclairée d'en haut : le dessus d'une bouffée est plus clair que le dessous.
  vec3 c = vColor.rgb * ( 0.82 + 0.3 * n );
  c = mix( c, fogColor, 1.0 - exp( - fogDensity * vFogDepth ) );
  gl_FragColor = vec4( c, a );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.rgb *= gl_FragColor.a;
}
`;

/** Fumée, poussière, vapeur, gerbes d'eau : une seule matière, un seul appel de rendu. */
export class Puffs {
  readonly mesh: Mesh<Pool['geometry'], ShaderMaterial>;
  private readonly pool: Pool;

  constructor(capacity: number, now: IUniform<number>) {
    this.pool = new Pool(capacity, ['iStart', 'iMotion', 'iLook', 'iTint']);
    this.mesh = new Mesh(
      this.pool.geometry,
      new ShaderMaterial({
        vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false, fog: true,
        blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
        uniforms: { ...UniformsUtils.clone(UniformsLib.fog), ...shared, uNoise: noiseMap, uNow: now },
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.renderOrder = 200;
  }

  add(
    now: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number,
    from: number, to: number, alpha: number, tint: readonly number[], lift: number, seed: number,
  ): void {
    const { pool } = this;
    const i = pool.take();
    pool.write(i, 0, x, y, z, now);
    pool.write(i, 1, vx, vy, vz, life);
    pool.write(i, 2, from, to, alpha, seed);
    pool.write(i, 3, tint[0], tint[1], tint[2], lift);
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
