/** Every spec takes `test` from here, so no browser run can capture the real mouse. */
import { test as base, type Page } from '@playwright/test';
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

/** Drawing on the CPU, Chromium copies every picture back and warns that this is slow. The game did nothing wrong. */
const DRIVER_NOTICE = /GL Driver Message \(OpenGL, Performance/;

/** Collects page errors, failed requests, and console errors and warnings. A spec ends with `expect(errors).toEqual([])`. */
export function watchErrors(page: Page): readonly string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('response', (response) => {
    if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`);
  });
  page.on('console', (message) => {
    const text = message.text();
    if ((message.type() === 'error' || message.type() === 'warning') && !(software && DRIVER_NOTICE.test(text))) errors.push(text);
  });
  return errors;
}

export { expect, type Page } from '@playwright/test';
