/** A part with a bend, made over the heel of the anvil, and parted from its bar on the hardy. */
import { begin, heat, HOT_K, items, layDown, shot, slideTo, state, strike, tool, words } from './anvil-hands';
import { expect, test, watchErrors } from './fixtures';

test('a part with a bend, and a bar in two', async ({ page }) => {
  test.setTimeout(480_000);
  const errors = watchErrors(page);
  const bar = await begin(page);
  await test.step('the end hangs past the heel of the anvil, and is struck until it hangs down', async () => {
    for (let k = 0; k < 40 && !(await words(page)).includes('Hanging past the edge'); k++) await page.keyboard.press('d', { delay: 90 });
    for (let k = 0; k < 10; k++) await strike(page);
    await shot(page, 'anvil-4-bend');
  });
  await test.step('the hardy parts it behind the bend, and both halves are there', async () => {
    await heat(page, HOT_K);
    await tool(page, 'hardy');
    await slideTo(page, 0.14);
    await strike(page);
    await shot(page, 'anvil-5-hardy');
    const count = (await items(page)).length;
    for (let k = 0; k < 30 && (await items(page)).length === count; k++) await strike(page);
    expect((await items(page)).length).toBe(count + 1);
    expect((await state(page)).happened).toContain('parted');
    await shot(page, 'anvil-6-parted');
  });
  const off = (await items(page)).find((item) => item.name === 'Bar' && item.where.at === 'floor')!;
  const down = Object.values(off.piece!.shape.bend ?? {}).filter((_, k) => k % 2 === 0).reduce((a, b) => a + b, 0);
  expect(Math.abs(down)).toBeGreaterThan(0.4);
  expect((await layDown(page, bar.id)).record!.blows).toBeGreaterThan(8);
  expect(errors).toEqual([]);
});
