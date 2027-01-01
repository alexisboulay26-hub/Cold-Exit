import type { CarDesign, CarDims, LightShape } from '../../config/carShapes';
import { lerp } from '../../core/math';
import { BodySurface, type Column, type Detail, type SurfacePoint } from './bodySurface';
import { MeshBuilder, type CarMeshData } from './meshBuilder';

/** Feux commandés séparément. Les numéros sont lus par le shader. */
export const LIGHT = {
  none: 0,
  headLeft: 1,
  headRight: 2,
  tail: 3,
  reverse: 4,
  blinkLeft: 5,
  blinkRight: 6,
  beaconRed: 7,
  beaconBlue: 8,
  sign: 9,
} as const;

/** Échantillons de matière unie, rangés dans l'atlas. */
export const SWATCHES = ['paint', 'accent', 'black', 'chrome', 'dark', 'lensRed', 'lensBlue', 'lensClear', 'metal', 'white'] as const;
export type Swatch = (typeof SWATCHES)[number];

/** Rangement de la peau dépliée, en mètres. L'origine est en bas à gauche. */
export interface AtlasLayout {
  width: number;
  height: number;
  /** Centre horizontal : la face avant. Le flanc gauche part vers la droite, le droit vers la gauche. */
  centerU: number;
  cabinV: number;
  topU: number;
  topV: number;
  swatchU: number;
  swatchV: number;
  swatchSize: number;
  /** Rapport entre les longueurs de l'atlas et celles du maillage (1 pour la version complète). */
  bodyScale: number;
  cabinScale: number;
  cabinHeight: number;
}

export interface CarBody {
  mesh: CarMeshData;
  surface: BodySurface;
  layout: AtlasLayout;
}

const CREASE_DEG = 40;
const MARGIN = 0.06;
const ROOF_ROUND = [
  { inset: 0.028, drop: 0.013 },
  { inset: 0.075, drop: 0 },
] as const;

export function atlasLayout(b: BodySurface): AtlasLayout {
  const bodyTop = Math.max(...b.columns.map((c) => c.top));
  const cabinV = bodyTop + MARGIN;
  const topV = cabinV + b.cabinHeight + MARGIN * 2;
  const width = b.half * 2 + 0.9;
  const height = topV + b.dims.width + MARGIN * 2;
  const swatchU = b.dims.length + MARGIN * 3;
  return {
    width, height, centerU: width / 2, cabinV, topU: MARGIN, topV: topV + MARGIN, swatchU, swatchV: topV + MARGIN, swatchSize: 0.34,
    bodyScale: 1, cabinScale: 1, cabinHeight: b.cabinHeight,
  };
}

export const swatchUv = (l: AtlasLayout, s: Swatch): [number, number] => {
  const i = SWATCHES.indexOf(s);
  const u = l.swatchU + ((i % 5) + 0.5) * l.swatchSize;
  const v = l.swatchV + (Math.floor(i / 5) + 0.5) * l.swatchSize;
  return [u / l.width, v / l.height];
};

/**
 * Construit une carrosserie. Une version allégée reçoit la version complète en `reference` : elle
 * reprend son atlas, avec les distances mises à l'échelle, et partage donc la même peinture.
 */
export function buildCarBody(dims: CarDims, design: CarDesign, detail: Detail, reference?: CarBody): CarBody {
  const surface = new BodySurface(dims, design, detail);
  const layout: AtlasLayout = reference
    ? {
        ...reference.layout,
        bodyScale: reference.surface.half / surface.half,
        cabinScale: reference.surface.cabinHalf / surface.cabinHalf,
        cabinHeight: reference.surface.cabinHeight,
      }
    : atlasLayout(surface);
  const m = new MeshBuilder();
  addShell(m, surface, layout, detail);
  addCabin(m, surface, layout, detail);
  addArches(m, surface, layout);
  addLights(m, surface, layout, detail);
  addParts(m, surface, layout, detail);
  return { mesh: m.build(CREASE_DEG), surface, layout };
}

const point: SurfacePoint = { x: 0, y: 0, z: 0, nx: 0, nz: 0 };

