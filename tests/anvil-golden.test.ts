/**
 * Free forge plays as it did before bends, eyes and chemistry existed, to the last bit (docs/04 §9.7). The fixture was
 * written by that code: a clean checkout of base-game b5a8d7f, the first anvil with its review fixes. No later change may
 * alter it; where Free forge itself is meant to change, make it again from the code that has only that change.
 */
import { expect, it } from 'vitest';
import golden from './fixtures/anvil-golden.json';
import { GOLDEN } from './helpers/goldenForge';

it.each(Object.keys(GOLDEN))('%s', (name) => {
  expect(GOLDEN[name]!()).toBe((golden as Record<string, string>)[name]);
});
