import { BufferAttribute, BufferGeometry, CanvasTexture, LinearMipmapLinearFilter, Mesh, MeshStandardMaterial, SRGBColorSpace } from 'three';
import { RISKS, type Risk } from '../../config/city';
import { SIGNS } from '../../config/signs';
import type { SignBoard } from '../../world/build';
import { applyCityLight, nameProgram } from '../shared';

const COLUMNS = 2;
const CELL_W = 512;
const CELL_H = 64;
const ICON = 128;
const ICONS_PER_ROW = 8;

/** Pictogrammes des raccourcis : losange jaune, dessin noir, lisibles sans la couleur. */
const ICON_DRAW: Record<Risk, (c: CanvasRenderingContext2D) => void> = {
  narrow: (c) => {
    for (const s of [-1, 1]) line(c, [s * 0.34, 0.42, s * 0.34, 0.14, s * 0.12, -0.08, s * 0.12, -0.42], 0.09);
  },
  pillars: (c) => {
    for (const x of [-0.3, 0, 0.3]) c.fillRect(x - 0.05, -0.2, 0.1, 0.55);
    c.fillRect(-0.42, -0.36, 0.84, 0.13);
  },
  dirt: (c) => {
    for (const y of [-0.16, 0.08, 0.32]) line(c, [-0.42, y, -0.2, y - 0.14, 0, y, 0.2, y - 0.14, 0.42, y], 0.08);
  },
  gravel: (c) => {
    for (const [x, y, r] of [[-0.26, 0.22, 0.11], [0.04, 0.26, 0.14], [0.32, 0.2, 0.09], [-0.1, -0.02, 0.1], [0.18, -0.04, 0.12], [0, -0.28, 0.08]]) dot(c, x, y, r);
  },
  stairs: (c) => line(c, [-0.42, 0.34, -0.2, 0.34, -0.2, 0.12, 0.02, 0.12, 0.02, -0.1, 0.24, -0.1, 0.24, -0.32, 0.42, -0.32], 0.1),
  stalls: (c) => {
    line(c, [-0.42, -0.1, -0.28, -0.34, 0.28, -0.34, 0.42, -0.1, -0.42, -0.1], 0.08);
    for (const x of [-0.32, 0.32]) c.fillRect(x - 0.04, -0.1, 0.08, 0.5);
    c.fillRect(-0.34, 0.12, 0.68, 0.09);
  },
  crates: (c) => {
    for (const [x, y] of [[-0.36, 0.04], [0.04, 0.04], [-0.16, -0.36]]) {
      line(c, [x, y, x + 0.32, y, x + 0.32, y + 0.32, x, y + 0.32, x, y], 0.06);
      line(c, [x, y, x + 0.32, y + 0.32], 0.05);
    }
  },
  gate: (c) => {
    for (const x of [-0.36, -0.18, 0, 0.18, 0.36]) c.fillRect(x - 0.035, -0.34, 0.07, 0.7);
    c.fillRect(-0.42, -0.2, 0.84, 0.08);
    c.fillRect(-0.42, 0.16, 0.84, 0.08);
  },
  planks: (c) => {
    for (const y of [-0.34, -0.12, 0.1, 0.32]) c.fillRect(-0.42, y - 0.06, 0.84, 0.13);
  },
  pumps: (c) => {
    c.fillRect(-0.28, -0.34, 0.36, 0.7);
    c.clearRect(-0.21, -0.27, 0.22, 0.2);
    line(c, [0.08, 0.02, 0.24, 0.02, 0.24, 0.28, 0.36, 0.28, 0.36, -0.16, 0.24, -0.3], 0.06);
  },
  containers: (c) => {
    for (const y of [-0.3, 0.06]) {
      line(c, [-0.42, y, 0.42, y, 0.42, y + 0.28, -0.42, y + 0.28, -0.42, y], 0.06);
      for (const x of [-0.24, -0.06, 0.12, 0.3]) c.fillRect(x - 0.02, y, 0.04, 0.28);
    }
  },
  arch: (c) => {
    c.beginPath();
    c.moveTo(-0.42, 0.4);
    c.lineTo(-0.42, -0.36);
    c.lineTo(0.42, -0.36);
    c.lineTo(0.42, 0.4);
    c.lineTo(0.22, 0.4);
    c.lineTo(0.22, 0.06);
    c.arc(0, 0.06, 0.22, 0, Math.PI, true);
    c.lineTo(-0.22, 0.4);
    c.fill();
  },
};

function line(c: CanvasRenderingContext2D, p: readonly number[], width: number): void {
  c.lineWidth = width;
  c.beginPath();
  c.moveTo(p[0], p[1]);
  for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
  c.stroke();
}

function dot(c: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  c.beginPath();
  c.arc(x, y, r, 0, 7);
  c.fill();
}

