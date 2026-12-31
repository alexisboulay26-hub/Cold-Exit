import { BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, MeshDepthMaterial, MeshStandardMaterial, type Matrix4, type WebGLProgramParametersWithUniforms } from 'three';
import { FIGURE as F, GAIT as G, type Outfit } from '../config/people';
import { buildFigure, PART, TONE } from '../world/figure';
import { castNearShadow } from './shadows';
import { applyCityLight, nameProgram } from './shared';

const num = (v: number): string => v.toFixed(4);
const pair = (v: readonly number[]): string => `mix( ${num(v[0])}, ${num(v[1])}, run )`;

/** Squelette : chaque sommet tourne autour du genou ou du coude, puis de la hanche ou de l'épaule. */
const SKELETON = /* glsl */ `
attribute vec3 aKind;
/** Phase de la foulée, allure (0 : arrêt, 1 : marche, 2 : course), plongeon (0 à 1), accessoires. */
attribute vec4 iAnim;

vec3 turnX( vec3 p, float y, float a ) {
  float c = cos( a );
  float s = sin( a );
  p.y -= y;
  return vec3( p.x, c * p.y - s * p.z + y, s * p.y + c * p.z );
}

/** Pose un point (w = 1) ou une direction (w = 0). */
vec3 poseLimb( vec3 p, float w ) {
  float part = floor( aKind.x + 0.5 );
  float move = min( iAnim.y, 1.0 );
  float run = clamp( iAnim.y - 1.0, 0.0, 1.0 );
  float dive = iAnim.z;
  bool left = part == ${PART.armL}.0 || part == ${PART.foreArmL}.0 || part == ${PART.legL}.0 || part == ${PART.shinL}.0;
  float phase = iAnim.x + ( left ? 0.0 : 3.14159265 );
  if ( part >= ${PART.legL}.0 ) {
    float swing = move * ${pair(G.thigh)} * ( sin( phase ) + 0.12 * run );
    float bend = move * ${pair(G.knee)} * pow( max( 0.0, cos( phase - 0.35 ) ), 1.4 ) + 0.12 * run * move;
    swing = mix( swing, left ? - 0.35 : 0.1, dive );
    bend = mix( bend, left ? 0.7 : 0.15, dive );
    if ( part == ${PART.shinL}.0 || part == ${PART.shinR}.0 ) p = turnX( p, ${num(F.knee)} * w, bend );
    p = turnX( p, ${num(F.hip.y)} * w, - swing );
  } else {
    if ( part >= ${PART.armL}.0 ) {
      float swing = - move * ${pair(G.arm)} * sin( phase ) - 0.15 * run * move;
      float bend = mix( 0.12, ${pair(G.elbow)}, move );
      swing = mix( swing, 2.75, dive );
      bend = mix( bend, 0.25, dive );
      if ( part == ${PART.foreArmL}.0 || part == ${PART.foreArmR}.0 ) p = turnX( p, ${num(F.elbow)} * w, - bend );
      p = turnX( p, ${num(F.shoulder.y)} * w, - swing );
    }
    float t = move * ${pair(G.twist)} * sin( iAnim.x ) * ( 1.0 - dive );
    p = vec3( cos( t ) * p.x - sin( t ) * p.z, p.y, sin( t ) * p.x + cos( t ) * p.z );
    p = turnX( p, ${num(F.waist)} * w, move * ${pair(G.lean)} * ( 1.0 - dive ) );
  }
  return p;
}

vec3 poseVertex( vec3 p ) {
  float flags = floor( iAnim.w + 0.5 );
  // Accessoire absent : ses sommets se rejoignent, ses triangles disparaissent.
  if ( aKind.z > 0.5 && mod( floor( flags / aKind.z ), 2.0 ) < 0.5 ) return vec3( 0.0, 1.1, 0.0 );
  float move = min( iAnim.y, 1.0 );
  float run = clamp( iAnim.y - 1.0, 0.0, 1.0 );
  p = poseLimb( p, 1.0 );
  p.y += move * ${pair(G.bounce)} * abs( sin( iAnim.x ) ) * ( 1.0 - iAnim.z );
  return p;
}
`;

