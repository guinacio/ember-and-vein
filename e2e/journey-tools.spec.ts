/** The Journey in the browser: its first ten minutes from the title card to the first ore, one trial at the gate, and the way between the two games. */
import { expect, test, watchErrors, type Page } from './fixtures';

interface Item { id: number; kind: string; name?: string; stuff?: string; handle?: { wood: string; loose01: number }; where: { at: string } }
interface State {
  place?: 'smithy' | 'mine'; lamp?: { carried: boolean; lit: boolean }; digging?: string | null;
  pose: { x: number; z: number; yaw: number; pitch: number };
  hands: { id: number; kind: string } | null;
  aimed: string | null; live: number | null; location: string; work: string | null; atH: number; rockReady: boolean; saves: boolean; lit: boolean;
  target: string | null;
  notes: string[];
  ledger: { section: string; entry: string | null; text: string } | null;
  commissions: Record<string, { stage: string; tries: string[] }>;
  workshop: { sites: { build: string; steps: number }[] };
}
interface Hook {
  state(): State;
  put(at: Partial<State['pose']>): void;
  standAt(id: string): boolean;
  standAtFixture(id: string): boolean;
  fixtures(): { id: string; prompt: string | null }[];
  items(): Item[];
}
const ev = <K extends keyof Hook>(page: Page, call: K, ...args: Parameters<Hook[K]>) =>
  page.evaluate(([name, given]) => {
    const hook = (window as unknown as { __ev: Record<string, (...a: unknown[]) => unknown> }).__ev;
    return hook[name as string]!(...(given as unknown[]));
  }, [call, args] as const) as Promise<ReturnType<Hook[K]>>;
const state = (page: Page) => ev(page, 'state');
const shot = (page: Page, name: string) => page.screenshot({ path: test.info().outputPath(`${name}.png`) });
const press = (page: Page, key: string) => page.keyboard.press(key, { delay: 60 });
const pick = async (page: Page) => (await ev(page, 'items')).find((item) => item.name === 'Pick')!;

/** How thick the pick's point is (m), from its real outline. */
const pointM = (page: Page) => page.evaluate(() => {
  const items = (window as unknown as { __ev: { items(): { name?: string; piece: { shape: { ds: Float32Array; section: Float32Array; endScale?: number } } }[] } }).__ev.items();
  const { ds, section, endScale = 1 } = items.find((item) => item.name === 'Pick')!.piece.shape;
  const last = Array.from({ length: 16 }, (_, j) => ((ds.length - 1) * 16 + j) * 2);
  const across = (axis: number) => Math.max(...last.map((k) => section[k + axis]!)) - Math.min(...last.map((k) => section[k + axis]!));
  return Math.min(across(0), across(1)) * endScale;
});

/** As a player does: the first click takes the (pretended) mouse. */
async function takeMouse(page: Page) {
  await page.waitForFunction(() => '__ev' in window);
  await page.mouse.click(800, 40);
  await expect.poll(() => page.evaluate(() => document.pointerLockElement !== null)).toBe(true);
}
async function enter(page: Page) {
  await takeMouse(page);
  await expect.poll(async () => (await state(page)).rockReady).toBe(true);
}
async function use(page: Page, fixture: string) {
  await expect.poll(() => ev(page, 'standAtFixture', fixture), { message: `standing before ${fixture}` }).toBe(true);
  // The hook moves the eye at once; whose key `E` is, the next frame decides.
  await expect.poll(async () => { const { aimed, target } = await state(page); return { aimed, target }; }).toEqual({ aimed: fixture, target: null });
  await press(page, 'e');
}
/** One of the forge's own stations. */
async function station(page: Page, id: string) {
  await expect.poll(() => ev(page, 'standAt', id), { message: `standing at ${id}` }).toBe(true);
  await expect.poll(async () => (await state(page)).target).toBe(id);
}
async function stroke(page: Page, heldMs = 800) {
  await page.mouse.down();
  await page.waitForTimeout(heldMs);
  await page.mouse.up();
  await page.waitForTimeout(150);
}

