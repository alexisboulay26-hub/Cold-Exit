import { Mesh, MeshStandardMaterial, PlaneGeometry } from 'three';
import { CITY, NODES } from '../../config/city';
import { applyCityLight, nameProgram } from '../shared';
import { cityUniforms, LAMP_REFLECTIONS } from './surfaceMaterial';

/** Mer et canal : une nappe unique, vagues et reflets calculés par pixel. */
export function makeWater(): Mesh<PlaneGeometry, MeshStandardMaterial> {
  const m = new MeshStandardMaterial({ color: 0x1b3d47, roughness: 0.14, metalness: 0 });
  m.onBeforeCompile = (shader): void => {
    applyCityLight(shader);
    Object.assign(shader.uniforms, { uLampHeads: cityUniforms.uLampHeads, uSurfaces: cityUniforms.uSurfaces });
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `uniform highp sampler2DArray uSurfaces;\n${LAMP_REFLECTIONS}\nvoid main() {
  // Les rampes du tunnel descendent sous le niveau de la mer : pas d'eau à cet endroit.
  if ( abs( vWorldPos.z - ${NODES.tw[1].toFixed(1)} ) < 6.5 && vWorldPos.x > 60.0 && vWorldPos.x < 440.0 && ( vWorldPos.x < 216.0 || vWorldPos.x > 305.0 ) ) discard;`)
      .replace('#include <normal_fragment_maps>', /* glsl */ `
float dist = length( vViewPosition );
vec2 w0 = texture( uSurfaces, vec3( vWorldPos.xz / 23.0 + vec2( uTime * 0.012, uTime * 0.007 ), 0.0 ) ).gb - 0.5;
vec2 w1 = texture( uSurfaces, vec3( vWorldPos.zx / 9.0 + vec2( - uTime * 0.021, uTime * 0.016 ), 0.0 ) ).gb - 0.5;
vec2 slope = ( w0 * 1.6 + w1 * 1.1 ) / ( 1.0 + dist * 0.006 );
vec3 waveN = normalize( vec3( slope.x, 1.0, slope.y ) );
normal = normalize( ( viewMatrix * vec4( waveN, 0.0 ) ).xyz );
`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix( 0.1, 0.3, clamp( length( vViewPosition ) / 500.0, 0.0, 1.0 ) );')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
if ( uLampPower > 0.0 ) reflectedLight.indirectSpecular += lampReflections( vWorldPos, waveN, 0.12 ) * 1.3;`);
  };
  nameProgram(m, 'city-water');
  const mesh = new Mesh(new PlaneGeometry(5200, 5200).rotateX(-Math.PI / 2), m);
  mesh.position.y = CITY.seaLevel;
  mesh.updateMatrix();
  mesh.matrixAutoUpdate = false;
  mesh.receiveShadow = true;
  mesh.renderOrder = 5;
  return mesh;
}
