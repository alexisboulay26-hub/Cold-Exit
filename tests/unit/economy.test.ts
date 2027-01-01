import { describe, expect, it } from 'vitest';
import { FIRST_JOKERS } from '../../src/config/assets';
import type { PerkId } from '../../src/config/progression';
import { GENERATOR, STORY } from '../../src/config/contracts';
import { CAR_IDS, ECONOMY, UPGRADE_IDS, UPGRADES } from '../../src/config/economy';
import { TARGETS, type TargetId } from '../../src/config/targets';
import { Rng } from '../../src/core/rng';
import { difficulty, generateContract, offers, storyContract } from '../../src/gameplay/contracts';
import { freshCondition, wear } from '../../src/gameplay/damage';
import { fragileLoss, patchUp, payout, repairPrice } from '../../src/gameplay/economy';
import { aimReached } from '../../src/gameplay/objectives';
import { board, buyCar, buyUpgrade, chooseCar, currentCar, needsRepair, newProgress, repair, repairCost, settleContract, spendJokers, watchedHideouts } from '../../src/gameplay/progress';
import { tunedSpec, upgradePrice } from '../../src/gameplay/tuning';
import { result } from '../helpers/results';

describe('gains', () => {
  const c = storyContract(0);

  it('le premier contrat rapporte 2 500, le sixième 9 000', () => {
    expect(STORY).toHaveLength(6);
    expect(STORY[0].pay).toBe(2500);
    expect(STORY[5].pay).toBe(9000);
    for (let i = 1; i < 6; i++) expect(STORY[i].pay).toBeGreaterThan(STORY[i - 1].pay);
  });

  it('ajoute +20 % sans gros dégâts, +20 % sans niveau 3, +15 % par des rues peu mémorisées', () => {
    expect(payout(c, result()).total).toBe(2500 + 500 + 500 + 375);
    expect(payout(c, result({ wear: 0.4 })).total).toBe(2500 + 500 + 375);
    expect(payout(c, result({ maxLevel: 3 })).total).toBe(2500 + 500 + 375);
    expect(payout(c, result({ familiarity: 0.6 })).total).toBe(2500 + 1000);
  });

  it('un échec ne rapporte rien et ne coûte rien', () => {
    expect(payout(c, result({ won: false, reason: 'arrested' }))).toEqual({ lines: [], total: 0 });
  });

  it('un objet fragile perd de la valeur à chaque choc, sans jamais rendre le gain négatif', () => {
    const f = storyContract(3);
    expect(f.rule).toBe('fragile');
    const clean = payout(f, result()).total;
    const knocked = payout(f, result({ shocks: 0.5 })).total;
    expect(knocked).toBe(clean - Math.round(f.pay * 0.3));
    expect(fragileLoss(50)).toBeLessThan(1);
    expect(payout(f, result({ shocks: 50, wear: 1, maxLevel: 3, familiarity: 1 })).total).toBeGreaterThan(0);
  });

  it('chaque objectif bonus se vérifie dans le résultat', () => {
    const goal = (id: Parameters<typeof aimReached>[0]['id'], value: number) => ({ id, value, bonus: 0.1 });
    expect(aimReached(goal('time', 150), result({ time: 150 }))).toBe(true);
    expect(aimReached(goal('time', 149), result({ time: 150 }))).toBe(false);
    expect(aimReached(goal('level', 1), result({ maxLevel: 1 }))).toBe(true);
    expect(aimReached(goal('level', 1), result({ maxLevel: 2 }))).toBe(false);
    expect(aimReached(goal('clean', 10), result({ wear: 0.11 }))).toBe(false);
    expect(aimReached(goal('spotted', 2), result({ spotted: 3 }))).toBe(false);
    expect(aimReached(goal('speed', 108), result({ topSpeed: 30 }))).toBe(true);
    expect(aimReached(goal('shortcuts', 1), result({ shortcuts: 0 }))).toBe(false);
  });
});

describe('réparations', () => {
  const wreck = () => ({ ...freshCondition(), zones: [0, 0, 0, 0] as [number, number, number, number], engine: 0, tires: [0, 0, 0, 0] as [number, number, number, number], pull: 0.03 });

  it('coûtent au plus 25 % du gain du dernier contrat', () => {
    for (const car of CAR_IDS) for (const pay of [2500, 9000]) expect(repairPrice(car, wreck(), pay)).toBeLessThanOrEqual(pay * ECONOMY.repairCap);
    expect(repairPrice('marlo', freshCondition(), 2500)).toBe(0);
  });

  it('ne réclament jamais plus que l’argent du joueur', () => {
    const p = newProgress();
    expect(needsRepair(p)).toBe(false);
    currentCar(p).condition = wreck();
    expect(needsRepair(p)).toBe(true);
    p.money = 120;
    expect(repairCost(p)).toBe(120);
    expect(repair(p)).toBe(true);
    expect(p.money).toBe(0);
    expect(wear(currentCar(p).condition)).toBe(0);
    expect(repair(p)).toBe(false);
  });

  it('même sans payer, la voiture roule au contrat suivant', () => {
    const c = wreck();
    patchUp(c);
    expect(c.engine).toBeGreaterThanOrEqual(0.5);
    expect(Math.min(...c.tires)).toBeGreaterThanOrEqual(0.8);
    expect(Math.abs(c.pull)).toBeLessThan(0.02);
  });
});

