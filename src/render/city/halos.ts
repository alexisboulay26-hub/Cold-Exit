import { AdditiveBlending, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, ShaderMaterial, type IUniform } from 'three';
import { lampArm } from '../../config/furniture';
import type { City } from '../../world/city';
import { shared } from '../shared';

const VERTEX = /* glsl */ `
attribute vec3 iPos;
attribute vec3 iColor;
/** Taille, puis phase de clignotement (négative : lumière fixe). */
attribute vec2 iData;
uniform float uTime;
uniform float uLampPower;
uniform float uNight;
varying vec2 vUv;
varying vec3 vColor;
void main() {
  vUv = uv * 2.0 - 1.0;
  vec4 c = viewMatrix * vec4( iPos, 1.0 );
  float d = max( 1.0, - c.z );
  float blink = iData.y < 0.0 ? 1.0 : smoothstep( 0.55, 0.75, sin( uTime * 3.4 + iData.y ) );
  float on = iData.y < 0.0 ? clamp( uLampPower, 0.0, 1.0 ) : ( 0.25 + 0.75 * uNight ) * blink;
  // Un halo garde une taille minimale au loin : la perspective des rues reste lisible.
  float size = iData.x * ( 1.0 + d * 0.0045 );
  c.xy += position.xy * size;
  c.z += 0.35;
  vColor = iColor * on * exp( - d * 0.0016 );
  gl_Position = on > 0.004 ? projectionMatrix * c : vec4( 0.0, 0.0, 2.0, 1.0 );
}
`;

const FRAGMENT = /* glsl */ `
varying vec2 vUv;
varying vec3 vColor;
void main() {
  float r = length( vUv );
  float a = exp( - r * r * 9.0 ) * 0.55 + exp( - r * r * 90.0 ) * 1.6;
  a *= smoothstep( 1.0, 0.6, r );
  gl_FragColor = vec4( vColor * a, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** Halos des lampadaires et feux de signalisation des grues : un seul appel de rendu. */
export class Halos {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private readonly data: InstancedBufferAttribute;

  constructor(city: City) {
    const pos: number[] = [];
    const color: number[] = [];
    const data: number[] = [];
    const add = (x: number, y: number, z: number, c: number, power: number, size: number, phase: number): void => {
      pos.push(x, y, z);
      for (const s of [16, 8, 0]) color.push(Math.pow(((c >> s) & 255) / 255, 2.2) * power);
      data.push(size, phase);
    };
    for (const l of city.lamps) {
      const arm = lampArm(l.kind);
      // Une applique a déjà son panneau lumineux : pas de halo, mais elle garde son rang.
      const size = l.kind === 'wall' ? 0 : l.kind === 'lantern' ? 1.1 : 1.9;
      add(l.x + l.dx * arm, l.y + l.height - 0.05, l.z + l.dz * arm, l.color, l.kind === 'lantern' ? 1.1 : 1.5, size, -1);
    }
    for (let i = 0; i < city.beacons.length; i += 3) add(city.beacons[i], city.beacons[i + 1], city.beacons[i + 2], 0xff3a22, 2.6, 2.6, i);
    const g = new InstancedBufferGeometry();
    const quad = new PlaneGeometry(2, 2);
    g.index = quad.index;
    g.setAttribute('position', quad.getAttribute('position'));
    g.setAttribute('uv', quad.getAttribute('uv'));
    g.setAttribute('iPos', new InstancedBufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('iColor', new InstancedBufferAttribute(new Float32Array(color), 3));
    this.data = new InstancedBufferAttribute(new Float32Array(data), 2);
    g.setAttribute('iData', this.data);
    g.instanceCount = data.length / 2;
    const uniforms: Record<string, IUniform> = { uTime: shared.uTime, uLampPower: shared.uLampPower, uNight: shared.uNight };
    this.mesh = new Mesh(g, new ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms, transparent: true, blending: AdditiveBlending, depthWrite: false }));
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.renderOrder = 200;
  }

  /** Éteint ou rallume un lampadaire renversé. */
  setLamp(index: number, on: boolean, size = 1.9): void {
    this.data.setX(index, on ? size : 0);
    this.data.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
