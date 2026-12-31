import { CITY } from '../config/city';
import { facadeIndex } from '../config/facades';
import { GATE_HEIGHT, GATES, HIDEOUT, HIDEOUTS, type HideoutDef } from '../config/places';
import { signIndex } from '../config/signs';
import type { CityBuilder } from './build';
import type { RoadEdge } from './graph';
import { band, shade } from './lots';
import { furnishHideout, Room } from './garageRoom';
import { LAYER } from './mesh';
import { rectangle } from './polygon';
import { terrainHeight } from './terrain';

interface Spot {
  x: number;
  y: number;
  z: number;
  tx: number;
  tz: number;
}

function pointOn(c: CityBuilder, edge: number, s: number): Spot {
  const p = { x: 0, y: 0, z: 0, tx: 0, tz: 0 };
  c.graph.at(c.graph.edges[edge], s, p);
  return p;
}

interface Place {
  e: RoadEdge;
  s: number;
  x: number;
  y: number;
  z: number;
  /** Direction d'entrée, puis sens de lecture de la façade. */
  ix: number;
  iz: number;
  ux: number;
  uz: number;
  /** Point à `a` mètres le long de la façade et `b` mètres vers le fond. */
  at(a: number, b: number): [number, number];
  plan: number[];
}

function placeOf(c: CityBuilder, h: HideoutDef): Place {
  const e = c.graph.between(h.from, h.to);
  const forward = c.graph.nodes[e.a].key === h.from;
  const s = e.length * (forward ? h.at : 1 - h.at);
  const p = pointOn(c, e.id, s);
  const [tx, tz] = forward ? [p.tx, p.tz] : [-p.tx, -p.tz];
  // Direction d'entrée : vers la gauche ou la droite de la rue.
  const ix = tz * h.side;
  const iz = -tx * h.side;
  // Sens de lecture de la façade, vue depuis la rue.
  const ux = -iz;
  const uz = ix;
  const d = e.half + e.sidewalk + 0.04;
  const x = p.x + ix * d;
  const z = p.z + iz * d;
  const y = terrainHeight(p.x + ix * (d - 1), p.z + iz * (d - 1)) + CITY.curb;
  const at = (a: number, b: number): [number, number] => [x + ux * a + ix * b, z + uz * a + iz * b];
  const w = HIDEOUT.width / 2;
  return { e, s, x, y, z, ix, iz, ux, uz, at, plan: [...at(-w, 0), ...at(w, 0), ...at(w, HIDEOUT.depth), ...at(-w, HIDEOUT.depth)] };
}

/** Avant les rues : ni sol d'îlot ni muret de jardin à l'emplacement des planques. */
export function claimHideouts(c: CityBuilder): void {
  const w = HIDEOUT.width / 2;
  const gap = 0.02;
  for (const h of HIDEOUTS) {
    const { x, z, ix, iz, ux, uz, at, plan } = placeOf(c, h);
    const plane = (nx: number, nz: number, [px, pz]: [number, number]): [number, number, number] => [nx, nz, nx * px + nz * pz];
    c.claims.push({ x, z, ux, uz, half: w + HIDEOUT.clear });
    c.holes.push({ points: plan, planes: [plane(-ux, -uz, at(-w - gap, 0)), plane(ux, uz, at(w + gap, 0)), plane(ix, iz, at(0, HIDEOUT.depth + gap)), plane(-ix, -iz, at(0, 0))] });
  }
}

