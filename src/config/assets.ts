/** Atouts de préparation : deux au plus par contrat. */
export type AssetId = 'scanner' | 'gate' | 'plates' | 'relay' | 'decoy';

export interface AssetDef {
  id: AssetId;
  /** Nombre de contrats réussis à partir duquel l'atout est proposé. */
  after: number;
}

export const ASSETS: readonly AssetDef[] = [
  { id: 'scanner', after: 1 },
  { id: 'gate', after: 1 },
  { id: 'plates', after: 1 },
  { id: 'relay', after: 2 },
  { id: 'decoy', after: 3 },
];

export const MAX_ASSETS = 2;