/** Bande latérale continue (pare-chocs, ailes, portes), puis capot, auvent et coffre. */
function addShell(m: MeshBuilder, b: BodySurface, l: AtlasLayout, detail: Detail): void {
  const knots = b.design.shape.side.map((k) => k[0]);
  const rows = detail === 2 ? knots : detail === 1 ? knots.filter((_, i) => i !== 1 && i !== 6) : [knots[0], knots[2], knots[5], knots[knots.length - 1]];
  const cols = b.columns;
  for (const side of [1, -1]) {
    const ids: number[] = [];
    for (const f of rows) {
      for (const c of cols) {
        const y = Math.max(lerp(c.bottom, c.top, f), c.arch);
        b.pointOn(c, Math.min(y, c.top), point);
        ids.push(m.vertex(point.x * side, point.y, point.z, (l.centerU + side * c.s * l.bodyScale) / l.width, point.y / l.height));
      }
    }
    m.grid(ids, cols.length, rows.length, side < 0);
  }

  // Dessus : des bandes de gauche à droite, au même z.
  const across = detail === 2 ? 6 : detail === 1 ? 4 : 2;
  const ids: number[] = [];
  for (const c of cols) {
    b.pointOn(c, c.top, point);
    const { x, z } = point;
    for (let k = 0; k <= across; k++) {
      const u = 1 - (2 * k) / across;
      const px = x * u;
      ids.push(m.vertex(px, b.deckHeight(px, z), z, topU(l, b, z), topVOf(l, b, px)));
    }
  }
  m.grid(ids, across + 1, cols.length, true);
}

const topU = (l: AtlasLayout, b: BodySurface, z: number): number => (l.topU + z - b.zRear) / l.width;
const topVOf = (l: AtlasLayout, b: BodySurface, x: number): number => (l.topV + b.halfWidth - x) / l.height;

function addCabin(m: MeshBuilder, b: BodySurface, l: AtlasLayout, detail: Detail): void {
  const cols = b.cabin;
  const rows = detail === 2 ? [0, 0.34, 0.68, 1] : detail === 1 ? [0, 0.5, 1] : [0, 1];
  for (const side of [1, -1]) {
    const ids: number[] = [];
    for (const t of rows) {
      const bulge = 0.014 * Math.sin(Math.PI * t);
      for (const c of cols) {
        ids.push(
          m.vertex(
            (lerp(c.bx, c.tx, t) + c.nx * bulge) * side,
            lerp(c.by, c.ty, t),
            lerp(c.bz, c.tz, t) + c.nz * bulge,
            (l.centerU + side * c.s * l.cabinScale) / l.width,
            (l.cabinV + t * l.cabinHeight) / l.height,
          ),
        );
      }
    }
    m.grid(ids, cols.length, rows.length, side < 0);
  }

  // Arrondi du bord de toit, puis toit bombé.
  const rounds = detail === 0 ? [ROOF_ROUND[1]] : ROOF_ROUND;
  const edge = (c: (typeof cols)[number], inset: number, drop: number): [number, number, number] => {
    const x = Math.max(0, c.tx - c.nx * inset);
    const z = c.tz - c.nz * inset;
    return [x, b.roofHeight(x, z) - drop, z];
  };
  for (const side of [1, -1]) {
    const ids: number[] = [];
    for (const c of cols) ids.push(m.vertex(c.tx * side, c.ty, c.tz, topU(l, b, c.tz), topVOf(l, b, c.tx * side)));
    for (const r of rounds) {
      for (const c of cols) {
        const [x, y, z] = edge(c, r.inset, r.drop);
        ids.push(m.vertex(x * side, y, z, topU(l, b, z), topVOf(l, b, x * side)));
      }
    }
    m.grid(ids, cols.length, rounds.length + 1, side < 0);
  }
  const last = rounds[rounds.length - 1];
  const across = detail === 2 ? 4 : 2;
  const ids: number[] = [];
  for (const c of cols) {
    const [x, , z] = edge(c, last.inset, last.drop);
    for (let k = 0; k <= across; k++) {
      const px = x * (1 - (2 * k) / across);
      ids.push(m.vertex(px, b.roofHeight(px, z), z, topU(l, b, z), topVOf(l, b, px)));
    }
  }
  m.grid(ids, across + 1, cols.length, true);
}

