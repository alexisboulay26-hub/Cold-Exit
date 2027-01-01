import { describe, expect, it } from 'vitest';
import { STORY } from '../../src/config/contracts';
import { ALERT, TACTICS } from '../../src/config/police';
import { PRESSURE } from '../../src/config/pressure';
import { storyContract } from '../../src/gameplay/contracts';
import { effect, forceOf, nextPressure, pastPressure, pressureWord } from '../../src/gameplay/pressure';
import { newProgress, settleContract } from '../../src/gameplay/progress';
import { Rng } from '../../src/core/rng';
import { result } from '../helpers/results';

describe('pression de la police', () => {
  it('monte à chaque réussite, retombe après un échec et reste entre 0 et 1', () => {
    let p: number = PRESSURE.start;
    for (let i = 0; i < 20; i++) {
      const next = nextPressure(p, true, i);
      expect(next).toBeGreaterThanOrEqual(p);
      p = next;
    }
    expect(p).toBe(1);
    expect(nextPressure(p, false, 20)).toBeCloseTo(1 - PRESSURE.loss);
    for (let i = 0; i < 20; i++) p = nextPressure(p, false, i);
    expect(p).toBe(0);
  });

  it('un abandon ne la change pas', () => {
    const p = newProgress();
    settleContract(p, storyContract(0), result({ won: false, reason: 'abandoned' }), 'miramar');
    expect(p.pressure).toBe(PRESSURE.start);
    settleContract(p, storyContract(0), result({ won: false, reason: 'arrested' }), 'miramar');
    expect(p.pressure).toBeLessThan(PRESSURE.start);
  });

  it('tous les effets vont dans le même sens : plus de pression, plus de moyens', () => {
    const [low, high] = [forceOf(0), forceOf(1)];
    expect(high.units).toBeGreaterThan(low.units);
    expect(high.hidden).toBeGreaterThan(low.hidden);
    expect(high.growth).toBeGreaterThan(low.growth);
    expect(high.arrest).toBeLessThan(low.arrest);
    expect(high.blocks).toBeLessThan(low.blocks);
    expect(high.chasers).toBeGreaterThan(low.chasers);
    expect(high.toughFrom).toBeLessThan(low.toughFrom);
    expect(high.rams).toBeLessThan(low.rams);
    for (const id of ['ramp', 'skill', 'patrols', 'power', 'grip', 'sight'] as const) expect(effect(id, 1)).toBeGreaterThan(effect(id, 0));
    // Un joueur en difficulté garde un premier contrat facile, et jamais d'adresse au-delà des limites des pneus.
    expect(STORY[0].skill + effect('skill', 0)).toBeLessThan(0.71);
    expect(TACTICS.skill.every((s) => s * PRESSURE.skillMax <= 1.05)).toBe(true);
    expect(ALERT.units[0] + low.units).toBe(ALERT.units[0]);
    expect([0, 0.3, 0.6, 1].map(pressureWord)).toEqual([0, 1, 2, 3]);
  });

  it('ramène des joueurs de niveaux différents vers neuf réussites sur douze', () => {
    // Chances de réussite à pression nulle, 0,4, 0,75 puis 1, pour un joueur moyen, bon et très bon.
    const players = [[0.93, 0.72, 0.45, 0.2], [0.98, 0.9, 0.7, 0.4], [1, 0.97, 0.88, 0.65]];
    const at = [0, 0.4, 0.75, 1];
    const chance = (c: number[], p: number): number => {
      const i = p <= at[1] ? 0 : p <= at[2] ? 1 : 2;
      return c[i] + ((c[i + 1] - c[i]) * (p - at[i])) / (at[i + 1] - at[i]);
    };
    const rng = new Rng('pression');
    for (const c of players) {
      for (const [start, before] of [[PRESSURE.start, 0], [PRESSURE.resume, 12]]) {
        let wins = 0;
        const series = 3000;
        for (let k = 0; k < series; k++) {
          let p = start;
          for (let i = 0; i < 12; i++) {
            const won = rng.next() < chance(c, p);
            if (won) wins++;
            p = nextPressure(p, won, before + i);
          }
        }
        expect(wins / series).toBeGreaterThan(7.5);
        expect(wins / series).toBeLessThan(10);
      }
    }
  });

  it('une ancienne partie toujours gagnante reprend sous forte pression', () => {
    expect(pastPressure(12, 12)).toBe(PRESSURE.resume);
    expect(pastPressure(0, 0)).toBe(PRESSURE.start);
    expect(pastPressure(3, 12)).toBeLessThan(0.3);
  });
});
