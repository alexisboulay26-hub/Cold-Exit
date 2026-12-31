/** Lieux remarquables de Port-Salin : repères, planques, portails. */
import type { FacadeLayer } from './facades';

export const LANDMARKS = {
  lighthouse: { x: -118, z: 566, height: 25.5 },
  crane: { x: 583, z: 150, height: 50 },
  tower: { x: 24, z: -90, height: 104 },
  church: { x: -328, z: 46, height: 47 },
} as const;

export interface HideoutDef {
  id: HideoutId;
  /** Texte de l'enseigne. Le nom affiché dans l'interface est dans les textes traduits. */
  sign: string;
  /** Rue bordée, de nœud à nœud, position le long (0 à 1), côté (1 : gauche, -1 : droite). */
  from: string;
  to: string;
  at: number;
  side: 1 | -1;
  tint: number;
  front: FacadeLayer;
  upper: FacadeLayer;
}

export type HideoutId = 'tanneurs' | 'four' | 'bateaux' | 'froid' | 'pins' | 'morel' | 'lavage' | 'miramar' | 'box27'
  | 'imprimerie' | 'calfat' | 'flandre' | 'filature' | 'rotonde' | 'grange' | 'dunes' | 'orangerie' | 'glaciere';

export const HIDEOUTS: readonly HideoutDef[] = [
  { id: 'tanneurs', sign: 'GARAGE DES TANNEURS', from: 'o4', to: 'ta1', at: 0.52, side: 1, tint: 0xcfa27a, front: 'blankPlaster', upper: 'oldA' },
  { id: 'four', sign: 'ATELIER DU FOUR', from: 'o9', to: 'o1', at: 0.42, side: 1, tint: 0xb9876a, front: 'blankPlaster', upper: 'oldA' },
  { id: 'bateaux', sign: 'HANGAR À BATEAUX', from: 'p11', to: 'n11', at: 0.5, side: 1, tint: 0x5f7a86, front: 'metalA', upper: 'metalA' },
  { id: 'froid', sign: 'FRIGORIFIQUE', from: 'n10', to: 'e10', at: 0.55, side: 1, tint: 0xc9d2d2, front: 'metalA', upper: 'metalA' },
  { id: 'pins', sign: 'VILLA DES PINS', from: 'h11', to: 'h21', at: 0.5, side: -1, tint: 0xe6e2d8, front: 'blankPlaster', upper: 'villaA' },
  { id: 'morel', sign: 'CASSE MOREL', from: 'n1', to: 'n3', at: 0.5, side: -1, tint: 0x9a5a44, front: 'blankBrick', upper: 'brickA' },
  { id: 'lavage', sign: 'LAVAGE NORD', from: 'a2', to: 'b2', at: 0.5, side: 1, tint: 0xdedad0, front: 'blankConcrete', upper: 'ribbonA' },
  { id: 'miramar', sign: 'CAVE DU MIRAMAR', from: 'm2', to: 'm3', at: 0.5, side: -1, tint: 0xe2c9b0, front: 'blankPlaster', upper: 'modernA' },
  { id: 'box27', sign: 'BOX 27', from: 'b8', to: 'c8', at: 0.5, side: -1, tint: 0x9a5a44, front: 'blankBrick', upper: 'brickA' },
  { id: 'imprimerie', sign: 'IMPRIMERIE DU THÉÂTRE', from: 'd3', to: 'd4', at: 0.5, side: 1, tint: 0xa8694f, front: 'blankBrick', upper: 'brickA' },
  { id: 'calfat', sign: 'CHANTIER DU CALFAT', from: 'p9', to: 'p10', at: 0.5, side: 1, tint: 0x4f6570, front: 'metalA', upper: 'metalA' },
  { id: 'flandre', sign: 'GARAGE DE FLANDRE', from: 'fa2', to: 'fa3', at: 0.5, side: -1, tint: 0x8a4f3e, front: 'blankBrick', upper: 'brickA' },
  { id: 'filature', sign: 'FILATURE VASSEUR', from: 'fd3', to: 'pj2', at: 0.5, side: -1, tint: 0x9a5a44, front: 'blankBrick', upper: 'brickA' },
  { id: 'rotonde', sign: 'DÉPÔT DES LOCOMOTIVES', from: 'fp3', to: 'fp4', at: 0.5, side: 1, tint: 0x6d6f6c, front: 'metalA', upper: 'metalA' },
  { id: 'grange', sign: 'GRANGE AUX CHÊNES', from: 'w4', to: 't3', at: 0.5, side: -1, tint: 0xcbb893, front: 'blankPlaster', upper: 'stoneA' },
  { id: 'dunes', sign: 'ABRI DES DUNES', from: 'y3', to: 'r6', at: 0.4, side: 1, tint: 0x9db0b8, front: 'metalA', upper: 'metalA' },
  { id: 'orangerie', sign: "L'ORANGERIE", from: 'u1', to: 'u2', at: 0.5, side: 1, tint: 0xe6e2d8, front: 'blankPlaster', upper: 'villaA' },
  { id: 'glaciere', sign: 'LA GLACIÈRE', from: 'u2', to: 'v2', at: 0.55, side: -1, tint: 0xc9d2d2, front: 'blankConcrete', upper: 'modernA' },
];

/** Gabarit d'une planque (m). */
export const HIDEOUT = {
  /** Passage gardé libre dans les murets de chaque côté (m). */
  clear: 2.6, width: 9.6, depth: 12.8, inside: 6.6, door: 5.2, doorHeight: 3.4, ceiling: 3.75, height: 7.6 } as const;

export type GateId = 'banque' | 'depot' | 'clos' | 'negoce' | 'drapiers' | 'messageries' | 'vignes';

/** Portails des raccourcis privés : fermés, sauf avec l'atout « Portail ouvert ». */
export const GATES: readonly { id: GateId; from: string; to: string; /** Distance de chaque portail à son bout d'allée (m). */ start: number; end: number; width: number }[] = [
  { id: 'banque', from: 'gb1', to: 'gb2', start: 9.6, end: 13.6, width: 4.8 },
  { id: 'depot', from: 'hg2', to: 'gp2', start: 9.5, end: 9.5, width: 8.8 },
  { id: 'clos', from: 'gw1', to: 'rc1', start: 9.6, end: 6.4, width: 4.6 },
  { id: 'negoce', from: 'ng1', to: 'ng2', start: 21, end: 15.5, width: 4.8 },
  { id: 'drapiers', from: 'dr1', to: 'dr2', start: 9.6, end: 6.6, width: 4.8 },
  { id: 'messageries', from: 'mg1', to: 'mg2', start: 22, end: 15.5, width: 5.6 },
  { id: 'vignes', from: 'vg1', to: 'vg2', start: 13.5, end: 13.5, width: 4.8 },
];
export const GATE_HEIGHT = 2.3;
