import { expect, test, type Page } from '@playwright/test';
import { expectState, openGame } from './helpers';

/** Perte de l'affichage 3D pendant le chargement, sans retour : ce que fait un téléphone dont la carte graphique plante. */
test.use({ viewport: { width: 640, height: 360 }, hasTouch: true, isMobile: true });

/** Perd l'affichage dès le premier dessin de la ville, pendant les `times` premiers chargements. */
const loseWhileLoading = (page: Page, times: number): Promise<unknown> => page.addInitScript((most) => {
  const key = 'essai.pertes';
  const lost = Number(sessionStorage.getItem(key) ?? 0);
  if (lost >= most) return;
  const draw = WebGL2RenderingContext.prototype.drawElements;
  let drawn = 0;
  WebGL2RenderingContext.prototype.drawElements = function (...a) {
    draw.apply(this, a);
    if (++drawn !== 40) return;
    sessionStorage.setItem(key, String(lost + 1));
    this.getExtension('WEBGL_lose_context')?.loseContext();
  };
}, times);

const visits = (page: Page): string[] => {
  const seen: string[] = [];
  page.on('framenavigated', (f) => f === page.mainFrame() && seen.push(f.url()));
  return seen;
};

/** Part de pixels presque blancs, et nombre de couleurs franchement différentes, de l'image affichée. */
async function look(page: Page): Promise<{ white: number; colors: number }> {
  const shot = (await page.locator('#view').screenshot()).toString('base64');
  return page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const c = document.createElement('canvas');
    c.width = 160;
    c.height = 90;
    const g = c.getContext('2d') as CanvasRenderingContext2D;
    g.drawImage(image, 0, 0, 160, 90);
    const px = g.getImageData(0, 0, 160, 90).data;
    const seen = new Set<number>();
    let white = 0;
    for (let i = 0; i < px.length; i += 4) {
      if (Math.min(px[i], px[i + 1], px[i + 2]) > 248) white++;
      seen.add(((px[i] >> 5) << 6) | ((px[i + 1] >> 5) << 3) | (px[i + 2] >> 5));
    }
    return { white: white / (160 * 90), colors: seen.size };
  }, shot);
}

test('affichage perdu pendant le chargement : le jeu se relance seul, plus léger, et montre la ville', async ({ page }) => {
  const seen = visits(page);
  await loseWhileLoading(page, 1);
  await page.goto('./');
  await page.waitForFunction(() => window.__ready, null, { timeout: 100_000 });
  await page.locator('.welcome .btn-go').click();
  await expectState(page, 'drive');
  expect(seen.length).toBeGreaterThanOrEqual(2);
  await page.waitForTimeout(1500);
  const image = await look(page);
  expect(image.white).toBeLessThan(0.5);
  expect(image.colors).toBeGreaterThan(12);
});

test('après une relance, la qualité haute choisie par le joueur ne revient pas, sauf s’il la redemande', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('cold-exit.relaunch', '1'));
  await openGame(page, '?qualite=high');
  const level = (): Promise<string> => page.evaluate(() => (window as unknown as { __game: { engine: { stage: { level: string } } } }).__game.engine.stage.level);
  expect(await level()).toBe('low');
  await page.evaluate(() => (window as unknown as { __game: { engine: { setQuality(q: string): void } } }).__game.engine.setQuality('medium'));
  expect(await level()).toBe('medium');
});

test('3D refusée au départ puis rendue : le jeu prévient, attend et démarre tout seul', async ({ page }) => {
  await page.addInitScript(() => {
    sessionStorage.setItem('cold-exit.relaunch', '1');
    const get = HTMLCanvasElement.prototype.getContext as (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) => unknown;
    const until = performance.now() + 5000;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      return kind === 'webgl2' && performance.now() < until ? null : get.call(this, kind, ...rest);
    } as typeof HTMLCanvasElement.prototype.getContext;
  });
  await page.goto('./?qualite=low');
  await expect(page.locator('#boot')).toContainText('Le jeu revient tout seul', { timeout: 30_000 });
  await expect(page.locator('.welcome')).toBeVisible({ timeout: 90_000 });
});

test('affichage perdu à chaque fois : pas de boucle sans fin, un message et un bouton', async ({ page }) => {
  const seen = visits(page);
  await loseWhileLoading(page, 99);
  await page.goto('./');
  await expect(page.locator('#boot')).toContainText('La 3D s’est arrêtée sur cet appareil', { timeout: 100_000 });
  expect(seen.length).toBe(3);
  await expect(page.getByRole('button', { name: 'Relancer le jeu' })).toBeVisible();
  await page.getByRole('button', { name: 'Relancer le jeu' }).click();
  await expect.poll(() => seen.length, { timeout: 30_000 }).toBe(4);
});

test('affichage perdu au premier écran : prévenu, sans fond blanc, et le jeu ne démarre pas sans image', async ({ page }) => {
  await page.goto('./');
  await page.waitForFunction(() => window.__ready, null, { timeout: 90_000 });
  await page.evaluate(() => (document.getElementById('view') as HTMLCanvasElement).getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext());
  await expect(page.getByText('L’affichage s’est interrompu')).toBeVisible();
  await expect(page.locator('#view')).toHaveCSS('visibility', 'hidden');
  await expect(page.getByRole('button', { name: 'Relancer le jeu' })).toBeVisible();
  await page.getByRole('button', { name: 'Relancer le jeu' }).click();
  await page.waitForFunction(() => window.__ready, null, { timeout: 90_000 });
  await expect(page.locator('.welcome')).toBeVisible();
  expect((await look(page)).colors).toBeGreaterThan(5);
});

test('aucune image du chargement ne demande trop à un téléphone', async ({ page }) => {
  await page.addInitScript(() => {
    const tally = { now: 0, most: 0 };
    Object.assign(window, { __tally: tally });
    const P = WebGL2RenderingContext.prototype;
    const { drawElements, drawElementsInstanced } = P;
    P.drawElements = function (mode, n, ...rest) {
      tally.most = Math.max(tally.most, (tally.now += n / 3));
      drawElements.call(this, mode, n, ...rest);
    };
    P.drawElementsInstanced = function (mode, n, type, offset, many) {
      tally.most = Math.max(tally.most, (tally.now += (n / 3) * many));
      drawElementsInstanced.call(this, mode, n, type, offset, many);
    };
    const next = (): void => {
      tally.now = 0;
      setTimeout(next);
    };
    next();
  });
  await page.goto('./?qualite=low');
  await expect(page.locator('.welcome')).toBeVisible({ timeout: 90_000 });
  await page.waitForTimeout(2000);
  const { most } = await page.evaluate(() => (window as unknown as { __tally: { most: number } }).__tally);
  // Deux images au plus entre deux relevés, à 200 000 triangles chacune.
  expect(most).toBeGreaterThan(20_000);
  expect(most).toBeLessThan(400_000);
});
