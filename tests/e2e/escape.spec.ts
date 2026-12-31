import { expect, test } from '@playwright/test';
import { expectState, openGame } from './helpers';

test('démarre au volant, sans erreur ni requête externe', async ({ page }) => {
  const watch = await openGame(page);
  await expectState(page, 'drive');
  await expect(page.locator('.hud')).toBeVisible();
  await expect(page.locator('#boot')).toHaveCount(0);
  expect(await page.evaluate(() => window.__game.run.phase)).toBe('wait');
  expect(watch.errors).toEqual([]);
  expect(watch.outside).toEqual([]);
});

test('la voiture avance au clavier et se met en pause', async ({ page }) => {
  const watch = await openGame(page);
  await page.keyboard.down('KeyW');
  await expect.poll(() => page.evaluate(() => window.__game.run.car.speedKmh), { timeout: 90_000 }).toBeGreaterThan(15);
  await page.keyboard.press('Escape');
  await expectState(page, 'pause');
  await expect(page.getByRole('button', { name: 'Reprendre' })).toBeFocused();
  const frozen = await page.evaluate(() => window.__game.run.time);
  await page.waitForTimeout(900);
  expect(await page.evaluate(() => window.__game.run.time)).toBe(frozen);
  // Les flèches passent d'un bouton à l'autre, Échap reprend la partie.
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('button', { name: 'Options' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expectState(page, 'drive');
  await expect.poll(() => page.evaluate(() => window.__game.run.time)).toBeGreaterThan(frozen);
  expect(watch.errors).toEqual([]);
});

test('la perte de focus met en pause et relâche les touches', async ({ page }) => {
  await openGame(page);
  await page.keyboard.down('KeyW');
  await expect.poll(() => page.evaluate(() => window.__game.run.car.speedKmh), { timeout: 90_000 }).toBeGreaterThan(5);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expectState(page, 'pause');
  await page.getByRole('button', { name: 'Reprendre' }).click();
  await expectState(page, 'drive');
  await expect.poll(() => page.evaluate(() => window.__game.run.car.controls.throttle)).toBe(0);
});

test('défaite : arrestation, résultat, nouvelle tentative', async ({ page }) => {
  const watch = await openGame(page);
  const end = await page.evaluate(() => window.__game.surrender(240));
  expect(end).toMatchObject({ phase: 'lost', reason: 'arrested' });
  await expectState(page, 'result');
  await expect(page.getByRole('heading', { name: 'Arrestation' })).toBeVisible();
  await expect(page.getByText('Ce que la police a retenu')).toBeVisible();
  await page.getByRole('button', { name: 'Recommencer' }).click();
  await expectState(page, 'drive');
  expect(await page.evaluate(() => window.__game.run.phase)).toBe('wait');
  expect(watch.errors).toEqual([]);
});

test('victoire : police semée et planque atteinte', async ({ page }) => {
  const watch = await openGame(page);
  const end = await page.evaluate(() => window.__game.win(12));
  expect(end.phase).toBe('won');
  await expectState(page, 'result');
  await expect(page.getByRole('heading', { name: 'Police semée' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continuer' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expectState(page, 'garage');
  expect(watch.errors).toEqual([]);
});

test('abandon depuis la pause', async ({ page }) => {
  await openGame(page);
  await page.keyboard.press('KeyP');
  await expectState(page, 'pause');
  await page.getByRole('button', { name: 'Abandonner' }).click();
  await expectState(page, 'result');
  await expect(page.getByRole('heading', { name: 'Contrat abandonné' })).toBeVisible();
});

test('suit la taille de la fenêtre', async ({ page }) => {
  await openGame(page);
  for (const [width, height] of [[1031, 580], [390, 844], [844, 390], [640, 360]]) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => page.evaluate(() => {
      const r = (document.getElementById('view') as HTMLCanvasElement).getBoundingClientRect();
      return [Math.round(r.width), Math.round(r.height)];
    })).toEqual([width, height]);
    const box = await page.locator('.dash').boundingBox();
    expect(box).not.toBeNull();
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(width + 1);
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(height + 1);
  }
});
