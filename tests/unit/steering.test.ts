import { describe, expect, it } from 'vitest';
import { SteeringFilter } from '../../src/input/steeringFilter';

const time = (speed: number, from: number, to: number): number => {
  const f = new SteeringFilter();
  f.value = from;
  let t = 0;
  while (Math.abs(f.value - to) > 1e-6 && t < 5) {
    f.update(to, speed, 1 / 60, 1, false);
    t += 1 / 60;
  }
  return t;
};

describe('lissage de la direction au clavier', () => {
  it('met plus de temps à braquer à haute vitesse', () => {
    expect(time(0, 0, 1)).toBeLessThan(0.25);
    expect(time(40, 0, 1)).toBeGreaterThan(time(0, 0, 1) * 1.7);
  });

  it('revient au centre plus vite qu’il ne braque', () => {
    for (const v of [0, 20, 40]) expect(time(v, 1, 0)).toBeLessThan(time(v, 0, 1));
  });

  it('ne dépasse jamais la consigne', () => {
    const f = new SteeringFilter();
    for (let i = 0; i < 200; i++) expect(Math.abs(f.update(i % 40 < 20 ? 1 : -1, 15, 1 / 60, 1.5, false))).toBeLessThanOrEqual(1);
  });
});
