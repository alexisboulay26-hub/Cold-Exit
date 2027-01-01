import { expect, test, type Page } from '@playwright/test';
import { expectState, openGame } from './helpers';

const SIZES = [
  { width: 640, height: 360 },
  { width: 800, height: 450 },
  // Cadres de CrazyGames sur ordinateur, hors plein écran.
  { width: 821, height: 462 },
  { width: 907, height: 510 },
  { width: 1216, height: 684 },
  { width: 844, height: 390 },
  { width: 1031, height: 580 },
  { width: 1920, height: 1080 },
];
/** Petit téléphone couché, et téléphone dont la barre d'adresse mange la hauteur. */
const TINY = [
  { width: 568, height: 320 },
  { width: 667, height: 331 },
];

/**
 * Défauts visibles de l'écran affiché : bouton hors de la fenêtre ou trop petit pour un doigt, boutons qui se
 * chevauchent, texte qui dépasse de son bouton ou passe sous un autre.
 */
const faults = (page: Page): Promise<string[]> => page.evaluate(() => {
  const screen = document.querySelector('.screen:not([hidden])');
  if (!screen) return ['aucun écran'];
  const out: string[] = [];
  const list = [...screen.querySelectorAll<HTMLElement>('button, input')].filter((e) => e.offsetParent !== null);
  // `v` : partie visible. Un bouton d'une colonne qui défile s'arrête au bord de sa fenêtre.
  const boxes = list.map((e) => {
    const r = e.getBoundingClientRect();
    const pane = e.closest('.side-body')?.getBoundingClientRect() ?? { top: -Infinity, bottom: Infinity };
    const v = { left: r.left, right: r.right, top: Math.max(r.top, pane.top), bottom: Math.max(pane.top, Math.min(r.bottom, pane.bottom)) };
    return { e, r, v, name: (e.textContent || e.getAttribute('aria-label') || e.className).trim() };
  });
  for (const { e, r, v, name } of boxes) {
    // Une liste qui défile a toujours des cases hors de sa fenêtre.
    const scrolls = e.closest('.scroller') !== null;
    if (!scrolls && (v.left < -0.5 || v.top < -0.5 || v.right > innerWidth + 0.5 || v.bottom > innerHeight + 0.5)) out.push(`hors écran : ${name}`);
    // Les touches à changer ne se montrent qu'au clavier : on les clique à la souris.
    if (!e.matches('.mark, .bindings .keycap') && (r.height < 47.5 || r.width < 47.5)) out.push(`trop petit : ${name} ${Math.round(r.width)}×${Math.round(r.height)}`);
    if (e.scrollWidth > e.clientWidth + 1 && !e.classList.contains('mark')) out.push(`texte trop long : ${name}`);
    for (const t of e.querySelectorAll('b, small, span:not(.hidden-text)')) {
      const q = t.getBoundingClientRect();
      if (q.width && (q.right > r.right + 1 || q.bottom > r.bottom + 1)) out.push(`texte débordant : ${name}`);
    }
  }
  for (const a of boxes) for (const b of boxes) {
    if (a === b || a.e.classList.contains('mark') || b.e.classList.contains('mark') || a.e.closest('.lesson') || b.e.closest('.lesson') || a.e.closest('.scroller') || b.e.closest('.scroller')) continue;
    if (a.v.left < b.v.right - 1 && b.v.left < a.v.right - 1 && a.v.top < b.v.bottom - 1 && b.v.top < a.v.bottom - 1) out.push(`chevauchement : ${a.name} / ${b.name}`);
  }
  // Un texte libre ne passe pas sous un bouton et ne sort pas de l'écran.
  for (const t of screen.querySelectorAll<HTMLElement>('p, dt, dd, h1, h2, .fact, .option-words, .money')) {
    if (t.offsetParent === null || !t.textContent?.trim() || t.closest('button, .lesson, .hidden-text')) continue;
    // Ce qui défile s'arrête au bord de sa fenêtre : seule sa partie visible compte.
    const pane = t.closest('.side-body, .scroller');
    const whole = t.getBoundingClientRect();
    const edge = pane?.getBoundingClientRect() ?? { top: 0, bottom: Infinity };
    const q = { left: whole.left, right: whole.right, top: Math.max(whole.top, edge.top), bottom: Math.min(whole.bottom, edge.bottom) };
    if (pane && q.bottom <= q.top) continue;
    if (q.bottom > innerHeight + 1 || q.right > innerWidth + 1) out.push(`texte hors écran : ${t.textContent}`);
    for (const b of boxes) if (!t.contains(b.e) && !b.e.closest('.lesson, .board, .scroller') && q.left < b.v.right - 2 && b.v.left < q.right - 2 && q.top < b.v.bottom - 2 && b.v.top < q.bottom - 2) out.push(`texte sous un bouton : ${t.textContent} / ${b.name}`);
  }
  // CrazyGames : aucun texte sous 11 px dès 800×450.
  if (innerWidth >= 800) for (const t of screen.querySelectorAll<HTMLElement>('*')) {
    const own = [...t.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.nodeValue?.trim());
    if (own && t.offsetParent !== null && parseFloat(getComputedStyle(t).fontSize) < 10.95) out.push(`texte trop petit : ${t.textContent} ${getComputedStyle(t).fontSize}`);
  }
  return [...new Set(out)];
});

