/** Conduit la piste d'essai au clavier et prend des captures : `npx tsx tools/drive.mts "?heure=night" prefixe`. */
import { createRequire } from 'node:module';
import type { chromium as Chromium } from '@playwright/test';

const { chromium } = createRequire(import.meta.url)('@playwright/test') as { chromium: typeof Chromium };
const [query = '', prefix = 'piste'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
page.on('console', (m) => m.type() === 'error' && console.log('[error]', m.text().slice(0, 1500)));
page.on('pageerror', (e) => console.log('[erreur]', e.message));
await page.goto(`http://localhost:5173/${query}`);
await page.waitForFunction('window.__track', null, { timeout: 60000 });
const state = (): Promise<string> =>
  page.evaluate(() => {
    const { car } = (window as unknown as { __track: { car: { speedKmh: number; pos: { x: number; z: number }; yaw: number } } }).__track;
    return `${car.speedKmh.toFixed(1)} km/h  x ${car.pos.x.toFixed(1)} z ${car.pos.z.toFixed(1)} cap ${((car.yaw * 180) / Math.PI).toFixed(0)}°`;
  });
await page.screenshot({ path: `captures/${prefix}-0.png` });
await page.keyboard.down('KeyW');
await page.waitForTimeout(5000);
console.log('accélère   ', await state());
await page.screenshot({ path: `captures/${prefix}-1.png` });
await page.keyboard.down('KeyA');
await page.waitForTimeout(1200);
await page.keyboard.down('Space');
await page.waitForTimeout(900);
console.log('frein main ', await state());
await page.screenshot({ path: `captures/${prefix}-2.png` });
await page.keyboard.up('Space');
await page.keyboard.up('KeyA');
await page.keyboard.down('KeyC');
await page.waitForTimeout(500);
await page.screenshot({ path: `captures/${prefix}-3.png` });
await page.evaluate(() => window.dispatchEvent(new Event('blur')));
await page.waitForTimeout(300);
const intent = await page.evaluate(() => JSON.stringify((window as unknown as { __track: { input: { intent: unknown } } }).__track.input.intent));
console.log('focus perdu', intent);
await browser.close();
