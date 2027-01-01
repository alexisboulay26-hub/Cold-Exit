import { expect, test, type Page } from '@playwright/test';

/** Builds livrés, sans crochet de test : le SDK officiel est remplacé par un faux qui note ses appels, ou bloqué. */
const SDK = { poki: 'https://game-cdn.poki.com/scripts/v2/poki-sdk.js', crazygames: 'https://sdk.crazygames.com/crazygames-sdk-v3.js' } as const;

declare global {
  interface Window {
    __calls: string[];
    __done: number[];
    __context: Record<string, string | number>;
    __cloud: Record<string, string>;
    /** Connexion : le portail met la partie du compte à la place de celle de l'invité. */
    __login(user: object, cloud: Record<string, string>): void;
    __mute(on: boolean): void;
  }
}

/** Joueur déjà avancé, avec une voiture bien abîmée. Sauvegarde de la version 2, d'avant l'XP : elle doit encore s'ouvrir. */
const SAVED = JSON.stringify({
  v: 2,
  progress: {
    won: 3, story: 3, played: 4, money: 5000, car: 'marlo', lessons: ['drive', 'prepare', 'memory', 'garage', 'watched'],
    cars: { marlo: { condition: { engine: 0.62, zones: [0.2, 0.4, 0.4, 0.5], tires: [1, 1, 1, 1], lights: [true, false], pull: 0 }, upgrades: {} } },
  },
  options: { quality: 'low' },
});

const POKI = `
  window.__calls = [];
  const log = (n) => window.__calls.push(n);
  const video = (name, f) => { log(name); if (f) f(); return new Promise((r) => setTimeout(() => { log(name + '-end'); r(true); }, 700)); };
  window.PokiSDK = {
    init: () => { log('init'); return Promise.resolve(); },
    movePill: () => {},
    gameLoadingFinished: () => log('loaded'),
    gameplayStart: () => log('start'),
    gameplayStop: () => log('stop'),
    commercialBreak: (f) => video('ad', f).then(() => undefined),
    rewardedBreak: (f) => video('video', f),
  };`;

const crazy = (ads: boolean, saved: string | null, locale = 'en-US') => `
  window.__calls = [];
  window.__done = [];
  const log = (n) => window.__calls.push(n);
  window.__cloud = ${saved ? `{ 'cold-exit.save': ${JSON.stringify(saved)} }` : '{}'};
  const listeners = [];
  window.__mute = (on) => listeners.forEach((f) => f({ muteAudio: on }));
  window.CrazyGames = { SDK: {
    environment: 'crazygames',
    init: () => { log('init'); return Promise.resolve(); },
    ad: { requestAd: (type, c) => {
      log(type);
      if (!${ads}) { setTimeout(() => c.adError({ code: 'adsDisabled', message: 'basic' }), 20); return; }
      setTimeout(() => { c.adStarted(); setTimeout(() => { log(type + '-end'); c.adFinished(); }, 500); }, 50);
    } },
    game: {
      settings: { muteAudio: false }, addSettingsChangeListener: (f) => listeners.push(f),
      loadingStart: () => log('loading'), loadingStop: () => log('loaded'), gameplayStart: () => log('start'), gameplayStop: () => log('stop'), happytime: () => log('happy'),
      reportGameCompletedPercentage: (n) => window.__done.push(n), setGameContext: (c) => { window.__context = c; },
    },
    data: { getItem: (k) => window.__cloud[k] ?? null, setItem: (k, v) => { window.__cloud[k] = v; } },
    user: { systemInfo: { locale: '${locale}', device: { type: 'desktop' } }, addAuthListener: (f) => { window.__login = (u, cloud) => { window.__cloud = cloud; f(u); }; } },
  } };`;

interface Watch {
  errors: string[];
  outside: string[];
}

/** Ouvre un build livré. `sdk` : script servi à la place du vrai, `blocked`, ou `mute` s'il ne répond jamais. */
async function open(page: Page, build: 'local' | 'poki' | 'crazygames', sdk: string | 'blocked' | 'mute', saved: string | null): Promise<Watch> {
  const watch: Watch = { errors: [], outside: [] };
  page.on('pageerror', (e) => watch.errors.push(e.message));
  page.on('console', (m) => watch.errors.push(...(['error', 'warning', 'log', 'info'].includes(m.type()) && !m.text().includes('ERR_FAILED') && !m.text().includes('GPU stall') ? [m.text()] : [])));
  await page.route((url) => url.hostname !== 'localhost', async (route) => {
    const url = route.request().url();
    watch.outside.push(url);
    if (sdk === 'mute') return;
    if (sdk === 'blocked') await route.abort();
    else await route.fulfill({ contentType: 'text/javascript', body: sdk });
  });
  if (saved) await page.addInitScript((s) => localStorage.getItem('cold-exit.save') ?? localStorage.setItem('cold-exit.save', s), saved);
  await page.goto(`../${build}/`);
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 90_000 });
  return watch;
}

