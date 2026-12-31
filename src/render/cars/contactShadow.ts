import { BufferAttribute, BufferGeometry, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, ShaderMaterial, type Matrix4 } from 'three';
import type { CarDims } from '../../config/carShapes';
import { VIEW } from '../../config/view';

const VERTEX = /* glsl */ `
/** Demi-largeur et demi-longueur de la voiture, centre par rapport aux essieux, opacité. */
attribute vec4 iSize;
varying vec2 vAt;
varying vec2 vHalf;
varying float vStrength;
void main() {
  vHalf = iSize.xy;
  vStrength = iSize.w;
  vAt = position.xz * ( iSize.xy + ${VIEW.contact.soft.toFixed(2)} );
  vec4 p = instanceMatrix * vec4( vAt.x, ${VIEW.contact.lift.toFixed(3)}, vAt.y + iSize.z, 1.0 );
  gl_Position = projectionMatrix * modelViewMatrix * p;
}
`;

/** Rectangle arrondi très flou : le ciel n'éclaire presque pas le sol sous une voiture. */
const FRAGMENT = /* glsl */ `
varying vec2 vAt;
varying vec2 vHalf;
varying float vStrength;
void main() {
  vec2 q = abs( vAt ) - vHalf + 0.35;
  float d = length( max( q, 0.0 ) ) + min( max( q.x, q.y ), 0.0 ) - 0.35;
  float a = 1.0 - smoothstep( - 0.55, ${VIEW.contact.soft.toFixed(2)}, d );
  gl_FragColor = vec4( 0.0, 0.0, 0.0, a * a * vStrength );
}
`;

/** Ombre douce sous chaque voiture, à toute heure et dans toutes les qualités : un seul appel de rendu. */
export class ContactShadows {
  readonly mesh: InstancedMesh<BufferGeometry, ShaderMaterial>;
  private readonly size: InstancedBufferAttribute;
  private readonly capacity: number;

  constructor(capacity: number) {
    this.capacity = capacity;
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, 0, -1, -1, 0, 1, 1, 0, 1, 1, 0, -1]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.size = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(DynamicDrawUsage);
    g.setAttribute('iSize', this.size);
    const material = new ShaderMaterial({
      vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    });
    this.mesh = new InstancedMesh(g, material, capacity);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 20;
    this.mesh.count = 0;
  }

  begin(): void {
    this.mesh.count = 0;
  }

  add(matrix: Matrix4, d: CarDims): void {
    const i = this.mesh.count;
    if (i >= this.capacity) return;
    this.mesh.count = i + 1;
    this.mesh.setMatrixAt(i, matrix);
    this.size.setXYZW(i, d.width / 2, d.length / 2, d.wheelbase / 2 + d.frontOverhang - d.length / 2, VIEW.contact.strength);
  }

  end(): void {
    const n = this.mesh.count;
    this.mesh.visible = n > 0;
    if (n === 0) return;
    for (const a of [this.mesh.instanceMatrix as InstancedBufferAttribute, this.size]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, n * a.itemSize);
      a.needsUpdate = true;
    }
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }
}
