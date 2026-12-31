import { describe, expect, it } from 'vitest';
import { STORY } from '../../src/config/contracts';
import { UPGRADE_IDS } from '../../src/config/economy';
import { LOOK_SLOTS, LOOKS } from '../../src/config/looks';
import { ACHIEVEMENTS, COUNT_IDS, DAILY, LEVELS, ROUTE, XP } from '../../src/config/progression';
import { ZONE_IDS } from '../../src/config/outskirts';
import { TARGETS, type TargetId } from '../../src/config/targets';
import { generateContract, storyContract } from '../../src/gameplay/contracts';
import { freshCondition } from '../../src/gameplay/damage';
import {
  assetSlots, claimLevel, dailyMissions, dayOf, hasPerk, levelOf, looksOf, lookLevel, rewardsAt, settleExperience, shelveLevels, standing, stepOf, successRate, zoneLevel, zonesOf,
} from '../../src/gameplay/experience';
import { aimEarned, aimReached, objectivesOf } from '../../src/gameplay/objectives';
import { buyCar, buyUpgrade, claimAtGarage, currentCar, newProgress, repairCost, setLook, settleContract } from '../../src/gameplay/progress';
import { achievementName, countText, goalText, lookName, rewardText } from '../../src/ui/describe';
import { result } from '../helpers/results';

const GENERATED = Object.keys(TARGETS) as TargetId[];
const DAY = '2026-12-31';
const xpFor = (level: number): number => Array.from({ length: level - 1 }, (_, i) => stepOf(i + 1)).reduce((a, b) => a + b, 0);
/** Partie arrivée à ce niveau, récompenses récupérées sauf celles de `pending`. */
const atLevel = (level: number, pending: number[] = []) => ({ ...newProgress(), xp: xpFor(level), paidLevel: level, pending });

describe('route de récompenses', () => {
  it('donne quelque chose à chaque niveau, et chaque élément une seule fois', () => {
    const looks: string[] = [];
    const zones: string[] = [];
    for (let n = 2; n <= LEVELS.last; n++) {
      expect(rewardsAt(n).length, `niveau ${n}`).toBeGreaterThan(0);
      for (const r of rewardsAt(n)) {
        if (r.kind === 'look') looks.push(...r.ids);
        if (r.kind === 'zone') zones.push(r.zone);
      }
    }
    expect(looks.sort()).toEqual(LOOK_SLOTS.flatMap((s) => [...LOOKS[s]] as string[]).sort());
    expect(zones.sort()).toEqual([...ZONE_IDS].sort());
    expect(Object.keys(ROUTE).length).toBe(LEVELS.last - 1);
    expect(rewardsAt(LEVELS.last + 4)).toEqual([{ kind: 'money', amount: LEVELS.beyondPay }]);
  });

  it('compte les niveaux sans trou, et demande un peu plus à chaque fois', () => {
    expect(standing(0)).toEqual({ level: 1, into: 0, step: XP.first });
    expect(standing(XP.first)).toEqual({ level: 2, into: 0, step: stepOf(2) });
    for (let n = 1; n < LEVELS.last - 1; n++) expect(stepOf(n + 1)).toBeGreaterThan(stepOf(n));
    expect(levelOf(atLevel(12))).toBe(12);
    expect(standing(xpFor(LEVELS.last) + LEVELS.beyond * 3 + 5).level).toBe(LEVELS.last + 3);
  });

  it('ouvre les quartiers, l’apparence et les avantages au bon niveau', () => {
    const faubourg = zoneLevel('faubourg');
    expect(zonesOf(atLevel(faubourg - 1))).not.toContain('faubourg');
    expect(zonesOf(atLevel(faubourg))).toContain('faubourg');
    expect(zonesOf(atLevel(LEVELS.last)).sort()).toEqual([...ZONE_IDS].sort());
    const p = atLevel(lookLevel('azur') - 1);
    expect(setLook(p, 'paint', 'azur')).toBe(false);
    p.xp = xpFor(lookLevel('azur'));
    expect(shelveLevels(p)).toEqual([lookLevel('azur')]);
    expect(setLook(p, 'paint', 'azur'), 'atteinte, mais pas encore récupérée').toBe(false);
    expect(claimLevel(p, lookLevel('azur'))).toBe(true);
    expect(looksOf(p).has('azur')).toBe(true);
    expect(setLook(p, 'paint', 'azur')).toBe(true);
    expect(currentCar(p).look.paint).toBe('azur');
    expect(setLook(p, 'paint', null)).toBe(true);
    expect(currentCar(p).look.paint).toBeNull();
    expect(assetSlots(atLevel(2))).toBe(2);
    expect(assetSlots(atLevel(LEVELS.last))).toBe(3);
  });

  it('laisse le joueur récupérer chaque récompense, une seule fois', () => {
    const p = { ...newProgress(), xp: xpFor(LEVELS.last) };
    const levels = shelveLevels(p);
    expect(levels).toEqual(Array.from({ length: LEVELS.last - 1 }, (_, i) => i + 2));
    expect(p.pending).toEqual(levels);
    // Rien n'est versé ni ouvert tant que le joueur n'a rien touché.
    expect([p.money, p.vouchers, assetSlots(p)]).toEqual([0, 0, 2]);
    expect([zonesOf(p), [...looksOf(p)], hasPerk(p, 'repair')]).toEqual([[], [], false]);
    expect(shelveLevels(p)).toEqual([]);
    const money = levels.flatMap(rewardsAt).reduce((sum, r) => sum + (r.kind === 'money' ? r.amount : 0), 0);
    for (const n of levels) expect(claimLevel(p, n), `niveau ${n}`).toBe(true);
    expect([p.money, p.vouchers, p.pending]).toEqual([money, 3, []]);
    for (const n of [1, 2, LEVELS.last, LEVELS.last + 1]) expect(claimLevel(p, n), `niveau ${n} une deuxième fois`).toBe(false);
    expect(p.money).toBe(money);
    p.money = 0;
    expect(buyUpgrade(p, 'tires')).toBe(true);
    expect([p.money, p.vouchers]).toEqual([0, 2]);
  });

  it('l’avantage de l’atelier divise les réparations par deux', () => {
    const [a, b] = [newProgress(), atLevel(LEVELS.last)];
    for (const p of [a, b]) {
      p.money = 50000;
      p.lastPay = 50000;
      currentCar(p).condition.engine = 0.4;
    }
    expect(hasPerk(b, 'repair')).toBe(true);
    expect(repairCost(b)).toBeLessThan(repairCost(a) * 0.55);
    expect(repairCost(b)).toBeGreaterThan(repairCost(a) * 0.45);
  });
});