function drawIcon(c: CanvasRenderingContext2D, x: number, y: number, risk: Risk): void {
  c.save();
  c.translate(x + ICON / 2, y + ICON / 2);
  c.fillStyle = '#2b2f31';
  c.fillRect(-ICON / 2, -ICON / 2, ICON, ICON);
  c.rotate(Math.PI / 4);
  c.fillStyle = '#f0b429';
  c.fillRect(-ICON * 0.36, -ICON * 0.36, ICON * 0.72, ICON * 0.72);
  c.lineWidth = 4;
  c.strokeStyle = '#1b1b1b';
  c.strokeRect(-ICON * 0.32, -ICON * 0.32, ICON * 0.64, ICON * 0.64);
  c.rotate(-Math.PI / 4);
  // Le dessin passe par une image à part : ses découpes ne trouent pas le panneau.
  const layer = document.createElement('canvas');
  layer.width = layer.height = ICON;
  const l = layer.getContext('2d') as CanvasRenderingContext2D;
  l.translate(ICON / 2, ICON / 2);
  l.scale(ICON * 0.52, ICON * 0.52);
  l.fillStyle = l.strokeStyle = '#141414';
  l.lineJoin = l.lineCap = 'round';
  ICON_DRAW[risk](l);
  c.drawImage(layer, -ICON / 2, -ICON / 2);
  c.restore();
}

/** Toutes les enseignes de la ville : une seule texture, un seul maillage. Quatre sommets par panneau simple. */
export function makeSigns(boards: readonly SignBoard[], anisotropy: number): Mesh<BufferGeometry, MeshStandardMaterial> {
  const rows = Math.ceil(SIGNS.length / COLUMNS);
  const iconTop = rows * CELL_H;
  const canvas = document.createElement('canvas');
  canvas.width = CELL_W * COLUMNS;
  canvas.height = iconTop + Math.ceil(RISKS.length / ICONS_PER_ROW) * ICON;
  const c = canvas.getContext('2d') as CanvasRenderingContext2D;
  SIGNS.forEach((s, i) => {
    const x = (i % COLUMNS) * CELL_W;
    const y = Math.floor(i / COLUMNS) * CELL_H;
    c.save();
    c.beginPath();
    c.rect(x, y, CELL_W, CELL_H);
    c.clip();
    c.fillStyle = s.back;
    c.fillRect(x, y, CELL_W, CELL_H);
    c.fillStyle = 'rgba(255,255,255,0.08)';
    c.fillRect(x, y, CELL_W, 5);
    c.strokeStyle = s.ink;
    c.globalAlpha = 0.35;
    c.lineWidth = 2;
    c.strokeRect(x + 6, y + 6, CELL_W - 12, CELL_H - 12);
    c.globalAlpha = 1;
    c.fillStyle = s.ink;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    let size = 46;
    do {
      c.font = `700 ${size}px "Barlow Condensed", sans-serif`;
      size -= 2;
    } while (c.measureText(s.text).width > CELL_W - 60 && size > 16);
    c.fillText(s.text, x + CELL_W / 2, y + CELL_H / 2 + 2);
    c.restore();
  });
  RISKS.forEach((r, i) => drawIcon(c, (i % ICONS_PER_ROW) * ICON, iconTop + Math.floor(i / ICONS_PER_ROW) * ICON, r));
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = anisotropy;
  map.minFilter = LinearMipmapLinearFilter;

  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const glow: number[] = [];
  const idx: number[] = [];
  const quad = (b: SignBoard, side: number): void => {
    // Vue de face, le sens de lecture va vers la droite : la normale est à droite du trajet.
    const nx = -b.uz * side;
    const nz = b.ux * side;
    const ux = b.ux * side;
    const uz = b.uz * side;
    const off = b.blade ? 0.06 : 0;
    const base = pos.length / 3;
    const icon = b.icon !== undefined;
    const n = b.icon ?? b.text;
    const [cw, ch, per, top] = icon ? [ICON, ICON, ICONS_PER_ROW, iconTop] : [CELL_W, CELL_H, COLUMNS, 0];
    const u0 = ((n % per) * cw + 3) / canvas.width;
    const u1 = (((n % per) + 1) * cw - 3) / canvas.width;
    const v1 = 1 - (top + Math.floor(n / per) * ch + 2) / canvas.height;
    const v0 = 1 - (top + (Math.floor(n / per) + 1) * ch - 2) / canvas.height;
    for (const [a, h] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]) {
      pos.push(b.x + ux * a * b.width + nx * off, b.y + h * b.height, b.z + uz * a * b.width + nz * off);
      nor.push(nx, 0, nz);
      glow.push(icon ? 0.25 : SIGNS[b.text].glow);
      // Un drapeau se lit de bas en haut : le texte est couché.
      if (b.blade) uv.push(u0 + (u1 - u0) * (h + 0.5), v1 + (v0 - v1) * (a + 0.5));
      else uv.push(u0 + (u1 - u0) * (a + 0.5), v0 + (v1 - v0) * (h + 0.5));
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  // Les panneaux portés par un objet cassable viennent en premier : leur rang donne leurs sommets.
  for (const b of [...boards].sort((p, q) => Number(q.prop !== undefined) - Number(p.prop !== undefined))) {
    quad(b, 1);
    if (b.blade) quad(b, -1);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setAttribute('glow', new BufferAttribute(new Float32Array(glow), 1));
  g.setIndex(idx);

  const m = new MeshStandardMaterial({ map, roughness: 0.45, metalness: 0 });
  m.onBeforeCompile = (shader): void => {
    applyCityLight(shader);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float glow;\nvarying float vGlow;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = glow;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGlow;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vGlow * ( 0.12 + uNight * 2.6 );');
  };
  nameProgram(m, 'city-signs');
  const mesh = new Mesh(g, m);
  mesh.matrixAutoUpdate = false;
  mesh.receiveShadow = true;
  return mesh;
}
