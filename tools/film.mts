/**
 * Suite de captures d'une fuite jouée par le pilote automatique :
 * `npx tsx tools/film.mts sortie "?fuite=3&bot&heure=night" 1280 720 "2;4;6;until:run.police.level===3"`.
 * Chaque étape avance d'un nombre de secondes, jusqu'à ce qu'une condition soit vraie (`until:`, 120 s au
 * plus), ou rejoue des fuites jusqu'à trouver la scène voulue (`hunt:`). `js:` exécute une mise en scène.
 */
import { openStudio } from './browser.mjs';

const [out, query, w = '1280', h = '720', steps = '2;4;6', touch = ''] = process.argv.slice(2);
const studio = await openStudio();
const page = await studio.open({ viewport: { width: Number(w), height: Number(h) }, deviceScaleFactor: 1, hasTouch: touch === 'touch' });
await studio.visit(page, `${query}`, 'window.__ready');
let i = 0;
for (const s of steps.split(/(?<!;);(?!;)/).map((o) => o.replaceAll(';;', ';'))) {
  const [, condition] = s.split('until:');
  const [, wanted] = s.split('hunt:');
  const [, script] = s.split('js:');
  if (script) {
    await page.evaluate((code) => new Function('run', 'engine', 'advance', code)((window as any).__run.run, (window as any).__run.engine, (window as any).__run.advance), script);
    continue;
  }
  const info = wanted
    ? await page.evaluate((c) => (window as any).__run.hunt(c, 12, 90), wanted)
    : await page.evaluate(([t, c]) => (window as any).__run.advance(Number(t), c || undefined), [condition ? '120' : s, condition ?? '']);
  // Laisse finir les transitions de l'interface.
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 320)))));
  await page.screenshot({ path: `${out}-${i}.png`, timeout: 60000 });
  console.log(`${out}-${i}.png`, JSON.stringify(info));
  i++;
}
await studio.close();
