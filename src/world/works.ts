import { BRIDGE, CITY, NODES, TUNNEL } from '../config/city';
import { facadeIndex, ZONES } from '../config/facades';
import { signIndex } from '../config/signs';
import type { CityBuilder } from './build';
import { band, emitBuilding, shade } from './lots';
import { LAYER } from './mesh';
import type { Face } from './outline';
import { contains, inset, rectangle, simplify } from './polygon';
import { beam, block, column, lathe, lattice, sheet } from './shapes';
import { bridgeHeight, tunnelHeight } from './terrain';

const CONCRETE = 0xa5a49d;
const PORT_COLORS = [0x8c3b2a, 0x2f5f73, 0xb0752f, 0x4b5f4a, 0x6c6f72, 0x9b4f3a, 0x27485a, 0xc2b9a6] as const;

/** Tunnel du Canal : murs des rampes, têtes, voûte plate, éclairage. */
export function buildTunnel(c: CityBuilder): void {
  const [xw, z] = NODES.tw;
  const [xe] = NODES.te;
  const half = 5.4;
  const top = CITY.curb;
  const lip = top + TUNNEL.parapet;
  const m = c.sector(xw, z).solid;
  const step = 6;
  const wall = (x0: number, x1: number, y1: (x: number) => number, tint: number): void => {
    const n = Math.ceil((x1 - x0) / step);
    for (let i = 0; i < n; i++) {
      const a = x0 + ((x1 - x0) * i) / n;
      const b = x0 + ((x1 - x0) * (i + 1)) / n;
      const mesh = c.sector(a, z).solid;
      const [ya, yb] = [tunnelHeight(a) - 0.05, tunnelHeight(b) - 0.05];
      // Côté nord visible depuis le sud, et inversement ; soubassement sombre.
      for (const [y0a, y0b, y1a, y1b, t] of [[ya, yb, ya + 0.9, yb + 0.9, shade(tint, 0.55)], [ya + 0.9, yb + 0.9, y1(a), y1(b), tint]] as const) {
        if (y1a <= y0a && y1b <= y0b) continue;
        mesh.wall(a, z - half, b, z - half, y0a, y0b, Math.max(y0a, y1a), Math.max(y0b, y1b), t, LAYER.concrete);
        mesh.wall(b, z + half, a, z + half, y0b, y0a, Math.max(y0b, y1b), Math.max(y0a, y1a), t, LAYER.concrete);
      }
    }
  };
  const west = TUNNEL.west[0] + 5;
  const east = TUNNEL.east[1] - 5;
  wall(TUNNEL.west[0], xw, () => top, CONCRETE);
  wall(xe, TUNNEL.east[1], () => top, CONCRETE);
  wall(xw, xe, () => TUNNEL.ceiling, 0xbdb7a6);
  m.face(xw, TUNNEL.ceiling, z - half, xe, TUNNEL.ceiling, z - half, xe, TUNNEL.ceiling, z + half, xw, TUNNEL.ceiling, z + half, 0x5d5c58, LAYER.concrete);
  c.wallBlock(xw, z - half - 1, xe, z + half + 1, TUNNEL.ceiling, TUNNEL.ceiling + 0.4);
  for (const s of [-1, 1]) {
    const inner = z + s * half;
    const outer = z + s * (half + 0.32);
    c.prop('bollardQuay', TUNNEL.bollard[0], z + s * (half + 0.6 + TUNNEL.bollard[1]), 0, 1, 0x2d3236);
    c.wallBlock(xw, inner, xe, inner + s, -TUNNEL.depth - 1, TUNNEL.ceiling + 0.4);
    for (const [a, b] of [[west, xw], [xe, east]]) {
      const n = Math.ceil((b - a) / 24);
      for (let i = 0; i < n; i++) {
        const xa = a + ((b - a) * i) / n;
        const xb = a + ((b - a) * (i + 1)) / n;
        c.wallBlock(xa, inner, xb, inner + s * 0.6, Math.min(tunnelHeight(xa), tunnelHeight(xb)) - 0.6, lip, true);
      }
      const mesh = c.sector((a + b) / 2, z).solid;
      block(mesh, a, Math.min(inner, outer), b, Math.max(inner, outer), top - 0.05, lip, 0xb9b3a5, LAYER.concrete);
    }
  }
  // Têtes : bandeau de béton au-dessus de l'entrée, avec son nom.
  for (const [x, dir] of [[xw, -1], [xe, 1]] as const) {
    const mesh = c.sector(x, z).solid;
    const back = x - dir * 0.5;
    const w = half + 0.32;
    block(mesh, Math.min(x, back), z - w, Math.max(x, back), z + w, TUNNEL.ceiling, lip, 0xc6c0b2, LAYER.concrete, true);
    c.wallBlock(Math.min(x, back), z - w, Math.max(x, back), z + w, TUNNEL.ceiling, lip, true);
    c.signs.push({ text: signIndex('TUNNEL DU CANAL'), x: x + dir * 0.06, y: -1.35, z, ux: 0, uz: -dir, width: 6.4, height: 0.8, blade: false });
    // Bandes jaunes et noires sous le linteau.
    for (let i = 0; i < 18; i++) {
      const a = z - half + (i * half * 2) / 18;
      const b = a + (half * 2) / 18;
      const tint = i % 2 ? 0x1c1c1c : 0xd2a02e;
      if (dir < 0) mesh.wall(x - 0.02, a, x - 0.02, b, TUNNEL.ceiling, TUNNEL.ceiling, TUNNEL.ceiling + 0.32, TUNNEL.ceiling + 0.32, tint, LAYER.paint);
      else mesh.wall(x + 0.02, b, x + 0.02, a, TUNNEL.ceiling, TUNNEL.ceiling, TUNNEL.ceiling + 0.32, TUNNEL.ceiling + 0.32, tint, LAYER.paint);
    }
  }
  // Rampes lumineuses au plafond.
  for (let x = xw + 4; x < xe - 2; x += 9) {
    for (const s of [-1, 1]) block(c.sector(x, z).solid, x - 1.1, z + s * 3.1 - 0.12, x + 1.1, z + s * 3.1 + 0.12, TUNNEL.ceiling - 0.1, TUNNEL.ceiling, 0xffc98a, LAYER.lamp, true);
  }
}