/** Intérieur des passages de roue et dessous : sombres, pour ne pas voir à travers la voiture. */
function addArches(m: MeshBuilder, b: BodySurface, l: AtlasLayout): void {
  const [u, v] = swatchUv(l, 'dark');
  const depth = 0.34;
  for (const side of [1, -1]) {
    for (const sign of [1, -1]) {
      const zc = (sign * b.dims.wheelbase) / 2;
      const open = (c: Column): boolean => c.arch > 0 && Math.abs(c.z - zc) <= b.archRadius;
      const first = b.columns.findIndex(open);
      const count = b.columns.filter(open).length;
      if (count < 2) continue;
      // Une colonne de plus à chaque bout : le passage descend jusqu'au bas de caisse. Sans elles, la route se voyait à
      // travers la voiture quand ses roues braquaient.
      const arch = b.columns.slice(Math.max(0, first - 1), first + count + 1).map((c) => ({ c, y: Math.max(c.arch, c.bottom) }));
      const ids: number[] = [];
      const wall: number[] = [];
      for (const { c, y } of arch) {
        b.pointOn(c, y, point);
        ids.push(m.vertex(point.x * side, y, point.z, u, v));
      }
      for (const { c, y } of arch) {
        b.pointOn(c, y, point);
        const id = m.vertex((point.x - depth) * side, y, point.z, u, v);
        ids.push(id);
        wall.push(id);
      }
      m.grid(ids, arch.length, 2, side > 0);
      const mid = m.vertex((b.halfWidth - depth - 0.02) * side, b.dims.wheelRadius * 0.7, zc, u, v);
      for (let i = 0; i < wall.length; i++) {
        const before = wall[(i || wall.length) - 1];
        if (side > 0) m.triangle(mid, wall[i], before);
        else m.triangle(mid, before, wall[i]);
      }
    }
  }
  const floor = b.design.shape.sill + 0.02;
  const w = b.halfWidth - 0.1;
  const a = m.vertex(-w, floor, b.zRear + 0.12, u, v);
  const c = m.vertex(w, floor, b.zRear + 0.12, u, v);
  const d = m.vertex(w, floor, b.zFront - 0.14, u, v);
  const e = m.vertex(-w, floor, b.zFront - 0.14, u, v);
  m.quad(a, c, d, e);
}

interface Lens {
  /** Portion horizontale (de l'intérieur vers l'extérieur) et verticale du bloc optique. */
  a: number;
  b: number;
  y0: number;
  y1: number;
  left: number;
  right: number;
}

function addLights(m: MeshBuilder, b: BodySurface, l: AtlasLayout, detail: Detail): void {
  const d = b.design.details;
  const head: Lens[] = [
    { a: 0, b: 0.77, y0: 0, y1: 1, left: LIGHT.headLeft, right: LIGHT.headRight },
    { a: 0.79, b: 1, y0: 0, y1: 1, left: LIGHT.blinkLeft, right: LIGHT.blinkRight },
  ];
  const tall = d.taillight.y1 - d.taillight.y0 > d.taillight.outer - d.taillight.inner;
  const tail: Lens[] = tall
    ? [
        { a: 0, b: 1, y0: 0, y1: 0.16, left: LIGHT.reverse, right: LIGHT.reverse },
        { a: 0, b: 1, y0: 0.18, y1: 0.4, left: LIGHT.blinkLeft, right: LIGHT.blinkRight },
        { a: 0, b: 1, y0: 0.42, y1: 1, left: LIGHT.tail, right: LIGHT.tail },
      ]
    : d.tailBar
      ? [
          { a: 0, b: 0.6, y0: 0, y1: 1, left: LIGHT.tail, right: LIGHT.tail },
          { a: 0.61, b: 0.7, y0: 0, y1: 1, left: LIGHT.reverse, right: LIGHT.reverse },
          { a: 0.71, b: 0.84, y0: 0, y1: 1, left: LIGHT.blinkLeft, right: LIGHT.blinkRight },
          { a: 0.85, b: 1, y0: 0, y1: 1, left: LIGHT.tail, right: LIGHT.tail },
        ]
      : [
          { a: 0, b: 0.2, y0: 0, y1: 1, left: LIGHT.reverse, right: LIGHT.reverse },
          { a: 0.22, b: 1, y0: 0, y1: 0.62, left: LIGHT.tail, right: LIGHT.tail },
          { a: 0.22, b: 1, y0: 0.65, y1: 1, left: LIGHT.blinkLeft, right: LIGHT.blinkRight },
        ];
  for (const side of [1, -1]) {
    for (const p of head) addLens(m, b, l, d.headlight, p, false, side, detail);
    for (const p of tail) addLens(m, b, l, d.taillight, p, true, side, detail);
  }
}