const TONES = /* glsl */ `
attribute vec4 iTones;
varying vec3 vTone;
vec3 unpackTone( float c ) {
  return pow( vec3( floor( c / 65536.0 ), mod( floor( c / 256.0 ), 256.0 ), mod( c, 256.0 ) ) / 255.0, vec3( 2.2 ) );
}
`;

const PICK_TONE = /* glsl */ `
{
  float tone = floor( aKind.y + 0.5 );
  vTone = tone == ${TONE.skin}.0 ? unpackTone( iTones.x ) : tone == ${TONE.hair}.0 ? unpackTone( iTones.y ) : tone == ${TONE.top}.0 ? unpackTone( iTones.z )
    : tone == ${TONE.low}.0 ? unpackTone( iTones.w ) : tone == ${TONE.shoe}.0 ? vec3( 0.035, 0.032, 0.03 ) : unpackTone( iTones.w ) * 0.55 + 0.012;
}
`;

const deform = (shader: WebGLProgramParametersWithUniforms): void => {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${SKELETON}`)
    .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize( poseLimb( normal, 0.0 ) );')
    .replace('#include <begin_vertex>', 'vec3 transformed = poseVertex( position );');
};

/** Toutes les personnes à l'image, en un seul appel de rendu. `begin()`, un `add()` par personne, `end()`. */
export class People {
  readonly mesh: InstancedMesh<BufferGeometry, MeshStandardMaterial>;
  private readonly depth: MeshDepthMaterial;
  private readonly anim: InstancedBufferAttribute;
  private readonly tones: InstancedBufferAttribute;
  private readonly capacity: number;

  constructor(capacity: number) {
    this.capacity = capacity;
    const f = buildFigure();
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(f.positions, 3));
    g.setAttribute('normal', new BufferAttribute(f.normals, 3));
    g.setAttribute('aKind', new BufferAttribute(f.kinds, 3));
    g.setIndex(new BufferAttribute(f.indices, 1));
    g.setDrawRange(0, f.detailed);
    this.anim = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(DynamicDrawUsage);
    this.tones = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(DynamicDrawUsage);
    g.setAttribute('iAnim', this.anim);
    g.setAttribute('iTones', this.tones);
    const material = new MeshStandardMaterial({ roughness: 0.86, metalness: 0 });
    material.onBeforeCompile = (shader) => {
      applyCityLight(shader);
      deform(shader);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${TONES}`)
        .replace('vec3 transformed = poseVertex( position );', `vec3 transformed = poseVertex( position );\n${PICK_TONE}`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vTone;')
        .replace('#include <color_fragment>', 'diffuseColor.rgb *= vTone;');
    };
    nameProgram(material, 'personne');
    this.depth = new MeshDepthMaterial({ side: DoubleSide });
    this.depth.onBeforeCompile = deform;
    this.depth.customProgramCacheKey = () => 'personne-ombre';
    this.mesh = new InstancedMesh(g, material, capacity);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.customDepthMaterial = this.depth;
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.count = 0;
    castNearShadow(this.mesh, f.detailed, f.indices.length - f.detailed);
  }

  begin(): void {
    this.mesh.count = 0;
  }

  /** `gait` : 0 à l'arrêt, 1 à la marche, 2 en courant. `phase` avance de 2π par foulée. */
  add(matrix: Matrix4, outfit: Outfit, phase: number, gait: number, dive = 0): void {
    const i = this.mesh.count;
    if (i >= this.capacity) return;
    this.mesh.count = i + 1;
    this.mesh.setMatrixAt(i, matrix);
    this.anim.setXYZW(i, phase, gait, dive, outfit.look);
    this.tones.setXYZW(i, outfit.skin, outfit.hair, outfit.top, outfit.low);
  }

  end(): void {
    const n = this.mesh.count;
    this.mesh.visible = n > 0;
    if (n === 0) return;
    for (const a of [this.mesh.instanceMatrix as InstancedBufferAttribute, this.anim, this.tones]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, n * a.itemSize);
      a.needsUpdate = true;
    }
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.depth.dispose();
    this.mesh.dispose();
  }
}