/** Allonge tous les textes de 40 %, comme le ferait une langue plus bavarde. */
const lengthen = (page: Page): Promise<void> => page.evaluate(() => {
  const longer = new Map<Text, [string, string]>();
  Object.assign(window, { __longer: longer });
  const walk = document.createTreeWalker(document.querySelector('.screen:not([hidden])') as Element, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const n = walk.currentNode as Text;
    const text = n.nodeValue ?? '';
    if (!/\p{L}{3}/u.test(text) || (n.parentElement?.closest('.keycap, .money') ?? null)) continue;
    const more = text + text.replace(/\s/g, '').slice(0, Math.ceil(text.length * 0.4)).toLowerCase().replace(/(.{5})/g, ' $1');
    longer.set(n, [text, more]);
    n.nodeValue = more;
  }
});

/** Remet les vrais textes, sauf là où le jeu en a déjà écrit un autre. */
const shorten = (page: Page): Promise<void> => page.evaluate(() => {
  for (const [n, [text, more]] of (window as unknown as { __longer: Map<Text, [string, string]> }).__longer) if (n.nodeValue === more) n.nodeValue = text;
});

async function checkSizes(page: Page, name: string): Promise<void> {
  for (const size of [...TINY, ...SIZES]) {
    await page.setViewportSize(size);
    await page.waitForTimeout(120);
    expect.soft(await faults(page), `${name} ${size.width}×${size.height}`).toEqual([]);
  }
  await lengthen(page);
  for (const size of SIZES) {
    await page.setViewportSize(size);
    await page.waitForTimeout(120);
    expect.soft(await faults(page), `${name} ${size.width}×${size.height}, textes +40 %`).toEqual([]);
  }
  await shorten(page);
  await page.setViewportSize(SIZES[0]);
}