/** Pont du Canal : tablier, garde-corps, piles, deux arcs d'acier bleu. */
export function buildBridge(c: CityBuilder): void {
  const z = -20;
  const half = 7.2 + 2.4;
  const [x0, x1] = [216, 307];
  const n = 13;
  const steel = 0x3f7d8c;
  const mesh = c.sector(BRIDGE.from + 5, z).solid;
  for (let i = 0; i < n; i++) {
    const a = x0 + ((x1 - x0) * i) / n;
    const b = x0 + ((x1 - x0) * (i + 1)) / n;
    const ya = bridgeHeight(a) + CITY.curb;
    const yb = bridgeHeight(b) + CITY.curb;
    for (const s of [-1, 1]) {
      const e = z + s * half;
      const [ax, bx, y0, y1] = s < 0 ? [b, a, yb, ya] : [a, b, ya, yb];
      // Rive du tablier, garde-corps ajouré et main courante.
      mesh.wall(bx, e, ax, e, y1 - 1.25, y0 - 1.25, y1, y0, 0x6d7376, LAYER.metal);
      if (a >= BRIDGE.from - 7 && b <= BRIDGE.to + 7) {
        sheet(mesh, a, e - s * 0.12, b, e - s * 0.12, ya, yb, ya + 1, yb + 1, steel, LAYER.railing);
        beam(mesh, a, ya + 1, e - s * 0.12, b, yb + 1, e - s * 0.12, 0.05, steel, LAYER.metal);
        c.wallLine(a, e - s * 0.1, b, e - s * 0.1, Math.min(ya, yb) - 0.6, 1.7 + Math.abs(yb - ya), 0.3, true);
        c.walls.push({ shape: 'limit', ax: a, az: e, bx: b, bz: e, y: Math.min(ya, yb) });
      }
    }
    mesh.face(a, ya - 1.25, z - half, b, yb - 1.25, z - half, b, yb - 1.25, z + half, a, ya - 1.25, z + half, 0x3c4042, LAYER.concrete);
  }
  for (const x of [240, 261, 282]) block(mesh, x - 1.1, z - half + 1, x + 1.1, z + half - 1, CITY.seaLevel - 2, bridgeHeight(x) - 0.9, 0x8f887c, LAYER.stone);
  // Arcs : caissons courbes et suspentes, hors des trottoirs.
  for (const s of [-1, 1]) {
    const e = z + s * (half + 0.45);
    const arc = (t: number): number => bridgeHeight(227 + 68 * t) + 0.3 + 11.5 * 4 * t * (1 - t);
    const path: number[] = [];
    for (let i = 0; i <= 16; i++) path.push(227 + (68 * i) / 16, arc(i / 16), e);
    mesh.tube(path, 0.5, 6, steel, LAYER.metal);
    for (let i = 1; i < 12; i++) {
      const t = i / 12;
      const x = 227 + 68 * t;
      beam(mesh, x, bridgeHeight(x) - 0.4, e, x, arc(t), e, 0.07, 0xb9c4c6, LAYER.metal);
    }
    for (const x of [227, 295]) block(mesh, x - 1, e - 0.9, x + 1, e + 0.9, CITY.seaLevel - 2, bridgeHeight(x) + 0.6, 0x8f887c, LAYER.stone);
  }
}

interface ParkingDef {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  /** Ouvertures : côté et position le long de ce côté. */
  gates: { side: 'n' | 's' | 'e' | 'w'; at: number }[];
  sign: string;
}

const PARKING_GATE = 4.2;
const CLEAR = 3.15;

/** Parking couvert : rez-de-chaussée à colonnes, ouvert sur la rue, et deux plateaux au-dessus. */
function coveredParking(c: CityBuilder, p: ParkingDef): void {
  const m = c.sector((p.x0 + p.x1) / 2, (p.z0 + p.z1) / 2).solid;
  const f = c.sector((p.x0 + p.x1) / 2, (p.z0 + p.z1) / 2).facade;
  const area = rectangle((p.x0 + p.x1) / 2, (p.z0 + p.z1) / 2, 1, 0, (p.x1 - p.x0) / 2, (p.z1 - p.z0) / 2);
  c.reserved.push(area);
  c.interiors.push({ points: area, ceiling: CLEAR + 0.3, light: 0.55 });
  const levels = 2;
  const y1 = CLEAR + 0.4 + levels * 2.9;
  // Dalle basse, façades ajourées des plateaux, toit.
  m.face(p.x0, CLEAR, p.z0, p.x1, CLEAR, p.z0, p.x1, CLEAR, p.z1, p.x0, CLEAR, p.z1, 0x8c8b85, LAYER.concrete);
  const edges = [[p.x0, p.z0, p.x1, p.z0], [p.x1, p.z0, p.x1, p.z1], [p.x1, p.z1, p.x0, p.z1], [p.x0, p.z1, p.x0, p.z0]];
  for (const [ax, az, bx, bz] of edges) {
    m.wall(bx, bz, ax, az, CLEAR, CLEAR, CLEAR + 0.4, CLEAR + 0.4, 0xc9c5ba, LAYER.concrete);
    f.wall(bx, bz, ax, az, CLEAR + 0.4, y1, Math.round(Math.hypot(bx - ax, bz - az) / 7), levels, 0, 0xc4c1b8, facadeIndex('parkingBand'), 1, 3, 0.6, 0);
  }
  block(m, p.x0, p.z0, p.x1, p.z1, y1, y1 + 0.02, 0x6f6f6c, LAYER.asphalt);
  for (const [ax, az, bx, bz] of edges) band(m, ax, az, bx, bz, y1 - 0.02, y1 + 0.9, 0.14, 0xc9c5ba, LAYER.concrete);
  c.wallBlock(p.x0, p.z0, p.x1, p.z1, CLEAR, y1 + 0.9);
  c.buildings.push({ footprint: area, y0: CLEAR, y1: y1 + 0.9, zone: 'business' });

  // Muret de rez-de-chaussée, interrompu aux entrées.
  const side = (s: 'n' | 's' | 'e' | 'w'): void => {
    const along = s === 'n' || s === 's';
    const from = along ? p.x0 : p.z0;
    const to = along ? p.x1 : p.z1;
    const fixed = s === 'n' ? p.z0 : s === 's' ? p.z1 : s === 'w' ? p.x0 : p.x1;
    const holes = p.gates.filter((g) => g.side === s).map((g) => g.at).sort((a, b) => a - b);
    const spans: [number, number][] = [];
    let cur = from;
    for (const h of holes) {
      spans.push([cur, h - PARKING_GATE]);
      cur = h + PARKING_GATE;
    }
    spans.push([cur, to]);
    const inward = s === 'n' || s === 'w' ? 0.28 : -0.28;
    for (const [a, b] of spans) {
      const r = along ? [a, fixed, b, fixed + inward] : [fixed, a, fixed + inward, b];
      const [x0, z0, x1, z1] = [Math.min(r[0], r[2]), Math.min(r[1], r[3]), Math.max(r[0], r[2]), Math.max(r[1], r[3])];
      block(m, x0, z0, x1, z1, 0, 1.05, 0xb5b1a6, LAYER.concrete);
      c.wallBlock(x0, z0, x1, z1, -0.3, 1.05, true);
    }
    for (const h of holes) {
      const w = PARKING_GATE * 2;
      const o = s === 'n' || s === 'w' ? -0.17 : 0.17;
      // Sens de lecture : la façade est vue depuis la rue.
      const [ux, uz] = s === 'n' ? [-1, 0] : s === 's' ? [1, 0] : s === 'w' ? [0, 1] : [0, -1];
      c.signs.push({ text: signIndex(p.sign), x: along ? h : fixed + o, y: CLEAR + 0.85, z: along ? fixed + o : h, ux, uz, width: w * 0.8, height: 0.84, blade: false });
      for (const q of [h - PARKING_GATE, h + PARKING_GATE]) {
        for (let k = 0; k < 5; k++) {
          const [x, z] = along ? [q, fixed] : [fixed, q];
          block(m, x - 0.17, z - 0.17, x + 0.17, z + 0.17, k * 0.42, (k + 1) * 0.42, k % 2 ? 0x1d1d1d : 0xd2a02e, LAYER.paint);
        }
      }
    }
  };
  for (const s of ['n', 's', 'e', 'w'] as const) side(s);

  // Trame de colonnes, écartée des allées de circulation.
  const e = c.graph.edges.filter((q) => q.type === 'path');
  const near = (x: number, z: number): number => {
    let best = Infinity;
    for (const q of e) {
      for (let i = 0; i + 1 < q.xs.length; i++) {
        const dx = q.xs[i + 1] - q.xs[i];
        const dz = q.zs[i + 1] - q.zs[i];
        const t = Math.max(0, Math.min(1, ((x - q.xs[i]) * dx + (z - q.zs[i]) * dz) / (dx * dx + dz * dz)));
        best = Math.min(best, Math.hypot(q.xs[i] + dx * t - x, q.zs[i] + dz * t - z));
      }
    }
    return best;
  };
  const nx = Math.round((p.x1 - p.x0) / 8.4);
  const nz = Math.round((p.z1 - p.z0) / 8.2);
  for (let i = 0; i <= nx; i++) {
    for (let k = 0; k <= nz; k++) {
      const x = p.x0 + 0.35 + ((p.x1 - p.x0 - 0.7) * i) / nx;
      const z = p.z0 + 0.35 + ((p.z1 - p.z0 - 0.7) * k) / nz;
      if (near(x, z) < 3.9) continue;
      block(m, x - 0.28, z - 0.28, x + 0.28, z + 0.28, 0, 1.1, 0xc39a3a, LAYER.paint);
      block(m, x - 0.28, z - 0.28, x + 0.28, z + 0.28, 1.1, CLEAR, 0xb7b4ab, LAYER.concrete);
      c.wallBlock(x - 0.28, z - 0.28, x + 0.28, z + 0.28, -0.3, CLEAR);
      if (i < nx && k < nz && (i + k) % 2 === 0) block(m, x + 3.6, z + 3.9, x + 5, z + 4.1, CLEAR - 0.09, CLEAR, 0xeaf3ff, LAYER.lamp, true);
    }
  }
  // Places le long des murs et voitures à l'arrêt.
  for (const [zr, yaw] of [[p.z0 + 3, 0], [p.z1 - 3, Math.PI]] as const) {
    for (let x = p.x0 + 3; x < p.x1 - 2; x += 2.8) {
      if (near(x, zr) < 5.4) continue;
      c.spots.push({ x, y: 0, z: zr, yaw, edge: -1, taken: false });
    }
  }
}

