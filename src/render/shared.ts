import {
  Color, DataTexture, LinearFilter, RedFormat, RepeatWrapping, RGBAFormat, Vector3, Vector4, type IUniform, type Material, type Texture, type WebGLProgramParametersWithUniforms,
} from 'three';
import { NODES, TUNNEL } from '../config/city';
import { Rng } from '../core/rng';

/** Nombre de lumières mobiles peu coûteuses (gyrophares, enseignes proches). */
export const BEACONS = 4;

const black = new DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, RGBAFormat);
black.magFilter = black.minFilter = LinearFilter;
black.needsUpdate = true;

/** Côté de la table de bruit (cases). */
const NOISE = 64;

/** Bruit tiré une fois pour toutes : une lecture remplace quatre tirages par pixel dans les nuages et la fumée. */
function makeNoise(): DataTexture {
  const rng = new Rng('bruit');
  const t = new DataTexture(Uint8Array.from({ length: NOISE * NOISE }, () => rng.int(0, 255)), NOISE, NOISE, RedFormat);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = t.minFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** Bruit de valeur lissé, une unité par case. */
export const NOISE_GLSL = /* glsl */ `
uniform sampler2D uNoise;
float noise( vec2 p ) {
  vec2 i = floor( p );
  vec2 f = p - i;
  return texture2D( uNoise, ( i + f * f * ( 3.0 - 2.0 * f ) + 0.5 ) / ${NOISE.toFixed(1)} ).r;
}
`;

/** Part des reflets du ciel qui reste dans un lieu couvert. */
export const INDOOR_SKY = 0.12;

/** Hauteur maximale codée dans le canal alpha de la carte des lampadaires (m). */
export const LAMP_MAP_HEIGHT = 64;

/** Uniformes communs à toutes les matières du jeu : un seul objet, partagé par référence. */
export const shared = {
  uTime: { value: 0 } as IUniform<number>,
  /** Sol mouillé, de 0 à 1. */
  uWet: { value: 0 } as IUniform<number>,
  /** Reflets fins du sol mouillé : 1 si la qualité le permet. */
  uFine: { value: 1 } as IUniform<number>,
  /** 0 le jour, 1 la nuit. */
  uNight: { value: 0 } as IUniform<number>,
  /** Lumière moyenne reçue du ciel par la fumée et la pluie. */
  uAir: { value: new Color(1, 1, 1) } as IUniform<Color>,
  /** Lumière des lampadaires vue de dessus : couleur, et altitude du sol dans l'alpha. */
  uLampMap: { value: black as Texture } as IUniform<Texture>,
  /** Origine (x, z) et échelle (1 / taille) de cette carte. */
  uLampRect: { value: new Vector4(0, 0, 1, 1) } as IUniform<Vector4>,
  uLampPower: { value: 0 } as IUniform<number>,
  /** Éclairage permanent des lieux couverts : 1 en jeu, moins dans le garage des menus. */
  uIndoor: { value: 1 } as IUniform<number>,
  /** Volumes couverts : altitude du plafond, obscurité, éclairage intérieur, pied des murs. */
  uCoverMap: { value: black as Texture } as IUniform<Texture>,
  /** Position (xyz) et portée (w) des lumières mobiles, puis leur couleur. */
  uBeaconPos: { value: Array.from({ length: BEACONS }, () => new Vector4(0, -1000, 0, 1)) },
  uBeaconColor: { value: Array.from({ length: BEACONS }, () => new Color(0, 0, 0)) },
  /** Lumières mobiles allumées : les suivantes ne sont pas calculées. */
  uBeaconCount: { value: 0 } as IUniform<number>,
  /** Phares du joueur : milieu des deux optiques, axe du faisceau, axe latéral, puissance gauche et droite. */
  uHeadPos: { value: new Vector3(0, -1000, 0) } as IUniform<Vector3>,
  uHeadDir: { value: new Vector3(0, 0, 1) } as IUniform<Vector3>,
  uHeadSide: { value: new Vector3(1, 0, 0) } as IUniform<Vector3>,
  uHeadPower: { value: new Vector3(0, 0, 0.55) } as IUniform<Vector3>,
};

export const emptyLampMap = black;

/** Table de bruit commune au ciel et à la fumée. */
export const noiseMap: IUniform<Texture> = { value: makeNoise() };

/** Compte les lumières mobiles allumées. À appeler avant chaque image. */
export function countBeacons(): void {
  let n = 0;
  shared.uBeaconColor.value.forEach((c, i) => {
    if (c.r + c.g + c.b > 0) n = i + 1;
  });
  shared.uBeaconCount.value = n;
}

/** Finesse des calculs de lumière, fixée par le niveau de qualité : en changer recompile les matières. */
export const shading = {
  /** Calculs simplifiés : ni relief fin, ni reflet du soleil sur les matières mates. */
  lite: false,
  /** Lectures de la carte d'ombre par pixel. */
  shadowTaps: 5,
};

/** Lignes ajoutées en tête des shaders du décor et des voitures. */
const defines = (): string => `${shading.lite ? '#define CITY_LITE\n' : ''}#define SHADOW_TAPS ${shading.shadowTaps}\n`;

/** Donne à une matière un nom de programme propre à la finesse en cours. */
export function nameProgram(m: Material, name: string): void {
  m.customProgramCacheKey = (): string => `${name}${shading.lite ? '-lite' : ''}-${shading.shadowTaps}`;
}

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

/** Lumière de la ville en un point : utilisable dans les deux étages d'un shader. */
export const CITY_LIGHT = /* glsl */ `
#define BEACONS ${BEACONS}
uniform vec3 uAir;
uniform float uTime;
uniform float uWet;
uniform float uNight;
uniform sampler2D uLampMap;
uniform vec4 uLampRect;
uniform float uLampPower;
uniform float uIndoor;
uniform sampler2D uCoverMap;
uniform vec4 uBeaconPos[ BEACONS ];
uniform vec3 uBeaconColor[ BEACONS ];
uniform int uBeaconCount;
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

/** Carte des lampadaires en un point : couleur, et altitude du sol. */
vec4 cityLamp( vec3 p ) {
  return texture2D( uLampMap, ( p.xz - uLampRect.xy ) * uLampRect.zw );
}

/** Part de ciel visible, puis éclairage intérieur permanent : tunnel, parkings, hangars. */
vec2 cityCover( vec3 p, vec4 lamp ) {
  if ( p.y < ${(TUNNEL.ceiling + 0.5).toFixed(2)} ) {
    float t = smoothstep( ${(NODES.tw[0] - 1).toFixed(1)}, ${(NODES.tw[0] + 15).toFixed(1)}, p.x ) * ( 1.0 - smoothstep( ${(NODES.te[0] - 15).toFixed(1)}, ${(NODES.te[0] + 1).toFixed(1)}, p.x ) );
    float rows = 0.72 + 0.28 * cos( ( p.x - ${(NODES.tw[0] + 4).toFixed(1)} ) * 0.6981 );
    return vec2( mix( 1.0, 0.05, t ), t * rows * 0.62 );
  }
  vec4 c = texture2D( uCoverMap, ( p.xz - uLampRect.xy ) * uLampRect.zw );
  float ground = lamp.a * ${LAMP_MAP_HEIGHT.toFixed(1)};
  float inside = c.g * step( p.y, c.r * ${LAMP_MAP_HEIGHT.toFixed(1)} + 0.12 );
  float foot = 1.0 - 0.5 * c.a * exp( - max( 0.0, p.y - ground ) * 0.32 );
  return vec2( mix( foot, ${INDOOR_SKY.toFixed(2)}, inside ), c.b * inside );
}

/** Lumière reçue des lampadaires et des lumières mobiles, pour une normale donnée. */
vec3 cityIrradiance( vec3 p, vec3 n, vec4 lamp ) {
  vec3 light = vec3( 0.0 );
  if ( uLampPower > 0.0 ) {
    float above = max( 0.0, p.y - lamp.a * ${LAMP_MAP_HEIGHT.toFixed(1)} );
    light = lamp.rgb * lamp.rgb * uLampPower * ( 0.62 + 0.38 * n.y ) * exp( - max( 0.0, above - 3.5 ) * 0.26 );
  }
  for ( int i = 0; i < BEACONS; i ++ ) {
    if ( i >= uBeaconCount ) break;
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

/** Lectures faites une seule fois par pixel, puis partagées par tout le shader. */
const FRAGMENT_PARS = `varying vec3 vWorldPos;\nvec4 lampHere;\nvec2 coverHere;\n${CITY_LIGHT}`;

const FRAGMENT_START = /* glsl */ `
lampHere = cityLamp( vWorldPos );
coverHere = cityCover( vWorldPos, lampHere );
`;

const FRAGMENT_LIGHT = /* glsl */ `
{
  vec3 worldN = inverseTransformDirection( normal, viewMatrix );
  reflectedLight.indirectDiffuse *= coverHere.x;
  reflectedLight.indirectSpecular *= coverHere.x;
  vec3 local = cityIrradiance( vWorldPos, worldN, lampHere ) + vec3( 1.0, 0.8, 0.55 ) * coverHere.y * uIndoor * ( 1.5 + 0.7 * abs( worldN.y ) );
  reflectedLight.indirectDiffuse += local * BRDF_Lambert( material.diffuseColor );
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
  shader.fragmentShader = defines() + shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${FRAGMENT_PARS}`)
    .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${FRAGMENT_START}`)
    .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${FRAGMENT_LIGHT}`);
}
