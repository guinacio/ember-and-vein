/** Plays "cold hearth -> glowing taper" with real keyboard and mouse input. */
import { expect, test, type Page } from './fixtures';

type Station = 'hearth' | 'bellows' | 'anvil' | 'tub' | 'rack';

interface State {
  location: string;
  lit: boolean;
  target: string | null;
  fov: number;
  airflow01: number;
  bedK: number;
  tipK: number;
  tangK: number;
  lengthM: number;
  volumeM3: number;
  tipAreaM2: number;
  aimM: number;
  swing: string;
  charge01: number;
  worked: boolean;
  grip: boolean;
  quarterTurns: number;
  finished: boolean;
  cutMode?: string;
  cutVolumeM3?: number;
  inspecting: boolean;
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

/** Fresh stock: Backspace asks first, a second press within 3 s scraps the piece. */
async function scrap(page: Page) {
  await page.keyboard.press('Backspace', { delay: 60 });
  await page.waitForTimeout(120);
  await page.keyboard.press('Backspace', { delay: 60 });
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
  const shot = async (name: string) => {
    await page.screenshot({ path: info.outputPath(`${name}.png`) });
    // Match the four concept views without changing the camera or game state.
    if (['1-spawn', '4-carrying', '5-anvil', '8-quench'].includes(name)) {
      await page.screenshot({
        path: info.outputPath(`${name}-clean.png`),
        style: '#hud { visibility: hidden !important; }',
      });
    }
  };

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
  await page.keyboard.down('Shift');
  await expect.poll(async () => (await state(page)).fov).toBeLessThan(57);
  expect((await state(page)).fov).toBeGreaterThan(53);
  await page.mouse.down();
  await expect.poll(async () => (await state(page)).airflow01).toBeGreaterThan(.1);
  await page.mouse.up();
  await shot('2-heating-at-hearth');
  await page.keyboard.up('Shift');
  await expect.poll(async () => (await state(page)).fov).toBeGreaterThan(68);
  await pumpUntil(page, (s) => s.tipK > 1350, 90);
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
  await expect.poll(async () => (await state(page)).finished, { timeout: 20_000 }).toBe(true);

  await scrap(page);
  await expect.poll(() => state(page)).toMatchObject({ location: 'rack', lengthM: stock.lengthM });

  const end = await state(page);
  console.log(`fps ${end.fps.toFixed(0)}, draw calls ${end.drawCalls}, triangles ${end.triangles}, worked ${forged.worked}`);
  expect(end.drawCalls, 'the whole frame is counted').toBeGreaterThan(20);
  expect(end.drawCalls).toBeLessThanOrEqual(220);
  expect(errors).toEqual([]);
});

test('previews, cancels and commits edits on the actual workpiece', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto('/');
  await page.waitForFunction(() => '__ev' in window && '__fakePointerLock' in window);
  await page.mouse.click(800, 450);
  await page.evaluate(() => (window as unknown as { __ev: Hook }).__ev.enter());
  await use(page, 'rack', { location: 'held' });
  await use(page, 'anvil', { location: 'anvil' });
  const original = await state(page);
  const panel = page.locator('.ev-anvil');
  const key = (name: string) => page.keyboard.press(name, { delay: 65 });
  const shot = (name: string) => page.screenshot({ path: info.outputPath(name + '.png') });
  await key('c');
  await expect(panel).toContainText('Bevel');
  await page.mouse.move(620,375,{steps:6});
  await expect(panel).toContainText(/7[23]% depth/);
  await shot('bevel-preview');
  await page.mouse.click(620,375,{button:'right'});
  await expect(panel).toContainText('Freehand');
  expect((await state(page)).volumeM3).toBe(original.volumeM3);
  for (const [mode, digit, x, y] of [['Bevel','1',620,300],['Slope','2',750,175],['Trim','3',730,175]] as const) {
    const before = await state(page);
    await key('c');
    await expect(panel).toContainText('Cut');
    await key(digit);
    await page.mouse.move(x,y,{steps:6});
    await expect.poll(async () => (await state(page)).cutMode).toBe(mode);
    await expect(panel).toContainText('cm³');
    await shot(mode + '-plan');
    const preview = await state(page);
    expect(preview.volumeM3).toBe(before.volumeM3);
    expect(preview.cutVolumeM3).toBeGreaterThan(0);
    await page.mouse.click(x,y);
    await expect(panel).toContainText('Freehand');
    const after = await state(page);
    expect(after.volumeM3).toBeCloseTo(before.volumeM3 - preview.cutVolumeM3!, 10);
    if (mode === 'Trim') expect(after.lengthM).toBeLessThan(before.lengthM);
    else expect(after.lengthM).toBe(before.lengthM);
    expect(after.swing).toBe('ready');
    await shot(mode + '-applied');
  }
  await key('e');
  await key('i');
  await expect.poll(async () => (await state(page)).inspecting).toBe(true);
  await scrap(page);
  await expect.poll(() => state(page)).toMatchObject({
    location:'rack', inspecting:false, volumeM3:original.volumeM3, lengthM:original.lengthM,
  });
  expect(errors).toEqual([]);
});