describe('garage', () => {
  it('refuse un achat trop cher sans toucher à l’argent', () => {
    const p = newProgress();
    p.money = 11999;
    expect(buyCar(p, 'pico')).toBe(false);
    expect(p.money).toBe(11999);
    p.money = 12000;
    expect(buyCar(p, 'pico')).toBe(true);
    expect(p.money).toBe(0);
    expect(p.car).toBe('pico');
    expect(buyCar(p, 'pico')).toBe(false);
    expect(buyUpgrade(p, 'engine')).toBe(false);
    expect(chooseCar(p, 'marlo')).toBe(true);
    expect(chooseCar(p, 'vesper')).toBe(false);
  });

  it('chaque amélioration a trois niveaux de plus en plus chers', () => {
    for (const car of CAR_IDS) {
      const prices = [0, 1, 2].map((l) => upgradePrice(car, l) as number);
      expect(prices[0]).toBeLessThan(prices[1]);
      expect(prices[1]).toBeLessThan(prices[2]);
      expect(upgradePrice(car, UPGRADES.max)).toBeNull();
    }
    const p = newProgress();
    p.money = 1e6;
    for (const id of UPGRADE_IDS) for (let i = 0; i < 3; i++) expect(buyUpgrade(p, id)).toBe(true);
    for (const id of UPGRADE_IDS) expect(buyUpgrade(p, id)).toBe(false);
  });

  it('chaque amélioration modifie la fiche physique', () => {
    const base = tunedSpec('marlo', { engine: 0, brakes: 0, tires: 0, suspension: 0, armor: 0 });
    for (const id of UPGRADE_IDS) {
      const better = tunedSpec('marlo', { engine: 0, brakes: 0, tires: 0, suspension: 0, armor: 0, [id]: 1 });
      expect(better).not.toEqual(base);
    }
  });
});

describe('progression', () => {
  it('la première voiture s’achète après 3 à 5 contrats réussis, réparations comprises', () => {
    const counts: number[] = [];
    for (let seed = 0; seed < 400; seed++) {
      const rng = new Rng(`économie-${seed}`);
      const p = newProgress();
      while (!p.cars.pico) {
        // Le joueur prend le contrat écrit, réussit deux fois sur trois, et répare à chaque fois.
        const c = board(p)[0];
        const won = rng.chance(0.67);
        const w = won ? rng.range(0, 0.45) : rng.range(0.1, 0.7);
        const condition = freshCondition();
        condition.zones = [1 - w, 1 - w, 1 - w, 1 - w];
        condition.engine = 1 - w;
        settleContract(p, c, result({ won, wear: w, condition, maxLevel: rng.int(1, 3), familiarity: rng.range(0, 0.5), shocks: w }), 'miramar');
        repair(p);
        buyCar(p, 'pico');
        expect(p.money).toBeGreaterThanOrEqual(0);
        expect(p.played).toBeLessThan(60);
      }
      counts.push(p.won);
    }
    expect(Math.min(...counts)).toBeGreaterThanOrEqual(3);
    expect(Math.max(...counts)).toBeLessThanOrEqual(5);
  });

  it('le contrat écrit reste proposé tant qu’il n’est pas réussi', () => {
    const p = newProgress();
    settleContract(p, storyContract(0), result({ won: false, reason: 'arrested' }), 'miramar');
    expect(p.story).toBe(0);
    expect(board(p)[0].id).toBe('story-0');
    settleContract(p, storyContract(0), result(), 'miramar');
    expect(p.story).toBe(1);
    expect(board(p)[0].id).toBe('story-1');
  });

  it('une planque utilisée deux fois de suite est surveillée, puis oubliée', () => {
    const p = newProgress();
    const win = (h: 'miramar' | 'morel') => settleContract(p, board(p)[1], result(), h);
    expect(win('miramar').watched).toBeNull();
    expect(watchedHideouts(p)).toEqual([]);
    expect(win('miramar').watched).toBe('miramar');
    expect(watchedHideouts(p)).toEqual(['miramar']);
    win('morel');
    expect(watchedHideouts(p)).toEqual([]);
  });

  it('un joker choisi est dépensé au départ, et un joker absent ne sert pas', () => {
    const p = newProgress();
    expect(p.jokers).toEqual(FIRST_JOKERS);
    p.jokers = { scanner: 2, gate: 0, plates: 1, relay: 0, decoy: 0 };
    expect(spendJokers(p, ['scanner', 'gate'])).toEqual(['scanner']);
    expect(spendJokers(p, ['scanner', 'plates'])).toEqual(['scanner', 'plates']);
    expect(spendJokers(p, ['scanner', 'plates'])).toEqual([]);
    expect(Object.values(p.jokers)).toEqual([0, 0, 0, 0, 0]);
    // La réserve d'une nouvelle partie n'est jamais partagée avec une autre.
    expect(newProgress().jokers).toEqual(FIRST_JOKERS);
  });

  it('les jokers reviennent si l’équipe n’est jamais partie, et un seul après une réussite avec l’avantage', () => {
    const settle = (kept: PerkId[], over: Parameters<typeof result>[0]) => {
      const p = newProgress();
      p.kept.perks = kept;
      p.jokers = { scanner: 0, gate: 0, plates: 0, relay: 0, decoy: 0 };
      const { returned } = settleContract(p, storyContract(5), result(over), 'miramar', '2027-01-01', ['gate', 'relay']);
      return [returned, p.jokers.gate, p.jokers.relay];
    };
    expect(settle([], { won: false, reason: 'abandoned', time: 0 })).toEqual([['gate', 'relay'], 1, 1]);
    expect(settle(['recover'], { won: false, reason: 'abandoned', time: 4 })).toEqual([[], 0, 0]);
    expect(settle(['recover'], { won: false, reason: 'arrested' })).toEqual([[], 0, 0]);
    expect(settle([], {})[0]).toEqual([]);
    expect(settle(['recover'], {})[0]).toEqual(['gate']);
  });
});

