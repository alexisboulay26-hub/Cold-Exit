import { describe, expect, it } from 'vitest';
import { FIRST_JOKERS } from '../../src/config/assets';
import { stockLook } from '../../src/config/looks';
import { DEFAULT_OPTIONS } from '../../src/config/options';
import { XP } from '../../src/config/progression';
import { PRESSURE } from '../../src/config/pressure';
import { freshCondition } from '../../src/gameplay/damage';
import { claimLevel, hasPerk, levelOf, lookLevel, looksOf, rewardsAt, shelveLevels, zonesOf } from '../../src/gameplay/experience';
import { buyCar, buyUpgrade, newProgress, setLook, settleContract } from '../../src/gameplay/progress';
import { storyContract } from '../../src/gameplay/contracts';
import { formatSave, newSave, parseSave, SAVE, SaveStore, type Vault } from '../../src/save/save';
import { result } from '../helpers/results';

class FakeVault implements Vault {
  readonly map = new Map<string, string>();
  full = false;
  getItem(k: string): string | null {
    return this.map.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    if (this.full) throw new Error('QuotaExceededError');
    this.map.set(k, v);
  }
}

const played = () => {
  const d = newSave();
  const p = d.progress;
  settleContract(p, storyContract(0), result({ condition: { ...freshCondition(), engine: 0.7, zones: [0.4, 1, 0.8, 1] } }), 'miramar');
  settleContract(p, storyContract(1), result(), 'lavage');
  p.money = 60000;
  buyCar(p, 'pico');
  buyUpgrade(p, 'tires');
  p.memory = [[3, 0.25], [120, 0.7]];
  p.lessons = ['drive', 'prepare'];
  p.xp = 5000;
  shelveLevels(p);
  claimLevel(p, lookLevel('azur'));
  setLook(p, 'paint', 'azur');
  d.options.music = 0.2;
  d.options.units = 'mph';
  return d;
};

