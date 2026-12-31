import { CITY, RISKS, type RoadType } from '../config/city';
import { GARDEN_ZONES } from '../config/facades';
import { FURNITURE, LAMPS, LAMP_SPACING, type LampKind } from '../config/furniture';
import { signIndex } from '../config/signs';
import type { Rng } from '../core/rng';
import { zoneOf, type CityBuilder } from './build';
import type { RoadEdge } from './graph';
import { contains, edgeDistance } from './polygon';
import { bridgeHeight, terrainHeight } from './terrain';

const p = { x: 0, y: 0, z: 0, tx: 0, tz: 0 };

/** Point à la distance `s`, décalé de `right` mètres vers la droite du sens a → b. */
function beside(c: CityBuilder, e: RoadEdge, s: number, right: number): { x: number; z: number; tx: number; tz: number } {
  c.graph.at(e, s, p);
  return { x: p.x - p.tz * right, z: p.z + p.tx * right, tx: p.tx, tz: p.tz };
}

const groundOf = (e: RoadEdge, x: number, z: number): number => (e.type === 'bridge' ? bridgeHeight(x) : terrainHeight(x, z));

/** Une lanterne s'accroche à une façade. Au bord d'une place, où il n'y en a pas, on plante un lampadaire. */
const WALL_REACH = 0.6;

function lampKind(c: CityBuilder, e: RoadEdge, x: number, z: number): LampKind {
  if (zoneOf(x, z) === 'port') return 'port';
  if (e.type === 'boulevard' || e.type === 'bridge') return 'boulevard';
  return e.type === 'old' && c.buildings.some((b) => edgeDistance(b.footprint, x, z) < WALL_REACH) ? 'lantern' : 'street';
}

export function buildFurniture(c: CityBuilder): void {
  const blocked = (x: number, z: number, r: number): boolean => c.hideouts.some((h) => Math.hypot(h.x - x, h.z - z) < r) || c.reserved.some((q) => contains(q, x, z));

  for (const e of c.graph.edges) {
    const rng = c.rng.fork(`rue${e.id}`);
    lamps(c, e, blocked);
    if (e.type === 'boulevard') avenueTrees(c, e, rng, blocked);
    if (e.type === 'boulevard' || e.type === 'street' || e.type === 'lane' || e.type === 'old') sidewalkItems(c, e, rng, blocked);
    parking(c, e, blocked);
  }
  signals(c);
  shortcutSigns(c);
  promenade(c);
}

function lamps(c: CityBuilder, e: RoadEdge, blocked: (x: number, z: number, r: number) => boolean): void {
  const plan = LAMP_SPACING[e.type as RoadType];
  if (!plan) return;
  // À la campagne, les lampadaires sont rares.
  const n = Math.max(1, Math.round((e.length - 10) / (plan.every * (e.zone === 'val' ? FURNITURE.countryLamps : 1))));
  for (let i = 0; i < n; i++) {
    const s = 5 + ((i + 0.5) * (e.length - 10)) / n;
    for (const side of plan.both ? [-1, 1] : [i % 2 ? 1 : -1]) {
      const old = e.type === 'old';
      const right = side * (old ? e.half + e.sidewalk - 0.12 : e.half + 0.55);
      const q = beside(c, e, s, right);
      if (blocked(q.x, q.z, 4.2)) continue;
      // Un arbre de la rue voisine est déjà là.
      if (c.props.some((o) => (o.kind === 'tree' || o.kind === 'palm') && Math.hypot(o.x - q.x, o.z - q.z) < FURNITURE.lampFromTree)) continue;
      const kind = lampKind(c, e, q.x, q.z);
      const spec = LAMPS[kind];
      // Le bras pointe vers la chaussée.
      const dx = q.tz * side;
      const dz = -q.tx * side;
      const y = groundOf(e, q.x, q.z) + CITY.curb;
      c.lamps.push({ x: q.x, y, z: q.z, dx, dz, kind, color: spec.color, height: spec.height, radius: spec.radius, power: spec.power });
      c.prop(kind === 'lantern' ? 'lantern' : kind === 'boulevard' ? 'lampBoulevard' : kind === 'port' ? 'lampPort' : 'lampStreet', q.x, q.z, Math.atan2(dx, dz), 1, 0xffffff, y);
    }
  }
}

