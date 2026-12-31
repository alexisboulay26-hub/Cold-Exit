import { ROADBLOCK } from '../config/police';

/** Intérêt d'un emplacement de barrage. Chaque terme est entre 0 et 1. */
export function roadblockScore(route: number, memory: number, random: number): number {
  return ROADBLOCK.weightRoute * route + ROADBLOCK.weightMemory * memory + ROADBLOCK.weightRandom * random;
}

export interface BlockCar {
  /** Écart au centre de la rue (m, positif vers la droite de l'arrivant) et avance le long de la rue. */
  d: number;
  s: number;
  /** Angle avec l'axe de la rue (rad). */
  angle: number;
}

export interface BlockLayout {
  cars: BlockCar[];
  /** Herse : intervalle latéral, devant les voitures. */
  spikes: { from: number; to: number; s: number };
  /** Passage libre : ni voiture, ni herse. */
  gap: { from: number; to: number };
}

/** Largeur couverte par une voiture en travers, selon son angle. */
export const footprint = (length: number, width: number, angle: number): number => Math.abs(Math.sin(angle)) * length + Math.abs(Math.cos(angle)) * width;

/**
 * Dispose un barrage sur une rue de demi-largeur `half` : deux voitures couvrent un côté, une herse
 * comble l'espace restant, et un passage reste toujours libre du côté `side` (1 : droite, -1 : gauche).
 */
export function layoutBlock(half: number, side: 1 | -1, length: number, width: number): BlockLayout {
  const gapFrom = half - ROADBLOCK.gap;
  const blocked = half + gapFrom;
  // Première voiture en travers contre le bord fermé, seconde en biais, un peu en retrait.
  const across = Math.PI / 2;
  const first = Math.min(blocked, footprint(length, width, across));
  const rest = blocked - first;
  // Angle qui remplit au mieux ce qui reste, sans déborder sur le passage.
  let angle = 0.3;
  for (let a = across; a > 0.3; a -= 0.04) {
    if (footprint(length, width, a) <= rest + first * 0.45) {
      angle = a;
      break;
    }
  }
  const second = footprint(length, width, angle);
  const d1 = -half + first / 2 + 0.05;
  const d2 = Math.min(gapFrom - second / 2 - 0.1, -half + first + second / 2);
  const covered = Math.max(d1 + first / 2, d2 + second / 2);
  const from = Math.max(-half, gapFrom - ROADBLOCK.spikeMax);
  return {
    cars: [
      { d: d1 * side, s: 0, angle: across * side },
      { d: d2 * side, s: 3.4, angle: angle * side },
    ],
    spikes: { from: Math.min(from * side, gapFrom * side), to: Math.max(from * side, gapFrom * side), s: covered > gapFrom ? -9 : -7 },
    gap: { from: Math.min(gapFrom * side, half * side), to: Math.max(gapFrom * side, half * side) },
  };
}

export interface Spikes {
  /** Extrémités de la bande au sol. */
  ax: number;
  az: number;
  bx: number;
  bz: number;
  y: number;
  edge: number;
}

/** Vrai si un point touche la bande de la herse. */
export function onSpikes(s: Spikes, x: number, z: number, halfWidth = 0.35): boolean {
  const dx = s.bx - s.ax;
  const dz = s.bz - s.az;
  const l2 = dx * dx + dz * dz;
  const t = ((x - s.ax) * dx + (z - s.az) * dz) / l2;
  if (t < 0 || t > 1) return false;
  return Math.hypot(x - s.ax - dx * t, z - s.az - dz * t) <= halfWidth;
}
