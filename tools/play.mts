/**
 * Joue le vrai jeu par étapes et en prend des captures :
 * `npx tsx tools/play.mts sortie "" 1280 720 "shot;key:KeyW:1.5;shot;js:game.autopilot(300);wait:4;shot"`.
 * Étapes : `shot[:nom]`, `wait:secondes`, `key:Code[:secondes]`, `click:texte`, `size:LxH`, `js:code` (avec
 * `game`, les crochets de `src/dev/hooks.ts`). `;;` écrit un point-virgule dans le code.
 */
import { openStudio } from './browser.mjs';

const [out, query = '', w = '1280', h = '720', steps = 'shot', option = ''] = process.argv.slice(2);
const touch = option.includes('touch');
const studio = await openStudio();
const page = await studio.open({
  viewport: { width: Number(w), height: Number(h) }, deviceScaleFactor: 1, hasTouch: touch, isMobile: touch, locale: option.includes('en') ? 'en-US' : 'fr-FR',
});
await studio.visit(page, `${query}`, 'window.__ready');
let shots = 0;
for (const s of steps.split(/(?<!;);(?!;)/).map((o) => o.replaceAll(';;', ';'))) {
  const [kind, ...rest] = s.split(':');
  const arg = rest.join(':');
  if (kind === 'shot') {
    const path = `${out}-${arg || shots++}.png`;
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 300)))));
    await page.screenshot({ path, timeout: 60000 });
    console.log(path, await page.evaluate('window.__game.state'));
  } else if (kind === 'wait') await page.waitForTimeout(Number(arg) * 1000);
  else if (kind === 'key') {
    const [code, time = '0.05'] = arg.split(':');
    await page.keyboard.down(code);
    await page.waitForTimeout(Number(time) * 1000);
    await page.keyboard.up(code);
  } else if (kind === 'click') await page.getByText(arg, { exact: false }).first().click();
  else if (kind === 'size') {
    const [a, b] = arg.split('x').map(Number);
    await page.setViewportSize({ width: a, height: b });
  } else if (kind === 'js') console.log(JSON.stringify(await page.evaluate((code) => new Function('game', code)((window as any).__game), arg)));
}
await studio.close();
