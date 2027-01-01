/** Apparences débloquées sur la route de progression : peinture, jantes, motif, fumée des pneus. */
import type { CarDetails } from './carShapes';

export type LookSlot = 'paint' | 'rims' | 'decal' | 'smoke';
export const LOOK_SLOTS: readonly LookSlot[] = ['paint', 'rims', 'decal', 'smoke'];

export interface PaintDef {
  color: number;
  /** Aspect métallisé (0 à 1), puis rugosité : 0,26 brillant, 0,8 mat. */
  metallic: number;
  rough: number;
}

export const PAINTS = {
  azur: { color: 0x2f7fb5, metallic: 0, rough: 0.27 },
  ivoire: { color: 0xe6dcc3, metallic: 0, rough: 0.27 },
  sapin: { color: 0x1d4a38, metallic: 0, rough: 0.27 },
  corail: { color: 0xdc5a3c, metallic: 0, rough: 0.27 },
  ardoise: { color: 0x45515b, metallic: 0, rough: 0.27 },
  lagon: { color: 0x1c938d, metallic: 0, rough: 0.27 },
  cuivre: { color: 0xa85a2a, metallic: 0.6, rough: 0.3 },
  nuit: { color: 0x1a2656, metallic: 0.55, rough: 0.28 },
  mercure: { color: 0xaab2b7, metallic: 0.75, rough: 0.27 },
  charbon: { color: 0x24272a, metallic: 0, rough: 0.8 },
  sable: { color: 0xb59b6e, metallic: 0, rough: 0.8 },
  olive: { color: 0x59613d, metallic: 0, rough: 0.8 },
  citron: { color: 0xd8c52a, metallic: 0, rough: 0.27 },
  framboise: { color: 0xb02a5b, metallic: 0, rough: 0.27 },
  glacier: { color: 0x9cc7d4, metallic: 0, rough: 0.27 },
  perle: { color: 0xe3dfe6, metallic: 0.4, rough: 0.26 },
  emeraude: { color: 0x0f6b4a, metallic: 0.6, rough: 0.27 },
  grenat: { color: 0x5e1226, metallic: 0.6, rough: 0.27 },
  aurore: { color: 0x9a5cae, metallic: 0.5, rough: 0.27 },
  or: { color: 0xc6952a, metallic: 0.85, rough: 0.3 },
} as const satisfies Record<string, PaintDef>;

export interface RimsDef {
  style: CarDetails['rim'];
  color: number;
}

export const RIMS = {
  etoile: { style: 'five', color: 0xcdd1d3 },
  minuit: { style: 'five', color: 0x1a1b1d },
  rayons: { style: 'multi', color: 0xc99a2e },
  blanches: { style: 'steel', color: 0xf0ece2 },
  massives: { style: 'heavy', color: 0x8d9296 },
  bronze: { style: 'multi', color: 0x7d5736 },
  carbone: { style: 'heavy', color: 0x202224 },
  rubis: { style: 'five', color: 0xa3202c },
} as const satisfies Record<string, RimsDef>;

/** Motifs : le nom du dessin sur la carrosserie (`cars/carPaint.ts`). La couleur suit celle de la peinture. */
export const DECALS = {
  bandes: 'bands',
  duo: 'twoTone',
  damier: 'checker',
  eclair: 'bolt',
  numero: 'number',
} as const satisfies Record<string, CarDetails['livery']>;

/** Couleur du motif : claire sur une peinture foncée, foncée sur une claire. `limit` : clarté moyenne (0 à 255). */
export const DECAL_INK = { light: 0xefeade, dark: 0x1b1d1f, limit: 118 } as const;

export const SMOKES = {
  bleue: 0x7fb8ff,
  verte: 0x86e08e,
  rose: 0xff8fb0,
  violette: 0xb794ff,
  ambre: 0xffb257,
} as const;

export type PaintId = keyof typeof PAINTS;
export type RimsId = keyof typeof RIMS;
export type DecalId = keyof typeof DECALS;
export type SmokeId = keyof typeof SMOKES;
export type LookId = PaintId | RimsId | DecalId | SmokeId;

/** Choix d'une voiture : `null` garde l'aspect d'origine. */
export interface CarLook {
  paint: PaintId | null;
  rims: RimsId | null;
  decal: DecalId | null;
  smoke: SmokeId | null;
}

export const stockLook = (): CarLook => ({ paint: null, rims: null, decal: null, smoke: null });

const idsOf = <T extends object>(o: T): readonly (keyof T)[] => Object.keys(o) as (keyof T)[];

export const LOOKS: { readonly paint: readonly PaintId[]; readonly rims: readonly RimsId[]; readonly decal: readonly DecalId[]; readonly smoke: readonly SmokeId[] } = {
  paint: idsOf(PAINTS),
  rims: idsOf(RIMS),
  decal: idsOf(DECALS),
  smoke: idsOf(SMOKES),
};
