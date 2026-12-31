/**
 * Série de captures de la ville en un seul chargement :
 * `npx tsx tools/tour.mts dossier vues.json [largeur] [hauteur] [qualité]`.
 * `vues.json` : { "nom": { x, y, z, tx, ty, tz, fov?, hour?, rain? } }.
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { openStudio } from './browser.mjs';

const [dir, list, w = '960', h = '540', quality = 'high'] = process.argv.slice(2);
const shots = JSON.parse(readFileSync(list, 'utf8')) as Record<string, object>;
mkdirSync(dir, { recursive: true });
const studio = await openStudio();
const page = await studio.open({ viewport: { width: Number(w), height: Number(h) } });
await studio.visit(page, `?ville&qualite=${quality}`, 'window.__ready');
console.log('chargement', JSON.stringify(await page.evaluate('window.__stats')));
for (const [name, shot] of Object.entries(shots)) {
  const stats = await page.evaluate((s) => (window as unknown as { __shoot(x: object): object }).__shoot(s), shot);
  await page.screenshot({ path: `${dir}/${name}.png`, timeout: 60000 });
  console.log(name, JSON.stringify(stats));
}
await studio.close();
