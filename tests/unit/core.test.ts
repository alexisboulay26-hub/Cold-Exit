import { describe, expect, it, vi } from 'vitest';
import { LOOP } from '../../src/config/loop';
import { Emitter } from '../../src/core/events';
import { StateMachine } from '../../src/core/fsm';
import { FixedStepper } from '../../src/core/loop';
import { nlerpQuat, quat, rotateByQuat, unrotateByQuat, vec3, wrapAngle, yawOf, yawQuat } from '../../src/core/math';
import { Rng } from '../../src/core/rng';

describe('boucle à pas fixe', () => {
  it('simule le même temps à 30, 60, 144 et 165 images par seconde', () => {
    for (const fps of [30, 60, 144, 165]) {
      const s = new FixedStepper();
      let steps = 0;
      for (let i = 0; i < fps * 10; i++) steps += s.advance(1 / fps, () => {});
      expect(Math.abs(steps - 600)).toBeLessThanOrEqual(1);
    }
  });

  it('ne dépasse jamais 4 pas par image et abandonne le retard', () => {
    const s = new FixedStepper();
    let n = 0;
    s.advance(5, () => n++);
    expect(n).toBe(LOOP.maxSteps);
    n = 0;
    s.advance(0, () => n++);
    expect(n).toBeLessThanOrEqual(1);
    expect(s.alpha).toBeLessThan(1);
  });
});

describe('aléatoire à graine', () => {
  it('rejoue exactement la même suite', () => {
    const a = new Rng('port-salin');
    const b = new Rng('port-salin');
    for (let i = 0; i < 200; i++) expect(a.next()).toBe(b.next());
  });

  it('reste uniforme et dans ses bornes', () => {
    const r = new Rng(42);
    let sum = 0;
    for (let i = 0; i < 20000; i++) {
      const v = r.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      sum += v;
    }
    expect(sum / 20000).toBeCloseTo(0.5, 1);
    for (let i = 0; i < 500; i++) expect([1, 2, 3]).toContain(r.int(1, 3));
  });
});

describe('machine à états', () => {
  it('refuse les transitions non déclarées et ne se répète pas', () => {
    const seen: string[] = [];
    const m = new StateMachine<'a' | 'b' | 'c'>('a', { a: ['b'], b: ['c'], c: [] }, (to) => seen.push(to));
    expect(m.go('c')).toBe(false);
    expect(m.go('a')).toBe(false);
    expect(m.go('b')).toBe(true);
    expect(m.go('b')).toBe(false);
    expect(m.go('c')).toBe(true);
    expect(seen).toEqual(['b', 'c']);
  });
});

describe('événements', () => {
  it('désabonne proprement', () => {
    const e = new Emitter<{ ping: number }>();
    const fn = vi.fn();
    const off = e.on('ping', fn);
    e.emit('ping', 1);
    off();
    e.emit('ping', 2);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});

describe('quaternions', () => {
  it('retrouve le cap et inverse les rotations', () => {
    for (const a of [-3, -1.2, 0, 0.7, 2.9]) expect(wrapAngle(yawOf(yawQuat(a)) - a)).toBeCloseTo(0, 10);
    const q = nlerpQuat(yawQuat(0.4), quat(0.1, 0.2, 0.05, 0.97), 0.5, quat());
    const v = rotateByQuat(q, 1, 2, 3, vec3());
    const back = unrotateByQuat(q, v.x, v.y, v.z, vec3());
    expect(back.x).toBeCloseTo(1, 8);
    expect(back.y).toBeCloseTo(2, 8);
    expect(back.z).toBeCloseTo(3, 8);
  });
});
