/** Adresses officielles des SDK. Chaque build ne contient que la sienne. */
export const POKI_SCRIPT = 'https://game-cdn.poki.com/scripts/v2/poki-sdk.js';
export const CRAZYGAMES_SCRIPT = 'https://sdk.crazygames.com/crazygames-sdk-v3.js';

/** Portails de jeux : délais et règles de publicité. */
export const PORTAL = {
  /** Le jeu démarre sans attendre le portail au-delà de ce délai (s) ; s'il répond plus tard, il est pris en compte. */
  openWait: 4,
  /**
   * CrazyGames garde la partie du joueur : sans sa réponse, le jeu s'ouvrirait sur une partie vide. Son script abandonne
   * seul avant ce délai (s).
   */
  cloudWait: 20,
  /** Publicité demandée mais jamais commencée : le jeu reprend après ce délai (s). */
  adWait: 8,
  /** Publicité commencée mais jamais finie : le jeu reprend quand même (s). */
  adMax: 180,
  /** CrazyGames ignore deux fois le même événement en moins d'une seconde : écart gardé entre les deux (s). */
  eventGap: 1.1,
  /** Pastille Poki sur téléphone : sous le plan et l'alerte, au-dessus du volant (% de la hauteur, puis px). */
  pokiPill: { percent: 38, px: 0 },
} as const;

export const ADS = {
  /** Aucune publicité avant ce nombre de contrats réussis : le joueur découvre d'abord le jeu. */
  firstWin: 1,
  /** La vidéo facultative n'apparaît qu'à partir de ce nombre de contrats réussis. */
  firstReward: 2,
  /** La vidéo facultative se repose pendant ce nombre de résultats après avoir servi. */
  rewardRest: 2,
  /** Usure (0 à 1) à partir de laquelle une réparation offerte vaut une vidéo. */
  repairWear: 0.12,
} as const;