/** Verre de feu posé sur la carrosserie, avec un rebord qui rentre dans la tôle. */
function addLens(m: MeshBuilder, b: BodySurface, l: AtlasLayout, shape: LightShape, p: Lens, rear: boolean, side: number, detail: Detail): void {
  const nx = detail === 2 ? Math.max(2, Math.round(6 * (p.b - p.a))) : detail === 1 ? 2 : 1;
  const ny = detail === 2 ? 2 : 1;
  const light = side > 0 ? p.left : p.right;
  const flip = rear ? side > 0 : side < 0;
  const at = (i: number, j: number, outset: number, id: number): number => {
    const t = lerp(p.a, p.b, i / nx);
    const y = lerp(lerp(shape.y0, shape.y0Out, t), lerp(shape.y1, shape.y1Out, t), lerp(p.y0, p.y1, j / ny));
    const from = lerp(shape.inner, shape.outer, t);
    const s = rear ? b.half - from : from;
    b.pointAt(s, y, point, outset);
    return m.vertex(point.x * side, y, point.z, (l.centerU + side * s * l.bodyScale) / l.width, y / l.height, id);
  };
  const ids: number[] = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) ids.push(at(i, j, 0.009, light));
  m.grid(ids, nx + 1, ny + 1, flip);

  // Le rebord a ses propres sommets : le numéro du feu ne doit jamais être interpolé.
  const loop: [number, number][] = [];
  for (let i = 0; i < nx; i++) loop.push([i, 0]);
  for (let j = 0; j < ny; j++) loop.push([nx, j]);
  for (let i = nx; i > 0; i--) loop.push([i, ny]);
  for (let j = ny; j > 0; j--) loop.push([0, j]);
  loop.push([0, 0]);
  const skirt: number[] = [];
  for (const outset of [-0.012, 0.009]) for (const [i, j] of loop) skirt.push(at(i, j, outset, 0));
  m.grid(skirt, loop.length, 2, flip);
}

