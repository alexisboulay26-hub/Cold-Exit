/**
 * Vignettes du jeu, prises dans le vrai moteur : `npx tsx tools/covers.mts [dossier] [qualite=high] [noms=square,portrait]`.
 * Une poursuite est mise en scène boulevard Carnot, la nuit, sous la pluie. Poki demande un carré sans texte ;
 * CrazyGames trois formats avec le titre.
 */
import { mkdirSync } from 'node:fs';
import type { Engine } from '../src/app/engine';
import type { Run } from '../src/gameplay/run';
import { openStudio } from './browser.mjs';

interface Shot {
  name: string;
  size: [number, number];
  title: boolean;
  /** Caméra par rapport à la voiture : devant, à gauche, au-dessus ; puis le point regardé, et l'angle de vue. */
  camera: [number, number, number];
  look: [number, number, number];
  fov: number;
}

const SHOTS: Shot[] = [
  { name: 'crazygames-landscape-1920x1080', size: [1920, 1080], title: true, camera: [5.2, -2.5, 0.75], look: [-1.6, -0.7, 1.05], fov: 50 },
  { name: 'crazygames-portrait-800x1200', size: [800, 1200], title: true, camera: [6.6, -2.2, 0.9], look: [-1.4, 0, 1.6], fov: 68 },
  { name: 'crazygames-square-800x800', size: [800, 800], title: true, camera: [5.9, -2.4, 0.85], look: [-1.4, -0.15, 1.3], fov: 60 },
  { name: 'poki-square-1080x1080', size: [1080, 1080], title: false, camera: [5.6, -2.4, 0.8], look: [-1.3, -0.1, 0.9], fov: 56 },
];

/** Mise en scène : place de la voiture, élan, dérapage, et voitures de police derrière elle (recul, écart). */
const SCENE = {
  x: 56, z: -60, speed: 17, seconds: 1, skid: [0.35, 0.7],
  police: [[-7, -4.6], [-12.5, -7.4]],
  /** Instant des gyrophares où le rouge et le bleu se voient ensemble. */
  flash: 5.12,
};

declare const window: { __run: { engine: Engine; run: Run; begin(seed: number): void; advance(seconds: number, until?: string, show?: boolean): object } };

const folder = process.argv[2]?.includes('=') || !process.argv[2] ? 'docs/publication' : process.argv[2];
const args = new Map(process.argv.slice(2).filter((a) => a.includes('=')).map((a) => a.split('=') as [string, string]));
const names = args.get('noms')?.split(',') ?? null;
mkdirSync(folder, { recursive: true });

const studio = await openStudio();
const page = await studio.open({ viewport: { width: 640, height: 360 } });
await studio.visit(page, `?fuite=5&bot&qualite=${args.get('qualite') ?? 'high'}&heure=night&pluie&niveau=2`, 'window.__run');
// Les fonctions envoyées à la page gardent l'aide de nommage de l'outil qui les a compilées.
await page.evaluate('window.__name = (f) => f');

await page.evaluate((s) => {
  const { engine } = window.__run;
  const { run } = window.__run;
  run.setCrowd(0, 0);
  window.__run.advance(12, undefined, false);
  const from = s.z - s.speed * s.seconds;
  run.car.teleport(s.x, 0.05, from, 0);
  run.car.launchAt(s.speed);
  s.police.forEach(([back, side], i) => {
    const u = run.police.units[i];
    u.deploy(s.x + side, 0, from + back, 0, s.speed, 'pursuit');
    u.siren = u.beacons = true;
  });
  const intent = { throttle: 1, brake: 0, steer: 0, handbrake: 0, analogSteer: true };
  for (let i = 0; i < s.seconds * 60; i++) {
    const t = i / 60;
    const skid = t >= s.skid[0] && t < s.skid[1];
    intent.steer = skid ? -0.9 : t >= s.skid[1] ? 0.3 : 0;
    intent.handbrake = skid ? 1 : 0;
    engine.simulate(1 / 60, intent);
    if (i % 2) engine.follow(1 / 30, s.flash - s.seconds + t);
  }
  const ui = document.getElementById('ui') as HTMLElement;
  ui.innerHTML = '<div id="cover"><img src="./logo.svg" alt=""></div>';
}, SCENE);
await page.addStyleTag({ content: `
  #cover { position: fixed; inset: 0; display: flex; justify-content: center; align-items: flex-start; padding-top: 7vh;
    background: linear-gradient(#070b10e0, #070b1070 24%, transparent 46%), radial-gradient(ellipse at 50% 60%, transparent 55%, #05080c90); }
  #cover img { width: min(78vw, 62vh); height: auto; filter: drop-shadow(0 0.6vh 2.4vh #000a); }
  @media (max-aspect-ratio: 1/1) { #cover img { width: 86vw; } }
  .bare #cover img { display: none; }
  .bare #cover { background: radial-gradient(ellipse at 50% 60%, transparent 60%, #05080c70); }` });

for (const shot of SHOTS) {
  if (names && !names.some((n) => shot.name.includes(n))) continue;
  await page.setViewportSize({ width: shot.size[0], height: shot.size[1] });
  await page.evaluate(({ shot: s, flash }) => {
    const { engine, run } = window.__run;
    (document.getElementById('ui') as HTMLElement).classList.toggle('bare', !s.title);
    engine.resize();
    engine.follow(0, flash);
    const { camera } = engine.stage;
    const { x, y, z } = run.car.pos;
    camera.fov = s.fov;
    camera.updateProjectionMatrix();
    camera.position.set(x + s.camera[1], y + s.camera[2], z + s.camera[0]);
    camera.lookAt(x + s.look[1], y + s.look[2], z + s.look[0]);
    camera.updateMatrixWorld(true);
    engine.stage.render(flash);
    engine.stage.render(flash);
  }, { shot, flash: SCENE.flash });
  await page.screenshot({ path: `${folder}/${shot.name}.jpg`, type: 'jpeg', quality: 93, timeout: 120000 });
  console.log(`${folder}/${shot.name}.jpg`);
}
await studio.close();
