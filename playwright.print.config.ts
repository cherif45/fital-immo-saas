import { defineConfig, devices } from '@playwright/test';

/**
 * Configuration dédiée aux tests d'impression (harnais statique).
 * Aucun serveur web ni login Supabase requis : les composants sont rendus
 * côté serveur (react-dom/server) puis injectés dans une page avec le CSS
 * réellement construit par Vite (dist/assets/index-*.css).
 *
 * Lancement : npx playwright test -c playwright.print.config.ts
 */
export default defineConfig({
  testDir: './tests/print',
  timeout: 60000,
  fullyParallel: false,
  retries: 0,
  workers: 1,
  reporter: [['list']],
  use: {
    ...devices['Desktop Chrome'],
    viewport: { width: 794, height: 1123 }, // A4 portrait @96dpi
    deviceScaleFactor: 1,
  },
});
