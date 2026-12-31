import { DataArrayTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, SRGBColorSpace } from 'three';
import { FACADE_LAYERS, type FacadeLayer } from '../../config/facades';
import { hash2, Rng } from '../../core/rng';

interface Finish {
  /** Part de la couleur du bâtiment (1 : mur teinté). */
  tint?: number;
  glass?: number;
  rough?: number;
  /** Lumière intérieure visible la nuit. */
  emit?: number;
  /** Part de la couleur d'accent (volets, boiseries, portes). */
  accent?: number;
}

const WALL: Finish = { tint: 1, rough: 0.9 };
const FRAME: Finish = { rough: 0.55 };
const GLASS: Finish = { glass: 1, rough: 0.06 };
const WOOD: Finish = { accent: 1, rough: 0.6 };

/** Peint un module de façade : couleur, et propriétés sur trois calques. Origine en bas à gauche, de 0 à 1. */
class ModulePainter {
  private readonly ctx: CanvasRenderingContext2D[] = [];
  readonly size: number;

  constructor(size: number) {
    this.size = size;
    for (let i = 0; i < 3; i++) {
      const c = document.createElement('canvas');
      c.width = c.height = size;
      this.ctx.push(c.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D);
    }
  }

  private styles(color: string, f: Finish, alpha: number): void {
    const v = (k: number | undefined, d = 0): number => Math.round((k ?? d) * 255);
    const s = [color, `rgb(${v(f.tint)},${v(f.glass)},${v(f.accent)})`, `rgb(${v(f.rough, 0.8)},${v(f.emit)},0)`];
    this.ctx.forEach((c, i) => {
      c.globalAlpha = alpha;
      c.fillStyle = c.strokeStyle = s[i];
    });
  }

  rect(x0: number, y0: number, x1: number, y1: number, color: string, f: Finish = FRAME, alpha = 1): this {
    this.styles(color, f, alpha);
    const n = this.size;
    for (const c of this.ctx) c.fillRect(x0 * n, (1 - y1) * n, (x1 - x0) * n, (y1 - y0) * n);
    return this;
  }

  /** Arche : rectangle surmonté d'un demi-disque aplati. */
  arch(x0: number, y0: number, x1: number, y1: number, rise: number, color: string, f: Finish): this {
    this.styles(color, f, 1);
    const n = this.size;
    for (const c of this.ctx) {
      c.beginPath();
      c.moveTo(x0 * n, (1 - y0) * n);
      c.lineTo(x0 * n, (1 - y1 + rise) * n);
      c.ellipse(((x0 + x1) / 2) * n, (1 - y1 + rise) * n, ((x1 - x0) / 2) * n, rise * n, 0, Math.PI, Math.PI * 2);
      c.lineTo(x1 * n, (1 - y0) * n);
      c.closePath();
      c.fill();
    }
    return this;
  }

  /** Assombrit ou éclaircit la couleur seule. */
  tone(x0: number, y0: number, x1: number, y1: number, black: boolean, from: number, to: number, horizontal = false): this {
    const c = this.ctx[0];
    const n = this.size;
    const g = horizontal ? c.createLinearGradient(x0 * n, 0, x1 * n, 0) : c.createLinearGradient(0, (1 - y0) * n, 0, (1 - y1) * n);
    const k = black ? '0,0,0' : '255,255,255';
    g.addColorStop(0, `rgba(${k},${from})`);
    g.addColorStop(1, `rgba(${k},${to})`);
    c.globalAlpha = 1;
    c.fillStyle = g;
    c.fillRect(x0 * n, (1 - y1) * n, (x1 - x0) * n, (y1 - y0) * n);
    return this;
  }

  /** Lumière intérieure en dégradé, sans toucher au reste. */
  glow(x0: number, y0: number, x1: number, y1: number, low: number, high: number): this {
    const c = this.ctx[2];
    const n = this.size;
    const g = c.createLinearGradient(0, (1 - y0) * n, 0, (1 - y1) * n);
    g.addColorStop(0, `rgb(20,${Math.round(low * 255)},0)`);
    g.addColorStop(1, `rgb(20,${Math.round(high * 255)},0)`);
    c.globalAlpha = 1;
    c.fillStyle = g;
    c.fillRect(x0 * n, (1 - y1) * n, (x1 - x0) * n, (y1 - y0) * n);
    return this;
  }

