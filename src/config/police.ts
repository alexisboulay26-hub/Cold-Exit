/** Police : ce qu'elle perçoit, comment elle s'organise, comment on lui échappe. */
export const PERCEPTION = {
  /** Portée de vue (m) et demi-angle du cône (degrés) : cône de 120° au total. */
  range: 90,
  halfCone: 60,
  /** À moins de cette distance (m), vue dans toutes les directions. */
  close: 15,
  /**
   * Le conducteur tourne la tête : vers le dernier contact, ou d'un côté puis de l'autre aux carrefours.
   * Le cône garde ses 120°, seul son axe bouge, d'au plus cet angle (degrés).
   */
  headTurn: 50,
  crossingLook: 17,
  /** Facteurs multiplicatifs. */
  night: 0.75,
  rain: 0.8,
  lightsOff: 0.7,
  /** Fausses plaques : portée réduite pendant la recherche. */
  falsePlates: 0.75,
  /** Hauteur des yeux et des points visés sur la voiture (m). */
  eye: 1.25,
  target: 1.05,
  /** Témoin sur les lieux du braquage : délai de son appel (s) et distance où il voit encore la voiture (m). */
  witnessDelay: 2.8,
  witnessRange: 110,
  /**
   * Ensuite, tant qu'aucune unité n'a repéré le joueur, des riverains signalent une voiture qui file :
   * vitesse remarquée (m/s), délai entre deux appels (s), fin des appels après l'alarme (s). Chaque appel
   * envoie une patrouille à sa rencontre.
   */
  callSpeed: 15,
  callEvery: 7,
  callUntil: 75,
  /** Bruit d'un choc violent : portée d'écoute (m) et impulsion minimale (N·s). */
  hearing: 65,
  loudImpulse: 6500,
} as const;

export const ALERT = {
  /** Unités actives aux niveaux 1, 2 et 3. */
  units: [2, 4, 6],
  /** Voitures de police engagées au plus, renforts compris. */
  most: 8,
  /** Poursuite cumulée qui fait passer aux niveaux 2 et 3 (s). */
  level2After: 45,
  level3After: 110,
  /** Choc avec une voiture de police compté comme violent (N·s). */
  violentImpulse: 8000,
  /** Coupure de vue tolérée avant de passer en recherche (s). */
  grace: 1.4,
} as const;

export const SEARCH = {
  startRadius: 80,
  growth: 4,
  maxRadius: 260,
  /** Hors de vue pendant cette durée ET hors de la zone : la police est semée. */
  hiddenTime: 12,
  /** Tant qu'aucune unité n'a vu la voiture, le quartier reste fouillé au moins cette durée après l'alarme (s). */
  firstFor: 40,
  /** Sans contact pendant cette durée, la recherche s'arrête même dans la zone. */
  giveUpAfter: 45,
  /** Juste après la perte de vue, le poursuivant continue sur le trajet le plus probable (s). */
  hotTime: 6.5,
  /** Vitesse de fouille (m/s) : d'abord en trombe, puis lente ; durée de la première phase (s). */
  rushSpeed: 24,
  rushTime: 11,
  speed: 15,
  /** Délai avant de revisiter un carrefour (s). */
  revisit: 25,
} as const;

export const ARREST = {
  /** Vitesse maximale du joueur (m/s) : 5 km/h. */
  maxSpeed: 5 / 3.6,
  /** Distance entre le joueur et la carrosserie d'une unité (m). */
  range: 6,
  /** Durée de remplissage avec au moins deux unités, puis avec une seule (s). */
  timeMany: 3,
  timeOne: 5,
  /** Durée pour vider une jauge pleine (s). */
  release: 2,
} as const;

export const MEMORY = {
  gain: 0.25,
  max: 1,
  decay: 0.7,
  /** Segments affichés dans le résultat. */
  shown: 3,
  /** Part maximale des patrouilles initiales placées grâce à la mémoire. */
  patrolShare: 0.5,
  /** Sous cette valeur moyenne, un itinéraire est « peu mémorisé » (bonus). */
  freshBelow: 0.25,
} as const;

