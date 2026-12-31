import { expect, test, type Page } from '@playwright/test';
import { expectState, openGame, reload } from './helpers';

const options = (page: Page): Promise<Record<string, unknown>> => page.evaluate(() => (JSON.parse(localStorage.getItem('cold-exit.save') ?? '{}') as { options: Record<string, unknown> }).options);
const throttle = (page: Page): Promise<number> => page.evaluate('window.__game.engine.input.intent.throttle');

test('une nouvelle partie demande la langue une seule fois, et se lance au clavier', async ({ page }) => {
  const watch = await openGame(page, '?qualite=low', true);
  await expectState(page, 'welcome');
  await expect(page.locator('[data-key="language-fr"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.welcome .btn-go')).toHaveText('Jouer');
  await page.locator('[data-key="language-en"]').click();
  await expect(page.locator('.welcome .btn-go')).toHaveText('Play');
  await expect(page.locator('.welcome-keys .keycap').first()).toHaveText('W');
  await page.locator('.welcome .btn-go').focus();
  await page.keyboard.press('Enter');
  await expectState(page, 'drive');
  await expect(page.locator('.hint')).toContainText('Hit the gas');
  expect((await options(page)).language).toBe('en');
  await reload(page);
  await expectState(page, 'drive');
  expect(watch.errors).toEqual([]);
});

test('chaque touche se change, sans conflit, et reste changée', async ({ page }) => {
  const watch = await openGame(page);
  const controls = async (): Promise<void> => {
    await page.keyboard.press('Escape');
    await page.locator('.pause .btn', { hasText: 'Options' }).click();
    await page.locator('[data-key="page-controls"]').click();
  };
  const cap = (key: string) => page.locator(`[data-key="key-${key}"]`);
  await controls();
  await cap('throttle-0').click();
  await expect(page.locator('.keys-foot .info')).toContainText('Accélérer : appuie');
  // Échap annule la demande, sans quitter les options.
  await page.keyboard.press('Escape');
  await expectState(page, 'options');
  await expect(cap('throttle-0')).toHaveText('Z');
  await cap('throttle-0').click();
  await page.keyboard.press('KeyI');
  await expect(cap('throttle-0')).toHaveText('I');
  // Une touche refusée laisse la demande ouverte.
  await cap('handbrake-0').click();
  await page.keyboard.press('Enter');
  await expect(page.locator('.keys-foot .info')).toContainText('ne peut pas');
  // Une touche déjà prise change de place avec l'ancienne.
  await page.keyboard.press('KeyL');
  await expect(cap('handbrake-0')).toHaveText('L');
  await expect(cap('lights-0')).toHaveText('Espace');
  await expect(page.locator('.keys-foot .info')).toContainText('Phares');
  await page.locator('.options .btn-go').click();
  await page.locator('.pause .btn-go').click();
  await expectState(page, 'drive');
  await expect(page.locator('.hint .keycap').first()).toHaveText('I');
  await page.keyboard.down('KeyI');
  await expect.poll(() => throttle(page)).toBe(1);
  await page.keyboard.up('KeyI');
  await expect.poll(() => throttle(page)).toBe(0);
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(400);
  expect(await throttle(page)).toBe(0);
  await page.keyboard.up('KeyW');
  await reload(page);
  await controls();
  await expect(cap('throttle-0')).toHaveText('I');
  await page.locator('[data-key="keys-reset"]').click();
  await expect(cap('throttle-0')).toHaveText('Z');
  await expect(cap('handbrake-0')).toHaveText('Espace');
  await expect(page.locator('[data-key="keys-reset"]')).toBeDisabled();
  expect(watch.errors).toEqual([]);
});

test('F passe en plein écran et en revient', async ({ page }) => {
  await openGame(page);
  const full = (): Promise<boolean> => page.evaluate(() => document.fullscreenElement !== null);
  await page.keyboard.press('KeyF');
  await expect.poll(full).toBe(true);
  await page.keyboard.press('KeyF');
  await expect.poll(full).toBe(false);
  await page.keyboard.press('KeyP');
  await page.locator('.pause .btn', { hasText: 'Options' }).click();
  await page.locator('[data-key="flag-fullscreen"]').click();
  await expect.poll(full).toBe(true);
  await expect(page.locator('[data-key="flag-fullscreen"]')).toHaveAttribute('aria-checked', 'true');
});

/** Le compteur est sous le plan, dans sa largeur, et ne le déplace pas. */
async function meterUnderMap(page: Page): Promise<void> {
  const box = async (s: string) => (await page.locator(s).boundingBox())!;
  for (const size of [{ width: 568, height: 320 }, { width: 640, height: 360 }, { width: 1280, height: 720 }]) {
    await page.setViewportSize(size);
    await page.evaluate("window.__game.game.changeOptions({ showFps: false })");
    const alone = await box('.minimap');
    await page.evaluate("window.__game.game.changeOptions({ showFps: true })");
    await expect(page.locator('.meter b')).toHaveText(/images/, { timeout: 30_000 });
    const [map, meter] = [await box('.minimap'), await box('.meter')];
    expect(meter.y).toBeGreaterThanOrEqual(map.y + map.height);
    expect(meter.x).toBeGreaterThanOrEqual(map.x - 1);
    expect(meter.x + meter.width).toBeLessThanOrEqual(map.x + map.width + 1);
    expect(meter.y + meter.height).toBeLessThanOrEqual(size.height);
    expect(Math.abs(map.x - alone.x)).toBeLessThan(1);
  }
}

test('le compteur d’images par seconde s’affiche sous le plan', async ({ page }) => {
  await openGame(page);
  await meterUnderMap(page);
});

test.describe('au doigt', () => {
  test.use({ hasTouch: true, isMobile: true });

  test('volant ou flèches : au premier écran, puis dans la pause', async ({ page }) => {
    await openGame(page, '?qualite=low', true);
    await page.locator('.welcome [data-key="steering-arrows"]').tap();
    await page.locator('.welcome .btn-go').tap();
    await expectState(page, 'drive');
    await expect(page.locator('.touch-arrows')).toBeVisible();
    await expect(page.locator('.touch-wheel')).toBeHidden();
    await page.locator('.round.stop').tap();
    await page.locator('.pause [data-key="steering-wheel"]').tap();
    await page.locator('.pause .btn-go').tap();
    await expect(page.locator('.touch-wheel')).toBeVisible();
    await expect(page.locator('.touch-arrows')).toBeHidden();
    expect((await options(page)).touchSteering).toBe('wheel');
  });

  test('le compteur reste sous le plan', async ({ page }) => {
    await openGame(page);
    await meterUnderMap(page);
  });
});
