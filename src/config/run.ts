/** Déroulé d'une fuite : attente, départ, planque. */
export const RUN = {
  wait: {
    /** Coup d'accélérateur au bon moment : tolérances autour du signal (s). */
    perfect: 0.16,
    good: 0.42,
    /** Repère visuel : durée du compte à rebours affiché (s). */
    cue: 2.2,
    /** Couple supplémentaire et durée (s) du départ réussi. */
    boostPerfect: 1.3,
    boostGood: 1.15,
    boostTime: 2.6,
    /** Appui qui compte comme un coup d'accélérateur, et avance maximale prise en compte (part de `good`). */
    press: 0.5,
    tooEarly: 2.4,
  },
  hideout: {
    /** Distance où la porte s'ouvre pour un joueur qui n'est pas poursuivi (m). */
    open: 46,
    /** Distance où une planque prévient qu'elle refuse un joueur poursuivi (m). */
    refuse: 34,
    /** Zone d'arrivée devant la porte : demi-largeur et profondeur côté rue (m), vitesse maximale (m/s). */
    side: 3.5,
    front: 3.3,
    speed: 9,
    /** Entrée automatique après la victoire (m/s). */
    parkSpeed: 5,
    /** La porte ne se referme jamais sur la voiture (m). */
    clear: 8,
    /** Fermeture une fois l'arrière passé de cette marge (m), puis arrêt à cette part de la profondeur. */
    closeBehind: 0.4,
    stopAt: 0.5,
    /** Temps entre deux rappels du refus (s). */
    remind: 6,
  },
  /** Aucune voiture garée dans ce rayon autour du départ (m) : l'équipe doit pouvoir monter. */
  startClear: 7.5,
  /** Moteur mort et voiture arrêtée depuis ce temps (s) : la fuite est perdue. */
  deadStop: 2.5,
  /** Sous cette vitesse (m/s), une voiture en panne est arrêtée ; après une arrestation, le frein à main est tiré. */
  deadSpeed: 0.6,
  lostSpeed: 0.8,
  /** Mise en place : pas de physique avant le départ, pour poser la voiture sur ses roues. */
  settleSteps: 30,
  /** Rue courante du joueur : période (s) ; elle compte dans l'itinéraire une fois engagée, à cette distance des bouts (m) ou cette part. */
  roadEvery: 0.1,
  roadInside: 10,
  roadShare: 0.3,
  /** Trajet enregistré : période (s) et nombre maximal de points. */
  traceEvery: 0.5,
  tracePoints: 2400,
  /** Atouts. */
  fakeAlertDelay: 20,
  /** Voiture relais : distance (m), vitesse maximale (m/s), temps hors de vue exigé, durée de l'échange et rappel (s). */
  relay: { reach: 4.4, speed: 2.2, unseenFor: 2, time: 1.3, remind: 5 },
  gateCloseBehind: 16,
} as const;
