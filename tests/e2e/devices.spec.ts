import { expect, test, type CDPSession, type Page } from '@playwright/test';
import { expectState, openGame, state } from './helpers';

/** Commandes lues par le jeu. */
const intent = (page: Page): Promise<{ throttle: number; brake: number; steer: number; handbrake: number }> => page.evaluate('({ ...window.__game.engine.input.intent })');
const speed = (page: Page): Promise<number> => page.evaluate(() => window.__game.run.car.speedKmh);
/** Réglages enregistrés. */
const saved = (page: Page): Promise<Record<string, unknown>> => page.evaluate(() => (JSON.parse(localStorage.getItem('cold-exit.save') ?? '{}') as { options: Record<string, unknown> }).options);

test.describe('au doigt', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 740, height: 360 } });

  interface Finger {
    x: number;
    y: number;
    id: number;
  }
  const middle = async (page: Page, selector: string, id: number): Promise<Finger> => {
    const b = await page.locator(selector).boundingBox();
    if (!b) throw new Error(`${selector} absent`);
    return { x: b.x + b.width / 2, y: b.y + b.height / 2, id };
  };
  const touch = (cdp: CDPSession, type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: Finger[]): Promise<unknown> => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });

  test('tourne, accélère et tire le frein à main en même temps', async ({ page }) => {
    const watch = await openGame(page);
    const cdp = await page.context().newCDPSession(page);
    await expect(page.locator('.touch-controls')).toBeVisible();
    const gas = await middle(page, '.pedal.gas', 1);
    const wheel = await middle(page, '.touch-wheel', 2);
    const brake = await middle(page, '.round.handbrake', 3);
    await touch(cdp, 'touchStart', [gas]);
    await touch(cdp, 'touchStart', [gas, wheel]);
    await touch(cdp, 'touchMove', [gas, { ...wheel, x: wheel.x - 45 }]);
    await expect.poll(async () => (await intent(page)).steer).toBeLessThan(-0.4);
    expect(await intent(page)).toMatchObject({ throttle: 1, handbrake: 0 });
    await touch(cdp, 'touchStart', [gas, { ...wheel, x: wheel.x - 45 }, brake]);
    await expect.poll(async () => (await intent(page)).handbrake).toBe(1);
    // Seuls le volant et le frein à main sont lâchés.
    await touch(cdp, 'touchEnd', [{ ...wheel, x: wheel.x - 45 }, brake]);
    await expect.poll(async () => intent(page)).toMatchObject({ throttle: 1, steer: 0, handbrake: 0 });
    await expect.poll(() => speed(page), { timeout: 60_000 }).toBeGreaterThan(8);
    // Le pouce glisse de l'accélérateur au frein sans se lever.
    await touch(cdp, 'touchMove', [{ ...(await middle(page, '.pedal.brake', 1)) }]);
    await expect.poll(async () => intent(page)).toMatchObject({ throttle: 0, brake: 1 });
    await touch(cdp, 'touchEnd', []);
    await expect.poll(async () => intent(page)).toMatchObject({ throttle: 0, brake: 0, steer: 0, handbrake: 0 });
    expect(watch.errors).toEqual([]);
  });

  test('chaque commande fait au moins 48 px, reste à l’écran et ne chevauche pas les autres', async ({ page }) => {
    await openGame(page);
    for (const size of [{ width: 640, height: 360 }, { width: 844, height: 390 }, { width: 1180, height: 820 }]) {
      await page.setViewportSize(size);
      const boxes = await page.locator('.touch-key:visible, .touch-wheel').evaluateAll((list) => list.map((e) => ({ name: e.className, ...(e.getBoundingClientRect().toJSON() as DOMRect) })));
      expect(boxes.length).toBeGreaterThanOrEqual(7);
      for (const b of boxes) {
        expect(Math.min(b.width, b.height), b.name).toBeGreaterThanOrEqual(48);
        expect(b.left >= 0 && b.top >= 0 && b.right <= size.width && b.bottom <= size.height, b.name).toBe(true);
        for (const o of boxes) {
          if (o === b) continue;
          const apart = o.left >= b.right || o.right <= b.left || o.top >= b.bottom || o.bottom <= b.top;
          expect(apart, `${b.name} et ${o.name}`).toBe(true);
        }
      }
    }
  });

  test('met en pause au doigt, et demande de tourner un téléphone tenu debout', async ({ page }) => {
    await openGame(page);
    await page.locator('.round.stop').tap();
    await expectState(page, 'pause');
    await expect(page.locator('.touch-controls')).toBeHidden();
    await page.locator('.pause .btn-go').tap();
    await expectState(page, 'drive');
    await page.setViewportSize({ width: 360, height: 740 });
    await expect(page.locator('.turn')).toBeVisible();
    await expect(page.locator('.turn')).toHaveText('Tourne ton appareil');
    // L'équipe n'est pas encore montée : la fuite attend, puis reprend seule.
    const paused = (): Promise<boolean> => page.evaluate('window.__game.engine.paused');
    expect(await paused()).toBe(true);
    await page.setViewportSize({ width: 740, height: 360 });
    await expect(page.locator('.turn')).toBeHidden();
    expect(await state(page)).toBe('drive');
    expect(await paused()).toBe(false);
  });

  test('propose deux flèches à la place du volant', async ({ page }) => {
    await openGame(page);
    const cdp = await page.context().newCDPSession(page);
    await page.locator('.round.stop').tap();
    await page.locator('.pause .btn', { hasText: 'Options' }).tap();
    await page.locator('[data-key="page-controls"]').tap();
    await page.locator('.segment', { hasText: 'Flèches' }).tap();
    expect((await saved(page)).touchSteering).toBe('arrows');
    await page.locator('.options .btn-go').tap();
    await page.locator('.pause .btn-go').tap();
    await touch(cdp, 'touchStart', [await middle(page, '.arrow.right, .arrow:nth-child(2)', 1)]);
    await expect.poll(async () => (await intent(page)).steer).toBe(1);
    await touch(cdp, 'touchMove', [await middle(page, '.arrow:nth-child(1)', 1)]);
    await expect.poll(async () => (await intent(page)).steer).toBe(-1);
    await touch(cdp, 'touchEnd', []);
    await expect.poll(async () => (await intent(page)).steer).toBe(0);
  });
});

