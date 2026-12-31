import { describe, expect, it } from 'vitest';
import { TUTORIAL as T } from '../../src/config/tutorial';
import type { Run } from '../../src/gameplay/run';
import { Tutorial, type HintId } from '../../src/gameplay/tutorial';
import { driverIntent } from '../../src/input/intent';

/** Le peu d'une fuite que lisent les leçons. */
const scene = () => ({
  phase: 'wait', waitLeft: 6, time: 0, ended: false, swapping: 0,
  car: { speed: 0, pos: { x: 0, z: 0 } },
  police: { mode: 'idle', zone: { inside: true, contains() { return this.inside; } } },
});

describe('première fuite guidée', () => {
  const setup = () => {
    const s = scene();
    const intent = driverIntent();
    const tutorial = new Tutorial();
    const play = (seconds: number): (HintId | null)[] => {
      const seen: (HintId | null)[] = [];
      for (let t = 0; t < seconds; t += 0.1) {
        const h = tutorial.update(0.1, s as unknown as Run, intent);
        if (seen.at(-1) !== h) seen.push(h);
      }
      return seen;
    };
    return { s, intent, tutorial, play };
  };

  it('enseigne dans l’ordre : accélérer, tourner, frein à main, casser la vue, quitter la zone, planque', () => {
    const { s, intent, play } = setup();
    const order: (HintId | null)[] = [];
    const add = (l: (HintId | null)[]): void => l.forEach((h) => h && order.at(-1) !== h && order.push(h));
    expect(play(3)).toEqual([null]);
    s.waitLeft = 1;
    add(play(1));
    Object.assign(s, { phase: 'escape', time: 1 });
    s.car.speed = 5;
    add(play(1));
    s.car.speed = 12;
    add(play(2));
    intent.steer = 1;
    add(play(1.5));
    intent.steer = 0;
    intent.handbrake = 1;
    add(play(1));
    intent.handbrake = 0;
    s.police.mode = 'pursuit';
    add(play(2));
    s.police.mode = 'search';
    add(play(2));
    s.police.zone.inside = false;
    expect(play(1)).toEqual([null]);
    s.police.mode = 'lost';
    add(play(2));
    expect(order).toEqual(['throttle', 'steer', 'handbrake', 'hide', 'leave', 'home']);
  });

  it('un geste jamais fait n’arrête pas la leçon', () => {
    const { s, play } = setup();
    Object.assign(s, { phase: 'escape', time: 1 });
    s.car.speed = 12;
    s.police.mode = 'pursuit';
    const seen = play(T.steer.patience + T.handbrake.patience + 4);
    expect(seen.filter(Boolean)).toEqual(['steer', 'handbrake', 'hide']);
  });

  it('se tait quand la fuite est finie', () => {
    const { s, tutorial, play } = setup();
    s.waitLeft = 0.5;
    play(0.3);
    expect(tutorial.hint).toBe('throttle');
    s.ended = true;
    play(0.2);
    expect(tutorial.hint).toBeNull();
  });
});
