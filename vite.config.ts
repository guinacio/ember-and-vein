import { configDefaults, defineConfig } from 'vitest/config';

/** Minutes long, so only `npm run journey` plays it. */
const WHOLE_JOURNEY = 'tests/journey-whole.test.ts';

export default defineConfig(({ mode }) => ({
  base: './',
  worker: { format: 'es' },
  // Else the dev server also prepares what every other page in the repo needs, down to the test runner.
  optimizeDeps: { entries: ['index.html'] },
  // Some tests run minutes of simulated heat. A busy or small machine needs longer than the default 5 s for them.
  test: {
    ...(mode === 'journey' ? { include: [WHOLE_JOURNEY] } : { include: ['tests/**/*.test.ts'], exclude: [...configDefaults.exclude, WHOLE_JOURNEY] }),
    environment: 'node', testTimeout: 30_000,
  },
}));
