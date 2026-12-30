/** Comportement dynamique, conduit au clavier : `npx tsx tools/handling.ts [voiture] [wet]`. */
import { PLAYER_CARS, POLICE_CARS, type VehicleSpec } from '../src/config/vehicles';
import { bench, pedals } from '../tests/helpers/track';
import { KeyboardDriver } from '../tests/helpers/keyboard';

const all: Record<string, VehicleSpec> = { ...PLAYER_CARS, ...POLICE_CARS };
const spec = all[process.argv[2] ?? 'marlo'];
const wet = process.argv.includes('wet');
const deg = (r: number): string => ((r * 180) / Math.PI).toFixed(1).padStart(6);
const n = (v: number, d = 2): string => v.toFixed(d).padStart(6);
const beta = (c: { lateral: number; speed: number }): number => Math.atan2(c.lateral, Math.max(Math.abs(c.speed), 1));

console.log(`== ${spec.id} ${wet ? '(pluie)' : ''}`);

console.log('\n-- Touche gauche maintenue 3 s, gaz maintenus');
for (const kmh of [40, 60, 90, 130, 160]) {
  const b = await bench({ spec, wet });
  const k = new KeyboardDriver();
  b.car.launchAt(kmh / 3.6);
  let maxYaw = 0;
  let maxBeta = 0;
  let minUp = 1;
  const yaw: string[] = [];
  b.run(3, (t) => {
    k.apply(b.car, { up: true, left: true });
    maxYaw = Math.max(maxYaw, Math.abs(b.car.angVel.y));
    maxBeta = Math.max(maxBeta, Math.abs(beta(b.car)));
    const { x, z } = b.car.rot;
    minUp = Math.min(minUp, 1 - 2 * (x * x + z * z));
    if (Math.round(t * 60) % 18 === 0) yaw.push(b.car.angVel.y.toFixed(2));
  });
  const radius = Math.hypot(b.car.vel.x, b.car.vel.z) / Math.max(0.01, Math.abs(b.car.angVel.y));
  console.log(`${String(kmh).padStart(3)} km/h  dérive max ${deg(maxBeta)}°  roulis ${deg(Math.acos(minUp))}°  fin ${n(b.car.speedKmh, 0)} km/h, rayon ${n(radius, 0)} m | lacet ${yaw.join(' ')}`);
  b.free();
}

for (const [kmh, hold] of [[50, 0.35], [70, 0.35], [70, 0.6], [100, 0.4]]) {
  console.log(`\n-- Frein à main ${hold} s à ${kmh} km/h, touche gauche 0,9 s, puis le joueur contrebraque et remet les gaz`);
  const b = await bench({ spec, wet });
  const k = new KeyboardDriver();
  b.car.launchAt(kmh / 3.6);
  const line: string[] = [];
  const yaw0 = b.car.yaw;
  let peak = 0;
  b.run(4, (t) => {
    const s = beta(b.car);
    const sliding = Math.abs(s) > 0.16 && t > 0.9;
    // Dérive négative : l'arrière part à gauche... le joueur tourne du côté où la voiture glisse.
    k.apply(b.car, { up: t > 0.75, left: t < 0.9 || (sliding && s > 0), right: sliding && s < 0, hand: t > 0.2 && t < 0.2 + hold });
    peak = Math.max(peak, Math.abs(s));
    if (Math.round(t * 60) % 24 === 0) line.push(`${t.toFixed(1)}s ${b.car.speedKmh.toFixed(0)}km/h dér${deg(s)}° cap${deg(b.car.yaw - yaw0)}°`);
  });
  console.log(line.join(' | '));
  console.log(`dérive max ${deg(peak)}°, cap final ${deg(b.car.yaw - yaw0)}°, vitesse ${n(b.car.speedKmh, 0)} km/h`);
  b.free();
}

console.log('\n-- Esquive à 110 km/h : gauche 0,35 s, droite 0,6 s, gauche 0,3 s');
{
  const b = await bench({ spec, wet });
  const k = new KeyboardDriver();
  b.car.launchAt(110 / 3.6);
  let peak = 0;
  let side = 0;
  b.run(4, (t) => {
    k.apply(b.car, { up: true, left: t < 0.35 || (t > 0.95 && t < 1.25), right: t >= 0.35 && t <= 0.95 });
    peak = Math.max(peak, Math.abs(beta(b.car)));
    side = Math.max(side, Math.abs(b.car.pos.x));
  });
  console.log(`dérive max ${deg(peak)}°, finale ${deg(beta(b.car))}°, écart latéral ${n(side, 1)} m, vitesse ${n(b.car.speedKmh, 0)}`);
  b.free();
}

console.log('\n-- À l’arrêt, sans commande, 8 s');
{
  const b = await bench({ spec, wet });
  b.car.launchAt(15);
  pedals(b.car, 0, 1);
  b.run(10, () => b.car.speed < 0.05);
  pedals(b.car, 0, 0);
  b.run(1.5);
  const { x, y, z } = b.car.pos;
  let shake = 0;
  let vmax = 0;
  b.run(8, () => {
    shake = Math.max(shake, Math.hypot(b.car.pos.x - x, b.car.pos.y - y, b.car.pos.z - z));
    vmax = Math.max(vmax, Math.hypot(b.car.vel.x, b.car.vel.y, b.car.vel.z));
  });
  console.log(`déplacement max ${(shake * 1000).toFixed(3)} mm, vitesse max ${(vmax * 1000).toFixed(3)} mm/s`);
  b.free();
}
