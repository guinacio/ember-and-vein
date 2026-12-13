/**
 * M6 bench work, from a fresh page (docs/14): the vise (file, stones, drill, saw) and the treadle grindstone (dry heat
 * stays local, a wet wheel takes most of it away). No `R` and no RMB at the anvil: M1 is changing those keys.
 */
import { expect, test, type Page } from './fixtures';

type Station = 'rack' | 'vise' | 'grindstone';
type Finish = { scale: number; forged: number; filed: number; ground: number; polished: number };

interface State {
  location: string;
  station: string;
  target: string | null;
  lengthM: number;
  volumeM3: number;
  finish: Finish;
  holes: { depthM: number; diameterM: number }[];
  surfaceK: number[];
  hardnessHRC: number;
  viseTool: string;
  viseAimM: number;
  viseTiltRad: number;
  kerfDepthM: number;
  clampM: number;
  grindAimM: number;
  wheel01: number;
  wet: boolean;
  frictionJ: number;
}

interface Hook {
  state(): State;
  standAt(id: Station): boolean;
  enter(): void;
}

const state = (page: Page) => page.evaluate(() => (window as unknown as { __ev: Hook }).__ev.state());

async function enterGame(page: Page) {
  // A fresh browser context has no save, so every run starts from the same stock.
  await page.goto('/');
  await page.waitForFunction(() => '__ev' in window && '__fakePointerLock' in window);
  await page.mouse.click(800, 450);
  await page.evaluate(() => (window as unknown as { __ev: Hook }).__ev.enter());
}

async function use(page: Page, id: Station, expected: Partial<State>) {
  expect(await page.evaluate((station) => (window as unknown as { __ev: Hook }).__ev.standAt(station), id)).toBe(true);
  await expect.poll(async () => (await state(page)).target).toBe(id);
  await page.keyboard.press('e', { delay: 60 });
  await expect.poll(() => state(page)).toMatchObject(expected);
}

/** One full push stroke and its return. */
async function stroke(page: Page) {
  await page.mouse.down();
  await page.waitForTimeout(720);
  await page.mouse.up();
  await page.waitForTimeout(380);
}

/** Pedal the treadle for `ms`: press and release Space about once a second. */
async function pedal(page: Page, ms: number) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    await page.keyboard.down('Space');
    await page.waitForTimeout(400);
    await page.keyboard.up('Space');
    await page.waitForTimeout(450);
  }
}

function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') errors.push(message.text());
  });
  return errors;
}

test('the vise: file, stone, drill and saw a bar', async ({ page }, testInfo) => {
  test.setTimeout(180_000);
  const errors = collectErrors(page);
  const shot = (name: string) => page.screenshot({ path: testInfo.outputPath(`vise-${name}.png`) });
  await enterGame(page);
  await use(page, 'rack', { location: 'held' });
  const stock = await state(page);
  await use(page, 'vise', { location: 'vise', station: 'vise' });
  await expect.poll(async () => (await state(page)).surfaceK.length).toBeGreaterThan(0);
  expect((await state(page)).hardnessHRC, 'annealed stock is soft enough to file').toBeLessThan(45);
  await page.waitForTimeout(400);
  await shot('0-stock');

  // Cross-file the top face: material comes off and the face shows filed.
  expect((await state(page)).viseTool).toBe('file');
  const aim0 = (await state(page)).viseAimM;
  for (let k = 0; k < 4; k++) await stroke(page);
  const filed = await state(page);
  expect(filed.volumeM3).toBeLessThan(stock.volumeM3 - 1e-8);
  expect(filed.finish.filed).toBeGreaterThan(0);
  expect(filed.lengthM).toBeCloseTo(stock.lengthM, 9);
  await shot('1-filed');

  // Each finish on its own stretch of the bar, toward the jaws: the coarse stone 4 cm in, the fine stone 8 cm in.
  // The mouse is at x = 800 after the click; each move is relative to where it was, so it never returns.
  let mouseX = 800;
  const moveAim = async (px: number) => {
    for (let step = 1; step <= 10; step++) await page.mouse.move(mouseX + (step * px) / 10, 450);
    mouseX += px;
  };
  await page.keyboard.press('4');
  await expect.poll(async () => (await state(page)).viseTool).toBe('coarseStone');
  await moveAim(-100);
  await expect.poll(async () => (await state(page)).viseAimM).toBeLessThan(aim0 - 0.03);
  for (let k = 0; k < 3; k++) await stroke(page);
  expect((await state(page)).finish.ground).toBeGreaterThan(0);
  await shot('2-ground');

  await page.keyboard.press('4');
  await expect.poll(async () => (await state(page)).viseTool).toBe('fineStone');
  await moveAim(-100);
  for (let k = 0; k < 3; k++) await stroke(page);
  expect((await state(page)).finish.polished).toBeGreaterThan(0);
  await shot('3-ladder');

  // Back to the file, tilted for a bevel: the wheel tilts it 5 degrees a notch.
  await page.keyboard.press('2');
  await expect.poll(async () => (await state(page)).viseTool).toBe('file');
  await moveAim(200);
  for (let notch = 0; notch < 3; notch++) {
    await page.mouse.wheel(0, 120);
    await page.waitForTimeout(220);
  }
  await expect.poll(async () => Math.abs((await state(page)).viseTiltRad)).toBeCloseTo((15 * Math.PI) / 180, 6);
  const flat = await state(page);
  for (let k = 0; k < 3; k++) await stroke(page);
  expect((await state(page)).volumeM3).toBeLessThan(flat.volumeM3);
  await shot('4-bevel');

  // The brace starts a hole.
  await page.keyboard.press('3');
  await expect.poll(async () => (await state(page)).viseTool).toBe('drill');
  for (let k = 0; k < 2; k++) await stroke(page);
  const drilled = await state(page);
  expect(drilled.holes).toHaveLength(1);
  expect(drilled.holes[0]!.depthM).toBeGreaterThan(0);
  await shot('5-drilled');

  // The hacksaw cuts through and the offcut falls; the clamped tang side stays in the jaws.
  await page.keyboard.press('1');
  await expect.poll(async () => (await state(page)).viseTool).toBe('saw');
  // Move the saw clear of the hole, toward the tip.
  for (let step = 0; step < 10; step++) await page.mouse.move(800 + (step + 1) * 12, 450);
  await page.keyboard.down('Shift');
  const before = await state(page);
  for (let k = 0; k < 40 && (await state(page)).lengthM > before.lengthM - 1e-4; k++) {
    await stroke(page);
    if (k === 2) expect((await state(page)).kerfDepthM).toBeGreaterThan(0);
  }
  await page.keyboard.up('Shift');
  const sawn = await state(page);
  expect(sawn.lengthM).toBeLessThan(stock.lengthM - 0.03);
  expect(sawn.lengthM).toBeGreaterThan(0.06);
  expect(sawn.volumeM3).toBeLessThan(before.volumeM3);
  expect(sawn.holes, 'the hole on the kept side survives the cut').toHaveLength(1);
  await shot('6-sawn');

  // Loosen the vise and take the piece.
  await page.keyboard.press('e', { delay: 60 });
  await expect.poll(() => state(page)).toMatchObject({ location: 'held', station: 'roam' });
  expect(errors).toEqual([]);
});

