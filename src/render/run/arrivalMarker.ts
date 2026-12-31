import { BufferAttribute, BufferGeometry, Color, DoubleSide, Group, Mesh, ShaderMaterial, type IUniform, type Material, type PerspectiveCamera } from 'three';
import { RUN } from '../../config/run';
import { VIEW } from '../../config/view';
import { clamp, damp } from '../../core/math';
import type { PhysicsWorld } from '../../physics/world';
import type { HideoutPlace } from '../../world/build';
import { LAYER, SurfaceMesh } from '../../world/mesh';
import { triangulate } from '../../world/polygon';
import { surfaceGeometry } from '../city/cityView';
import { shared } from '../shared';

const VERTEX = /* glsl */ `
varying vec2 vUv;
varying float vDepth;
void main() {
  vUv = uv;
  vec4 v = viewMatrix * vec4( position, 1.0 );
  vDepth = - v.z;
  gl_Position = projectionMatrix * v;
}
`;

/** Ouvert : chevrons qui avancent vers la porte. Refusé : hachures fixes en travers. */
const FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uRefused;
uniform float uNight;
uniform vec3 uOpenColor;
uniform vec3 uRefusedColor;
varying vec2 vUv;
varying float vDepth;
void main() {
  vec2 p = vec2( vUv.x * ${(RUN.hideout.side * 2).toFixed(2)}, vUv.y * ${RUN.hideout.front.toFixed(2)} );
  float aa = 0.012 + vDepth * 0.0016;
  float edge = min( min( p.x, ${(RUN.hideout.side * 2).toFixed(2)} - p.x ), min( p.y + 0.4, ${RUN.hideout.front.toFixed(2)} - p.y ) );
  float border = 1.0 - smoothstep( 0.13, 0.13 + aa, edge );
  float a = abs( p.x - ${RUN.hideout.side.toFixed(2)} );
  float run = fract( ( p.y + a * 0.55 ) / 1.15 + uTime * 0.85 );
  float chevron = smoothstep( 0.0, 0.05, run ) * ( 1.0 - smoothstep( 0.34, 0.4, run ) ) * ( 1.0 - smoothstep( 1.5, 1.5 + aa * 4.0, a ) );
  float hatch = smoothstep( 0.46, 0.5, abs( fract( ( p.x + p.y ) * 0.7 ) - 0.5 ) * 2.0 );
  float shape = max( border, mix( chevron, hatch * 0.75, uRefused ) );
  float alpha = max( shape, 0.13 ) * ( 0.62 + 0.3 * uNight );
  gl_FragColor = vec4( mix( uOpenColor, uRefusedColor, uRefused ) * ( 0.75 + 0.55 * shape ), alpha );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const SEGMENTS = 8;

/** Plaque verticale découpée dans un contour, visible des deux côtés. */
export function plate(s: SurfaceMesh, points: readonly number[], half: number, tint: number): void {
  const faces = triangulate(points);
  for (const z of [half, -half]) {
    const start = s.count;
    for (let i = 0; i < points.length; i += 2) s.vertex(points[i], points[i + 1], z, 0, 0, Math.sign(z), 0, 0, tint, LAYER.lamp);
    for (let i = 0; i < faces.length; i += 3) s.triangle(start + faces[i], start + faces[i + 1], start + faces[i + 2]);
  }
}

function arrow(): SurfaceMesh {
  const s = new SurfaceMesh();
  plate(s, [-0.26, 1, -0.26, 0.05, -0.72, 0.05, 0, -0.85, 0.72, 0.05, 0.26, 0.05, 0.26, 1], 0.07, VIEW.arrivalOpen);
  return s;
}

/** Rond barré : planque refusée. */
function barred(): SurfaceMesh {
  const s = new SurfaceMesh();
  const n = 26;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const b = ((i + 1) / n) * Math.PI * 2;
    plate(s, [Math.cos(a) * 0.92, Math.sin(a) * 0.92, Math.cos(b) * 0.92, Math.sin(b) * 0.92, Math.cos(b) * 0.68, Math.sin(b) * 0.68, Math.cos(a) * 0.68, Math.sin(a) * 0.68], 0.07, VIEW.arrivalRefused);
  }
  const k = 0.115;
  const r = 0.7 * Math.SQRT1_2;
  plate(s, [-r - k, r - k, -r + k, r + k, r + k, -r + k, r - k, -r - k], 0.07, VIEW.arrivalRefused);
  return s;
}

