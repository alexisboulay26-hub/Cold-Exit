/**
 * Plans des vidéos de présentation. Les fonctions s'exécutent dans la page du jeu : elles ne voient que `k`, la
 * boîte à outils de `film.mts`. Les durées tombent sur les temps de la musique.
 */
/** Musique : 150 battements par minute, soit 24 images à 60 images par seconde. */
export const BEAT = 0.4;
export const RATE = 48000;

/* eslint-disable @typescript-eslint/no-explicit-any */
type Kit = any;
export interface Shot {
  name: string;
  query: string;
  seconds: number;
  mute?: boolean;
  /** Mise en place, avant la première image. */
  setup(k: Kit): void | Promise<void>;
  /** Avant chaque image, puis avant chaque pas de simulation. */
  before?(k: Kit): void;
  step?(k: Kit): void;
  /** Commandes de la voiture ; sans elles, le pilote automatique conduit. */
  drive?(k: Kit): object | null;
  /** Vitesse du temps : 1, ou moins pour un ralenti. */
  pace?(k: Kit): number;
  camera(k: Kit): void;
  after?(k: Kit): void;
  /** Secondes de jeu avant la première image, caméra en place : la fumée et les gerbes sont déjà là. */
  preroll?: number;
  /** Plan dessiné à la place de l'image 3D. */
  paint?(k: Kit, c: CanvasRenderingContext2D, w: number, h: number): void;
}

