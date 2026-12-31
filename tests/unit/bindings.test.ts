import { describe, expect, it } from 'vitest';
import { FIXED_KEY, KEY_ACTIONS, KEY_BINDINGS, type KeyMap } from '../../src/config/input';
import { actionOf, canBind, readKeys, rebind } from '../../src/input/bindings';
import { setLanguage } from '../../src/ui/i18n';
import { keyLabel } from '../../src/ui/keyLabels';

const all = (k: KeyMap): string[] => KEY_ACTIONS.flatMap((a) => [...k[a]]);

describe('touches modifiables', () => {
  it('une touche libre remplace l’ancienne, ou s’ajoute dans la case vide', () => {
    const a = rebind(KEY_BINDINGS, 'handbrake', 0, 'KeyB')!;
    expect(a.from).toBeNull();
    expect(a.keys.handbrake).toEqual(['KeyB']);
    const b = rebind(a.keys, 'handbrake', 1, 'Space')!;
    expect(b.keys.handbrake).toEqual(['KeyB', 'Space']);
    // Les touches d'origine ne changent jamais.
    expect(KEY_BINDINGS.handbrake).toEqual(['Space']);
  });

  it('une touche déjà prise change de place avec l’ancienne', () => {
    const r = rebind(KEY_BINDINGS, 'throttle', 0, 'KeyL')!;
    expect(r.from).toBe('lights');
    expect(r.keys.throttle).toEqual(['KeyL', 'ArrowUp']);
    expect(r.keys.lights).toEqual(['KeyW']);
    // Prise dans une case vide : l'autre action la perd si elle en a une seconde, sinon rien ne change.
    expect(rebind(KEY_BINDINGS, 'handbrake', 1, 'KeyL')).toBeNull();
    const taken = rebind(KEY_BINDINGS, 'handbrake', 1, 'ArrowUp')!;
    expect(taken.keys.handbrake).toEqual(['Space', 'ArrowUp']);
    expect(taken.keys.throttle).toEqual(['KeyW']);
  });

  it('Échap reste la pause, et les menus gardent leurs touches', () => {
    expect(rebind(KEY_BINDINGS, 'pause', 0, 'KeyO')).toBeNull();
    expect(rebind(KEY_BINDINGS, 'throttle', 0, FIXED_KEY)).toBeNull();
    for (const code of ['Enter', 'Tab', 'ControlLeft', 'AltLeft', 'MetaLeft', 'F5', 'F11', 'ContextMenu', 'CapsLock']) expect(canBind('throttle', code), code).toBe(false);
    expect(canBind('pause', 'ArrowUp')).toBe(false);
    // P contre une flèche : la pause n'accepte pas la flèche, elle garde Échap seule.
    const r = rebind(KEY_BINDINGS, 'throttle', 1, 'KeyP')!;
    expect(r.keys.throttle).toEqual(['KeyW', 'KeyP']);
    expect(r.keys.pause).toEqual([FIXED_KEY]);
  });

  it('mille changements au hasard : jamais d’action sans touche ni de touche partagée', () => {
    const codes = ['KeyA', 'KeyB', 'KeyL', 'KeyP', 'KeyF', 'Space', 'ArrowUp', 'ArrowLeft', 'Digit4', 'Numpad8', 'ShiftLeft', 'Comma'];
    let keys: KeyMap = KEY_BINDINGS;
    let n = 7;
    const next = (max: number): number => (n = (n * 16807) % 2147483647) % max;
    for (let i = 0; i < 1000; i++) {
      const action = KEY_ACTIONS[next(KEY_ACTIONS.length)];
      const slot = Math.min(next(2), keys[action].length);
      keys = rebind(keys, action, slot, codes[next(codes.length)])?.keys ?? keys;
      for (const a of KEY_ACTIONS) expect(keys[a].length).toBeGreaterThan(0);
      expect(new Set(all(keys)).size).toBe(all(keys).length);
      expect(actionOf(keys, FIXED_KEY)).toBe('pause');
    }
    expect(readKeys(JSON.parse(JSON.stringify(keys)))).toEqual(keys);
  });

  it('des touches enregistrées abîmées redonnent celles d’origine', () => {
    for (const bad of [null, 4, {}, { ...KEY_BINDINGS, left: [] }, { ...KEY_BINDINGS, left: ['KeyW'] }, { ...KEY_BINDINGS, left: ['Enter'] }, { ...KEY_BINDINGS, pause: ['KeyP'] }, { ...KEY_BINDINGS, left: ['KeyA', 'KeyB', 'KeyE'] }]) {
      expect(readKeys(bad)).toBe(KEY_BINDINGS);
    }
  });

  it('chaque touche a un nom, celui qui est imprimé dessus', () => {
    setLanguage('fr');
    expect(keyLabel('Semicolon', 'azerty')).toBe('M');
    expect(keyLabel('Semicolon', 'qwertz')).toBe('Ö');
    expect(keyLabel('Numpad8', 'azerty')).toBe('Num 8');
    expect(keyLabel('ShiftLeft', 'azerty')).toBe('Maj gauche');
    expect(keyLabel('Digit4', 'qwerty')).toBe('4');
    setLanguage('en');
    expect(keyLabel('ShiftLeft', 'qwerty')).toBe('Left Shift');
  });
});
