/** Plays "cold hearth -> glowing taper" with real keyboard and mouse input. */
import { expect, test, type Page } from './fixtures';

type Station = 'hearth' | 'bellows' | 'anvil' | 'tub' | 'rack';

interface State {
  location: string;
  lit: boolean;
  target: string | null;
  bedK: number;
  tipK: number;
  tangK: number;
  lengthM: number;
  volumeM3: number;
  tipAreaM2: number;
  aimM: number;
  swing: string;
  charge01: number;
  drawn: boolean;
  finished: boolean;
  fps: number;
  drawCalls: number;
  triangles: number;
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
  await page.waitForTimeout(150);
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

test('cold hearth to glowing taper', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('response', (response) => {
    if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`);
  });
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') errors.push(message.text());
  });
  const shot = (name: string) => page.screenshot({ path: info.outputPath(`${name}.png`) });

  await page.goto('/');
  await page.waitForFunction(() => '__ev' in window);
  await shot('0-title');
  // The click below asks for pointer lock: fail first if the fake is not in place.
  expect(await page.evaluate(() => '__fakePointerLock' in window), 'pointer lock is faked').toBe(true);
  await page.mouse.click(800, 450);
  await page.evaluate(() => (window as unknown as { __ev: Hook }).__ev.enter());
  await page.waitForTimeout(500);
  await shot('1-spawn');
  expect((await state(page)).lit).toBe(false);

  await use(page, 'hearth', { lit: true });
  await pumpUntil(page, (s) => s.bedK > 1400, 60);
  await use(page, 'rack', { location: 'held' });
  await use(page, 'hearth', { location: 'hearth' });
  await pumpUntil(page, (s) => s.tipK > 1350, 90);
  await shot('2-heating-at-bellows');
  await face(page, 'hearth');
  await shot('3-hearth');
  expect((await state(page)).tangK, 'the tongs end stays cool').toBeLessThan(800);

  const stock = await state(page);
  await use(page, 'hearth', { location: 'held' });
  await shot('4-carrying');
  await use(page, 'anvil', { location: 'anvil' });
  await page.waitForTimeout(600);
  // Aim with the mouse: moving right walks the aim toward the tip.
  const aimBefore = (await state(page)).aimM;
  for (let step = 1; step <= 8; step++) await page.mouse.move(800 + step * 15, 450);
  await expect.poll(async () => (await state(page)).aimM, { message: 'the mouse aims the hammer' }).toBeGreaterThan(aimBefore + 0.02);
  await shot('5-anvil');
  const hot = await state(page);
  for (let blow = 0; blow < 14; blow++) {
    await strike(page);
    if (blow === 2) await shot('6-after-first-blows');
    await page.keyboard.press('q', { delay: 40 });
  }
  await page.waitForTimeout(500);
  await shot('7-drawn');
  const forged = await state(page);
  console.log(
    `hammering: fps ${forged.fps.toFixed(0)}, tip ${hot.tipK.toFixed(0)} -> ${forged.tipK.toFixed(0)} K, ` +
      `length x${(forged.lengthM / stock.lengthM).toFixed(3)}`,
  );
  expect(forged.lengthM, 'the bar draws out').toBeGreaterThan(stock.lengthM * 1.03);
  expect(forged.tipAreaM2).toBeLessThan(stock.tipAreaM2 * 0.85);
  expect(Math.abs(forged.volumeM3 / stock.volumeM3 - 1), 'iron is conserved').toBeLessThan(0.01);

  await page.keyboard.press('e', { delay: 60 });
  await expect.poll(async () => (await state(page)).location).toBe('held');
  await use(page, 'tub', { location: 'tub' });
  await page.waitForTimeout(500);
  await shot('8-quench');
  await expect.poll(async () => (await state(page)).tipK, { timeout: 20_000 }).toBeLessThan(450);

  await page.keyboard.press('r', { delay: 60 });
  await expect.poll(() => state(page)).toMatchObject({ location: 'rack', lengthM: stock.lengthM });

  const end = await state(page);
  console.log(`fps ${end.fps.toFixed(0)}, draw calls ${end.drawCalls}, triangles ${end.triangles}, drawn ${forged.drawn}`);
  expect(end.drawCalls, 'the whole frame is counted').toBeGreaterThan(20);
  expect(end.drawCalls).toBeLessThanOrEqual(220);
  expect(errors).toEqual([]);
});

test('pattern selection and repeatable light blow', async ({ page }, info) => {
  await page.goto('/');
  await page.waitForFunction(() => '__ev' in window && '__fakePointerLock' in window);
  await page.mouse.click(800, 450);
  await page.evaluate(() => (window as unknown as { __ev: Hook }).__ev.enter());
  await use(page, 'rack', { location: 'held' });
  await use(page, 'anvil', { location: 'anvil' });
  await page.keyboard.press('p');
  await page.keyboard.press('1');
  const panel = page.locator('.ev-anvil');
  await expect(panel).toContainText('Spatula');
  await page.mouse.down();
  await expect(panel).toContainText('30 / 30 J');
  await page.mouse.up();
  await expect.poll(async () => (await state(page)).swing).toBe('ready');
  await expect(panel).toContainText('30 / 30 J');
  await expect(panel).toContainText('Too cold');
  await page.screenshot({ path: info.outputPath('pattern.png') });
});