test('the grindstone: dry grinding heats the edge locally, a wet wheel much less', async ({ page }, testInfo) => {
  test.setTimeout(150_000);
  const errors = collectErrors(page);
  await enterGame(page);
  await use(page, 'rack', { location: 'held' });
  const stock = await state(page);
  await use(page, 'grindstone', { location: 'grindstone', station: 'grindstone' });
  await expect.poll(async () => (await state(page)).surfaceK.length).toBeGreaterThan(0);
  expect((await state(page)).wet).toBe(false);

  await pedal(page, 6000);
  expect((await state(page)).wheel01).toBeGreaterThan(0.3);

  // Bear down, dry, while pedalling.
  await page.keyboard.down('Shift');
  await page.mouse.down();
  const dryFrom = await state(page);
  const dryStart = Date.now();
  await pedal(page, 9000);
  const dry = await state(page);
  const dryRate = (dry.frictionJ - dryFrom.frictionJ) / ((Date.now() - dryStart) / 1000);
  await page.mouse.up();
  await page.keyboard.up('Shift');

  expect(dry.volumeM3, 'the wheel took metal off').toBeLessThan(stock.volumeM3);
  await page.screenshot({ path: testInfo.outputPath('grindstone-ground.png') });
  expect(dry.finish.ground).toBeGreaterThan(0);
  // The band under the wheel (4 cm from the tip) is the hottest part; the tang end stays at ambient.
  const hottest = dry.surfaceK.indexOf(Math.max(...dry.surfaceK));
  const band = dry.surfaceK[hottest]!;
  const tang = dry.surfaceK[0]!;
  expect(hottest, `hottest station ${hottest} of ${dry.surfaceK.length}`).toBeGreaterThan(dry.surfaceK.length * 0.6);
  expect(band - tang, `band ${band} K, tang ${tang} K`).toBeGreaterThan(2);
  expect(tang).toBeLessThan(300);

  // Fill the trough: the wheel runs wet and puts far less heat into the steel.
  await page.keyboard.press('t');
  await expect.poll(async () => (await state(page)).wet).toBe(true);
  await page.keyboard.down('Shift');
  await page.mouse.down();
  const wetFrom = await state(page);
  const wetStart = Date.now();
  await pedal(page, 6000);
  const wet = await state(page);
  const wetRate = (wet.frictionJ - wetFrom.frictionJ) / ((Date.now() - wetStart) / 1000);
  await page.mouse.up();
  await page.keyboard.up('Shift');
  expect(dryRate).toBeGreaterThan(0);
  expect(wetRate / dryRate, `wet ${wetRate} J/s vs dry ${dryRate} J/s`).toBeLessThan(0.5);

  await page.keyboard.press('e', { delay: 60 });
  await expect.poll(() => state(page)).toMatchObject({ location: 'held', station: 'roam' });
  expect(errors).toEqual([]);
});
