/** A piece worked mid-heat survives a page reload: shape, heat, location, hearth and pose (docs/10, M0). */
import { expect, test, type Page } from './fixtures';

type Station = 'hearth' | 'bellows' | 'anvil' | 'rack';

interface State {
  location: string;
  lit: boolean;
  target: string | null;
  bedK: number;
  tipK: number;
  maxK: number;
  tangK: number;
  lengthM: number;
  volumeM3: number;
  swing: string;
  charge01: number;
  pose: { x: number; z: number; yaw: number; pitch: number };
  steel: string;
  austenite01: number;
  grain: number;
  plateK: number;
}

interface Hook {
  state(): State;
  standAt(id: Station): boolean;
  enter(): void;
  leave(): void;
  clearSave(): Promise<void>;
}

const state = (page: Page) => page.evaluate(() => (window as unknown as { __ev: Hook }).__ev.state());

async function face(page: Page, id: Station) {
  expect(await page.evaluate((station) => (window as unknown as { __ev: Hook }).__ev.standAt(station), id)).toBe(true);
  await expect.poll(async () => (await state(page)).target).toBe(id);
}

async function use(page: Page, id: Station, expected: Partial<State>) {
  await face(page, id);
  await page.keyboard.press('e', { delay: 60 });
  await expect.poll(() => state(page)).toMatchObject(expected);
}

async function pumpUntil(page: Page, done: (s: State) => boolean, limitS: number) {
  await face(page, 'bellows');
  const end = Date.now() + limitS * 1000;
  while (!done(await state(page))) {
    if (Date.now() > end) throw new Error(`bellows: not reached in ${limitS}s: ${JSON.stringify(await state(page))}`);
    await page.mouse.down();
    await page.waitForTimeout(600);
    await page.mouse.up();
    await page.waitForTimeout(450);
  }
}

async function strike(page: Page) {
  await page.mouse.down();
  await expect.poll(async () => (await state(page)).charge01, { intervals: [50] }).toBe(1);
  await page.mouse.up();
  await expect.poll(async () => (await state(page)).swing, { intervals: [50] }).toBe('ready');
}

/** The stored save, read straight from IndexedDB. */
const stored = (page: Page) => page.evaluate(() => new Promise<{ savedAt: string; lengthM: number; location: string; version: number; phases: boolean } | null>((resolve) => {
  const open = indexedDB.open('ember-and-vein');
  open.onsuccess = () => {
    const db = open.result;
    if (!db.objectStoreNames.contains('saves')) return resolve(null);
    const get = db.transaction('saves', 'readonly').objectStore('saves').get('current');
    get.onsuccess = () => {
      const save = get.result;
      db.close();
      let lengthM = 0;
      if (save) for (const ds of save.piece.shape.ds as Float32Array) lengthM += ds;
      resolve(save ? {
        savedAt: save.savedAt, lengthM, location: save.location, version: save.version,
        phases: save.sim.phases?.austenite instanceof Float32Array,
      } : null);
    };
  };
}));

async function enterGame(page: Page) {
  await page.waitForFunction(() => '__ev' in window && '__fakePointerLock' in window);
  await page.mouse.click(800, 450);
  await page.evaluate(() => (window as unknown as { __ev: Hook }).__ev.enter());
}

