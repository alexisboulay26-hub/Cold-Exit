import { expect, test, type Page } from '@playwright/test';
import { expectState, openGame, progress, reload, type Kept } from './helpers';

type Grown = Kept & { xp: number; pending: number[]; vouchers: number; achievements: string[]; cars: Record<string, { look: { paint: string | null } } | undefined> };
const grown = async (page: Page): Promise<Grown> => (await progress(page)) as unknown as Grown;

test('un contrat réussi rapporte de l’XP, un quartier et une peinture', async ({ page }) => {
  const watch = await openGame(page);
  expect((await page.evaluate(() => window.__game.win(12))).phase).toBe('won');
  await expectState(page, 'result');
  await expect(page.locator('.xp .level-badge')).toHaveText(/^Palier [2-5]$/);
  await expect(page.locator('.xp')).toContainText('Contrat réussi à');
  await expect(page.locator('.xp')).toContainText('Succès : Premier coup');
  const p = await grown(page);
  expect(p.xp).toBeGreaterThan(200);
  expect(p.achievements).toContain('first');

  // Rien n'est donné d'office : le résultat annonce ce qui attend, et le joueur le prend.
  expect(p.pending.length).toBeGreaterThan(0);
  expect(p.pending[0]).toBe(2);
  const claims = page.locator('.claims');
  await expect(claims).toContainText('à récupérer');
  await expect(claims.locator('.claim')).toHaveCount(p.pending.length);
  await page.locator('.result .btn-go').click();
  await expectState(page, 'garage');
  await expect(page.locator('.btn-route')).toHaveAttribute('data-ready', '1');
  await expect(page.locator('.btn-route .badge')).toHaveText(String(p.pending.length));
  await expect(page.locator('.garage .info')).toContainText('sur la route');
  await page.locator('[data-key="style"]').click();
  await page.locator('[data-key="look-azur"]').click({ force: true });
  expect((await grown(page)).cars.marlo?.look.paint, 'pas encore récupérée').toBeNull();
  await page.locator('.garage .btn-go').click();

  await page.locator('[data-key="route"]').click();
  await expectState(page, 'route');
  await expect(page.locator('.step[data-state="ready"]')).toHaveCount(p.pending.length);
  await expect(page.locator('[data-key="level-2"]')).toHaveAttribute('aria-pressed', 'true');
  for (const left of [...p.pending.keys()].reverse()) {
    await page.locator('[data-key="claim"]').click();
    await expect(page.locator('.step[data-state="ready"]')).toHaveCount(left);
  }
  expect((await grown(page)).pending).toEqual([]);
  await expect(page.locator('[data-key="claim"]')).toHaveCount(0);
  await reload(page);
  expect((await grown(page)).pending).toEqual([]);
  await expect(page.locator('.btn-route')).toHaveAttribute('data-ready', '0');

  // La peinture gagnée se met tout de suite, et reste après un rechargement.
  await page.locator('[data-key="style"]').click();
  // Une peinture verrouillée s'explique, sans se mettre.
  await page.locator('[data-key="look-or"]').click({ force: true });
  await expect(page.locator('.garage .info')).toContainText('palier 50');
  expect((await grown(page)).cars.marlo?.look.paint).toBeNull();
  await page.locator('[data-key="look-azur"]').click();
  await expect(page.locator('[data-key="look-azur"]')).toHaveAttribute('aria-pressed', 'true');
  await reload(page);
  expect((await grown(page)).cars.marlo?.look.paint).toBe('azur');

  // La route : récompenses, missions du jour, succès.
  await page.locator('[data-key="route"]').click();
  await expectState(page, 'route');
  await expect(page.locator('.step[data-state="got"]')).not.toHaveCount(0);
  await page.locator('[data-key="level-24"]').click();
  await expect(page.locator('.route .info').first()).toContainText('troisième joker');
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
  await page.evaluate(() => window.__game.patch({ won: 8, story: 6, played: 9, xp: 20_000, lessons: ['drive', 'prepare', 'memory', 'garage', 'watched', 'patrols'] } as never));
  await reload(page);
  await expectState(page, 'garage');
  // Atteints mais pas encore récupérés : les quartiers restent fermés.
  expect(await zones()).toEqual([]);
  const { pending } = await grown(page);
  expect(pending.length).toBeGreaterThan(10);
  await page.locator('[data-key="route"]').click();
  await page.locator('[data-key="claim-all"]').click();
  await expect(page.locator('.step[data-state="ready"]')).toHaveCount(0);
  expect((await zones()).sort()).toEqual(['faubourg', 'hauts', 'val']);
  await page.locator('[data-key="back"]').click();
  await expectState(page, 'garage');
  expect((await grown(page)).vouchers).toBeGreaterThan(0);
  await page.locator('.garage .btn-go').click();
  await expectState(page, 'contracts');
  await page.locator('.contracts .btn-go').click();
  await expectState(page, 'prepare');
  // Avantage du palier 24 : trois jokers.
  await expect(page.locator('.prepare')).toContainText('/3');
});

test('une récompense se récupère dès l’écran de résultat', async ({ page }) => {
  const watch = await openGame(page);
  await page.evaluate(() => window.__game.win(12));
  await expectState(page, 'result');
  const before = await grown(page);
  await page.locator('[data-key="claim-2"]').click();
  await expect(page.locator('.claim-done')).toHaveCount(1);
  await expect(page.locator('.claims .btn')).toHaveCount(before.pending.length - 1);
  expect((await grown(page)).pending).toEqual(before.pending.filter((n) => n !== 2));
  expect(watch.errors).toEqual([]);
});

test('une patrouille qui regarde le joueur le lui dit, et ne réagit qu’à une infraction', async ({ page }) => {
  const watch = await openGame(page);
  // Le joueur a semé la police ; une patrouille arrive de face, dans une longue rue.
  await page.evaluate(`(() => {
    const G = window.__game;
    const run = G.engine.run;
    G.autopilot(7, 1);
    const { police, traffic, car, world } = run;
    const L = world.lanes;
    for (const u of police.units) if (u.active) u.retire();
    police.mode = 'lost';
    police.zone.stop();
    const way = L.ways.filter((w) => L.to[w] - L.from[w] > 120 && L.edge(w).type !== 'lane')[4];
    const back = way ^ 1;
    const p = { x: 0, z: 0 }, q = { x: 0, z: 0 };
    const c = traffic.patrols[0];
    c.leave();
    traffic.beat = 1;
    c.way = way; c.lane = 0; c.s = L.edge(way).length - L.from[back] - 76; c.pace = 0.9; c.next = L.exits[way][0];
    c.enter(L, 5);
    const s = L.from[back] + 14;
    L.point(back, s, L.offset(back, 0), p);
    L.point(back, s + 1, L.offset(back, 0), q);
    car.teleport(p.x, L.height(back, p.x, p.z) + 0.1, p.z, Math.atan2(q.x - p.x, q.z - p.z));
  })()`);
  const eye = page.locator('.patrol-eye');
  await expect(eye).toHaveAttribute('data-eye', 'watched');
  await expect(eye).toHaveAttribute('data-on', '1');
  await expect(eye).toContainText('50 km/h');
  await expect(page.locator('.status')).toHaveAttribute('data-mode', 'lost');
  await page.evaluate('window.__game.engine.run.police.offences.crashed()');
  await expect(page.locator('.status')).toHaveAttribute('data-mode', 'pursuit');
  await expect(page.locator('.radio')).toContainText(/Accident|Choc/);
  await expect(eye).toHaveAttribute('data-on', '0');
  expect(watch.errors).toEqual([]);
});
