/**
 * Strike v2 phase C (docs/17 §4.3, §10 C): the user's test at the anvil, with real keyboard and mouse input. Drive
 * the peen into one spot of a hot bar until it parts: the bar is shorter, what fell is gone from it, and the remark
 * says so.
 */
import { expect, test, type Page } from './fixtures';

type Station = 'hearth' | 'bellows' | 'anvil' | 'rack';

interface State {
  location: string;
  lit: boolean;
  target: string | null;
  bedK: number;
  tipK: number;
  lengthM: number;
  volumeM3: number;
  aimM: number;
  kind: string;
  yawRad: number;
  swing: string;
  charge01: number;
  maxCrack: number;
  surfaceK: number[];
}

interface Hook {
  state(): State;
  standAt(id: Station): boolean;
  enter(): void;
}

const state = (page: Page) => page.evaluate(() => (window as unknown as { __ev: Hook }).__ev.state());

async function face(page: Page, id: Station) {
  const ok = await page.evaluate((station) => (window as unknown as { __ev: Hook }).__ev.standAt(station), id);
  expect(ok, `can stand within reach of the ${id}`).toBe(true);
  await expect.poll(async () => (await state(page)).target, { message: `aim settles on ${id}` }).toBe(id);
}

async function use(page: Page, id: Station, expected: Partial<State>) {
  await face(page, id);
  await page.keyboard.press('e', { delay: 60 });
  await expect.poll(() => state(page)).toMatchObject(expected);
}

async function pumpUntil(page: Page, done: (s: State) => boolean, limitS: number) {
  await face(page, 'bellows');
  const end = Date.now() + limitS * 1000;
  while (Date.now() < end) {
    if (done(await state(page))) return;
    await page.mouse.down();
    await page.waitForTimeout(600);
    await page.mouse.up();
    await page.waitForTimeout(450);
  }
  throw new Error(`bellows: condition not met in ${limitS}s: ${JSON.stringify(await state(page))}`);
}

/** A full-strength blow. The wind-up advances per frame, so wait for it rather than for a time. */
async function strike(page: Page) {
  await page.mouse.down();
  await expect.poll(async () => (await state(page)).charge01, { intervals: [50] }).toBe(1);
  await page.mouse.up();
  await expect.poll(async () => (await state(page)).swing, { intervals: [50] }).toBe('ready');
}

/** The bar from the rack, in the fire, until its free end is at a yellow heat. */
async function heat(page: Page) {
  await use(page, 'hearth', { location: 'hearth' });
  await pumpUntil(page, (s) => s.tipK > 1400, 120);
  await face(page, 'hearth');
  await use(page, 'hearth', { location: 'held' });
}

test('the peen driven into one spot of a hot bar parts it: the bar is shorter, an offcut fell, the remark shows', async ({ page }, info) => {
  test.setTimeout(420_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  const shot = (name: string) => page.screenshot({ path: info.outputPath(`${name}.png`) });

  await page.goto('/');
  await page.waitForFunction(() => '__ev' in window);
  // The click below asks for pointer lock: fail first if the fake is not in place.
  expect(await page.evaluate(() => '__fakePointerLock' in window), 'pointer lock is faked').toBe(true);
  await page.mouse.click(800, 450);
  await page.evaluate(() => (window as unknown as { __ev: Hook }).__ev.enter());

  await use(page, 'hearth', { lit: true });
  await pumpUntil(page, (s) => s.bedK > 1400, 60);
  await use(page, 'rack', { location: 'held' });
  await heat(page);
  await use(page, 'anvil', { location: 'anvil' });
  await page.waitForTimeout(400);

  // R once: the peen, across the bar (it draws, and it cuts).
  await page.keyboard.press('r', { delay: 60 });
  await expect.poll(async () => (await state(page)).kind).toBe('peen');
  expect(Math.abs(Math.sin((await state(page)).yawRad)), 'the peen lies across the bar').toBeLessThan(0.2);

  const stock = await state(page);
  const spotM = stock.aimM;
  console.log(`breaking: aim ${(spotM * 100).toFixed(1)} cm of ${(stock.lengthM * 100).toFixed(1)}, tip ${stock.tipK.toFixed(0)} K`);
  await shot('1-peen-at-the-anvil');

  // Strike one spot, a blow at a time, until the bar parts. Two heats at most (docs/17 §4.3: 8 to 20 blows from a
  // yellow heat; a browser's blows come slower than the unit test's one a second, so allow a reheat).
  let parted: State | null = null;
  let before = stock;
  let blows = 0;
  for (let heatN = 0; heatN < 2 && !parted; heatN++) {
    if (heatN > 0) {
      await page.keyboard.press('e', { delay: 60 });
      await expect.poll(async () => (await state(page)).location).toBe('held');
      await heat(page);
      await use(page, 'anvil', { location: 'anvil' });
      await page.waitForTimeout(400);
      // The aim is kept per piece; keep striking the same spot.
      expect((await state(page)).aimM).toBeCloseTo(spotM, 3);
      expect((await state(page)).kind).toBe('peen');
    }
    for (let n = 0; n < 24; n++) {
      before = await state(page);
      await strike(page);
      blows++;
      const after = await state(page);
      // A blow lengthens the bar a little; a break takes the whole tip off.
      if (after.lengthM < before.lengthM - 0.02) {
        parted = after;
        break;
      }
    }
  }
  expect(parted, `the bar parts within ${blows} blows`).not.toBeNull();
  await expect(page.locator('.ev-remark')).toContainText('parts and falls');
  await shot('2-parted');

  const fallenM3 = before.volumeM3 - parted!.volumeM3;
  console.log(
    `breaking: parted at blow ${blows}; ${(before.lengthM * 100).toFixed(1)} -> ${(parted!.lengthM * 100).toFixed(1)} cm, ` +
      `${(fallenM3 * 1e6).toFixed(2)} cm³ fell, max crack ${parted!.maxCrack.toFixed(2)}`,
  );
  // Held by the tang, the bar now ends where it parted, near the spot struck, and the tip fell away with its metal.
  expect(parted!.lengthM).toBeGreaterThan(spotM - 0.02);
  expect(parted!.lengthM).toBeLessThan(spotM + 0.02);
  expect(fallenM3, 'an offcut fell: the metal past the break left the bar').toBeGreaterThan(0);
  // The offcut prop falls in the scene for a while; let it, and the remark fade, without errors.
  await page.waitForTimeout(1500);
  await shot('3-after');
  expect((await state(page)).location).toBe('anvil');
  expect(errors).toEqual([]);
});