  read(color: Uint8Array, mask: Uint8Array, offset: number): void {
    const n = this.size;
    const [a, b, d] = this.ctx.map((c) => c.getImageData(0, 0, n, n).data);
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const i = ((n - 1 - y) * n + x) * 4;
        const o = offset + (y * n + x) * 4;
        // Grain du mur, léger : l'enduit n'est jamais uni.
        const k = 1 + (hash2(x, y, 5) - 0.5) * 0.07;
        color[o] = Math.min(255, a[i] * k);
        color[o + 1] = Math.min(255, a[i + 1] * k);
        color[o + 2] = Math.min(255, a[i + 2] * k);
        color[o + 3] = b[i];
        mask[o] = b[i + 1];
        mask[o + 1] = d[i];
        mask[o + 2] = d[i + 1];
        mask[o + 3] = b[i + 2];
      }
    }
  }
}

const wall = (p: ModulePainter): void => void p.rect(0, 0, 1, 1, '#e6e6e6', WALL);

/** Murs salis : coulures et reprises. */
function weather(p: ModulePainter, rng: Rng, amount: number): void {
  for (let i = 0; i < 16; i++) {
    const x = rng.next();
    const w = rng.range(0.01, 0.06);
    const y = rng.range(0.3, 1);
    p.tone(x, y - rng.range(0.15, 0.5), x + w, y, true, 0, rng.range(0.02, 0.09) * amount);
  }
  for (let i = 0; i < 7; i++) p.rect(rng.next(), rng.next(), rng.next(), rng.next(), i % 2 ? '#dcdcdc' : '#efefef', WALL, 0.12 * amount);
}

function bricks(p: ModulePainter, rng: Rng, courses: number, across: number): void {
  p.rect(0, 0, 1, 1, '#c2bcb2', { tint: 0.35, rough: 0.95 });
  for (let r = 0; r < courses; r++) {
    for (let i = -1; i <= across; i++) {
      const x = (i + (r % 2) * 0.5) / across;
      const v = Math.round(200 + rng.range(-34, 40));
      p.rect(x + 0.05 / across, (r + 0.08) / courses, x + 0.95 / across, (r + 0.92) / courses, `rgb(${v},${v},${v})`, WALL);
    }
  }
}

function ashlar(p: ModulePainter, rows: number, across: number, rng: Rng, joint = 0.16): void {
  for (let r = 0; r < rows; r++) {
    p.tone(0, r / rows, 1, (r + 0.05) / rows, true, joint, joint);
    for (let i = 0; i < across; i++) {
      const x = (i + (r % 2) * 0.5) / across;
      p.tone(x, r / rows, x + 0.008, (r + 1) / rows, true, joint, joint);
      if (rng.chance(0.4)) p.tone(x, r / rows, x + 1 / across, (r + 1) / rows, rng.chance(0.5), 0.05, 0.05);
    }
  }
}

/** Fenêtre à petits carreaux avec tableau ombré. */
function sash(p: ModulePainter, x0: number, y0: number, x1: number, y1: number, cols: number, rows: number, frame: string, reveal = 0.015): void {
  p.rect(x0 - reveal, y0, x1 + reveal, y1 + reveal, '#3a3a3a', { rough: 0.9 }, 0.75);
  p.rect(x0, y0, x1, y1, frame, FRAME);
  const t = 0.016;
  const w = (x1 - x0 - t) / cols;
  const h = (y1 - y0 - t) / rows;
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) p.rect(x0 + t + w * i, y0 + t + h * j, x0 + w * (i + 1), y0 + h * (j + 1), '#1f2a30', GLASS);
  }
  p.tone(x0, y1 - 0.05, x1, y1, true, 0, 0.45);
}

