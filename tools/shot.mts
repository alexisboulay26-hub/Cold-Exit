/**
 * Capture d'écran : `npx tsx tools/shot.mts sortie.png "?studio=marlo" [largeur] [hauteur] [échelle] [attente ms]`.
 */
import { openStudio } from './browser.mjs';

const [out, query = '', w = '1280', h = '720', scale = '1', wait = '0'] = process.argv.slice(2);
const studio = await openStudio();
const page = await studio.open({ viewport: { width: Number(w), height: Number(h) }, deviceScaleFactor: Number(scale) });
await studio.visit(page, `${query || '?piste'}`, 'window.__ready || window.__track');
if (Number(wait)) await page.waitForTimeout(Number(wait));
await page.screenshot({ path: out, timeout: 60000 });
console.log(out, JSON.stringify(await page.evaluate('window.__stats || null')));
await studio.close();