const calls = (page: Page): Promise<string[]> => page.evaluate(() => window.__calls);
const expectCalls = (page: Page, wanted: string[]): Promise<void> => expect.poll(() => calls(page), { timeout: 30_000 }).toEqual(wanted);
const go = (page: Page): Promise<void> => page.locator('.screen:not([hidden]) .btn-go').click();
const atWheel = (page: Page): Promise<void> => expect(page.locator('.screen:not([hidden])')).toHaveCount(0, { timeout: 40_000 });

/**
 * De l'ouverture à la dernière validation avant de conduire. Une ancienne partie choisit aussi sa langue, une fois,
 * sauf sur un portail qui la connaît.
 */
async function prepared(page: Page, direct = false): Promise<void> {
  if (!direct) {
    await expect(page.locator('.welcome')).toBeVisible();
    await go(page);
  }
  await expect(page.locator('.garage')).toBeVisible();
  await go(page);
  await expect(page.locator('.contracts')).toBeVisible();
  await go(page);
  await expect(page.locator('.prepare')).toBeVisible();
}

const progress = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('cold-exit.save') ?? '{}').progress);

async function drive(page: Page): Promise<void> {
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(700);
  await page.keyboard.up('KeyW');
}

test('Poki : événements dans l’ordre, publicité au départ seulement, réparation contre une vidéo finie', async ({ page }) => {
  const watch = await open(page, 'poki', POKI, SAVED);
  await expectCalls(page, ['init', 'loaded']);
  await prepared(page);
  await go(page);
  // Pendant la publicité, rien ne répond et le contrat ne commence pas.
  await expect.poll(() => page.evaluate(() => (document.getElementById('ui') as HTMLElement).inert)).toBe(true);
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await expect(page.locator('.prepare')).toBeVisible();
  await atWheel(page);
  const start = ['init', 'loaded', 'ad', 'ad-end'];
  await expectCalls(page, start);
  await drive(page);
  await expectCalls(page, [...start, 'start']);
  await page.keyboard.press('Escape');
  await expect(page.locator('.pause')).toBeVisible();
  await expectCalls(page, [...start, 'start', 'stop']);
  // Reprendre une fuite ne montre jamais de publicité.
  await go(page);
  await atWheel(page);
  await drive(page);
  const twice = [...start, 'start', 'stop', 'start'];
  await expectCalls(page, twice);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Abandonner le contrat' }).click();
  await expect(page.locator('.result')).toBeVisible();
  await expectCalls(page, [...twice, 'stop']);

  const reward = page.locator('.btn-reward');
  const again = page.locator('.result .btn-go');
  const [a, b] = [await again.boundingBox(), await reward.boundingBox()];
  if (!a || !b) throw new Error('boutons absents');
  expect(a.width * a.height).toBeGreaterThanOrEqual(b.width * b.height - 1);
  expect(Math.abs(a.y - b.y)).toBeLessThan(2);
  // Une ancienne partie a touché l'argent de ses niveaux à l'ouverture.
  const before = await progress(page);
  expect(before.money).toBeGreaterThanOrEqual(5000);
  await reward.click();
  await expect(page.getByText('Voiture réparée gratuitement')).toBeVisible();
  await expect(reward).toHaveCount(0);
  const kept = await progress(page);
  expect(kept.cars.marlo.condition).toMatchObject({ engine: 1, zones: [1, 1, 1, 1] });
  expect(kept.money).toBe(before.money);
  // Une vidéo vient d'être vue : le départ suivant est immédiat.
  await again.click();
  await atWheel(page);
  await expectCalls(page, [...twice, 'stop', 'video', 'video-end']);
  expect(watch.errors).toEqual([]);
  expect(watch.outside).toEqual([SDK.poki]);
});

test('Poki : un nouveau joueur conduit tout de suite et ne voit aucune publicité avant sa première réussite', async ({ page }) => {
  const watch = await open(page, 'poki', POKI, null);
  // Seul écran avant de conduire : la langue, déjà choisie d'après le navigateur.
  await expect(page.locator('.welcome')).toBeVisible();
  await go(page);
  await atWheel(page);
  await expectCalls(page, ['init', 'loaded']);
  await drive(page);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Abandonner le contrat' }).click();
  await expect(page.locator('.result')).toBeVisible();
  await expect(page.locator('.btn-reward')).toHaveCount(0);
  await go(page);
  await atWheel(page);
  await expectCalls(page, ['init', 'loaded', 'start', 'stop']);
  expect(watch.errors).toEqual([]);
});