test('the first ten minutes: the letter, the hearth cleared and lit, the pick drawn sharp, and the bog', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/?mode=journey');
  await page.waitForFunction(() => '__ev' in window);
  await expect(page.getByText('W A S D / Mouse').first(), 'the title card keeps its keys folded').toBeHidden();
  await enter(page);
  await expect(page.getByText('W A S D — walk'), 'the first lesson').toBeVisible();
  await shot(page, '0-first-look');

  await test.step('the letter opens the book, once', async () => {
    await expect.poll(() => ev(page, 'standAtFixture', 'letter')).toBe(true);
    await page.waitForTimeout(1200);
    await shot(page, '1-letter');
    await use(page, 'letter');
    await expect(page.getByRole('document', { name: 'Ledger' })).toBeVisible();
    await expect(page.getByText('runs rusty')).toBeVisible();
    const { atH } = await state(page);
    await page.waitForTimeout(1500);
    await shot(page, '2-ledger');
    expect((await state(page)).atH, 'the clock waits while the player reads').toBe(atH);
    await press(page, 'd');
    await press(page, 'd');
    await expect.poll(async () => (await state(page)).ledger?.section).toBe('plans');
    await page.waitForTimeout(1200);
    await shot(page, '2-plans');
    await press(page, 'Tab');
    await expect.poll(async () => (await state(page)).ledger).toBeNull();
    await expect(page.getByRole('document', { name: 'Ledger' })).toBeHidden();
  });

  await test.step('the fallen hood comes off the fire, in six strokes', async () => {
    expect(await ev(page, 'standAt', 'hearth'), 'no fire under a heap of stones').toBe(false);
    await use(page, 'site:clearHearth');
    await expect.poll(async () => (await state(page)).work).toBe('build');
    await page.waitForTimeout(800);
    await shot(page, '3-fallen');
    let strokes = 0;
    for (; strokes < 12 && (await state(page)).work; strokes++) await stroke(page, 500);
    expect(strokes).toBe(6);
    await expect.poll(async () => (await state(page)).workshop.sites).toContainEqual(expect.objectContaining({ build: 'clearHearth', steps: 3 }));
    await expect(page.getByText('Under the stones lay')).toBeVisible();
  });

  const { id } = await pick(page);
  const bluntM = await pointM(page);
  await test.step('the pick into the fire, without its handle', async () => {
    await station(page, 'hearth');
    await press(page, 'e');
    await expect.poll(async () => (await state(page)).lit).toBe(true);
    await page.waitForTimeout(2500);
    await shot(page, '4-kindling');
    await use(page, `item:${id}`);
    await expect.poll(async () => (await state(page)).hands?.id).toBe(id);
    await station(page, 'hearth');
    await press(page, 'e');
    await expect.poll(async () => (await state(page)).live).toBe(id);
    expect((await pick(page)).handle).toBeUndefined();
    if ((await state(page)).location === 'held') {
      await station(page, 'hearth');
      await press(page, 'e');
    }
    await expect.poll(async () => (await state(page)).location).toBe('hearth');
    await station(page, 'bellows');
    for (let i = 0; i < 60; i++) await stroke(page, 200).then(() => page.waitForTimeout(700));
  });

  await test.step('drawn sharp on the anvil', async () => {
    await station(page, 'hearth');
    await press(page, 'e');
    await expect.poll(async () => (await state(page)).location).toBe('held');
    await station(page, 'anvil');
    await press(page, 'e');
    await expect.poll(async () => (await state(page)).location).toBe('anvil');
    // Out along the bar, until the hammer is over the point.
    await page.mouse.move(800, 450);
    for (let step = 1; step <= 40; step++) await page.mouse.move(800 + step * 15, 450);
    for (let i = 0; i < 18; i++) {
      await stroke(page, 700);
      if (i % 3 === 2) await press(page, 'q');
    }
    await shot(page, '5-anvil');
    await press(page, 'e');
    await expect.poll(async () => (await state(page)).location).toBe('held');
    await station(page, 'tub');
    await press(page, 'e');
    await expect.poll(async () => (await state(page)).location).toBe('tub');
    await page.waitForTimeout(8000);
    await station(page, 'tub');
    await press(page, 'e');
    await expect.poll(async () => (await state(page)).location).toBe('held');
    // The end by the tongs stays hot for a while: it is laid on the floor, and is cold in the morning.
    await ev(page, 'put', { x: 1.4, z: 0.6, yaw: Math.PI, pitch: 0.4 });
    await expect(page.getByText('lay the pick down')).toBeVisible();
    await press(page, 'e');
    await expect.poll(async () => (await state(page)).live).toBeNull();
    expect(await pointM(page), 'the point is thinner than it was').toBeLessThan(bluntM - 0.001);
    await use(page, 'cot');
    await expect.poll(async () => (await state(page)).atH).toBeGreaterThan(30);
  });

  await test.step('and back on its handle', async () => {
    await use(page, `item:${id}`);
    await expect.poll(async () => (await state(page)).hands?.id).toBe(id);
    await use(page, 'block');
    await expect.poll(async () => (await state(page)).work).toBe('handle');
    await page.waitForTimeout(1200);
    await shot(page, '6-handle');
    for (let i = 0; i < 6 && (await state(page)).work; i++) await stroke(page);
    await expect.poll(async () => (await pick(page)).handle).toMatchObject({ wood: 'ash', loose01: 0 });
    expect((await state(page)).notes).toContain('handled');
  });

  await test.step('it digs', async () => {
    await ev(page, 'put', { x: 5.5, z: 11, yaw: Math.PI, pitch: -1 });
    const loose = async () => (await ev(page, 'fixtures')).some((one) => one.id.startsWith('rock:'));
    await page.waitForTimeout(1500);
    for (let i = 0; i < 40 && !(await loose()); i++) await stroke(page, 900);
    expect(await loose()).toBe(true);
    await shot(page, '7-bog');
  });
  expect(errors).toEqual([]);
});

