import type { RadioMessage } from '../ai/dispatch';
import { t, tAny } from './i18n';

/** Phrase de radio complète. Les précisions absentes laissent une phrase correcte. */
export function radioText(m: RadioMessage): string {
  return tAny(`radio.${m.code}`, { street: m.street, heading: m.heading ? t(`compass.${m.heading}`) : '' })
    .replace(/\s*,\s*(?=[.,!])/g, '')
    .replace(/\s+([.,])/g, '$1')
    .replace(/,\s*,/g, ',')
    .trim();
}
