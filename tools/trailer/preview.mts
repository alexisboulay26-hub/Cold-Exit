/**
 * Plans de l'aperçu de CrazyGames, muet et sans texte : le même film en paysage et en portrait. Le premier plan sert
 * aussi de vignette : l'aperçu démarre exactement sur elle. Plusieurs plans viennent de la bande-annonce, raccourcis.
 */
import { SHOTS, type Shot } from './shots.mjs';

/** Plan de la bande-annonce, avec une autre durée. */
const again = (name: string, seconds: number): Shot => {
  const shot = SHOTS.find((s) => s.name === name);
  if (!shot) throw new Error(`plan inconnu : ${name}`);
  return { ...shot, seconds };
};

export const PREVIEW: Shot[] = [
  {
    // Vignette : il glisse vers la caméra, toute la police derrière lui. Puis l'image s'anime au ralenti.
    name: 'cover',
    query: 'fuite=5&heure=night&pluie&niveau=3&voiture=vesper',
    seconds: 2,
    preroll: 0.62,
    setup(k) {
      k.begin(5, { force: k.full });
      k.skip(60, () => k.run.police.mode === 'pursuit');
      k.run.setCrowd(0, 0);
      const { car } = k.run;
      car.assists.tcs = false;
      car.assists.esc = false;
      car.teleport(56, 0.05, -258, 0);
      car.launchAt(21);
      k.cops([[4.6, 5], [6.2, -4.9], [10.5, 1.2], [13, 5.4], [15, -4.4], [20, 1.6], [26, -3], [31, 4.5]], 21.5);
      // Arrêtée, la fumée des pneus barrait les portières : elle ne monte qu'une fois l'image en mouvement.
      k.view.effects.density = 0;
    },
    drive(k) {
      if (k.t) k.view.effects.density = k.engine.stage.spec.particles;
      return { throttle: 1, brake: 0, steer: 1, handbrake: 1, analogSteer: true };
    },
    pace: (k) => k.lerp(0.2, 0.6, k.ease(0.3, 1.5, k.t)),
    camera(k) {
      const u = k.t / k.seconds;
      k.look(k.at(k.lerp(5.5, 7.2, u), k.lerp(-1.5, 1.6, u), k.lerp(0.85, 1.6, u), 0), k.at(-3, k.lerp(0.35, 0, u), k.lerp(1.1 + 0.55 * k.tall, 0.9 + 0.3 * k.tall, u), 0), 72 - 5 * k.tall, 0.02 * u, k.lerp(-3, 2, u));
    },
  },
  {
    // En plein jour, dans la circulation, vu comme dans le jeu.
    name: 'day',
    query: 'fuite=5&heure=day&niveau=3&voiture=marlo',
    seconds: 2,
    preroll: 0.3,
    setup(k) {
      k.begin(5, { force: k.full });
      k.skip(60, () => k.run.police.mode === 'pursuit');
      const { car } = k.run;
      car.teleport(54.5, 0.05, -250, 0);
      // La circulation de ce quartier a le temps d'arriver.
      k.skip(2.5);
      car.teleport(54.5, 0.05, -250, 0);
      car.launchAt(25);
      k.cops([[-4.5, 4.2], [-14, -4], [7, 2.6], [13, -2]], 25);
    },
    drive: (k) => ({ throttle: 1, brake: 0, steer: Math.max(-1, Math.min(1, (k.run.car.pos.x - 54 + 1.6 * Math.sin(k.t * 2.6)) * 0.14 + k.run.car.yaw * 2)), handbrake: 0, analogSteer: true }),
    camera(k) {
      const u = k.t / k.seconds;
      k.look(k.at(k.lerp(-7, -5.8, u), k.lerp(-1.4, 0.8, u), k.lerp(2.1, 1.7, u), 0), k.at(9, k.lerp(0.9, 0, u), 1, 0), 80, 0.04, k.lerp(-3, 3, u));
    },
  },
  again('rush', 1.6),
  again('tunnel', 1.6),
  again('drift', 1.6),
  again('cars', 2),
  {
    // Sur le capot : il slalome entre les voitures de police posées en travers.
    name: 'hood',
    query: 'fuite=5&heure=night&pluie&niveau=3&voiture=tonnerre',
    seconds: 1.8,
    setup(k) {
      k.begin(5, { force: k.full });
      k.skip(60, () => k.run.police.mode === 'pursuit');
      k.run.setCrowd(0, 0);
      const { car, police } = k.run;
      car.teleport(56, 0.05, -330, 0);
      car.launchAt(27);
      police.units.forEach((u: any, i: number) => {
        const side = i % 2 ? -1 : 1;
        u.deploy(56 + side * 3.9, 0, -330 + 17 + i * 12, Math.PI + side * 0.75, 0, 'roadblock');
        u.siren = u.beacons = true;
      });
    },
    drive(k) {
      const { car } = k.run;
      const aim = 56 + 2 * Math.cos(((car.pos.z + 313) / 12) * Math.PI) * -1;
      return { throttle: 0.8, brake: 0, steer: Math.max(-1, Math.min(1, (car.pos.x - aim) * 0.16 + car.yaw * 1.8)), handbrake: 0, analogSteer: true };
    },
    camera(k) {
      const u = k.t / k.seconds;
      k.look(k.at(-0.3, 0, 1.5), k.at(20, 0, 1), 88, 0.04, k.lerp(-2, 2, u));
    },
  },
  again('air', 1.6),
  {
    ...again('block', 3.2),
    // Même mouvement que la bande-annonce, plus près de l'axe en portrait : la voiture sortait de l'image.
    camera(k) {
      const { b } = k;
      const side = Math.sign(b.gapX - b.x) || 1;
      const u = k.ease(b.z - 30, b.z + 6, k.view.pose.pos.z);
      const near = 1 - 0.5 * k.tall;
      k.look(k.at(k.lerp(-6.2, -5, u), -side * k.lerp(1.2, 2.6, u) * near, k.lerp(1.5, 1, u), 0), k.at(9, -side * (k.lerp(0.9, 0.2, u) - 0.6 * k.tall), k.lerp(0.9, 0.7, u), 0), k.lerp(66, 82, u), 0.05, -side * k.lerp(1, 7, u));
    },
  },
];