test('a piece worked mid-heat survives a reload', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') errors.push(message.text());
  });

  await page.goto('/');
  await enterGame(page);
  await use(page, 'hearth', { lit: true });
  await pumpUntil(page, (s) => s.bedK > 1250, 60);
  await use(page, 'rack', { location: 'held' });
  const stock = await state(page);
  await use(page, 'hearth', { location: 'hearth' });
  await pumpUntil(page, (s) => s.tipK > 1150, 90);
  await use(page, 'hearth', { location: 'held' });
  await use(page, 'anvil', { location: 'anvil' });
  await page.waitForTimeout(600);
  // Aim toward the hot tip.
  for (let step = 1; step <= 8; step++) await page.mouse.move(800 + step * 15, 450);
  for (let blow = 0; blow < 4; blow++) {
    await strike(page);
    await page.keyboard.press('q', { delay: 40 });
  }
  expect((await state(page)).lengthM, 'the bar drew out').toBeGreaterThan(stock.lengthM);

  // Step out: the simulation pauses and the game saves at once.
  const leftAt = new Date().toISOString();
  await page.evaluate(() => {
    document.exitPointerLock();
    (window as unknown as { __ev: Hook }).__ev.leave();
  });
  const before = await state(page);
  await expect.poll(async () => {
    const save = await stored(page);
    return save !== null && save.savedAt >= leftAt && Math.abs(save.lengthM - before.lengthM) < 1e-9;
  }, { message: 'the autosave holds the worked piece' }).toBe(true);
  // The worker is paused, so what the HUD reads now is what was saved, give or take one tick.
  const saved = await state(page);
  // How far the tip cools before the save depends on wall-clock time under load, so the bar only has to be
  // well clear of a fresh bar at room temperature; the restore itself is checked against what was saved.
  expect(saved.tipK, 'the piece was saved hot').toBeGreaterThan(600);
  // M5: the steel's phases are saved (since version 2); strike v2 phase C's crack scale is version 3.
  expect(await stored(page)).toMatchObject({ version: 3, phases: true });

  await page.reload();
  await page.waitForFunction(() => '__ev' in window);
  await expect.poll(async () => Math.abs((await state(page)).tipK - saved.tipK), { message: 'the restored heat arrives' }).toBeLessThan(10);
  const after = await state(page);
  expect(after).toMatchObject({ location: 'anvil', lit: true, pose: saved.pose });
  expect(after.lengthM).toBeCloseTo(saved.lengthM, 9);
  expect(after.volumeM3).toBeCloseTo(saved.volumeM3, 12);
  expect(after.lengthM).not.toBeCloseTo(stock.lengthM, 4);
  for (const key of ['tipK', 'maxK', 'tangK'] as const) {
    expect(Math.abs(after[key] - saved[key]), `${key} ${saved[key]} -> ${after[key]}`).toBeLessThan(10);
  }
  expect(Math.abs(after.bedK - saved.bedK), 'the coals keep their heat').toBeLessThan(25);
  // M5: the grade, the phases and the plate come back with the heat.
  expect(after.steel).toBe(saved.steel);
  expect(Math.abs(after.austenite01 - saved.austenite01), `austenite ${saved.austenite01} -> ${after.austenite01}`).toBeLessThan(0.05);
  expect(after.grain).toBeCloseTo(saved.grain, 2);
  expect(Math.abs(after.plateK - saved.plateK), 'the plate keeps its heat').toBeLessThan(10);

  // Back at the anvil with the hammer in hand: a blow lands on the restored bar.
  await enterGame(page);
  await expect.poll(async () => (await state(page)).target).toBe('anvil');
  await strike(page);
  expect((await state(page)).lengthM).toBeGreaterThan(after.lengthM);

  // Tooling can start over from nothing. While the game runs, the blow above is autosaved about a second later,
  // so step out first (which saves at once and stops autosaving) and clear only after that save has landed.
  const struck = await state(page);
  const pausedAt = new Date().toISOString();
  await page.evaluate(() => {
    document.exitPointerLock();
    (window as unknown as { __ev: Hook }).__ev.leave();
  });
  await expect.poll(async () => {
    const save = await stored(page);
    return save !== null && save.savedAt >= pausedAt && Math.abs(save.lengthM - struck.lengthM) < 1e-9;
  }, { message: 'stepping out saves the struck piece' }).toBe(true);
  await page.evaluate(() => (window as unknown as { __ev: Hook }).__ev.clearSave());
  expect(await stored(page)).toBeNull();
  await page.waitForTimeout(1500);
  expect(await stored(page), 'nothing saves again while the game is paused').toBeNull();
  expect(errors).toEqual([]);
});
