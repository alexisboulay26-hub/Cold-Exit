import { DoubleSide, MeshStandardMaterial, type DataArrayTexture, type IUniform, type Texture } from 'three';
import { applyCityLight, emptyLampMap, nameProgram, shared } from '../shared';
import { LAYER, ROAD_KIND } from '../../world/mesh';
import { LAYER_SIZE } from './surfaceTexture';

/** Hauteur moyenne des lampadaires (m) : plan où se cherchent leurs reflets sur le sol mouillé. */
export const LAMP_PLANE = 7;

/** Uniformes propres au décor, partagés par ses matières. */
export const cityUniforms = {
  uSurfaces: { value: null } as IUniform<DataArrayTexture | null>,
  /** Têtes de lampadaires vues de dessus, pour les reflets. */
  uLampHeads: { value: emptyLampMap as Texture } as IUniform<Texture>,
  uWind: shared.uTime,
};

const COMMON = /* glsl */ `
uniform highp sampler2DArray uSurfaces;
varying vec2 vSurfUv;
varying vec4 vTint;
const float LAYER_SIZE[ ${LAYER_SIZE.length} ] = float[]( ${LAYER_SIZE.map((v) => v.toFixed(2)).join(', ')} );
float surfRough;
float surfMetal;
vec3 surfEmit;
vec2 surfSlope;
float surfAlpha = 1.0;

float hash21( vec2 p ) {
  p = fract( p * vec2( 123.34, 456.21 ) );
  p += dot( p, p + 45.32 );
  return fract( p.x * p.y );
}
`;

const VERTEX_PARS = /* glsl */ `
uniform float uWind;
attribute vec4 tint;
varying vec2 vSurfUv;
varying vec4 vTint;
`;

const VERTEX_MAIN = /* glsl */ `
vSurfUv = uv;
vTint = vec4( pow( tint.rgb / 255.0, vec3( 2.2 ) ), tint.a );
`;

/** Balancement du feuillage. */
const WIND = /* glsl */ `
if ( tint.a > ${LAYER.foliage}.0 - 0.5 && tint.a < ${LAYER.foliage}.0 + 0.5 ) {
  float w = sin( uWind * 1.7 + position.x * 0.35 + position.z * 0.29 ) + 0.5 * sin( uWind * 3.9 + position.x * 1.3 );
  transformed.x += w * 0.045;
  transformed.z += w * 0.03;
}
`;

/** Fonction GLSL partagée avec l'eau. */
export const LAMP_REFLECTIONS = /* glsl */ `
uniform sampler2D uLampHeads;

/**
 * Reflets des lampadaires : le rayon réfléchi coupe le plan des têtes de lampes, on y lit leur carte.
 * Plusieurs lectures étirent la traînée comme sur un vrai asphalte mouillé.
 */
vec3 lampReflections( vec3 p, vec3 n, float rough ) {
  vec3 v = normalize( p - cameraPosition );
  vec3 r = reflect( v, n );
  if ( r.y < 0.015 ) return vec3( 0.0 );
  float f = 0.025 + 0.975 * pow( 1.0 - max( 0.0, - dot( v, n ) ), 5.0 );
  vec3 sum = vec3( 0.0 );
  #ifdef CITY_LITE
    const int READS = 2;
  #else
    const int READS = 4;
  #endif
  for ( int i = 0; i < READS; i ++ ) {
    float k = 0.55 + float( i * 4 / READS ) * 0.38;
    vec2 q = r.xz / r.y * ${LAMP_PLANE.toFixed(1)} * mix( 1.0, k, clamp( rough * 3.0, 0.15, 1.0 ) );
    float reach = length( q );
    vec3 head = texture2D( uLampHeads, ( p.xz + q - uLampRect.xy ) * uLampRect.zw, rough * 4.0 ).rgb;
    sum += head * head * exp( - reach * 0.016 ) * ( 1.4 - 0.3 * float( i * 4 / READS ) ) * float( 4 / READS );
  }
  return sum * f * ( 1.0 - rough ) * uLampPower;
}
`;

