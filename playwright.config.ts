import { defineConfig } from '@playwright/test';

// Parallel tracks run their suites at the same time from separate worktrees, each on its own port.
const PORT = Number(process.env.EV_E2E_PORT ?? 5199);

/**
 * Windows runs on the GPU through Direct3D 11. Anywhere else, and with EV_E2E_GL=software, Chromium draws on the
 * CPU, so the suite also runs on a cloud machine without a GPU. A frame costs over 100 ms to draw there, so the game
 * draws a small picture about once a second and everything else runs in real time (e2e/fixtures.ts). It tests
 * behaviour, never speed or looks.
 */
export const software = process.env.EV_E2E_GL === 'software' || (process.platform !== 'win32' && process.env.EV_E2E_GL !== 'gpu');
const graphics = software
  ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
  : [...(process.platform === 'win32' ? ['--use-angle=d3d11'] : []), '--enable-gpu', '--ignore-gpu-blocklist'];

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
    ...(software ? { deviceScaleFactor: 0.25 } : {}),
    launchOptions: { args: graphics },
  },
  webServer: {
    command: `npx vite --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
  },
});