function sill(p: ModulePainter, x0: number, x1: number, y: number, color = '#f3efe6'): void {
  p.rect(x0, y - 0.03, x1, y, color, { rough: 0.8, tint: 0.3 });
  p.tone(x0, y - 0.075, x1, y - 0.03, true, 0, 0.32);
}

function shutter(p: ModulePainter, x0: number, y0: number, x1: number, y1: number): void {
  p.tone(x0 - 0.012, y0 - 0.02, x1 + 0.012, y1, true, 0.28, 0.12);
  p.rect(x0, y0, x1, y1, '#bdbdbd', WOOD);
  const n = 15;
  for (let i = 0; i < n; i++) {
    const y = y0 + ((y1 - y0) * (i + 0.15)) / n;
    p.tone(x0 + 0.012, y, x1 - 0.012, y + ((y1 - y0) * 0.5) / n, true, 0.32, 0.06);
  }
  p.tone(x0 + 0.008, (y0 + y1) / 2 - 0.012, x1 - 0.008, (y0 + y1) / 2 + 0.012, false, 0.12, 0.12);
}

function railing(p: ModulePainter, x0: number, x1: number, y0: number, y1: number): void {
  const n = Math.round((x1 - x0) * 26);
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    p.rect(x - 0.004, y0, x + 0.004, y1, '#17191b', { rough: 0.5 });
  }
  p.rect(x0, y1 - 0.014, x1, y1, '#17191b', { rough: 0.5 });
  p.rect(x0, y0, x1, y0 + 0.01, '#17191b', { rough: 0.5 });
}

function blind(p: ModulePainter, x0: number, x1: number, y0: number, y1: number, color: string): void {
  p.rect(x0, y0, x1, y1, color, { rough: 0.85, glass: 0.25 });
  const n = Math.max(3, Math.round((y1 - y0) * 30));
  for (let i = 0; i < n; i++) p.tone(x0, y0 + ((y1 - y0) * i) / n, x1, y0 + ((y1 - y0) * (i + 0.35)) / n, true, 0.16, 0.05);
}

function corrugation(p: ModulePainter, x0: number, y0: number, x1: number, y1: number, ribs: number, strength: number): void {
  for (let i = 0; i < ribs; i++) {
    const a = x0 + ((x1 - x0) * i) / ribs;
    const w = (x1 - x0) / ribs;
    p.tone(a, y0, a + w * 0.45, y1, true, strength, 0, true);
    p.tone(a + w * 0.5, y0, a + w * 0.72, y1, false, 0, strength * 0.7, true);
  }
}

/** Vitrine : montants, socle, intérieur éclairé avec des silhouettes de rayons. */
function shopfront(p: ModulePainter, rng: Rng, frame: Finish, color: string, style: 'wood' | 'steel' | 'cafe'): void {
  p.rect(0, 0, 1, 0.94, color, frame);
  p.tone(0, 0.8, 1, 0.94, false, 0.02, 0.16);
  const top = 0.76;
  const base = style === 'cafe' ? 0.03 : 0.15;
  const panes = style === 'wood' ? 2 : style === 'steel' ? 1 : 3;
  const m = 0.05;
  const w = (1 - m * 2) / panes;
  for (let i = 0; i < panes; i++) {
    const x0 = m + w * i + 0.012;
    const x1 = m + w * (i + 1) - 0.012;
    p.rect(x0, base, x1, top, '#2a2620', { glass: 0.7, rough: 0.08, emit: 0.5 });
    p.glow(x0, base, x1, top, 0.4, 0.95);
    // Marchandises et étagères, à contre-jour.
    const shelves = style === 'cafe' ? 1 : 3;
    for (let s = 0; s < shelves; s++) {
      const y = base + 0.05 + s * 0.17;
      p.rect(x0, y, x1, y + 0.012, '#17130f', { glass: 0.35, rough: 0.3, emit: 0.1 });
      let x = x0 + 0.01;
      while (x < x1 - 0.03) {
        const g = rng.range(0.02, 0.06);
        const h = rng.range(0.03, 0.12);
        const hue = rng.pick(['#8a5a34', '#b08a52', '#5f6b52', '#8c4a40', '#4c6470', '#a79a80']);
        p.rect(x, y + 0.012, Math.min(x1, x + g), y + 0.012 + h, hue, { glass: 0.35, rough: 0.3, emit: rng.range(0.25, 0.6) });
        x += g + rng.range(0.006, 0.03);
      }
    }
    p.tone(x0, top - 0.08, x1, top, true, 0, 0.35);
  }
  if (style === 'steel') {
    p.rect(0.62, 0.02, 0.64, top, color, frame).rect(0.93, 0.02, 0.95, top, color, frame).rect(0.64, 0.02, 0.93, 0.15, '#2a2620', { glass: 0.7, rough: 0.08, emit: 0.4 });
    p.rect(0.66, 0.36, 0.675, 0.52, '#c9ccce', { rough: 0.3 });
  }
  p.tone(0, 0, 1, 0.05, true, 0.5, 0.1);
}

