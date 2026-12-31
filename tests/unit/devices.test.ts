import { describe, expect, it } from 'vitest';
import { AutoQuality, guessLevel, isSoftware, levelBelow, stepFromProbe, type Device } from '../../src/app/autoQuality';
import { INPUT, PAD } from '../../src/config/input';
import { AUTO, PROBE, QUALITY, renderRatio, RESCUE, TRIMS, trimmed, trimsOf, type QualityLevel } from '../../src/config/quality';
import { Pad, stick, trigger, type PadState } from '../../src/input/pad';

/** Fait défiler des images d'une durée donnée. Renvoie le nombre de changements. */
function run(q: AutoQuality, seconds: number, fps: number | ((q: AutoQuality) => number)): number {
  let changes = 0;
  for (let t = 0; t < seconds; ) {
    const dt = 1 / (typeof fps === 'number' ? fps : fps(q));
    if (q.frame(dt)) changes++;
    t += dt;
  }
  return changes;
}

describe('qualité automatique', () => {
  const desktop: Device = { touch: false, cores: 8, memory: 8, gpu: 'ANGLE (NVIDIA GeForce RTX 3060)' };

  it('devine un niveau de départ prudent', () => {
    expect(guessLevel(desktop)).toBe('high');
    expect(guessLevel({ ...desktop, gpu: 'Intel(R) UHD Graphics 620' })).toBe('medium');
    expect(guessLevel({ ...desktop, touch: true })).toBe('low');
    expect(guessLevel({ ...desktop, gpu: 'Google SwiftShader' })).toBe('low');
  });

  it('baisse dans l’ordre demandé, sans toucher au reste', () => {
    const order = ['resolution', 'shadows', 'particles', 'distance', 'traffic'] as const;
    let reached = 0;
    for (let i = 1; i < TRIMS.length; i++) {
      const moved = order.filter((k) => TRIMS[i][k] !== TRIMS[i - 1][k]);
      expect(moved).toHaveLength(1);
      expect(TRIMS[i][moved[0]]).toBeLessThan(TRIMS[i - 1][moved[0]]);
      expect(order.indexOf(moved[0])).toBeGreaterThanOrEqual(reached);
      reached = order.indexOf(moved[0]);
    }
    expect(reached).toBe(order.length - 1);
    const s = trimmed('medium', TRIMS[TRIMS.length - 1]);
    expect(s.traffic).toBeLessThan(QUALITY.medium.traffic);
    expect(s.hdr).toBe(QUALITY.medium.hdr);
  });

  it('attend une confirmation avant de baisser, et ignore un à-coup', () => {
    const q = new AutoQuality('auto', 'high');
    run(q, AUTO.settle + 0.1, 60);
    run(q, AUTO.window * 1.1, 40);
    run(q, 6, 60);
    expect(q.step).toBe(0);
    // À 40 images par seconde, deux crans suffisent : on y va d'un coup.
    run(q, AUTO.window * 2.2 + 0.1, 40);
    expect(q.step).toBe(2);
    // À peine trop lent : un seul.
    const p = new AutoQuality('auto', 'high');
    run(p, AUTO.settle + AUTO.window * 2.2 + 0.1, 50);
    expect(p.step).toBe(1);
  });

  it('va tout de suite au bon cran quand c’est très lent', () => {
    const q = new AutoQuality('auto', 'low');
    // Une machine dont la durée d'image suit les coûts estimés : 80 ms au plus beau.
    const fps = (a: AutoQuality): number => Math.min(60, 1000 / (80 * trimsOf(a.level)[a.step].cost));
    run(q, 6, fps);
    expect(fps(q)).toBeGreaterThan(50);
    expect(q.level).toBe('low');
  });

  it('suit un écran rapide avec deux crans de résolution au plus, et pas au doigt', () => {
    const slow = (a: AutoQuality): number => 95 + a.step * 12;
    const screen = (a: AutoQuality): number => (a.step ? slow(a) : 95);
    const q = new AutoQuality('auto', 'high');
    // L'écran montre qu'il peut 144 images, puis la scène se charge.
    run(q, 3, 144);
    run(q, 60, screen);
    expect(q.step).toBeGreaterThan(0);
    expect(q.step).toBeLessThanOrEqual(AUTO.fast.steps);
    const phone = new AutoQuality('auto', 'low', 0, true);
    run(phone, 3, 120);
    run(phone, 60, screen);
    expect(phone.step).toBe(0);
  });

  it('se stabilise sans va-et-vient quand un cran suffit de justesse', () => {
    const q = new AutoQuality('auto', 'high');
    // Lent aux deux premiers crans, fluide ensuite : la remontée échoue à chaque fois.
    const changes = run(q, 600, (a) => (a.step < 2 ? 40 - (2 - a.step) * 4 : 60));
    expect(q.step).toBe(2);
    expect(changes).toBeLessThan(14);
  });

  it('remonte quand la machine a de nouveau de la marge', () => {
    const q = new AutoQuality('auto', 'medium');
    run(q, 12, (a) => 30 + a.step * 4);
    expect(q.step).toBeGreaterThan(1);
    run(q, 240, 60);
    expect(q.step).toBe(0);
  });

  it('n’insiste pas si baisser ne change rien : écran limité à 30 images', () => {
    const q = new AutoQuality('auto', 'high');
    run(q, 120, 30);
    expect(q.settled).toBe(true);
    expect(q.step).toBe(0);
  });

  it('ne change de niveau qu’entre deux décors', () => {
    const q = new AutoQuality('auto', 'high');
    run(q, 120, (a) => 16 + a.step * 3);
    expect(q.level).toBe('high');
    expect(q.drop).toBe(true);
    expect(q.between()).toBe(true);
    expect(q.level).toBe('medium');
    expect(q.between()).toBe(false);
  });

  it('mesure la machine au chargement et choisit un réglage tenable', () => {
    expect(stepFromProbe('high', 4)).toBe(0);
    expect(stepFromProbe('high', PROBE.budget * 1.25)).toBe(1);
    expect(stepFromProbe('high', 60)).toBeNull();
    expect(levelBelow('high')).toBe('medium');
    expect(levelBelow('low')).toBe('low');
    // Au niveau bas, il y a toujours une réponse, même sans carte graphique.
    expect(stepFromProbe('low', 400)).toBe(trimsOf('low').length - 1);
    expect(isSoftware({ ...desktop, gpu: 'Google SwiftShader' })).toBe(true);
    expect(isSoftware(desktop)).toBe(false);
  });

  it('garde en secours, au niveau bas, une image toujours plus petite', () => {
    let { cost, resolution } = TRIMS[TRIMS.length - 1];
    for (const t of RESCUE) {
      expect(t.cost).toBeLessThan(cost);
      expect(t.resolution).toBeLessThanOrEqual(resolution);
      expect(t.shadows).toBe(0);
      ({ cost, resolution } = t);
    }
    expect(trimsOf('high')).toHaveLength(TRIMS.length);
  });

  it('ne calcule jamais plus de pixels que prévu, du téléphone à la 8K', () => {
    const screens = [[667, 375, 2], [844, 390, 3], [1024, 768, 2], [1366, 768, 1], [1920, 1080, 1], [2560, 1440, 1.5], [3840, 2160, 1], [3440, 1440, 1], [3840, 2160, 2]] as const;
    for (const level of ['low', 'medium', 'high'] as QualityLevel[]) {
      const q = QUALITY[level];
      for (const [w, h, density] of screens) {
        const r = renderRatio(q, w, h, density, 1);
        expect(w * h * r * r).toBeLessThanOrEqual(q.megapixels * 1e6 * 1.001);
        expect(r).toBeLessThanOrEqual(Math.min(density, q.pixelRatio));
        const s = renderRatio(q, w, h, density, 0.3);
        expect(s).toBeLessThan(r);
        expect(w * h * s * s).toBeGreaterThan(0.1e6);
      }
    }
  });

  it('laisse le niveau choisi par le joueur', () => {
    const q = new AutoQuality('high', 'low');
    expect(run(q, 60, 12)).toBe(0);
    expect(q.level).toBe('high');
  });
});

