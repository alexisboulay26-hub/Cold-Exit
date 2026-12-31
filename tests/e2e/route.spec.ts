import { expect, test, type Page } from '@playwright/test';
import { expectState, openGame, progress, reload, type Kept } from './helpers';

type Grown = Kept & { xp: number; vouchers: number; achievements: string[]; cars: Record<string, { look: { paint: string | null } } | undefined> };
const grown = async (page: Page): Promise<Grown> => (await progress(page)) as unknown as Grown;

test('un contrat réussi rapporte de l’XP, un quartier et une peinture', async ({ page }) => {
  const watch = await openGame(page);
  expect((await page.evaluate(() => window.__game.win(12))).phase).toBe('won');
  await expectState(page, 'result');
  await expect(page.locator('.xp .level-badge')).toHaveText(/^Niveau [23]$/);
  await expect(page.locator('.xp')).toContainText('Contrat réussi à');
  await expect(page.locator('.xp')).toContainText('Succès : Premier coup');
  const p = await grown(page);
  expect(p.xp).toBeGreaterThan(200);
  expect(p.achievements).toContain('first');
  await page.locator('.result .btn-go').click();
  await expectState(page, 'garage');

  // La peinture gagnée se met tout de suite, et reste après un rechargement.
  await page.locator('[data-key="style"]').click();
  // Une peinture verrouillée s'explique, sans se mettre.
  await page.locator('[data-key="look-or"]').click({ force: true });
  await expect(page.locator('.garage .info')).toContainText('niveau 25');
  expect((await grown(page)).cars.marlo?.look.paint).toBeNull();
  await page.locator('[data-key="look-azur"]').click();
  await expect(page.locator('[data-key="look-azur"]')).toHaveAttribute('aria-pressed', 'true');
  await reload(page);
  expect((await grown(page)).cars.marlo?.look.paint).toBe('azur');

  // La route : récompenses, missions du jour, succès.
  await page.locator('[data-key="route"]').click();
  await expectState(page, 'route');
  await expect(page.locator('.step[data-state="got"]')).not.toHaveCount(0);
  await page.locator('[data-key="level-15"]').click();
  await expect(page.locator('.route .info').first()).toContainText('troisième atout');
  await page.locator('[data-key="page-daily"]').click();
  await expect(page.locator('.mission')).toHaveCount(3);
  await page.locator('[data-key="page-wins"]').click();
  await expect(page.locator('.win[data-state="got"]')).not.toHaveCount(0);
  await page.keyboard.press('Escape');
  await expectState(page, 'garage');
  expect(watch.errors).toEqual([]);
});

test('un quartier gagné ouvre ses rues et ses contrats', async ({ page }) => {
  await openGame(page);
  const zones = (): Promise<string[]> => page.evaluate('window.__game.engine.world.zones');
  expect(await zones()).toEqual([]);
  await page.evaluate(() => window.__game.patch({ won: 8, story: 6, played: 9, xp: 20_000, lessons: ['drive', 'prepare', 'memory', 'garage', 'watched'] } as never));
  await reload(page);
  await expectState(page, 'garage');
  expect((await zones()).sort()).toEqual(['faubourg', 'hauts', 'val']);
  expect((await grown(page)).vouchers).toBeGreaterThan(0);
  await page.locator('.garage .btn-go').click();
  await expectState(page, 'contracts');
  await page.locator('.contracts .btn-go').click();
  await expectState(page, 'prepare');
  // Avantage du niveau 15 : trois atouts.
  await expect(page.locator('.prepare')).toContainText('/3');
});