function lobby(p: ModulePainter, doors: boolean): void {
  p.rect(0, 0, 1, 1, '#2c3134', { rough: 0.4 });
  p.rect(0.03, 0.03, 0.97, 0.86, '#26302f', { glass: 0.85, rough: 0.05, emit: 0.4 });
  p.glow(0.03, 0.03, 0.97, 0.86, 0.25, 0.8);
  for (const x of doors ? [0.25, 0.5, 0.75] : [0.5]) p.rect(x - 0.012, 0.03, x + 0.012, 0.86, '#2c3134', { rough: 0.4 });
  p.rect(0.03, 0.62, 0.97, 0.64, '#2c3134', { rough: 0.4 });
  if (doors) p.rect(0.46, 0.28, 0.475, 0.48, '#c9ccce', { rough: 0.3 }).rect(0.525, 0.28, 0.54, 0.48, '#c9ccce', { rough: 0.3 });
}

const PAINT: Record<FacadeLayer, (p: ModulePainter, rng: Rng) => void> = {
  oldA: (p, r) => {
    wall(p);
    weather(p, r, 1);
    sash(p, 0.33, 0.17, 0.67, 0.8, 2, 3, '#e9e4d8');
    shutter(p, 0.15, 0.16, 0.315, 0.81);
    shutter(p, 0.685, 0.16, 0.85, 0.81);
    sill(p, 0.29, 0.71, 0.17);
  },
  oldB: (p, r) => {
    wall(p);
    weather(p, r, 1.3);
    p.rect(0.32, 0.17, 0.68, 0.81, '#2b2b2b', { rough: 0.9 });
    shutter(p, 0.335, 0.17, 0.495, 0.8);
    shutter(p, 0.505, 0.17, 0.665, 0.8);
    sill(p, 0.29, 0.71, 0.17);
  },
  stoneA: (p, r) => {
    wall(p);
    ashlar(p, 9, 3, r);
    p.rect(0.27, 0.13, 0.73, 0.87, '#f4f1ea', { tint: 0.8, rough: 0.85 });
    p.tone(0.27, 0.84, 0.73, 0.87, true, 0.1, 0);
    sash(p, 0.33, 0.17, 0.67, 0.81, 2, 3, '#ded8ca');
    sill(p, 0.25, 0.75, 0.16);
  },
  stoneB: (p, r) => {
    wall(p);
    ashlar(p, 9, 3, r);
    p.rect(0.27, 0.13, 0.73, 0.87, '#f4f1ea', { tint: 0.8, rough: 0.85 });
    sash(p, 0.33, 0.17, 0.67, 0.81, 2, 3, '#ded8ca');
    p.rect(0.34, 0.5, 0.66, 0.8, '#d9cfb8', { rough: 0.9, glass: 0.3 });
    sill(p, 0.25, 0.75, 0.16);
    // Jardinière.
    p.rect(0.31, 0.16, 0.69, 0.21, '#6d3f2c', { rough: 0.8 });
    for (let i = 0; i < 26; i++) p.rect(0.31 + r.next() * 0.36, 0.2 + r.next() * 0.05, 0.35 + r.next() * 0.34, 0.225 + r.next() * 0.05, r.chance(0.3) ? '#b0453c' : '#4f6a35', { rough: 0.9 }, 0.6);
  },
  bourgeoisA: (p, r) => {
    wall(p);
    ashlar(p, 7, 2, r, 0.1);
    p.rect(0.24, 0, 0.76, 0.93, '#f6f3ec', { tint: 0.85, rough: 0.85 });
    p.rect(0.2, 0.9, 0.8, 0.95, '#faf7f0', { tint: 0.8, rough: 0.8 });
    p.tone(0.22, 0.86, 0.78, 0.9, true, 0, 0.3);
    sash(p, 0.31, 0.04, 0.69, 0.84, 2, 4, '#efebe2');
    railing(p, 0.27, 0.73, 0.04, 0.33);
  },
  bourgeoisB: (p, r) => {
    wall(p);
    ashlar(p, 7, 2, r, 0.1);
    p.rect(0.24, 0, 0.76, 0.93, '#f6f3ec', { tint: 0.85, rough: 0.85 });
    p.rect(0.2, 0.9, 0.8, 0.95, '#faf7f0', { tint: 0.8, rough: 0.8 });
    sash(p, 0.31, 0.04, 0.69, 0.84, 2, 4, '#efebe2');
    blind(p, 0.325, 0.675, 0.42, 0.83, '#d8d2c4');
    railing(p, 0.27, 0.73, 0.04, 0.33);
  },
  officeA: (p, r) => {
    wall(p);
    weather(p, r, 0.7);
    p.tone(0, 0.94, 1, 1, true, 0.1, 0.02).tone(0, 0, 0.05, 1, true, 0.12, 0, true);
    sash(p, 0.09, 0.24, 0.91, 0.88, 3, 1, '#3c4143', 0.02);
    p.rect(0.09, 0.08, 0.91, 0.2, '#b9b9b6', { tint: 0.7, rough: 0.8 });
  },
  officeB: (p, r) => {
    wall(p);
    weather(p, r, 0.7);
    p.tone(0, 0.94, 1, 1, true, 0.1, 0.02).tone(0, 0, 0.05, 1, true, 0.12, 0, true);
    sash(p, 0.09, 0.24, 0.91, 0.88, 3, 1, '#3c4143', 0.02);
    blind(p, 0.11, 0.64, r.range(0.4, 0.6), 0.87, '#c9c6bc');
    p.rect(0.09, 0.08, 0.91, 0.2, '#b9b9b6', { tint: 0.7, rough: 0.8 });
  },
  ribbonA: (p, r) => {
    wall(p);
    weather(p, r, 0.6);
    p.rect(0, 0.33, 1, 0.9, '#33383a', FRAME);
    for (let i = 0; i < 3; i++) p.rect(i / 3 + 0.012, 0.35, (i + 1) / 3 - 0.012, 0.88, '#1e2a30', GLASS);
    p.tone(0, 0.82, 1, 0.9, true, 0, 0.45).tone(0, 0.28, 1, 0.33, true, 0.02, 0.2);
  },
  ribbonB: (p, r) => {
    wall(p);
    weather(p, r, 0.6);
    p.rect(0, 0.33, 1, 0.9, '#33383a', FRAME);
    for (let i = 0; i < 3; i++) p.rect(i / 3 + 0.012, 0.35, (i + 1) / 3 - 0.012, 0.88, '#1e2a30', GLASS);
    blind(p, 0.345, 0.655, 0.5, 0.88, '#d5d2c8');
    p.tone(0, 0.82, 1, 0.9, true, 0, 0.45);
  },
  glassA: (p) => {
    p.rect(0, 0, 1, 1, '#2b3337', { rough: 0.4 });
    p.rect(0.012, 0.24, 0.494, 0.985, '#23343a', { glass: 1, rough: 0.04, tint: 0.25 }).rect(0.506, 0.24, 0.988, 0.985, '#23343a', { glass: 1, rough: 0.04, tint: 0.25 });
    p.rect(0.012, 0.015, 0.494, 0.22, '#3c4c51', { glass: 0.55, rough: 0.12, tint: 0.5 }).rect(0.506, 0.015, 0.988, 0.22, '#3c4c51', { glass: 0.55, rough: 0.12, tint: 0.5 });
  },
  glassB: (p) => {
    p.rect(0, 0, 1, 1, '#2b3337', { rough: 0.4 });
    p.rect(0.012, 0.24, 0.494, 0.985, '#23343a', { glass: 1, rough: 0.04, tint: 0.25 }).rect(0.506, 0.24, 0.988, 0.985, '#23343a', { glass: 1, rough: 0.04, tint: 0.25 });
    blind(p, 0.02, 0.488, 0.62, 0.98, '#8d9694');
    p.rect(0.012, 0.015, 0.494, 0.22, '#3c4c51', { glass: 0.55, rough: 0.12, tint: 0.5 }).rect(0.506, 0.015, 0.988, 0.22, '#3c4c51', { glass: 0.55, rough: 0.12, tint: 0.5 });
  },
  brickA: (p, r) => {
    bricks(p, r, 30, 11);
    p.rect(0.27, 0.81, 0.73, 0.88, '#dcd5c6', { rough: 0.85 });
    sash(p, 0.31, 0.2, 0.69, 0.81, 2, 2, '#e4e0d6');
    sill(p, 0.27, 0.73, 0.2, '#dcd5c6');
  },
  brickB: (p, r) => {
    bricks(p, r, 30, 11);
    p.rect(0.27, 0.81, 0.73, 0.88, '#dcd5c6', { rough: 0.85 });
    sash(p, 0.31, 0.2, 0.69, 0.81, 2, 2, '#e4e0d6');
    blind(p, 0.325, 0.675, 0.52, 0.8, '#cbbfa6');
    sill(p, 0.27, 0.73, 0.2, '#dcd5c6');
  },
  modernA: (p, r) => {
    wall(p);
    weather(p, r, 0.5);
    sash(p, 0.12, 0.02, 0.88, 0.8, 3, 1, '#3d4142', 0.02);
    p.tone(0, 0.92, 1, 1, true, 0, 0.12);
  },
  modernB: (p, r) => {
    wall(p);
    weather(p, r, 0.5);
    sash(p, 0.12, 0.02, 0.62, 0.8, 2, 1, '#3d4142', 0.02);
    p.rect(0.36, 0.04, 0.6, 0.78, '#dcd6ca', { rough: 0.9, glass: 0.3 });
    p.rect(0.7, 0.3, 0.9, 0.78, '#a8a29a', { rough: 0.7, tint: 0.4 });
    p.tone(0, 0.92, 1, 1, true, 0, 0.12);
  },
  villaA: (p, r) => {
    wall(p);
    weather(p, r, 0.6);
    sash(p, 0.32, 0.24, 0.68, 0.76, 2, 2, '#f1ede4');
    shutter(p, 0.16, 0.23, 0.305, 0.77);
    shutter(p, 0.695, 0.23, 0.84, 0.77);
    sill(p, 0.29, 0.71, 0.24);
  },
  villaB: (p, r) => {
    wall(p);
    weather(p, r, 0.6);
    sash(p, 0.24, 0.24, 0.76, 0.76, 3, 2, '#f1ede4');
    p.rect(0.26, 0.26, 0.42, 0.74, '#e2d8c4', { rough: 0.9, glass: 0.3 });
    sill(p, 0.21, 0.79, 0.24);
  },
  metalA: (p, r) => {
    wall(p);
    corrugation(p, 0, 0, 1, 1, 30, 0.3);
    weather(p, r, 1.8);
    p.tone(0, 0.97, 1, 1, true, 0.25, 0.25);
  },
  metalB: (p, r) => {
    wall(p);
    corrugation(p, 0, 0, 1, 1, 30, 0.3);
    weather(p, r, 1.8);
    p.rect(0.08, 0.42, 0.92, 0.8, '#4a5052', FRAME);
    for (let i = 0; i < 5; i++) p.rect(0.1 + i * 0.163, 0.45, 0.1 + i * 0.163 + 0.148, 0.77, '#39484a', { glass: 0.75, rough: 0.25 });
  },
  blankPlaster: (p, r) => {
    wall(p);
    weather(p, r, 2.2);
    p.rect(0.1, 0.2, 0.55, 0.7, '#d8d8d8', WALL, 0.25);
  },
  blankBrick: (p, r) => {
    bricks(p, r, 32, 22);
    weather(p, r, 1.4);
  },
  blankConcrete: (p, r) => {
    wall(p);
    weather(p, r, 1.6);
    for (const x of [0, 0.5]) p.tone(x, 0, x + 0.006, 1, true, 0.3, 0.3);
    p.tone(0, 0, 1, 0.012, true, 0.3, 0.3);
  },
  shopA: (p, r) => shopfront(p, r, WOOD, '#c4c4c4', 'wood'),
  shopB: (p, r) => shopfront(p, r, { rough: 0.35 }, '#33383b', 'steel'),
  shopC: (p, r) => shopfront(p, r, WOOD, '#bcbcbc', 'cafe'),
  shopD: (p) => {
    p.rect(0, 0, 1, 0.94, '#c0c0c0', WOOD);
    p.rect(0.06, 0.02, 0.94, 0.77, '#8f9698', { rough: 0.55 });
    for (let i = 0; i < 24; i++) p.tone(0.06, 0.02 + i * 0.0312, 0.94, 0.034 + i * 0.0312, true, 0.34, 0.02);
    p.tone(0, 0, 1, 0.06, true, 0.45, 0.05);
  },
  doorOld: (p, r) => {
    wall(p);
    weather(p, r, 0.8);
    p.rect(0.22, 0, 0.78, 0.86, '#efeade', { tint: 0.75, rough: 0.85 });
    p.arch(0.29, 0, 0.71, 0.8, 0.09, '#a8a8a8', WOOD);
    p.arch(0.33, 0.62, 0.67, 0.77, 0.07, '#2a3030', { glass: 0.8, rough: 0.1, emit: 0.35 });
    for (const x of [0.33, 0.515]) p.tone(x, 0.05, x + 0.155, 0.3, true, 0.25, 0.1).tone(x, 0.33, x + 0.155, 0.58, true, 0.25, 0.1);
    p.rect(0.495, 0, 0.505, 0.6, '#1c1c1c', { rough: 0.7 });
    p.rect(0.47, 0.3, 0.485, 0.32, '#d8b25c', { rough: 0.3 });
    p.rect(0.82, 0.42, 0.87, 0.52, '#b9bcbd', { rough: 0.35 });
    p.tone(0, 0, 1, 0.05, true, 0.35, 0);
  },
  arcade: (p, r) => {
    wall(p);
    ashlar(p, 8, 3, r, 0.2);
    p.arch(0.14, 0, 0.86, 0.88, 0.2, '#f1ede3', { tint: 0.8, rough: 0.85 });
    p.arch(0.2, 0, 0.8, 0.83, 0.18, '#241f1a', { glass: 0.55, rough: 0.12, emit: 0.55 });
    p.glow(0.24, 0.05, 0.76, 0.6, 0.25, 0.75);
    p.rect(0.49, 0, 0.51, 0.8, '#3a3027', FRAME).rect(0.2, 0.54, 0.8, 0.56, '#3a3027', FRAME);
    p.rect(0.2, 0, 0.8, 0.14, '#4a3c30', { rough: 0.7 });
    p.tone(0, 0, 1, 0.05, true, 0.35, 0);
  },
  lobbyA: (p) => lobby(p, false),
  lobbyB: (p) => lobby(p, true),
  garageDoor: (p, r) => {
    bricks(p, r, 24, 14);
    p.rect(0.12, 0, 0.88, 0.86, '#cfc8b8', { rough: 0.85 });
    p.rect(0.16, 0, 0.84, 0.81, '#b4b4b4', WOOD);
    for (let i = 0; i < 6; i++) p.tone(0.16, i * 0.135, 0.84, i * 0.135 + 0.02, true, 0.4, 0.05);
    for (let i = 0; i < 4; i++) p.rect(0.2 + i * 0.16, 0.57, 0.32 + i * 0.16, 0.65, '#28322f', { glass: 0.8, rough: 0.1 });
    p.tone(0, 0, 1, 0.05, true, 0.4, 0);
  },
  warehouseDoor: (p, r) => {
    wall(p);
    corrugation(p, 0, 0, 1, 1, 30, 0.3);
    weather(p, r, 2);
    p.rect(0.18, 0, 0.82, 0.84, '#3b4042', { rough: 0.6 });
    p.rect(0.205, 0, 0.795, 0.81, '#b8b8b8', WOOD);
    corrugation(p, 0.205, 0, 0.795, 0.81, 14, 0.35);
    for (const x of [0.18, 0.795]) for (let i = 0; i < 9; i++) p.rect(x, i * 0.055, x + 0.025, i * 0.055 + 0.028, i % 2 ? '#1c1c1c' : '#d7a42c', { rough: 0.7 });
    p.tone(0, 0, 1, 0.06, true, 0.45, 0);
  },
  villaGround: (p, r) => {
    wall(p);
    weather(p, r, 0.7);
    sash(p, 0.3, 0.24, 0.7, 0.76, 2, 2, '#f1ede4');
    shutter(p, 0.14, 0.23, 0.285, 0.77);
    shutter(p, 0.715, 0.23, 0.86, 0.77);
    sill(p, 0.27, 0.73, 0.24);
    p.tone(0, 0, 1, 0.09, true, 0.32, 0.16);
  },
  parkingBand: (p) => {
    p.rect(0, 0, 1, 1, '#12161a', { rough: 0.9, emit: 0.1 });
    p.glow(0, 0.42, 1, 0.92, 0.05, 0.3);
    p.rect(0, 0, 1, 0.4, '#e2e2de', { tint: 0.9, rough: 0.85 });
    p.tone(0, 0.36, 1, 0.4, false, 0, 0.2).tone(0, 0, 1, 0.1, true, 0.25, 0);
    p.rect(0.46, 0.4, 0.54, 1, '#c9c9c4', { tint: 0.9, rough: 0.85 });
    p.rect(0, 0.93, 1, 1, '#d2d2cd', { tint: 0.9, rough: 0.85 });
  },
  plinth: (p, r) => {
    wall(p);
    ashlar(p, 5, 3, r, 0.34);
    weather(p, r, 2);
  },
};

/** Peint tous les modules. Renvoie la couleur (alpha : part teintée) et les propriétés. */
export function makeFacadeTextures(size: number, anisotropy: number): { color: DataArrayTexture; mask: DataArrayTexture } {
  const layers = FACADE_LAYERS.length;
  const color = new Uint8Array(size * size * 4 * layers);
  const mask = new Uint8Array(size * size * 4 * layers);
  const painter = new ModulePainter(size);
  FACADE_LAYERS.forEach((name, i) => {
    PAINT[name](painter, new Rng(`facade-${name}`));
    painter.read(color, mask, i * size * size * 4);
  });
  const make = (data: Uint8Array<ArrayBuffer>): DataArrayTexture => {
    const t = new DataArrayTexture(data, size, size, layers);
    t.format = RGBAFormat;
    t.wrapS = t.wrapT = RepeatWrapping;
    t.minFilter = LinearMipmapLinearFilter;
    t.magFilter = LinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = anisotropy;
    t.needsUpdate = true;
    return t;
  };
  const c = make(color);
  c.colorSpace = SRGBColorSpace;
  return { color: c, mask: make(mask) };
}