/** Construit les planques. À appeler avant les parcelles, qui s'écartent. */
export function buildHideouts(c: CityBuilder): void {
  for (const h of HIDEOUTS) {
    const { e, s, x, y, z, ix, iz, ux, uz, at, plan } = placeOf(c, h);
    const H = HIDEOUT;
    const [mx, mz] = at(0, H.depth / 2);
    const m = c.sector(mx, mz).solid;
    const f = c.sector(mx, mz).facade;
    const w = H.width / 2;
    const inner = H.inside / 2;
    const door = H.door / 2;
    const top = y + H.height;
    const front = facadeIndex(h.front);
    // Façade : deux piles, linteau, étage, puis les trois autres côtés.
    const wall = (a0: number, b0: number, a1: number, b1: number, y0: number, y1: number, layer: number, bay: number, lit: number): void => {
      const [ax, az] = at(a0, b0);
      const [bx, bz] = at(a1, b1);
      f.wall(ax, az, bx, bz, y0, y1, Math.max(1, Math.round(Math.hypot(a1 - a0, b1 - b0) / bay)), Math.max(1, Math.round((y1 - y0) / 3)), 0, h.tint, layer, 1, 41, lit, 0.5);
    };
    const low = y - 1.6;
    wall(-w, 0, -door, 0, low, y + H.doorHeight, front, 6, 0);
    wall(door, 0, w, 0, low, y + H.doorHeight, front, 6, 0);
    wall(-w, 0, w, 0, y + H.doorHeight, y + 4.3, front, 6, 0);
    wall(-w, 0, w, 0, y + 4.3, top, facadeIndex(h.upper), 3.2, 0.5);
    wall(w, 0, w, H.depth, low, top, front, 6, 0);
    wall(-w, H.depth, -w, 0, low, top, front, 6, 0);
    wall(w, H.depth, -w, H.depth, low, top, front, 6, 0);
    m.polygon(plan, () => top - 0.4, null, 0x5b5d5e, LAYER.gravel);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      band(m, plan[j * 2], plan[j * 2 + 1], plan[i * 2], plan[i * 2 + 1], top - 0.4, top + 0.12, 0.16, shade(h.tint, 1.06), LAYER.concrete);
      m.wall(plan[i * 2], plan[i * 2 + 1], plan[j * 2], plan[j * 2 + 1], top - 0.4, top - 0.4, top + 0.12, top + 0.12, shade(h.tint, 0.8), LAYER.concrete);
    }
    // Encadrement jaune de la porte, reconnaissable de loin.
    for (const a of [-door - 0.14, door + 0.14]) {
      const [px, pz] = at(a, 0);
      m.box(px, y, pz, ux, uz, 0.14, 0.16, H.doorHeight + 0.28, 0xd2a02e, LAYER.paint);
    }
    const [lx, lz] = at(0, 0);
    m.box(lx, y + H.doorHeight, lz, ux, uz, door, 0.16, 0.28, 0xd2a02e, LAYER.paint, undefined, undefined, true);
    // Intérieur : sol, murs, plafond, établi, éclairage.
    const quad = (a0: number, b0: number, a1: number, b1: number, y0: number, y1: number, tint: number): void => {
      const [ax, az] = at(a0, b0);
      const [bx, bz] = at(a1, b1);
      m.wall(ax, az, bx, bz, y0, y0, y1, y1, tint, LAYER.concrete);
    };
    quad(-inner, 0.4, -inner, H.depth - 0.5, y, y + H.ceiling, 0xa8a59a);
    quad(inner, H.depth - 0.5, inner, 0.4, y, y + H.ceiling, 0xa8a59a);
    quad(-inner, H.depth - 0.5, inner, H.depth - 0.5, y, y + H.ceiling, 0x9a978c);
    quad(door, 0.4, inner, 0.4, y, y + H.ceiling, 0x9a978c);
    quad(-inner, 0.4, -door, 0.4, y, y + H.ceiling, 0x9a978c);
    quad(door, 0.4, -door, 0.4, y + H.doorHeight, y + H.ceiling, 0x9a978c);
    quad(-door, 0.4, -door, 0, y, y + H.doorHeight, 0x8a877d);
    quad(door, 0, door, 0.4, y, y + H.doorHeight, 0x8a877d);
    const [c0, c1, c2, c3] = [at(-inner, 0.05), at(inner, 0.05), at(inner, H.depth - 0.5), at(-inner, H.depth - 0.5)];
    m.face(c0[0], y + H.ceiling, c0[1], c3[0], y + H.ceiling, c3[1], c2[0], y + H.ceiling, c2[1], c1[0], y + H.ceiling, c1[1], 0x77756d, LAYER.concrete);
    const mesh = c.sector(mx, mz).ground;
    const start = mesh.indices.length;
    // Le sol déborde un peu sous le seuil : aucune fente devant la porte.
    mesh.polygon([...at(-w, -0.1), ...at(w, -0.1), c2[0], c2[1], c3[0], c3[1]], () => y, null, 0x6f6e69, LAYER.concrete);
    c.drivable(mesh, start, 'asphalt');
    for (const [a, b] of [[0, 4], [0, 8.6]]) {
      const [px, pz] = at(a, b);
      m.box(px, y + H.ceiling - 0.1, pz, ux, uz, 1.3, 0.12, 0.08, 0xfff0d2, LAYER.lamp, undefined, undefined, true);
    }
    furnishHideout(new Room(c.detail(mx, mz), x, y, z, ux, uz, ix, iz), inner, H.depth - 0.5, H.ceiling, HIDEOUTS.indexOf(h));
    // Établi, servante, rayonnage, pneus : on peut buter dedans.
    for (const [a, b, across, along, hh] of [[-inner + 0.36, 6.9, 0.36, 1.7, 0.95], [-inner + 0.43, 10.1, 0.36, 0.76, 0.8], [inner - 0.33, 9.65, 0.33, 0.55, 1.32], [inner - 0.29, 4.3, 0.29, 1.2, 2.3]] as const) {
      const [px, pz] = at(a, b);
      c.wallBox(px, y + hh / 2, pz, across, hh / 2, along, Math.atan2(ix, iz), true);
    }
    const [sx, sz] = at(0, -0.12);
    c.signs.push({ text: signIndex(h.sign), x: sx, y: y + 3.98, z: sz, ux, uz, width: 5.4, height: 0.56, blade: false });

    // Colliders : murs latéraux, fond, piles, étage.
    const yaw = Math.atan2(ix, iz);
    const solid = (a0: number, a1: number, b0: number, b1: number, y0: number, y1: number): void => {
      const [px, pz] = at((a0 + a1) / 2, (b0 + b1) / 2);
      c.wallBox(px, (y0 + y1) / 2, pz, (a1 - a0) / 2, (y1 - y0) / 2, (b1 - b0) / 2, yaw);
    };
    solid(-w, -inner, 0, H.depth, low, top);
    solid(inner, w, 0, H.depth, low, top);
    solid(-inner, inner, H.depth - 0.5, H.depth, low, top);
    solid(-inner, -door, 0, 0.4, low, top);
    solid(door, inner, 0, 0.4, low, top);
    solid(-inner, inner, 0, H.depth - 0.5, y + H.ceiling, top);
    solid(-door, door, 0, 0.4, y + H.doorHeight, y + H.ceiling);

    c.interiors.push({ points: plan, ceiling: y + H.ceiling, light: 0.6 });
    c.buildings.push({ footprint: plan, y0: y + H.ceiling, y1: top, zone: 'old' });
    c.reserved.push(plan, rectangle(...at(0, -2.5), ux, uz, door + 1, 3));
    const [cx, cz] = at(0, 6.6);
    c.hideouts.push({ id: h.id, x, y, z, ix, iz, cx, cz, edge: e.id, s });
  }
}

/** Portails : poteaux fixes ici, vantaux mobiles gérés par la partie. */
export function buildGates(c: CityBuilder): void {
  for (const g of GATES) {
    const e = c.graph.between(g.from, g.to);
    if (!e) throw new Error(`portail sans allée : ${g.id}`);
    const forward = c.graph.nodes[e.a].key === g.from;
    for (const s of [forward ? g.start : g.end, e.length - (forward ? g.end : g.start)]) {
      const p = pointOn(c, e.id, s);
      const y = terrainHeight(p.x, p.z);
      c.gates.push({ id: g.id, x: p.x, y, z: p.z, yaw: Math.atan2(p.tx, p.tz), width: g.width, edge: e.id, s });
      for (const k of [-1, 1]) {
        const x = p.x + p.tz * k * (g.width / 2 + 0.12);
        const z = p.z - p.tx * k * (g.width / 2 + 0.12);
        c.sector(x, z).solid.box(x, y - 0.3, z, p.tx, p.tz, 0.2, 0.2, GATE_HEIGHT + 0.75, 0xc79a34, LAYER.paint);
      }
    }
  }
}