function avenueTrees(c: CityBuilder, e: RoadEdge, rng: Rng, blocked: (x: number, z: number, r: number) => boolean): void {
  const coast = e.border === 'beach';
  const north = e.border === 'hill';
  const every = coast ? FURNITURE.palmEvery : FURNITURE.treeEvery;
  const n = Math.floor((e.length - 26) / every);
  for (let i = 0; i <= n; i++) {
    const s = e.length / 2 + (i - n / 2) * every;
    for (const side of [-1, 1]) {
      // Le bord extérieur de la rocade reste dégagé : le coteau est déjà boisé.
      if (north && side < 0) continue;
      const right = side * (e.half + 1.5);
      const q = beside(c, e, s, right);
      const lamp = c.lamps.some((l) => Math.hypot(l.x - q.x, l.z - q.z) < 3.4);
      if (lamp || blocked(q.x, q.z, FURNITURE.clearDoor)) continue;
      c.prop(coast ? 'palm' : 'tree', q.x, q.z, rng.range(0, 6.28), rng.range(0.92, 1.12), coast ? 0xffffff : rng.pick([0xffffff, 0xe6efd2, 0xf6ecd0]));
    }
  }
}

function sidewalkItems(c: CityBuilder, e: RoadEdge, rng: Rng, blocked: (x: number, z: number, r: number) => boolean): void {
  if (e.sidewalk < 1.4 || e.length < 26) return;
  const zone = zoneOf(e.xs[e.xs.length >> 1], e.zs[e.zs.length >> 1]);
  const wide = e.sidewalk > 2.6;
  const count = Math.round((e.length / 100) * (GARDEN_ZONES.has(zone) ? 1.4 : zone === 'port' ? 2.2 : 4.2));
  for (let i = 0; i < count; i++) {
    const s = rng.range(FURNITURE.clearNode + 2, e.length - FURNITURE.clearNode - 2);
    const side = rng.chance(0.5) ? 1 : -1;
    if (e.border && side < 0) continue;
    const deep = wide && rng.chance(0.4);
    const right = side * (e.half + (deep ? e.sidewalk - 0.9 : 0.6));
    const q = beside(c, e, s, right);
    if (blocked(q.x, q.z, FURNITURE.clearDoor) || c.lamps.some((l) => Math.hypot(l.x - q.x, l.z - q.z) < 1.8) || c.props.some((o) => Math.abs(o.x - q.x) < 2 && Math.abs(o.z - q.z) < 2)) continue;
    const yaw = Math.atan2(q.tz * side, -q.tx * side);
    const r = rng.next();
    if (zone === 'port') c.prop(r < 0.35 ? 'pallet' : r < 0.6 ? 'barrel' : r < 0.8 ? 'spool' : 'crate', q.x, q.z, rng.range(0, 6), 1);
    else if (GARDEN_ZONES.has(zone)) c.prop(r < 0.6 ? 'bin' : 'mailbox', q.x, q.z, yaw);
    else if (deep) c.prop(r < 0.5 ? 'table' : r < 0.8 ? 'planter' : 'bikeRack', q.x, q.z, yaw + rng.range(-0.2, 0.2), 1, rng.pick([0x9c2f28, 0x2f5a4a, 0xd8d0bd]));
    else c.prop(r < 0.4 ? 'bin' : r < 0.62 ? 'meter' : r < 0.78 ? 'hydrant' : r < 0.9 ? 'mailbox' : 'cabinet', q.x, q.z, yaw);
  }
  // Kiosque ou abribus sur les boulevards.
  if (e.type === 'boulevard' && e.length > 60 && !e.border) {
    const side = rng.chance(0.5) ? 1 : -1;
    const q = beside(c, e, e.length * rng.range(0.35, 0.65), side * (e.half + 3.3));
    if (!blocked(q.x, q.z, 9)) c.prop(rng.chance(0.5) ? 'kiosk' : 'shelter', q.x, q.z, Math.atan2(q.tz * side, -q.tx * side));
  }
}

function parking(c: CityBuilder, e: RoadEdge, blocked: (x: number, z: number, r: number) => boolean): void {
  if (e.type !== 'street' && e.type !== 'lane') return;
  const g = c.graph;
  const from = c.outline.cut.get(g.nodes[e.a].arms.find((r) => r.edge === e.id && r.dir === 1)!) ?? 0;
  const to = e.length - (c.outline.cut.get(g.nodes[e.b].arms.find((r) => r.edge === e.id && r.dir === -1)!) ?? 0);
  const L = FURNITURE.spotLength;
  for (const side of e.type === 'street' ? [-1, 1] : [1]) {
    const lateral = side * (e.type === 'street' ? 4.15 : 3.24);
    for (let k = 1; from + k * L < to - 9; k++) {
      if (k * L < 8.5) continue;
      const s = from + k * L;
      const q = beside(c, e, s, lateral);
      if (blocked(q.x, q.z, FURNITURE.clearDoor)) continue;
      // On se gare dans le sens de la circulation, à droite.
      const yaw = side > 0 ? Math.atan2(q.tx, q.tz) : Math.atan2(-q.tx, -q.tz);
      c.spots.push({ x: q.x, y: terrainHeight(q.x, q.z), z: q.z, yaw, edge: e.id, taken: false });
    }
  }
}

