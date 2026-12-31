import { CITY } from '../config/city';
import { facadeIndex } from '../config/facades';
import { LANDMARKS } from '../config/places';
import { signIndex } from '../config/signs';
import type { CityBuilder } from './build';
import { band, shade } from './lots';
import { LAYER } from './mesh';
import { inset } from './polygon';
import { beam, block, column, lathe, lattice, sheet } from './shapes';
import { terrainHeight } from './terrain';

/** Tour de verre du quartier d'affaires, siège de la Banque du Phare. */
function glassTower(c: CityBuilder): void {
  const base = [4.5, -108.2, 34, -107.1, 38, -103.1, 38, -69, 34.4, -66.8, 2.4, -103.9];
  const s = c.sector(LANDMARKS.tower.x, LANDMARKS.tower.z);
  const y0 = CITY.curb;
  const shaft = (pts: readonly number[], from: number, to: number, storey: number, ground: boolean): void => {
    const n = pts.length / 2;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const [px, pz, qx, qz] = [pts[i * 2], pts[i * 2 + 1], pts[j * 2], pts[j * 2 + 1]];
      const l = Math.hypot(qx - px, qz - pz);
      const cols = Math.max(1, Math.round(l / 3));
      const layer = ground ? facadeIndex('lobbyA') : facadeIndex('glassA');
      s.facade.wall(qx, qz, px, pz, from, to, cols, Math.max(1, Math.round((to - from) / storey)), i * 31, 0x8fb0b6, layer, 2, 60 + i, ground ? 1 : 0.44, 1);
    }
  };
  shaft(base, y0, 7, 7, true);
  shaft(base, 7, 88, 3.9, false);
  const crown = inset(base, 2.2).points;
  shaft(crown, 88, 99, 3.7, false);
  for (const [pts, y] of [[base, 88], [crown, 99]] as const) s.solid.polygon(pts, () => y, null, 0x4b5052, LAYER.gravel);
  const n = base.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const [px, pz, qx, qz] = [base[i * 2], base[i * 2 + 1], base[j * 2], base[j * 2 + 1]];
    band(s.solid, px, pz, qx, qz, 7, 7.7, 0.3, 0x2c3336, LAYER.metal);
    band(s.solid, px, pz, qx, qz, 87.4, 88.3, 0.25, 0x5fc9da, LAYER.light);
    const [ax, az, bx, bz] = [crown[i * 2], crown[i * 2 + 1], crown[j * 2], crown[j * 2 + 1]];
    band(s.solid, ax, az, bx, bz, 98.6, 100, 0.2, 0x7fe0ee, LAYER.light);
    // Arêtes : un trait de lumière froide par angle.
    column(s.solid, px, pz, 7.6, 87.6, 0.16, 0.16, 5, 0x58b4c4, LAYER.light, false);
  }
  lattice(s.solid, 28, -96, 99, 112, 0.6, 0x7d868a, LAYER.lattice);
  beam(s.solid, 28, 112, -96, 28, 119, -96, 0.08, 0x9aa3a6, LAYER.metal);
  c.beacons.push(28, 119.3, -96);
  c.walls.push({ shape: 'prism', points: base, y0: -0.5, y1: 88 });
  c.buildings.push({ footprint: base, y0: 0, y1: 100, zone: 'business' });
  c.reserved.push(base);
  c.signs.push({ text: signIndex('BANQUE DU PHARE'), x: 38.1, y: 5.9, z: -86, ux: 0, uz: -1, width: 11, height: 1.4, blade: false });
  c.signs.push({ text: signIndex('BANQUE DU PHARE'), x: 19, y: 5.9, z: -107.8, ux: -1, uz: -0.037, width: 9, height: 1.2, blade: false });
  for (const [x, z] of [[40.6, -98], [40.6, -90], [40.6, -76], [8, -112.6], [18, -112.2], [28, -111.8]]) c.prop('planter', x, z, 0, 1);
}

