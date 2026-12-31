import { expect, test } from '@playwright/test';
import { expectState, openGame } from './helpers';

interface Inside {
  __game: {
    game: { drive(): void; conclude(): void };
    engine: {
      world: { physics: { bodyCount(): number; colliderCount(): number } };
      stage: { stats: { geometries: number; textures: number } };
      run: { abandon(): void } | null;
      draw(dt: number, time: number): void;
    };
    autopilot(seconds: number): object;
  };
}

/** Vingt fuites de suite, avec un passage au garage de temps en temps : rien ne doit s'accumuler. */
test('vingt recommencements ne laissent ni corps physique, ni mémoire, ni élément de page', async ({ page }) => {
  test.setTimeout(400_000);
  const watch = await openGame(page);
  await page.evaluate(() => window.__game.patch({ won: 3, story: 3, played: 3, money: 14_000 }));
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  const heap = async (): Promise<number> => {
    await cdp.send('HeapProfiler.collectGarbage');
    const { metrics } = await cdp.send('Performance.getMetrics');
    return (metrics.find((m) => m.name === 'JSHeapUsedSize')?.value ?? 0) / 1e6;
  };
  const measure = async () => ({
    ...(await page.evaluate(() => {
      const { engine } = (window as unknown as Inside).__game;
      const { physics } = engine.world;
      return { bodies: physics.bodyCount(), colliders: physics.colliderCount(), ...engine.stage.stats, nodes: document.querySelectorAll('*').length };
    })),
    heap: Math.round((await heap()) * 10) / 10,
  });

  const rows: Awaited<ReturnType<typeof measure>>[] = [];
  for (let i = 1; i <= 20; i++) {
    await expectState(page, 'drive');
    await page.evaluate(() => {
      const g = (window as unknown as Inside).__game;
      g.autopilot(14);
      g.engine.draw(0.02, 1);
      g.engine.run?.abandon();
      g.game.conclude();
    });
    await expectState(page, 'result');
    if (i % 5 === 0) {
      await page.locator('.result .btn-quiet').click();
      await expectState(page, 'garage');
      rows.push(await measure());
      for (const screen of ['garage', 'contracts', 'prepare']) {
        await expectState(page, screen);
        const lesson = page.locator('.screen:not([hidden]) .lesson .btn');
        if (await lesson.count()) await lesson.click();
        await page.locator(`.${screen} .btn-go`).click();
      }
    } else await page.locator('.result .btn-go').click();
  }
  test.info().annotations.push({ type: 'mesures', description: rows.map((r) => JSON.stringify(r)).join(' ') });
  // Référence après dix fuites : tous les écrans ont été ouverts et les rues voisines sont en mémoire graphique.
  const [first, last] = [rows[1], rows[rows.length - 1]];
  expect(last.bodies).toBe(first.bodies);
  expect(last.colliders).toBe(first.colliders);
  expect(last.geometries).toBeLessThanOrEqual(first.geometries + 6);
  expect(last.textures).toBeLessThanOrEqual(first.textures + 2);
  expect(last.nodes).toBeLessThanOrEqual(first.nodes + 10);
  expect(last.heap).toBeLessThan(first.heap * 1.08);
  expect(watch.errors).toEqual([]);
});
