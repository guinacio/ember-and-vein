import { defineConfig } from '@playwright/test';

// Parallel tracks run their suites at the same time from separate worktrees, each on its own port.
const PORT = Number(process.env.EV_E2E_PORT ?? 5199);

export default defineConfig({
  testDir: 'e2e',
  timeout: 300_000,
  workers: 1,
  reporter: 'list',
  use: {
    // Full Chromium: the default headless shell stalls on per-frame buffer uploads, which real browsers do not.
    channel: 'chromium',
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1600, height: 900 },
    launchOptions: { args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] },
  },
  webServer: {
    command: `npx vite --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
  },
});
