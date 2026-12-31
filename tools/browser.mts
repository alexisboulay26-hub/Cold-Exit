/**
 * Navigateur et serveur de développement des outils de capture. Chaque outil ouvre les siens et les ferme
 * en sortant : rien ne reste en marche entre deux commandes.
 */
import { createRequire } from 'node:module';
import type { Browser, BrowserContextOptions, chromium as Chromium, Page } from '@playwright/test';
import { createServer } from 'vite';

const { chromium } = createRequire(import.meta.url)('@playwright/test') as { chromium: typeof Chromium };

export interface Studio {
  browser: Browser;
  /** Adresse du jeu, avec la barre finale. */
  url: string;
  /** Page neuve, dont les erreurs s'affichent dans la console de l'outil. */
  open(options: BrowserContextOptions): Promise<Page>;
  /**
   * Ouvre une adresse et attend que `ready` soit vrai. Une erreur dans la page arrête l'attente aussitôt.
   * L'écran de langue d'une nouvelle partie est passé, sauf avec `&accueil`.
   */
  visit(page: Page, query: string, ready: string): Promise<void>;
  close(): Promise<void>;
}

export async function openStudio(): Promise<Studio> {
  const server = await createServer({ logLevel: 'error', server: { port: 0, strictPort: false, hmr: false, watch: null } });
  await server.listen();
  const url = server.resolvedUrls?.local[0] ?? '';
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  return {
    browser,
    url,
    async open(options) {
      const page = await (await browser.newContext(options)).newPage();
      page.on('console', (m) => {
        if ((m.type() === 'error' || m.type() === 'warning') && !m.text().includes('GPU stall')) console.log(`[${m.type()}]`, m.text().slice(0, 1500));
      });
      page.on('pageerror', (e) => console.log('[erreur]', e.stack?.slice(0, 1500)));
      return page;
    },
    async visit(page, query, ready) {
      const broken = new Promise<never>((_, reject) => page.once('pageerror', reject));
      await Promise.race([page.goto(`${url}${query}`).then(() => page.waitForFunction(ready, null, { timeout: 90000 })), broken]);
      broken.catch(() => undefined);
      if (!query.includes('accueil')) await page.evaluate('window.__game?.begin?.()');
    },
    async close() {
      await browser.close();
      await server.close();
    },
  };
}