/** Pièces rapportées : rétroviseurs, échappements, barres, aileron, rampe lumineuse. */
function addParts(m: MeshBuilder, b: BodySurface, l: AtlasLayout, detail: Detail): void {
  const d = b.design.details;
  const s = b.design.shape;
  const uv = (k: Swatch): [number, number] => swatchUv(l, k);
  const [paintU, paintV] = uv('paint');
  const [blackU, blackV] = uv('black');
  const [darkU, darkV] = uv('dark');
  const [metalU, metalV] = uv('metal');

  const mz = s.cowlZ - 0.3;
  const mx = b.halfWidth - 0.03;
  const my = b.topLine(mz) + 0.085;
  for (const side of [1, -1]) {
    const old = d.wear > 0.3;
    m.pod((mx + 0.085) * side, my, mz - 0.05, mz + 0.075, 0.088, 0.058, 0.62, old ? blackU : paintU, old ? blackV : paintV, darkU, darkV);
    m.box((mx + 0.01) * side, my - 0.045, mz + 0.01, 0.035, 0.014, 0.028, blackU, blackV);
  }

  if (detail > 0) {
    for (let i = 0; i < d.exhausts; i++) {
      const x = (d.exhausts === 1 ? 0.58 : i === 0 ? 0.56 : -0.56) * b.halfWidth;
      m.pipe(x, s.rearLip + 0.005, b.zRear - 0.015, b.zRear + 0.2, d.exhausts === 2 ? 0.042 : 0.03, metalU, metalV, darkU, darkV);
    }
  }

  if (d.roofRack) {
    const y = b.roofHeight(0, 0) + 0.04;
    const z0 = s.headerZ - 0.15;
    const z1 = s.roofEndZ + 0.18;
    const w = b.halfWidth - s.tumble - 0.16;
    for (const side of [1, -1]) m.box(w * side, y - 0.012, (z0 + z1) / 2, 0.018, 0.02, (z0 - z1) / 2, blackU, blackV);
    for (const t of [0.18, 0.82]) m.box(0, y + 0.006, lerp(z0, z1, t), w, 0.014, 0.028, blackU, blackV);
  }

  if (d.bullBar) {
    const big = d.rim === 'heavy';
    const z = b.zFront + 0.075;
    const y0 = s.frontLip + 0.06;
    const y1 = big ? s.noseY - 0.06 : s.noseY - 0.02;
    const w = big ? 0.46 : 0.3;
    for (const x of [-w, w]) m.box(x, (y0 + y1) / 2, z, 0.032, (y1 - y0) / 2, 0.03, blackU, blackV);
    for (const t of big ? [0.18, 0.55, 0.96] : [0.3, 0.92]) m.box(0, lerp(y0, y1, t), z + 0.012, w + 0.06, 0.026, 0.026, blackU, blackV);
    m.box(0, y0 + 0.02, z - 0.05, w, 0.05, 0.06, blackU, blackV);
  }

  if (d.spoiler === 'lip') m.box(0, b.topLine(b.zRear + 0.12) + 0.03, b.zRear + 0.1, b.halfWidth * 0.7, 0.02, 0.07, paintU, paintV, 0, -0.2);
  if (d.spoiler === 'hatch') {
    const z = s.roofEndZ - 0.06;
    m.box(0, b.roofHeight(0, s.roofEndZ) - 0.02, z, b.halfWidth - s.tumble - 0.1, 0.016, 0.12, paintU, paintV, 0, 0.16);
  }
  if (d.spoiler === 'wing') {
    // Sur une compacte, l'aileron prolonge le toit ; sinon, il se dresse au bout du coffre.
    const onRoof = s.deckZ - b.zRear < 0.3;
    const z = onRoof ? s.roofEndZ - 0.1 : b.zRear + 0.16;
    const base = onRoof ? b.roofHeight(0, s.roofEndZ) - 0.03 : b.topLine(z);
    const y = base + (onRoof ? 0.1 : 0.17);
    const w = b.halfWidth - (onRoof ? s.tumble + 0.07 : 0.12);
    m.box(0, y, z, w, 0.014, 0.12, paintU, paintV, 0, 0.14);
    for (const side of [1, -1]) {
      m.box(w * side, y - 0.005, z, 0.012, 0.055, 0.14, blackU, blackV);
      m.box(w * 0.62 * side, (base + y) / 2, z + 0.02, 0.018, (y - base) / 2, 0.055, blackU, blackV);
    }
  }

  if (d.lightBar) {
    const y = b.roofHeight(0, -0.2) + 0.045;
    const z = lerp(s.headerZ, s.roofEndZ, 0.42);
    m.box(0, y - 0.022, z, 0.56, 0.018, 0.13, blackU, blackV);
    m.box(0, y + 0.028, z, 0.075, 0.036, 0.115, blackU, blackV);
    const [ru, rv] = uv('lensRed');
    const [bu, bv] = uv('lensBlue');
    for (const [x, u, v, id] of [
      [0.2, ru, rv, LIGHT.beaconRed],
      [0.43, ru, rv, LIGHT.beaconRed],
      [-0.2, bu, bv, LIGHT.beaconBlue],
      [-0.43, bu, bv, LIGHT.beaconBlue],
    ] as const) m.box(x, y + 0.032, z, 0.108, 0.044, 0.118, u, v, id);
  }

  if (d.livery === 'taxi') {
    const [wu, wv] = uv('white');
    m.box(0, b.roofHeight(0, 0) + 0.06, lerp(s.headerZ, s.roofEndZ, 0.3), 0.2, 0.06, 0.055, wu, wv, LIGHT.sign);
  }
}
