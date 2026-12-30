import { defineConfig } from '@playwright/test';
import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';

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

/**
 * A cloud machine brings its own Chromium, often of another build than this Playwright asks for, and may not download
 * one. EV_E2E_CHROMIUM names any other browser to use.
 */
const provided = join(process.env.PLAYWRIGHT_BROWSERS_PATH ?? '', 'chromium');
const executablePath = process.env.EV_E2E_CHROMIUM
  ?? (process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync(provided) && statSync(provided).isFile() ? provided : undefined);

export default defineConfig({
  testDir: 'e2e',
  timeout: 300_000,
  // One frame can take seconds to draw on the CPU, the first above all.
  expect: { timeout: software ? 20_000 : 5_000 },
  workers: 1,
  reporter: 'list',
  use: {
    // Full Chromium: the default headless shell stalls on per-frame buffer uploads, which real browsers do not.
    ...(executablePath ? {} : { channel: 'chromium' }),
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1600, height: 900 },
    launchOptions: { args: graphics, ...(executablePath ? { executablePath } : {}) },
  },
  webServer: {
    command: `npx vite --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
  },
});
