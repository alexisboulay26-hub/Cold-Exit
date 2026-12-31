import { afterEach, describe, expect, it } from 'vitest';
import { formatMoney, formatTime, setLanguage, t } from '../../src/ui/i18n';
import { actionLabel, keyLabel, keysOf, layoutFor } from '../../src/ui/keyLabels';
import { en } from '../../src/ui/lang/en';
import { fr } from '../../src/ui/lang/fr';
import { distanceText, setUnits, speedText, speedValue } from '../../src/ui/units';

afterEach(() => {
  setLanguage('en');
  setUnits('kmh');
});

describe('textes', () => {
  it('existent dans les deux langues, avec les mêmes valeurs à remplir', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(fr).sort());
    const holes = (s: string): string[] => [...new Set(s.match(/\{\w+\}/g) ?? [])].sort();
    for (const [key, text] of Object.entries(fr)) {
      const other = (en as Record<string, string>)[key];
      expect(text.trim(), key).not.toBe('');
      expect(other.trim(), key).not.toBe('');
      expect(holes(other), key).toEqual(holes(text));
    }
  });

  it('écrivent l’argent, le temps et les distances selon la langue', () => {
    setLanguage('fr');
    expect(formatMoney(2500).replace(/\s/g, ' ')).toBe('2 500 €');
    expect(distanceText(1430)).toBe('1,4 km');
    setLanguage('en');
    expect(formatMoney(2500)).toBe('€2,500');
    expect(formatMoney(-300)).toBe('−€300');
    expect(distanceText(1430)).toBe('1.4 km');
    expect(distanceText(848)).toBe('850 m');
    expect(formatTime(185)).toBe('3:05');
  });

  it('donnent la vitesse dans l’unité choisie', () => {
    expect(speedValue(27.78)).toBe(100);
    expect(speedText(27.78)).toBe('100 km/h');
    setUnits('mph');
    expect(speedText(27.78)).toBe('62 mph');
  });
});

describe('touches affichées', () => {
  it('suivent le clavier de la langue, ou celui des options', () => {
    expect(layoutFor('auto', 'fr')).toBe('azerty');
    expect(layoutFor('auto', 'en')).toBe('qwerty');
    expect(layoutFor('qwertz', 'fr')).toBe('qwertz');
  });

  it('montrent la lettre imprimée à la position physique', () => {
    expect(keyLabel('KeyW', 'azerty')).toBe('Z');
    expect(keyLabel('KeyA', 'azerty')).toBe('Q');
    expect(keyLabel('KeyW', 'qwerty')).toBe('W');
    expect(keyLabel('KeyY', 'qwertz')).toBe('Z');
    expect(keyLabel('ArrowLeft', 'qwerty')).toBe('←');
    setLanguage('fr');
    expect(actionLabel('handbrake', 'keyboard', 'azerty', false)).toBe(t('key.space'));
    expect(actionLabel('throttle', 'keyboard', 'azerty', false)).toBe('Z');
  });

  it('montrent le bouton de la manette, et rien quand la commande est à l’écran', () => {
    expect(actionLabel('throttle', 'gamepad', 'azerty', false)).toBe('RT');
    expect(actionLabel('throttle', 'gamepad', 'azerty', true)).toBe('R2');
    expect(actionLabel('right', 'gamepad', 'azerty', false)).toBeNull();
    expect(actionLabel('throttle', 'touch', 'azerty', false)).toBeNull();
    expect(keysOf('throttle', 'keyboard', 'azerty', false)).toEqual(['Z', '↑']);
  });
});
