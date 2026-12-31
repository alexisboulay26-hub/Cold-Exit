/** Modules de façade : l'ordre donne la couche dans la texture peinte au chargement. */
export const FACADE_LAYERS = [
  'oldA', 'oldB', 'stoneA', 'stoneB', 'bourgeoisA', 'bourgeoisB', 'officeA', 'officeB', 'ribbonA', 'ribbonB', 'glassA', 'glassB',
  'brickA', 'brickB', 'modernA', 'modernB', 'villaA', 'villaB', 'metalA', 'metalB', 'blankPlaster', 'blankBrick', 'blankConcrete',
  'shopA', 'shopB', 'shopC', 'shopD', 'doorOld', 'arcade', 'lobbyA', 'lobbyB', 'garageDoor', 'warehouseDoor', 'villaGround', 'parkingBand', 'plinth',
] as const;
export type FacadeLayer = (typeof FACADE_LAYERS)[number];
export const facadeIndex = (l: FacadeLayer): number => FACADE_LAYERS.indexOf(l);

export type Zone = 'business' | 'old' | 'hill' | 'port' | 'coast' | 'faubourg' | 'hauts' | 'val';
/** Quartiers de maisons isolées dans leur jardin. */
export const GARDEN_ZONES: ReadonlySet<Zone> = new Set<Zone>(['hill', 'hauts', 'val']);
export type RoofKind = 'flat' | 'hip' | 'mansard' | 'shed';

export interface FacadeStyle {
  weight: number;
  /** Première couche des étages et nombre de variantes tirées par fenêtre. */
  upper: FacadeLayer;
  variants: number;
  ground: FacadeLayer;
  groundVariants: number;
  /** Largeur d'une travée et hauteur d'étage (m). */
  bay: number;
  storey: number;
  groundHeight: number;
  tints: readonly number[];
  roof: RoofKind;
  roofTints: readonly number[];
  cornice: number;
  corniceTint: number | null;
  balconies: 'none' | 'iron' | 'slab';
  shops: boolean;
  /** Part de fenêtres éclairées la nuit, brillance des vitres. */
  lit: number;
  gloss: number;
}

export interface ZoneSpec {
  /** Largeur et profondeur visées des parcelles (m). */
  lotWidth: readonly [number, number];
  lotDepth: number;
  storeys: readonly [number, number];
  styles: readonly FacadeStyle[];
}

const PLASTER_WARM = [0xd9b98c, 0xcfa27a, 0xe0cda6, 0xc98f6b, 0xd6c3a0, 0xb9876a, 0xcdb79a, 0xbfae90] as const;
const STONE_PALE = [0xd4cbb8, 0xc9c0ae, 0xded6c4, 0xbfb7a6] as const;
const BRICKS = [0x9a5a44, 0x8a4f3e, 0xa8694f, 0x7d4a3c] as const;
const WHITES = [0xe6e2d8, 0xdedad0, 0xeae6de, 0xd2d4d0] as const;
const CONCRETES = [0xa8a9a5, 0x97999a, 0xb4b2ab, 0x8c9092] as const;
const METALS = [0x7d8d92, 0x5f7a86, 0x9a5b41, 0x88908c, 0x4f6570, 0xa39a80] as const;
const TILES = [0x9c5a3f, 0x8d4e38, 0xa86a4a, 0x7f4a39] as const;
const SLATE = [0x4a5258, 0x545a5e, 0x3f474d] as const;
const BITUMEN = [0x5b5d5e, 0x66655f, 0x505456] as const;

const OLD: FacadeStyle = {
  weight: 5, upper: 'oldA', variants: 2, ground: 'shopA', groundVariants: 4, bay: 2.9, storey: 3, groundHeight: 3.6,
  tints: PLASTER_WARM, roof: 'hip', roofTints: TILES, cornice: 0.3, corniceTint: null, balconies: 'none', shops: true, lit: 0.3, gloss: 0.5,
};

