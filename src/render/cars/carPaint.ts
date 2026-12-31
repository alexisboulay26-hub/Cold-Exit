import type { CarDesign, LightShape } from '../../config/carShapes';
import { DECAL_INK } from '../../config/looks';
import { DEG, lerp } from '../../core/math';
import { Rng } from '../../core/rng';
import { SWATCHES, type CarBody, type Swatch } from './bodyGeometry';
import { luma } from './dress';

/** Matière : couleur, rugosité, métal, et part teintée par la couleur de la voiture. */
interface Finish {
  c: string;
  r: number;
  m: number;
  p: number;
}

const PAINT: Finish = { c: '#ffffff', r: 0.27, m: 0, p: 1 };
const GAP: Finish = { c: '#070809', r: 0.8, m: 0, p: 0 };
const PLASTIC: Finish = { c: '#1b1c1e', r: 0.62, m: 0, p: 0 };
const RUBBER: Finish = { c: '#0c0d0e', r: 0.85, m: 0, p: 0 };
const GLASS: Finish = { c: '#0a0e11', r: 0.05, m: 0.1, p: 0 };
const CHROME: Finish = { c: '#cfd1d2', r: 0.2, m: 0.95, p: 0 };
const DARK: Finish = { c: '#060606', r: 0.95, m: 0, p: 0 };
const PLATE: Finish = { c: '#d8d6cc', r: 0.5, m: 0, p: 0 };

const hex = (n: number): string => `#${n.toString(16).padStart(6, '0')}`;
/** Clarté linéaire d'un gris donné en sRGB. */
const linearLevel = (c: string): number => {
  const v = parseInt(c.slice(3, 5), 16) / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const channel = (v: number): number => Math.round(Math.min(1, Math.max(0, v)) * 255);

/** Dessine en même temps la couleur et les propriétés de surface, en mètres. */
class Painter {
  readonly albedo: HTMLCanvasElement;
  readonly params: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D[];
  private readonly ppm: number;
  private readonly h: number;

  constructor(width: number, height: number, ppm: number) {
    this.ppm = ppm;
    this.albedo = document.createElement('canvas');
    this.params = document.createElement('canvas');
    this.h = Math.round(height * ppm);
    this.ctx = [this.albedo, this.params].map((c) => {
      c.width = Math.round(width * ppm);
      c.height = this.h;
      const ctx = c.getContext('2d');
      if (!ctx) throw new Error('canvas 2d indisponible');
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      return ctx;
    });
  }

  /** Place le repère : `mirror` = -1 dessine le flanc droit avec les mêmes coordonnées. */
  frame(u: number, v: number, mirror = 1): void {
    for (const c of this.ctx) c.setTransform(this.ppm * mirror, 0, 0, -this.ppm, u * this.ppm, this.h - v * this.ppm);
  }

  use(f: Finish, alpha = 1): this {
    const [a, p] = this.ctx;
    // Une zone peinte est noire dans la couleur propre : la teinte vient du canal rouge, en lumière
    // linéaire. Les deux s'additionnent, donc les bords restent nets quand la texture est réduite.
    a.fillStyle = a.strokeStyle = f.p > 0 ? '#000000' : f.c;
    // Rouge : quantité de peinture, vert : rugosité, bleu : métal (ordre de la matière standard).
    p.fillStyle = p.strokeStyle = `rgb(${channel(f.p * linearLevel(f.c))},${channel(f.r)},${channel(f.m)})`;
    a.globalAlpha = p.globalAlpha = alpha;
    return this;
  }

  poly(pts: readonly (readonly [number, number])[]): this {
    for (const c of this.ctx) {
      c.beginPath();
      pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
      c.closePath();
      c.fill();
    }
    return this;
  }

  rect(x0: number, y0: number, x1: number, y1: number, r = 0): this {
    for (const c of this.ctx) {
      c.beginPath();
      if (r > 0) c.roundRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0), r);
      else c.rect(x0, y0, x1 - x0, y1 - y0);
      c.fill();
    }
    return this;
  }

  line(pts: readonly (readonly [number, number])[], width: number): this {
    for (const c of this.ctx) {
      c.lineWidth = width;
      c.beginPath();
      pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
      c.stroke();
    }
    return this;
  }

  arc(x: number, y: number, r: number, a0: number, a1: number, width: number): this {
    for (const c of this.ctx) {
      c.lineWidth = width;
      c.beginPath();
      c.arc(x, y, r, a0, a1);
      c.stroke();
    }
    return this;
  }

  disc(x: number, y: number, r: number): this {
    for (const c of this.ctx) {
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      c.fill();
    }
    return this;
  }

  /** Texte lisible de l'extérieur, quel que soit le côté dessiné. */
  text(label: string, x: number, y: number, size: number, mirror = 1, angle = 0): this {
    for (const c of this.ctx) {
      c.save();
      c.translate(x, y);
      c.rotate(angle);
      c.scale(mirror, -1);
      // Les polices minuscules se dessinent mal : on compose à 100 unités, puis on réduit.
      c.scale(size / 100, size / 100);
      c.font = '700 100px "Barlow Condensed", "Arial Narrow", sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(label, 0, 0);
      c.restore();
    }
    return this;
  }

  /** Assombrit en dégradé vertical, de `from` à `to` (1 = inchangé), sans toucher aux reflets. */
  shade(x0: number, y0: number, x1: number, y1: number, from: number, to: number): this {
    this.ctx.forEach((c, i) => {
      const g = c.createLinearGradient(0, y0, 0, y1);
      const stop = (k: number): string => (i === 0 ? `rgb(${channel(k)},${channel(k * 0.97)},${channel(k * 0.93)})` : `rgb(${channel(k)},255,255)`);
      g.addColorStop(0, stop(from));
      g.addColorStop(1, stop(to));
      c.globalAlpha = 1;
      c.globalCompositeOperation = 'multiply';
      c.fillStyle = g;
      c.fillRect(x0, y0, x1 - x0, y1 - y0);
      c.globalCompositeOperation = 'source-over';
    });
    return this;
  }

  clip(pts: readonly (readonly [number, number])[], draw: () => void): void {
    for (const c of this.ctx) {
      c.save();
      c.beginPath();
      pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
      c.closePath();
      c.clip();
    }
    draw();
    for (const c of this.ctx) c.restore();
  }
}