/** Église Saint-Elme et son clocher. */
function church(c: CityBuilder): void {
  const { x, z } = LANDMARKS.church;
  const s = c.sector(x, z);
  const m = s.solid;
  const y = terrainHeight(x, z);
  const stone = 0xb9ae98;
  const [x0, x1, z0, z1] = [x - 13, x + 21, z - 7, z + 7];
  const wall = y + 9.5;
  const ridge = y + 16;
  block(m, x0, z0, x1, z1, y - 2, wall, stone, LAYER.stone);
  m.face(x1 + 0.4, wall - 0.1, z0 - 0.5, x0 - 0.2, wall - 0.1, z0 - 0.5, x0 - 0.2, ridge, z, x1 + 0.4, ridge, z, 0x5a5f63, LAYER.tiles);
  m.face(x0 - 0.2, wall - 0.1, z1 + 0.5, x1 + 0.4, wall - 0.1, z1 + 0.5, x1 + 0.4, ridge, z, x0 - 0.2, ridge, z, 0x5a5f63, LAYER.tiles);
  for (const [vx, dir] of [[x1, 1], [x0, -1]]) {
    const v = [[vx, wall, z0], [vx, wall, z1], [vx, ridge - 0.1, z]].map(([a, b, d]) => m.vertex(a, b, d, dir, 0, 0, d, b, stone, LAYER.stone));
    if (dir < 0) m.triangle(v[0], v[1], v[2]);
    else m.triangle(v[1], v[0], v[2]);
  }
  // Contreforts et baies.
  for (let i = 0; i < 6; i++) {
    const bx = x0 + 3 + i * 5.6;
    for (const [e, dir] of [[z0, -1], [z1, 1]]) {
      block(m, bx - 0.45, Math.min(e, e + dir * 1.1), bx + 0.45, Math.max(e, e + dir * 1.1), y - 2, y + 7, shade(stone, 0.94), LAYER.stone);
      if (i < 5) {
        const [a, b] = [bx + 1.9, bx + 3.7];
        const k = e + dir * 0.05;
        if (dir < 0) m.wall(b, k, a, k, y + 3, y + 3, y + 7.4, y + 7.4, 0x7a5a2c, LAYER.light);
        else m.wall(a, k, b, k, y + 3, y + 3, y + 7.4, y + 7.4, 0x7a5a2c, LAYER.light);
      }
    }
  }
  // Chevet arrondi.
  lathe(m, x1, z, [[5.2, y - 2], [5.2, y + 7.5], [5.5, y + 7.5], [0.2, y + 11.5]], 14, stone, LAYER.stone);
  // Clocher.
  const tx = x0 - 3.2;
  const half = 3.7;
  block(m, tx - half, z - half, tx + half, z + half, y - 2, y + 27, stone, LAYER.stone);
  for (const h of [9.5, 18.5, 27]) block(m, tx - half - 0.3, z - half - 0.3, tx + half + 0.3, z + half + 0.3, y + h - 0.4, y + h, shade(stone, 1.08), LAYER.concrete, true);
  const face = (y0: number, y1: number, w: number, tint: number, layer: number): void => {
    const e = half + 0.06;
    m.wall(tx + w, z - e, tx - w, z - e, y0, y0, y1, y1, tint, layer);
    m.wall(tx - w, z + e, tx + w, z + e, y0, y0, y1, y1, tint, layer);
    m.wall(tx - e, z - w, tx - e, z + w, y0, y0, y1, y1, tint, layer);
    m.wall(tx + e, z + w, tx + e, z - w, y0, y0, y1, y1, tint, layer);
  };
  face(y + 20.5, y + 25.6, 1.3, 0x1c1a17, LAYER.plain);
  face(y + 13, y + 15.8, 1.35, 0xf3e6c4, LAYER.light);
  face(y + 0.4, y + 4.6, 1.35, 0x4a2f1e, LAYER.planks);
  // Flèche à quatre pans.
  const k = half + 0.35;
  const apex = y + 41.8;
  const c4 = [[tx - k, z - k], [tx + k, z - k], [tx + k, z + k], [tx - k, z + k]];
  for (let i = 0; i < 4; i++) {
    const [ax, az] = c4[(i + 1) % 4];
    const [bx, bz] = c4[i];
    const nx = (ax + bx) / 2 - tx;
    const nz = (az + bz) / 2 - z;
    const l = Math.hypot(nx, nz);
    const v = [
      m.vertex(ax, y + 27, az, nx / l, 0.25, nz / l, 0, 0, 0x4d5357, LAYER.tiles),
      m.vertex(bx, y + 27, bz, nx / l, 0.25, nz / l, 8, 0, 0x4d5357, LAYER.tiles),
      m.vertex(tx, apex, z, nx / l, 0.25, nz / l, 4, 15, 0x4d5357, LAYER.tiles),
    ];
    m.triangle(v[0], v[1], v[2]);
  }
  beam(m, tx, apex - 0.3, z, tx, apex + 1.8, z, 0.06, 0xc9a24a, LAYER.metal);
  beam(m, tx - 0.5, apex + 1.1, z, tx + 0.5, apex + 1.1, z, 0.06, 0xc9a24a, LAYER.metal);
  c.wallBlock(x0, z0, x1, z1, y - 2, ridge);
  c.wallBlock(tx - half, z - half, tx + half, z + half, y - 2, y + 27);
  c.walls.push({ shape: 'cylinder', x: x1, y: y + 3, z, radius: 5.2, half: 5, low: false });
  c.buildings.push({ footprint: [x0 - 7, z0, x1 + 5, z0, x1 + 5, z1, x0 - 7, z1], y0: y, y1: y + 27, zone: 'old' });
  c.reserved.push([x0 - 9, z0 - 2, x1 + 7, z0 - 2, x1 + 7, z1 + 2, x0 - 9, z1 + 2]);
  // Platanes autour du parvis.
  for (const [a, b] of [[-360, 22], [-358, 74], [-342, 82], [-318, 80], [-300, 76], [-296, 20], [-314, 12], [-340, 14]]) c.prop('tree', a, b, a, 1.05);
  for (const [a, b, r] of [[-352, 30, 0.8], [-352, 62, 2.2], [-309, 70, 3], [-308, 20, 0.2]]) c.prop('bench', a, b, r);
}