export const ZONES: Record<Zone, ZoneSpec> = {
  business: {
    lotWidth: [24, 42],
    lotDepth: 40,
    storeys: [5, 13],
    styles: [
      { ...OLD, weight: 3, upper: 'bourgeoisA', bay: 3, storey: 3.4, groundHeight: 4.4, tints: STONE_PALE, roof: 'mansard', roofTints: SLATE, cornice: 0.45, corniceTint: 0xd9d2c2, balconies: 'iron', lit: 0.34, gloss: 0.6 },
      { ...OLD, weight: 3, upper: 'officeA', bay: 3.4, storey: 3.5, groundHeight: 4.6, ground: 'lobbyA', groundVariants: 2, tints: CONCRETES, roof: 'flat', roofTints: BITUMEN, cornice: 0.2, corniceTint: null, shops: false, lit: 0.42, gloss: 0.8 },
      { ...OLD, weight: 2, upper: 'ribbonA', bay: 3.6, storey: 3.5, groundHeight: 4.6, tints: WHITES, roof: 'flat', roofTints: BITUMEN, cornice: 0.2, corniceTint: null, lit: 0.45, gloss: 0.8 },
      { ...OLD, weight: 2, upper: 'glassA', bay: 3, storey: 3.6, groundHeight: 5, ground: 'lobbyA', groundVariants: 2, tints: [0x8fa6ac, 0x7f979f, 0x9aa9a6], roof: 'flat', roofTints: BITUMEN, cornice: 0.12, corniceTint: 0x33393d, shops: false, lit: 0.4, gloss: 1 },
      { ...OLD, weight: 2, upper: 'brickA', bay: 3.1, storey: 3.4, groundHeight: 4.4, tints: BRICKS, roof: 'flat', roofTints: BITUMEN, cornice: 0.35, corniceTint: 0xcfc6b4, lit: 0.34, gloss: 0.6 },
    ],
  },
  old: {
    lotWidth: [10, 17],
    lotDepth: 22,
    storeys: [2, 3],
    styles: [
      OLD,
      { ...OLD, weight: 2, upper: 'stoneA', tints: STONE_PALE, ground: 'arcade', groundVariants: 1 },
      { ...OLD, weight: 2, ground: 'doorOld', groundVariants: 1, shops: false },
    ],
  },
  hill: {
    lotWidth: [21, 29],
    lotDepth: 34,
    storeys: [1, 1],
    styles: [
      { ...OLD, weight: 4, upper: 'villaA', ground: 'villaGround', groundVariants: 1, bay: 3.3, storey: 2.9, groundHeight: 3, tints: [...WHITES, 0xdac7a4, 0xd9b79a], roofTints: TILES, cornice: 0.45, shops: false, lit: 0.4, gloss: 0.5 },
      { ...OLD, weight: 2, upper: 'villaA', ground: 'villaGround', groundVariants: 1, bay: 3.3, storey: 2.9, groundHeight: 3, tints: [0xb8735a, 0xc9a184, 0x9fae9c, 0x9db0b8], roofTints: SLATE, cornice: 0.45, shops: false, lit: 0.4, gloss: 0.5 },
    ],
  },
  port: {
    lotWidth: [38, 62],
    lotDepth: 48,
    storeys: [1, 2],
    styles: [
      { ...OLD, weight: 5, upper: 'metalA', variants: 2, ground: 'warehouseDoor', groundVariants: 1, bay: 6, storey: 3.4, groundHeight: 5, tints: METALS, roof: 'shed', roofTints: [0x7a8488, 0x6d6f6c, 0x8b7f72], cornice: 0.15, corniceTint: null, shops: false, lit: 0.18, gloss: 0.3 },
      { ...OLD, weight: 3, upper: 'brickA', ground: 'garageDoor', groundVariants: 1, bay: 4.2, storey: 3.8, groundHeight: 4.6, tints: BRICKS, roof: 'shed', roofTints: [0x6d6f6c, 0x5f5a55], cornice: 0.3, corniceTint: 0xb9ac98, shops: false, lit: 0.2, gloss: 0.4 },
    ],
  },
  coast: {
    lotWidth: [20, 32],
    lotDepth: 30,
    storeys: [4, 7],
    styles: [
      { ...OLD, weight: 5, upper: 'modernA', bay: 3.6, storey: 3.1, groundHeight: 4, tints: WHITES, roof: 'flat', roofTints: BITUMEN, cornice: 0.25, corniceTint: null, balconies: 'slab', lit: 0.42, gloss: 0.7 },
      { ...OLD, weight: 3, upper: 'bourgeoisA', bay: 3, storey: 3.3, groundHeight: 4.2, tints: [...STONE_PALE, 0xe2c9b0, 0xcfd6cf], roof: 'mansard', roofTints: SLATE, cornice: 0.45, corniceTint: 0xe5dfd2, balconies: 'iron', lit: 0.4, gloss: 0.6 },
    ],
  },
  faubourg: {
    lotWidth: [18, 32],
    lotDepth: 30,
    storeys: [2, 5],
    styles: [
      { ...OLD, weight: 5, upper: 'brickA', bay: 3.1, storey: 3.2, groundHeight: 4, tints: BRICKS, roof: 'flat', roofTints: BITUMEN, cornice: 0.3, corniceTint: 0xcfc6b4, lit: 0.36, gloss: 0.5 },
      { ...OLD, weight: 3, upper: 'oldA', tints: [0xb8a78c, 0xa9998a, 0xc2ad8b, 0x9f948a], roof: 'mansard', roofTints: SLATE, cornice: 0.3, lit: 0.34, gloss: 0.5 },
      { ...OLD, weight: 2, upper: 'ribbonA', bay: 3.6, storey: 3.1, groundHeight: 4, tints: CONCRETES, roof: 'flat', roofTints: BITUMEN, cornice: 0.2, corniceTint: null, lit: 0.4, gloss: 0.6 },
      { ...OLD, weight: 2, upper: 'metalA', ground: 'garageDoor', groundVariants: 1, bay: 5, storey: 3.4, groundHeight: 4.6, tints: METALS, roof: 'shed', roofTints: [0x6d6f6c, 0x5f5a55], cornice: 0.15, corniceTint: null, shops: false, lit: 0.18, gloss: 0.3 },
    ],
  },
  hauts: {
    lotWidth: [34, 48],
    lotDepth: 50,
    storeys: [1, 1],
    styles: [
      { ...OLD, weight: 4, upper: 'modernA', ground: 'villaGround', groundVariants: 1, bay: 3.6, storey: 3.1, groundHeight: 3.2, tints: [...WHITES, 0xd8cfbf], roof: 'flat', roofTints: BITUMEN, cornice: 0.5, corniceTint: 0x3a3f42, shops: false, lit: 0.55, gloss: 0.9 },
      { ...OLD, weight: 2, upper: 'villaA', ground: 'villaGround', groundVariants: 1, bay: 3.3, storey: 3, groundHeight: 3.2, tints: STONE_PALE, roof: 'hip', roofTints: SLATE, cornice: 0.5, shops: false, lit: 0.45, gloss: 0.6 },
    ],
  },
  val: {
    lotWidth: [40, 58],
    lotDepth: 60,
    storeys: [1, 1],
    styles: [
      { ...OLD, weight: 4, upper: 'stoneA', ground: 'villaGround', groundVariants: 1, bay: 3.3, storey: 2.8, groundHeight: 3, tints: [0xcbb893, 0xd6c4a0, 0xc2a880], roof: 'hip', roofTints: TILES, cornice: 0.4, shops: false, lit: 0.3, gloss: 0.4 },
      { ...OLD, weight: 2, upper: 'metalA', ground: 'warehouseDoor', groundVariants: 1, bay: 5.5, storey: 2.6, groundHeight: 4.4, tints: [0x7a5a40, 0x8a6a4c, 0x6d6a58], roof: 'shed', roofTints: [0x8a5a44, 0x7a6a58], cornice: 0.2, corniceTint: null, shops: false, lit: 0.1, gloss: 0.2 },
    ],
  },
};

