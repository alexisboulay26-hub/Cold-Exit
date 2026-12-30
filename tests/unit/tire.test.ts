import { describe, expect, it } from 'vitest';
import { combinedTireForce, makeTireCurve, tireCurve } from '../../src/physics/tire';

describe('courbe de pneu', () => {
  const curve = makeTireCurve(0.8);

  it('part de zéro, atteint son pic à 1 et vaut alors 1', () => {
    expect(tireCurve(curve, 0)).toBe(0);
    expect(tireCurve(curve, 1)).toBeCloseTo(1, 6);
    let best = 0;
    for (let s = 0; s < 6; s += 0.01) if (tireCurve(curve, s) > tireCurve(curve, best)) best = s;
    expect(best).toBeCloseTo(1, 1);
  });

  it('perd progressivement de l’adhérence après le pic, sans chute brutale', () => {
    let previous = 1;
    for (let s = 1.1; s < 20; s += 0.1) {
      const f = tireCurve(curve, s);
      expect(f).toBeLessThanOrEqual(previous + 1e-9);
      expect(previous - f).toBeLessThan(0.02);
      previous = f;
    }
    expect(tireCurve(curve, 1e6)).toBeCloseTo(0.8, 3);
  });

  it('ne dépasse jamais le cercle d’adhérence, quel que soit le mélange freinage et virage', () => {
    const out = { long: 0, lat: 0, slip: 0 };
    for (let a = -1; a <= 1; a += 0.05) {
      for (let b = -1; b <= 1; b += 0.05) {
        combinedTireForce(curve, a, b, 0.11, 0.13, 3000, out);
        expect(Math.hypot(out.long, out.lat)).toBeLessThanOrEqual(3000 * 1.000001);
      }
    }
  });

  it('retire de l’adhérence latérale quand on freine en virage', () => {
    const free = { long: 0, lat: 0, slip: 0 };
    const braking = { long: 0, lat: 0, slip: 0 };
    combinedTireForce(curve, 0, 0.1, 0.11, 0.13, 3000, free);
    combinedTireForce(curve, -0.5, 0.1, 0.11, 0.13, 3000, braking);
    expect(Math.abs(braking.lat)).toBeLessThan(Math.abs(free.lat) * 0.4);
    expect(braking.long).toBeLessThan(0);
  });
});
