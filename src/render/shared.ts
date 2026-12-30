import { Color, DataTexture, LinearFilter, RGBAFormat, Vector3, Vector4, type IUniform, type Texture, type WebGLProgramParametersWithUniforms } from 'three';

/** Nombre de lumières mobiles peu coûteuses (gyrophares, enseignes proches). */
export const BEACONS = 4;

const black = new DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, RGBAFormat);
black.magFilter = black.minFilter = LinearFilter;
black.needsUpdate = true;

/** Hauteur maximale codée dans le canal alpha de la carte des lampadaires (m). */
export const LAMP_MAP_HEIGHT = 64;

/** Uniformes communs à toutes les matières du jeu : un seul objet, partagé par référence. */
export const shared = {
  uTime: { value: 0 } as IUniform<number>,
  /** Sol mouillé, de 0 à 1. */
  uWet: { value: 0 } as IUniform<number>,
  /** 0 le jour, 1 la nuit. */
  uNight: { value: 0 } as IUniform<number>,
  /** Lumière des lampadaires vue de dessus : couleur, et altitude du sol dans l'alpha. */
  uLampMap: { value: black as Texture } as IUniform<Texture>,
  /** Origine (x, z) et échelle (1 / taille) de cette carte. */
  uLampRect: { value: new Vector4(0, 0, 1, 1) } as IUniform<Vector4>,
  uLampPower: { value: 0 } as IUniform<number>,
  /** Position (xyz) et portée (w) des lumières mobiles, puis leur couleur. */
  uBeaconPos: { value: Array.from({ length: BEACONS }, () => new Vector4(0, -1000, 0, 1)) },
  uBeaconColor: { value: Array.from({ length: BEACONS }, () => new Color(0, 0, 0)) },
  /** Phares du joueur : milieu des deux optiques, axe du faisceau, axe latéral, puissance gauche et droite. */
  uHeadPos: { value: new Vector3(0, -1000, 0) } as IUniform<Vector3>,
  uHeadDir: { value: new Vector3(0, 0, 1) } as IUniform<Vector3>,
  uHeadSide: { value: new Vector3(1, 0, 0) } as IUniform<Vector3>,
  uHeadPower: { value: new Vector3(0, 0, 0.55) } as IUniform<Vector3>,
};

export const emptyLampMap = black;

const VERTEX_PARS = /* glsl */ `
varying vec3 vWorldPos;
`;

const VERTEX_MAIN = /* glsl */ `
{
  vec4 wp = vec4( transformed, 1.0 );
  #ifdef USE_INSTANCING
    wp = instanceMatrix * wp;
  #endif
  vWorldPos = ( modelMatrix * wp ).xyz;
}
`;

const FRAGMENT_PARS = /* glsl */ `
#define BEACONS ${BEACONS}
varying vec3 vWorldPos;
uniform float uTime;
uniform float uWet;
uniform float uNight;
uniform sampler2D uLampMap;
uniform vec4 uLampRect;
uniform float uLampPower;
uniform vec4 uBeaconPos[ BEACONS ];
uniform vec3 uBeaconColor[ BEACONS ];
uniform vec3 uHeadPos;
uniform vec3 uHeadDir;
uniform vec3 uHeadSide;
uniform vec3 uHeadPower;

/** Faisceau d'un phare : large et bas, coupé net au-dessus de l'horizon. */
float headBeam( vec3 d, float offset ) {
  float f = max( dot( d, uHeadDir ), 0.001 );
  float a = ( dot( d, uHeadSide ) - offset ) / f;
  float v = d.y / f - uHeadDir.y;
  return exp( - a * a * 7.5 ) * smoothstep( 0.075, - 0.03, v ) * ( 0.35 + 0.65 * smoothstep( - 0.42, - 0.05, v ) );
}

/** Lumière reçue des lampadaires et des lumières mobiles, pour une normale donnée. */
vec3 cityIrradiance( vec3 p, vec3 n ) {
  vec4 lamp = texture2D( uLampMap, ( p.xz - uLampRect.xy ) * uLampRect.zw );
  float above = max( 0.0, p.y - lamp.a * ${LAMP_MAP_HEIGHT.toFixed(1)} );
  float facing = 0.62 + 0.38 * n.y;
  vec3 light = lamp.rgb * lamp.rgb * uLampPower * facing * exp( - max( 0.0, above - 3.5 ) * 0.26 );
  for ( int i = 0; i < BEACONS; i ++ ) {
    vec3 d = uBeaconPos[ i ].xyz - p;
    float r = length( d );
    float k = clamp( 1.0 - r / uBeaconPos[ i ].w, 0.0, 1.0 );
    light += uBeaconColor[ i ] * k * k * max( 0.0, 0.25 + 0.75 * dot( n, d / max( r, 0.01 ) ) );
  }
  if ( uHeadPower.x + uHeadPower.y > 0.0 ) {
    vec3 d = p - uHeadPos;
    float f = dot( d, uHeadDir );
    if ( f > 0.0 && f < 95.0 ) {
      float beam = headBeam( d, uHeadPower.z ) * uHeadPower.x + headBeam( d, - uHeadPower.z ) * uHeadPower.y;
      float falloff = smoothstep( 0.0, 1.2, f ) * ( 1.0 - f / 95.0 ) / ( 1.0 + f * f * 0.0075 );
      light += vec3( 1.0, 0.9, 0.72 ) * beam * falloff * ( 0.3 + 0.7 * max( 0.0, dot( n, - normalize( d ) ) * 2.2 ) );
    }
  }
  return light;
}
`;

const FRAGMENT_LIGHT = /* glsl */ `
{
  vec3 worldN = inverseTransformDirection( normal, viewMatrix );
  reflectedLight.indirectDiffuse += cityIrradiance( vWorldPos, worldN ) * BRDF_Lambert( material.diffuseColor );
}
`;

/**
 * Branche une matière standard sur l'éclairage de la ville : position monde, carte des lampadaires,
 * gyrophares. Les autres modifications de shader s'ajoutent ensuite.
 */
export function applyCityLight(shader: WebGLProgramParametersWithUniforms): void {
  Object.assign(shader.uniforms, shared);
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${VERTEX_PARS}`)
    .replace('#include <project_vertex>', `#include <project_vertex>\n${VERTEX_MAIN}`);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${FRAGMENT_PARS}`)
    .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${FRAGMENT_LIGHT}`);
}
