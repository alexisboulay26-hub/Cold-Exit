/**
 * Enregistre le vrai mixage d'une fuite conduite par le robot, sans haut-parleur ni temps réel :
 * `npx tsx tools/listen.mts sortie.wav [duree=24] [fuite=101] [debut=6] [niveau=3] [images=60] [voiture=marlo] [heure=night] [pluie=1] [seul=music|effects|sirens]`.
 * `images` : cadence de l'affichage, pour entendre ce que donne une machine lente. À analyser avec `tools/hear.py`.
 */
import { writeFileSync } from 'node:fs';
import { openStudio } from './browser.mjs';

const args = new Map(process.argv.slice(3).map((a) => a.split('=') as [string, string]));
const num = (k: string, d: number): number => Number(args.get(k) ?? d);
const [seconds, rate, fps] = [num('duree', 24), 48000, num('images', 60)];
const studio = await openStudio();
const page = await studio.open({ viewport: { width: 64, height: 36 }, deviceScaleFactor: 1 });
// Le jeu croit ouvrir un contexte audio ordinaire : il reçoit un contexte calculé hors temps réel.
await page.addInitScript(`window.__name = (f) => f; window.AudioContext = function () {
  const c = new OfflineAudioContext(2, ${rate * (seconds + 2)}, ${rate});
  window.__audio = { c, suspend: c.suspend.bind(c), resume: c.resume.bind(c) };
  Object.defineProperty(c, 'state', { get: () => 'running' });
  c.suspend = c.resume = c.close = async () => {};
  return c;
};`);
const sky = `${args.has('heure') ? `&heure=${args.get('heure')}` : ''}${args.has('pluie') ? '&pluie' : ''}`;
await studio.visit(page, `?fuite=${num('fuite', 101)}&bot&niveau=${num('niveau', 3)}&qualite=low&voiture=${args.get('voiture') ?? 'marlo'}${sky}`, 'window.__ready');
const data = await page.evaluate(async ([length, fps, skip, only]) => {
  const w = window as any;
  const run = w.__run;
  const { engine } = run;
  engine.stage.render = () => undefined;
  run.advance(skip, undefined, false);
  const { sound } = engine;
  const t0 = performance.now();
  window.dispatchEvent(new Event('pointerdown'));
  await sound.prepare(sound.car);
  const spent = performance.now() - t0;
  sound.setVolumes({ music: 0.7, effects: 0.85, sirens: 0.7, ...(only ? { music: 0, effects: 0, sirens: 0, [only]: only === 'effects' ? 0.85 : 0.7 } : {}) });
  const { c, suspend, resume } = w.__audio;
  let owed = 0;
  // Temps passé à calculer le son, entre deux coupures.
  let busy = 0;
  let from = 0;
  let k = 0;
  const next = (): void => {
    // Les coupures tombent sur des blocs de 128 échantillons.
    k++;
    const at = Math.ceil(((k / fps) * c.sampleRate) / 128) * (128 / c.sampleRate);
    if (at >= length) return;
    void suspend(at).then(() => {
      busy += performance.now() - from;
      owed += 60 / fps;
      const steps = Math.floor(owed + 1e-6);
      owed -= steps;
      if (steps) run.advance(steps / 60, undefined, false);
      engine.listen(1 / fps);
      next();
      from = performance.now();
      void resume();
    });
  };
  next();
  from = performance.now();
  const b = (await c.startRendering()) as AudioBuffer;
  const n = Math.round(length * b.sampleRate);
  const [l, r] = [b.getChannelData(0), b.getChannelData(1)];
  // Flottants 32 bits : un dépassement de 1 reste visible à l'analyse.
  const pcm = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    pcm[i * 2] = l[i];
    pcm[i * 2 + 1] = r[i];
  }
  const bytes = new Uint8Array(pcm.buffer);
  let s = '';
  for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return { raw: btoa(s), rate: b.sampleRate, spent, busy: busy / length / 10 };
}, [seconds, fps, num('debut', 6), args.get('seul') ?? ''] as const);
await studio.close();

const raw = Buffer.from(data.raw, 'base64');
const samples = new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4);
writeFileSync(`${process.argv[2]}.f32`, raw);
const wav = Buffer.alloc(44 + samples.length * 2);
wav.write('RIFF', 0);
wav.writeUInt32LE(36 + samples.length * 2, 4);
wav.write('WAVEfmt ', 8);
wav.writeUInt32LE(16, 16);
wav.writeUInt16LE(1, 20);
wav.writeUInt16LE(2, 22);
wav.writeUInt32LE(data.rate, 24);
wav.writeUInt32LE(data.rate * 4, 28);
wav.writeUInt16LE(4, 32);
wav.writeUInt16LE(16, 34);
wav.write('data', 36);
wav.writeUInt32LE(samples.length * 2, 40);
samples.forEach((v, i) => wav.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2));
writeFileSync(process.argv[2], wav);
console.log(`${process.argv[2]} : ${seconds} s, sons calculés en ${Math.round(data.spent)} ms, mixage ${data.busy.toFixed(1)} % d'un cœur`);