/** Phare, au bout de la jetée. */
function lighthouse(c: CityBuilder): void {
  const { x, z, height } = LANDMARKS.lighthouse;
  const m = c.sector(x, z).solid;
  const y = CITY.curb;
  column(m, x, z, CITY.seaLevel - 2, y, 11.5, 11, 26, 0x9a917f, LAYER.stone);
  const mesh = c.sector(x, z).ground;
  const start = mesh.indices.length;
  const disk: number[] = [];
  for (let i = 0; i < 26; i++) disk.push(x + Math.cos((i / 26) * Math.PI * 2) * 11, z + Math.sin((i / 26) * Math.PI * 2) * 11);
  mesh.polygon(disk, () => y + 0.01, null, 0xa69780, LAYER.pavers);
  c.drivable(mesh, start, 'sidewalk');
  for (let i = 0; i < 26; i++) {
    const a = ((i + 0.5) / 26) * Math.PI * 2;
    const [ux, uz] = [-Math.sin(a), Math.cos(a)];
    const [px, pz] = [x + Math.cos(a) * 10.8, z + Math.sin(a) * 10.8];
    // La jetée arrive par le nord.
    if (pz < z - 9.6) continue;
    m.box(px, y - 0.1, pz, ux, uz, 1.32, 0.2, 0.7, 0xa89f8f, LAYER.stone);
    c.wallBox(px, y, pz, 0.2, 0.7, 1.35, Math.atan2(ux, uz), true);
    c.walls.push({ shape: 'limit', ax: px - ux * 1.4, az: pz - uz * 1.4, bx: px + ux * 1.4, bz: pz + uz * 1.4, y });
  }
  const zc = z + 1.5;
  lathe(m, x, zc, [[4.6, y], [4.4, y + 1.6], [3.5, y + 1.8]], 20, 0x9a917f, LAYER.stone);
  const r = (t: number): number => 3.4 - 1.1 * t;
  const bands = 5;
  for (let i = 0; i < bands; i++) {
    const [t0, t1] = [i / bands, (i + 1) / bands];
    lathe(m, x, zc, [[r(t0), y + 1.7 + (height - 5) * t0], [r(t1), y + 1.7 + (height - 5) * t1]], 20, i % 2 ? 0x8f2f26 : 0xe9e4d8, LAYER.plain);
  }
  const g = y + height - 3.3;
  lathe(m, x, zc, [[2.3, g], [3.3, g + 0.35], [3.3, g + 0.6], [0, g + 0.6]], 20, 0x8f2f26, LAYER.plain);
  for (let i = 0; i < 16; i++) {
    const [a, b] = [(i / 16) * Math.PI * 2, ((i + 1) / 16) * Math.PI * 2];
    sheet(m, x + Math.cos(a) * 3.15, zc + Math.sin(a) * 3.15, x + Math.cos(b) * 3.15, zc + Math.sin(b) * 3.15, g + 0.6, g + 0.6, g + 1.6, g + 1.6, 0x2a2d2f, LAYER.railing);
  }
  column(m, x, zc, g + 0.6, g + 3.1, 1.6, 1.6, 12, 0x9fc4c8, LAYER.glass, false);
  column(m, x, zc, g + 1.2, g + 2.6, 0.6, 0.6, 8, 0xffe2a8, LAYER.light);
  lathe(m, x, zc, [[1.95, g + 3.1], [1.8, g + 3.4], [0.9, g + 4.4], [0.15, g + 4.8], [0.1, g + 5.8], [0, g + 5.9]], 16, 0x8f2f26, LAYER.plain);
  c.walls.push({ shape: 'cylinder', x, y: y + 10, z: zc, radius: 4.5, half: 11, low: false });
  c.buildings.push({ footprint: [x - 4, zc - 4, x + 4, zc - 4, x + 4, zc + 4, x - 4, zc + 4], y0: 0, y1: height, zone: 'coast' });
  c.reserved.push([x - 11, z - 11, x + 11, z - 11, x + 11, z + 11, x - 11, z + 11]);
}