export function buildParkings(c: CityBuilder): void {
  coveredParking(c, { x0: 68.4, z0: 76.4, x1: 127.6, z1: 141.6, gates: [{ side: 'n', at: 97 }, { side: 's', at: 97 }, { side: 'e', at: 109 }], sign: 'PARKING CARNOT' });
  coveredParking(c, { x0: -109.6, z0: 248.4, x1: -40.4, z1: 321.6, gates: [{ side: 'n', at: -75 }, { side: 's', at: -75 }, { side: 'w', at: 285 }], sign: 'PARKING DU MARCHÉ' });
}

/** Halle métallique ouverte, traversée par une allée. */
export function buildHangar(c: CityBuilder): void {
  const [x0, x1, z0, z1] = [334, 420, -152, -84];
  const zc = -118;
  const gate = 5.2;
  const eaves = 8.6;
  const s = c.sector((x0 + x1) / 2, zc);
  const m = s.solid;
  const f = s.facade;
  const tint = 0x8a4a30;
  const area = rectangle((x0 + x1) / 2, zc, 1, 0, (x1 - x0) / 2, (z1 - z0) / 2);
  c.reserved.push(area);
  c.interiors.push({ points: area, ceiling: eaves, light: 0.42 });
  const layer = facadeIndex('metalA');
  const wall = (ax: number, az: number, bx: number, bz: number, y0: number, y1: number): void => {
    // Vu de l'extérieur, puis doublage intérieur.
    const cols = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 6));
    f.wall(ax, az, bx, bz, y0, y1, cols, (y1 - y0) / 4.3, 0, tint, layer, 2, 11, 0.2, 0.3);
    const l = Math.hypot(bx - ax, bz - az);
    const ix = ((bz - az) / l) * 0.25;
    const iz = (-(bx - ax) / l) * 0.25;
    m.wall(bx + ix, bz + iz, ax + ix, az + iz, y0, y0, y1, y1, 0x6c675d, LAYER.corrugated);
    if (y0 < 1) c.wallLine(ax + ix, az + iz, bx + ix, bz + iz, y0 - 0.3, y1 - y0 + 0.3, 0.5, false);
    else c.wallLine(ax + ix, az + iz, bx + ix, bz + iz, y0, y1 - y0, 0.5, false);
  };
  // Longs pans au nord et au sud, avec une porte de service au sud.
  wall(x1, z0, x0, z0, 0, eaves);
  wall(x0, z1, 372, z1, 0, eaves);
  wall(381, z1, x1, z1, 0, eaves);
  wall(372, z1, 381, z1, 4.8, eaves);
  for (const [x, w] of [[x0, true], [x1, false]] as const) {
    const run = (a: number, b: number, y0: number): void => (w ? wall(x, a, x, b, y0, eaves) : wall(x, b, x, a, y0, eaves));
    run(z0, zc - gate, 0);
    run(zc + gate, z1, 0);
    run(zc - gate, zc + gate, 5.2);
    for (const e of [zc - gate, zc + gate]) {
      block(m, x - 0.35, e - 0.35, x + 0.35, e + 0.35, 0, 5.4, 0xc79a34, LAYER.paint);
      c.wallBlock(x - 0.35, e - 0.35, x + 0.35, e + 0.35, -0.3, 5.4);
    }
    c.signs.push({ text: signIndex('HANGAR 14'), x: x + (w ? -0.12 : 0.12), y: 6.7, z: zc, ux: 0, uz: w ? 1 : -1, width: 8, height: 1.1, blade: false });
  }
  // Toit à deux pans, vu dessus et dessous.
  const ridge = 11.4;
  for (const [za, zb, flip] of [[z0 - 0.5, zc, false], [z1 + 0.5, zc, true]] as const) {
    const [ax, bx] = flip ? [x0 - 0.5, x1 + 0.5] : [x1 + 0.5, x0 - 0.5];
    m.face(ax, eaves, za, bx, eaves, za, bx, ridge, zb, ax, ridge, zb, 0x6f7678, LAYER.corrugated);
    m.face(bx, eaves - 0.12, za, ax, eaves - 0.12, za, ax, ridge - 0.12, zb, bx, ridge - 0.12, zb, 0x55554f, LAYER.corrugated);
    // Verrières.
    for (let x = x0 + 9; x < x1 - 5; x += 14) {
      const q = (t: number, d: number): [number, number] => [eaves + (ridge - eaves) * t + d, za + (zb - za) * t];
      const [ya, zza] = q(0.45, -0.18);
      const [yb, zzb] = q(0.75, -0.18);
      if (flip) m.face(x + 4, ya, zza, x, ya, zza, x, yb, zzb, x + 4, yb, zzb, 0xbfd4d8, LAYER.lamp);
      else m.face(x, ya, zza, x + 4, ya, zza, x + 4, yb, zzb, x, yb, zzb, 0xbfd4d8, LAYER.lamp);
    }
  }
  for (const [x, w] of [[x0, true], [x1, false]] as const) {
    for (const inner of [false, true]) {
      const px = x + (w === inner ? 0.25 : 0) - (inner && !w ? 0.25 : 0);
      const a = [px, eaves, z0] as const;
      const b = [px, eaves, z1] as const;
      const t = [px, ridge - 0.05, zc] as const;
      const v = [a, b, t].map(([vx, vy, vz]) => m.vertex(vx, vy, vz, w !== inner ? -1 : 1, 0, 0, vz, vy, inner ? 0x6c675d : tint, LAYER.corrugated));
      if (w !== inner) m.triangle(v[0], v[1], v[2]);
      else m.triangle(v[1], v[0], v[2]);
    }
  }
  c.walls.push({ shape: 'prism', points: area, y0: eaves, y1: ridge });
  c.buildings.push({ footprint: area, y0: eaves, y1: ridge, zone: 'port' });
  // Poteaux, caisses et palettes : il faut slalomer.
  for (let x = x0 + 14; x < x1 - 4; x += 14) {
    for (const z of [zc - 14, zc + 14]) {
      block(m, x - 0.25, z - 0.25, x + 0.25, z + 0.25, 0, eaves + 1.5, 0x4c5254, LAYER.metal);
      c.wallBlock(x - 0.25, z - 0.25, x + 0.25, z + 0.25, -0.3, eaves);
    }
  }
  const rng = c.rng.fork('hangar');
  for (const [x, z] of [[352, -121.6], [366, -114.6], [383, -121.4], [398, -114.2], [409, -122]]) {
    c.prop('crate', x, z, rng.range(0, 1.5), 1, 0xffffff, 0);
    c.prop('crate', x + 1.5, z + rng.range(-0.4, 0.4), rng.range(0, 1.5), 0.9, 0xffffff, 0);
    c.prop('crate', x + 0.7, z, rng.range(0, 1.5), 0.85, 0xffffff, 1.15);
  }
  for (let i = 0; i < 26; i++) {
    const x = rng.range(x0 + 3, x1 - 3);
    const north = rng.chance(0.5);
    const z = north ? rng.range(z0 + 2, zc - 8) : rng.range(zc + 8, z1 - 2);
    if (!north && x > 368 && x < 385) continue;
    c.prop(rng.pick(['crate', 'pallet', 'barrel', 'spool'] as const), x, z, rng.range(0, 6), rng.range(0.9, 1.2), 0xffffff, 0);
  }
}

