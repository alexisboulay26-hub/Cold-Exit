import { defineConfig, type Plugin } from 'vite';
import { CRAZYGAMES_SCRIPT } from './src/config/platform.ts';

/**
 * Plateformes acceptées par `--mode`. Sans mode, le build est autonome (`local`, un nom que Vite réserve).
 * Le mode `e2e` ajoute les crochets de test, jamais livrés.
 */
const PLATFORMS = ['poki', 'crazygames'] as const;

/** Page de CrazyGames : en anglais par défaut, et son script se télécharge en même temps que le jeu. */
const crazygames = (): Plugin => ({
  name: 'page-crazygames',
  transformIndexHtml: (html) => ({
    html: html.replace('<html lang="fr">', '<html lang="en">'),
    tags: [{ tag: 'link', attrs: { rel: 'preload', as: 'script', href: CRAZYGAMES_SCRIPT }, injectTo: 'head' }],
  }),
});

export default defineConfig(({ mode, command }) => {
  const platform = PLATFORMS.find((p) => p === mode) ?? 'local';
  const devTools = mode === 'e2e' || command === 'serve';
  return {
    base: './',
    plugins: platform === 'crazygames' ? [crazygames()] : [],
    define: {
      __PLATFORM__: JSON.stringify(platform),
      __DEV_TOOLS__: JSON.stringify(devTools),
    },
    build: {
      outDir: `dist/${mode === 'e2e' ? 'e2e' : platform}`,
      emptyOutDir: true,
      assetsInlineLimit: 0,
      chunkSizeWarningLimit: 6000,
      sourcemap: false,
    },
    server: { port: 5173, strictPort: true },
    preview: { port: 4173, strictPort: true },
  };
});
