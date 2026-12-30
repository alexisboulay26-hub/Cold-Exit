import { CanvasTexture, Color, DataTexture, DoubleSide, MeshStandardMaterial, NearestFilter, RGBAFormat, SRGBColorSpace, type Texture } from 'three';
import { applyCityLight } from '../shared';
import type { CarTextures } from './carPaint';

const VERTEX_PARS = /* glsl */ `
attribute float aLight;
attribute vec4 iLightsA;
attribute vec4 iLightsB;
varying float vLightId;
varying vec4 vLightsA;
varying vec4 vLightsB;
`;

const EMISSION = /* glsl */ `
{
  float id = floor( vLightId + 0.5 );
  if ( id > 0.5 && abs( vLightId - id ) < 0.02 ) {
    vec3 e;
    if ( id < 1.5 ) e = vec3( 1.0, 0.92, 0.76 ) * vLightsA.x * 7.0;
    else if ( id < 2.5 ) e = vec3( 1.0, 0.92, 0.76 ) * vLightsA.y * 7.0;
    else if ( id < 3.5 ) e = vec3( 1.0, 0.045, 0.03 ) * vLightsA.z * 5.5;
    else if ( id < 4.5 ) e = vec3( 0.95, 0.97, 1.0 ) * vLightsA.w * 2.6;
    else if ( id < 5.5 ) e = vec3( 1.0, 0.36, 0.03 ) * vLightsB.x * 5.0;
    else if ( id < 6.5 ) e = vec3( 1.0, 0.36, 0.03 ) * vLightsB.y * 5.0;
    else if ( id < 7.5 ) e = vec3( 1.0, 0.03, 0.04 ) * vLightsB.z * 11.0;
    else if ( id < 8.5 ) e = vec3( 0.05, 0.16, 1.0 ) * vLightsB.w * 14.0;
    else e = vec3( 1.0, 0.86, 0.6 ) * vLightsA.z * 3.4;
    float pattern = dot( diffuseColor.rgb, vec3( 0.34, 0.5, 0.16 ) );
    totalEmissiveRadiance += e * ( 0.35 + pattern );
  }
}
`;

/** Matière d'une carrosserie : peinture teintée par instance, feux commandés par instance. */
export function makeCarMaterial(tex: CarTextures, anisotropy: number): MeshStandardMaterial {
  const albedo = new CanvasTexture(tex.albedo);
  albedo.colorSpace = SRGBColorSpace;
  const params = new CanvasTexture(tex.params);
  for (const t of [albedo, params]) {
    t.anisotropy = anisotropy;
    t.generateMipmaps = true;
  }
  const m = new MeshStandardMaterial({ map: albedo, roughnessMap: params, metalnessMap: params, roughness: 1, metalness: 1, shadowSide: DoubleSide });
  m.onBeforeCompile = (shader) => {
    applyCityLight(shader);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERTEX_PARS}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLightId = aLight;\nvLightsA = iLightsA;\nvLightsB = iLightsB;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vLightId;\nvarying vec4 vLightsA;\nvarying vec4 vLightsB;')
      // Couleur propre, plus la teinte de l'instance là où la tôle est peinte (canal rouge).
      .replace('#include <color_fragment>', 'diffuseColor.rgb += vColor.rgb * texture2D( roughnessMap, vRoughnessMapUv ).r;')
      .replace('#include <emissivemap_fragment>', EMISSION);
  };
  m.customProgramCacheKey = () => 'voiture';
  return m;
}

/** Matière des roues : pneu, jante, fond, disque, choisis par la coordonnée de texture. */
export function makeWheelMaterial(): MeshStandardMaterial {
  const c = new Color();
  const albedo = new Uint8Array(16);
  [0x55585a, 0xffffff, 0x2a2b2c, 0x9a9c9e].forEach((hex, i) => {
    c.setHex(hex, SRGBColorSpace);
    albedo.set([hex >> 16, (hex >> 8) & 255, hex & 255, 255], i * 4);
  });
  // Vert : rugosité, bleu : métal.
  const params = new Uint8Array([0, 225, 0, 255, 0, 80, 190, 255, 0, 235, 0, 255, 0, 95, 220, 255]);
  const make = (data: Uint8Array): Texture => {
    const t = new DataTexture(data, 4, 1, RGBAFormat);
    t.magFilter = t.minFilter = NearestFilter;
    t.needsUpdate = true;
    return t;
  };
  const map = make(albedo);
  map.colorSpace = SRGBColorSpace;
  const p = make(params);
  const m = new MeshStandardMaterial({ map, roughnessMap: p, metalnessMap: p, roughness: 1, metalness: 1, shadowSide: DoubleSide });
  m.onBeforeCompile = (shader) => {
    applyCityLight(shader);
    // Le caoutchouc garde sa couleur : seule la jante prend la teinte de l'instance.
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      'diffuseColor.rgb *= vMapUv.x > 0.25 && vMapUv.x < 0.5 ? vColor.rgb : vec3( 0.35 );',
    );
  };
  m.customProgramCacheKey = () => 'roue';
  return m;
}
