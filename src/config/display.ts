/** Envoi de la ville à la carte graphique, et reprise quand celle-ci lâche. */

/**
 * La ville part vers la carte graphique carré par carré, les plus proches d'abord. L'envoyer d'un coup représentait
 * deux millions de triangles en une image : certains téléphones y perdaient tout l'affichage.
 */
export const STREAM = {
  /** Carrés envoyés par image : pendant le chargement, selon la qualité, puis en jeu. */
  loading: { low: 14, medium: 24, high: 48 },
  playing: 2,
  /** Avance sur la portée d'affichage (m), et marge au-delà de laquelle un carré est rendu à la mémoire (m). */
  ahead: 110,
  keep: 260,
} as const;

/** Affichage 3D retiré par le navigateur : la carte graphique a planté, ou la mémoire manque. */
export const DISPLAY = {
  /** Pendant le chargement, on attend son retour ce temps-là, puis le jeu se relance seul en version légère (s). */
  loadWait: 6,
  /** Relances automatiques par visite, avant de rendre la main au joueur. */
  relaunches: 2,
  /** Pertes d'affichage au bout desquelles le jeu se relance seul en version légère, hors d'une fuite. */
  losses: 3,
  /** Après deux plantages, Chrome interdit la 3D pendant deux minutes : nouvel essai à cette période, jusqu'à cette durée (s). */
  retry: 2,
  patience: 150,
} as const;

/** Version légère, après un plantage : textures plus petites (pixels). */
export const LIGHT = { texture: 128 } as const;