test('à la manette : conduite, pause, menus, retour', async ({ page }) => {
  await page.addInitScript(() => {
    const pad = { connected: true, mapping: 'standard', id: 'Xbox Wireless Controller', index: 0, timestamp: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })) };
    Object.assign(window, { __pad: pad });
    navigator.getGamepads = () => [pad as unknown as Gamepad];
  });
  const watch = await openGame(page);
  const press = (i: number, value: number): Promise<void> => page.evaluate(([k, v]) => {
    const b = (window as unknown as { __pad: { buttons: { pressed: boolean; value: number }[] } }).__pad.buttons[k];
    b.pressed = v > 0.5;
    b.value = v;
  }, [i, value] as const);
  const tap = async (i: number): Promise<void> => {
    await press(i, 1);
    await page.waitForTimeout(350);
    await press(i, 0);
    await page.waitForTimeout(350);
  };
  await press(7, 1);
  await expect.poll(async () => (await intent(page)).throttle).toBe(1);
  await page.evaluate('window.__pad.axes[0] = 1');
  await expect.poll(async () => (await intent(page)).steer).toBe(1);
  // L'aide de la première fuite montre la gâchette.
  await expect(page.locator('.hint .keycap').first()).toHaveText('RT');
  await page.evaluate('window.__pad.axes[0] = 0');
  await press(7, 0);
  await tap(9);
  await expectState(page, 'pause');
  await tap(13);
  await expect(page.locator('.pause .btn').nth(1)).toBeFocused();
  await tap(0);
  await expectState(page, 'options');
  await tap(1);
  await expectState(page, 'pause');
  await tap(9);
  await expectState(page, 'drive');
  // Le bouton A de « Reprendre » ne tire pas le frein à main.
  expect((await intent(page)).handbrake).toBe(0);
  expect(watch.errors).toEqual([]);
});

