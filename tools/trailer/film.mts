/**
 * Tourne les plans des vidéos de présentation dans le vrai moteur, image par image, avec le vrai son du jeu :
 * `npx tsx tools/trailer/film.mts dossier [plans=hook,go] [taille=1080x1920] [images=60] [qualite=high] [son=0]`.
 * `liste=apercu` prend les plans de l'aperçu muet de CrazyGames (`preview.mts`) ; `une` ne tourne que la première image.
 * Chaque plan devient `dossier/<plan>/0000.jpg…` et `dossier/<plan>.f32` (stéréo, 48 kHz, flottants).
 * Le montage se fait ensuite avec `music.py` et `edit.mts`.
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { openStudio } from '../browser.mjs';
import { PREVIEW } from './preview.mjs';
import { RATE, SHOTS as TRAILER, type Shot } from './shots.mjs';

const [out, ...rest] = process.argv.slice(2);
const args = new Map(rest.map((a) => a.split('=') as [string, string]));
const [width, height] = (args.get('taille') ?? '1080x1920').split('x').map(Number);
const fps = Number(args.get('images') ?? 60);
const quality = args.get('qualite') ?? 'high';
const SHOTS = args.get('liste') === 'apercu' ? PREVIEW : TRAILER;
const once = rest.includes('une');
const names = args.get('plans')?.split(',') ?? SHOTS.map((s) => s.name);

const studio = await openStudio();

async function film(shot: Shot): Promise<void> {
  const folder = `${out}/${shot.name}`;
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  const started = Date.now();
  const page = await studio.open({ viewport: { width, height }, deviceScaleFactor: 1 });
  // Le jeu croit ouvrir un contexte audio ordinaire : il reçoit un contexte calculé hors temps réel, arrêté à chaque image.
  await page.addInitScript(`window.__name = (f) => f; window.AudioContext = function () {
    const c = new OfflineAudioContext(2, ${Math.ceil(RATE * (shot.seconds + 1))}, ${RATE});
    window.__audio = { c, suspend: c.suspend.bind(c), resume: c.resume.bind(c) };
    Object.defineProperty(c, 'state', { get: () => 'running' });
    c.suspend = c.resume = c.close = async () => {};
    return c;
  };`);
  await page.exposeFunction('__save', (k: number, data: string) => writeFileSync(`${folder}/${String(k).padStart(4, '0')}.jpg`, Buffer.from(data, 'base64')));
  await studio.visit(page, `?${shot.query}&bot&qualite=${quality}`, 'window.__ready');
  // `__run` pour une fuite, `__show` pour un décor de menu.
  const hooks = (['setup', 'before', 'step', 'drive', 'pace', 'camera', 'after', 'paint'] as const).filter((k) => shot[k]).map((k) => {
    const text = String(shot[k]);
    // Une méthode s'écrit telle quelle dans un objet, une fonction fléchée demande son nom.
    return new RegExp(`^(async )?${k}\\(`).test(text) ? text : `${k}: ${text}`;
  });
  await page.evaluate(`window.__shot = { ${hooks.join(',\n')} }`);
  const pcm = await page.evaluate(async ({ seconds, preroll, fps, sound, once }) => {
    const w = window as any;
    const shot = w.__shot;
    const R = w.__run;
    const engine = R?.engine ?? w.__engine;
    const view = engine.runView;
    const { camera } = engine.stage;
    const kit: any = { R, engine, view, camera, t: 0, k: 0, run: R?.run, store: {}, seconds };
    // 0 pour une image couchée, 1 pour une image nettement debout.
    kit.tall = Math.min(1, Math.max(0, (innerHeight / innerWidth - 0.6) / 0.9));
    // Les plans sont réglés pour une image 9:16 : plus large, l'angle se resserre pour garder la même surface.
    const lens = Math.sqrt((9 / 16) * (innerHeight / innerWidth));
    const mod = (path: string): Promise<any> => import(/* @vite-ignore */ path);
    const { Bot } = await mod('/src/dev/bot.ts');
    const { Rng } = await mod('/src/core/rng.ts');
    kit.mod = mod;
    /** Moyens de la police à pleine pression : huit voitures. */
    const { forceOf } = await mod('/src/gameplay/pressure.ts');
    kit.full = { ...forceOf(1), arrest: 1 };
    /** Lance une autre fuite en changeant ses réglages. */
    const start = engine.start.bind(engine);
    kit.begin = (seed: number, over: object): void => {
      engine.start = (setup: any, ...more: unknown[]) => start(Object.assign(setup, over), ...more);
      R.begin(seed);
      kit.run = R.run;
      kit.pilot();
    };
    kit.pilot = (skill = 1): void => {
      kit.bot = new Bot(kit.run, skill, new Rng('film'));
    };
    /** Avance sans filmer, jusqu'à une condition ou une durée. */
    kit.skip = (time: number, until?: () => boolean): boolean => {
      for (let i = 0; i < time * 60; i++) {
        kit.bot.update(1 / 60);
        engine.simulate(1 / 60, kit.bot.intent);
        if (i % 2) engine.follow(1 / 30, kit.run.time);
        if (until?.()) return true;
      }
      return !until;
    };
    /** Point repéré depuis la voiture : mètres devant, à gauche, au-dessus. `yaw` : cap de référence. */
    kit.at = (ahead: number, left: number, up: number, yaw = view.pose.yaw): [number, number, number] => {
      const { x, y, z } = view.pose.pos;
      return [x + Math.sin(yaw) * ahead + Math.cos(yaw) * left, y + up, z + Math.cos(yaw) * ahead - Math.sin(yaw) * left];
    };
    /** Place la caméra, avec un léger tremblement de caméra portée et un penché (degrés). */
    kit.look = (from: number[], to: number[], fov: number, shake = 0, roll = 0): void => {
      const s = (a: number, b: number): number => (Math.sin(kit.t * a) + Math.sin(kit.t * b + 1.7)) * 0.5 * shake;
      camera.fov = (Math.atan(Math.tan((fov * Math.PI) / 360) * lens) * 360) / Math.PI;
      if (camera.view?.enabled) camera.clearViewOffset();
      camera.position.set(from[0] + s(31, 47), from[1] + s(37, 53), from[2] + s(29, 43));
      camera.up.set(0, 1, 0);
      camera.lookAt(to[0], to[1], to[2]);
      camera.rotateZ((roll * Math.PI) / 180);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld(true);
    };
    kit.lerp = (a: number, b: number, u: number): number => a + (b - a) * u;
    kit.ease = (a: number, b: number, v: number): number => {
      const u = Math.min(1, Math.max(0, (v - a) / (b - a)));
      return u * u * (3 - 2 * u);
    };
    /** Voitures de police lancées derrière la voiture : recul, écart à gauche. */
    kit.cops = (places: [number, number][], speed: number): void => {
      const { car, police } = kit.run;
      const yaw = car.yaw;
      places.forEach(([back, left], i) => {
        const u = police.units[i];
        u.deploy(car.pos.x - Math.sin(yaw) * back + Math.cos(yaw) * left, 0, car.pos.z - Math.cos(yaw) * back - Math.sin(yaw) * left, yaw, speed, 'pursuit');
        u.siren = u.beacons = true;
      });
    };
    // La caméra du plan remplace celle du jeu avant que le moteur ne trie ce qui se voit.
    const read = view.readCamera.bind(view);
    view.readCamera = () => {
      if (kit.rolling) shot.camera(kit);
      read();
    };
    await shot.setup(kit);
    await engine.fill(async () => undefined);
    const { sound: audio } = engine;
    window.dispatchEvent(new Event('pointerdown'));
    if (sound) await audio.prepare(audio.car ?? 'marlo');
    audio.setVolumes({ music: 0, effects: 0.9, sirens: 0.62 });
    engine.stepper.reset();
    kit.rolling = true;
    let clock = 5;
    for (let i = 0; i < preroll * 60; i++) {
      shot.step?.(kit);
      kit.bot.update(1 / 60);
      engine.simulate(1 / 60, shot.drive?.(kit) ?? kit.bot.intent);
      engine.follow(1 / 60, (clock += 1 / 60));
    }
    const frames = once ? 1 : Math.round(seconds * fps);
    const screen = engine.stage.renderer.domElement as HTMLCanvasElement;
    const canvas = shot.paint ? document.createElement('canvas') : screen;
    canvas.width = screen.width;
    canvas.height = screen.height;
    const shoot = async (k: number): Promise<void> => {
      kit.k = k;
      kit.t = k / fps;
      shot.before?.(kit);
      const dt = (shot.pace?.(kit) ?? 1) / fps;
      if (k) {
        clock += dt;
        if (kit.run) engine.stepper.advance(dt, (h: number) => {
          shot.step?.(kit);
          kit.bot.update(h);
          engine.simulate(h, shot.drive?.(kit) ?? kit.bot.intent);
        });
      }
      engine.follow(k ? dt : 0, clock);
      shot.after?.(kit);
      if (sound) engine.listen(1 / fps);
      if (shot.paint) shot.paint(kit, canvas.getContext('2d'), canvas.width, canvas.height);
      else engine.stage.render(clock);
      const blob: Blob = await new Promise((done) => canvas.toBlob(done as BlobCallback, 'image/jpeg', 0.95));
      const url: string = await new Promise((done) => {
        const f = new FileReader();
        f.onload = () => done(f.result as string);
        f.readAsDataURL(blob);
      });
      await w.__save(k, url.slice(url.indexOf(',') + 1));
    };
    if (!sound) {
      for (let k = 0; k < frames; k++) await shoot(k);
      return '';
    }
    const { c, suspend, resume } = w.__audio;
    let k = 0;
    const next = (): void => {
      // Les coupures tombent sur des blocs de 128 échantillons.
      const at = Math.ceil(((k / fps) * c.sampleRate) / 128) * (128 / c.sampleRate);
      if (k >= frames) return;
      void suspend(at).then(async () => {
        await shoot(k);
        k++;
        next();
        void resume();
      });
    };
    next();
    const b = (await c.startRendering()) as AudioBuffer;
    const n = Math.round(seconds * b.sampleRate);
    const [l, r] = [b.getChannelData(0), b.getChannelData(1)];
    const mix = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      mix[i * 2] = l[i];
      mix[i * 2 + 1] = r[i];
    }
    const bytes = new Uint8Array(mix.buffer);
    let s = '';
    for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
    return btoa(s);
  }, { seconds: shot.seconds, preroll: shot.preroll ?? 0, fps, sound: args.get('son') !== '0' && !shot.mute && !once, once });
  if (pcm) writeFileSync(`${out}/${shot.name}.f32`, Buffer.from(pcm, 'base64'));
  await page.close();
  console.log(`${shot.name} : ${Math.round(shot.seconds * fps)} images en ${Math.round((Date.now() - started) / 1000)} s`);
}

for (const name of names) {
  const shot = SHOTS.find((s) => s.name === name);
  if (!shot) throw new Error(`plan inconnu : ${name}`);
  await film(shot);
}
await studio.close();