const GROUND_PARS = /* glsl */ `
varying vec4 vRoad;
${LAMP_REFLECTIONS}

float stripe( float x, float center, float halfWidth ) {
  float aa = fwidth( x ) * 0.75 + 0.004;
  return smoothstep( halfWidth + aa, halfWidth - aa, abs( x - center ) );
}

/** Pointillés le long de s : période, longueur peinte. */
float dashes( float s, float period, float on ) {
  float aa = fwidth( s ) * 0.75 + 0.01;
  float f = mod( s, period );
  return mix( smoothstep( on + aa, on - aa, f ) * smoothstep( - aa, aa, f ), on / period, smoothstep( 0.35, 1.0, aa / period * 2.0 ) );
}

/** Peinture au sol d'un ruban : d vers la droite, s le long, longueur totale. */
float roadPaint( float d, float s, float len, int kind, bool crossA, bool crossB ) {
  float a = abs( d );
  float paint = 0.0;
  float clear = 1.0;
  if ( crossA ) clear *= smoothstep( 5.0, 5.3, s );
  if ( crossB ) clear *= smoothstep( 5.0, 5.3, len - s );
  if ( kind == ${ROAD_KIND.boulevard} ) {
    paint = max( stripe( a, 0.17, 0.06 ), stripe( a, 3.62, 0.065 ) * dashes( s, 9.0, 3.0 ) );
    paint = max( paint, stripe( a, 6.92, 0.07 ) );
  } else if ( kind == ${ROAD_KIND.street} ) {
    paint = stripe( a, 0.0, 0.06 ) * dashes( s, 8.0, 3.0 );
    paint = max( paint, stripe( a, 3.08, 0.05 ) * dashes( s, 1.2, 0.6 ) );
    paint = max( paint, step( 3.08, a ) * stripe( mod( s, 5.6 ), 2.8, 0.05 ) * step( a, 5.05 ) );
  } else if ( kind == ${ROAD_KIND.lane} ) {
    paint = stripe( d, 2.16, 0.05 ) * dashes( s, 1.2, 0.6 );
    paint = max( paint, step( 2.16, d ) * stripe( mod( s, 5.6 ), 2.8, 0.05 ) * step( d, 4.2 ) );
  } else if ( kind == ${ROAD_KIND.tunnel} ) {
    paint = max( stripe( a, 0.0, 0.07 ), stripe( a, 4.75, 0.08 ) );
  }
  paint *= clear;
  for ( int i = 0; i < 2; i ++ ) {
    if ( i == 0 ? ! crossA : ! crossB ) continue;
    float t = i == 0 ? s : len - s;
    float bars = smoothstep( 0.0, 0.03 + fwidth( d ), abs( fract( d + 0.25 ) - 0.5 ) - 0.24 );
    bars = mix( bars, 0.5, smoothstep( 0.25, 0.7, fwidth( d ) ) );
    float edge = fwidth( t ) + 0.02;
    paint = max( paint, bars * smoothstep( 0.6 - edge, 0.6 + edge, t ) * smoothstep( 3.8 + edge, 3.8 - edge, t ) );
    // Ligne d'arrêt, du côté des voitures qui arrivent.
    float side = i == 0 ? step( d, - 0.15 ) : step( 0.15, d );
    paint = max( paint, side * stripe( t, 4.75, 0.2 ) );
  }
  return paint;
}

uniform float uFine;

/** Ronds de pluie : une goutte par case, à un instant propre à chacune. Renvoie une pente. */
vec2 ripples( vec2 p ) {
  vec2 slope = vec2( 0.0 );
  for ( int k = 0; k < 2; k ++ ) {
    vec2 q = p * ( k == 0 ? 2.3 : 3.7 ) + float( k ) * 17.3;
    vec2 cell = floor( q );
    float h = hash21( cell );
    float t = uTime * ( 1.1 + 0.6 * h ) + h * 9.0;
    float age = fract( t );
    vec2 center = 0.3 + 0.4 * vec2( hash21( cell + floor( t ) ), hash21( cell.yx - floor( t ) * 1.7 ) );
    vec2 d = fract( q ) - center;
    float r = length( d );
    float ring = ( r - age * 0.3 ) * 30.0;
    slope += d / max( r, 0.01 ) * sin( ring ) * exp( - ring * ring * 0.16 ) * ( 1.0 - age );
  }
  return slope;
}

/** Gyrophares étirés sur l'asphalte mouillé. */
vec3 beaconReflections( vec3 p, vec3 n, float rough ) {
  vec3 v = normalize( p - cameraPosition );
  vec3 r = reflect( v, n );
  vec3 sum = vec3( 0.0 );
  for ( int i = 0; i < BEACONS; i ++ ) {
    if ( i >= uBeaconCount ) break;
    vec3 d = uBeaconPos[ i ].xyz - p;
    float l = length( d );
    d /= max( l, 0.01 );
    // Traînée : serrée de côté, longue vers l'observateur.
    float side = dot( cross( d, r ), vec3( 0.0, 1.0, 0.0 ) );
    float up = d.y - r.y;
    float k = exp( - side * side * mix( 420.0, 60.0, rough ) - up * up * mix( 60.0, 6.0, rough ) );
    // Une lumière placée derrière l'observateur ne se reflète pas devant lui.
    k *= smoothstep( 0.0, 0.3, dot( d.xz, r.xz ) );
    sum += uBeaconColor[ i ] * k * exp( - l * 0.03 );
  }
  return sum * ( 0.12 + 0.88 * pow( 1.0 - max( 0.0, - dot( v, n ) ), 4.0 ) ) * ( 1.0 - rough );
}

vec3 groundColor() {
  int layer = int( vTint.a + 0.5 );
  vec2 uvS = vSurfUv / LAYER_SIZE[ layer ];
  vec4 t = texture( uSurfaces, vec3( uvS, float( layer ) ) );
  #ifdef CITY_LITE
    vec4 macro = texture( uSurfaces, vec3( vSurfUv / 21.0, 0.0 ) );
    vec4 fine = macro;
  #else
    vec4 macro = texture( uSurfaces, vec3( vSurfUv / 48.0, 0.0 ) );
    vec4 fine = texture( uSurfaces, vec3( vSurfUv / 13.0 + 0.37, 0.0 ) );
  #endif
  vec3 c = vTint.rgb * t.r * 2.15 * ( 0.82 + 0.36 * macro.r );
  surfSlope = ( t.gb - 0.5 ) * ( layer == ${LAYER.asphalt} ? 0.5 : layer == ${LAYER.cobble} ? 1.3 : 0.8 );
  surfRough = layer == ${LAYER.asphalt} ? 0.86 : layer == ${LAYER.cobble} ? 0.72 : 0.9;
  surfMetal = 0.0;
  surfEmit = vec3( 0.0 );
  float hollow = 1.0 - t.a;

  int flags = int( vRoad.w + 0.5 );
  int kind = flags & 15;
  if ( kind > 0 ) {
    float d = vRoad.x;
    float s = vRoad.y;
    float a = abs( d );
    if ( kind <= ${ROAD_KIND.lane} || kind == ${ROAD_KIND.tunnel} ) {
      // Traces de roues lustrées, caniveau sale, taches d'huile au milieu des voies.
      float lane = kind == ${ROAD_KIND.boulevard} ? abs( mod( a, 3.6 ) - 1.85 ) : abs( a - 1.62 );
      c *= 1.0 - 0.1 * exp( - pow( ( lane - 0.72 ) * 3.6, 2.0 ) );
      c *= 1.0 - 0.13 * exp( - lane * lane * 9.0 ) * fine.r * 1.4;
      // Reprises d'enrobé et plaques d'égout.
      vec2 cell = floor( vec2( s / 8.0, d / 2.7 + 20.0 ) );
      float h = hash21( cell + floor( vRoad.z * 8.0 + 0.5 ) * 0.125 );
      vec2 f = vec2( fract( s / 8.0 ), fract( d / 2.7 + 20.0 ) );
      if ( h > 0.9 ) {
        vec2 e = min( f, 1.0 - f ) * vec2( 8.0, 2.7 );
        float inside = smoothstep( 0.32, 0.36, min( e.x - h * 1.4 + 1.2, e.y ) );
        c *= mix( 1.0, 0.72 + 0.3 * fract( h * 57.0 ), inside );
      } else if ( h < 0.045 ) {
        float r = length( ( f - 0.5 ) * vec2( 8.0, 2.7 ) );
        float cover = smoothstep( 0.36, 0.33, r );
        float ring = 0.75 + 0.35 * step( 0.5, fract( r * 11.0 ) );
        c = mix( c, vec3( 0.045 ) * ring, cover );
        surfRough = mix( surfRough, 0.45, cover );
      }
      float paint = roadPaint( d, s, vRoad.z, kind, ( flags & 16 ) != 0, ( flags & 32 ) != 0 );
      float worn = smoothstep( 0.2, 0.62, t.r * 0.55 + fine.r * 0.75 );
      c = mix( c, vec3( 0.52, 0.51, 0.47 ), paint * ( 0.35 + 0.6 * worn ) );
      surfRough = mix( surfRough, 0.6, paint * 0.7 );
    } else if ( kind == ${ROAD_KIND.old} ) {
      // Caniveau central des vieilles rues.
      c *= 1.0 - 0.3 * exp( - d * d * 22.0 );
    } else if ( kind == ${ROAD_KIND.dirt} ) {
      c *= 1.0 - 0.28 * exp( - pow( ( a - 0.8 ) * 3.0, 2.0 ) );
      hollow = max( hollow, exp( - pow( ( a - 0.8 ) * 3.0, 2.0 ) ) );
    }
  }

  // Sol mouillé : plus sombre, plus lisse, flaques dans les creux.
  float flatness = smoothstep( 0.985, 0.999, normalize( vWorldNormal ).y );
  float soak = layer == ${LAYER.grass} || layer == ${LAYER.sand} ? 0.35 : 1.0;
  float puddle = smoothstep( 0.5, 0.66, fine.a * 0.55 + macro.a * 0.45 + hollow * 0.12 ) * uWet * flatness * soak;
  c *= mix( 1.0, 0.5, uWet * soak );
  surfRough = mix( surfRough, 0.34, uWet * 0.85 * soak );
  surfRough = mix( surfRough, 0.05, puddle );
  surfSlope *= 1.0 - puddle * 0.94;
  c *= 1.0 - puddle * 0.25;
  if ( uFine * uWet > 0.0 && gl_FragCoord.w > 0.03 ) surfSlope += ripples( vWorldPos.xz ) * ( 0.08 + 0.42 * puddle ) * flatness * soak * step( 0.5, coverHere.x );
  return c;
}
`;