export interface CarTextures {
  albedo: HTMLCanvasElement;
  params: HTMLCanvasElement;
}

/** Peint la peau dépliée d'une voiture. `ppm` : pixels par mètre. */
export function paintCar(body: CarBody, design: CarDesign, ppm: number, plate: string): CarTextures {
  const { surface: b, layout: l } = body;
  const d = design.details;
  const s = design.shape;
  const p = new Painter(l.width, l.height, ppm);
  const rng = new Rng(`peinture-${b.dims.length}-${d.color}`);
  const paint: Finish = { ...PAINT, m: d.metallic, r: d.rough ?? (d.wear > 0.3 ? 0.4 : 0.26) };
  const accent: Finish = { c: hex(d.accent), r: 0.36, m: 0, p: 0 };
  const bumperFinish: Finish = d.bumper === 'body' ? paint : d.bumper === 'chrome' ? CHROME : PLASTIC;

  p.frame(0, 0);
  p.use(paint).rect(0, 0, l.width, l.height);
  if (d.wear > 0) weather(p, l.width, l.height, d.wear, rng);

  const zF = b.dims.wheelbase / 2;
  const sF = b.sAtZ(zF);
  const sR = b.sAtZ(-zF);
  const R = b.archRadius;
  const wheelY = b.dims.wheelRadius;
  const doorFront = b.sAtZ(Math.min(s.cowlZ - 0.12, zF - R - 0.06));
  const doorEnd = b.sAtZ(Math.max(-zF + R * 0.35, s.deckZ + 0.12));
  const doorMid = d.doors === 4 ? lerp(doorFront, doorEnd, 0.52) : b.sAtZ(-zF + R + 0.12);
  const belt = (sPos: number): number => {
    const cols = b.columns;
    let i = 1;
    while (i < cols.length - 1 && cols[i].s < sPos) i++;
    return cols[i].top;
  };

  for (const side of [1, -1]) {
    p.frame(l.centerU, 0, side);
    const end = b.half + 0.3;

    // Bas de caisse et pare-chocs.
    p.use(d.cladding ? PLASTIC : RUBBER, 1).rect(0, 0, end, s.sill + (d.cladding ? 0.1 : 0.045));
    const bumperTop = lerp(s.frontLip, s.noseY, 0.62);
    const rearTop = lerp(s.rearLip, s.tailY, 0.52);
    const sBumperF = sF - R - 0.005;
    const sBumperR = sR + R + 0.005;
    p.use(bumperFinish).rect(0, 0, sBumperF, bumperTop).rect(sBumperR, 0, end, rearTop);
    p.use(GAP).line([[0, bumperTop], [sBumperF, bumperTop + 0.01]], 0.011).line([[sBumperR, rearTop + 0.005], [end, rearTop]], 0.011);
    if (d.bumper === 'black') {
      p.use({ ...PLASTIC, c: '#2a2c2e', r: 0.5 }).rect(0, bumperTop - 0.05, sBumperF, bumperTop - 0.022).rect(sBumperR, rearTop - 0.05, end, rearTop - 0.022);
    }
    p.use(RUBBER).rect(0, 0, sBumperF, s.frontLip + 0.05).rect(sBumperR, 0, end, s.rearLip + 0.05);

    // Moulure latérale.
    if (d.sideTrim) {
      p.use(PLASTIC).rect(sF + R, 0.47, sR - R, 0.535, 0.012);
      p.use({ ...CHROME, r: 0.35 }).line([[sF + R + 0.02, 0.522], [sR - R - 0.02, 0.522]], 0.007);
    }

    drawLivery(p, b, design, side, { sF, sR, doorFront, doorMid, doorEnd, R });

    // Portes.
    const y0 = s.sill + 0.07;
    const doors: [number, number][] = d.doors === 4 ? [[doorFront, doorMid], [doorMid, doorEnd]] : [[doorFront, doorMid]];
    for (const [a, c] of doors) {
      const rearDoor = d.doors === 4 && c === doorEnd;
      const cut = rearDoor ? sR - R - 0.035 : c;
      const outline: [number, number][] = [[a, belt(a) - 0.01], [a, y0 + 0.02], [a + 0.03, y0], [cut - 0.03, y0]];
      if (rearDoor) {
        // La porte arrière contourne le passage de roue.
        for (let k = 0; k <= 6; k++) {
          const an = Math.PI - (k / 6) * 62 * DEG;
          outline.push([sR + Math.cos(an) * (R + 0.045), wheelY + Math.sin(an) * (R + 0.045)]);
        }
        outline.push([c, belt(c) - 0.01]);
      } else outline.push([c, y0 + 0.02], [c, belt(c) - 0.01]);
      p.use(GAP).line(outline, 0.012);
      const hy = belt(c) - 0.115;
      p.use(d.wear > 0.3 ? PLASTIC : paint).rect(c - 0.24, hy - 0.014, c - 0.07, hy + 0.016, 0.012);
      p.use(GAP, 0.6).line([[c - 0.235, hy - 0.02], [c - 0.075, hy - 0.02]], 0.006);
    }
    // Trappe à essence, d'un seul côté.
    if (side < 0) p.use(GAP, 0.9).arc(sR + 0.2, belt(sR) - 0.17, 0.072, 0, Math.PI * 2, 0.007);

    // Tours d'ailes.
    for (const sc of [sF, sR]) {
      if (d.cladding) p.use(PLASTIC).arc(sc, wheelY, R + 0.028, -0.5, Math.PI + 0.5, 0.062);
      else p.use(GAP, 0.55).arc(sc, wheelY, R + 0.004, -0.4, Math.PI + 0.4, 0.018);
    }
    // Joint entre aile avant et capot, clignotant latéral.
    p.use({ c: '#b4641a', r: 0.3, m: 0, p: 0 }).rect(sF + R + 0.05, belt(sF + R) - 0.17, sF + R + 0.12, belt(sF + R) - 0.14, 0.008);

    drawFront(p, design, plate, side);
    drawRear(p, b, design, plate, side, rearTop);

    // Salissures basses et ombre sous l'épaule.
    p.shade(0, 0, end, 0.42, 0.5 - d.wear * 0.2, 1);
  }

  drawCabin(p, body, design, paint);
  drawTop(p, body, design, paint, plate);
  drawSwatches(p, l, paint, accent);
  return { albedo: p.albedo, params: p.params };
}