/**
 * The first parcel comes after the first smelt, which is another track's. So a save is made, and the smelt and a wedge the
 * player would have forged since are written into it; everything after that is played.
 */
async function laterSave(page: Page, phosphorus: number) {
  await page.evaluate(() => document.exitPointerLock());
  await expect.poll(() => page.evaluate((p) => new Promise<boolean>((resolve) => {
    const opening = indexedDB.open('ember-and-vein');
    opening.onsuccess = () => {
      const db = opening.result;
      const store = db.transaction('saves', 'readwrite').objectStore('saves');
      const get = store.get('journey');
      get.onsuccess = () => {
        const save = get.result;
        if (!save) { db.close(); return resolve(false); }
        save.parts.journey.data.known.seen.smelted = 1;
        const bar = save.parts.items.data.items.find((item: { name?: string }) => item.name === 'Bar');
        bar.name = 'Wedge';
        bar.piece.composition = { c: 0.08, s: 0.01, p, slag: 1.5 };
        const { ds, section } = bar.piece.shape as { ds: Float32Array; section: Float32Array };
        let was = 0, is = 0;
        const area = (i: number) => {
          let a = 0;
          for (let j = 0; j < 16; j++) {
            const k = (i * 16 + j) * 2, n = (i * 16 + ((j + 1) % 16)) * 2;
            a += (section[k]! * section[n + 1]! - section[n]! * section[k + 1]!) / 2;
          }
          return a * ds[i]!;
        };
        for (let i = 0; i < ds.length; i++) was += area(i);
        // Half the length, and an even taper from the head to 4 mm.
        for (let i = 0; i < ds.length; i++) {
          ds[i]! /= 2;
          for (let j = 0; j < 16; j++) section[(i * 16 + j) * 2 + 1]! *= 0.92 - 0.75 * (i / ds.length);
        }
        for (let i = 0; i < ds.length; i++) is += area(i);
        save.parts.items.data.out.forge = (save.parts.items.data.out.forge ?? 0) + (was - is) * 7850;
        store.put(save, 'journey').onsuccess = () => { db.close(); resolve(true); };
      };
    };
  }), phosphorus)).toBe(true);
  await page.reload();
  await enter(page);
}