describe('contrats générés', () => {
  it('trois offres, jamais deux fois le même lieu, toujours les mêmes après un rechargement', () => {
    for (let n = 0; n < 200; n++) {
      const story = Math.min(6, Math.floor(n / 4));
      const list = offers(story, n, n);
      expect(list).toHaveLength(3);
      expect(new Set(list.map((c) => c.target)).size).toBe(3);
      expect(offers(story, n, n)).toEqual(list);
      if (story < 6) expect(list[0].story).toBe(story);
      else expect(list.every((c) => c.story === -1)).toBe(true);
    }
  });

  it('la difficulté monte puis plafonne, et les valeurs restent dans leurs bornes', () => {
    expect(difficulty(0)).toBe(0);
    expect(difficulty(GENERATOR.cap)).toBe(1);
    expect(difficulty(5000)).toBe(1);
    const top = { ramp: 0, skill: 0, pay: 0 };
    for (let i = 0; i < 1500; i++) {
      const c = generateContract(`s${i}`, difficulty(i), 'orsel');
      top.ramp = Math.max(top.ramp, c.ramp);
      top.skill = Math.max(top.skill, c.skill);
      top.pay = Math.max(top.pay, c.pay);
      expect(c.pay % GENERATOR.payRound).toBe(0);
      expect(c.pay).toBeGreaterThan(2000);
      expect(c.risk).toBeGreaterThanOrEqual(1);
      expect(c.risk).toBeLessThanOrEqual(5);
      expect(c.level).toBe(c.rule === 'alerted' ? 2 : 1);
      expect(c.goal).not.toBeNull();
    }
    expect(top.ramp).toBeLessThanOrEqual(GENERATOR.ramp[1] * GENERATOR.risingRamp + 1e-9);
    expect(top.skill).toBeLessThanOrEqual(1);
    expect(top.pay).toBeLessThanOrEqual(GENERATOR.payHigh * 1.2 * 1.09);
  });

  it('un contrat annexe rapporte moins que le contrat écrit du moment', () => {
    for (let s = 0; s < 6; s++) for (const c of offers(s, s * 3, s).slice(1)) expect(c.pay).toBeLessThan(STORY[s].pay);
  });

  it('chaque lieu a deux autres places où attendre, et chaque contrat écrit ses trois planques', () => {
    for (const t of Object.values(TARGETS)) expect(t.posts).toHaveLength(2);
    for (const c of STORY) expect(new Set(TARGETS[c.target].hideouts).size).toBe(3);
  });

  it('les derniers lieux joués ne reviennent pas, et un quartier fermé n’a aucun contrat', () => {
    const recent: TargetId[] = ['orsel', 'casino', 'criee', 'palace'];
    const seen = new Set<TargetId>();
    for (let n = 6; n < 60; n++) {
      for (const c of offers(6, n, 6, recent)) {
        expect(recent).not.toContain(c.target);
        expect(TARGETS[c.target].zone).toBeUndefined();
        seen.add(c.target);
      }
    }
    expect(seen.size).toBeGreaterThanOrEqual(8);
  });

  it('un quartier ouvert a toujours un contrat au tableau', () => {
    const seen = new Set<TargetId>();
    for (let n = 6; n < 60; n++) {
      const list = offers(6, n, 6, [], ['faubourg', 'val']);
      expect(list.some((c) => TARGETS[c.target].zone)).toBe(true);
      expect(list.some((c) => TARGETS[c.target].zone === 'hauts')).toBe(false);
      for (const c of list) seen.add(c.target);
    }
    expect(seen.size).toBeGreaterThanOrEqual(14);
  });
});