describe('XP d’un contrat', () => {
  it('récompense une fuite propre bien plus qu’une fuite ratée, et rien pour un abandon', () => {
    const settle = (r: ReturnType<typeof result>) => settleExperience(newProgress(), storyContract(0), r, 'miramar', 0, DAY).total;
    const clean = settle(result({ launch: 'perfect', shaken: 1 }));
    const rough = settle(result({ wear: 0.6, maxLevel: 3, spotted: 9 }));
    const lost = settle(result({ won: false, reason: 'arrested', time: 90 }));
    expect(clean).toBeGreaterThan(rough * 1.3);
    expect(rough).toBeGreaterThan(lost * 2);
    expect(lost).toBeGreaterThan(0);
    expect(settle(result({ won: false, reason: 'abandoned', time: 90 }))).toBe(0);
  });

  it('le taux de réussite va de 40 à 100', () => {
    expect(successRate(result({ wear: 0, maxLevel: 1, spotted: 0 }), 1)).toBe(100);
    expect(successRate(result(), 1)).toBeGreaterThan(85);
    expect(successRate(result({ wear: 1, maxLevel: 3.9, spotted: 40 }), 0)).toBeGreaterThanOrEqual(40);
    expect(successRate(result({ wear: 1, maxLevel: 3.9, spotted: 40 }), 0)).toBeLessThan(50);
    expect(successRate(result({ won: false }), 1)).toBe(0);
  });

  it('le premier contrat réussi fait passer au moins un niveau', () => {
    const p = newProgress();
    const { xp } = settleContract(p, storyContract(0), result({ wear: 0.3, spotted: 4 }), 'miramar', DAY);
    expect(xp.after.level).toBeGreaterThan(1);
    expect(xp.gained.length).toBeGreaterThan(0);
    expect(p.pending).toEqual(xp.gained);
    expect(p.achievements).toContain('first');
    expect(p.xp).toBe(xp.total);
  });
});