/** Dépôt Ferrand : deux entrepôts et un couloir fermé par des portails. */
export function buildDepot(c: CityBuilder): void {
  const rng = c.rng.fork('depot');
  const spec = ZONES.port;
  for (const [z0, z1, tint] of [[-201, -127, 0x4f6570], [-109, -33, 0x7d8d92]] as const) {
    emitBuilding(
      c,
      { points: [452, z0, 552, z0, 552, z1, 452, z1], owner: [0, 0, 0, 0], style: spec.styles[0], tint, roofTint: 0x7a8488, storeys: 1, floor: 0, zone: 'port', seed: 12 },
      rng,
    );
  }
  c.reserved.push([440, -127, 564, -127, 564, -109, 440, -109]);
  const m = c.sector(500, -118).solid;
  for (const x of [449.5, 554.5]) {
    for (const [a, b] of [[-127, -122.4], [-113.6, -109]]) {
      block(m, x - 0.12, a, x + 0.12, b, 0, 2.4, 0x7f8a8c, LAYER.corrugated);
      c.wallBlock(x - 0.2, a, x + 0.2, b, -0.3, 2.4);
    }
    for (const z of [-122.4, -113.6]) block(m, x - 0.25, z - 0.25, x + 0.25, z + 0.25, 0, 2.9, 0xc79a34, LAYER.paint);
  }
  c.signs.push({ text: signIndex('DÉPÔT FERRAND'), x: 451.88, y: 6, z: -101, ux: 0, uz: 1, width: 7, height: 0.95, blade: false });
  c.signs.push({ text: signIndex('DÉPÔT FERRAND'), x: 552.12, y: 6, z: -101, ux: 0, uz: -1, width: 7, height: 0.95, blade: false });
  for (let i = 0; i < 12; i++) {
    const x = 458 + i * 8;
    c.prop(rng.pick(['pallet', 'crate', 'barrel', 'spool'] as const), x, i % 2 ? -124.8 : -111.2, rng.range(0, 6), 1, 0xffffff, 0);
  }
}

/** Parc à conteneurs : murs de tôle qui dessinent un labyrinthe. */
export function buildContainers(c: CityBuilder): void {
  const rng = c.rng.fork('conteneurs');
  const L = 12.2;
  const W = 2.5;
  const H = 2.6;
  const quads = [
    [448.4, 88.4, 499.2, 157.2],
    [504.8, 88.4, 555.6, 157.2],
    [448.4, 162.8, 499.2, 231.6],
    [504.8, 162.8, 555.6, 231.6],
  ];
  quads.forEach(([x0, z0, x1, z1], q) => {
    const m = c.sector((x0 + x1) / 2, (z0 + z1) / 2).solid;
    const left = q % 2 === 0;
    const north = q < 2;
    // Les piles touchent les allées, et laissent une bande roulable côté rue.
    const startX = left ? x1 - 0.5 : x0 + 0.5;
    const startZ = north ? z1 - 0.6 : z0 + 0.6;
    let z = 0;
    let row = 0;
    while (z < z1 - z0 - 7) {
      for (let col = 0; col < 3; col++) {
        if (rng.chance(0.08) && col > 0) continue;
        const cx = startX + (left ? -1 : 1) * (L / 2 + col * (L + 0.5));
        const cz = startZ + (north ? -1 : 1) * (z + W / 2);
        const n = Math.min(4, Math.max(1, Math.round(rng.range(0.8, 3.6) - (col === 0 ? 0 : 0.2))));
        for (let k = 0; k < n; k++) {
          const tint = shade(rng.pick(PORT_COLORS), rng.range(0.85, 1.1));
          m.box(cx + rng.range(-0.06, 0.06), k * H, cz, 1, 0, L / 2, W / 2, H - 0.04, tint, LAYER.corrugated, shade(tint, 0.9), LAYER.corrugated);
        }
        c.wallBlock(cx - L / 2, cz - W / 2, cx + L / 2, cz + W / 2, -0.3, n * H);
        c.buildings.push({ footprint: [cx - L / 2, cz - W / 2, cx + L / 2, cz - W / 2, cx + L / 2, cz + W / 2, cx - L / 2, cz + W / 2], y0: 0, y1: n * H, zone: 'port' });
      }
      row++;
      z += W + (row % 4 === 0 ? 4.6 : 0.12);
    }
  });
}

