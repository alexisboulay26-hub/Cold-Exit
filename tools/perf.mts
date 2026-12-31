/**
 * Coût d'une image, par partie : `npx tsx tools/perf.mts [qualite=low,medium,high] [ecran=1280x720] [densite=1] [fuite=101] [temps=60]
 * [heure=night] [pluie=1] [images=12]`.
 * Sans carte graphique, les millisecondes de dessin ne valent rien seules : elles ne servent qu'à comparer deux versions
 * du jeu sur la même machine. Le temps du processeur (simulation, affichage, interface), lui, est réel.
 */
import { openStudio } from './browser.mjs';

const args = new Map(process.argv.slice(2).map((a) => a.split('=') as [string, string]));
const [w, h] = (args.get('ecran') ?? '1280x720').split('x').map(Number);
const density = Number(args.get('densite') ?? 1);
const studio = await openStudio();
for (const quality of (args.get('qualite') ?? 'low,medium,high').split(',')) {
  const page = await studio.open({ viewport: { width: w, height: h }, deviceScaleFactor: density });
  const sky = `${args.has('heure') ? `&heure=${args.get('heure')}` : ''}${args.has('pluie') ? '&pluie' : ''}`;
  await studio.visit(page, `?fuite=${args.get('fuite') ?? 101}&bot&niveau=3&qualite=${quality}${sky}`, 'window.__ready');
  await page.evaluate('window.__name = (f) => f');
  const r = await page.evaluate(async ([seconds, images]) => {
    const run = (window as any).__run;
    const { engine } = run;
    run.advance(seconds, undefined, false);
    const { stage } = engine;
    const gl = stage.renderer.getContext() as WebGL2RenderingContext;
    const px = new Uint8Array(4);
    const finish = (): void => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const time = (n: number, f: (i: number) => void): number => {
      const t = performance.now();
      for (let i = 0; i < n; i++) f(i);
      return (performance.now() - t) / n;
    };
    // Compilation et premiers envois hors mesure.
    for (let i = 0; i < 3; i++) run.advance(1 / 60);
    finish();
    let submit = 0;
    const draw = time(images, (i) => {
      const t = performance.now();
      stage.render(seconds + i / 60);
      submit += performance.now() - t;
      finish();
    });
    const parts: Record<string, number> = { simulation: 0, vue: 0, interface: 0, son: 0 };
    const wrap = (o: any, name: string, key: string): void => {
      const f = o[name].bind(o);
      o[name] = (...a: unknown[]): unknown => {
        const t = performance.now();
        const v = f(...a);
        parts[key] += performance.now() - t;
        return v;
      };
    };
    wrap(engine, 'simulate', 'simulation');
    wrap(engine.runView, 'frame', 'vue');
    wrap(engine.hud, 'update', 'interface');
    // Une image pour deux pas de simulation, comme sur un écran à 30 images par seconde.
    const [steps, shown] = [240, 120];
    for (let i = 0; i < shown; i++) run.advance(2 / 60, undefined, false);
    const { calls, triangles } = stage.stats;
    return {
      pixels: `${gl.drawingBufferWidth}×${gl.drawingBufferHeight}`, dessin: draw, envoi: submit / images, calls, triangles,
      simulation: parts.simulation / steps, vue: parts.vue / shown, interface: parts.interface / shown,
    };
  }, [Number(args.get('temps') ?? 60), Number(args.get('images') ?? 12)] as const);
  const ms = (v: number): string => v.toFixed(2).padStart(7);
  console.log(`${quality.padEnd(6)} ${String(r.pixels).padEnd(10)} dessin ${ms(r.dessin)} ms | envoi ${ms(r.envoi)} | simulation ${ms(r.simulation)} | vue ${ms(r.vue)} | interface ${ms(r.interface)} | ${r.calls} appels, ${r.triangles} triangles`);
  await page.context().close();
}
await studio.close();
