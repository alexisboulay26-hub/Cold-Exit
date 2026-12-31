/**
 * Pression de la police, de 0 à 1 : elle monte à chaque contrat réussi et retombe après un échec. Le jeu vise ainsi neuf à
 * dix contrats réussis sur douze, quel que soit le niveau du joueur.
 */
export const PRESSURE = {
  /** Au tout premier contrat. */
  start: 0.5,
  /**
   * Hausse après une réussite et baisse après un échec. À l'équilibre, le taux de réussite vaut baisse ÷ (hausse + baisse),
   * soit 79 %. Les premiers contrats comptent davantage : la police trouve vite le niveau du joueur.
   */
  win: 0.08,
  loss: 0.3,
  early: { contracts: 5, win: 0.14, loss: 0.34 },
  /** Partie enregistrée avant l'arrivée de la pression : elle se déduit des résultats passés, sans dépasser cette valeur. */
  resume: 0.7,
  /** Effets : valeur à la pression nulle, puis à la pression entière. */
  effects: {
    /** Vitesse de montée de l'alerte (facteur) et adresse des équipages (ajoutée à celle du contrat, sans dépasser `skillMax`). */
    ramp: [0.65, 1.9],
    skill: [-0.14, 0.1],
    /** Unités envoyées en plus à chaque niveau d'alerte. */
    units: [0, 2],
    /** Temps à passer hors de vue pour semer la police, et vitesse à laquelle la zone de recherche grandit (facteurs). */
    hidden: [0.8, 1.5],
    growth: [0.85, 1.6],
    /** Durée d'une arrestation, et répit entre deux barrages (facteurs). */
    arrest: [1.3, 0.6],
    blocks: [1.3, 0.5],
    /** Patrouilles ordinaires autour du joueur. */
    patrols: [1.5, 5],
  },
  skillMax: 1.04,
  /** Seuils des mots qui la décrivent au joueur : calme, normale, tendue, maximale. */
  words: [0.25, 0.55, 0.8],
} as const;
