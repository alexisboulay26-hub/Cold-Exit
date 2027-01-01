/** Jokers de préparation : le joueur en possède un nombre compté, et chaque joker choisi est dépensé au départ de la fuite. */
export type AssetId = 'scanner' | 'gate' | 'plates' | 'relay' | 'decoy';

export const ASSET_IDS: readonly AssetId[] = ['scanner', 'gate', 'plates', 'relay', 'decoy'];

export type Jokers = Record<AssetId, number>;

/** Jokers d'une partie neuve : de quoi les découvrir. Les autres se gagnent sur la route et avec les succès. */
export const FIRST_JOKERS: Jokers = { scanner: 1, gate: 1, plates: 1, relay: 0, decoy: 0 };

/** Jokers permis par contrat, et nombre gardé au plus de chacun. */
export const MAX_ASSETS = 2;
export const MAX_STOCK = 99;