for (const { phosphorus, tried, stage } of [{ phosphorus: 0.28, tried: 'snapped', stage: 'open' }, { phosphorus: 0.03, tried: 'held', stage: 'done' }]) {
  test(`a trial at the gate: the wedge with ${phosphorus} % phosphorus ${tried}`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto('/?mode=journey');
    await enter(page);
    await laterSave(page, phosphorus);
    await use(page, 'cot');
    await expect.poll(async () => (await state(page)).commissions.alden!.stage).toBe('come');
    await expect.poll(() => ev(page, 'standAtFixture', 'gate')).toBe(true);
    await page.waitForTimeout(1200);
    await shot(page, '1-parcel');
    await use(page, 'gate');
    await expect(page.getByText('cold morning')).toBeVisible();
    await page.waitForTimeout(1200);
    await shot(page, '2-alden');
    await press(page, 'Tab');
    await expect.poll(async () => (await state(page)).ledger).toBeNull();

    const wedge = (await ev(page, 'items')).find((item) => item.name === 'Wedge')!;
    await use(page, `item:${wedge.id}`);
    await expect.poll(async () => (await state(page)).hands?.id).toBe(wedge.id);
    await use(page, 'gate');
    await expect.poll(async () => (await state(page)).work).toBe('trial');
    await page.waitForTimeout(1500);
    await shot(page, '3-trial');
    const over = page.getByText('E — step back');
    for (let i = 0; i < 40 && !(await over.isVisible()); i++) await stroke(page);
    await expect(over).toBeVisible();
    await page.waitForTimeout(1200);
    await shot(page, '4-over');
    await press(page, 'e');
    await expect.poll(async () => (await state(page)).commissions.alden).toMatchObject({ stage });
    expect((await state(page)).commissions.alden!.tries[0]).toContain(tried);
    await press(page, 'Tab');
    await expect.poll(async () => (await state(page)).ledger?.entry).toBe('alden');
    await page.waitForTimeout(1200);
    await shot(page, '5-answer');
    expect(errors).toEqual([]);
  });
}

/** Holds W and steers for the point, as a player would. */
async function walkTo(page: Page, x: number, z: number) {
  await page.keyboard.down('w');
  try {
    await expect.poll(async () => {
      const { pose } = await state(page);
      const [dx, dz] = [x - pose.x, z - pose.z];
      await ev(page, 'put', { yaw: Math.atan2(-dx, -dz), pitch: 0 });
      return Math.hypot(dx, dz);
    }, { intervals: [30], timeout: 30_000, message: `walking to ${x}, ${z}` }).toBeLessThan(0.35);
  } finally {
    await page.keyboard.up('w');
  }
}
/** Out of the world, and into the other game by its button on the title card. */
async function changeTo(page: Page, name: 'Free forge' | 'Journey') {
  await page.evaluate(() => document.exitPointerLock());
  await page.getByRole('button', { name }).click();
  await page.waitForURL(name === 'Journey' ? /mode=journey/ : /mode=forge/);
  await expect(page.getByRole('button', { name })).toHaveAttribute('aria-pressed', 'true');
  await page.waitForFunction(() => '__ev' in window);
}

test('Free forge and a Journey are left and come back to, each as it was', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/?mode=journey');
  await enter(page);
  const lamp = (await ev(page, 'items')).find((item) => (item as { thing?: string }).thing === 'lamp')!;
  await use(page, `item:${lamp.id}`);
  await use(page, `item:${(await pick(page)).id}`);
  for (const [x, z] of [[1.4, 1.8], [1.4, 3.8], [8, 7], [12.4, 7], [15, 5.3], [19.4, 5.2]] as const) await walkTo(page, x, z);
  await ev(page, 'put', { yaw: -Math.PI / 2, pitch: -0.2 });
  await expect.poll(async () => (await state(page)).digging).toBeTruthy();
  const newPick = await pick(page), newM = await pointM(page);
  for (let i = 0; i < 6; i++) await stroke(page, 900);
  await shot(page, '1-mine');
  const there = await state(page);
  expect(there).toMatchObject({ place: 'mine', lamp: { carried: true, lit: true }, hands: { id: newPick.id } });

  await changeTo(page, 'Free forge');
  await takeMouse(page);
  await station(page, 'rack');
  await press(page, 'e');
  await expect.poll(async () => (await state(page)).location).toBe('held');
  await page.waitForTimeout(1500);

  await changeTo(page, 'Journey');
  await enter(page);
  const back = await state(page);
  expect(back).toMatchObject({ place: 'mine', lamp: there.lamp, hands: { id: newPick.id } });
  expect(back.pose.x).toBeCloseTo(there.pose.x, 2);
  expect(back.atH).toBeCloseTo(there.atH, 1);
  expect((await pick(page)).handle!.loose01, 'six blows on the handle').toBeGreaterThan(newPick.handle!.loose01 + 0.005);
  expect(await pointM(page), 'and on the point').toBeGreaterThan(newM);
  await stroke(page, 900);
  await shot(page, '2-back');

  await changeTo(page, 'Free forge');
  expect((await state(page)).location, 'the bar from the rack is still in the tongs').toBe('held');
  expect(errors).toEqual([]);
});