/** Grue portuaire et cargo à quai : la silhouette du port. */
function portCrane(c: CityBuilder): void {
  const { x, z, height } = LANDMARKS.crane;
  const m = c.sector(x, z).solid;
  const paint = 0xb5482c;
  const [xa, xb, za, zb] = [x - 10, x + 10, z - 9, z + 9];
  for (const lx of [xa, xb]) {
    for (const lz of [za, zb]) {
      block(m, lx - 0.7, lz - 0.7, lx + 0.7, lz + 0.7, 1.2, 24, paint, LAYER.paint);
      block(m, lx - 1, lz - 2.2, lx + 1, lz + 2.2, 0, 1.3, 0x3a3f41, LAYER.metal);
      c.wallBlock(lx - 1, lz - 2.2, lx + 1, lz + 2.2, -0.3, 1.3);
      c.wallBlock(lx - 0.7, lz - 0.7, lx + 0.7, lz + 0.7, 1, 24);
    }
    block(m, lx - 0.5, za, lx + 0.5, zb, 13, 14.4, paint, LAYER.paint, true);
    block(m, lx - 0.5, za, lx + 0.5, zb, 23, 24.6, paint, LAYER.paint, true);
    beam(m, lx, 1.4, za, lx, 13, zb, 0.22, paint, LAYER.paint);
  }
  for (const lz of [za, zb]) {
    block(m, xa, lz - 0.5, xb, lz + 0.5, 23, 24.6, paint, LAYER.paint, true);
    beam(m, xa, 14, lz, xb, 23.4, lz, 0.25, paint, LAYER.paint);
  }
  // Flèche au-dessus de l'eau, contre-flèche côté terre.
  const boom = 30;
  for (const s of [-1, 1]) {
    const e = z + s * 3;
    sheet(m, xa - 16, e, xb + 46, e, boom, boom, boom + 2.4, boom + 2.4, paint, LAYER.lattice);
    beam(m, xa - 16, boom, e, xb + 46, boom, e, 0.28, paint, LAYER.paint);
    beam(m, xa - 16, boom + 2.4, e, xb + 46, boom + 2.4, e, 0.2, paint, LAYER.paint);
    for (const lx of [xa, xb]) block(m, lx - 0.6, e - 0.6, lx + 0.6, e + 0.6, 24, boom, paint, LAYER.paint);
    beam(m, xa + 4, boom + 2.4, e, xb - 2, height, z, 0.32, paint, LAYER.paint);
    beam(m, xb, boom + 2.4, e, xb - 2, height, z, 0.32, paint, LAYER.paint);
    beam(m, xb - 2, height, z, xb + 40, boom + 2.4, e, 0.07, 0x2f3335, LAYER.metal);
    beam(m, xb - 2, height, z, xa - 14, boom + 2.4, e, 0.07, 0x2f3335, LAYER.metal);
  }
  for (let i = 0; i <= 12; i++) block(m, xa - 16 + i * 6.8 - 0.15, z - 3, xa - 16 + i * 6.8 + 0.15, z + 3, boom, boom + 0.3, paint, LAYER.paint, true);
  block(m, xa - 15, z - 2.8, xa - 7, z + 2.8, boom + 0.3, boom + 4.8, 0xd8d2c2, LAYER.corrugated);
  block(m, xb + 14, z - 1.5, xb + 17, z + 1.5, boom - 3, boom - 0.2, 0xd8d2c2, LAYER.paint, true);
  beam(m, xb + 24, boom, z, xb + 24, 15, z, 0.05, 0x2f3335, LAYER.metal);
  block(m, xb + 18, z - 1.25, xb + 30.2, z + 1.25, 12.2, 14.8, 0x2f5f73, LAYER.corrugated, true);
  c.beacons.push(xb - 2, height + 0.4, z, xb + 46, boom + 2.9, z, xa - 16, boom + 2.9, z);
  for (const lz of [za, zb]) block(m, xb - 0.6, lz + 0.8, xb + 0.6, lz + 1, 21, 22.4, 0xdff2ff, LAYER.light);

  // Cargo amarré.
  const hull = [606, 236, 606, 92, 609, 78, 617, 66, 625, 78, 628, 92, 628, 236, 625, 241, 609, 241];
  const k = hull.length / 2;
  const deck = 4.6;
  const cx = 617;
  for (let i = 0; i < k; i++) {
    const j = (i + 1) % k;
    const [ax, az, bx, bz] = [hull[i * 2], hull[i * 2 + 1], hull[j * 2], hull[j * 2 + 1]];
    // Sens horaire vu du ciel : l'extérieur se lit de b vers a.
    const lower = (px: number, pz: number): [number, number] => [cx + (px - cx) * 0.9, 156 + (pz - 156) * 0.985];
    const [a0, a1] = lower(ax, az);
    const [b0, b1] = lower(bx, bz);
    m.face(b0, CITY.seaLevel - 1, b1, a0, CITY.seaLevel - 1, a1, ax, -0.6, az, bx, -0.6, bz, 0x7d2e25, LAYER.metal);
    m.wall(bx, bz, ax, az, -0.6, -0.6, deck, deck, 0x1f3a48, LAYER.metal);
    m.wall(bx, bz, ax, az, deck, deck, deck + 0.9, deck + 0.9, 0xd8d2c2, LAYER.metal);
    m.wall(ax, az, bx, bz, deck, deck, deck + 0.9, deck + 0.9, 0xd8d2c2, LAYER.metal);
  }
  m.polygon(hull, () => deck, null, 0x6d4438, LAYER.metal);
  block(m, 608, 214, 626, 230, deck, deck + 13, 0xe6e2d8, LAYER.plain);
  for (const h of [3.5, 6.5, 9.5]) {
    m.wall(626, 213.9, 608, 213.9, deck + h, deck + h, deck + h + 1.2, deck + h + 1.2, 0xb98a4a, LAYER.light);
    m.wall(607.9, 214, 607.9, 230, deck + h, deck + h, deck + h + 1.2, deck + h + 1.2, 0xb98a4a, LAYER.light);
  }
  column(m, 617, 232.5, deck, deck + 18, 2.2, 2, 12, 0xb5482c, LAYER.metal);
  const colors = [0x8c3b2a, 0x2f5f73, 0xb0752f, 0x4b5f4a, 0x9b4f3a, 0x27485a];
  const rng = c.rng.fork('cargo');
  for (let r = 0; r < 7; r++) {
    const zc = 100 + r * 15;
    if (Math.abs(zc - z) < 9) continue;
    for (let q = 0; q < 7; q++) {
      const n = rng.int(1, 3);
      for (let h = 0; h < n; h++) m.box(608.6 + q * 2.7 + 0.5, deck + h * 2.6, zc, 0, 1, 6.1, 1.25, 2.56, rng.pick(colors), LAYER.corrugated);
    }
  }
}

/** Château d'eau de la colline. */
function waterTower(c: CityBuilder): void {
  const [x, z] = [-528, -368];
  const y = terrainHeight(x, z) - 0.6;
  const m = c.sector(x, z).solid;
  lathe(m, x, z, [[3.4, y], [2.3, y + 6], [2.1, y + 14], [3.2, y + 17], [7.4, y + 20.5], [7.8, y + 22.5], [7.8, y + 25], [7.3, y + 25.6], [2, y + 26.8], [0, y + 26.9]], 22, 0xc7c0b0, LAYER.concrete);
  c.walls.push({ shape: 'cylinder', x, y: y + 7, z, radius: 3, half: 9, low: false });
  c.buildings.push({ footprint: [x - 3, z - 3, x + 3, z - 3, x + 3, z + 3, x - 3, z + 3], y0: y, y1: y + 27, zone: 'hill' });
  c.beacons.push(x, y + 27.4, z);
}

export function buildLandmarks(c: CityBuilder): void {
  glassTower(c);
  church(c);
  lighthouse(c);
  portCrane(c);
  waterTower(c);
}
