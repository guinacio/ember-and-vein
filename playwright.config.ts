import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  timeout: 300_000,
  workers: 1,
  reporter: 'list',
  use: {
    // Full Chromium: the default headless shell stalls on per-frame buffer uploads, which real browsers do not.
    channel: 'chromium',
    baseURL: 'http://localhost:5199',
    viewport: { width: 1600, height: 900 },
    launchOptions: { args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] },
  },
  webServer: {
    command: 'npx vite --port 5199 --strictPort',
    url: 'http://localhost:5199',
    reuseExistingServer: false,
  },
});