const SOLID_PARS = /* glsl */ `
vec3 solidColor() {
  int layer = int( vTint.a + 0.5 );
  surfEmit = vec3( 0.0 );
  surfSlope = vec2( 0.0 );
  surfMetal = 0.0;
  surfRough = 0.82;
  vec3 c = vTint.rgb;
  if ( layer == ${LAYER.foliage} ) {
    vec4 t = texture( uSurfaces, vec3( vSurfUv / 2.6, ${LAYER.hedge}.0 ) );
    c *= t.r * 2.5;
    surfSlope = ( t.gb - 0.5 ) * 1.6;
    surfRough = mix( 0.85, 0.5, uWet );
  } else if ( layer < ${LAYER_SIZE.length} ) {
    vec4 t = texture( uSurfaces, vec3( vSurfUv / LAYER_SIZE[ layer ], float( layer ) ) );
    float macro = texture( uSurfaces, vec3( vSurfUv / 23.0, 0.0 ) ).r;
    c *= layer == 0 ? 0.88 + 0.24 * macro : t.r * 2.25 * ( 0.84 + 0.32 * macro );
    surfSlope = layer == 0 ? vec2( 0.0 ) : ( t.gb - 0.5 ) * 0.9;
    if ( layer == ${LAYER.corrugated} ) { surfRough = 0.5; surfMetal = 0.35; }
    c *= mix( 1.0, 0.72, uWet );
    surfRough = mix( surfRough, 0.42, uWet );
  } else if ( layer == ${LAYER.railing} ) {
    vec2 q = vec2( vSurfUv.x * 7.0, vSurfUv.y );
    float w = fwidth( q.x );
    float bar = smoothstep( 0.17 + w, 0.17, abs( fract( q.x ) - 0.5 ) );
    float cover = mix( bar, 0.34, smoothstep( 0.4, 1.1, w ) );
    float rail = step( 0.86, fract( vSurfUv.y * 1.0 + 0.0001 ) );
    surfAlpha = max( cover, rail );
    if ( surfAlpha < 0.06 ) discard;
    surfRough = 0.5;
    surfMetal = 0.4;
  } else if ( layer == ${LAYER.lattice} || layer == ${LAYER.fence} ) {
    float scale = layer == ${LAYER.lattice} ? 0.55 : 9.0;
    vec2 q = vec2( vSurfUv.x + vSurfUv.y, vSurfUv.x - vSurfUv.y ) * scale;
    vec2 w = fwidth( q );
    float wide = layer == ${LAYER.lattice} ? 0.075 : 0.09;
    vec2 l = smoothstep( vec2( wide ) + w, vec2( wide ), abs( fract( q ) - 0.5 ) );
    float cover = mix( max( l.x, l.y ), wide * 3.4, smoothstep( 0.35, 0.9, max( w.x, w.y ) ) );
    surfAlpha = cover;
    if ( surfAlpha < 0.06 ) discard;
    surfRough = 0.55;
    surfMetal = 0.3;
  } else if ( layer == ${LAYER.glass} ) {
    surfRough = 0.08;
    surfMetal = 0.15;
  } else if ( layer == ${LAYER.light} ) {
    surfEmit = c * uNight * 5.0;
  } else if ( layer == ${LAYER.lamp} ) {
    surfEmit = c * 3.0;
  } else if ( layer == ${LAYER.metal} ) {
    surfRough = 0.42;
    surfMetal = 0.6;
  } else {
    surfRough = 0.55;
  }
  return c;
}
`;

