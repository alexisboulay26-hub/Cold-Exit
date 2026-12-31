/** Première fuite : une seule aide à la fois, dans l'ordre. Durées en secondes, vitesses en m/s. */
export const TUTORIAL = {
  /** L'aide « accélère » apparaît un peu avant le départ. */
  before: 1.5,
  throttle: { speed: 8 },
  steer: { from: 7, input: 0.4, time: 0.45, patience: 8 },
  handbrake: { from: 9.5, time: 0.18, patience: 10 },
  /** Aides liées à la police : durée totale d'affichage, au plus. */
  hide: { patience: 24 },
  leave: { patience: 16 },
  home: { patience: 16 },
  /** Silence entre deux aides. */
  gap: 0.6,
} as const;