export function buildSilos(c: CityBuilder): void {
  const m = c.sector(500, 30).solid;
  for (let i = 0; i < 5; i++) {
    for (const z of [18, 32]) {
      const x = 470 + i * 13.6;
      column(m, x, z, 0, 23, 6.6, 6.6, 18, 0xb9b3a4, LAYER.concrete, false);
      lathe(m, x, z, [[6.8, 23], [6.6, 23.5], [1.4, 25.6], [0, 25.7]], 18, 0x9aa0a0, LAYER.metal);
      c.walls.push({ shape: 'cylinder', x, y: 12, z, radius: 6.6, half: 12.4, low: false });
      const r = 6.6;
      c.buildings.push({ footprint: rectangle(x, z, 1, 0, r, r), y0: 0, y1: 25, zone: 'port' });
    }
  }
  block(m, 463, 23.4, 532, 26.6, 25.4, 28, 0x7d868a, LAYER.corrugated, true);
  block(m, 533, 18, 543, 32, 0, 37, 0xb0aa9b, LAYER.concrete);
  c.wallBlock(533, 18, 543, 32, -0.3, 37);
  c.buildings.push({ footprint: [533, 18, 543, 18, 543, 32, 533, 32], y0: 0, y1: 37, zone: 'port' });
  c.beacons.push(538, 38.4, 25);
  beam(m, 538, 37, 25, 538, 38.4, 25, 0.06, 0x666b6d, LAYER.metal);
  const rng = c.rng.fork('silos');
  for (const [x0, x1, z0, z1] of [[456, 500, 48, 66], [508, 550, 48, 66]]) {
    emitBuilding(c, { points: [x0, z0, x1, z0, x1, z1, x0, z1], owner: [0, 0, 0, 0], style: ZONES.port.styles[0], tint: 0x88908c, roofTint: 0x6d6f6c, storeys: 0, floor: 0, zone: 'port', seed: 4 }, rng);
  }
  for (let i = 0; i < 9; i++) c.prop(rng.pick(['pallet', 'crate', 'spool', 'barrel'] as const), rng.range(454, 550), rng.range(-3, 6), rng.range(0, 6), 1, 0xffffff, 0);
}

/** Station-service : auvent, pompes, boutique. Le raccourci passe entre les pompes. */
export function buildStation(c: CityBuilder): void {
  const [ax, az] = NODES.st1;
  const [bx, bz] = NODES.st2;
  const l = Math.hypot(bx - ax, bz - az);
  const ux = (bx - ax) / l;
  const uz = (bz - az) / l;
  const s = c.sector(-14, -234);
  const m = s.solid;
  const at = (a: number, b: number): [number, number] => [(ax + bx) / 2 + ux * a - uz * b, (az + bz) / 2 + uz * a + ux * b];
  c.reserved.push([-24.5, -258, 10, -223, -24.5, -223]);
  // Auvent au-dessus de l'allée.
  const roof = 4.7;
  const [x, z] = at(0, 1);
  m.box(x, roof, z, ux, uz, 9.5, 7, 0.75, 0xe8e4da, LAYER.paint, 0x6f7678, LAYER.corrugated, true);
  m.box(x, roof + 0.18, z, ux, uz, 9.56, 7.06, 0.22, 0x1f8a9c, LAYER.light);
  c.wallBox(x, roof + 0.4, z, 7, 0.4, 9.5, Math.atan2(ux, uz));
  for (let i = -1; i <= 1; i++) {
    const [qx, qz] = at(i * 5.6, 1);
    m.box(qx, roof - 0.05, qz, ux, uz, 0.9, 0.5, 0.05, 0xfff4dc, LAYER.lamp, undefined, undefined, true);
  }
  for (const [a, b] of [[-6.8, 6.4], [6.8, 6.4], [-6.8, -4.9], [6.8, -4.9]]) {
    const [px, pz] = at(a, b);
    m.box(px, 0, pz, ux, uz, 0.2, 0.2, roof, 0xd9d5ca, LAYER.paint);
    c.wallBox(px, roof / 2, pz, 0.2, roof / 2, 0.2, Math.atan2(ux, uz));
  }
  for (const [a, b] of [[-3.4, 4.7], [3.4, 4.7], [-3.4, -4.7], [3.4, -4.7]]) {
    const [px, pz] = at(a, b);
    c.prop('pump', px, pz, Math.atan2(ux, uz), 1, 0xffffff, 0);
  }
  c.interiors.push({ points: rectangle(x, z, ux, uz, 9.5, 7), ceiling: roof + 0.2, light: 0.7 });
  // Boutique au fond du triangle.
  const f = s.facade;
  const [sx0, sx1, sz0, sz1] = [-24, -10.5, -230, -223.4];
  for (const [px, pz, qx, qz, shop] of [[sx1, sz0, sx0, sz0, 1], [sx1, sz1, sx1, sz0, 1], [sx0, sz1, sx1, sz1, 0], [sx0, sz0, sx0, sz1, 0]] as const) {
    f.wall(px, pz, qx, qz, 0, 3.6, Math.round(Math.hypot(qx - px, qz - pz) / 3.4), 1, 0, 0xe0ddd2, facadeIndex(shop ? 'shopB' : 'blankPlaster'), 1, 9, 1, 0.8);
  }
  block(m, sx0 - 0.3, sz0 - 0.3, sx1 + 0.3, sz1 + 0.3, 3.6, 4.1, 0x1f8a9c, LAYER.paint, true, 0x5b5d5e, LAYER.gravel);
  c.wallBlock(sx0, sz0, sx1, sz1, -0.3, 4.1);
  c.buildings.push({ footprint: [sx0, sz0, sx1, sz0, sx1, sz1, sx0, sz1], y0: 0, y1: 4.1, zone: 'business' });
  c.signs.push({ text: signIndex('STATION DU CANAL'), x: -17, y: 3.85, z: sz0 - 0.34, ux: -1, uz: 0, width: 5.4, height: 0.5, blade: false });
  // Totem.
  block(m, 0.6, -223.2, 2.4, -222.6, 0, 6.4, 0x24343a, LAYER.paint);
  c.wallBlock(0.6, -223.2, 2.4, -222.6, -0.3, 6.4);
  c.signs.push({ text: signIndex('STATION DU CANAL'), x: 1.5, y: 5.2, z: -222.56, ux: 1, uz: 0, width: 1.7, height: 0.6, blade: false });
}