describe('manette', () => {
  const state = (o: { down?: number[]; axes?: number[]; values?: Record<number, number> }): PadState => ({
    buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: o.down?.includes(i) ?? false, value: o.values?.[i] ?? (o.down?.includes(i) ? 1 : 0) })),
    axes: o.axes ?? [0, 0, 0, 0],
  });

  it('retire la zone morte et va jusqu’au bout', () => {
    expect(stick(INPUT.analogSteering.deadZone * 0.9)).toBeCloseTo(0);
    expect(stick(1)).toBe(1);
    expect(stick(-1)).toBe(-1);
    expect(stick(0.5)).toBeLessThan(0.5);
    expect(trigger(INPUT.triggerDeadZone / 2)).toBe(0);
    expect(trigger(1)).toBe(1);
  });

  it('suit le tableau des commandes', () => {
    const p = new Pad();
    p.update(0.016, state({ down: [PAD.handbrake, PAD.lookBack], values: { [PAD.throttle]: 0.8 }, axes: [-1, 0] }));
    expect(p.drive.throttle).toBeGreaterThan(0.7);
    expect(p.drive).toMatchObject({ steer: -1, handbrake: 1, lookBack: true });
    p.update(0.016, state({ down: [PAD.pause, PAD.lights] }));
    expect(p.presses).toMatchObject({ pause: true, lights: true });
    p.update(0.016, state({ down: [PAD.pause, PAD.lights] }));
    expect(p.presses).toMatchObject({ pause: false, lights: false });
  });

  it('répète un déplacement de menu après une attente', () => {
    const p = new Pad();
    const held = state({ down: [PAD.down] });
    const moves: number[] = [];
    for (let i = 0; i < 60; i++) {
      p.update(1 / 60, held);
      if (p.presses.move) moves.push(i);
    }
    expect(moves[0]).toBe(0);
    expect(moves[1] / 60).toBeCloseTo(INPUT.menu.first, 1);
    expect(moves.length).toBeGreaterThan(4);
  });

  it('n’utilise pas en conduite un bouton encore enfoncé en quittant un menu', () => {
    const p = new Pad();
    p.update(0.016, state({ down: [PAD.handbrake] }));
    p.release();
    p.update(0.016, state({ down: [PAD.handbrake] }));
    expect(p.drive.handbrake).toBe(0);
    p.update(0.016, state({}));
    p.update(0.016, state({ down: [PAD.handbrake] }));
    expect(p.drive.handbrake).toBe(1);
  });

  it('relâche tout quand la manette est débranchée', () => {
    const p = new Pad();
    p.update(0.016, state({ values: { [PAD.throttle]: 1 } }));
    p.update(0.016, null);
    expect(p.drive.throttle).toBe(0);
    expect(p.used).toBe(false);
  });
});