function signals(c: CityBuilder): void {
  const g = c.graph;
  for (const n of g.nodes) {
    if (!n.crossing || n.planar.length < 3) continue;
    // Pas de feux au milieu des vignes : la priorité suffit.
    if (n.arms.every((a) => g.edges[a.edge].zone === 'val')) continue;
    const arms = n.planar.filter((a) => g.edges[a.edge].lanes > 0);
    if (arms.length < 3) continue;
    // Deux phases : l'axe le plus large et le reste.
    const main = arms.reduce((a, b) => (g.edges[b.edge].half > g.edges[a.edge].half ? b : a));
    for (const arm of arms) {
      const e = g.edges[arm.edge];
      const away = (arm.dir > 0 ? 1 : -1) as 1 | -1;
      const cut = c.outline.cut.get(arm) ?? 8;
      const s = away > 0 ? cut + FURNITURE.signalSetback : e.length - cut - FURNITURE.signalSetback;
      // Le feu est à droite de la voiture qui arrive, donc à gauche en s'éloignant du carrefour.
      const q = beside(c, e, s, away > 0 ? -(e.half + 0.5) : e.half + 0.5);
      const aligned = Math.abs(Math.cos(Math.atan2(arm.dz, arm.dx) - Math.atan2(main.dz, main.dx))) > 0.7;
      const yaw = Math.atan2(q.tx * away, q.tz * away);
      const y = terrainHeight(q.x, q.z) + CITY.curb;
      c.signals.push({ node: n.id, edge: e.id, atEnd: away < 0, group: aligned ? 0 : 1, x: q.x, y, z: q.z, yaw });
      c.prop('signal', q.x, q.z, yaw, 1, 0xffffff, y);
    }
  }
}

/** Panneau de danger à l'entrée de chaque raccourci, et panneau d'impasse. */
function shortcutSigns(c: CityBuilder): void {
  const g = c.graph;
  const done = new Set<string>();
  for (const e of g.edges) {
    if (!e.risk) continue;
    for (const end of [e.a, e.b]) {
      const n = g.nodes[end];
      if (!n.planar.some((a) => g.edges[a.edge].lanes > 0) || done.has(`${n.id}-${e.name}`)) continue;
      done.add(`${n.id}-${e.name}`);
      const arm = n.arms.find((a) => a.edge === e.id && (end === e.a ? a.dir === 1 : a.dir === -1))!;
      const cut = c.outline.cut.get(arm) ?? 6;
      const s = arm.dir > 0 ? cut + 0.4 : e.length - cut - 0.4;
      const q = beside(c, e, s, e.half + 0.55);
      const yaw = Math.atan2(-q.tx * arm.dir, -q.tz * arm.dir);
      c.prop('sign', q.x, q.z, yaw);
      const [nx, nz] = [Math.sin(yaw), Math.cos(yaw)];
      c.signs.push({ text: 0, icon: RISKS.indexOf(e.risk), x: q.x + nx * 0.06, y: terrainHeight(q.x, q.z) + CITY.curb + 2.05, z: q.z + nz * 0.06, ux: nz, uz: -nx, width: 0.8, height: 0.8, blade: false, prop: c.props.length - 1 });
    }
  }
  const dead = g.nodes.find((n) => n.deadEnd);
  if (dead) {
    const [x, z] = [-122.6, 452];
    c.prop('sign', x, z, Math.PI, 1);
    c.signs.push({ text: signIndex('IMPASSE'), x, y: 2.25, z: z - 0.06, ux: -1, uz: 0, width: 1.5, height: 0.42, blade: false, prop: c.props.length - 1 });
  }
}

function promenade(c: CityBuilder): void {
  const rng = c.rng.fork('promenade');
  for (let x = -282; x < 4; x += 9.5) {
    const z = x < -271 ? 456 : 462.5 + Math.min(4, (x + 271) * 0.045);
    if (Math.abs(x + 118) < 9) continue;
    const r = rng.next();
    c.prop(r < 0.5 ? 'bench' : r < 0.72 ? 'bin' : 'planter', x, z - 1.2, 0, 1, 0xffffff);
    if (rng.chance(0.55)) c.prop('palm', x + 4.4, z - 2.4, rng.range(0, 6), rng.range(0.9, 1.1));
  }
  c.prop('kiosk', -196, 456, 0);
  c.prop('kiosk', -62, 457, 0);
}

/** Occupe une partie des places : tirage fixe, toujours identique. */
export function parkCars(c: CityBuilder): void {
  const rng = c.rng.fork('stationnement');
  for (const s of c.spots) s.taken = rng.chance(s.edge < 0 ? 0.62 : FURNITURE.parked);
}
