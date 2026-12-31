/** Déroulement d'une partie, hors conduite. */
export const GAME = {
  /** Dernière scène avant le résultat (s) : planque atteinte, puis fuite manquée. */
  endingWon: 2.8,
  endingLost: 2.4,
  /** Un appui passe la dernière scène après ce délai (s). */
  skipAfter: 0.5,
  /** Éclaircie après un changement de décor (s). */
  fade: 0.45,
  /** Contrats : le décor suit le choix du joueur après ce délai (s). */
  decorDelay: 0.18,
  /** Rappel de l'objectif bonus au départ, puis avertissement de sauvegarde (s). */
  goalTime: 4.5,
  /** Objectifs relus pendant la fuite à cette période (s). */
  aimsEvery: 0.25,
  warningTime: 6,
  /** La mémoire de la police est expliquée avant le contrat qui suit ce nombre de réussites. */
  memoryLesson: 2,
  /** Affichage 3D perdu : le jeu propose de relancer après ce délai (s). */
  displayWait: 4,
  /** Image figée derrière un menu : redessinée à cette période (s), pour tous les cas de redimensionnement. */
  stillEvery: 0.5,
} as const;
