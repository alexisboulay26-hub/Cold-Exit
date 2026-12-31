import { clamp } from '../core/math';
import type { CityMap } from './cityMap';
import { el } from './dom';

/** Rectangle de ville, en mètres. */
export interface MapFrame {
  minX: number;
  minZ: number;
  maxX: number;
  maxZ: number;
}

/** Peinture ajoutée sur le plan. `px` et `py` convertissent les mètres, `u` est la taille d'un trait fin. */
export type MapPainter = (c: CanvasRenderingContext2D, px: (x: number) => number, py: (z: number) => number, u: number) => void;

/** Coins du plan, du meilleur au pire pour une légende. */
const CORNERS = ['bottom-right', 'bottom-left', 'top-right', 'top-left'] as const;

/**
 * Plan de la ville, nord en haut, cadré sur une zone. Le fond est dessiné à la définition de l'écran ;
 * les repères sont de vrais éléments HTML, donc cliquables et accessibles au clavier.
 */
export class MapBoard {
  private tucked: HTMLElement | null = null;
  readonly root: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly base = document.createElement('canvas');
  private readonly pins: { e: HTMLElement; x: number; z: number }[] = [];
  private readonly map: CityMap;
  private readonly observer: ResizeObserver;
  private frame: MapFrame = { minX: -600, minZ: -600, maxX: 620, maxZ: 620 };
  private painter: MapPainter | null = null;
  private x0 = 0;
  private z0 = 0;
  private scale = 1;
  private ratio = 1;

  constructor(parent: Element, map: CityMap) {
    this.map = map;
    this.root = el('div', 'board', parent);
    this.canvas = el('canvas', '', this.root);
    for (const c of [this.canvas, this.base]) c.addEventListener('contextrestored', () => this.redraw());
    this.observer = new ResizeObserver(() => this.redraw());
    this.observer.observe(this.root);
  }

  /** Cadre le plan sur une zone et enregistre ce qui se dessine par-dessus. */
  set(frame: MapFrame, painter: MapPainter | null): void {
    this.frame = frame;
    this.painter = painter;
    this.redraw();
  }

  /** Pose un élément HTML sur un point de la ville. */
  pin<E extends HTMLElement>(e: E, x: number, z: number): E {
    e.classList.add('pin');
    this.root.append(e);
    this.pins.push({ e, x, z });
    this.place(e, x, z);
    return e;
  }

  clear(): void {
    for (const p of this.pins) p.e.remove();
    this.pins.length = 0;
  }

  /** Position à l'écran d'un point de la ville, en pixels depuis le coin du plan. */
  locate(x: number, z: number): [number, number] {
    return [((x - this.x0) * this.scale) / this.ratio, ((z - this.z0) * this.scale) / this.ratio];
  }

  /** Range un encart dans le premier coin du plan qu'aucun repère n'occupe, en bas de préférence. */
  tuck(e: HTMLElement): void {
    this.tucked = e;
    for (const corner of CORNERS) {
      e.dataset.corner = corner;
      const a = e.getBoundingClientRect();
      const taken = this.pins.some((p) => {
        const b = p.e.getBoundingClientRect();
        return b.left < a.right && b.right > a.left && b.top < a.bottom && b.bottom > a.top;
      });
      if (!taken) return;
    }
    e.dataset.corner = CORNERS[0];
  }

  private place(e: HTMLElement, x: number, z: number): void {
    const [left, top] = this.locate(x, z);
    const { clientWidth: w, clientHeight: h } = this.root;
    // Une étiquette de quartier disparaît avec lui ; un repère de contrat reste au bord du plan.
    if (e.classList.contains('zone-tag')) e.hidden = left < e.offsetWidth / 2 || top < e.offsetHeight / 2 || left > w - e.offsetWidth / 2 || top > h - e.offsetHeight / 2;
    e.style.left = `${clamp(left, 0, w)}px`;
    e.style.top = `${clamp(top, 0, h)}px`;
  }

  /** Change seulement ce qui est dessiné par-dessus le plan. */
  paint(painter: MapPainter): void {
    this.painter = painter;
    this.repaint();
  }

  /** Redessine le fond puis la peinture. Sans effet tant que l'écran est masqué. */
  redraw(): void {
    const { clientWidth: w, clientHeight: h } = this.root;
    if (w < 8 || h < 8) return;
    this.ratio = Math.min(2, window.devicePixelRatio || 1);
    const [cw, ch] = [Math.round(w * this.ratio), Math.round(h * this.ratio)];
    const f = this.frame;
    const scale = Math.min(cw / (f.maxX - f.minX), ch / (f.maxZ - f.minZ));
    this.scale = scale;
    this.x0 = (f.minX + f.maxX) / 2 - cw / scale / 2;
    this.z0 = (f.minZ + f.maxZ) / 2 - ch / scale / 2;
    this.canvas.width = this.base.width = cw;
    this.canvas.height = this.base.height = ch;
    const back = this.base.getContext('2d');
    if (back) this.map.paint(back, scale, this.x0, this.z0);
    this.repaint();
    for (const p of this.pins) this.place(p.e, p.x, p.z);
    if (this.tucked) this.tuck(this.tucked);
  }

  /** Refait seulement la peinture, sur le fond déjà prêt. */
  repaint(): void {
    const c = this.canvas.getContext('2d');
    if (!c || !this.canvas.width) return;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(this.base, 0, 0);
    const { scale, x0, z0 } = this;
    this.painter?.(c, (x) => (x - x0) * scale, (z) => (z - z0) * scale, Math.max(1, Math.min(this.canvas.width, this.canvas.height) / 420));
  }

  dispose(): void {
    this.observer.disconnect();
    this.root.remove();
  }
}

/** Plus petit cadre qui contient des points, avec une marge et une taille minimale (m). */
export function frameOf(points: readonly { x: number; z: number }[], margin: number, least: number): MapFrame {
  let [minX, minZ, maxX, maxZ] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of points) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minZ = Math.min(minZ, p.z);
    maxZ = Math.max(maxZ, p.z);
  }
  const growX = Math.max(margin, (least - (maxX - minX)) / 2);
  const growZ = Math.max(margin, (least - (maxZ - minZ)) / 2);
  return { minX: minX - growX, minZ: minZ - growZ, maxX: maxX + growX, maxZ: maxZ + growZ };
}
