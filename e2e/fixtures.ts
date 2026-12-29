/** Every spec takes `test` from here, so no browser run can capture the real mouse. */
import { test as base } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { software } from '../playwright.config';

export const test = base.extend({
  context: async ({ context }, use) => {
    await context.addInitScript({ path: fileURLToPath(new URL('./fake-pointer-lock.js', import.meta.url)) });
    // Without a GPU: draw rarely, so the game itself keeps real time.
    if (software) await context.addInitScript(() => Object.assign(window, { __evDrawEveryMs: 1000 }));
    await use(context);
  },
});

export { expect, type Page } from '@playwright/test';
