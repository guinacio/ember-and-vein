/**
 * Free forge plays as it did when the round 6 fixes were merged, to the last bit (docs/04 §9.7). The fixture was written by
 * that code (base-game at b5a8d7f), without bends, eyes and chemistry in it, and no later change may alter it.
 */
import { expect, it } from 'vitest';
import golden from './fixtures/anvil-golden.json';
import { GOLDEN } from './helpers/goldenForge';

it.each(Object.keys(GOLDEN))('%s', (name) => {
  expect(GOLDEN[name]!()).toBe((golden as Record<string, string>)[name]);
});