export const SHOTS: Shot[] = [
  {
    // Ouverture : huit voitures de police derrière lui, puis la glisse au ralenti.
    name: 'hook',
    query: 'fuite=5&heure=night&pluie&niveau=3&voiture=vesper',
    seconds: 8 * BEAT,
    preroll: 0.35,
    setup(k) {
      k.begin(5, { force: k.full });
      k.skip(60, () => k.run.police.mode === 'pursuit');
      k.run.setCrowd(0, 0);
      k.run.car.teleport(56, 0.05, -258, 0);
      k.run.car.launchAt(26);
      k.cops([[9, 4.2], [10.5, -4.4], [16, 0], [20, 5], [22, -5], [28, 1.5], [33, -3], [37, 4]], 27);
      k.skip(0.05);
    },
    drive(k) {
      const { car } = k.run;
      const slide = k.t > 1.45;
      return { throttle: slide ? 0.5 : 1, brake: 0, steer: slide ? 1 : Math.max(-1, Math.min(1, (car.pos.x - 56) * 0.12 + car.yaw * 2)), handbrake: slide && k.t < 2.3 ? 1 : 0, analogSteer: true };
    },
    pace: (k) => k.lerp(1, 0.3, k.ease(2, 2.5, k.t)),
    camera(k) {
      const u = k.t / k.seconds;
      k.look(k.at(k.lerp(7.6, 6.4, u), k.lerp(-2.6, 2.2, u), k.lerp(2.5, 1.5, u), 0), k.at(-6, 0, k.lerp(0.5, 0.9, u), 0), k.lerp(74, 68, u), 0.035, k.lerp(-5, 4, u));
    },
  },
  {
    // L'équipe sort de la bijouterie et court jusqu'à la voiture.
    name: 'crew',
    query: 'fuite=5&heure=dusk&niveau=1&voiture=vesper',
    seconds: 8 * BEAT,
    async setup(k) {
      const plan = await k.mod('/src/gameplay/planning.ts');
      const { storyContract } = await k.mod('/src/gameplay/contracts.ts');
      const { StreetMemory } = await k.mod('/src/ai/memory.ts');
      const { world } = k.engine;
      const b = plan.brief(world.graph, world.city, storyContract(0), []);
      const { spec, condition } = k.R.run.setup;
      const setup = plan.planRun(b, plan.defaultChoice(b), { spec, condition }, { memory: new StreetMemory(world.graph.edges.length), watched: [], pressure: 0.5 }, 'film');
      Object.assign(setup, { night: false, rain: false, lights: true, wait: 4.6, alarmLead: 0 });
      k.begin(5, setup);
      k.door = setup.crew.points[0];
      k.skip(1.1);
    },
    drive: () => ({ throttle: 0, brake: 0, steer: 0, handbrake: 1, analogSteer: true }),
    camera(k) {
      const u = k.t / k.seconds;
      const { x, y, z } = k.view.pose.pos;
      const d = k.door;
      if (u >= 0.5) {
        // Ils sont à bord : les phares, prêt à partir.
        const v = u * 2 - 1;
        const street = Math.sign((d.x - x) * Math.cos(k.view.pose.yaw) - (d.z - z) * Math.sin(k.view.pose.yaw)) * -1;
        k.look(k.at(k.lerp(5.4, 4.3, v), street * k.lerp(1.9, 1.2, v), k.lerp(0.62, 0.5, v)), k.at(0.4, 0, 0.95), k.lerp(52, 47, v), 0.015, k.lerp(-5, -2, v));
        return;
      }
      // Derrière la voiture, côté rue : l'équipe court vers l'objectif.
      const l = Math.hypot(d.x - x, d.z - z) || 1;
      const [ux, uz] = [(d.x - x) / l, (d.z - z) / l];
      k.look([x - ux * k.lerp(3.9, 3.1, u) + uz * 0.6, y + k.lerp(2.15, 1.95, u), z - uz * k.lerp(3.9, 3.1, u) - ux * 0.6], [d.x, y + 0.75, d.z], k.lerp(64, 50, u), 0.02, k.lerp(4, 0, u));
    },
  },
  {
    // Départ : les roues patinent, la fumée monte.
    name: 'go',
    query: 'fuite=5&heure=dusk&niveau=3&voiture=vesper',
    seconds: 4 * BEAT,
    setup(k) {
      k.begin(5, { force: k.full });
      k.skip(4);
      k.run.setCrowd(0, 0);
      const { car } = k.run;
      car.teleport(56, 0.05, -120, 0);
      car.assists.tcs = false;
      car.assists.esc = false;
      const hands = { throttle: 0, brake: 1, steer: 0, handbrake: 1, analogSteer: true };
      for (let i = 0; i < 60; i++) k.engine.simulate(1 / 60, hands);
    },
    drive: (k) => ({ throttle: 1, brake: 0, steer: k.t < 0.7 ? 0.5 : -0.3, handbrake: 0, analogSteer: true }),
    camera(k) {
      const u = k.ease(0.2, 1.6, k.t);
      k.look([56 - 1.9, 0.42, -113], k.at(k.lerp(0.5, 1, u), 0, k.lerp(0.75, 0.7, u)), k.lerp(56, 78, u), 0.06, k.lerp(7, -7, u));
    },
  },
  {
    // Coude à coude : une voiture de police à sa hauteur, une autre dans ses roues.
    name: 'rush',
    query: 'fuite=5&heure=dusk&niveau=3&voiture=vesper',
    seconds: 4 * BEAT,
    preroll: 0.35,
    setup(k) {
      k.begin(5, { force: k.full });
      k.skip(60, () => k.run.police.mode === 'pursuit');
      k.run.setCrowd(0, 0);
      k.run.car.teleport(54, 0.05, -300, 0);
      k.run.car.launchAt(33);
      k.cops([[2.2, 3.1], [10, -0.6], [14, 4.5], [20, -3]], 34.5);
    },
    step(k) {
      // La voisine serre de plus en plus.
      const u = k.run.police.units[0];
      if (k.t < 1.2) u.ramming = 0.3;
    },
    drive: (k) => ({ throttle: 1, brake: 0, steer: Math.max(-1, Math.min(1, (k.run.car.pos.x - 54) * 0.1 + k.run.car.yaw * 2)), handbrake: 0, analogSteer: true }),
    camera(k) {
      const u = k.t / k.seconds;
      k.look(k.at(k.lerp(6.2, 5.2, u), k.lerp(0.2, 1.4, u), k.lerp(1.5, 1.1, u), 0), k.at(-3, 1.2, 0.7, 0), 78, 0.06, k.lerp(-8, 2, u));
    },
  },
  {
    // Le tunnel sous le canal : les gyrophares éclairent les murs.
    name: 'tunnel',
    query: 'fuite=5&heure=night&niveau=3&voiture=vesper',
    seconds: 4 * BEAT,
    setup(k) {
      k.begin(5, { force: k.full });
      k.skip(60, () => k.run.police.mode === 'pursuit');
      k.run.setCrowd(0, 0);
      const e = k.engine.world.graph.edges.find((o: any) => o.type === 'tunnel');
      const n = e.xs.length - 1;
      const way = e.xs[n] > e.xs[0] ? 1 : -1;
      const from = way > 0 ? 0 : n;
      const yaw = Math.atan2(way * (e.xs[n] - e.xs[0]), way * (e.zs[n] - e.zs[0]));
      k.line = { x: e.xs[from], z: e.zs[from], yaw };
      k.run.car.teleport(e.xs[from], e.ys[from] + 0.1, e.zs[from], yaw);
      k.run.car.launchAt(25);
      const { car, police } = k.run;
      [[9, 1.7], [12, -1.7], [19, 1.6], [23, -1.6]].forEach(([back, left], i) => {
        const x = car.pos.x - Math.sin(yaw) * back + Math.cos(yaw) * left;
        const z = car.pos.z - Math.cos(yaw) * back - Math.sin(yaw) * left;
        const y = k.engine.world.physics.groundHeight(x, car.pos.y + 1.5, z, 6) ?? car.pos.y;
        police.units[i].deploy(x, y, z, yaw, 25, 'pursuit');
        police.units[i].siren = police.units[i].beacons = true;
      });
    },
    drive(k) {
      const { car } = k.run;
      const off = (car.pos.x - k.line.x) * Math.cos(k.line.yaw) - (car.pos.z - k.line.z) * Math.sin(k.line.yaw);
      const turn = Math.atan2(Math.sin(car.yaw - k.line.yaw), Math.cos(car.yaw - k.line.yaw));
      return { throttle: 0.9, brake: 0, steer: Math.max(-1, Math.min(1, off * 0.12 + turn * 2)), handbrake: 0, analogSteer: true };
    },
    camera(k) {
      const u = k.t / k.seconds;
      k.look(k.at(k.lerp(6.5, 5, u), k.lerp(1.8, -1.2, u), 1.1, k.line.yaw), k.at(-5, 0, 0.9, k.line.yaw), 76, 0.05, k.lerp(6, -4, u));
    },
  },
  {
    // Vu de l'hélicoptère : la police converge.
    name: 'air',
    query: 'fuite=5&heure=night&niveau=3&voiture=vesper',
    seconds: 4 * BEAT,
    preroll: 0.5,
    setup(k) {
      k.begin(5, { force: k.full });
      k.skip(60, () => k.run.police.mode === 'pursuit');
      k.run.car.teleport(56, 0.05, -330, 0);
      k.run.car.launchAt(25);
      k.cops([[9, 3.6], [11, -3.8], [17, 0], [23, 4.4], [25, -4.4], [32, 1], [-46, 5], [-52, -5]], 25);
    },
    camera(k) {
      const u = k.t / k.seconds;
      k.look(k.at(k.lerp(-30, -22, u), k.lerp(-9, -3, u), k.lerp(30, 24, u), 0), k.at(3, 0, 0, 0), 52, 0.12, k.lerp(-7, 4, u));
    },
  },
  {
    // Cercles de gomme au milieu du carrefour, encerclé. La fumée rose est une vraie récompense de la route.
    name: 'drift',
    query: 'fuite=5&heure=dusk&niveau=3&voiture=tonnerre',
    seconds: 4 * BEAT,
    preroll: 2.5,
    setup(k) {
      k.begin(5, { force: k.full });
      const { car, police } = k.run;
      k.skip(60, () => police.mode === 'pursuit');
      k.run.setCrowd(0, 0);
      // Croisement du boulevard Carnot et de l'avenue du Pont.
      const n = { x: 56, z: -20 };
      car.assists.tcs = false;
      car.assists.esc = false;
      car.teleport(n.x - 4.5, 0.05, n.z - 7, 0);
      car.launchAt(4);
      k.view.wear('tonnerre', { paint: null, rims: null, decal: null, smoke: 'rose' });
      police.units.forEach((u: any, i: number) => {
        const side = i % 4;
        const a = (side * Math.PI) / 2;
        const [r, l] = [16 + (i > 3 ? 7 : 0), i > 3 ? -3.4 : 3.4];
        u.deploy(n.x + Math.sin(a) * r + Math.cos(a) * l, 0, n.z + Math.cos(a) * r - Math.sin(a) * l, a + Math.PI, 0, 'roadblock');
        u.siren = u.beacons = true;
      });
    },
    drive: () => ({ throttle: 1, brake: 0, steer: -0.75, handbrake: 0, analogSteer: true }),
    camera(k) {
      const u = k.t / k.seconds;
      const a = k.lerp(4.9, 4.1, u);
      const { x, z } = k.view.pose.pos;
      const r = k.lerp(7, 5.8, u);
      k.look([x + Math.sin(a) * r, k.lerp(0.8, 2.4, u), z + Math.cos(a) * r], [x, 0.8, z], 66, 0.05, k.lerp(7, -5, u));
    },
  },
  {
    // Barrage et herse : il passe dans le trou de souris, au ralenti.
    name: 'block',
    query: 'fuite=5&heure=night&pluie&niveau=3&voiture=vesper',
    seconds: 8 * BEAT,
    setup(k) {
      k.begin(5, { force: k.full });
      const { police, car } = k.run;
      k.skip(60, () => police.mode === 'pursuit');
      k.run.setCrowd(0, 0);
      const g = k.engine.world.graph;
      const e = g.edges.filter((o: any) => o.name === 'boulevard Carnot' && o.length > 60).sort((a: any, b: any) => b.length - a.length)[0];
      k.edge = e;
      const mid = e.zs[e.zs.length >> 1];
      car.teleport(56, 0.05, mid - 60, 0);
      for (const u of police.units) u.retire();
      police.canAppear = () => true;
      police.visibleToPlayer = () => false;
      for (const b of [...police.blocks]) police.dismiss(police.blocks.indexOf(b));
      police.prediction.heading[e.id] = e.zs[0] < e.zs[e.zs.length - 1] ? 1 : -1;
      const ok = police.buildBlock(e.id, police.units[6], police.units[7]);
      for (const u of police.blocks[0]?.units ?? []) u.siren = u.beacons = true;
      k.b = police.blocks[0];
      if (!ok) throw new Error('barrage refusé');
      car.launchAt(30);
      k.cops([[12, 3.6], [14, -3.6], [22, 0], [28, 4]], 30);
    },
    drive(k) {
      const { car } = k.run;
      const aim = k.b.gapX;
      const d = car.pos.x - aim;
      return { throttle: 1, brake: 0, steer: Math.max(-1, Math.min(1, d * 0.14 + car.yaw * 2.2)), handbrake: 0, analogSteer: true };
    },
    pace(k) {
      const left = k.b.z - k.run.car.pos.z;
      return left < 11 && left > -3 ? 0.3 : 1;
    },
    camera(k) {
      const { b } = k;
      const side = Math.sign(b.gapX - b.x) || 1;
      const { z } = k.view.pose.pos;
      // Derrière la voiture, puis la caméra reste un instant près du barrage pendant qu'il passe.
      const u = k.ease(b.z - 30, b.z + 6, z);
      k.look(k.at(k.lerp(-6.2, -5, u), -side * k.lerp(1.2, 2.6, u), k.lerp(1.5, 1, u), 0), k.at(9, -side * k.lerp(0.9, 0.2, u), k.lerp(0.9, 0.7, u), 0), k.lerp(66, 82, u), 0.05, -side * k.lerp(1, 7, u));
    },
  },
  {
    // Rattrapé : la voiture est encerclée.
    name: 'bust',
    query: 'fuite=5&heure=night&pluie&niveau=3&voiture=vesper',
    seconds: 6 * BEAT,
    setup(k) {
      k.begin(5, { force: k.full });
      const { police, car } = k.run;
      k.skip(60, () => police.mode === 'pursuit');
      k.run.setCrowd(0, 0);
      car.teleport(56, 0.05, -60, 0.5);
      // Huit voitures en cercle, nez vers lui : celles de devant arrivent encore.
      police.units.forEach((u: any, i: number) => {
        const a = 0.5 + (i / police.units.length) * Math.PI * 2 + 0.39;
        const r = i % 2 ? 7.6 : 6.3;
        u.deploy(56 + Math.sin(a) * r, 0, -60 + Math.cos(a) * r, a + Math.PI, 0, 'roadblock');
        u.siren = u.beacons = true;
      });
    },
    // Frein à main seul : freiner à l'arrêt passerait la marche arrière.
    drive: () => ({ throttle: 0, brake: 0, steer: 0.7, handbrake: 1, analogSteer: true }),
    camera(k) {
      const u = k.t / k.seconds;
      const a = k.lerp(0.1, 1.5, u);
      const r = k.lerp(7, 3.4, u);
      k.look([56 + Math.sin(a) * r, k.lerp(13, 1.9, k.ease(0, 1, u)), -60 + Math.cos(a) * r], [56, k.lerp(0, 0.9, u), -60], k.lerp(64, 76, u), 0.03, k.lerp(0, -8, u));
    },
  },
  {
    // Le plan de la ville et sa mémoire : deux fois le même trajet, les rues rougissent ; puis un autre chemin.
    name: 'map',
    query: 'fuite=5&heure=night&niveau=1&voiture=marlo',
    seconds: 8 * BEAT,
    mute: true,
    async setup(k) {
      const { CityMap } = await k.mod('/src/ui/cityMap.ts');
      const painter = await k.mod('/src/ui/routePainter.ts');
      const { roadPoint } = await k.mod('/src/world/graph.ts');
      const { city, graph } = k.engine.world;
      k.run = null;
      k.map = new CityMap(city, 1);
      k.painter = painter;
      const near = (x: number, z: number): any => ({ ...graph.nearest(x, 0, z, roadPoint()) });
      const [from, to] = [near(-60, 330), near(120, -430)];
      const used = new Set<number>();
      const way = (): any => {
        const r = graph.route(from.edge, from.s, to.edge, to.s, { weight: (e: any) => (e.closed || e.gate ? Infinity : used.has(e.id) ? 9 : 1) });
        // Seules les rues du milieu sont à éviter : le départ et l'arrivée restent les mêmes.
        for (const o of r.steps.slice(1, -2)) used.add(o.edge);
        const line = painter.routeLine(graph, r.steps, from.s, to.s);
        const far = [0];
        for (let i = 2; i < line.length; i += 2) far.push(far[far.length - 1] + Math.hypot(line[i] - line[i - 2], line[i + 1] - line[i - 1]));
        return { steps: r.steps, line, far, length: far[far.length - 1] };
      };
      k.ways = [way(), way()];
    },
    camera: () => undefined,
    paint(k, c, w, h) {
      const { map, painter, ways } = k;
      const { graph } = k.engine.world;
      const u = k.t / k.seconds;
      const TAU = Math.PI * 2;
      // Plan penché qui avance lentement vers le nord.
      const scale = (w / 690) * k.lerp(1, 1.16, u);
      const [cx, cz] = [k.lerp(20, 45, u), k.lerp(0, -70, u)];
      const side = Math.hypot(w, h);
      if (!k.back) {
        k.back = document.createElement('canvas');
        k.back.width = k.back.height = Math.ceil(side * 1.25);
        k.backScale = (w / 690) * 1.1;
        k.corner = [cx - k.back.width / k.backScale / 2, cz - k.back.height / k.backScale / 2];
        map.paint(k.back.getContext('2d'), k.backScale, k.corner[0], k.corner[1]);
      }
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.fillStyle = '#10262e';
      c.fillRect(0, 0, w, h);
      c.translate(w / 2, h * 0.6);
      c.rotate(k.lerp(-0.2, -0.07, u));
      const px = (x: number): number => (x - cx) * scale;
      const py = (z: number): number => (z - cz) * scale;
      const z = scale / k.backScale;
      c.drawImage(k.back, px(k.corner[0]), py(k.corner[1]), k.back.width * z, k.back.height * z);
      const t = k.t;
      const line = w / 260;
      // Point atteint après une distance, et trait jusqu'à lui.
      const walk = (o: any, d: number): [number, number, number[]] => {
        const out: number[] = [];
        let i = 0;
        for (; i < o.far.length && o.far[i] <= d; i++) out.push(o.line[i * 2], o.line[i * 2 + 1]);
        if (i < o.far.length && i > 0) {
          const f = (d - o.far[i - 1]) / (o.far[i] - o.far[i - 1] || 1);
          out.push(k.lerp(o.line[i * 2 - 2], o.line[i * 2], f), k.lerp(o.line[i * 2 - 1], o.line[i * 2 + 1], f));
        }
        return [out[out.length - 2], out[out.length - 1], out];
      };
      const trips = [{ way: ways[0], a: 0, b: 0.62 }, { way: ways[0], a: 0.72, b: 1.3 }, { way: ways[1], a: 1.66, b: 2.85 }];
      // La mémoire se remplit derrière lui à chaque passage.
      const heat = new Map<number, number>();
      for (const o of trips.slice(0, 2)) {
        const done = Math.min(1, Math.max(0, (t - o.a) / (o.b - o.a))) * o.way.length;
        let far = 0;
        for (const q of o.way.steps) {
          far += graph.edges[q.edge].length;
          if (far <= done + 20) heat.set(q.edge, Math.min(1, (heat.get(q.edge) ?? 0) + 0.46));
        }
      }
      painter.paintMemory(graph, [...heat].map(([edge, value]) => ({ edge, value })), 0.9 + 0.1 * Math.sin(t * 15))(c, px, py, line);
      // Les policiers prennent position sur ce trajet.
      const posts = [0.16, 0.34, 0.5, 0.67, 0.86];
      posts.forEach((f, i) => {
        const age = t - 1.05 - i * 0.09;
        if (age < 0) return;
        const [x, y] = walk(ways[0], ways[0].length * f);
        const r = line * 7 * (1 + 1.6 * Math.exp(-age * 13));
        const blue = Math.floor(t * 7 + i) % 2 === 0;
        const glow = c.createRadialGradient(px(x), py(y), 0, px(x), py(y), r * 3.6);
        glow.addColorStop(0, blue ? 'rgba(60,110,255,.85)' : 'rgba(255,50,50,.85)');
        glow.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = glow;
        c.beginPath();
        c.arc(px(x), py(y), r * 3.6, 0, TAU);
        c.fill();
        c.fillStyle = blue ? '#3f7bff' : '#ff3d3d';
        c.strokeStyle = '#fff';
        c.lineWidth = line * 1.6;
        c.beginPath();
        c.arc(px(x), py(y), r, 0, TAU);
        c.fill();
        c.stroke();
      });
      const now = trips.filter((o) => t >= o.a).pop();
      if (!now) return;
      const [x, y, trail] = walk(now.way, k.ease(now.a - 0.05, now.b, t) * now.way.length);
      if (trail.length < 4) return;
      c.lineCap = c.lineJoin = 'round';
      const fresh = now === trips[2];
      if (fresh || t < 1.36) {
        for (const [color, width] of [['#0d1114', 9], [fresh ? '#8fe9ee' : '#f1ede2', 5]] as const) {
          c.beginPath();
          for (let i = 0; i < trail.length; i += 2) c.lineTo(px(trail[i]), py(trail[i + 1]));
          c.strokeStyle = color;
          c.lineWidth = width * line;
          c.stroke();
        }
        c.fillStyle = '#f1ede2';
        c.strokeStyle = '#0d1114';
        c.lineWidth = 3 * line;
        c.beginPath();
        c.arc(px(x), py(y), 7.5 * line, 0, TAU);
        c.fill();
        c.stroke();
      }
    },
  },
  {
    // Les dix voitures au garage : la caméra glisse sans s'arrêter, la voiture change à chaque demi-temps.
    name: 'cars',
    query: 'fuite=5&heure=night&niveau=1&voiture=marlo',
    seconds: 8 * BEAT,
    mute: true,
    async setup(k) {
      const { freshCondition } = await k.mod('/src/gameplay/damage.ts');
      const { stockLook } = await k.mod('/src/config/looks.ts');
      const { city } = k.engine.world;
      k.place = city.hideouts.find((h: any) => h.id === 'tanneurs');
      k.show = (car: string): void => {
        if (k.shown === car) return;
        k.shown = car;
        k.engine.present({ kind: 'garage', place: k.place, car, condition: freshCondition(), look: stockLook() }, { time: 'night', rain: false });
      };
      k.ids = ['marlo', 'moineau', 'pico', 'lumen', 'bastion', 'mastoc', 'vesper', 'ravin', 'tonnerre', 'nocturne'];
      for (const id of k.ids) k.show(id);
      k.shown = '';
      k.show('marlo');
      k.run = null;
    },
    before(k) {
      k.show(k.ids[Math.min(k.ids.length - 1, Math.floor(k.t / 0.2 + 1e-6))]);
    },
    camera(k) {
      const { x, y, z, ix, iz } = k.place;
      const at = (a: number, b: number): [number, number] => [x - iz * a + ix * b, z + ix * a + iz * b];
      const u = k.t / k.seconds;
      const a = k.lerp(-2.7, 2.1, k.ease(-0.1, 1.05, u));
      const [cx, cz] = at(a, k.lerp(1.6, 2.1, u));
      const [tx, tz] = at(0, 7);
      k.look([cx, y + k.lerp(1.7, 0.7, u), cz], [tx, y + 0.75, tz], 68, 0, k.lerp(-3, 3, u));
    },
  },
  {
    // Dernier plan, sous le logo : la Nocturne s'en va seule dans la nuit.
    name: 'end',
    query: 'fuite=5&heure=night&pluie&niveau=1&voiture=nocturne',
    seconds: 12 * BEAT,
    setup(k) {
      k.begin(5, {});
      k.skip(4);
      k.run.setCrowd(0, 0);
      for (const u of k.run.police.units) u.retire();
      k.run.car.teleport(56, 0.05, -380, 0);
      k.run.car.launchAt(22);
    },
    drive: (k) => ({ throttle: 0.55, brake: 0, steer: Math.max(-1, Math.min(1, (k.run.car.pos.x - 56) * 0.12 + k.run.car.yaw * 2)), handbrake: 0, analogSteer: true }),
    camera(k) {
      const u = k.t / k.seconds;
      k.look(k.at(k.lerp(-5.2, -6.4, u), k.lerp(1.6, -0.8, u), k.lerp(0.8, 1.5, u), 0), k.at(6, 0, 1.9, 0), 66, 0.02, 0);
    },
  },
];
