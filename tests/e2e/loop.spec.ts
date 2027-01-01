import { expect, test, type Page } from '@playwright/test';
import { ECONOMY } from '../../src/config/economy';
import { expectState, openGame, progress, reload, type Kept } from './helpers';

const press = (page: Page, name: string | RegExp): Promise<void> => page.getByRole('button', { name, exact: typeof name === 'string' }).click();

/** Partie déjà avancée : enregistrée, puis rouverte comme le ferait un joueur. */
async function resumeWith(page: Page, changes: Partial<Kept>): Promise<void> {
  await page.evaluate((c) => window.__game.patch(c), changes);
  await reload(page);
  await expectState(page, 'garage');
}

/** Du garage au volant, avec les choix proposés. */
async function toTheWheel(page: Page): Promise<void> {
  await press(page, 'Prochain contrat');
  await expectState(page, 'contracts');
  await press(page, 'Préparer');
  await expectState(page, 'prepare');
  const lesson = page.getByRole('button', { name: 'Compris' });
  if (await lesson.count()) await lesson.click();
  await press(page, 'En place');
  await expectState(page, 'drive');
}

test('enchaîne les six contrats, puis retrouve sa progression en rechargeant la page', async ({ page }) => {
  test.setTimeout(300_000);
  const watch = await openGame(page);
  for (let k = 0; k < 6; k++) {
    await expectState(page, 'drive');
    const end = await page.evaluate(() => window.__game.win(16));
    expect(end.phase, `contrat ${k + 1}`).toBe('won');
    await expectState(page, 'result');
    await press(page, 'Continuer');
    await expectState(page, 'garage');
    expect(await progress(page)).toMatchObject({ story: k + 1, won: k + 1 });
    const repair = page.getByRole('button', { name: /^Réparer/ });
    if (await repair.count()) await repair.click();
    if (k < 5) await toTheWheel(page);
  }
  const before = await progress(page);
  expect(before.money).toBeGreaterThan(9000);
  await reload(page);
  await expectState(page, 'garage');
  expect(await progress(page)).toEqual(before);
  // Les contrats continuent après le dernier contrat écrit.
  await press(page, 'Prochain contrat');
  await expectState(page, 'contracts');
  await expect(page.getByRole('button', { name: 'Préparer' })).toBeEnabled();
  expect(watch.errors).toEqual([]);
  expect(watch.outside).toEqual([]);
});

test('un achat se paie une fois et survit au rechargement', async ({ page }) => {
  const watch = await openGame(page);
  await resumeWith(page, { money: 14_000, story: 3, won: 3, played: 3 });
  await press(page, /^Moteur/);
  await expect.poll(async () => (await progress(page)).money).toBe(12_600);
  await press(page, /^Pico RS/);
  const buy = page.getByRole('button', { name: 'Acheter' });
  await expect(buy).toBeEnabled();
  await buy.click();
  await expect.poll(async () => (await progress(page)).money).toBe(600);
  expect(await progress(page)).toMatchObject({ car: 'pico' });
  await press(page, /^Vesper GT/);
  await expect(page.getByRole('button', { name: 'Acheter' })).toBeDisabled();
  await reload(page);
  const kept = await progress(page);
  expect(kept).toMatchObject({ money: 600, car: 'pico' });
  expect(kept.cars.marlo?.upgrades.engine).toBe(1);
  // La voiture choisie est bien celle qu'on conduit.
  await toTheWheel(page);
  expect(await page.evaluate(() => (window.__game.run.car as unknown as { spec: { id: string } }).spec.id)).toBe('pico');
  expect(watch.errors).toEqual([]);
});

test('un joker choisi est dépensé au départ, et un joker épuisé s’explique', async ({ page }) => {
  const watch = await openGame(page);
  const stock = async (): Promise<Record<string, number>> => (await progress(page) as unknown as { jokers: Record<string, number> }).jokers;
  await resumeWith(page, { money: 2500, story: 1, won: 1, played: 1, lessons: ['garage', 'prepare', 'patrols', 'memory'], achievements: ['first'], jokers: { scanner: 2, gate: 0, plates: 1, relay: 0, decoy: 1 } } as never);
  const plan = async (): Promise<void> => {
    await press(page, 'Prochain contrat');
    await press(page, 'Préparer');
    await expectState(page, 'prepare');
  };
  await plan();
  const tile = (id: string) => page.locator(`[data-key="asset-${id}"]`);
  await expect(tile('scanner')).toContainText('2');
  // Plus en réserve : le jeu dit où en gagner, et rien n'est pris.
  await tile('relay').click({ force: true });
  await expect(page.locator('.prepare .info')).toContainText('se gagnent sur la route');
  await expect(tile('relay')).toHaveAttribute('aria-pressed', 'false');
  await tile('scanner').click();
  await tile('plates').click();
  await expect(page.locator('.prepare')).toContainText('Jokers 2/2');
  await tile('decoy').click();
  await expect(page.locator('.prepare .info')).toContainText('jokers au plus');
  expect(await stock(), 'rien n’est dépensé avant le départ').toMatchObject({ scanner: 2, plates: 1 });
  await press(page, 'En place');
  await expectState(page, 'drive');
  expect(await stock()).toEqual({ scanner: 1, gate: 0, plates: 0, relay: 0, decoy: 1 });
  expect(await page.evaluate(() => (window.__game.run as unknown as { setup: { assets: object } }).setup.assets)).toMatchObject({ scanner: true, falsePlates: true, fakeAlert: false });
  // Raté : le résultat dit ce qui est parti, et « Recommencer » ne dépense rien.
  await page.evaluate(() => window.__game.surrender(240));
  await expectState(page, 'result');
  await expect(page.locator('.result .notes')).toContainText('Jokers dépensés : Scanner, Fausses plaques');
  await press(page, 'Recommencer');
  await expectState(page, 'drive');
  expect(await stock()).toMatchObject({ scanner: 1, plates: 0, decoy: 1 });
  expect(await page.evaluate(() => (window.__game.run as unknown as { setup: { assets: object } }).setup.assets)).toMatchObject({ scanner: false, falsePlates: false });
  // Dépensés pour de bon, même après un rechargement.
  await reload(page);
  expect(await stock()).toMatchObject({ scanner: 1, plates: 0, decoy: 1 });
  expect(watch.errors).toEqual([]);
});

