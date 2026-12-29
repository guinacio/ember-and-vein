/** Every spec takes `test` from here, so no browser run can capture the real mouse. */
import { test as base, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { software } from '../playwright.config';

export { software };

/**
 * Without a GPU: draw a small picture, and rarely, so the game itself keeps real time. The browser's own scale is not
 * used for this, because Chromium then multiplies every wheel step.
 */
export const DRAW = software ? { everyMs: 1000, scale: 0.25 } : { everyMs: 0, scale: 1 };

export const test = base.extend({
  context: async ({ context }, use) => {
    await context.addInitScript({ path: fileURLToPath(new URL('./fake-pointer-lock.js', import.meta.url)) });
    if (software) await context.addInitScript((draw) => Object.assign(window, { __evDraw: draw }), DRAW);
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