test('finish belongs to the work across guide changes, edits and reheating', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await page.waitForFunction(() => '__ev' in window && '__fakePointerLock' in window);
  await page.mouse.click(800, 450);
  await page.evaluate(() => (window as unknown as { __ev: Hook }).__ev.enter());
  await use(page, 'hearth', { lit: true });
  await use(page, 'rack', { location: 'held' });
  await use(page, 'anvil', { location: 'anvil' });
  const panel = page.locator('.ev-anvil');
  const key = (name: string) => page.keyboard.press(name, { delay: 80 });
  const shot = (name: string) => page.screenshot({ path: info.outputPath(name + '.png') });
  const initial = await state(page);

  await key('c');
  await key('2');
  await page.mouse.move(630, 340, {steps: 8});
  await expect(panel).toContainText('cm³');
  await page.mouse.click(630, 340);
  await expect(panel).toContainText('Freehand');
  const custom = await state(page);
  expect(custom.volumeM3).toBeLessThan(initial.volumeM3);
  expect(custom.worked).toBe(true);
  await key('f');
  await expect(panel).toContainText('Finished');
  await page.waitForTimeout(450);
  await shot('custom-finished');
  await key('p');
  await expect(panel).toContainText('Outline only');
  await key('q');
  await page.waitForTimeout(120);
  await key('q');
  await expect.poll(() => state(page)).toMatchObject({ finished:true, grip:true, quarterTurns:2 });
  await page.waitForTimeout(500);
  expect(await state(page)).toMatchObject({ volumeM3:custom.volumeM3, lengthM:custom.lengthM, tipAreaM2:custom.tipAreaM2 });
  await shot('outline');
  await key('c');
  await key('2');
  await expect(panel).toContainText(/fit \d+\.\d% → \d+\.\d%/);
  const forecast = (await panel.innerText()).match(/→ (\d+\.\d%)/)![1];
  await shot('forecast');
  await page.mouse.click(630,340);
  await expect(panel).toContainText(forecast + ' fit');
  await expect(panel).toContainText('Finished');
  const edited = await state(page);
  expect(edited.volumeM3).toBeLessThan(custom.volumeM3);
  expect(edited.grip).toBe(true);
  await shot('preserved-grip');
  await key('h');
  await expect.poll(() => state(page)).toMatchObject({ finished:true, grip:false });
  await page.waitForTimeout(400);
  await shot('guide-finished');
  for (let i = 0; i < 4; i++) await key('p');
  await expect(panel).toContainText('Freehand');
  await expect(panel).toContainText('Finished');
  await key('e');
  await key('i');
  await expect(page.locator('.ev-result')).toContainText('Bare metal');
  await shot('freehand-inspect');
  await key('i');
  await use(page, 'hearth', { location:'hearth', finished:true });
  await use(page, 'hearth', { location:'held', finished:true });
  await use(page, 'anvil', { location:'anvil', finished:true, grip:false });
  await key('f');
  await expect.poll(() => state(page)).toMatchObject({ finished:false, volumeM3:edited.volumeM3 });
  await key('f');
  await key('h');
  await expect.poll(() => state(page)).toMatchObject({ finished:true, grip:true });
  await scrap(page);
  await expect.poll(() => state(page)).toMatchObject({ location:'rack', finished:false, worked:false, volumeM3:initial.volumeM3 });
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
  // F1: the fit has a decimal, the guide band sits on its own row of the strip, and the aim has a line of advice.
  await expect(panel).toContainText(/Spatula · \d+\.\d% fit/);
  await expect(page.locator('.ev-legend')).toBeVisible();
  await expect(page.locator('.ev-advice')).toBeVisible();
  await expect(page.locator('.ev-advice')).toContainText(/too (thick|wide)|Too cold|Cooling/);
  const band = await page.evaluate(() => {
    const strip = document.querySelector('.ev-profile canvas') as HTMLCanvasElement;
    return Array.from(strip.getContext('2d')!.getImageData(700, 115, 1, 1).data);
  });
  expect(band[3]).toBeGreaterThan(0);
  await page.mouse.down();
  await expect(panel).toContainText('30 / 30 J');
  await page.mouse.up();
  await expect.poll(async () => (await state(page)).swing).toBe('ready');
  await expect(panel).toContainText('30 / 30 J');
  await expect(panel).toContainText('Too cold');
  await page.screenshot({ path: info.outputPath('pattern.png') });
  await page.keyboard.press('F3');
  for (const [quality, width] of [['High', 1600], ['Performance', 1152], ['Balanced', 1600]] as const) {
    await page.keyboard.press('F2');
    await expect(page.locator('.ev-debug')).toContainText(quality);
    await expect(page.locator('#view')).toHaveJSProperty('width', width);
  }
});
