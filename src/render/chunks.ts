import { ShaderChunk } from 'three';

/** Version légère : au-delà de cette rugosité, le reflet du soleil n'est plus calculé. */
const LITE_GLOSS = 0.6;

/** Conversion d'exposition du jeu, identique avec ou sans chaîne HDR. */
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

/** Points d'un disque, répartis en tournesol. */
const disk = (n: number): string =>
  Array.from({ length: n }, (_, i) => {
    const r = Math.sqrt((i + 0.5) / n);
    const a = i * 2.399963229728653;
    return `vec2( ${(Math.cos(a) * r).toFixed(5)}, ${(Math.sin(a) * r).toFixed(5)} )`;
  }).join(', ');

/** Ombre douce : le disque tourne d'un pixel à l'autre. Une seule rotation, ou une seule lecture en version légère. */
const SHADOW_READS = /* glsl */ `
#if SHADOW_TAPS <= 1
  shadow = texture( shadowMap, shadowCoord.xyz );
#else
  float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;
  vec2 turn = vec2( cos( phi ), sin( phi ) );
  mat2 spin = mat2( turn.x, turn.y, - turn.y, turn.x );
  vec2 radius = vec2( shadowRadius ) / shadowMapSize;
  shadow = 0.0;
  for ( int i = 0; i < SHADOW_TAPS; i ++ ) shadow += texture( shadowMap, vec3( shadowCoord.xy + spin * SHADOW_DISK[ i ] * radius, shadowCoord.z ) );
  shadow /= float( SHADOW_TAPS );
#endif
`;

const SHADOW_PARS = /* glsl */ `
#ifndef SHADOW_TAPS
  #define SHADOW_TAPS 5
#endif
#if SHADOW_TAPS == 3
  const vec2 SHADOW_DISK[ 3 ] = vec2[]( ${disk(3)} );
#elif SHADOW_TAPS == 5
  const vec2 SHADOW_DISK[ 5 ] = vec2[]( ${disk(5)} );
#endif
`;

/** Remplace un passage d'un morceau de shader de Three.js, et refuse de continuer s'il a changé. */
function swap(chunk: keyof typeof ShaderChunk, from: string | RegExp, to: string): void {
  const before = ShaderChunk[chunk];
  const after = before.replace(from, () => to);
  if (after === before) throw new Error(`shader : passage introuvable dans ${chunk}`);
  ShaderChunk[chunk] = after;
}

let patched = false;

/**
 * Adapte les morceaux de shader partagés par toutes les matières :
 * - la brume est appliquée en lumière linéaire, avant la conversion d'exposition, pour que le ciel,
 *   le décor et les halos se fondent exactement ;
 * - la conversion d'exposition est la nôtre ;
 * - l'ombre n'est lue que sur les faces tournées vers le soleil, et avec moins de calculs ;
 * - la version légère se passe du reflet du soleil sur les matières mates.
 */
export function patchShaderChunks(): void {
  if (patched) return;
  patched = true;
  swap('shadowmap_pars_fragment', '#ifdef USE_SHADOWMAP', `${SHADOW_PARS}\n#ifdef USE_SHADOWMAP`);
  // Du calcul de la taille d'un pixel d'ombre jusqu'à la moyenne des cinq lectures, dans la fonction des ombres plates.
  swap('shadowmap_pars_fragment', /vec2 texelSize = vec2\( 1\.0 \) \/ shadowMapSize;[\s\S]*?\) \* 0\.2;/, SHADOW_READS);
  swap('shadowmap_pars_fragment', 'float viewDepth = vSunShadowWorldPosition.w;', 'if ( sunLightShadow.shadowIntensity <= 0.0 ) return 1.0;\n\t\t\tfloat viewDepth = vSunShadowWorldPosition.w;');
  swap(
    'lights_fragment_begin',
    'directLight.color *= ( directLight.visible && receiveShadow ) ? getSunShadow( sunShadowMap[ i ], sunLightShadow, UNROLLED_LOOP_INDEX ) : 1.0;',
    'if ( receiveShadow && dot( geometryNormal, directLight.direction ) > 0.0 ) directLight.color *= getSunShadow( sunShadowMap[ i ], sunLightShadow, UNROLLED_LOOP_INDEX );',
  );
  swap('lights_physical_pars_fragment', 'vec3 specularBRDF = BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, material );', /* glsl */ `
	vec3 specularBRDF = vec3( 0.0 );
	#ifdef CITY_LITE
		if ( material.roughness < ${LITE_GLOSS.toFixed(2)} )
	#endif
	specularBRDF = BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, material );
`);
  ShaderChunk.fog_fragment = '';
  ShaderChunk.opaque_fragment += /* glsl */ `
#ifdef USE_FOG
  float fogAmount = 1.0 - exp( - fogDensity * vFogDepth );
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogAmount );
#endif
`;
  swap(
    'tonemapping_pars_fragment',
    'vec3 CustomToneMapping( vec3 color ) { return color; }',
    `${TONE_MAPPING}\nvec3 CustomToneMapping( vec3 color ) { return coldGrade( color ); }`,
  );
}
