import { defineConfig } from '@playwright/test';

/** Les quatre versions sont construites puis servies ensemble, chacune dans son sous-dossier comme chez un portail. */
const BUILDS = ['', ' --mode poki', ' --mode crazygames', ' --mode e2e'].map((mode) => `npx vite build${mode} --logLevel warn`);

/** Tests navigateur sur le build `e2e` : le jeu livré, plus les crochets de test ; `portals.spec.ts` prend les trois builds livrés. */
export default defineConfig({
  testDir: 'tests/e2e',
  outputDir: 'test-results',
  timeout: 120_000,
  expect: { timeout: 20_000 },
  fullyParallel: true,
  workers: 2,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4173/e2e/',
    locale: 'fr-FR',
    viewport: { width: 640, height: 360 },
    trace: 'off',
    launchOptions: { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] },
  },
  webServer: {
    command: `${BUILDS.join(' && ')} && npx vite preview --outDir dist --port 4173 --strictPort`,
    url: 'http://localhost:4173/e2e/',
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
