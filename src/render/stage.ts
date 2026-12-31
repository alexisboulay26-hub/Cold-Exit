import {
  Color, CustomToneMapping, FogExp2, Mesh, PCFShadowMap, PerspectiveCamera, Scene, setConsoleFunction, SRGBColorSpace, Vector2, WebGLRenderer, type Material,
} from 'three';
import { SunLight } from 'three/addons/lights/SunLight.js';
import { WORKSHOP, type Atmosphere } from '../config/atmosphere';
import { QUALITY, renderRatio, type QualityLevel, type QualitySpec } from '../config/quality';
import { SCENERY } from '../config/scenery';
import { VIEW } from '../config/view';
import { patchShaderChunks } from './chunks';
import { carReflections } from './cars/carMaterial';
import { EnvironmentMaker } from './environment';
import { PostProcess } from './postprocess';
import { cascades, SHADOW_LAYER } from './shadows';
import { countBeacons, INDOOR_SKY, shading, shared } from './shared';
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

/** Jeu livré : Three.js ne raconte plus sa vie dans la console, il n'y signale que ses problèmes. */
if (!__DEV_TOOLS__) setConsoleFunction((type, message, ...rest) => {
  if (type !== 'log') console[type](message, ...rest);
});

/** Parts du ciel et du soleil dans la lumière reçue par ce qui flotte. */
const AIR = { sky: 1.25, sun: 0.16 } as const;
const air = new Color();

/** Rendu : moteur WebGL, scène, soleil, ciel, chaîne HDR, qualité. */
export class Stage {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(60, 16 / 9, 0.3, VIEW.far);
  readonly sun = new SunLight(0xffffff, 1);
  readonly sky = new Sky();
  spec: QualitySpec;
  level: QualityLevel;
  /** Échelle de résolution de la qualité automatique. */
  resolutionScale = 1;

  private readonly environment: EnvironmentMaker;
  private post: PostProcess | null = null;
  private atmosphere: Atmosphere | null = null;
  /** Cap de l'atelier affiché, ou `null` dehors. */
  private workshop: number | null = null;
  private readonly size = new Vector2(1, 1);
  private readonly hdrSupported: boolean;
  /** Format flottant de 32 bits par pixel utilisable pour l'image HDR. */
  private readonly packed: boolean;

  /** `smooth` : anticrénelage de l'écran, fixé pour toute la partie. Inutile avec l'image HDR, trop cher sans carte graphique. */
  constructor(canvas: HTMLCanvasElement, level: QualityLevel, smooth = !QUALITY[level].hdr) {
    patchShaderChunks();
    this.level = level;
    this.spec = QUALITY[level];
    this.renderer = new WebGLRenderer({ canvas, antialias: smooth, powerPreference: 'high-performance', stencil: false });
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = CustomToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.info.autoReset = false;
    this.packed = this.renderer.extensions.has('EXT_color_buffer_float');
    this.hdrSupported = this.packed || this.renderer.extensions.has('EXT_color_buffer_half_float');
    this.environment = new EnvironmentMaker(this.renderer);
    const fog = new FogExp2(0x000000, 0.001);
    fog.color = new LinearColor();
    this.scene.fog = fog;
    this.sun.castShadow = true;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.035;
    this.sun.shadow.radius = 1.6;
    this.sun.shadow.camera.layers.set(SHADOW_LAYER);
    cascades.near = this.sun.shadow.getCamera(0);
    this.scene.add(this.sun, this.sky.mesh);
    this.applyQuality();
  }

  /** Change de niveau, ou seulement de finesse à niveau égal : ce second cas ne recompile rien. */
  setDetail(level: QualityLevel, spec: QualitySpec, resolution: number): void {
    const same = level === this.level;
    this.level = level;
    this.spec = spec;
    this.resolutionScale = resolution;
    if (same) this.applyDetail();
    else this.applyQuality();
  }

  private applyDetail(): void {
    const q = this.spec;
    this.setShadows(q.shadowMap, q.shadowDistance);
    this.sun.shadow.intensity = this.shadowStrength;
    this.resize(this.size.x, this.size.y);
  }

  private applyQuality(): void {
    const q = this.spec;
    const hdr = q.hdr && this.hdrSupported;
    if (hdr) {
      this.post ??= new PostProcess(q.samples, this.packed);
      this.post.setSamples(q.samples);
      this.post.setBloomFrom(q.bloomFrom);
      this.post.bloom = q.bloom;
    } else {
      this.post?.dispose();
      this.post = null;
    }
    shared.uFine.value = q.reflections ? 1 : 0;
    if (shading.lite !== q.lite || shading.shadowTaps !== q.shadowTaps) {
      shading.lite = q.lite;
      shading.shadowTaps = q.shadowTaps;
      this.scene.traverse((o) => {
        if (o instanceof Mesh) (o.material as Material).needsUpdate = true;
      });
    }
    this.applyDetail();
    this.restore();
  }

  /** Force de l'ombre portée : nulle si la qualité l'éteint, et le shader ne la lit plus. */
  private get shadowStrength(): number {
    return this.spec.shadowDistance > 0 ? (this.atmosphere?.shadow ?? 1) : 0;
  }