/** Peinture fatiguée : taches claires, micro-rayures, départs de rouille. */
function weather(p: Painter, w: number, h: number, wear: number, rng: Rng): void {
  for (let i = 0; i < 420 * wear; i++) {
    const r = rng.range(0.02, 0.16);
    p.use({ c: rng.chance(0.6) ? '#d5d2ca' : '#a9a59b', r: 0.62, m: 0, p: 1 }, 0.05 + rng.next() * 0.07).disc(rng.range(0, w), rng.range(0, h), r);
  }
  for (let i = 0; i < 90 * wear; i++) {
    const x = rng.range(0, w);
    const y = rng.range(0, h);
    const a = rng.range(-0.3, 0.3);
    const len = rng.range(0.05, 0.4);
    p.use({ c: '#8b877e', r: 0.7, m: 0, p: 1 }, 0.25).line([[x, y], [x + Math.cos(a) * len, y + Math.sin(a) * len]], 0.003);
  }
  for (let i = 0; i < 46 * wear; i++) {
    const x = rng.range(0, w);
    const y = rng.range(0.2, 0.34);
    for (let k = 0; k < 5; k++) p.use({ c: '#4e2a17', r: 0.9, m: 0, p: 0 }, 0.35).disc(x + rng.range(-0.03, 0.03), y + rng.range(-0.02, 0.02), rng.range(0.003, 0.012));
  }
}

