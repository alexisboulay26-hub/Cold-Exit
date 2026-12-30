import { BackSide, Color, Mesh, ShaderMaterial, SphereGeometry, Vector3, type IUniform } from 'three';
import type { Atmosphere } from '../config/atmosphere';
import { DEG } from '../core/math';
import { shared } from './shared';

const VERTEX = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize( position );
  vec4 p = projectionMatrix * vec4( mat3( modelViewMatrix ) * position, 1.0 );
  gl_Position = p.xyww;
}
`;

const FRAGMENT = /* glsl */ `
varying vec3 vDir;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uGround;
uniform vec3 uGlow;
uniform vec3 uCloud;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uGlowStrength;
uniform float uCloudAmount;
uniform float uStars;
uniform float uLevel;
uniform float uTime;

float hash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float noise( vec2 p ) {
  vec2 i = floor( p );
  vec2 f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( hash( i ), hash( i + vec2( 1, 0 ) ), f.x ), mix( hash( i + vec2( 0, 1 ) ), hash( i + vec2( 1, 1 ) ), f.x ), f.y );
}
float fbm( vec2 p ) {
  float a = 0.5;
  float s = 0.0;
  for ( int i = 0; i < 5; i ++ ) { s += a * noise( p ); p = p * 2.03 + 17.3; a *= 0.5; }
  return s;
}

void main() {
  vec3 d = normalize( vDir );
  float up = max( d.y, 0.0 );
  vec3 c = mix( uHorizon, uZenith, pow( smoothstep( 0.0, 0.62, up ), 0.62 ) );

  float toSun = max( dot( d, uSunDir ), 0.0 );
  float low = exp( - up * 5.0 );
  c += uGlow * uGlowStrength * ( 0.32 * pow( toSun, 5.0 ) + 0.55 * pow( toSun, 48.0 ) + 0.16 * low );

  if ( uStars > 0.0 && d.y > 0.02 ) {
    vec2 sp = d.xz / ( d.y + 0.35 ) * 190.0;
    float h = hash( floor( sp ) );
    vec2 q = fract( sp ) - 0.5;
    c += vec3( 0.8, 0.88, 1.0 ) * uStars * step( 0.9945, h ) * smoothstep( 0.32, 0.0, length( q ) ) * smoothstep( 0.05, 0.4, d.y );
  }

  float disc = smoothstep( 0.99955, 0.9997, dot( d, uSunDir ) );
  c += uSunColor * disc * 5.0;

  if ( d.y > 0.0 ) {
    vec2 uv = d.xz / ( d.y + 0.16 );
    float n = fbm( uv * 1.15 + vec2( uTime * 0.004, uTime * 0.0016 ) );
    float cover = smoothstep( 0.78 - uCloudAmount * 0.56, 1.02 - uCloudAmount * 0.42, n + 0.12 );
    float lit = 0.72 + 0.5 * pow( toSun, 4.0 ) * uGlowStrength + 0.35 * ( n - 0.5 );
    c = mix( c, uCloud * lit, cover * smoothstep( 0.0, 0.16, d.y ) * 0.88 );
  } else {
    c = mix( uHorizon, uGround, smoothstep( 0.0, 0.12, - d.y ) );
  }
  gl_FragColor = vec4( c * uLevel, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** Dôme de ciel procédural. Sa ligne d'horizon a la couleur de la brume : le décor s'y fond. */
export class Sky {
  readonly mesh: Mesh<SphereGeometry, ShaderMaterial>;
  readonly sunDirection = new Vector3(0, 1, 0);

  constructor() {
    const color = (): IUniform<Color> => ({ value: new Color() });
    const material = new ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      side: BackSide,
      depthWrite: false,
      uniforms: {
        uZenith: color(), uHorizon: color(), uGround: color(), uGlow: color(), uCloud: color(), uSunColor: color(),
        uSunDir: { value: this.sunDirection },
        uGlowStrength: { value: 0 }, uCloudAmount: { value: 0 }, uStars: { value: 0 }, uLevel: { value: 1 },
        uTime: shared.uTime,
      },
    });
    this.mesh = new Mesh(new SphereGeometry(10, 32, 20), material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 100; // Après le décor : les pixels cachés ne sont pas calculés.
  }

  apply(a: Atmosphere): void {
    const el = a.sun.elevation * DEG;
    const az = a.sun.azimuth * DEG;
    this.sunDirection.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
    const u = this.mesh.material.uniforms;
    u.uZenith.value.set(a.sky.zenith);
    u.uHorizon.value.set(a.fog.color);
    u.uGround.value.set(a.sky.ground);
    u.uGlow.value.set(a.sky.glow);
    u.uCloud.value.set(a.sky.cloud);
    u.uSunColor.value.set(a.sun.color).multiplyScalar(a.night > 0.9 ? 0.35 : 1);
    u.uGlowStrength.value = a.sky.glowStrength;
    u.uCloudAmount.value = a.sky.cloudAmount;
    u.uStars.value = a.sky.stars;
    u.uLevel.value = a.sky.level;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