/** Perturbe la normale à partir des pentes lues dans la texture, sans tangentes. */
const NORMAL = /* glsl */ `
#ifndef CITY_LITE
if ( dot( surfSlope, surfSlope ) > 0.00001 ) {
  vec3 q0 = dFdx( - vViewPosition );
  vec3 q1 = dFdy( - vViewPosition );
  vec2 st0 = dFdx( vSurfUv );
  vec2 st1 = dFdy( vSurfUv );
  vec3 q1p = cross( q1, normal );
  vec3 q0p = cross( normal, q0 );
  vec3 tangent = q1p * st0.x + q0p * st1.x;
  vec3 bitangent = q1p * st0.y + q0p * st1.y;
  float det = max( dot( tangent, tangent ), dot( bitangent, bitangent ) );
  float k = det == 0.0 ? 0.0 : inversesqrt( det );
  normal = normalize( normal + ( tangent * surfSlope.x + bitangent * surfSlope.y ) * k );
}
#endif
`;

function make(ground: boolean): MeshStandardMaterial {
  // Grilles et treillis : leur couverture partielle passe par l'anticrénelage, sans grésillement au loin.
  const m = new MeshStandardMaterial({ roughness: 1, metalness: 0, shadowSide: DoubleSide, alphaToCoverage: !ground });
  m.onBeforeCompile = (shader): void => {
    applyCityLight(shader);
    Object.assign(shader.uniforms, cityUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERTEX_PARS}${ground ? 'attribute vec4 road;\nvarying vec4 vRoad;\nvarying vec3 vWorldNormal;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERTEX_MAIN}${ground ? 'vRoad = road;\nvWorldNormal = normal;' : WIND}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${ground ? 'varying vec3 vWorldNormal;\n' : ''}${COMMON}`)
      .replace('void main() {', `${ground ? GROUND_PARS : SOLID_PARS}\nvoid main() {`)
      .replace('#include <color_fragment>', ground ? 'diffuseColor.rgb = groundColor();' : 'diffuseColor.rgb = solidColor();\ndiffuseColor.a = surfAlpha;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = surfRough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = surfMetal;')
      .replace('#include <normal_fragment_maps>', NORMAL)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += surfEmit;');
    if (ground) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
if ( uWet * uLampPower > 0.0 ) {
  reflectedLight.indirectSpecular += lampReflections( vWorldPos, inverseTransformDirection( normal, viewMatrix ), roughnessFactor ) * coverHere.x;
}
if ( uFine * uWet > 0.0 && uBeaconCount > 0 ) reflectedLight.indirectSpecular += beaconReflections( vWorldPos, inverseTransformDirection( normal, viewMatrix ), roughnessFactor );`,
      );
    }
  };
  nameProgram(m, ground ? 'city-ground' : 'city-solid');
  return m;
}

export const makeGroundMaterial = (): MeshStandardMaterial => make(true);
export const makeSolidMaterial = (): MeshStandardMaterial => make(false);
