/** Mesure les performances de chaque voiture sur la piste d'essai : `npx tsx tools/measure.ts`. */
import { BASTION, INTERCEPTOR, MARLO, PATROL, PICO, VESPER, type VehicleSpec } from '../src/config/vehicles';
import { accelerate, bench, brakingDistance, pedals, topSpeed } from '../tests/helpers/track';

const cars: VehicleSpec[] = [MARLO, PICO, BASTION, VESPER, PATROL, INTERCEPTOR];
const f = (v: number, d = 1): string => v.toFixed(d).padStart(7);

console.log('voiture        0-50   0-100   v.max  100-0 sec 100-0 pluie   g lat.  cercle 40 km/h');
for (const spec of cars) {
  let b = await bench({ spec });
  const t50 = accelerate(b, 50);
  b.free();
  b = await bench({ spec });
  const t100 = accelerate(b, 100);
  b.free();
  b = await bench({ spec });
  const vmax = topSpeed(b);
  b.free();
  b = await bench({ spec });
  const dry = brakingDistance(b, 100);
  b.free();
  b = await bench({ spec, wet: true });
  const wet = brakingDistance(b, 100);
  b.free();

  // Accélération latérale tenue : rayon stable, vitesse montée doucement.
  b = await bench({ spec });
  b.car.launchAt(14);
  let latG = 0;
  b.run(14, (t) => {
    pedals(b.car, b.car.speed < 18 ? 0.7 : 0.25, 0, Math.min(1, t));
    if (t > 5) latG = Math.max(latG, Math.abs(b.car.angVel.y * b.car.speed) / 9.81);
  });
  b.free();

  // Diamètre de braquage à faible allure.
  b = await bench({ spec });
  let minX = 0;
  let maxX = 0;
  b.run(16, () => {
    pedals(b.car, b.car.speed < 4 ? 0.3 : 0, 0, 1);
    minX = Math.min(minX, b.car.pos.x);
    maxX = Math.max(maxX, b.car.pos.x);
  });
  b.free();
  console.log(
    `${spec.id.padEnd(12)}${f(t50)} ${f(t100)} ${f(vmax)} ${f(dry.distance)}    ${f(wet.distance)}   ${f(latG, 2)}   ${f(maxX - minX)}`,
  );
}