/** Chantier de la Tour : ossature de béton, grue, cabanes, tas de sable, palissade. */
export function buildWorksite(c: CityBuilder): void {
  const rng = c.rng.fork('chantier');
  const m = c.sector(20, -350).solid;
  const [x0, x1, z0, z1] = [22.5, 41, -379, -325];
  c.reserved.push([x0 - 1, z0 - 1, x1 + 1, z0 - 1, x1 + 1, z1 + 1, x0 - 1, z1 + 1]);
  const floors = 6;
  const rise = 3.5;
  for (let k = 1; k <= floors; k++) {
    const cut = k > 4 ? (k - 4) * 14 : 0;
    block(m, x0 - 0.6, z0 + cut - 0.6, x1 + 0.6, z1 + 0.6, k * rise - 0.28, k * rise, 0xa9a69c, LAYER.concrete, true);
  }
  for (let i = 0; i <= 3; i++) {
    for (let j = 0; j <= 7; j++) {
      const x = x0 + ((x1 - x0) * i) / 3;
      const z = z0 + ((z1 - z0) * j) / 7;
      const top = j < 2 ? 4 : j < 4 ? 5 : floors;
      block(m, x - 0.26, z - 0.26, x + 0.26, z + 0.26, 0, top * rise + 1.1, 0x9d9a90, LAYER.concrete);
      c.wallBlock(x - 0.26, z - 0.26, x + 0.26, z + 0.26, -0.3, rise);
    }
  }
  block(m, 29, -356, 35, -348, 0, floors * rise + 3, 0x918e85, LAYER.concrete);
  c.wallBlock(29, -356, 35, -348, -0.3, floors * rise);
  c.wallBlock(x0 - 0.6, z0 - 0.6, x1 + 0.6, z1 + 0.6, rise - 0.28, floors * rise);
  c.buildings.push({ footprint: rectangle((x0 + x1) / 2, (z0 + z1) / 2, 1, 0, (x1 - x0) / 2, (z1 - z0) / 2), y0: 3, y1: floors * rise, zone: 'business' });
  c.interiors.push({ points: rectangle((x0 + x1) / 2, (z0 + z1) / 2, 1, 0, (x1 - x0) / 2 + 0.6, (z1 - z0) / 2 + 0.6), ceiling: rise - 0.3, light: 0.12 });
  // Bâches de chantier sur deux travées.
  for (const [a, b, k] of [[-372, -364, 2], [-341, -333, 3], [-356, -348, 1]]) sheet(m, x1 + 0.66, a, x1 + 0.66, b, k * rise, k * rise, (k + 1) * rise - 0.3, (k + 1) * rise - 0.3, 0x3f7d6c, LAYER.fence);

  // Grue à tour, jaune.
  const [gx, gz, gy] = [-14, -381, 44];
  const yellow = 0xc9952c;
  block(m, gx - 2.6, gz - 2.6, gx + 2.6, gz + 2.6, 0, 1, 0x9d9a90, LAYER.concrete);
  c.wallBlock(gx - 2.6, gz - 2.6, gx + 2.6, gz + 2.6, -0.3, 1.2);
  c.wallBlock(gx - 1, gz - 1, gx + 1, gz + 1, 0, gy);
  lattice(m, gx, gz, 1, gy, 1, yellow, LAYER.lattice);
  const dir = [0.82, 0.572];
  const jib = (from: number, to: number, y: number, h: number): void => {
    const [ax, az, bx, bz] = [gx + dir[0] * from, gz + dir[1] * from, gx + dir[0] * to, gz + dir[1] * to];
    sheet(m, ax, az, bx, bz, y, y, y + h, y + h, yellow, LAYER.lattice);
    beam(m, ax, y, az, bx, y, bz, 0.11, yellow, LAYER.paint);
    beam(m, ax, y + h, az, bx, y + h, bz, 0.11, yellow, LAYER.paint);
  };
  jib(1, 46, gy, 1.5);
  jib(-15, -1, gy, 1.2);
  block(m, gx - 1.1, gz - 1.1, gx + 1.1, gz + 1.1, gy - 2.6, gy - 0.2, 0xd8d2c2, LAYER.paint);
  lattice(m, gx, gz, gy, gy + 7, 0.7, yellow, LAYER.lattice);
  beam(m, gx, gy + 7, gz, gx + dir[0] * 34, gy + 1.5, gz + dir[1] * 34, 0.05, 0x3a3f41, LAYER.metal);
  beam(m, gx, gy + 7, gz, gx - dir[0] * 13, gy + 1.2, gz - dir[1] * 13, 0.05, 0x3a3f41, LAYER.metal);
  m.box(gx - dir[0] * 13, gy - 1.6, gz - dir[1] * 13, dir[0], dir[1], 1.6, 0.9, 1.8, 0x8d8a81, LAYER.concrete, undefined, undefined, true);
  beam(m, gx + dir[0] * 30, gy, gz + dir[1] * 30, gx + dir[0] * 30, 25, gz + dir[1] * 30, 0.04, 0x3a3f41, LAYER.metal);
  c.beacons.push(gx, gy + 7.3, gz, gx + dir[0] * 46, gy + 1.8, gz + dir[1] * 46);

  // Cabanes empilées et tas.
  for (const [x, z, k, tint] of [[-18.5, -365, 0, 0xd7d3c6], [-18.5, -365, 1, 0x3f6f7c], [-18.5, -358.2, 0, 0x3f6f7c]] as const) {
    m.box(x, k * 2.7, z, 1, 0, 3, 1.25, 2.6, tint, LAYER.corrugated, 0x9a9a94, LAYER.metal);
    m.box(x, k * 2.7 + 1, z - 1.27, 1, 0, 0.8, 0.02, 1, 0x3a474d, LAYER.glass);
    if (k === 0) c.wallBlock(x - 3, z - 1.25, x + 3, z + 1.25, -0.3, 5);
  }
  for (const [x, z, r, h, tint] of [[-14, -322, 4.6, 2.7, 0xb79a6c], [-20, -333, 3.6, 2.1, 0x8f8a80], [2, -383, 3.2, 1.9, 0xb79a6c]]) {
    lathe(m, x, z, [[r, 0], [r * 0.72, h * 0.42], [r * 0.3, h * 0.86], [0, h]], 12, tint, LAYER.dirt);
    c.walls.push({ shape: 'cylinder', x, y: h * 0.3, z, radius: r * 0.72, half: h * 0.3, low: true });
  }
  for (let i = 0; i < 12; i++) c.prop(rng.pick(['pallet', 'barrier', 'cone', 'barrel', 'spool'] as const), rng.range(-24, -12), rng.range(-352, -340), rng.range(0, 6), 1, 0xffffff, 0);
  for (const [x, z] of [[8, -333], [1, -343], [9, -360], [12, -372], [-8, -347], [-18, -352.5], [10, -322]]) c.prop('cone', x, z, 0, 1, 0xffffff, 0);
}

