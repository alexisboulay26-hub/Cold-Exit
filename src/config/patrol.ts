/** Patrouilles ordinaires : des voitures de police mêlées à la circulation, partout où va le joueur. */
export const PATROL = {
  /** Voitures de patrouille présentes autour du joueur, au plus. Le nombre voulu dépend de la pression. */
  max: 5,
  /** Vitesse permise en ville (km/h), la même partout. On compare la vitesse arrondie, celle du compteur. */
  limit: 50,
  /** Une infraction doit être vue pendant ce temps pour que l'équipage réagisse (s). */
  react: 0.6,
  /** Un feu grillé, un accident se remarquent encore après coup pendant ce temps (s). */
  fresh: { redLight: 2.5, accident: 4 },
  /** Choc compté comme un accident (N·s) : un simple frottement ne l'est pas. */
  crash: 2600,
  /** Feu rouge : vitesse minimale pour le griller (m/s), avance dans le carrefour (m), marge autour du carrefour (m). */
  light: { speed: 2.5, inside: 0.5, around: 9 },
  /** Apparition : jamais à moins de cette distance du joueur ni d'une autre voiture de police (m). */
  spawn: { min: 124, apart: 75 },
  /** Patrouilles qui peuvent rejoindre une poursuite en plus des unités du niveau d'alerte. */
  join: 2,
  /** Équipage qui ne peut pas poursuivre (voiture hors d'usage, ou assez de monde) : délai entre deux signalements (s). */
  rest: 8,
} as const;