/** Zone d'arrivée devant la planque : marquage au sol et signe flottant, visibles sans se fier à la couleur. */
export class ArrivalMarker {
  readonly group = new Group();
  private readonly zone: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly open: Mesh;
  private readonly refused: Mesh;
  private readonly uRefused: IUniform<number> = { value: 0 };
  private x = 0;
  private y = 0;
  private z = 0;

  constructor(material: Material) {
    const g = new BufferGeometry();
    const n = SEGMENTS + 1;
    g.setAttribute('position', new BufferAttribute(new Float32Array(n * n * 3), 3));
    const uv = new Float32Array(n * n * 2);
    const index: number[] = [];
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        uv.set([i / SEGMENTS, j / SEGMENTS], (j * n + i) * 2);
        if (i < SEGMENTS && j < SEGMENTS) {
          const k = j * n + i;
          index.push(k, k + 1, k + n + 1, k, k + n + 1, k + n);
        }
      }
    }
    g.setAttribute('uv', new BufferAttribute(uv, 2));
    g.setIndex(index);
    this.zone = new Mesh(
      g,
      new ShaderMaterial({
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        uniforms: {
          uTime: shared.uTime,
          uNight: shared.uNight,
          uRefused: this.uRefused,
          uOpenColor: { value: new Color(VIEW.arrivalOpen) },
          uRefusedColor: { value: new Color(VIEW.arrivalRefused) },
        },
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      }),
    );
    this.zone.frustumCulled = false;
    this.zone.renderOrder = 60;
    this.open = new Mesh(surfaceGeometry(arrow()), material);
    this.refused = new Mesh(surfaceGeometry(barred()), material);
    this.group.add(this.zone, this.open, this.refused);
    this.group.visible = false;
  }

  /** Pose le marquage sur le relief, devant la porte. */
  setPlace(h: HideoutPlace, physics: PhysicsWorld): void {
    const p = this.zone.geometry.getAttribute('position') as BufferAttribute;
    const n = SEGMENTS + 1;
    const { side, front } = RUN.hideout;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const a = (i / SEGMENTS) * 2 * side - side;
        const b = (j / SEGMENTS) * front;
        const x = h.x + h.iz * a - h.ix * b;
        const z = h.z - h.ix * a - h.iz * b;
        const y = physics.groundHeight(x, h.y + 1.5, z, 5) ?? h.y;
        p.setXYZ(j * n + i, x, y + VIEW.arrival.lift, z);
      }
    }
    p.needsUpdate = true;
    this.x = h.x - h.ix * front * 0.5;
    this.y = h.y;
    this.z = h.z - h.iz * front * 0.5;
    this.group.visible = true;
  }

  update(camera: PerspectiveCamera, refused: boolean, time: number, dt: number): void {
    if (!this.group.visible) return;
    this.uRefused.value = damp(this.uRefused.value, refused ? 1 : 0, 9, dt);
    const A = VIEW.arrival;
    const { x: cx, z: cz } = camera.position;
    const d = Math.hypot(cx - this.x, cz - this.z);
    const size = A.signSize * clamp(d / A.growFrom, 1, A.growMax);
    this.open.visible = !refused;
    this.refused.visible = refused;
    const sign = refused ? this.refused : this.open;
    sign.position.set(this.x, this.y + A.signHeight + size * 0.5 + (refused ? 0 : Math.sin(time * 3) * A.bob), this.z);
    sign.rotation.y = Math.atan2(cx - this.x, cz - this.z);
    sign.scale.setScalar(size);
  }

  hide(): void {
    this.group.visible = false;
  }

  dispose(): void {
    for (const m of [this.zone, this.open, this.refused]) m.geometry.dispose();
    this.zone.material.dispose();
  }
}