/** Palissade ou grille le long des trottoirs d'un îlot : elle s'arrête d'elle-même aux allées. */
export function fence(c: CityBuilder, f: Face, height: number, kind: 'hoarding' | 'iron' | 'hedge', setback = 0.35): void {
  const poly = simplify(f.inner);
  const r = inset(poly.points, setback).points;
  const n = poly.owner.length;
  for (let i = 0; i < n; i++) {
    const o = poly.owner[i];
    const j = (i + 1) % n;
    if (o >= 0 && f.sides[o].sidewalk <= 0) continue;
    const [ax, az, bx, bz] = [r[i * 2], r[i * 2 + 1], r[j * 2], r[j * 2 + 1]];
    const l = Math.hypot(bx - ax, bz - az);
    if (l < 0.3) continue;
    const [ux, uz] = [(bx - ax) / l, (bz - az) / l];
    const m = c.sector((ax + bx) / 2, (az + bz) / 2).solid;
    const y = CITY.curb - 0.02;
    const pieces = Math.max(1, Math.round(l / 6));
    for (let k = 0; k < pieces; k++) {
      const a = (l * k) / pieces;
      const b = (l * (k + 1)) / pieces;
      const [x0, z0, x1, z1] = [ax + ux * a, az + uz * a, ax + ux * b, az + uz * b];
      if (kind === 'hoarding') {
        m.box((x0 + x1) / 2, 0, (z0 + z1) / 2, ux, uz, (b - a) / 2 - 0.02, 0.06, height, k % 3 === 0 ? 0xc9c3b4 : 0x3f6f7c, LAYER.corrugated);
      } else if (kind === 'iron') {
        m.box((x0 + x1) / 2, y, (z0 + z1) / 2, ux, uz, (b - a) / 2, 0.18, 0.35, 0xa79d8c, LAYER.stone);
        sheet(m, x0, z0, x1, z1, y + 0.35, y + 0.35, y + height, y + height, 0x23322c, LAYER.railing);
      } else {
        m.box((x0 + x1) / 2, y, (z0 + z1) / 2, ux, uz, (b - a) / 2, 0.45, height, 0x44592f, LAYER.hedge);
      }
    }
    c.wallLine(ax, az, bx, bz, -0.3, height + 0.3, kind === 'hedge' ? 0.9 : 0.36, kind !== 'hoarding');
  }
}

/** Jardin des Plantes : bassin, serre, grands arbres, bancs. */
export function buildPark(c: CityBuilder, f: Face): void {
  const rng = c.rng.fork(`parc${f.id}`);
  fence(c, f, 1.25, 'iron');
  const m = c.sector(f.x, f.z).solid;
  const y = CITY.curb;
  const reserved: { x: number; z: number; r: number }[] = [];
  if (contains(f.inner.points, 80, -365)) {
    lathe(m, 82, -368, [[9.6, y], [9.6, y + 0.35], [9, y + 0.35], [9, y + 0.12]], 28, 0xb4ab98, LAYER.stone);
    column(m, 82, -368, y, y + 0.16, 9, 9, 28, 0x24454a, LAYER.glass);
    c.walls.push({ shape: 'cylinder', x: 82, y: y + 0.1, z: -368, radius: 9.6, half: 0.4, low: true });
    lathe(m, 82, -368, [[1.1, y], [0.8, y + 0.9], [1.7, y + 1.1], [1.6, y + 1.2], [0.3, y + 1.25], [0.25, y + 2], [0, y + 2.1]], 14, 0xb4ab98, LAYER.stone);
    reserved.push({ x: 82, z: -368, r: 13 });
  }
  if (contains(f.inner.points, 183, -334)) {
    // Serre : ossature blanche et verre.
    const [x0, x1, z0, z1] = [168, 198, -340, -328];
    block(m, x0, z0, x1, z1, y, y + 0.6, 0xb4ab98, LAYER.stone);
    block(m, x0 + 0.1, z0 + 0.1, x1 - 0.1, z1 - 0.1, y + 0.6, y + 4, 0x6f9a90, LAYER.glass);
    const mid = (z0 + z1) / 2;
    m.face(x0, y + 4, z1, x1, y + 4, z1, x1, y + 7, mid, x0, y + 7, mid, 0x86aca4, LAYER.glass);
    m.face(x1, y + 4, z0, x0, y + 4, z0, x0, y + 7, mid, x1, y + 7, mid, 0x86aca4, LAYER.glass);
    for (let i = 0; i <= 10; i++) {
      const x = x0 + ((x1 - x0) * i) / 10;
      for (const z of [z0, z1]) {
        block(m, x - 0.06, z - 0.06, x + 0.06, z + 0.06, y + 0.6, y + 4, 0xe9e6dc, LAYER.paint);
        beam(m, x, y + 4, z, x, y + 7.05, mid, 0.05, 0xe9e6dc, LAYER.paint);
      }
    }
    for (const [x, s] of [[x0, -1], [x1, 1]] as const) {
      const v = [[x, y + 4, z0], [x, y + 4, z1], [x, y + 7, mid]].map(([vx, vy, vz]) => m.vertex(vx, vy, vz, s, 0, 0, vz, vy, 0x86aca4, LAYER.glass));
      if (s < 0) m.triangle(v[0], v[1], v[2]);
      else m.triangle(v[1], v[0], v[2]);
    }
    c.wallBlock(x0, z0, x1, z1, 0, 6);
    c.buildings.push({ footprint: [x0, z0, x1, z0, x1, z1, x0, z1], y0: 0, y1: 6, zone: 'business' });
    reserved.push({ x: 176, z: -334, r: 11 }, { x: 190, z: -334, r: 11 });
  }
  const box = f.inner.points;
  let x0 = Infinity;
  let x1 = -Infinity;
  let z0 = Infinity;
  let z1 = -Infinity;
  for (let i = 0; i < box.length; i += 2) {
    x0 = Math.min(x0, box[i]);
    x1 = Math.max(x1, box[i]);
    z0 = Math.min(z0, box[i + 1]);
    z1 = Math.max(z1, box[i + 1]);
  }
  const inner = inset(simplify(f.inner).points, 3).points;
  const taken: [number, number][] = [];
  for (let i = 0; i < 260 && taken.length < 40; i++) {
    const x = rng.range(x0, x1);
    const z = rng.range(z0, z1);
    if (!contains(inner, x, z) || reserved.some((r) => Math.hypot(r.x - x, r.z - z) < r.r) || taken.some(([a, b]) => Math.hypot(a - x, b - z) < 6.5)) continue;
    taken.push([x, z]);
    const k = rng.next();
    c.prop(k < 0.55 ? 'tree' : k < 0.75 ? 'treeSmall' : k < 0.9 ? 'bush' : 'bench', x, z, rng.range(0, 6.28), rng.range(0.85, 1.3), rng.pick([0xffffff, 0xe8f0d8, 0xf4ead0]));
  }
}

