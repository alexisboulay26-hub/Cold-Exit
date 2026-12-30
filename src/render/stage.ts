import { Color, CustomToneMapping, FogExp2, PCFShadowMap, PerspectiveCamera, Scene, SRGBColorSpace, Vector2, WebGLRenderer } from 'three';
import { SunLight } from 'three/addons/lights/SunLight.js';
import type { Atmosphere } from '../config/atmosphere';
import { QUALITY, type QualityLevel, type QualitySpec } from '../config/quality';
import { patchShaderChunks } from './chunks';
import { EnvironmentMaker } from './environment';
import { PostProcess } from './postprocess';
import { shared } from './shared';
import { Sky } from './sky';

/** Couleur qui se transmet toujours en lumière linéaire, y compris quand on dessine droit à l'écran. */
class LinearColor extends Color {
  override getRGB(target: { r: number; g: number; b: number }): { r: number; g: number; b: number } {
    target.r = this.r;
    target.g = this.g;
    target.b = this.b;
    return target;
  }
}

/** Rendu : moteur WebGL, scène, soleil, ciel, chaîne HDR, qualité. */
export class Stage {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(60, 16 / 9, 0.3, 1400);
  readonly sun = new SunLight(0xffffff, 1);
  readonly sky = new Sky();
  spec: QualitySpec;
  level: QualityLevel;
  /** Échelle de résolution de la qualité automatique, de 0,5 à 1. */
  resolutionScale = 1;

  private readonly environment: EnvironmentMaker;
  private post: PostProcess | null = null;
  private atmosphere: Atmosphere | null = null;
  private readonly size = new Vector2(1, 1);
  private readonly hdrSupported: boolean;

  constructor(canvas: HTMLCanvasElement, level: QualityLevel) {
    patchShaderChunks();
    this.level = level;
    this.spec = QUALITY[level];
    this.renderer = new WebGLRenderer({ canvas, antialias: !this.spec.hdr, powerPreference: 'high-performance', stencil: false });
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = CustomToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.info.autoReset = false;
    this.hdrSupported = this.renderer.extensions.has('EXT_color_buffer_float') || this.renderer.extensions.has('EXT_color_buffer_half_float');
    this.environment = new EnvironmentMaker(this.renderer);
    const fog = new FogExp2(0x000000, 0.001);
    fog.color = new LinearColor();
    this.scene.fog = fog;
    this.sun.castShadow = true;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.035;
    this.sun.shadow.radius = 1.6;
    this.scene.add(this.sun, this.sky.mesh);
    this.applyQuality();
  }

  setQuality(level: QualityLevel): void {
    this.level = level;
    this.spec = QUALITY[level];
    this.applyQuality();
  }

  private applyQuality(): void {
    const q = this.spec;
    const hdr = q.hdr && this.hdrSupported;
    if (hdr) {
      this.post ??= new PostProcess(q.samples);
      this.post.setSamples(q.samples);
      this.post.bloom = q.bloom;
    } else {
      this.post?.dispose();
      this.post = null;
    }
    this.setShadows(q.shadowMap, q.shadowDistance);
    this.camera.far = q.viewDistance * 1.25;
    this.camera.updateProjectionMatrix();
    this.resize(this.size.x, this.size.y);
    if (this.atmosphere) this.setAtmosphere(this.atmosphere);
  }

  setShadows(mapSize: number, distance: number): void {
    const s = this.sun.shadow;
    this.sun.castShadow = mapSize > 0;
    if (mapSize > 0) {
      if (s.mapSize.x !== mapSize) {
        s.mapSize.set(mapSize, mapSize);
        s.map?.dispose();
        s.map = null;
      }
      s.camera.far = distance;
    }
  }

  setAtmosphere(a: Atmosphere): void {
    this.atmosphere = a;
    this.sky.apply(a);
    this.sun.position.copy(this.sky.sunDirection);
    this.sun.color.set(a.sun.color);
    this.sun.intensity = a.sun.intensity;
    this.sun.shadow.intensity = a.shadow;
    const fog = this.scene.fog as FogExp2;
    fog.color.set(a.fog.color).multiplyScalar(a.sky.level);
    fog.density = a.fog.density;
    this.scene.environment = this.environment.make(a);
    this.scene.environmentIntensity = a.ambient;
    this.renderer.toneMappingExposure = a.exposure;
    if (this.post) this.post.exposure = a.exposure;
    shared.uNight.value = a.night;
  }

  /** Recrée ce que le contexte perdu a effacé et que Three.js ne sait pas refaire seul. */
  restore(): void {
    if (this.atmosphere) this.setAtmosphere(this.atmosphere);
  }

  resize(width: number, height: number): void {
    this.size.set(Math.max(2, width), Math.max(2, height));
    const ratio = Math.min(window.devicePixelRatio || 1, this.spec.pixelRatio) * this.resolutionScale;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(this.size.x, this.size.y, false);
    this.camera.aspect = this.size.x / this.size.y;
    this.camera.updateProjectionMatrix();
    this.post?.setSize(Math.round(this.size.x * ratio), Math.round(this.size.y * ratio));
  }

  setBloomStrength(v: number): void {
    if (this.post) this.post.bloomStrength = v;
  }

  render(time: number): void {
    shared.uTime.value = time;
    this.renderer.info.reset();
    if (this.post) this.post.render(this.renderer, this.scene, this.camera, time);
    else {
      this.renderer.setRenderTarget(null);
      this.renderer.render(this.scene, this.camera);
    }
  }

  get stats(): { calls: number; triangles: number; geometries: number; textures: number } {
    const i = this.renderer.info;
    return { calls: i.render.calls, triangles: i.render.triangles, geometries: i.memory.geometries, textures: i.memory.textures };
  }

  dispose(): void {
    this.post?.dispose();
    this.environment.dispose();
    this.sky.dispose();
    this.sun.dispose();
    this.renderer.dispose();
  }
}