export const ROADBLOCK = {
  weightRoute: 0.5,
  weightMemory: 0.35,
  weightRandom: 0.15,
  /** Distances au joueur (m). */
  min: 150,
  max: 430,
  /** Passage libre laissé d'un côté (m). */
  gap: 3.9,
  /** Longueur de la herse (m) : jamais devant le passage libre. */
  spikeMax: 4.6,
  /** Préparation avant la mise en place (s) : le scanner la révèle, la radio l'annonce ensuite. */
  prepare: 5,
  /** Espacement minimal entre deux barrages dans le temps (s), et durée de vie d'un barrage inutile (s). */
  cooldown: 24,
  life: 38,
  /** Rues acceptées : demi-largeur minimale (m). */
  minHalf: 5,
  /** Le joueur l'a dépassé ou contourné au-delà de cette distance (m). */
  leaveBehind: 60,
  /** Perte d'adhérence d'un pneu crevé (reste). */
  flatTire: 0.12,
} as const;

export const SPAWN = {
  /** Aucune unité n'apparaît plus près que cela du joueur, ni dans son champ de vision (m). */
  minDistance: 120,
  /** Distances visées pour les renforts et les patrouilles initiales (m). */
  reinforceMin: 140,
  reinforceMax: 320,
  patrolMin: 130,
  patrolMax: 270,
  /** Poids de l'écart angulaire entre deux patrouilles initiales, face au score des rues. */
  spread: 0.55,
  /** Une unité inutile, loin et hors de vue depuis ce temps (s), est remplacée par une autre mieux placée. */
  staleDistance: 230,
  staleTime: 7,
  /** Coordonnée hors de la ville où attendent les voitures qui ne servent pas (m). */
  depot: 2000,
  /**
   * Ce que voit le joueur : hauteur et recul de la caméra, hauteur du regard depuis le siège, hauteur
   * du toit d'une voiture de police (m).
   */
  eye: 2.9,
  eyeBack: 5.6,
  eyeSeat: 1.5,
  roof: 1.35,
} as const;

export const TACTICS = {
  /** Adresse au volant selon le niveau d'alerte (part des limites d'adhérence utilisées). */
  skill: [0.9, 0.94, 0.97],
  /**
   * Contrats plus faciles (adresse sous 1) : par point d'adresse en moins, les poursuivants laissent plus de
   * distance et insistent moins longtemps après avoir perdu la voiture de vue.
   */
  easyGap: 4,
  easyQuit: 2.2,
  /**
   * Longue poursuite : passé ce temps cumulé (s), les équipages se lassent peu à peu et perdent cette part
   * d'adresse. Une fuite ne s'éternise pas, et tenir bon finit par payer.
   */
  tired: { from: 150, full: 390, loss: 0.4 },
  /** Même mesure en patrouille et en fouille. */
  calmSkill: 0.72,
  /** Vitesse de croisière en patrouille, d'approche d'une alerte (m/s). */
  patrolSpeed: 11.5,
  alertSpeed: 27,
  /** Distance laissée derrière le joueur tant que le contact n'est pas ordonné (m), par niveau. */
  followGap: [11, 7.5, 3.5],
  /** Avantage de vitesse sur le joueur quand l'unité est proche, puis loin (m/s). */
  closeMargin: 2.6,
  farMargin: 13,
  farDistance: 70,
  /** Vitesse du joueur sous laquelle les unités l'encerclent pour l'arrêter (m/s). */
  boxSpeed: 4,
  boxRange: 26,
  /**
   * Places autour du joueur arrêté, dans son repère (gauche, avant) en mètres. Au niveau 1, les voitures
   * restent derrière lui en laissant de quoi reculer entre elles ; ensuite elles bloquent chaque issue.
   */
  loosePlaces: [[3.7, -6.7], [-3.7, -6.7], [5.2, -3.4], [-5.2, -3.4]],
  looseStop: 6.4,
  tightStop: 3.4,
  tightPlaces: [[0, -5.4], [0, 5.6], [2.9, 0.4], [-2.9, 0.4], [3.4, -4.6], [-3.4, -4.6]],
  /** Poursuivants directs selon le niveau : les autres coupent la route. */
  chasers: [2, 2, 2],
  /** Conduite directe vers le joueur, sans passer par les rues, sous cette distance (m). */
  directRange: 24,
  /** Avance d'un intercepteur sur l'arrivée estimée du joueur (s). */
  interceptLead: 1.5,
  /** Horizon de la prédiction de trajet (m), et probabilité minimale suivie. */
  horizon: 620,
  minProbability: 0.03,
  /** Entre deux ordres du dispatch, et entre deux calculs de trajet d'une unité (s). */
  orderEvery: 0.5,
  routeEvery: 0.7,
  /**
   * Couper la route : une unité qui voit le joueur arriver se place devant lui. Portée (m), vitesse
   * selon le niveau (m/s), et anticipation maximale (s).
   */
  cutRange: 58,
  cutSpeed: [0, 9, 15],
  cutLead: 1.7,
  /** Part de la vitesse connue utilisée pour estimer où est le joueur hors de vue, et durée utile (s). */
  drift: 0.8,
  driftTime: 11,
  /** Contact coordonné : distance où l'unité vise le flanc arrière (m), et répit entre deux (s). */
  ramRange: 14,
  ramCooldown: 6,
  /** Vitesse du joueur (m/s) sous laquelle on l'encercle au lieu de le pousser : un coup de pare-chocs le ferait repartir. */
  ramSpeed: 9,
} as const;

