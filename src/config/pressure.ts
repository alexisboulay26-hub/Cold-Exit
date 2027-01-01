/**
 * Pression de la police, de 0 à 1 : elle monte à chaque contrat réussi et retombe après un échec. Le jeu vise ainsi environ
 * neuf contrats réussis sur douze, quel que soit le niveau du joueur.
 */
export const PRESSURE = {
  /** Au tout premier contrat : il apprend à conduire. */
  start: 0.25,
  /**
   * Hausse après une réussite et baisse après un échec. À l'équilibre, le taux de réussite vaut baisse ÷ (hausse + baisse),
   * soit 75 %. Les premiers contrats comptent davantage : la police trouve vite le niveau du joueur.
   */
  win: 0.1,
  loss: 0.3,
  early: { contracts: 5, win: 0.2, loss: 0.3 },
  /** Partie enregistrée avant l'arrivée de la pression : elle se déduit des résultats passés, sans dépasser cette valeur. */
  resume: 0.6,
  /** Version 3 de la sauvegarde : l'ancienne pression maximale équivaut à cette part de la nouvelle. */
  older: 0.75,
  /** Effets : valeur à la pression nulle, puis à la pression entière. */
  effects: {
    /** Vitesse de montée de l'alerte (facteur) et adresse des équipages (ajoutée à celle du contrat, sans dépasser `skillMax`). */
    ramp: [0.65, 2.5],
    skill: [-0.14, 0.2],
    /** Unités envoyées en plus à chaque niveau d'alerte, et poursuivants directs en plus. */
    units: [0, 3],
    chasers: [0, 1],
    /** Couple des moteurs et adhérence des pneus des voitures de police (facteurs) : à fond, elles suivent les plus rapides. */
    power: [1, 1.95],
    grip: [1, 1.2],
    /** Portée de vue (facteur). */
    sight: [1, 1.15],
    /** Temps à passer hors de vue pour semer la police, et vitesse à laquelle la zone de recherche grandit (facteurs). */
    hidden: [0.8, 1.85],
    growth: [0.85, 2],
    /** Durée d'une arrestation, répit entre deux barrages et entre deux contacts coordonnés (facteurs). */
    arrest: [1.3, 0.55],
    blocks: [1.3, 0.35],
    rams: [1.3, 0.5],
    /** Patrouilles ordinaires autour du joueur. */
    patrols: [1.5, 6],
  },
  skillMax: 1.06,
  /** À partir de cette pression, barrages et contacts coordonnés commencent dès l'alerte 2. */
  toughAt: 0.6,
  /** Seuils des mots qui la décrivent au joueur : calme, normale, tendue, maximale. */
  words: [0.25, 0.55, 0.8],
} as const;
