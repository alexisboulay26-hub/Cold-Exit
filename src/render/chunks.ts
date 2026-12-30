import { ShaderChunk } from 'three';

/**
 * Adapte les morceaux de shader partagés par toutes les matières :
 * - la brume est appliquée en lumière linéaire, avant la conversion d'exposition, pour que le ciel,
 *   le décor et les halos se fondent exactement ;
 * - la conversion d'exposition est la nôtre, identique avec ou sans chaîne HDR.
 */
export const TONE_MAPPING = /* glsl */ `
vec3 coldGrade( vec3 c ) {
  c *= toneMappingExposure;
  c = ( c * ( 2.51 * c + 0.03 ) ) / ( c * ( 2.43 * c + 0.59 ) + 0.14 );
  c = clamp( c, 0.0, 1.0 );
  float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
  // Ombres un peu froides, hautes lumières un peu chaudes.
  c *= mix( vec3( 0.93, 1.0, 1.09 ), vec3( 1.02, 1.0, 0.965 ), smoothstep( 0.02, 0.6, l ) );
  return clamp( mix( vec3( l ), c, 1.07 ), 0.0, 1.0 );
}
`;

let patched = false;

export function patchShaderChunks(): void {
  if (patched) return;
  patched = true;
  ShaderChunk.fog_fragment = '';
  ShaderChunk.opaque_fragment += /* glsl */ `
#ifdef USE_FOG
  float fogAmount = 1.0 - exp( - fogDensity * vFogDepth );
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogAmount );
#endif
`;
  ShaderChunk.tonemapping_pars_fragment = ShaderChunk.tonemapping_pars_fragment.replace(
    /vec3 CustomToneMapping\( vec3 color \) \{ return color; \}/,
    `${TONE_MAPPING}\nvec3 CustomToneMapping( vec3 color ) { return coldGrade( color ); }`,
  );
  if (!ShaderChunk.tonemapping_pars_fragment.includes('coldGrade')) throw new Error('chaîne de rendu : morceau de shader introuvable');
}
