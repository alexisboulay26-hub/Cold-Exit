/** Options du joueur, enregistrées avec la partie. */
import { KEY_BINDINGS, type KeyMap } from './input';
import type { QualitySetting } from './quality';

export type KeyLayout = 'azerty' | 'qwerty' | 'qwertz';

export type TouchSteering = 'wheel' | 'arrows';

export interface Options {
  quality: QualitySetting;
  /** Volumes, de 0 à 1. */
  music: number;
  effects: number;
  sirens: number;
  /** `auto` : langue et clavier devinés. Une langue `auto` n'a pas encore été choisie : le jeu la demande en s'ouvrant. */
  language: 'auto' | 'fr' | 'en';
  keyboard: 'auto' | KeyLayout;
  /** Touches choisies par le joueur. */
  keys: KeyMap;
  units: 'kmh' | 'mph';
  /** Direction au doigt : volant progressif, ou deux flèches. */
  touchSteering: TouchSteering;
  /** Sensibilité de la direction (1 : normale). */
  sensitivity: number;
  abs: boolean;
  tcs: boolean;
  countersteer: boolean;
  shake: boolean;
  calmFlashes: boolean;
  /** Compteur d'images par seconde. */
  showFps: boolean;
}

export const DEFAULT_OPTIONS: Options = {
  quality: 'auto',
  music: 0.7,
  effects: 0.85,
  sirens: 0.7,
  language: 'auto',
  keyboard: 'auto',
  keys: KEY_BINDINGS,
  units: 'kmh',
  touchSteering: 'wheel',
  sensitivity: 1,
  abs: true,
  tcs: true,
  countersteer: true,
  shake: true,
  calmFlashes: false,
  showFps: false,
};

/** Pas des curseurs de volume. */
export const VOLUME_STEP = 0.05;
export const SENSITIVITY = { min: 0.6, max: 1.6, step: 0.1 } as const;
