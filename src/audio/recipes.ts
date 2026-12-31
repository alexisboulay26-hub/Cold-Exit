import { AUDIO, ENGINE_VOICES } from '../config/audio';
import type { PlayerCarId } from '../config/vehicles';
import type { Clip } from './dsp';
import { renderLayer, type Layer } from './music';
import * as wave from './waves';

const A = AUDIO;

/** Sons communs à toutes les fuites, calculés une seule fois. */
const RECIPES = {
  door: () => wave.door('portiere'),
  open: () => wave.squelch(0.09, 'canal-1'),
  close: () => wave.squelch(0.2, 'canal-2'),
  siren: () => wave.twoTone(A.siren.tones[0], A.siren.tones[1], A.siren.beat),
  roll: () => wave.rolling(5, 'roulement'),
  squeal: () => wave.squeal(3.2, 'pneus'),
  wind: () => wave.wind(7, 'vent'),
  light1: () => wave.crash(0.08, 'choc-1'),
  light2: () => wave.crash(0.2, 'choc-2'),
  medium1: () => wave.crash(0.45, 'choc-3'),
  medium2: () => wave.crash(0.6, 'choc-4'),
  heavy1: () => wave.crash(0.9, 'choc-5'),
  heavy2: () => wave.crash(1, 'choc-6'),
  scrape: () => wave.scraping(2.6, 'tole'),
  gravel: () => wave.gravel(3, 'gravier'),
  horn: () => wave.horn(),
  whoosh: () => wave.whoosh('air'),
  glass: () => wave.shatter('verre'),
  voice1: () => wave.babble(A.radio.max, 'radio-1'),
  voice2: () => wave.babble(A.radio.max, 'radio-2'),
  voice3: () => wave.babble(A.radio.max, 'radio-3'),
  rain: () => wave.rainfall(4.5, 'pluie'),
  roof: () => wave.roofRain(4, 'toit'),
  chaser: () => wave.engineLoop(ENGINE_VOICES.bastion, A.engine.anchors[3], true, 'poursuivant'),
  tunnel: () => wave.tunnelEcho(A.tunnel.seconds, 'tunnel'),
} as const satisfies Record<string, () => Clip>;

export type SoundName = keyof typeof RECIPES;

/** Du plus utile au moins urgent : un joueur pressé entend d'abord sa portière et son moteur. */
export const SOUND_NAMES = Object.keys(RECIPES) as SoundName[];

/** Ce que l'on demande à l'atelier : un son commun, une couche de musique, ou les boucles d'un moteur. */
export type Order = { sound: SoundName } | { music: Layer } | { car: PlayerCarId };

/** Pour un moteur, chaque régime donne deux boucles : gaz ouverts, puis gaz fermés. */
export function make(order: Order): Clip[] {
  if ('sound' in order) return [RECIPES[order.sound]()];
  if ('music' in order) return [renderLayer(order.music)];
  const voice = ENGINE_VOICES[order.car];
  return A.engine.anchors.flatMap((rpm) => [true, false].map((power) => wave.engineLoop(voice, rpm, power, order.car)));
}