export const POLICE_THINK = {
  /** L'IA pense à 10 Hz, à tour de rôle : une unité tous les quelques pas. */
  slices: 6,
  /** Sous cette distance du joueur (m), la direction est calculée à 60 Hz ; au-delà, à 20 Hz. */
  nearSteering: 150,
  farEvery: 3,
} as const;

/** Une unité au volant : poursuite, encerclement, trajets. */
export const UNIT = {
  /** Vitesse demandée quand rien ne la limite (m/s). */
  flatOut: 60,
  /** Écart de hauteur au-delà duquel deux voitures ne sont pas au même niveau : pont, tunnel (m). */
  sameLevel: 3,
  /**
   * Joueur qui arrive de face : vitesse minimale (m/s), alignement minimal (cosinus), vitesse de l'unité
   * supposée (m/s) et anticipation minimale (s) pour se mettre en travers.
   */
  coming: { speed: 5, aligned: 0.55, approach: 7, lead: 0.35 },
  /** Encerclement : anticipation (s), distance où la place est prise (m), vitesse par mètre restant (1/s) et bornes (m/s). */
  box: { lead: 0.4, done: 1.3, gain: 1.1, slowest: 2.2, fastest: 9 },
  /** Suivi : écart où elle commence à rattraper franchement (m), freinage par mètre trop près (1/s), vitesse minimale d'approche (m/s). */
  follow: { from: 18, brake: 1.4, creep: 7 },
  /** Contact visuel : anticipation maximale (s), vitesse supposée au moins (m/s), point visé derrière le joueur, de côté puis en long (m). */
  aim: { lead: 0.7, speed: 8, side: 1.9, back: -2.4 },
  /** Contact coordonné : durée (s), surplus de vitesse (m/s), point visé sur l'aile arrière, de côté puis en long (m). */
  ram: { time: 1.15, extra: 5.5, side: 0.75, back: -1.6 },
  /** Place dans la rue, vers la droite (m) : en quinconce pendant une poursuite, sur sa voie sinon. */
  lane: { pursuit: [0.6, -0.6], calm: 1.7 },
  /**
   * Trajets : but déplacé d'assez loin pour en changer (m), délai avant ce changement et rythme hors
   * poursuite (s), but atteint (m), prix d'un demi-tour en poursuite puis au calme (m), part gardée de la
   * réticence à prendre une petite rue en poursuite.
   */
  route: { moved: 14, soon: 0.12, calmEvery: 2.4, arrived: 9, turnBack: [45, 90], reluctance: 0.35 },
  /** Vitesse où le sens de marche compte pour choisir un trajet (m/s). */
  rolling: 2,
  /** Durée du retour au calme avant de patrouiller (s). */
  returnFor: 9,
} as const;

