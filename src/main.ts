import type { QualitySetting } from './config/quality';
import { choosePlatform } from './platform/open';
import './ui/base.css';

const canvas = document.getElementById('view') as HTMLCanvasElement;
const ui = document.getElementById('ui') as HTMLElement;

/** Pages de développement : ville, décor de menu, fuite seule, studio, piste. Renvoie `false` pour le jeu normal. */
async function devPage(params: URLSearchParams): Promise<boolean> {
  const pages: Record<string, () => Promise<void>> = {
    ville: async () => (await import('./dev/cityApp')).startCity(canvas, params),
    decor: async () => (await import('./dev/runApp')).startScenery(canvas, ui, params),
    fuite: async () => (await import('./dev/runApp')).startRun(canvas, ui, params),
    studio: async () => (await import('./dev/studio')).startStudio(canvas, params),
    piste: async () => (await import('./dev/trackApp')).startTrack(canvas, ui, params),
  };
  const page = Object.keys(pages).find((p) => params.has(p));
  if (!page) return false;
  document.getElementById('boot')?.remove();
  await pages[page]();
  return true;
}

async function boot(): Promise<void> {
  const params = new URLSearchParams(__DEV_TOOLS__ ? location.search : '');
  if (__DEV_TOOLS__ && (await devPage(params))) return;
  const platform = __DEV_TOOLS__ && params.has('portail') ? new (await import('./dev/fakePortal')).FakePortal() : await choosePlatform();
  // Le portail répond pendant que le jeu se télécharge.
  const opening = platform.open();
  await (await import('./app/game')).startGame(canvas, ui, platform, opening, params.get('qualite') as QualitySetting | null);
}

void boot();