interface SideMarks {
  sF: number;
  sR: number;
  doorFront: number;
  doorMid: number;
  doorEnd: number;
  R: number;
}

/** Numéro peint sur les portières et le capot. */
const RACE_NUMBER = '7';
const contrast = (color: number): Finish => ({ c: luma(color) > DECAL_INK.limit ? '#1b1d1f' : '#efeade', r: 0.34, m: 0, p: 0 });

function drawLivery(p: Painter, b: CarBody['surface'], design: CarDesign, side: number, m: SideMarks): void {
  const d = design.details;
  const s = design.shape;
  const accent: Finish = { c: hex(d.accent), r: 0.34, m: 0, p: 0 };
  if (d.livery === 'police') {
    const dark = d.color < 0x808080;
    const cyan: Finish = { c: '#1fa3b8', r: 0.4, m: 0, p: 0 };
    const white: Finish = { c: '#eceeea', r: 0.3, m: 0, p: 0 };
    const a = m.sF + m.R + 0.05;
    const e = m.sR - m.R - 0.03;
    if (dark) p.use(white).poly([[m.doorFront, s.sill + 0.09], [m.doorEnd + 0.1, s.sill + 0.09], [m.doorEnd + 0.1, 1.2], [m.doorFront - 0.06, 1.2]]);
    else p.use(accent).poly([[0, 0], [b.half + 0.3, 0], [b.half + 0.3, 0.5], [m.sR, 0.5], [m.sF, 0.42], [0, 0.36]]);
    // Damier réfléchissant, à la hauteur des portes.
    const size = 0.085;
    const y0 = 0.52;
    for (let i = 0; a + i * size < e; i++) {
      for (let r = 0; r < 2; r++) p.use((i + r) % 2 ? cyan : dark ? accent : white).rect(a + i * size, y0 + r * size, Math.min(e, a + (i + 1) * size), y0 + (r + 1) * size);
    }
    p.use({ c: '#14233f', r: 0.35, m: 0, p: 0 }).text('POLICE', (m.doorFront + m.doorEnd) / 2, 0.795, 0.2, side);
  } else if (d.livery === 'stripes') {
    p.use(accent).rect(m.sF + m.R, 0.3, m.sR - m.R, 0.335).rect(m.sF + m.R, 0.35, m.sR - m.R, 0.36);
    p.use(accent).text('RS', m.sR - m.R - 0.2, 0.44, 0.12, side);
  } else if (d.livery === 'twoTone') {
    p.use(accent).rect(0, 0, b.half + 0.3, 0.5);
  } else if (d.livery === 'checker') {
    const a = m.sF + m.R + 0.06;
    const e = m.sR - m.R - 0.05;
    const n = Math.max(4, Math.round((e - a) / 0.13));
    const w = (e - a) / n;
    for (let i = 0; i < n; i++) p.use(accent).rect(a + i * w, 0.44 + (i % 2) * w, a + (i + 1) * w, 0.44 + ((i % 2) + 1) * w);
  } else if (d.livery === 'bolt') {
    const a = m.sF + m.R + 0.04;
    const e = m.sR - m.R - 0.02;
    const at = (k: number): number => lerp(a, e, k);
    p.use(accent).poly([[at(0), 0.7], [at(0.56), 0.64], [at(0.47), 0.54], [at(1), 0.5], [at(0.36), 0.38], [at(0.45), 0.49], [at(0), 0.6]]);
  } else if (d.livery === 'number') {
    const c = (m.doorFront + m.doorMid) / 2;
    p.use(accent).disc(c, 0.6, 0.23);
    p.use(contrast(d.accent)).text(RACE_NUMBER, c, 0.59, 0.36, side);
  } else if (d.livery === 'delivery') {
    p.use(accent).poly([[m.doorMid + 0.1, 0.62], [b.half + 0.3, 0.62], [b.half + 0.3, 0.84], [m.doorMid + 0.3, 0.84]]);
    p.use({ c: '#f3efe2', r: 0.35, m: 0, p: 0 }).text('SEL & MER', m.sR - 0.35, 0.73, 0.16, side);
  } else if (d.livery === 'taxi') {
    p.use(accent).rect(0, 0.6, b.half + 0.3, 0.7);
    p.use({ c: '#1b1c1e', r: 0.4, m: 0, p: 0 }).text('TAXI', (m.doorFront + m.doorMid) / 2, 0.8, 0.13, side);
  }
}

