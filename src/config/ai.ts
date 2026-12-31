/** Conduite des véhicules pilotés par l'ordinateur : police, circulation, pilote d'essai. */
export const DRIVER = {
  /** Vitesse demandée quand rien ne la limite (m/s). */
  flatOut: 60,

  /** Points du trajet : écart (m), nombre maximal, longueur calculée d'avance (m). */
  pathStep: 5,
  pathPoints: 384,
  pathLength: 900,

  /** Virages : part de l'adhérence utilisée, freinage prévu (m/s²), vitesse minimale dans un angle. */
  cornerGrip: 0.86,
  /** Dans une ruelle, on entre plus doucement : demi-largeur sous laquelle on réduit, et part gardée. */
  narrowHalf: 2.7,
  narrowGrip: 0.62,
  braking: 6.4,
  minCornerSpeed: 4.2,
  /** Marge entre la carrosserie et le bord de la rue (m), et marge minimale dans une ruelle. */
  sideMargin: 1.35,
  narrowMargin: 0.55,
  /** Vitesse maximale selon la demi-largeur de la rue : [demi-largeur, m/s]. */
  widthSpeed: [
    [1.9, 13],
    [2.6, 17],
    [3.4, 23],
    [5.2, 36],
    [7.2, 58],
  ] as readonly (readonly [number, number])[],
  /** Vitesse maximale sur les raccourcis à risque. */
  riskSpeed: { stairs: 10, pillars: 15, crates: 15, stalls: 14, containers: 15, pumps: 11, dirt: 17, gravel: 16, planks: 24, narrow: 13, gate: 12, arch: 13 },

  /** Poursuite d'un point : distance de visée = base + vitesse × temps, bornée (m). */
  aimBase: 3.6,
  aimTime: 0.44,
  aimMin: 5,
  aimMax: 24,
  /** Anticipation du plan de vitesse (s). */
  speedLead: 0.22,
  /** Position sur le trajet : points examinés devant, et avance exigée pour sauter plus loin (m). */
  projectAhead: 14,
  projectBias: 0.4,
  /** Place supposée de chaque côté quand on vise un point hors des rues (m). */
  directRoom: 3,
  /** Écart de vitesse qui met pleins gaz ou plein frein (m/s). */
  throttleBand: 1.6,
  brakeBand: 3.2,

  /** Évitement des autres véhicules : horizon (s), portée (m), marge latérale (m). */
  avoidTime: 2.1,
  avoidRange: 46,
  avoidMargin: 0.55,
  avoidRate: 5.5,
  /** Vitesse d'approche supposée au moins (m/s), écart (m) toujours pris au sérieux, prévision latérale (s), urgence maximale (s). */
  avoidClosing: 0.5,
  avoidNear: 3,
  avoidAhead: 1.2,
  avoidUrgent: 0.2,
  /** Pas la place de doubler : écart gardé derrière (m), et rattrapage par mètre (1/s). */
  tail: { closing: 0.3, gap: 2.5, gain: 0.9 },
  /** Écart de hauteur au-delà duquel un véhicule est sur un autre niveau (m). */
  sameLevel: 3,
  /** Rayons d'évitement du décor : angles (degrés) et portée (m) par m/s. */
  whiskers: [0, 14, -14, 34, -34],
  whiskerTime: 0.75,
  whiskerMin: 5,
  /** Hauteur des rayons (m), part du virage voulu qu'ils suivent et borne (rad), poids des rayons serrés puis larges, correction maximale (rad). */
  whiskerHeight: 0.55,
  whiskerTurn: 0.6,
  whiskerWide: 20,
  whiskerPull: [0.55, 0.32],
  whiskerMax: 0.9,

  /** Déblocage : vitesse considérée comme bloquée, délai, durée de recul (s). */
  stuckSpeed: 0.8,
  stuckTime: 1.1,
  reverseTime: 1.35,
  /** Vitesse demandée qui compte comme une vraie envie d'avancer, vitesse et distance qui prouvent qu'il est dégagé (m/s, m). */
  stuckWish: 1.5,
  freeSpeed: 3,
  freeAfter: 12,
  /** Chaque blocage de suite allonge le recul de cette part, jusqu'à ce nombre ; un recul sur trois braque de l'autre côté. */
  reverseMore: { share: 0.35, most: 3, swap: 3 },
  /** En reculant : vitesse où l'on relâche (m/s), frein avant et après, durée minimale (s), arrêt contre un mur (m/s), cap retrouvé (rad). */
  reverse: { fast: 4, brake: [0.8, 0.2], least: 0.55, wall: 0.3, done: 1.1 },
  /** S'arrêter : retour du volant par pas, vitesses où l'on tire le frein à main et où l'on lâche la pédale (m/s). */
  halt: { steer: 0.9, handbrake: 1.5, brake: 0.7 },
  /** Loin de la ligne : écart (m), vitesses permises (m/s), et écart où la plus basse s'applique (m). */
  rejoin: { from: 2.5, speed: [16, 8], over: 6 },
  /** Bord de la rue : à moins de cette distance (m), on tâte le décor. */
  edgeCare: 0.6,
  /** Demi-tour : écart de cap (rad) où il commence, vitesse, place libre devant qui déclenche le recul (m). */
  turnAngle: 1.75,
  turnSpeed: 5,
  turnRoom: 2.2,
  turnBackTime: 1.6,
  /** Place libre devant (m) traduite en vitesse (1/s), et vitesse minimale (m/s) : en demi-tour, puis sinon. */
  crawl: { turning: [0.8, 1.6], normal: [1.15, 2.5] },
  /** Volant : visée minimale (m), écart de cap pris en compte au plus (rad), adhérence supposée sous la pluie, angle en plus à haute vitesse. */
  steer: { nearest: 3, most: 1.5, wetGrip: 0.7, drift: 0.0022 },
  /** Pédales : filet de gaz, excès de vitesse toléré avant de freiner, vitesse sous laquelle on ne freine plus, allure qui ne vaut pas de gaz (m/s). */
  pedal: { idle: 0.12, coast: 0.4, rolling: 0.5, wish: 0.3 },
  /**
   * Demi-tour au frein à main : écart de cap, vitesses d'entrée (m/s), durée maximale (s), rotation où l'on
   * relâche (rad), place à côté (m), rue assez large (demi-largeur, m), volant en sortie, direction et portée
   * du regard (rad, m), retour du volant au freinage, vitesse et durée où l'on abandonne.
   */
  spin: { angle: 2.1, minSpeed: 7.5, maxSpeed: 14.5, time: 2.6, release: 1.75, done: 0.75, room: 7, wide: 4, straighten: 0.35, side: 0.8, beyond: 2, look: 0.8, slow: 1.6, least: 0.4 },
  /** Hors du trajet : distance qui demande un nouveau trajet (m). */
  lostDistance: 11,
} as const;
