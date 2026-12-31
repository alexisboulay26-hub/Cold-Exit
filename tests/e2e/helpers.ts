import { expect, type Page } from '@playwright/test';

/** Ce que le joueur garde, tel que le lisent les tests. */
export interface Kept {
  money: number;
  story: number;
  played: number;
  won: number;
  car: string;
  cars: Record<string, { upgrades: Record<string, number>; condition: { engine: number } } | undefined>;
  hideouts: string[];
  memory: [number, number][];
  lessons: string[];
}

/* Crochets de src/dev/hooks.ts, présents seulement dans le build de test. */
export interface Hooks {
  state: string;
  begin(): void;
  progress: Kept;
  patch(changes: Partial<Kept>): void;
  run: { time: number; phase: string; police: { mode: string }; car: { speedKmh: number; controls: { throttle: number }; pos: { x: number; z: number } } };
  autopilot(seconds: number, skill?: number): { phase: string };
  win(attempts?: number, skill?: number): { phase: string; attempts?: number };
  surrender(seconds: number): { phase: string; reason: string };
}

declare global {
  interface Window {
    __ready?: boolean;
    __game: Hooks;
  }
}

export interface Watch {
  /** Erreurs de la page, et requêtes vers un autre serveur. */
  errors: string[];
  outside: string[];
}

/** Ouvre le jeu et surveille ses erreurs et ses requêtes. `welcome` : s'arrête à l'écran de langue d'une nouvelle partie. */
export async function openGame(page: Page, query = '?qualite=low', welcome = false): Promise<Watch> {
  const watch: Watch = { errors: [], outside: [] };
  page.on('pageerror', (e) => watch.errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && watch.errors.push(m.text()));
  page.on('request', (r) => {
    const { host, protocol } = new URL(r.url());
    if (protocol.startsWith('http') && host !== 'localhost:4173') watch.outside.push(r.url());
  });
  await page.goto(`./${query}`);
  await page.waitForFunction(() => window.__ready, null, { timeout: 90_000 });
  if (!welcome) await page.evaluate(() => window.__game.begin());
  return watch;
}

export const progress = (page: Page): Promise<Kept> => page.evaluate(() => window.__game.progress);

/** Recharge la page et attend le jeu. */
export async function reload(page: Page): Promise<void> {
  await page.reload();
  await page.waitForFunction(() => window.__ready, null, { timeout: 90_000 });
}

export const state = (page: Page): Promise<string> => page.evaluate(() => window.__game.state);

export async function expectState(page: Page, wanted: string): Promise<void> {
  await expect.poll(() => state(page), { timeout: 30_000 }).toBe(wanted);
}