describe('objectifs de mission', () => {
  it('accompagnent chaque contrat : deux différents, toujours les mêmes, jamais le bonus du contrat', () => {
    const contracts = [...STORY.map((_, i) => storyContract(i)), ...Array.from({ length: 200 }, (_, i) => generateContract(`essai-${i}`, (i % 21) / 20, GENERATED[i % GENERATED.length]))];
    for (const c of contracts) {
      const aims = objectivesOf(c);
      expect(aims.length).toBe(2);
      expect(aims[0].id).not.toBe(aims[1].id);
      expect(aims.map((a) => a.id)).not.toContain(c.goal?.id);
      expect(objectivesOf(c)).toEqual(aims);
      for (const a of aims) expect(goalText(a)).not.toMatch(/[{}]|undefined/);
    }
  });

  it('ceux de conduite sont acquis en roulant, les autres à l’arrivée', () => {
    const r = result({ launch: 'good', near: 4, wear: 0.2, spotted: 3 });
    expect(aimEarned({ id: 'launch', value: 1 }, r)).toBe(true);
    expect(aimEarned({ id: 'launch', value: 2 }, r)).toBe(false);
    expect(aimEarned({ id: 'near', value: 4 }, r)).toBe(true);
    expect(aimEarned({ id: 'clean', value: 30 }, r)).toBe(false);
    expect(aimReached({ id: 'clean', value: 30 }, r)).toBe(true);
    expect(aimReached({ id: 'clean', value: 10 }, r)).toBe(false);
    expect(aimReached({ id: 'spotted', value: 3 }, r)).toBe(true);
  });
});

describe('missions du jour', () => {
  it('sont trois, différentes, les mêmes toute la journée et autres le lendemain', () => {
    const days = Array.from({ length: 60 }, (_, i) => dayOf(new Date(2027, 0, 1 + i)));
    expect(days[0]).toBe('2027-01-01');
    const seen = new Set<string>();
    for (const d of days) {
      const m = dailyMissions(d);
      expect(m.length).toBe(DAILY.count);
      expect(new Set(m.map((x) => x.count)).size).toBe(DAILY.count);
      expect(dailyMissions(d)).toEqual(m);
      for (const x of m) expect(countText(x.count, x.value)).not.toMatch(/[{}]|undefined/);
      seen.add(JSON.stringify(m));
    }
    expect(seen.size).toBeGreaterThan(50);
  });

  it('avancent de contrat en contrat, paient une fois, et repartent à zéro le lendemain', () => {
    const p = newProgress();
    const big = () => result({ distance: 20000, drift: 600, near: 30, launch: 'perfect', shaken: 9, shortcuts: 9 });
    const paid: string[] = [];
    for (let i = 0; i < 12; i++) {
      const x = settleExperience(p, storyContract(0), big(), 'miramar', 20000, DAY);
      paid.push(...x.lines.filter((l) => l.kind === 'daily' || l.kind === 'allDaily').map((l) => l.kind));
    }
    expect(paid.filter((k) => k === 'daily').length).toBe(3);
    expect(paid.filter((k) => k === 'allDaily').length).toBe(1);
    expect(p.counts.daily).toBe(3);
    settleExperience(p, storyContract(0), result({ won: false, reason: 'abandoned' }), 'miramar', 0, '2027-01-01');
    expect(p.daily.day).toBe(DAY);
    settleExperience(p, storyContract(0), result({ won: false, reason: 'arrested', distance: 0 }), 'miramar', 0, '2027-01-01');
    expect(p.daily).toEqual({ day: '2027-01-01', done: [0, 0, 0] });
  });
});

describe('succès', () => {
  it('sont tous atteignables et décrits', () => {
    const p = newProgress();
    p.money = 1e7;
    for (const id of ['pico', 'bastion', 'vesper'] as const) buyCar(p, id);
    for (const id of UPGRADE_IDS) while (buyUpgrade(p, id));
    for (const id of COUNT_IDS) p.counts[id] = 1e6;
    p.story = STORY.length;
    p.seenHideouts = new Array(ACHIEVEMENTS.find((a) => a.id === 'allKeys')!.value).fill('miramar');
    p.seenTargets = new Array(ACHIEVEMENTS.find((a) => a.id === 'fullMap')!.value).fill('miramar');
    claimAtGarage(p);
    expect([...p.achievements].sort()).toEqual(ACHIEVEMENTS.map((a) => a.id).sort());
    expect(claimAtGarage(p)).toEqual([]);
    for (const a of ACHIEVEMENTS) {
      expect(countText(a.stat, a.value)).not.toMatch(/[{}]|undefined/);
      expect(achievementName(a)).toBeTruthy();
    }
    for (const s of LOOK_SLOTS) for (const id of LOOKS[s]) expect(lookName(id)).toBeTruthy();
    for (let n = 2; n <= LEVELS.last; n++) for (const r of rewardsAt(n)) expect(rewardText(r, true)).not.toMatch(/[{}]|undefined/);
  });

  it('se gagnent aussi au garage, à l’achat', () => {
    const p = newProgress();
    p.money = 1e6;
    p.cars.marlo!.condition = freshCondition();
    for (const id of UPGRADE_IDS) while (buyUpgrade(p, id));
    expect(claimAtGarage(p).map((a) => a.id)).toEqual(['tuned']);
    expect(p.xp).toBeGreaterThan(0);
  });
});
