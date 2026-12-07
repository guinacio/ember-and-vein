/** Every spec takes `test` from here, so no browser run can capture the real mouse. */
import { test as base } from '@playwright/test';
import { fileURLToPath } from 'node:url';

export const test = base.extend({
  context: async ({ context }, use) => {
    await context.addInitScript({ path: fileURLToPath(new URL('./fake-pointer-lock.js', import.meta.url)) });
    await use(context);
  },
});

export { expect, type Page } from '@playwright/test';
