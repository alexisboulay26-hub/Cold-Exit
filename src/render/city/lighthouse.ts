import { AdditiveBlending, BufferAttribute, BufferGeometry, DoubleSide, Mesh, ShaderMaterial } from 'three';
import { LANDMARKS } from '../../config/places';
import { VIEW } from '../../config/view';
import { terrainHeight } from '../../world/terrain';
import { shared } from '../shared';

const VERTEX = /* glsl */ `
uniform float uTime;
varying float vAlong;
varying float vAcross;
void main() {
  float a = uTime * ${((Math.PI * 2) / VIEW.lighthouse.period).toFixed(5)};
  float c = cos( a );
  float s = sin( a );
  vec3 p = vec3( position.x * c + position.z * s, position.y, position.z * c - position.x * s );
  vAlong = uv.x;
  vAcross = uv.y;
  gl_Position = projectionMatrix * modelViewMatrix * vec4( p, 1.0 );
}
`;

const FRAGMENT = /* glsl */ `
uniform float uNight;
varying float vAlong;
varying float vAcross;
void main() {
  float soft = 1.0 - abs( vAcross );
  float k = soft * soft * pow( 1.0 - vAlong, 2.2 ) * smoothstep( 0.0, 0.015, vAlong );
  gl_FragColor = vec4( vec3( 1.0, 0.93, 0.78 ) * k * ${VIEW.lighthouse.power.toFixed(2)} * smoothstep( 0.3, 0.9, uNight ), 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** Double faisceau tournant du phare, visible dès le crépuscule. */
export function makeLighthouseBeam(): Mesh<BufferGeometry, ShaderMaterial> {
  const L = VIEW.lighthouse;
  const pos: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  // Deux nappes croisées par faisceau : du volume sans coût.
  for (const way of [1, -1]) {
    for (const flat of [true, false]) {
      const start = pos.length / 3;
      for (const t of [0, 0.25, 0.6, 1]) {
        const half = L.start + (L.end - L.start) * t;
        for (const k of [-1, 0, 1]) {
          pos.push(flat ? half * k : 0, (flat ? 0 : half * k) - t * 6, way * L.length * t);
          uv.push(t, k);
        }
      }
      for (let i = 0; i < 3; i++) {
        for (let k = 0; k < 2; k++) {
          const a = start + i * 3 + k;
          index.push(a, a + 1, a + 4, a, a + 4, a + 3);
        }
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(index);
  const m = new Mesh(
    g,
    new ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: { uTime: shared.uTime, uNight: shared.uNight },
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
    }),
  );
  const { x, z, height } = LANDMARKS.lighthouse;
  m.position.set(x, terrainHeight(x, z) + height - 1.4, z);
  m.updateMatrix();
  m.frustumCulled = false;
  m.renderOrder = 205;
  return m;
}
