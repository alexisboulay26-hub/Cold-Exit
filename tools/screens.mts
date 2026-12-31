/**
 * Captures de tous les écrans d'une partie enregistrée :
 * `npx tsx tools/screens.mts dossier [partie.json] [tailles=640x360,1280x720] [langue=fr] [ecrans=garage,...] [fin=perdu] [atouts=gate,relay] [tactile=1] [portail=1] [compteur=1] [court=1]`.
 * `compteur=1` : compteur d'images par seconde allumé. `court=1` : s'arrête après la pause.
 * `portail=1` : faux portail avec vidéo facultative, et la pastille de Poki à sa place sur téléphone.
 * Sans partie, le jeu commence au premier contrat : seuls la conduite, la pause et le résultat existent.
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { PORTAL } from '../src/config/platform';
import { openStudio } from './browser.mjs';

const args = new Map(process.argv.slice(3).filter((a) => a.includes('=')).map((a) => a.split('=') as [string, string]));
const folder = process.argv[2];
const save = process.argv[3]?.includes('.json') ? readFileSync(process.argv[3], 'utf8') : null;
const sizes = (args.get('tailles') ?? '640x360,1280x720').split(',').map((s) => s.split('x').map(Number));
const wanted = args.get('ecrans')?.split(',') ?? null;
const lang = args.get('langue') ?? 'fr';
/** `tactile=1` : téléphone, avec ses commandes à l'écran. */
const touch = args.has('tactile');
mkdirSync(folder, { recursive: true });

interface Hooks {
  state: string;
  autopilot(seconds: number, skill?: number): object;
  surrender(seconds: number): object;
  win(attempts?: number, skill?: number): object;
}
declare const window: { __game: Hooks };

const studio = await openStudio();
const page = await studio.open({ viewport: { width: sizes[0][0], height: sizes[0][1] }, locale: lang === 'en' ? 'en-GB' : 'fr-FR', hasTouch: touch, isMobile: touch });
if (save) await page.addInitScript((text) => localStorage.setItem('cold-exit.save', text), save);
const portal = args.has('portail');
await studio.visit(page, `?qualite=${args.get('qualite') ?? 'low'}${portal ? '&portail' : ''}&accueil`, 'window.__ready');
if (portal) {
  const [w, h] = sizes[0][0] < 1211 ? [46, 62] : [92, 64];
  await page.evaluate(([top, width, height]) => {
    (document.getElementById('ui') as HTMLElement).dataset.portal = 'poki';
    const pill = document.createElement('div');
    pill.style.cssText = `position:fixed;left:0;top:${top}%;width:${width}px;height:${height}px;z-index:50;background:#009cff;border-radius:0 24px 24px 0;opacity:.9`;
    document.body.append(pill);
  }, [PORTAL.pokiPill.percent, w, h]);
}

const shoot = async (name: string): Promise<void> => {
  if (wanted && !wanted.includes(name)) return;
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${folder}/${name}-${lang}-${width}.png`, timeout: 60000 });
  }
};
if (args.has('compteur')) await page.evaluate('window.__game.game.changeOptions({ showFps: true })');
const reach = (state: string) => page.waitForFunction((s) => window.__game.state === s, state, { timeout: 60000 });

/** Au doigt sur un téléphone, à la souris ailleurs : le jeu montre les commandes du dernier appareil utilisé. */
const press = async (selector: string, hasText?: string): Promise<void> => {
  const target = page.locator(selector, hasText ? { hasText } : {}).first();
  await (touch ? target.tap() : target.click());
};
const learn = async (): Promise<void> => {
  if (await page.locator('.screen:not([hidden]) .lesson:not([hidden]) .btn').count()) await press('.screen:not([hidden]) .lesson:not([hidden]) .btn');
};
/** Échap au clavier, bouton à l'écran sur un téléphone. */
const welcome = async (): Promise<void> => {
  if ((await page.evaluate(() => window.__game.state)) !== 'welcome') return;
  await page.waitForTimeout(1500);
  await shoot('welcome');
  await press('.screen:not([hidden]) .btn-go');
};
const pause = (): Promise<void> => (touch ? press('.round.stop') : page.keyboard.press('Escape'));

await welcome();
if (save) {
  await reach('garage');
  await shoot('garage');
  await learn();
  const back = '.screen:not([hidden]) .btn-go';
  if (!wanted || wanted.includes('style')) {
    await press('[data-key="style"]');
    for (const slot of ['paint', 'rims', 'decal', 'smoke']) {
      await press(`[data-key="slot-${slot}"]`);
      await shoot(slot === 'paint' ? 'style' : `style-${slot}`);
    }
    await press(back);
  }
  if (!wanted || wanted.some((w) => w.startsWith('route'))) {
    await press('[data-key="route"]');
    await reach('route');
    for (const id of ['rewards', 'daily', 'wins']) {
      await press(`[data-key="page-${id}"]`);
      await shoot(`route-${id}`);
    }
    await press('[data-key="back"]');
    await reach('garage');
  }
  await press('.screen:not([hidden]) .btn-go');
  await reach('contracts');
  await page.waitForTimeout(1200);
  await shoot('contracts');
  await learn();
  await press('.screen:not([hidden]) .btn-go');
  await reach('prepare');
  for (const id of args.get('atouts')?.split(',') ?? []) {
    await learn();
    await press(`[data-key="asset-${id}"]`);
  }
  await shoot('prepare');
  await learn();
  await press('.screen:not([hidden]) .btn-go');
}
await reach('drive');
await shoot('wait');
await page.evaluate(() => window.__game.autopilot(19, 0.9));
await shoot('drive');
await pause();
await reach('pause');
await shoot('pause');
if (wanted?.some((w) => w.startsWith('options'))) {
  await press('.pause .btn', 'Options');
  await reach('options');
  for (const name of ['image', 'sound', 'drive', 'controls', 'language']) {
    await press(`[data-key="page-${name}"]`);
    await shoot(`options-${name}`);
  }
  await press('.options .btn-go');
  await reach('pause');
}
if (args.has('court')) {
  await studio.close();
  process.exit(0);
}
await press('.pause .btn-go');
await reach('drive');
await page.evaluate((lost) => (lost ? window.__game.surrender(240) : window.__game.win(8)), args.get('fin') === 'perdu');
await shoot('ending');
await reach('result');
await page.waitForTimeout(600);
await shoot('result');
console.log('captures dans', folder);
await studio.close();
