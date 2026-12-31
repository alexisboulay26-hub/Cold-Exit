import { describe, expect, it } from 'vitest';
import { FILTER } from '../../src/config/physics';
import { BASTION, MARLO, PICO, PLAYER_CARS, VESPER, type VehicleSpec } from '../../src/config/vehicles';
import { yawQuat } from '../../src/core/math';
import { KeyboardDriver } from '../helpers/keyboard';
import { accelerate, bench, brakingDistance, pedals, topSpeed, type Bench } from '../helpers/track';

const upright = (b: Bench): number => {
  const { x, z } = b.car.rot;
  return 1 - 2 * (x * x + z * z);
};

describe('Marlo 90 : mesures de la section 5', () => {
  it('0 à 100 km/h en 9 à 11 s', async () => {
    const b = await bench();
    const t = accelerate(b, 100);
    expect(t).toBeGreaterThanOrEqual(9);
    expect(t).toBeLessThanOrEqual(11);
    b.free();
  });

  it('vitesse maximale entre 185 et 195 km/h', async () => {
    const b = await bench();
    const v = topSpeed(b);
    expect(v).toBeGreaterThanOrEqual(185);
    expect(v).toBeLessThanOrEqual(195);
    b.free();
  });

  it('freinage 100 à 0 sur sol sec en 38 à 44 m, droit', async () => {
    const b = await bench();
    const r = brakingDistance(b, 100);
    expect(r.distance).toBeGreaterThanOrEqual(38);
    expect(r.distance).toBeLessThanOrEqual(44);
    expect(r.drift).toBeLessThan(0.3);
    b.free();
  });

  it('freinage 100 à 0 sous la pluie en 54 à 64 m', async () => {
    const b = await bench({ wet: true });
    const r = brakingDistance(b, 100);
    expect(r.distance).toBeGreaterThanOrEqual(54);
    expect(r.distance).toBeLessThanOrEqual(64);
    b.free();
  });

  it('freine plus long sans antiblocage, et sur l’herbe', async () => {
    const reference = await bench();
    const abs = brakingDistance(reference, 100).distance;
    reference.free();
    const locked = await bench();
    locked.car.assists.abs = false;
    expect(brakingDistance(locked, 100).distance).toBeGreaterThan(abs * 1.08);
    locked.free();
    const grass = await bench({ surface: 'grass' });
    expect(brakingDistance(grass, 100).distance).toBeGreaterThan(abs * 1.5);
    grass.free();
  });
});

