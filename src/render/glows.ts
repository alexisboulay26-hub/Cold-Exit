import { AdditiveBlending, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, ShaderMaterial } from 'three';

const VERTEX = /* glsl */ `
attribute vec4 iPlace;
attribute vec3 iColor;
varying vec2 vUv;
varying vec3 vColor;
void main() {
  vUv = uv * 2.0 - 1.0;
  vec4 c = viewMatrix * vec4( iPlace.xyz, 1.0 );
  float d = max( 1.0, - c.z );
  c.xy += position.xy * iPlace.w * ( 1.0 + d * 0.006 );
  c.z += 0.45;
  vColor = iColor * exp( - d * 0.0022 );
  gl_Position = projectionMatrix * c;
}
`;

const FRAGMENT = /* glsl */ `
varying vec2 vUv;
varying vec3 vColor;
void main() {
  float r = length( vUv );
  float a = ( exp( - r * r * 8.0 ) * 0.5 + exp( - r * r * 70.0 ) * 1.3 ) * smoothstep( 1.0, 0.6, r );
  gl_FragColor = vec4( vColor * a, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** Halos mobiles (gyrophares, phares, balises) : tous en un seul appel de rendu. */
export class Glows {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private readonly place: InstancedBufferAttribute;
  private readonly color: InstancedBufferAttribute;
  private readonly capacity: number;
  private count = 0;

  constructor(capacity: number) {
    this.capacity = capacity;
    const g = new InstancedBufferGeometry();
    const quad = new PlaneGeometry(2, 2);
    g.index = quad.index;
    g.setAttribute('position', quad.getAttribute('position'));
    g.setAttribute('uv', quad.getAttribute('uv'));
    this.place = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(DynamicDrawUsage);
    this.color = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3).setUsage(DynamicDrawUsage);
    g.setAttribute('iPlace', this.place);
    g.setAttribute('iColor', this.color);
    g.instanceCount = 0;
    this.mesh = new Mesh(g, new ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, blending: AdditiveBlending, depthWrite: false }));
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.renderOrder = 210;
  }

  begin(): void {
    this.count = 0;
  }

  /** Couleur en lumière linéaire. */
  add(x: number, y: number, z: number, size: number, r: number, g: number, b: number): void {
    if (this.count >= this.capacity) return;
    const i = this.count++;
    this.place.setXYZW(i, x, y, z, size);
    this.color.setXYZ(i, r, g, b);
  }

  end(): void {
    const n = this.count;
    this.mesh.geometry.instanceCount = n;
    this.mesh.visible = n > 0;
    if (n === 0) return;
    for (const a of [this.place, this.color]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, n * a.itemSize);
      a.needsUpdate = true;
    }
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