test('CrazyGames, lancement « Basic » : sans publicité, tout marche et aucun bouton n’est sans effet', async ({ page }) => {
  const watch = await open(page, 'crazygames', crazy(false, SAVED), null);
  // La partie vient du compte du joueur, la langue du portail : rien à choisir.
  await expect(page.locator('.garage')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.lang)).toBe('en');
  await prepared(page, true);
  await go(page);
  await atWheel(page);
  await drive(page);
  await expectCalls(page, ['init', 'loading', 'loaded', 'midgame', 'start']);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Abandon the job' }).click();
  await expect(page.locator('.result')).toBeVisible();
  await expect(page.locator('.btn-reward')).toHaveCount(0);
  expect(await page.evaluate(() => JSON.parse(window.__cloud['cold-exit.save']).progress.played)).toBe(5);
  // Rien d'enregistré hors du compte, et le portail sait où en est le joueur.
  expect(await page.evaluate(() => localStorage.getItem('cold-exit.save'))).toBeNull();
  expect(await page.evaluate(() => window.__done.length)).toBeGreaterThan(0);
  expect(await page.evaluate(() => window.__context)).toMatchObject({ won: 3, played: 5, car: 'marlo' });
  expect(watch.errors).toEqual([]);
  expect(watch.outside).toEqual([SDK.crazygames]);
});

test('CrazyGames, lancement complet : la vidéo est proposée une fois les publicités prouvées', async ({ page }) => {
  await open(page, 'crazygames', crazy(true, SAVED), null);
  await prepared(page, true);
  await go(page);
  await atWheel(page);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Abandon the job' }).click();
  await page.locator('.btn-reward').click();
  await expect(page.getByText('Car repaired for free')).toBeVisible();
  await expectCalls(page, ['init', 'loading', 'loaded', 'midgame', 'midgame-end', 'rewarded', 'rewarded-end']);
});

test('CrazyGames : un nouveau joueur est au volant dès la fin du chargement, dans sa langue', async ({ page }) => {
  const watch = await open(page, 'crazygames', crazy(false, null, 'fr-FR'), null);
  await atWheel(page);
  expect(await page.evaluate(() => document.documentElement.lang)).toBe('fr');
  await expectCalls(page, ['init', 'loading', 'loaded']);
  await drive(page);
  await expectCalls(page, ['init', 'loading', 'loaded', 'start']);
  // Pas de bouton plein écran : le site a le sien.
  await page.keyboard.press('KeyP');
  await expect(page.locator('.pause')).toBeVisible();
  await page.getByRole('button', { name: 'Options' }).click();
  await expect(page.locator('.options')).toBeVisible();
  await expect(page.getByText('Plein écran')).toHaveCount(0);
  expect(watch.errors).toEqual([]);
});

test('CrazyGames : se connecter en cours de jeu rouvre la partie du compte, jamais pendant une fuite', async ({ page }) => {
  await open(page, 'crazygames', crazy(false, null), null);
  await atWheel(page);
  await drive(page);
  let loads = 0;
  page.on('load', () => loads++);
  await page.evaluate((save) => window.__login({ username: 'x' }, { 'cold-exit.save': save }), SAVED);
  await page.waitForTimeout(800);
  expect(loads).toBe(0);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Abandon the job' }).click();
  await expect(page.locator('.result')).toBeVisible();
  expect(loads).toBe(0);
  // La fuite de l'invité vient d'être enregistrée : la partie du compte est intacte.
  expect(await page.evaluate(() => window.__cloud['cold-exit.save'])).toBe(SAVED);
  await go(page);
  await expect.poll(() => loads, { timeout: 30_000 }).toBe(1);
});

for (const build of ['poki', 'crazygames'] as const) {
  test(`${build} : SDK bloqué, le jeu se joue entièrement`, async ({ page }) => {
    const watch = await open(page, build, 'blocked', SAVED);
    await prepared(page);
    await go(page);
    await atWheel(page);
    await drive(page);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Abandonner le contrat' }).click();
    await expect(page.locator('.result')).toBeVisible();
    await expect(page.locator('.btn-reward')).toHaveCount(0);
    await go(page);
    await atWheel(page);
    expect(watch.errors).toEqual([]);
    expect(watch.outside).toEqual([SDK[build]]);
  });
}

test('Poki : SDK qui ne répond jamais, le jeu démarre quand même', async ({ page }) => {
  await open(page, 'poki', 'mute', null);
  await go(page);
  await atWheel(page);
  await drive(page);
  await page.keyboard.press('Escape');
  await expect(page.locator('.pause')).toBeVisible();
});

test('build autonome : aucune requête externe', async ({ page }) => {
  const watch = await open(page, 'local', 'blocked', SAVED);
  await prepared(page);
  await go(page);
  await atWheel(page);
  await drive(page);
  expect(watch.errors).toEqual([]);
  expect(watch.outside).toEqual([]);
});