for (const locale of ['fr-FR', 'en-GB']) {
  test.describe(`mise en page, ${locale}`, () => {
    test.use({ locale });

    /** Partie avancée, rouverte au garage. */
    const garage = async (page: Page): Promise<void> => {
      await openGame(page);
      await page.evaluate(() => window.__game.patch({ won: 3, story: 3, played: 4, money: 14_500, lessons: ['drive', 'prepare', 'memory', 'garage', 'watched'] }));
      await page.reload();
      await page.waitForFunction(() => window.__ready, null, { timeout: 90_000 });
      await expectState(page, 'garage');
    };

    test('garage et contrats tiennent sur tous les écrans', async ({ page }) => {
      await garage(page);
      await checkSizes(page, 'garage');
      await page.locator('[data-key="car-pico"]').click();
      await checkSizes(page, 'garage, voiture à vendre');
      await page.locator('.garage .btn-go').click();
      await expectState(page, 'contracts');
      await checkSizes(page, 'contrats');
      await page.locator('.contracts .btn-go').click();
      await expectState(page, 'prepare');
      await checkSizes(page, 'préparation');
    });

    test('au volant, tout texte reste lisible dans un petit cadre', async ({ page }) => {
      await openGame(page, '?qualite=low', true);
      await page.locator('.welcome .btn-go').click();
      await expectState(page, 'drive');
      await page.keyboard.down('KeyW');
      await page.waitForTimeout(4000);
      for (const size of SIZES.filter((s) => s.width >= 800)) {
        await page.setViewportSize(size);
        await page.waitForTimeout(200);
        const small = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('#ui *')].filter((e) => {
          const own = [...e.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.nodeValue?.trim());
          const r = e.getBoundingClientRect();
          return own && e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && r.width > 0 && parseFloat(getComputedStyle(e).fontSize) < 10.95;
        }).map((e) => `${e.className} ${e.textContent} ${getComputedStyle(e).fontSize}`));
        expect.soft(small, `${size.width}×${size.height}`).toEqual([]);
      }
    });

    test('style et route tiennent sur tous les écrans', async ({ page }) => {
      await garage(page);
      await page.locator('[data-key="style"]').click();
      for (const slot of ['rims', 'decal', 'smoke', 'paint']) {
        await page.locator(`[data-key="slot-${slot}"]`).click();
        await checkSizes(page, `style ${slot}`);
      }
      await page.locator('.garage .btn-go').click();
      await page.locator('[data-key="route"]').click();
      await expectState(page, 'route');
      for (const id of ['rewards', 'daily', 'wins']) {
        await page.locator(`[data-key="page-${id}"]`).click();
        await checkSizes(page, `route ${id}`);
      }
    });

    test('options, pause et résultat tiennent sur tous les écrans', async ({ page }) => {
      await openGame(page, '?qualite=low', true);
      await expectState(page, 'welcome');
      await checkSizes(page, 'accueil');
      await page.locator('.welcome .btn-go').click();
      await page.keyboard.press('Escape');
      await expectState(page, 'pause');
      await checkSizes(page, 'pause');
      await page.locator('.pause .btn').nth(1).click();
      for (const id of ['image', 'sound', 'drive', 'controls', 'language']) {
        await page.locator(`[data-key="page-${id}"]`).click();
        await checkSizes(page, `options ${id}`);
      }
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape');
      await expectState(page, 'drive');
      await page.evaluate(() => window.__game.surrender(240));
      await expectState(page, 'result');
      await checkSizes(page, 'défaite');
    });

    test.describe('au doigt', () => {
      test.use({ hasTouch: true, isMobile: true });
      test('accueil, pause et commandes tiennent sur tous les écrans', async ({ page }) => {
        await openGame(page, '?qualite=low', true);
        await checkSizes(page, 'accueil au doigt');
        await page.locator('.welcome .btn-go').tap();
        await expectState(page, 'drive');
        await page.locator('.round.stop').tap();
        await expectState(page, 'pause');
        await checkSizes(page, 'pause au doigt');
        await page.locator('.pause .btn', { hasText: 'Options' }).tap();
        await page.locator('[data-key="page-controls"]').tap();
        await checkSizes(page, 'commandes au doigt');
      });
    });

    test('résultats avec vidéo facultative : victoire et défaite', async ({ page }) => {
      test.setTimeout(240_000);
      await openGame(page, '?qualite=low&portail');
      await page.evaluate(() => window.__game.patch({ won: 3, story: 3, played: 4, money: 14_500 }));
      expect((await page.evaluate(() => window.__game.win(14))).phase).toBe('won');
      await expectState(page, 'result');
      await expect(page.locator('.btn-reward')).toBeVisible();
      await checkSizes(page, 'victoire');
      await page.reload();
      await page.waitForFunction(() => window.__ready, null, { timeout: 90_000 });
      for (const screen of ['garage', 'contracts', 'prepare']) {
        await expectState(page, screen);
        const lesson = page.locator('.screen:not([hidden]) .lesson .btn');
        if (await lesson.count()) await lesson.click();
        await page.locator(`.${screen} .btn-go`).click();
      }
      await expectState(page, 'drive');
      await page.evaluate(() => {
        const g = window.__game as unknown as { run: { damage: { state: { zones: number[] } } } };
        g.run.damage.state.zones.fill(0.3);
        window.__game.surrender(240);
      });
      await expectState(page, 'result');
      await expect(page.locator('.btn-reward')).toBeVisible();
      await checkSizes(page, 'défaite avec réparation offerte');
    });
  });
}
