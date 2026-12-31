import { DoubleSide, MeshStandardMaterial, type DataArrayTexture, type IUniform } from 'three';
import { applyCityLight, nameProgram } from '../shared';

const VERTEX_PARS = /* glsl */ `
attribute vec4 tint;
attribute vec4 info;
varying vec2 vFacadeUv;
varying vec4 vTint;
varying vec4 vInfo;
`;

const VERTEX_MAIN = /* glsl */ `
vFacadeUv = uv;
vTint = vec4( pow( tint.rgb / 255.0, vec3( 2.2 ) ), tint.a );
vInfo = info;
`;

const PARS = /* glsl */ `
uniform highp sampler2DArray uFacadeColor;
uniform highp sampler2DArray uFacadeMask;
varying vec2 vFacadeUv;
varying vec4 vTint;
varying vec4 vInfo;
float facadeRough;
float facadeMetal;
vec3 facadeEmit;
vec2 paneTilt;

float hash31( vec3 p ) {
  p = fract( p * vec3( 0.1031, 0.1030, 0.0973 ) );
  p += dot( p, p.yzx + 33.33 );
  return fract( ( p.x + p.y ) * p.z );
}

const vec3 ACCENTS[ 8 ] = vec3[](
  vec3( 0.07, 0.16, 0.13 ), vec3( 0.05, 0.13, 0.2 ), vec3( 0.2, 0.05, 0.04 ), vec3( 0.28, 0.27, 0.24 ),
  vec3( 0.1, 0.06, 0.035 ), vec3( 0.09, 0.2, 0.22 ), vec3( 0.36, 0.33, 0.27 ), vec3( 0.24, 0.13, 0.03 )
);

vec3 facadeColor() {
  vec2 cell = floor( vFacadeUv );
  vec2 f = vFacadeUv - cell;
  float seed = floor( vInfo.y + 0.5 );
  float pick = hash31( vec3( cell, seed ) );
  float layer = floor( vTint.a + 0.5 ) + min( floor( pick * vInfo.x ), vInfo.x - 1.0 );
  vec4 c = texture( uFacadeColor, vec3( vFacadeUv, layer ) );
  vec4 m = texture( uFacadeMask, vec3( vFacadeUv, layer ) );
  float gloss = vInfo.w / 255.0;
  vec3 accent = ACCENTS[ int( mod( seed * 7.0 + 3.0, 8.0 ) ) ];
  vec3 col = c.rgb * mix( vec3( 1.0 ), vTint.rgb * 1.22, c.a );
  col = mix( col, c.rgb * accent * 2.2, m.a );
  // Bas des murs un peu sale, haut délavé.
  col *= 0.9 + 0.1 * smoothstep( 0.0, 1.2, vFacadeUv.y );
  col *= mix( 1.0, 0.72, uWet * ( 1.0 - m.r ) );

  facadeRough = mix( m.g, m.g * 0.65, uWet );
  // Vitres : chaque carreau est posé un peu de travers, ses reflets diffèrent.
  float glass = m.r;
  float h2 = hash31( vec3( cell + 17.0, seed + 5.0 ) );
  float h3 = hash31( vec3( cell - 9.0, seed + 11.0 ) );
  paneTilt = vec2( h2 - 0.5, h3 - 0.5 ) * 0.05 * glass;
  facadeMetal = glass * ( 0.25 + 0.5 * gloss );
  col = mix( col, mix( col, vec3( 0.34, 0.42, 0.45 ), 0.35 + 0.5 * gloss ), glass * facadeMetal );

  // Fenêtres allumées : fixes, tirées par logement, fondues en moyenne au loin.
  float lit = step( 1.0 - vInfo.z / 255.0, hash31( vec3( cell + 3.0, seed ) ) );
  float far = smoothstep( 0.4, 1.4, max( fwidth( vFacadeUv.x ), fwidth( vFacadeUv.y ) ) );
  lit = mix( lit, vInfo.z / 255.0, far );
  vec3 warm = mix( vec3( 1.0, 0.56, 0.2 ), vec3( 1.0, 0.78, 0.5 ), h2 );
  warm = mix( warm, vec3( 0.55, 0.85, 1.0 ), step( 0.88, h3 ) );
  float inside = 0.35 + 0.65 * smoothstep( 0.0, 0.7, f.y ) * ( 1.0 - 0.5 * abs( f.x - 0.5 ) );
  float shop = step( 0.02, m.b );
  facadeEmit = warm * glass * lit * inside * ( 0.35 + 0.9 * pick ) * uNight * ( 1.0 - shop ) * 1.25;
  // Vitrines : toujours un peu éclairées, franches la nuit.
  facadeEmit += col * m.b * m.b * lit * ( 0.35 + 4.6 * uNight ) + vec3( 1.0, 0.74, 0.44 ) * m.b * m.b * lit * uNight * 0.32;
  return col;
}
`;

const NORMAL = /* glsl */ `
if ( paneTilt.x != 0.0 ) {
  vec3 up = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );
  normal = normalize( normal + cross( up, normal ) * paneTilt.x + up * paneTilt.y );
}
`;

export function makeFacadeMaterial(color: DataArrayTexture, mask: DataArrayTexture): MeshStandardMaterial {
  const uniforms: Record<string, IUniform> = { uFacadeColor: { value: color }, uFacadeMask: { value: mask } };
  const m = new MeshStandardMaterial({ roughness: 1, metalness: 0, shadowSide: DoubleSide });
  m.onBeforeCompile = (shader): void => {
    applyCityLight(shader);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${VERTEX_PARS}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERTEX_MAIN}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `${PARS}\nvoid main() {`)
      .replace('#include <color_fragment>', 'diffuseColor.rgb = facadeColor();')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = facadeRough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = facadeMetal;')
      .replace('#include <normal_fragment_maps>', NORMAL)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += facadeEmit;');
  };
  nameProgram(m, 'city-facade');
  return m;
}