describe('stabilité', () => {
  it.each(Object.values(PLAYER_CARS).map((s) => [s.id, s] as const))('%s ne tremble pas à l’arrêt', async (_id, spec) => {
    const b = await bench({ spec });
    b.car.launchAt(14);
    pedals(b.car, 0, 1);
    b.run(8, () => b.car.speed < 0.05);
    pedals(b.car, 0);
    b.run(1.5);
    const { x, y, z } = b.car.pos;
    let moved = 0;
    let fastest = 0;
    b.run(6, () => {
      moved = Math.max(moved, Math.hypot(b.car.pos.x - x, b.car.pos.y - y, b.car.pos.z - z));
      fastest = Math.max(fastest, Math.hypot(b.car.vel.x, b.car.vel.y, b.car.vel.z));
    });
    expect(moved).toBeLessThan(0.001);
    expect(fastest).toBeLessThan(0.005);
    b.free();
  });

  it('tient dans une pente de 14 % sans reculer', async () => {
    const angle = Math.atan(0.14);
    const b = await bench({
      y: 0.4,
      build: (p) =>
        void p.addGroundBox({ x: 0, y: -0.3, z: 0 }, { x: 30, y: 0.5, z: 30 }, 'asphalt', { x: Math.sin(-angle / 2), y: 0, z: 0, w: Math.cos(-angle / 2) }),
    });
    b.run(2);
    const { x, z } = b.car.pos;
    b.run(5);
    expect(Math.hypot(b.car.pos.x - x, b.car.pos.z - z)).toBeLessThan(0.05);
    b.free();
  });

  it.each([
    ['marlo', MARLO],
    ['pico', PICO],
    ['bastion', BASTION],
    ['vesper', VESPER],
  ] as [string, VehicleSpec][])('%s ne bascule pas en virage, même volant à fond', async (_id, spec) => {
    for (const kmh of [40, 80, 130]) {
      const b = await bench({ spec });
      const k = new KeyboardDriver();
      b.car.launchAt(kmh / 3.6);
      let lowest = 1;
      b.run(4, (t) => {
        k.apply(b.car, { up: true, left: t < 1.6, right: t >= 1.6 });
        lowest = Math.min(lowest, upright(b));
      });
      expect(lowest).toBeGreaterThan(Math.cos((12 * Math.PI) / 180));
      expect(b.car.rightings).toBe(0);
      b.free();
    }
  });

  it('ne serpente pas à 130 km/h, direction maintenue', async () => {
    const b = await bench();
    const k = new KeyboardDriver();
    b.car.launchAt(130 / 3.6);
    b.run(1, () => k.apply(b.car, { up: true, left: true }));
    let min = Infinity;
    let max = 0;
    b.run(2.5, () => {
      k.apply(b.car, { up: true, left: true });
      min = Math.min(min, b.car.angVel.y);
      max = Math.max(max, b.car.angVel.y);
    });
    expect(min).toBeGreaterThan(max * 0.75);
    b.free();
  });

  it('rattrape une glissade au frein à main bref, et fait demi-tour s’il est long', async () => {
    const slide = async (hold: number): Promise<{ peak: number; heading: number; end: number }> => {
      const b = await bench();
      const k = new KeyboardDriver();
      b.car.launchAt(70 / 3.6);
      let peak = 0;
      const beta = (): number => Math.atan2(b.car.lateral, Math.max(Math.abs(b.car.speed), 1));
      b.run(4, (t) => {
        const s = beta();
        const sliding = Math.abs(s) > 0.16 && t > 0.9;
        k.apply(b.car, { up: t > 0.75, left: t < 0.9 || (sliding && s > 0), right: sliding && s < 0, hand: t > 0.2 && t < 0.2 + hold });
        peak = Math.max(peak, Math.abs(s));
      });
      const r = { peak: (peak * 180) / Math.PI, heading: Math.abs((b.car.yaw * 180) / Math.PI), end: Math.abs(beta()) };
      b.free();
      return r;
    };
    const short = await slide(0.35);
    expect(short.peak).toBeGreaterThan(20);
    expect(short.peak).toBeLessThan(55);
    expect(short.end).toBeLessThan(0.05);
    const long = await slide(0.65);
    expect(long.heading).toBeGreaterThan(110);
  });
});

describe('collisions', () => {
  it('ne traverse pas un mur à 190 km/h, de face ou de biais, même mince', async () => {
    for (const thickness of [1, 0.3]) {
      for (const deg of [0, 20, 45, 70]) {
        const yaw = (deg * Math.PI) / 180;
        const b = await bench({
          yaw,
          build: (p) => void p.addWallBox({ x: 0, y: 3, z: 60 }, { x: 400, y: 3, z: thickness / 2 }),
        });
        b.car.launchAt(190 / 3.6);
        let far = 0;
        let hit = 0;
        b.run(6, () => {
          pedals(b.car, 1);
          far = Math.max(far, b.car.pos.z);
          hit = Math.max(hit, b.car.impact.impulse);
        });
        expect(far).toBeLessThan(60 - thickness / 2);
        expect(hit).toBeGreaterThan(1000);
        b.free();
      }
    }
  });

  it('glisse le long d’un mur touché à 12° au lieu de s’y planter', async () => {
    const b = await bench({
      yaw: (12 * Math.PI) / 180,
      build: (p) => void p.addWallBox({ x: 6, y: 3, z: 200 }, { x: 0.5, y: 3, z: 400 }),
    });
    b.car.launchAt(80 / 3.6);
    b.run(2, () => pedals(b.car, 0.5));
    expect(b.car.speedKmh).toBeGreaterThan(55);
    b.free();
  });

  it('monte un trottoir de 13 cm à 50 km/h sans décoller ni se bloquer', async () => {
    const b = await bench({ build: (p) => void p.addGroundBox({ x: 0, y: 0.065, z: 45 }, { x: 40, y: 0.065, z: 30 }, 'sidewalk') });
    b.car.launchAt(50 / 3.6);
    let highest = 0;
    b.run(2.5, () => {
      pedals(b.car, 0.4);
      highest = Math.max(highest, b.car.pos.y);
    });
    expect(highest).toBeLessThan(0.36);
    expect(b.car.speedKmh).toBeGreaterThan(42);
    b.free();
  });

  it('retombe d’un tremplin et continue de rouler', async () => {
    const a = Math.atan(0.22);
    const b = await bench({
      build: (p) => void p.addGroundBox({ x: 0, y: 0.4, z: 40 }, { x: 6, y: 0.4, z: 8 }, 'wood', { x: Math.sin(-a / 2), y: 0, z: 0, w: Math.cos(-a / 2) }),
    });
    b.car.launchAt(90 / 3.6);
    let air = 0;
    b.run(5, () => {
      pedals(b.car, 0.6);
      if (b.car.groundedWheels === 0) air += 1 / 60;
    });
    expect(air).toBeGreaterThan(0.25);
    expect(upright(b)).toBeGreaterThan(0.98);
    expect(b.car.speedKmh).toBeGreaterThan(50);
    b.free();
  });

  it('se remet sur ses roues après un tonneau', async () => {
    const b = await bench();
    const q = yawQuat(0);
    b.car.body.setTranslation({ x: 0, y: 1.6, z: 0 }, true);
    b.car.body.setRotation({ x: q.x, y: q.y, z: 1, w: 0.02 }, true);
    pedals(b.car, 0);
    b.run(6);
    expect(upright(b)).toBeGreaterThan(0.98);
    b.free();
  });
});