/** Largeur et profondeur des maisons isolées (m), retrait depuis la rue. */
export const HOUSES: Partial<Record<Zone, { width: readonly [number, number]; depth: readonly [number, number]; back: number }>> = {
  hill: { width: [7.5, 13], depth: [7.5, 9.5], back: 4.6 },
  hauts: { width: [13, 21], depth: [10, 13], back: 8 },
  val: { width: [11, 20], depth: [8, 10], back: 7 },
};

/** Couleurs des sols et des bordures. */
export const GROUND_TINTS = {
  asphalt: [0x4a4c4f, 0x515254, 0x454749, 0x4e4d4c],
  asphaltTunnel: 0x4b4b49,
  cobble: 0x8a7f72,
  pavers: { business: 0x9c9a93, old: 0xa69780, hill: 0x9f9b91, port: 0x8d8c87, coast: 0xb3a892, faubourg: 0x94908a, hauts: 0xaaa79c, val: 0xb0a184 } as Record<Zone, number>,
  curb: 0xb4afa4,
  concrete: 0x8f8f8a,
  yard: 0x7f7e79,
  grass: 0x5d7040,
  dirt: 0x8a7357,
  gravel: 0xa39577,
  sand: 0xcdb98f,
  planks: 0x9b7a58,
  plaza: 0xa8977f,
  stone: 0x9d9484,
  quay: 0x8a8378,
} as const;
