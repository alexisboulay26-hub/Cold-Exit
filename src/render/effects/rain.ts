import { AdditiveBlending, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, ShaderMaterial, Vector3, type PerspectiveCamera } from 'three';
import { EFFECTS } from '../../config/effects';
import { Rng } from '../../core/rng';
import { CITY_LIGHT, shared } from '../shared';

const R = EFFECTS.rainfall;

const VERTEX = /* glsl */ `
attribute vec4 iDrop;
uniform vec3 uCenter;
uniform vec3 uTravel;
uniform vec3 uPace;
varying vec2 vUv;
varying vec3 vColor;
${CITY_LIGHT}
void main() {
  vec3 box = vec3( ${R.box.map((v) => v.toFixed(1)).join(', ')} );
  // Le nuage de gouttes se répète sans fin autour de la caméra.
  vec3 p = uCenter + mod( iDrop.xyz * box + uTravel * ( 0.85 + 0.3 * iDrop.w ) - uCenter, box ) - box * 0.5;
  // Sous un toit, un pont ou dans le tunnel, il ne pleut pas.
  vec4 lamp = cityLamp( p );
  if ( cityCover( p, lamp ).x < 0.2 ) { gl_Position = vec4( 0.0, 0.0, 2.0, 1.0 ); return; }
  // La goutte s'étire dans la direction où on la voit bouger.
  vec4 a = viewMatrix * vec4( p, 1.0 );
  vec4 b = viewMatrix * vec4( p - uPace * ${R.exposure}, 1.0 );
  if ( a.z > - 0.6 || b.z > - 0.6 ) { gl_Position = vec4( 0.0, 0.0, 2.0, 1.0 ); return; }
  vec2 d = a.xy / a.z - b.xy / b.z;
  float l = length( d );
  vec2 dir = l > 0.00001 ? d / l : vec2( 0.0, 1.0 );
  float thin = ${R.width};
  float w = max( thin, - a.z * 0.0009 );
  vec4 c = mix( b, a, position.y * 0.5 + 0.5 );
  c.xy += vec2( - dir.y, dir.x ) * position.x * w;
  vUv = position.xy;
  vec3 light = uAir * 0.55 + cityIrradiance( p, vec3( 0.0, 1.0, 0.0 ), lamp ) * 0.4;
  float near = smoothstep( 0.6, 2.4, - a.z ) * smoothstep( box.x * 0.5, box.x * 0.3, length( p.xz - uCenter.xz ) );
  vColor = light * near * ( thin / w ) * ${R.alpha} * ( 0.6 + 0.8 * iDrop.w );
  gl_Position = projectionMatrix * c;
}
`;

const FRAGMENT = /* glsl */ `
varying vec2 vUv;
varying vec3 vColor;
void main() {
  gl_FragColor = vec4( vColor * ( 1.0 - vUv.x * vUv.x ) * ( 1.0 - vUv.y * vUv.y ), 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** Pluie qui tombe autour de la caméra : tout se passe dans le shader, rien n'est envoyé par image. */
export class Rain {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private readonly center = { value: new Vector3() };
  /** Chemin parcouru par les gouttes depuis le début (m). */
  private readonly travel = { value: new Vector3() };
  /** Vitesse des gouttes vues de la caméra. */
  private readonly pace = { value: new Vector3(R.wind[0], -R.fall, R.wind[1]) };
  private readonly last = new Vector3();
  private readonly drift = new Vector3();

  private readonly count: number;

  constructor(count: number) {
    this.count = count;
    const g = new InstancedBufferGeometry();
    const quad = new PlaneGeometry(2, 2);
    g.index = quad.index;
    g.setAttribute('position', quad.getAttribute('position'));
    const rng = new Rng('gouttes');
    const drops = new Float32Array(count * 4);
    for (let i = 0; i < drops.length; i++) drops[i] = rng.next();
    g.setAttribute('iDrop', new InstancedBufferAttribute(drops, 4));
    g.instanceCount = count;
    this.mesh = new Mesh(
      g,
      new ShaderMaterial({
        vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false, blending: AdditiveBlending,
        uniforms: { ...shared, uCenter: this.center, uTravel: this.travel, uPace: this.pace },
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.renderOrder = 220;
    this.mesh.visible = false;
  }

  setDensity(density: number): void {
    this.mesh.geometry.instanceCount = Math.round(this.count * density);
  }

  update(camera: PerspectiveCamera, dt: number): void {
    this.mesh.visible = shared.uWet.value > 0.5;
    if (!this.mesh.visible) return;
    const { position } = camera;
    const e = camera.matrixWorld.elements;
    // Volume placé devant la caméra, là où on regarde.
    const ahead = R.box[0] * 0.3;
    this.center.value.set(position.x - e[8] * ahead, position.y + 1.5, position.z - e[10] * ahead);
    const t = this.travel.value;
    t.x += R.wind[0] * dt;
    t.y -= R.fall * dt;
    t.z += R.wind[1] * dt;
    if (dt > 0) {
      // Coupe franche ou téléportation : la vitesse apparente n'a pas de sens.
      this.drift.copy(position).sub(this.last).divideScalar(dt);
      if (this.drift.length() > 90) this.drift.set(0, 0, 0);
      const p = this.pace.value;
      const k = Math.min(1, dt * 12);
      p.x += (R.wind[0] - this.drift.x - p.x) * k;
      p.y += (-R.fall - this.drift.y - p.y) * k;
      p.z += (R.wind[1] - this.drift.z - p.z) * k;
    }
    this.last.copy(position);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
