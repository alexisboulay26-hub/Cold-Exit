import { expect, test, type Page } from '@playwright/test';
import { expectState, openGame, progress } from './helpers';

/** Faux portail de développement : `?portail`, voir src/dev/fakePortal.ts. */
interface Portal {
  events: string[];
  behaviour: 'ok' | 'refuse' | 'silent';
  setMuted(on: boolean): void;
}

/** Ce que les tests lisent dans le moteur. */
interface Engine {
  sound: { quiet: boolean };
  input: { frozen: boolean };
  draw(dt: number, time: number): void;
  stage: { renderer: { getContext(): WebGL2RenderingContext } };
}

type Inside = Window & { __portal: Portal; __game: { engine: Engine } };

const quiet = (page: Page): Promise<boolean> => page.evaluate(() => (window as unknown as Inside).__game.engine.sound.quiet);
const behave = (page: Page, b: Portal['behaviour']): Promise<void> => page.evaluate((v) => void ((window as unknown as Inside).__portal.behaviour = v), b);

/** Un contrat gagné par le pilote automatique, avec un joueur déjà avancé. */
async function winOne(page: Page): Promise<void> {
  await openGame(page, '?qualite=low&portail');
  await page.evaluate(() => window.__game.patch({ won: 2, played: 2 }));
  expect((await page.evaluate(() => window.__game.win(14))).phase).toBe('won');
  await expectState(page, 'result');
}

test('doubler le gain : une vidéo finie, une seule fois, son coupé pendant qu’elle passe', async ({ page }) => {
  await winOne(page);
  const before = (await progress(page)).money;
  await page.locator('.btn-reward').click();
  await expect(page.locator('#fake-ad')).toBeVisible();
  expect(await quiet(page)).toBe(true);
  await page.keyboard.press('Enter');
  await expectState(page, 'result');
  await expect(page.getByText('Vidéo regardée')).toBeVisible();
  expect(await quiet(page)).toBe(false);
  expect((await progress(page)).money).toBe(before * 2);
  await expect(page.locator('.btn-reward')).toHaveCount(0);
  await expect(page.locator('.result .btn-go')).toBeFocused();
  // L'argent est déjà enregistré.
  await page.reload();
  await page.waitForFunction(() => window.__ready, null, { timeout: 90_000 });
  expect((await progress(page)).money).toBe(before * 2);
});

test('vidéo refusée ou portail muet : aucun gain, le jeu reste utilisable', async ({ page }) => {
  await winOne(page);
  const { money } = await progress(page);
  await behave(page, 'refuse');
  await page.locator('.btn-reward').click();
  await expect(page.getByText('pas de récompense')).toBeVisible();
  expect((await progress(page)).money).toBe(money);
  await page.locator('.result .btn-go').click();
  await expectState(page, 'garage');
  // Le portail ne répond plus : le départ attend quelques secondes, puis la fuite commence.
  await behave(page, 'silent');
  await page.locator('.garage .btn-go').click();
  await page.locator('.contracts .btn-go').click();
  await expectState(page, 'prepare');
  const lesson = page.getByRole('button', { name: 'Compris' });
  if (await lesson.count()) await lesson.click();
  await page.locator('.prepare .btn-go').click();
  expect(await page.evaluate(() => (window as unknown as Inside).__game.engine.input.frozen)).toBe(true);
  await expectState(page, 'drive');
  expect(await page.evaluate(() => (window as unknown as Inside).__game.engine.input.frozen)).toBe(false);
});

test('le portail peut imposer le silence, quel que soit l’état du jeu', async ({ page }) => {
  await openGame(page, '?qualite=low&portail');
  expect(await quiet(page)).toBe(false);
  await page.evaluate(() => (window as unknown as Inside).__portal.setMuted(true));
  expect(await quiet(page)).toBe(true);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  expect(await quiet(page)).toBe(true);
  await page.evaluate(() => (window as unknown as Inside).__portal.setMuted(false));
  expect(await quiet(page)).toBe(false);
});

for (const qualite of ['low', 'medium']) {
  test(`affichage 3D perdu puis rendu, qualité ${qualite} : la fuite attend en pause et l’image revient à l’identique`, async ({ page }) => {
    const watch = await openGame(page, `?qualite=${qualite}`);
    await expectState(page, 'drive');
    await page.evaluate(() => window.__game.autopilot(4));
    /** Couleur moyenne de l'image, par neuvième d'écran. */
    const image = (): Promise<number[]> => page.evaluate(() => {
      const { engine } = (window as unknown as Inside).__game;
      engine.draw(0, 5);
      const gl = engine.stage.renderer.getContext();
      const [w, h] = [gl.drawingBufferWidth, gl.drawingBufferHeight];
      const px = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const sum = new Array<number>(9).fill(0);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) sum[Math.floor((y * 3) / h) * 3 + Math.floor((x * 3) / w)] += px[(y * w + x) * 4] + px[(y * w + x) * 4 + 1] + px[(y * w + x) * 4 + 2];
      return sum.map((s) => s / ((w * h) / 9) / 3);
    });
    await page.keyboard.press('Escape');
    await expectState(page, 'pause');
    const before = await image();
    expect(Math.max(...before)).toBeGreaterThan(20);
    const lose = (): Promise<void> => page.evaluate(() => {
      const gl = (window as unknown as Inside).__game.engine.stage.renderer.getContext();
      const w = window as unknown as { __lose?: WEBGL_lose_context | null };
      w.__lose ??= gl.getExtension('WEBGL_lose_context');
      w.__lose?.loseContext();
    });
    const giveBack = (): Promise<void> => page.evaluate(() => (window as unknown as { __lose: WEBGL_lose_context }).__lose.restoreContext());
    // En pause, rien ne bouge : les deux images doivent être les mêmes.
    await lose();
    await expect(page.getByText('L’affichage s’est interrompu')).toBeVisible();
    // Le navigateur tarde : le jeu propose de relancer.
    await expect(page.getByRole('button', { name: 'Relancer le jeu' })).toBeVisible();
    await giveBack();
    await expect(page.getByText('L’affichage s’est interrompu')).toBeHidden();
    await expectState(page, 'pause');
    const after = await image();
    for (const [i, v] of before.entries()) expect(Math.abs(after[i] - v), `zone ${i} : ${v.toFixed(1)} puis ${after[i].toFixed(1)}`).toBeLessThan(4);
    await page.keyboard.press('Enter');
    await expectState(page, 'drive');
    // Au volant, la fuite s'arrête et attend.
    await lose();
    await expect(page.getByText('L’affichage s’est interrompu')).toBeVisible();
    await expectState(page, 'pause');
    await giveBack();
    await expect(page.getByText('L’affichage s’est interrompu')).toBeHidden();
    await page.keyboard.press('Enter');
    await expectState(page, 'drive');
    expect(watch.errors.filter((e) => !/context/i.test(e))).toEqual([]);
  });
}