/** Place du Marché : étals en rangs, arbres, fontaine. */
export function buildPlaza(c: CityBuilder, f: Face): void {
  const rng = c.rng.fork(`marche${f.id}`);
  const north = f.z < 109;
  const m = c.sector(f.x, f.z).solid;
  const y = CITY.curb;
  const row = north ? 101.5 : 116.5;
  for (let x = -14; x <= 38; x += 6.6) {
    if (rng.chance(0.12)) continue;
    c.prop('stall', x, row + rng.range(-0.4, 0.4), north ? 0 : Math.PI, 1, rng.pick([0xb5452f, 0x2f7f86, 0xd9a441, 0x4f7a4a, 0xe8e2d2]));
    if (rng.chance(0.5)) c.prop('crate', x + 2.6, row + (north ? 1.9 : -1.9), rng.range(0, 3), 0.55, 0xffffff);
  }
  const back = north ? 86 : 132;
  for (let x = -16; x <= 42; x += 11.5) c.prop('tree', x, back, rng.range(0, 6), rng.range(0.9, 1.1));
  if (north) return;
  lathe(m, 12, 125, [[3.6, y], [3.6, y + 0.55], [3.2, y + 0.55], [3.2, y + 0.3]], 18, 0xb4ab98, LAYER.stone);
  column(m, 12, 125, y, y + 0.36, 3.2, 3.2, 18, 0x24454a, LAYER.glass);
  lathe(m, 12, 125, [[0.5, y], [0.4, y + 1.6], [1.3, y + 1.9], [1.2, y + 2.05], [0.15, y + 2.1], [0, y + 2.6]], 12, 0xb4ab98, LAYER.stone);
  c.walls.push({ shape: 'cylinder', x: 12, y: y + 0.2, z: 125, radius: 3.6, half: 0.5, low: true });
}

/** Escaliers de la colline : marches dessinées sur la rampe roulable. */
export function buildStairs(c: CityBuilder, height: (x: number, z: number) => number): void {
  const [ax, az] = NODES.es1;
  const [, bz] = NODES.es2;
  const half = 2.7;
  const [z0, z1] = [az - 7.5, bz + 7.5];
  const n = Math.round((z0 - z1) / 0.95);
  for (let i = 0; i < n; i++) {
    const za = z0 + ((z1 - z0) * i) / n;
    const zb = z0 + ((z1 - z0) * (i + 1)) / n;
    const ya = height(ax, za);
    const yb = height(ax, zb);
    if (Math.abs(yb - ya) < 0.02) continue;
    const m = c.sector(ax, za).solid;
    const top = (ya + yb) / 2 + 0.05;
    const low = ya - (yb - ya) / 2 + 0.05;
    // Contremarche vue du bas (sud), puis giron.
    m.wall(ax - half, za, ax + half, za, low, low, top, top, 0x8b8478, LAYER.concrete);
    m.face(ax - half, top, za, ax + half, top, za, ax + half, top, zb, ax - half, top, zb, 0xb3ab9b, LAYER.pavers);
  }
  for (const s of [-1, 1]) {
    const x = ax + s * (half + 0.25);
    for (let i = 0; i < 14; i++) {
      const za = z0 + ((z1 - z0) * i) / 14;
      const zb = z0 + ((z1 - z0) * (i + 1)) / 14;
      const m = c.sector(ax, za).solid;
      const y = Math.min(height(ax, za), height(ax, zb));
      const h = 0.75 + Math.abs(height(ax, za) - height(ax, zb));
      m.box(x, y, (za + zb) / 2, 0, 1, Math.abs(zb - za) / 2, 0.2, h, 0xa79d8c, LAYER.stone);
      c.wallBox(x, y + h / 2, (za + zb) / 2, 0.2, h / 2, Math.abs(zb - za) / 2, 0, true);
    }
  }
}

/** Passage voûté de l'Horloge : la ruelle passe sous une maison. */
export function buildArch(c: CityBuilder): void {
  const [ax, az] = NODES.ho1;
  const [bx, bz] = NODES.ho2;
  const l = Math.hypot(bx - ax, bz - az);
  const ux = (bx - ax) / l;
  const uz = (bz - az) / l;
  const t = 58;
  const [x, z] = [ax + ux * t, az + uz * t];
  const m = c.sector(x, z).solid;
  const f = c.sector(x, z).facade;
  const half = 1.95;
  const depth = 5.5;
  const [y0, y1] = [4.1, 11.2];
  const p = (a: number, b: number): [number, number] => [x + ux * a - uz * b, z + uz * a + ux * b];
  const w = half + 0.35;
  const tint = 0xd9b98c;
  for (const s of [-1, 1]) {
    const [gx, gz] = p(0, s * (half + 0.18));
    m.box(gx, -0.1, gz, ux, uz, depth, 0.18, y0 + 0.2, 0xb8aa92, LAYER.stone);
    c.wallBox(gx, y0 / 2, gz, 0.18, y0 / 2, depth, Math.atan2(ux, uz));
  }
  const [q0, q1, q2, q3] = [p(-depth, -w), p(depth, -w), p(depth, w), p(-depth, w)];
  f.wall(q0[0], q0[1], q3[0], q3[1], y0, y1, 1, 2, 0, tint, facadeIndex('oldA'), 1, 77, 0.6, 0.5);
  f.wall(q2[0], q2[1], q1[0], q1[1], y0, y1, 1, 2, 0, tint, facadeIndex('oldA'), 1, 78, 0.6, 0.5);
  m.face(q0[0], y0, q0[1], q1[0], y0, q1[1], q2[0], y0, q2[1], q3[0], y0, q3[1], 0x9a8d78, LAYER.stone);
  m.box(x, y1, z, ux, uz, depth + 0.3, w + 0.2, 0.3, 0xc9bda4, LAYER.concrete, 0x9c5a3f, LAYER.tiles, true);
  c.wallBox(x, (y0 + y1) / 2, z, w, (y1 - y0) / 2, depth, Math.atan2(ux, uz));
  c.interiors.push({ points: rectangle(x, z, ux, uz, depth, w), ceiling: y0, light: 0.3 });
  // Cadran de l'horloge, sur la rue qui porte son nom.
  const [cx, cz] = p(-depth - 0.06, 0);
  const k = 20;
  const hub = m.vertex(cx, 9.6, cz, -ux, 0, -uz, 0, 0, 0xf3e6c4, LAYER.light);
  const ring: number[] = [];
  for (let i = 0; i <= k; i++) {
    const a = (i / k) * Math.PI * 2;
    const [rx, rz] = [cx - uz * Math.cos(a) * 0.95, cz + ux * Math.cos(a) * 0.95];
    ring.push(m.vertex(rx, 9.6 + Math.sin(a) * 0.95, rz, -ux, 0, -uz, 0, 0, 0xf3e6c4, LAYER.light));
  }
  for (let i = 0; i < k; i++) m.triangle(hub, ring[i], ring[i + 1]);
}