/** Contour d'un bloc optique dans l'espace (s, y). */
const lensOutline = (h: LightShape, at: (v: number) => number, grow = 0): [number, number][] => [
  [at(h.inner - grow), h.y0 - grow],
  [at(h.outer + grow), h.y0Out - grow],
  [at(h.outer + grow), h.y1Out + grow],
  [at(h.inner - grow), h.y1 + grow],
];

function drawFront(p: Painter, design: CarDesign, plate: string, side: number): void {
  const d = design.details;
  const g = d.grille;
  const w = g.width / 2;
  p.use(d.bumper === 'body' ? GAP : CHROME).rect(-0.2, g.y0 - 0.014, w + 0.014, g.y1 + 0.014, 0.02);
  p.use(DARK).rect(-0.2, g.y0, w, g.y1, 0.012);
  if (g.style === 'bars') {
    const n = Math.max(3, Math.round((g.y1 - g.y0) / 0.034));
    for (let i = 1; i < n; i++) {
      const y = lerp(g.y0, g.y1, i / n);
      p.use({ ...CHROME, c: '#77797a', r: 0.4 }).line([[0, y], [w - 0.01, y]], 0.009);
    }
  } else if (g.style === 'mesh') {
    for (let x = 0; x < w; x += 0.035) p.use({ ...PLASTIC, c: '#2c2e31' }).line([[x, g.y0], [x + 0.03, g.y1]], 0.006).line([[x + 0.03, g.y0], [x, g.y1]], 0.006);
  }
  p.use(DARK).rect(-0.2, d.intake.y0, d.intake.width / 2, d.intake.y1, 0.02);
  for (let y = d.intake.y0 + 0.03; y < d.intake.y1 - 0.01; y += 0.035) p.use(PLASTIC).line([[0, y], [d.intake.width / 2 - 0.02, y]], 0.008);
  // Antibrouillards.
  p.use(GAP).rect(d.intake.width / 2 + 0.05, d.intake.y0 + 0.01, d.intake.width / 2 + 0.17, d.intake.y1 - 0.01, 0.02);
  p.use({ c: '#b9bdbd', r: 0.2, m: 0.3, p: 0 }).disc(d.intake.width / 2 + 0.11, (d.intake.y0 + d.intake.y1) / 2, 0.026);
  // Écusson fictif : un losange.
  const ey = g.y1 + 0.028;
  p.use(CHROME).poly([[-0.034, ey], [0, ey - 0.02], [0.034, ey], [0, ey + 0.02]]);
  // Plaque.
  const py = Math.min(g.y0 - 0.075, 0.47);
  p.use(GAP).rect(-0.27, py - 0.062, 0.27, py + 0.062, 0.01);
  p.use(PLATE).rect(-0.255, py - 0.05, 0.255, py + 0.05, 0.008);
  p.use({ c: '#1a1c20', r: 0.5, m: 0, p: 0 }).text(plate, 0, py, 0.09, side);

  // Phares : boîtier sombre, réflecteurs brillants.
  const h = d.headlight;
  const at = (v: number): number => v;
  p.use(GAP).poly(lensOutline(h, at, 0.012));
  p.clip(lensOutline(h, at), () => {
    p.use({ c: '#4c5154', r: 0.12, m: 0.5, p: 0 }).rect(h.inner - 0.05, 0, h.outer + 0.05, 1.3);
    const split = lerp(h.inner, h.outer, 0.78);
    const cy = (h.y0 + h.y1) / 2;
    const r = Math.min(0.085, (h.y1 - h.y0) * 0.44);
    const n = Math.max(1, Math.round((split - h.inner) / (r * 2.3)));
    for (let i = 0; i < n; i++) {
      const x = lerp(h.inner, split, (i + 0.5) / n);
      p.use({ c: '#9aa1a4', r: 0.1, m: 0.8, p: 0 }).disc(x, cy, r);
      p.use({ c: '#f4f7f5', r: 0.05, m: 0.2, p: 0 }).disc(x, cy, r * 0.62);
    }
    p.use({ c: '#c46a1c', r: 0.15, m: 0, p: 0 }).rect(split, 0, h.outer + 0.05, 1.3);
    p.use(GAP).line([[split, 0], [split, 1.3]], 0.008);
  });
}