test('une voiture de la route ne s’achète pas', async ({ page }) => {
  const watch = await openGame(page);
  await resumeWith(page, { money: 500_000, story: 3, won: 3, played: 3 });
  await expect(page.locator('.cars .tab')).toHaveCount(10);
  await press(page, /^Nocturne 12/);
  await expect(page.locator('.purchase')).toContainText('palier 50');
  await expect(page.getByRole('button', { name: 'Acheter' })).toHaveCount(0);
  await press(page, /^Tonnerre V8/);
  await press(page, 'Acheter');
  await expect.poll(async () => (await progress(page)).car).toBe('tonnerre');
  // Feuilleter tout le garage ne remplit pas la mémoire d'un téléphone : trois voitures au plus y restent.
  const tabs = page.locator('.cars .tab');
  for (let i = 0; i < 10; i++) {
    await tabs.nth(i).click();
    await expect(tabs.nth(i)).toHaveAttribute('aria-pressed', 'true');
  }
  const loaded = await page.evaluate(() => (window.__game as unknown as { engine: { runView: { fleet: { loaded: string[] } } } }).engine.runView.fleet.loaded);
  const mine = Object.keys(ECONOMY.prices);
  expect(loaded.filter((id) => mine.includes(id)).length).toBeLessThanOrEqual(3);
  expect(watch.errors).toEqual([]);
});

test('toute la boucle se joue au clavier seul', async ({ page }) => {
  await openGame(page);
  await resumeWith(page, { money: 2500, story: 1, won: 1, played: 1, lessons: ['garage'] });
  await page.keyboard.press('Enter');
  await expectState(page, 'contracts');
  await page.keyboard.press('Enter');
  await expectState(page, 'prepare');
  await expect(page.getByRole('button', { name: 'Compris' })).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await expectState(page, 'contracts');
  await page.keyboard.press('Enter');
  await expectState(page, 'prepare');
  // Deuxième visite, deuxième explication : les patrouilles.
  await expect(page.locator('.prepare .lesson')).toContainText('patrouilles');
  await page.keyboard.press('Enter');
  await expect(page.locator('.prepare .lesson')).toHaveCount(0);
  await page.keyboard.press('Enter');
  await expectState(page, 'drive');
});

test('sans stockage, le jeu se joue quand même et prévient le joueur', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('bloqué', 'SecurityError');
      },
    });
  });
  const watch = await openGame(page);
  await expectState(page, 'drive');
  expect((await page.evaluate(() => window.__game.win(12))).phase).toBe('won');
  await expectState(page, 'result');
  await press(page, 'Continuer');
  await expectState(page, 'garage');
  await expect(page.getByText('Ce navigateur bloque la sauvegarde')).toBeVisible();
  expect(watch.errors).toEqual([]);
});

test('une sauvegarde illisible donne une partie neuve', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('cold-exit.save', '{"v":2,"progress":'));
  const watch = await openGame(page);
  await expectState(page, 'drive');
  await expect(page.getByText('La sauvegarde était illisible')).toBeVisible();
  expect(await progress(page)).toMatchObject({ money: 0, story: 0, won: 0 });
  expect(watch.errors).toEqual([]);
});

test('défaite : on peut changer de plan avant de recommencer', async ({ page }) => {
  await openGame(page);
  await resumeWith(page, { money: 2500, story: 1, won: 1, played: 1, lessons: ['garage', 'prepare'] });
  await toTheWheel(page);
  expect(await page.evaluate(() => window.__game.surrender(240))).toMatchObject({ phase: 'lost' });
  await expectState(page, 'result');
  await press(page, 'Changer de plan');
  await expectState(page, 'prepare');
  expect((await progress(page)).money).toBe(2500);
  await press(page, 'En place');
  await expectState(page, 'drive');
});