describe('transmission', () => {
  it('passe la marche arrière frein maintenu, puis repart en avant', async () => {
    const b = await bench();
    b.run(3, () => pedals(b.car, 0, 1));
    expect(b.car.gear).toBe(-1);
    expect(b.car.speed).toBeLessThan(-3);
    b.run(3, () => pedals(b.car, 1));
    expect(b.car.gear).toBeGreaterThanOrEqual(1);
    expect(b.car.speed).toBeGreaterThan(3);
    b.free();
  });

  it('monte les cinq rapports sans hésiter', async () => {
    const b = await bench();
    const gears: number[] = [];
    b.run(60, () => {
      pedals(b.car, 1);
      if (gears[gears.length - 1] !== b.car.gear) gears.push(b.car.gear);
    });
    expect(gears).toEqual([1, 2, 3, 4, 5]);
    b.free();
  });

  it('reste immobile, moteur libre, quand la voiture est maintenue', async () => {
    const b = await bench();
    b.car.held = true;
    b.run(2, () => pedals(b.car, 1));
    expect(b.car.speedKmh).toBeLessThan(0.05);
    expect(b.car.rpm).toBeGreaterThan(4500);
    b.free();
  });
});

describe('déterminisme', () => {
  it.each([['Marlo au sec', { spec: MARLO, wet: false }], ['Marlo sous la pluie', { spec: MARLO, wet: true }], ['Vesper sous la pluie', { spec: VESPER, wet: true }]] as const)('grimpe une pente d’herbe de 16 %% sans rester planté : %s', async (_name, { spec, wet }) => {
    const slope = Math.atan(0.16);
    const b = await bench({
      spec,
      wet,
      y: 0.05,
      build: (p) => p.addGroundBox({ x: 0, y: 0, z: 0 }, { x: 60, y: 0.5, z: 400 }, 'grass', { x: Math.sin(-slope / 2), y: 0, z: 0, w: Math.cos(slope / 2) }),
    });
    b.car.teleport(0, 0.6, 0, 0);
    b.run(1);
    pedals(b.car, 1);
    b.run(6);
    expect(b.car.pos.y).toBeGreaterThan(1.8);
    expect(b.car.speedKmh).toBeGreaterThan(12);
    b.free();
  });

  it('rejoue exactement le même trajet avec les mêmes commandes', async () => {
    const run = async (): Promise<number[]> => {
      const b = await bench({ build: (p) => void p.addWallBox({ x: 0, y: 2, z: 90 }, { x: 60, y: 2, z: 1 }, 0.2, FILTER.building) });
      const k = new KeyboardDriver();
      b.run(9, (t) => k.apply(b.car, { up: t < 6, left: t % 2 < 0.4, right: t % 2 > 1.2, hand: t > 4 && t < 4.4 }));
      const r = [b.car.pos.x, b.car.pos.y, b.car.pos.z, b.car.yaw, b.car.speed];
      b.free();
      return r;
    };
    expect(await run()).toEqual(await run());
  });
});