function drawRear(p: Painter, b: CarBody['surface'], design: CarDesign, plate: string, side: number, bumperTop: number): void {
  const d = design.details;
  const s = design.shape;
  const at = (v: number): number => b.half - v;
  const lidY = bumperTop + 0.03;
  const lidW = Math.min(d.taillight.inner - 0.03, b.halfWidth - s.cornerR - 0.02);
  const lid = Math.max(0.36, lidW);
  // Coffre ou hayon.
  p.use(GAP).line([[at(-0.1), lidY], [at(lid), lidY], [at(lid + 0.02), s.tailY - 0.02]], 0.011);

  const py = Math.min(lidY + 0.16, (lidY + s.tailY) / 2 + 0.02);
  const low = d.tailBar;
  const plateY = low ? s.rearLip + 0.18 : py;
  p.use(GAP).rect(at(0.33), plateY - 0.085, at(-0.33), plateY + 0.085, 0.02);
  p.use(PLATE).rect(at(0.255), plateY - 0.055, at(-0.255), plateY + 0.055, 0.008);
  p.use({ c: '#1a1c20', r: 0.5, m: 0, p: 0 }).text(plate, b.half, plateY, 0.1, side);
  const ey = plateY + (low ? 0.42 : 0.125);
  p.use(CHROME).poly([[at(0.03), ey], [at(0), ey - 0.018], [at(-0.03), ey], [at(0), ey + 0.018]]);

  // Catadioptres bas.
  p.use({ c: '#7a1010', r: 0.25, m: 0, p: 0 }).rect(at(b.halfWidth * 0.86), s.rearLip + 0.1, at(b.halfWidth * 0.7), s.rearLip + 0.13);

  const h = d.taillight;
  const tall = h.y1 - h.y0 > h.outer - h.inner;
  p.use(GAP).poly(lensOutline(h, at, 0.012));
  p.clip(lensOutline(h, at), () => {
    p.use({ c: '#8d1214', r: 0.14, m: 0, p: 0 }).rect(at(h.inner - 0.05), 0, at(h.outer + 0.05), 1.6);
    const amber: Finish = { c: '#b0601a', r: 0.15, m: 0, p: 0 };
    const clear: Finish = { c: '#c9cdcd', r: 0.12, m: 0.1, p: 0 };
    const x = (t: number): number => at(lerp(h.inner, h.outer, t));
    const y = (t: number): number => lerp(h.y0, h.y1, t);
    if (tall) p.use(clear).rect(x(-0.1), y(-0.1), x(1.1), y(0.17)).use(amber).rect(x(-0.1), y(0.17), x(1.1), y(0.41));
    else if (d.tailBar) p.use(clear).rect(x(0.605), 0, x(0.705), 1.6).use(amber).rect(x(0.705), 0, x(0.845), 1.6);
    else p.use(clear).rect(x(-0.1), 0, x(0.21), 1.6).use(amber).rect(x(0.21), y(0.635), x(1.1), y(1.2));
    // Stries du verre.
    for (let v = h.inner; v < h.outer; v += 0.022) p.use(GAP, 0.16).line([[at(v), 0], [at(v), 1.6]], 0.004);
    if (d.tailBar) p.use({ c: '#ff5a4a', r: 0.1, m: 0, p: 0 }).line([[at(h.inner), (h.y0 + h.y1) / 2], [at(h.outer), (h.y0Out + h.y1Out) / 2]], 0.018);
  });
  if (d.livery === 'police') p.use({ c: d.color < 0x808080 ? '#eceeea' : '#14233f', r: 0.35, m: 0, p: 0 }).text('POLICE', b.half, plateY + 0.15, 0.1, side);
}

