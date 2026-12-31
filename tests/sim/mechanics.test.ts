import { describe, expect, it } from 'vitest';
import { MECHANICS } from '../../src/config/mechanics';
import { MARLO, VESPER } from '../../src/config/vehicles';
import { puddleAt } from '../../src/physics/road';
import { accelerate, bench, brakingDistance, pedals } from '../helpers/track';

describe('mécanique', () => {
  it('le moteur s’emballe quand les roues patinent, sans dépasser le rupteur', async () => {
    const b = await bench({ spec: VESPER, surface: 'grass' });
    b.car.assists.tcs = false;
    pedals(b.car, 1);
    let top = 0;
    let cuts = 0;
    let before = 0;
    b.run(2, () => {
      const wheels = (b.car.speed / VESPER.wheelRadius) * VESPER.gearbox.ratios[0] * VESPER.gearbox.final * (60 / (2 * Math.PI));
      if (b.car.gear === 1) top = Math.max(top, b.car.rpm - wheels);
      if (b.car.rpm < before - 40) cuts++;
      before = b.car.rpm;
      expect(b.car.rpm).toBeLessThan(VESPER.engine.redline * 1.06);
    });
    expect(top).toBeGreaterThan(2000);
    expect(cuts).toBeGreaterThan(2);
    b.free();
  });

  it('le régime tombe à chaque rapport, puis l’embrayage recolle', async () => {
    const b = await bench();
    pedals(b.car, 1);
    b.run(12, () => b.car.gear === 2);
    const high = b.car.rpm;
    b.run(MARLO.gearbox.shiftTime + 0.3);
    expect(b.car.gear).toBe(2);
    expect(b.car.rpm).toBeLessThan(high - 1500);
    expect(b.car.rpm).toBeGreaterThan(2800);
    b.free();
  });

  it('tient le ralenti à l’arrêt, sans avancer', async () => {
    const b = await bench();
    pedals(b.car, 0);
    b.run(4);
    expect(Math.abs(b.car.rpm - MARLO.engine.idle)).toBeLessThan(90);
    expect(Math.abs(b.car.speed)).toBeLessThan(0.01);
    b.free();
  });

  it('équipe et butin ralentissent la voiture et allongent son freinage', async () => {
    const light = await bench();
    const a = { go: accelerate(light, 80), stop: brakingDistance(light, 80).distance };
    light.free();
    const heavy = await bench();
    heavy.car.setCargo(300, -0.8);
    heavy.run(1.5);
    const c = { go: accelerate(heavy, 80), stop: brakingDistance(heavy, 80).distance };
    // L'arrière s'est écrasé sous la charge.
    expect(heavy.car.totalMass).toBe(MARLO.mass + 300);
    expect(c.go).toBeGreaterThan(a.go * 1.12);
    expect(c.stop).toBeGreaterThan(a.stop);
    heavy.free();
  });

  it('les freins chauffent et la pédale s’allonge après plusieurs gros freinages, puis ils refroidissent', async () => {
    const b = await bench();
    const first = brakingDistance(b, 150).distance;
    let last = first;
    for (let i = 0; i < 3; i++) last = brakingDistance(b, 150).distance;
    expect(b.car.brakeHeat).toBeGreaterThan(MECHANICS.brakes.fadeFrom);
    expect(last).toBeGreaterThan(first * 1.04);
    pedals(b.car, 0);
    b.run(45);
    expect(b.car.brakeHeat).toBeLessThan(0.25);
    b.free();
  });

  it('une glissade prolongée chauffe les pneus et leur retire de l’adhérence', async () => {
    const b = await bench({ spec: VESPER });
    b.car.assists.tcs = false;
    b.car.assists.countersteer = false;
    b.car.launchAt(12);
    pedals(b.car, 1, 0, 1);
    b.run(6);
    const rear = Math.max(b.car.wheels[2].heat, b.car.wheels[3].heat);
    expect(rear).toBeGreaterThan(0.6);
    pedals(b.car, 0, 1);
    b.run(25);
    expect(Math.max(b.car.wheels[2].heat, b.car.wheels[3].heat)).toBeLessThan(0.2);
    b.free();
  });

  it('les flaques font flotter les pneus à grande vitesse seulement, et seulement sous la pluie', async () => {
    let wet = 0;
    for (let i = 0; i < 4000; i++) if (puddleAt((i % 63) * 1.7, Math.floor(i / 63) * 1.9) > 0.5) wet++;
    expect(wet / 4000).toBeGreaterThan(0.03);
    expect(wet / 4000).toBeLessThan(0.35);
    const b = await bench({ wet: true });
    b.car.launchAt(8);
    pedals(b.car, 0.4);
    b.run(2, () => void expect(b.car.speed).toBeLessThan(MECHANICS.puddle.from));
    b.car.launchAt(38);
    let water = 0;
    b.run(2, () => void (water = Math.max(water, ...b.car.wheels.map((w) => w.water))));
    expect(water).toBeGreaterThan(0.5);
    b.free();
    const dry = await bench();
    dry.car.launchAt(38);
    dry.run(2, () => void expect(Math.max(...dry.car.wheels.map((w) => w.water))).toBe(0));
    dry.free();
  });

  it('une roue faussée tire la voiture et la freine', async () => {
    const travel = async (toe: number): Promise<{ side: number; far: number }> => {
      const b = await bench();
      b.car.condition.toe[0] = toe;
      b.car.launchAt(20);
      pedals(b.car, 0);
      b.run(4);
      const r = { side: Math.abs(b.car.pos.x), far: b.car.pos.z };
      b.free();
      return r;
    };
    const straight = await travel(0);
    const bent = await travel(MECHANICS.bent.toe);
    expect(straight.side).toBeLessThan(0.05);
    expect(bent.side).toBeGreaterThan(0.6);
    expect(bent.far).toBeLessThan(straight.far - 0.5);
  });

  it('l’aspiration d’une voiture devant fait gagner de la vitesse', async () => {
    const speed = async (draft: number): Promise<number> => {
      const b = await bench();
      b.car.launchAt(42);
      pedals(b.car, 1);
      b.run(12, () => void (b.car.draft = draft));
      const v = b.car.speedKmh;
      b.free();
      return v;
    };
    expect(await speed(1)).toBeGreaterThan((await speed(0)) + 5);
  });

  it('le correcteur de trajectoire freine des roues : la voiture ralentit davantage qu’en ligne droite', async () => {
    const b = await bench();
    b.car.launchAt(25);
    pedals(b.car, 0.3, 0, 1);
    let left = 0;
    let right = 0;
    b.run(0.35);
    pedals(b.car, 0.6, 0, 0.6, 1);
    b.run(0.3);
    pedals(b.car, 0.6, 0, -0.2);
    b.run(1, () => {
      left = Math.max(left, b.car.wheels[0].slipLong < 0 ? -b.car.wheels[0].slipLong : 0);
      right = Math.max(right, b.car.wheels[1].slipLong < 0 ? -b.car.wheels[1].slipLong : 0);
    });
    // La voiture part vers la droite : c'est la roue avant gauche qui est freinée.
    expect(left).toBeGreaterThan(right * 1.5);
    b.free();
  });
});
