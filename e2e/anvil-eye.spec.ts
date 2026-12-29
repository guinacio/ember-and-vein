/** A tool with an eye, from a salvaged bar and a cold hearth: punched from both sides, then drifted. */
import { begin, heat, HOT_K, hottest, layDown, press, shot, slideTo, strike, tool, words } from './anvil-hands';
import { expect, test, watchErrors } from './fixtures';

test('a tool with an eye: solid from one side, through from the other, then the drift', async ({ page }) => {
  test.setTimeout(480_000);
  const errors = watchErrors(page);
  const bar = await begin(page);
  await tool(page, 'punch');
  await slideTo(page, 0.2);
  for (let k = 0; k < 25 && !(await words(page)).includes('Q twice'); k++) await strike(page);
  await shot(page, 'anvil-1-punch');
  await press(page, 'q');
  await press(page, 'q');
  await page.waitForTimeout(500);
  for (let k = 0; k < 25 && !(await words(page)).includes('The eye is through'); k++) {
    if ((await hottest(page)) < 1080) {
      await heat(page, HOT_K);
      await tool(page, 'punch');
    }
    await strike(page);
  }
  for (let k = 0; k < 40 && !(await words(page)).includes('ready for a handle'); k++) {
    if (k === 0 || (await hottest(page)) < 1080) await heat(page, HOT_K);
    await tool(page, 'drift');
    await strike(page);
  }
  expect(await words(page)).toContain('ready for a handle');
  await shot(page, 'anvil-2-drift');
  await tool(page, 'hammer');
  await shot(page, 'anvil-3-eye');

  const { piece, record } = await layDown(page, bar.id);
  expect(piece!.eyes).toHaveLength(1);
  expect(piece!.eyes![0]!.depth01).toBe(1);
  expect(piece!.eyes![0]!.widthM).toBeGreaterThan(0.018);
  expect(record!.blows).toBeGreaterThan(10);
  expect(record!.heats).toBeGreaterThanOrEqual(2);
  expect(errors).toEqual([]);
});