function drawCabin(p: Painter, body: CarBody, design: CarDesign, paint: Finish): void {
  const { surface: b, layout: l } = body;
  const d = design.details;
  const h = b.cabinHeight;
  const seal = (pts: [number, number][]): void => {
    p.use(RUBBER).poly(grow(pts, 0.014));
    p.use(GLASS).poly(pts);
  };
  const [a0, a1] = b.cabinSideRange();
  const van = d.livery === 'delivery';
  for (const side of [1, -1]) {
    p.frame(l.centerU, l.cabinV, side);
    p.use(RUBBER).rect(0, 0, b.cabinHalf + 0.3, 0.035);

    // Pare-brise.
    const fw = b.cabinFaceWidth(false) + 0.03;
    p.use(RUBBER).rect(-0.2, 0.02, fw + 0.02, h - 0.03, 0.03);
    p.use(GLASS).rect(-0.2, 0.05, fw, h - 0.05, 0.03);
    p.use({ ...GLASS, c: '#171c20', r: 0.2 }).rect(-0.2, h - 0.1, 0.1, h - 0.05, 0.01);
    p.use(RUBBER).line([[0.06, 0.055], [fw - 0.12, 0.085]], 0.014).line([[-fw + 0.3, 0.055], [0.02, 0.09]], 0.012);

    // Lunette arrière : appuie-têtes et passagers en silhouette, dégivrage.
    if (!van) {
      const rw = b.cabinFaceWidth(true) + 0.02;
      const at = (v: number): number => b.cabinHalf - v;
      p.use(RUBBER).rect(at(rw + 0.02), 0.03, at(-0.2), h - 0.03, 0.03);
      p.use(GLASS).rect(at(rw), 0.055, at(-0.2), h - 0.055, 0.03);
      const seat: Finish = { c: '#1d2226', r: 0.12, m: 0, p: 0 };
      p.use(seat).rect(at(rw * 0.78), 0.055, at(rw * 0.26), h * 0.42, 0.03).rect(at(rw * 0.64), h * 0.38, at(rw * 0.4), h * 0.6, 0.03);
      for (let i = 1; i < 7; i++) p.use({ ...GLASS, c: '#1a2024' }, 0.8).line([[at(rw - 0.05), lerp(0.08, h - 0.09, i / 7)], [at(-0.1), lerp(0.08, h - 0.09, i / 7)]], 0.004);
    } else {
      p.use(GAP).line([[b.cabinHalf, 0], [b.cabinHalf, h]], 0.012);
    }

    // Vitres latérales, montant central noir.
    const x0 = a0 + 0.06;
    const x1 = a1 - (d.rim === 'heavy' ? 0.05 : 0.09);
    const top = h - 0.055;
    const slant = 0.045;
    if (van) {
      const wEnd = b.cabinSAtZ(design.shape.headerZ - 0.55);
      seal([[x0, 0.05], [wEnd, 0.05], [wEnd, top], [x0 + slant, top]]);
      p.use(GAP).line([[wEnd + 0.07, 0], [wEnd + 0.07, h]], 0.012);
      p.use({ c: hex(d.accent), r: 0.36, m: 0, p: 0 }).rect(wEnd + 0.3, 0.12, b.cabinHalf - 0.35, 0.2);
      p.use({ c: hex(d.accent), r: 0.36, m: 0, p: 0 }).text('LIVRAISON', (wEnd + b.cabinHalf) / 2, 0.42, 0.26, side);
    } else {
      const mid = lerp(x0, x1, d.doors === 4 ? 0.5 : 0.62);
      const pillar = 0.032;
      seal([[x0, 0.05], [mid - pillar, 0.05], [mid - pillar, top], [x0 + slant, top]]);
      seal([[mid + pillar, 0.05], [x1, 0.05], [x1 - slant, top], [mid + pillar, top]]);
      p.use(RUBBER).rect(mid - pillar, 0.036, mid + pillar, top + 0.012);
      if (d.rim === 'heavy' || b.design.shape.roofEndZ < -1.6) {
        const q = lerp(mid, x1, 0.62);
        p.use(paint).rect(q - 0.045, 0.036, q + 0.045, top + 0.02);
      }
    }
    p.shade(0, 0, b.cabinHalf + 0.3, 0.12, 0.6, 1);
  }
}

/** Agrandit un quadrilatère depuis son centre. */
function grow(pts: readonly [number, number][], by: number): [number, number][] {
  const cx = pts.reduce((a, q) => a + q[0], 0) / pts.length;
  const cy = pts.reduce((a, q) => a + q[1], 0) / pts.length;
  return pts.map(([x, y]) => [x + Math.sign(x - cx) * by, y + Math.sign(y - cy) * by]);
}

