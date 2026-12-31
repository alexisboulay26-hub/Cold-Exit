import { describe, expect, it } from 'vitest';
import { EFFECTS } from '../../src/config/effects';
import { freshCondition } from '../../src/gameplay/damage';
import { Dents } from '../../src/render/cars/dents';

const data = (d: Dents): Float32Array => (d.texture.value as unknown as { image: { data: Float32Array } }).image.data;

describe('tôle froissée', () => {
  it('ne marque pas une voiture neuve et efface tout à la réparation', () => {
    const d = new Dents();
    const car = {};
    d.restore(car, freshCondition(), 4.4, 1.7);
    expect(d.row(car)).toBe(-1);
    const worn = freshCondition();
    worn.zones[0] = 0.3;
    worn.lights[0] = false;
    d.restore(car, worn, 4.4, 1.7);
    expect(d.row(car)).toBeGreaterThanOrEqual(0);
    expect(data(d).some((v) => v !== 0)).toBe(true);
    d.restore(car, freshCondition(), 4.4, 1.7);
    expect(data(d).every((v) => v === 0)).toBe(true);
  });

  it('garde des valeurs finies et bornées après des centaines de chocs', () => {
    const d = new Dents();
    const car = {};
    for (let i = 0; i < 400; i++) d.hit(car, Math.sin(i), 0.6, Math.cos(i) * 2, Math.sin(i * 3), Math.cos(i * 3), 1);
    expect(data(d).every((v) => Number.isFinite(v) && Math.abs(v) < 5)).toBe(true);
  });

  it('recycle ses lignes quand trop de voitures sont cabossées', () => {
    const d = new Dents();
    const cars = Array.from({ length: EFFECTS.dent.cars + 5 }, () => ({}));
    for (const c of cars) d.hit(c, 0.5, 0.6, 2, 0, -1, 0.8);
    const rows = cars.map((c) => d.row(c)).filter((r) => r >= 0);
    expect(rows).toHaveLength(EFFECTS.dent.cars);
    expect(new Set(rows).size).toBe(EFFECTS.dent.cars);
    d.clearAll();
    expect(cars.every((c) => d.row(c) === -1)).toBe(true);
  });
});