test('les options s’appliquent aussitôt et survivent au rechargement', async ({ page }) => {
  const watch = await openGame(page);
  await page.keyboard.press('Escape');
  await page.locator('.pause .btn', { hasText: 'Options' }).click();
  await expectState(page, 'options');

  await page.locator('[data-key="page-sound"]').click();
  await page.locator('[data-key="level-music"]').focus();
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowLeft');
  await expect(page.locator('.option-value').first()).toHaveText('50 %');

  await page.locator('[data-key="page-controls"]').click();
  await expect(page.locator('.bindings .keycap').first()).toHaveText('Z');
  await page.locator('.segment', { hasText: 'QWERTY' }).click();
  await expect(page.locator('.bindings .keycap').first()).toHaveText('W');

  await page.locator('[data-key="page-drive"]').click();
  await page.locator('[data-key="flag-abs"]').click();
  expect(await page.evaluate('window.__game.run.car.assists.abs')).toBe(false);

  await page.locator('[data-key="page-image"]').click();
  await page.locator('[data-key="flag-shake"]').click();
  await page.locator('[data-key="flag-calmFlashes"]').click();
  await page.locator('.segment', { hasText: 'Moyenne' }).click();
  expect(await page.evaluate('[window.__game.engine.stage.level, window.__game.engine.runView.chase.shakeEnabled, window.__game.engine.runView.calmFlashes]')).toEqual(['medium', false, true]);
  await page.locator('.segment', { hasText: 'Basse' }).click();

  await page.locator('[data-key="page-language"]').click();
  await page.locator('.segment', { hasText: 'mi/h' }).click();
  await page.locator('.segment', { hasText: 'English' }).click();
  await expect(page.locator('.options .btn-go')).toHaveText('Done');

  await page.reload();
  await page.waitForFunction(() => window.__ready, null, { timeout: 90_000 });
  expect(await saved(page)).toMatchObject({ music: 0.5, keyboard: 'qwerty', abs: false, shake: false, calmFlashes: true, quality: 'low', units: 'mph', language: 'en' });
  await expect(page.locator('.speed span')).toHaveText('mph');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  expect(watch.errors).toEqual([]);
});

const PLAYING = '(({ engine, beds, layerGains }) => [engine !== null, beds.size > 4, layerGains.length])(window.__game.engine.sound)';

test('le son attend un geste, se coupe hors de la page et revient', async ({ page }) => {
  const watch = await openGame(page);
  const audio = (): Promise<string> => page.evaluate('window.__game.engine.sound.mixer?.ctx.state ?? "aucun"');
  expect(await audio()).toBe('aucun');
  await page.keyboard.press('KeyL');
  await expect.poll(audio).toBe('running');
  // Le moteur, les boucles d'ambiance et les trois couches de musique jouent, calculés à l'écart du jeu.
  await expect.poll(() => page.evaluate(PLAYING), { timeout: 60_000 }).toEqual([true, true, 3]);
  expect(await page.evaluate('window.__game.engine.sound.forge.worker !== null')).toBe(true);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect.poll(audio).toBe('suspended');
  await expectState(page, 'pause');
  await page.locator('.pause .btn-go').click();
  await expect.poll(audio).toBe('running');
  expect(watch.errors).toEqual([]);
});

test('sans atelier séparé, les sons se calculent quand même', async ({ page }) => {
  await page.addInitScript(() => Object.assign(window, { Worker: undefined }));
  const watch = await openGame(page);
  await page.keyboard.press('KeyL');
  await expect.poll(() => page.evaluate(PLAYING), { timeout: 60_000 }).toEqual([true, true, 3]);
  expect(watch.errors).toEqual([]);
});

test('sans Web Audio, le jeu se joue en silence', async ({ page }) => {
  await page.addInitScript(() => {
    Object.assign(window, { AudioContext: undefined, OfflineAudioContext: undefined });
  });
  const watch = await openGame(page);
  await page.keyboard.down('KeyW');
  await expect.poll(() => speed(page), { timeout: 60_000 }).toBeGreaterThan(5);
  await page.keyboard.up('KeyW');
  expect(watch.errors).toEqual([]);
});