  /** Portée nulle : la carte d'ombre n'est plus dessinée. Aucun shader ne change. */
  private setShadows(mapSize: number, distance: number): void {
    const s = this.sun.shadow;
    s.autoUpdate = distance > 0;
    if (s.mapSize.x !== mapSize) {
      s.mapSize.set(mapSize, mapSize);
      s.map?.dispose();
      s.map = null;
    }
    if (distance > 0) s.camera.far = distance;
  }

  setAtmosphere(a: Atmosphere): void {
    this.atmosphere = a;
    this.workshop = null;
    this.sky.apply(a);
    this.sun.position.copy(this.sky.sunDirection);
    this.sun.color.set(a.sun.color);
    this.sun.intensity = a.sun.intensity;
    this.sun.shadow.intensity = this.shadowStrength;
    const fog = this.scene.fog as FogExp2;
    fog.color.set(a.fog.color).multiplyScalar(a.sky.level);
    fog.density = a.fog.density;
    const env = this.environment.make(a);
    this.scene.environment = env.city;
    this.scene.environmentIntensity = a.ambient;
    carReflections.set(env.cars, a.ambient);
    this.renderer.toneMappingExposure = a.exposure;
    if (this.post) this.post.exposure = a.exposure;
    shared.uNight.value = a.night;
    // Fumée et pluie : un peu de ciel, un peu de soleil diffus.
    air.set(a.sun.color).multiplyScalar(a.sun.intensity * AIR.sun);
    shared.uAir.value.set(a.fog.color).multiplyScalar(a.sky.level * a.ambient * AIR.sky).add(air);
    shared.uIndoor.value = 1;
  }

  /** Lumière d'atelier : reflets de tubes sur les carrosseries, pièce éclairée par ses seules lampes. */
  setWorkshop(yaw: number): void {
    this.setAtmosphere(WORKSHOP);
    this.workshop = yaw;
    // Le shader étouffe les reflets du ciel sous un toit : ceux de l'atelier, eux, viennent de l'intérieur.
    carReflections.set(this.environment.workshop(yaw), 1 / INDOOR_SKY);
    shared.uIndoor.value = SCENERY.garage.fill;
  }

  /** Recrée ce que le contexte perdu a effacé et que Three.js ne sait pas refaire seul. */
  restore(): void {
    if (this.workshop !== null) this.setWorkshop(this.workshop);
    else if (this.atmosphere) this.setAtmosphere(this.atmosphere);
  }

  resize(width: number, height: number): void {
    this.size.set(Math.max(2, width), Math.max(2, height));
    this.camera.aspect = this.size.x / this.size.y;
    this.camera.updateProjectionMatrix();
    const ratio = renderRatio(this.spec, this.size.x, this.size.y, window.devicePixelRatio || 1, this.resolutionScale);
    const w = Math.max(2, Math.floor(this.size.x * ratio));
    const h = Math.max(2, Math.floor(this.size.y * ratio));
    this.post?.setSize(w, h);
    const { domElement } = this.renderer;
    // Redimensionner efface et recrée l'image : seulement si la taille change vraiment.
    if (domElement.width !== w || domElement.height !== h) this.renderer.setDrawingBufferSize(w, h, 1);
  }

  /** Taille de l'image calculée, en pixels. */
  get pixels(): { width: number; height: number } {
    const { width, height } = this.renderer.domElement;
    return { width, height };
  }

  setBloomStrength(v: number): void {
    if (this.post) this.post.bloomStrength = v;
  }

  render(time: number): void {
    shared.uTime.value = time;
    countBeacons();
    this.renderer.info.reset();
    if (this.post) this.post.render(this.renderer, this.scene, this.camera, time);
    else {
      this.renderer.setRenderTarget(null);
      this.renderer.render(this.scene, this.camera);
    }
  }

  /**
   * Compile d'avance les shaders de tout ce que contient la scène, même masqué. Le navigateur qui sait le faire en
   * parallèle ne se fige pas ; on n'attend jamais plus de `patience` secondes.
   */
  async compile(patience: number): Promise<void> {
    this.renderer.setRenderTarget(this.post?.canvas ?? null);
    const parallel = this.renderer.extensions.has('KHR_parallel_shader_compile');
    const done = parallel ? this.renderer.compileAsync(this.scene, this.camera) : void this.renderer.compile(this.scene, this.camera);
    this.renderer.setRenderTarget(null);
    const gl = this.renderer.getContext();
    let timer = 0;
    // Si l'affichage lâche pendant la compilation, elle ne finira jamais : on n'attend plus.
    const enough = new Promise<void>((resolve) => {
      const end = performance.now() + patience * 1000;
      timer = window.setInterval(() => (gl.isContextLost() || performance.now() > end) && resolve(), 100);
    });
    await Promise.race([done, enough]);
    window.clearInterval(timer);
  }

  /** Durée d'une image, carte graphique comprise (ms) : la valeur médiane de quelques essais. */
  measure(frames: number, time: number): number {
    const gl = this.renderer.getContext();
    const pixel = new Uint8Array(4);
    const spent: number[] = [];
    const start = performance.now();
    let last = start;
    while (spent.length < frames && last - start < time) {
      this.render(0);
      // Relire un pixel oblige la carte graphique à finir l'image.
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      const now = performance.now();
      spent.push(now - last);
      last = now;
    }
    return spent.sort((a, b) => a - b)[spent.length >> 1];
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