/** Le dispatch : où envoyer chaque unité. Distances en mètres, temps en secondes, notes sans unité. */
export const DISPATCH = {
  /** Vitesse au-delà de laquelle le sens de marche du joueur se lit sur son mouvement (m/s). */
  moving: 1.5,
  /** Planque surveillée : places essayées le long de la rue, et marge aux carrefours. */
  watch: { places: [30, -30, 24, -24, 38, -38], edge: 6 },
  /** Vitesse d'une unité qui entre en scène (m/s). */
  arrivalSpeed: 8,
  /** Une rue est mémorisée une fois engagée : distance aux deux bouts, ou part de sa longueur, et marge de côté. */
  learn: { inside: 10, share: 0.3, side: 1 },
  /** Un poursuivant garde son rôle tant qu'un autre n'est pas plus près d'autant. */
  chaserBias: 18,
  /** Point visé par chaque poursuivant : avance (s de trajet du joueur), puis mètres en plus. */
  chase: { time: [1.4, 2.2, 3], extra: [0, 9, 18] },
  /** Unité sans carrefour utile : avance de base, puis par rang. */
  spare: { from: 60, step: 25 },
  /** Couper la route : chances de passage pour garder puis choisir un carrefour, distance minimale, vitesses supposées (m/s), détour, marge (s). */
  intercept: { keep: 0.04, choose: 0.02, min: 70, player: 12, unit: 21, detour: 1.25, slack: 3 },
  /**
   * Fermer une rue parallèle : portée en avant, bande latérale, place idéale, tolérance autour d'elle,
   * poids de l'éloignement de l'unité ; ensuite, distance et recul où la place reste utile.
   */
  block: { moving: 2, arms: 3, ahead: 260, side: [45, 190], ideal: [90, 85], spread: [220, 160], reach: 420, base: 1.2, crossing: 0.15, keep: 240, passed: -20 },
  /** Fouille : arrivée sur le lieu signalé, vitesse supposée au moins (m/s), avance de base et par rang, carrefour fouillé. */
  search: { arrived: 24, pace: 8, ahead: 30, step: 80, done: 14 },
  /** Note d'un carrefour à fouiller : chaque poids s'ajoute. `window` : tolérance sur l'heure de passage (s). */
  searchScore: { pace: 10, min: 16, detour: 1.2, unit: 20, window: 7, likely: 0.05, route: 1.6, timing: 0.7, reach: 260, seen: -1.5, crossing: 0.12, memory: 0.4, chance: 0.12 },
  /** Patrouille : distance du prochain carrefour, poids de la mémoire. */
  patrol: { min: 60, max: 330, memory: 0.6 },
  /** Entrée en scène : écart entre unités, rue assez longue, place dans la rue (part), essais, place à droite et marge au bord, notes. */
  entry: { apart: 14, length: 24, from: 0.35, span: 0.3, tries: 24, side: 1.7, edge: 1.4, likely: 0.05, route: 0.6, chance: 0.5, memory: 0.2 },
  /** Ordres attendus avant d'amener les dernières voitures autrement qu'en barrage. */
  waitForBlock: 5,
  /** Unité à remplacer : blocages de suite, et tolérance de distance en plus pendant une fouille. */
  replace: { jams: 3, search: 60 },
  /** Barrage : joueur passé de cette distance, sans être déjà loin ; nouvelle tentative (s) ; rue, essais, recul vérifié, parking vidé. */
  roadblock: { past: 6, within: 200, changed: 2, failed: 1, likely: 0.02, length: 56, tries: 14, setback: 8, clear: 7 },
} as const;

/** Trajet probable d'un fuyard : ce que le dispatch croit, rue par rue. */
export const PREDICTION = {
  /** Attrait de chaque type de rue, à largeur et vitesse égales. */
  appeal: { boulevard: 1.35, bridge: 1.3, street: 1, trench: 1.05, tunnel: 1.1, lane: 0.8, old: 0.65, alley: 0.35, path: 0.4 },
  /** Chance qu'il continue dans le même sens. */
  forward: 0.92,
  /** Attrait selon le virage à prendre : [cosinus minimal, attrait], puis presque en arrière. */
  turns: [[0.85, 1], [0.3, 0.72], [-0.4, 0.5]],
  back: 0.12,
  /** Rues suivies au plus pour avancer un point sur ce trajet. */
  steps: 8,
} as const;
