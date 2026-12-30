/**
 * Capture d'écran : `npx tsx tools/shot.mts sortie.png "?studio=marlo" [largeur] [hauteur] [échelle] [attente ms]`.
 * Le serveur de développement doit tourner (`npm run dev`).
 */
import { createRequire } from 'node:module';
import type { chromium as Chromium } from '@playwright/test';

const { chromium } = createRequire(import.meta.url)('@playwright/test') as { chromium: typeof Chromium };
const [out, query = '', w = '1280', h = '720', scale = '1', wait = '0'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: Number(w), height: Number(h) }, deviceScaleFactor: Number(scale) });
page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && console.log(`[${m.type()}]`, m.text().slice(0, 1500)));
page.on('pageerror', (e) => console.log('[erreur]', e.message));
await page.goto(`http://localhost:5173/${query}`);
await page.waitForFunction('window.__ready || window.__track', null, { timeout: 60000 });
if (Number(wait)) await page.waitForTimeout(Number(wait));
await page.screenshot({ path: out, timeout: 60000 });
console.log(out, JSON.stringify(await page.evaluate('window.__stats || null')));
await browser.close();