/** Vue de dessus : x = vers l'avant, y = vers la droite de la voiture. */
function drawTop(p: Painter, body: CarBody, design: CarDesign, paint: Finish, plate: string): void {
  const { surface: b, layout: l } = body;
  const d = design.details;
  const s = design.shape;
  const W = b.halfWidth;
  p.frame(l.topU - b.zRear, l.topV + W);
  const accent: Finish = { c: hex(d.accent), r: 0.34, m: 0, p: 0 };
  const hoodW = W * 0.79;
  const nose = b.zFront - 0.12;

  if (d.livery === 'stripes') {
    for (const y of [0.13, -0.13]) p.use(accent).rect(b.zRear - 0.1, y - 0.075, b.zFront + 0.1, y + 0.075);
  }
  if (d.livery === 'taxi') p.use(accent).rect(s.cowlZ, -W, s.cowlZ + 0.08, W);
  if (d.livery === 'bands') for (const y of [0.26, -0.26]) p.use(accent).rect(b.zRear - 0.1, y - 0.14, b.zFront + 0.1, y + 0.14);
  const hoodMid = lerp(s.cowlZ, nose, 0.55);
  if (d.livery === 'checker') {
    const w = 0.15;
    for (let i = -4; i < 4; i++) p.use(accent).rect(hoodMid + (i & 1) * w, i * w, hoodMid + ((i & 1) + 1) * w, (i + 1) * w);
  }
  if (d.livery === 'bolt') {
    const at = (k: number): number => lerp(s.cowlZ + 0.1, nose, k);
    p.use(accent).poly([[at(1), 0.12], [at(0.45), 0.34], [at(0.52), 0.1], [at(0), 0.2], [at(0.6), -0.16], [at(0.53), 0.06], [at(1), -0.02]]);
  }
  if (d.livery === 'number') {
    p.use(accent).disc(hoodMid, 0, 0.27);
    p.use(contrast(d.accent)).text(RACE_NUMBER, hoodMid, 0, 0.42, -1, Math.PI / 2);
  }

  // Capot : joints, puis grille d'auvent au pied du pare-brise.
  p.use(GAP).line([[nose, hoodW * 0.94], [s.cowlZ + 0.05, hoodW], [s.cowlZ + 0.05, -hoodW], [nose, -hoodW * 0.94]], 0.011);
  p.use(PLASTIC).poly([[s.cowlZ - 0.1, -W * 0.8], [s.cowlZ + 0.03, -W * 0.8], [s.cowlZ + 0.17, -0.3], [s.cowlZ + 0.17, 0.3], [s.cowlZ + 0.03, W * 0.8], [s.cowlZ - 0.1, W * 0.8]]);
  for (let y = -0.55; y <= 0.55; y += 0.06) p.use(DARK).line([[s.cowlZ + 0.06, y], [s.cowlZ + 0.12, y]], 0.012);
  // Nervures du capot.
  for (const y of [0.34, -0.34]) p.use({ ...paint, c: '#c9c9c9' }, 0.7).line([[nose - 0.05, y * 0.8], [s.cowlZ + 0.2, y * 1.15]], 0.012);

  // Coffre.
  if (s.deckZ - b.zRear > 0.3) {
    p.use(GAP).line([[b.zRear + 0.02, hoodW * 0.96], [s.deckZ - 0.12, hoodW], [s.deckZ - 0.14, -hoodW], [b.zRear + 0.02, -hoodW * 0.96]], 0.011);
  }
  // Toit : gouttières.
  const rw = W - s.tumble - 0.12;
  for (const y of [rw, -rw]) p.use(GAP, 0.8).line([[s.headerZ, y], [s.roofEndZ, y]], 0.01);
  if (d.livery === 'police') {
    const dark = d.color < 0x808080;
    const ink: Finish = { c: dark ? '#eceeea' : '#14233f', r: 0.35, m: 0, p: 0 };
    // Vue du dessus, le repère est en miroir : numéro lisible depuis l'arrière, mot lisible depuis l'avant.
    p.use(ink).text(plate, lerp(s.headerZ, s.roofEndZ, 0.8), 0, 0.42, -1, -Math.PI / 2);
    p.use(ink).text('POLICE', lerp(s.cowlZ, nose, 0.58), 0, 0.3, -1, Math.PI / 2);
  }
  // Ombre de contact au pied des vitres.
  p.use(DARK, 0.25).rect(s.deckZ - 0.05, -W * 0.86, s.deckZ - 0.02, W * 0.86);
}

function drawSwatches(p: Painter, l: CarBody['layout'], paint: Finish, accent: Finish): void {
  const finishes: Record<Swatch, Finish> = {
    paint,
    accent,
    black: PLASTIC,
    chrome: CHROME,
    dark: DARK,
    lensRed: { c: '#c2151a', r: 0.12, m: 0, p: 0 },
    lensBlue: { c: '#1646c8', r: 0.12, m: 0, p: 0 },
    lensClear: { c: '#d8dcdc', r: 0.1, m: 0, p: 0 },
    metal: { c: '#6d6f70', r: 0.35, m: 0.9, p: 0 },
    white: { c: '#f2efe2', r: 0.4, m: 0, p: 0 },
  };
  p.frame(l.swatchU, l.swatchV);
  SWATCHES.forEach((name, i) => {
    const x = (i % 5) * l.swatchSize;
    const y = Math.floor(i / 5) * l.swatchSize;
    p.use(finishes[name]).rect(x, y, x + l.swatchSize, y + l.swatchSize);
  });
}
