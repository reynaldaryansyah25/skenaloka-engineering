import { defineConfig } from '@playwright/test';

const external = process.env.SKENALOKA_E2E_BASE_URL;

export default defineConfig({
  testDir: './tests/e2e',
  workers: 1,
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