describe('sauvegarde', () => {
  it('se relit à l’identique', () => {
    const vault = new FakeVault();
    const store = new SaveStore(() => vault);
    expect(store.load().status).toBe('new');
    const d = played();
    expect(d.progress.pending.length).toBeGreaterThan(1);
    expect(d.progress.cars.pico?.look.paint).toBe('azur');
    expect(store.store(d)).toBe(true);
    const again = new SaveStore(() => vault).load();
    expect(again.status).toBe('loaded');
    expect(again.data).toEqual(d);
  });

  it('un texte abîmé donne une partie neuve, et l’original est gardé à part', () => {
    for (const text of ['', '{', 'null', '[]', '42', '"x"', '{"v":"2"}', '{"v":3}', '{"v":3,"progress":[]}', '{"v":4}', '{"v":4,"progress":[]}', '{"v":99,"progress":{}}', formatSave(played()).slice(0, -40)]) {
      const vault = new FakeVault();
      vault.map.set(SAVE.key, text);
      const store = new SaveStore(() => vault);
      const { data, status } = store.load();
      expect(status).toBe('broken');
      expect(data).toEqual(newSave());
      expect(vault.map.get(SAVE.broken)).toBe(text);
    }
  });

  it('des valeurs aberrantes sont remplacées une par une, sans perdre le reste', () => {
    const d = JSON.parse(formatSave(played()));
    d.progress.money = -500;
    d.progress.story = 88;
    d.progress.car = 'soucoupe';
    d.progress.cars.pico.upgrades = { tires: 9, engine: 'trois' };
    d.progress.cars.marlo.condition = { zones: [NaN, 5, -1], engine: null, tires: 'x', lights: [0, false], pull: 9 };
    d.progress.cars.bastion = 'offerte';
    d.progress.hideouts = ['miramar', 'grotte', 'miramar'];
    d.progress.memory = [[1, 0.5], ['a', 1], [-4, 1], [2.5, 1], null, [7, 99]];
    d.options = { music: 12, units: 'nœuds', shake: 'oui', sensitivity: 0 };
    const out = parseSave(JSON.stringify(d));
    expect(out).not.toBeNull();
    const p = out!.progress;
    expect(p.money).toBe(0);
    expect(p.story).toBe(6);
    expect(p.won).toBeGreaterThanOrEqual(6);
    expect(p.car).toBe('marlo');
    expect(p.cars.pico?.upgrades).toEqual({ engine: 0, brakes: 0, tires: 3, suspension: 0, armor: 0 });
    expect(p.cars.marlo?.condition.zones).toEqual([1, 1, 0, 1]);
    expect(p.cars.marlo?.condition.lights).toEqual([true, false]);
    expect(p.cars.bastion).toBeUndefined();
    expect(p.hideouts).toEqual(['miramar', 'miramar']);
    expect(p.memory).toEqual([[1, 0.5], [7, 1]]);
    expect(out!.options).toEqual({ ...DEFAULT_OPTIONS, music: 1, sensitivity: 0.6 });
  });

  it('le joueur a toujours la voiture offerte', () => {
    const out = parseSave('{"v":4,"progress":{"cars":{}}}');
    expect(out?.progress.cars.marlo).toBeDefined();
    expect(out?.progress).toEqual(newProgress());
  });

  it('une ancienne version est convertie pas à pas', () => {
    const old = JSON.stringify({ v: 1, money: 4200, story: 2, memory: [[5, 0.4]], options: { language: 'en' } });
    const out = parseSave(old);
    expect(out?.progress.money).toBe(4200);
    expect(out?.progress.story).toBe(2);
    expect(out?.progress.won).toBe(2);
    expect(out?.progress.memory).toEqual([[5, 0.4]]);
    expect(out?.options.language).toBe('en');
    const steps = { 7: (o: object) => ({ ...o, b: 1 }), 8: (o: object) => ({ progress: { money: (o as { b: number }).b } }) };
    expect(parseSave('{"v":7}', 9, steps)?.progress.money).toBe(1);
    expect(parseSave('{"v":6}', 9, steps)).toBeNull();
  });

  it('une partie de la version 2 garde tout, et ses contrats réussis donnent de l’XP', () => {
    const old = JSON.stringify({ v: 2, progress: { money: 9000, story: 4, played: 11, won: 7, cars: { marlo: { upgrades: { engine: 2 } } }, car: 'marlo', hideouts: ['miramar'] }, options: { music: 0.3 } });
    const p = parseSave(old)!.progress;
    expect([p.money, p.story, p.won, p.cars.marlo?.upgrades.engine]).toEqual([9000, 4, 7, 2]);
    expect(p.xp).toBe(7 * XP.perOldWin);
    expect(p.counts.wins).toBe(7);
    expect(p.cars.marlo?.look).toEqual(stockLook());
    expect([p.paidLevel, p.pending]).toEqual([1, []]);
  });

  it('une partie d’avant la récupération à la main ne perd ni ne redonne rien, et sa pression se déduit des résultats', () => {
    const read = (over: object) => {
      const d = JSON.parse(formatSave(played()));
      delete d.progress.pending;
      delete d.progress.pressure;
      Object.assign(d.progress, over);
      return parseSave(JSON.stringify(d))!.progress;
    };
    const strong = read({ story: 6, won: 12, played: 12 });
    expect(strong.pending).toEqual([]);
    expect(strong.cars.pico?.look.paint).toBe('azur');
    expect(shelveLevels(strong)).toEqual([]);
    expect(strong.pressure).toBe(PRESSURE.resume);
    expect(read({ story: 2, won: 4, played: 12 }).pressure).toBeLessThan(0.2);
    expect(read({ story: 0, won: 0, played: 0 }).pressure).toBe(PRESSURE.start);
  });

  it('une partie de la version 3 garde tout ce que l’ancienne route donnait, et reçoit ce que la nouvelle ajoute', () => {
    // Niveau 14 de l'ancienne route : les trois quartiers, l'atelier, et onze apparences ; le niveau 13 attendait encore.
    const old = (over: object = {}) => {
      const d = JSON.parse(formatSave(played()));
      d.v = 3;
      for (const key of ['kept', 'jokers']) delete d.progress[key];
      Object.assign(d.progress, { xp: 11000, paidLevel: 14, pending: [13], money: 5000, achievements: ['first', 'regular', 'plein'], won: 16, played: 20, pressure: 1 }, over);
      d.progress.cars.marlo.look = { paint: 'sapin', rims: 'minuit', decal: 'bandes', smoke: null };
      return parseSave(JSON.stringify(d))!.progress;
    };
    const p = old();
    expect(zonesOf(p).sort()).toEqual(['faubourg', 'hauts', 'val']);
    expect([hasPerk(p, 'repair'), hasPerk(p, 'slot')]).toEqual([true, false]);
    expect(p.cars.marlo?.look).toMatchObject({ paint: 'sapin', rims: 'minuit', decal: 'bandes' });
    expect(looksOf(p).has('bleue')).toBe(false);
    // Jokers de départ, et ceux des succès déjà réussis.
    expect(p.jokers).toEqual({ ...FIRST_JOKERS, scanner: FIRST_JOKERS.scanner + 1, plates: FIRST_JOKERS.plates + 1 });
    // Rien n'est versé deux fois : aucun palier déjà passé qui ne donnerait que de l'argent ou un bon.
    for (const n of p.pending.filter((n) => n <= 14 && n !== 13)) expect(rewardsAt(n).some((r) => r.kind !== 'money' && r.kind !== 'voucher'), `palier ${n}`).toBe(true);
    expect(p.pending).toContain(3);
    expect(p.money).toBe(5000);
    expect(p.pressure).toBe(PRESSURE.older);
    // La route demande moins d'XP par palier : le joueur ne recule jamais.
    expect(levelOf(p)).toBeGreaterThanOrEqual(14);
    shelveLevels(p);
    while (p.pending.length) expect(claimLevel(p, p.pending[0])).toBe(true);
    expect(p.cars.moineau).toBeDefined();
    expect(zonesOf(p).sort()).toEqual(['faubourg', 'hauts', 'val']);
    // Une fois convertie, la partie ne bouge plus.
    expect(parseSave(formatSave({ progress: p, options: { ...DEFAULT_OPTIONS } }))!.progress).toEqual(p);
    // Une partie terminée garde les deux avantages et toutes les apparences.
    const done = old({ xp: 40000, paidLevel: 27, pending: [] });
    expect([hasPerk(done, 'repair'), hasPerk(done, 'slot'), looksOf(done).has('or')]).toEqual([true, true, true]);
  });

  it('des récompenses en attente impossibles sont écartées', () => {
    const d = JSON.parse(formatSave(played()));
    d.progress.pending = [3, 3, 'deux', -4, 1, 900, 4.5];
    d.progress.pressure = 12;
    const p = parseSave(JSON.stringify(d))!.progress;
    expect(p.pending).toEqual([3]);
    expect(p.pressure).toBeGreaterThanOrEqual(0);
    expect(p.pressure).toBeLessThanOrEqual(1);
  });

  it('une XP, un aspect ou un succès inconnus sont écartés', () => {
    const d = JSON.parse(formatSave(played()));
    d.progress.xp = 'beaucoup';
    d.progress.cars.marlo.look = { paint: 'fluo', rims: 'azur', decal: 4 };
    d.progress.achievements = ['first', 'first', 'triche'];
    d.progress.counts = { wins: -4, near: 12.5, inconnu: 9 };
    d.progress.daily = { day: 'hier', done: [1, 'x'] };
    d.progress.vouchers = -2;
    const p = parseSave(JSON.stringify(d))!.progress;
    expect(p.xp).toBe(0);
    expect(p.cars.marlo?.look).toEqual(stockLook());
    expect(p.achievements).toEqual(['first']);
    // Le nombre de contrats réussis, écrit ailleurs dans la sauvegarde, fait foi.
    expect(p.counts.wins).toBe(p.won);
    expect(Object.keys(p.counts)).toEqual(Object.keys(newProgress().counts));
    expect(p.vouchers).toBe(0);
    expect(p.daily.done.length).toBe(newProgress().daily.done.length);
  });

  it('un stockage bloqué ou plein ne casse rien et se signale', () => {
    const blocked = new SaveStore(() => {
      throw new Error('SecurityError');
    });
    expect(blocked.load()).toEqual({ data: newSave(), status: 'unavailable' });
    expect(blocked.available).toBe(false);
    expect(blocked.store(played())).toBe(false);

    const vault = new FakeVault();
    const store = new SaveStore(() => vault);
    store.load();
    vault.full = true;
    expect(store.store(played())).toBe(false);
    expect(store.available).toBe(false);
    vault.full = false;
    expect(store.store(played())).toBe(true);
    expect(store.available).toBe(true);
  });
});
