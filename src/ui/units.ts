import type { Options } from '../config/options';
import { formatNumber, t } from './i18n';

const MPH = 2.236936;

let units: Options['units'] = 'kmh';

/** Unité de vitesse choisie par le joueur, commune à toute l'interface. */
export const setUnits = (u: Options['units']): void => {
  units = u;
};
/** Vitesse dans l'unité du joueur, sans son nom. `v` en m/s. */
export const speedValue = (v: number): number => Math.round(v * (units === 'kmh' ? 3.6 : MPH));
export const speedUnit = (): string => t(units === 'kmh' ? 'hud.kmh' : 'hud.mph');
export const speedText = (v: number): string => t(units === 'kmh' ? 'unit.kmh' : 'unit.mph', { n: formatNumber(speedValue(v)) });

/** Distance lisible : « 850 m » ou « 1,4 km ». */
export const distanceText = (m: number): string => (m < 995 ? t('unit.m', { n: Math.round(m / 10) * 10 }) : t('unit.km', { n: formatNumber(m / 1000, 1) }));
