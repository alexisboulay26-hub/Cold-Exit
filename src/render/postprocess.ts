import {
  BufferAttribute, BufferGeometry, Camera, HalfFloatType, LinearFilter, Mesh, NoBlending, RawShaderMaterial, RGBFormat, Scene, UnsignedInt101111Type, Vector2,
  WebGLRenderTarget, type RenderTargetOptions, type Texture, type WebGLRenderer, AdditiveBlending,
} from 'three';
import { TONE_MAPPING } from './chunks';

const VERTEX = /* glsl */ `
precision highp float;
attribute vec3 position;
varying vec2 vUv;
void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4( position.xy, 0.0, 1.0 ); }
`;

/** Réduction 13 points : évite le scintillement des petites lumières. */
const DOWN = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tSource;
uniform vec2 uTexel;
uniform float uThreshold;
vec3 s( float x, float y ) { return texture2D( tSource, vUv + uTexel * vec2( x, y ) ).rgb; }
vec3 weigh( vec3 c ) { return c / ( 1.0 + max( c.r, max( c.g, c.b ) ) * step( 0.0001, uThreshold ) ); }
void main() {
  vec3 a = weigh( s( -1.0, -1.0 ) ) + weigh( s( 1.0, -1.0 ) ) + weigh( s( -1.0, 1.0 ) ) + weigh( s( 1.0, 1.0 ) );
  vec3 b = weigh( s( -2.0, -2.0 ) ) + weigh( s( 2.0, -2.0 ) ) + weigh( s( -2.0, 2.0 ) ) + weigh( s( 2.0, 2.0 ) );
  vec3 c = weigh( s( 0.0, -2.0 ) ) + weigh( s( 0.0, 2.0 ) ) + weigh( s( -2.0, 0.0 ) ) + weigh( s( 2.0, 0.0 ) );
  vec3 color = a * 0.125 + b * 0.03125 + c * 0.0625 + weigh( s( 0.0, 0.0 ) ) * 0.125;
  if ( uThreshold > 0.0 ) {
    float m = max( color.r, max( color.g, color.b ) );
    color /= max( 1.0 - m, 0.08 );
    float l = max( color.r, max( color.g, color.b ) );
    color *= smoothstep( uThreshold, uThreshold * 2.6, l );
  }
  gl_FragColor = vec4( min( color, vec3( 24.0 ) ), 1.0 );
}
`;

const UP = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tSource;
uniform vec2 uTexel;
uniform float uWeight;
void main() {
  vec3 c = texture2D( tSource, vUv ).rgb * 4.0;
  c += ( texture2D( tSource, vUv + uTexel * vec2( 1, 0 ) ).rgb + texture2D( tSource, vUv - uTexel * vec2( 1, 0 ) ).rgb + texture2D( tSource, vUv + uTexel * vec2( 0, 1 ) ).rgb + texture2D( tSource, vUv - uTexel * vec2( 0, 1 ) ).rgb ) * 2.0;
  c += texture2D( tSource, vUv + uTexel ).rgb + texture2D( tSource, vUv - uTexel ).rgb + texture2D( tSource, vUv + uTexel * vec2( 1, -1 ) ).rgb + texture2D( tSource, vUv + uTexel * vec2( -1, 1 ) ).rgb;
  gl_FragColor = vec4( c / 16.0 * uWeight, 1.0 );
}
`;

