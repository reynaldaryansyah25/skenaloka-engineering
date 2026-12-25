import { defineConfig } from '@playwright/test';

const external = process.env.SKENALOKA_E2E_BASE_URL;

export default defineConfig({
  testDir: './tests/e2e',
  workers: 1,
  // GitHub runners render the warehouse in software, including camera transitions.
  timeout: process.env.CI ? 90_000 : 30_000,
  expect: { timeout: process.env.CI ? 20_000 : 5_000 },
  use: {
    baseURL: external || 'http://127.0.0.1:4173',
    viewport: { width: 1440, height: 900 },
    launchOptions: {
      executablePath: process.env.SKENALOKA_BROWSER_PATH,
      args: ['--enable-webgl', '--enable-unsafe-swiftshader', '--force-high-performance-gpu'],
    },
  },
  webServer: external ? undefined : {
    command: 'npm run dev -- --host 127.0.0.1 --port 4173 --strictPort', url: 'http://127.0.0.1:4173', reuseExistingServer: true,
  },
});