const COMPOSITE = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D tScene;
uniform sampler2D tBloom;
uniform float uBloom;
uniform float toneMappingExposure;
uniform float uTime;
uniform float uVignette;
uniform vec2 uAspect;
${TONE_MAPPING}
void main() {
  vec3 c = texture2D( tScene, vUv ).rgb;
  c += texture2D( tBloom, vUv ).rgb * uBloom;
  vec2 q = ( vUv - 0.5 ) * uAspect;
  c *= 1.0 - uVignette * smoothstep( 0.22, 0.95, dot( q, q ) * 1.35 );
  c = coldGrade( c );
  c = mix( c * 12.92, 1.055 * pow( max( c, vec3( 0.0 ) ), vec3( 0.41666 ) ) - 0.055, step( 0.0031308, c ) );
  // Grain très léger : casse les bandes dans les dégradés du ciel.
  float n = fract( sin( dot( gl_FragCoord.xy + fract( uTime ) * 61.0, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
  gl_FragColor = vec4( c + ( n - 0.5 ) / 160.0, 1.0 );
}
`;

/** Plus petite image du halo : la même quelle que soit la première. */
const SMALLEST = 16;

/** Chaîne HDR : scène en lumière linéaire, halo lumineux sur plusieurs tailles, exposition et vignettage. */
export class PostProcess {
  private readonly scene = new Scene();
  private readonly camera = new Camera();
  private readonly quad: Mesh<BufferGeometry, RawShaderMaterial>;
  private readonly down: RawShaderMaterial;
  private readonly up: RawShaderMaterial;
  private readonly composite: RawShaderMaterial;
  private target: WebGLRenderTarget;
  private mips: WebGLRenderTarget[] = [];
  /** Réduction de la première image du halo. */
  private from = 2;
  private readonly format: RenderTargetOptions;
  bloom = true;
  bloomStrength = 0.55;
  exposure = 1;

  /** `packed` : le navigateur sait dessiner dans un format flottant de 32 bits par pixel, deux fois plus léger. */
  constructor(samples: number, packed: boolean) {
    this.format = packed ? { type: UnsignedInt101111Type, format: RGBFormat } : { type: HalfFloatType };
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const make = (fragmentShader: string, uniforms: RawShaderMaterial['uniforms'], blending: typeof NoBlending | typeof AdditiveBlending = NoBlending): RawShaderMaterial =>
      new RawShaderMaterial({ vertexShader: VERTEX, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending });
    this.down = make(DOWN, { tSource: { value: null }, uTexel: { value: new Vector2() }, uThreshold: { value: 0 } });
    this.up = make(UP, { tSource: { value: null }, uTexel: { value: new Vector2() }, uWeight: { value: 1 } }, AdditiveBlending);
    this.composite = make(COMPOSITE, {
      tScene: { value: null }, tBloom: { value: null }, uBloom: { value: 0 }, toneMappingExposure: { value: 1 },
      uTime: { value: 0 }, uVignette: { value: 0.42 }, uAspect: { value: new Vector2(1, 1) },
    });
    this.quad = new Mesh(g, this.composite);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
    this.target = this.makeTarget(4, 4, samples);
    this.setBloomFrom(this.from);
  }

  /** La profondeur ne sert qu'à dessiner la scène : la carte graphique peut l'oublier ensuite. */
  private makeTarget(width: number, height: number, samples: number): WebGLRenderTarget {
    return new WebGLRenderTarget(width, height, { ...this.format, samples, depthBuffer: true, resolveDepthBuffer: false });
  }

  /** Réduction de la première image du halo : 2 ou 4. */
  setBloomFrom(from: number): void {
    const levels = Math.log2(SMALLEST / from) + 1;
    if (this.mips.length === levels) return;
    this.from = from;
    for (const m of this.mips) m.dispose();
    this.mips = Array.from({ length: levels }, () => new WebGLRenderTarget(4, 4, { ...this.format, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter }));
    this.sizeMips();
  }

  private sizeMips(): void {
    let { width, height } = this.target;
    this.mips.forEach((m, i) => {
      const k = i ? 2 : this.from;
      width = Math.max(2, Math.floor(width / k));
      height = Math.max(2, Math.floor(height / k));
      m.setSize(width, height);
    });
  }

  /** Image où la scène se dessine. */
  get canvas(): WebGLRenderTarget {
    return this.target;
  }

  setSize(width: number, height: number): void {
    this.target.setSize(width, height);
    this.sizeMips();
    const a = width / height;
    this.composite.uniforms.uAspect.value.set(Math.min(1.25, a) / 1.1, 1);
  }

  setSamples(samples: number): void {
    if (this.target.samples === samples) return;
    const { width, height } = this.target;
    this.target.dispose();
    this.target = this.makeTarget(width, height, samples);
  }

  private pass(renderer: WebGLRenderer, material: RawShaderMaterial, source: Texture, sw: number, sh: number, out: WebGLRenderTarget | null): void {
    this.quad.material = material;
    if (material !== this.composite) {
      material.uniforms.tSource.value = source;
      material.uniforms.uTexel.value.set(1 / sw, 1 / sh);
    }
    renderer.setRenderTarget(out);
    renderer.render(this.scene, this.camera);
  }

  render(renderer: WebGLRenderer, scene: Scene, camera: Camera, time: number): void {
    renderer.setRenderTarget(this.target);
    renderer.render(scene, camera);

    const auto = renderer.autoClear;
    renderer.autoClear = false;
    if (this.bloom) {
      let src = this.target;
      this.down.uniforms.uThreshold.value = 0.85;
      for (const m of this.mips) {
        // Première réduction de quatre d'un coup : les lectures s'écartent d'autant, rien n'est sauté.
        const spread = src === this.target ? this.from / 2 : 1;
        this.pass(renderer, this.down, src.texture, src.width / spread, src.height / spread, m);
        this.down.uniforms.uThreshold.value = 0;
        src = m;
      }
      for (let i = this.mips.length - 1; i > 0; i--) {
        const s = this.mips[i];
        this.up.uniforms.uWeight.value = 0.72;
        this.pass(renderer, this.up, s.texture, s.width, s.height, this.mips[i - 1]);
      }
    }
    const u = this.composite.uniforms;
    u.tScene.value = this.target.texture;
    u.tBloom.value = this.mips[0].texture;
    u.uBloom.value = this.bloom ? this.bloomStrength : 0;
    u.toneMappingExposure.value = this.exposure;
    u.uTime.value = time;
    this.pass(renderer, this.composite, this.target.texture, 1, 1, null);
    renderer.autoClear = auto;
  }

  dispose(): void {
    this.target.dispose();
    for (const m of this.mips) m.dispose();
    this.quad.geometry.dispose();
    this.down.dispose();
    this.up.dispose();
    this.composite.dispose();
  }
}
