/** The workshop in the browser: one course of the hearth, a load moved by barrow and racked, and the light after a rest. */
import { expect, test, watchErrors, type Page } from './fixtures';

interface Item { id: number; kind: string; name?: string; stuff?: string; massKg?: number; where: { at: string; holder?: string } }
interface State {
  pose: { x: number; z: number };
  hands: Item | null;
  aimed: string | null;
  target: string | null;
  work: string | null;
  rockReady: boolean;
  saves: boolean;
  atH: number;
  workshop: { sites: { build: string; steps: number }[]; barrow: { x: number; z: number } | null; chimneyM: number; sun: { power: number; colour: string } };
}
const ev = <T>(page: Page, call: string, ...args: unknown[]) => page.evaluate(([name, given]) =>
  (window as unknown as { __ev: Record<string, (...a: unknown[]) => unknown> }).__ev[name as string]!(...(given as unknown[])), [call, args] as const) as Promise<T>;
const state = (page: Page) => ev<State>(page, 'state');
const items = (page: Page) => ev<Item[]>(page, 'items');

async function enter(page: Page) {
  await page.waitForFunction(() => '__ev' in window);
  await ev(page, 'enter');
  await expect.poll(async () => (await state(page)).rockReady).toBe(true);
}
async function walkTo(page: Page, x: number, z: number) {
  await page.keyboard.down('w');
  try {
    await expect.poll(async () => {
      const { pose } = await state(page);
      await ev(page, 'put', { yaw: Math.atan2(-(x - pose.x), -(z - pose.z)) });
      return Math.hypot(x - pose.x, z - pose.z);
    }, { intervals: [30], timeout: 30_000, message: `walking to ${x}, ${z}` }).toBeLessThan(0.3);
  } finally {
    await page.keyboard.up('w');
  }
}
async function use(page: Page, fixture: string) {
  await expect.poll(() => ev(page, 'standAtFixture', fixture), { message: `standing before ${fixture}` }).toBe(true);
  // The hook moves the eye at once; whose key `E` is, the next frame decides.
  await expect.poll(async () => { const { aimed, target } = await state(page); return { aimed, target }; }).toEqual({ aimed: fixture, target: null });
  await page.keyboard.press('e', { delay: 60 });
}
/** Strokes until the work lets go of the hands. */
async function work(page: Page, most: number) {
  await expect.poll(async () => (await state(page)).work).toBe('build');
  for (let i = 0; i < most && (await state(page)).work; i++) {
    await page.mouse.down();
    await page.waitForTimeout(480);
    await page.mouse.up();
    await page.waitForTimeout(120);
  }
  await expect.poll(async () => (await state(page)).work).toBeNull();
}

/**
 * Building stone, mortar and a barrow come from days of work in other parts of the game. They are laid into a save of a
 * new Journey, at dusk, and the game opens that as it would any other.
 */
async function prepare(page: Page) {
  await page.goto('/?mode=journey');
  await enter(page);
  // At least one frame in the world: who never was in it has nothing to save.
  const from = (await state(page)).atH;
  await expect.poll(async () => (await state(page)).atH).toBeGreaterThan(from);
  await ev(page, 'leave');
  const record = () => page.evaluate(() => new Promise<boolean>((resolve) => {
    const open = indexedDB.open('ember-and-vein');
    open.onsuccess = () => {
      const get = open.result.transaction('saves', 'readonly').objectStore('saves').get('journey');
      get.onsuccess = () => (open.result.close(), resolve(!!get.result));
    };
  }));
  await expect.poll(record).toBe(true);
  // Away from the Journey, whose last save must not land on top of this one.
  await page.goto('/?mode=forge');
  await page.waitForFunction(() => '__ev' in window);
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open('ember-and-vein');
    open.onsuccess = () => {
      const saves = open.result.transaction('saves', 'readwrite').objectStore('saves');
      const get = saves.get('journey');
      get.onsuccess = () => {
        const journey = get.result;
        const stock = journey.parts.items.data, shop = journey.parts.building.data;
        const floor = (x: number, z: number) => ({ at: 'floor', place: 'smithy', pose: { x, y: 0, z, yaw: 0 } });
        for (const [stuff, massKg, x, z] of [['buildingStone', 51, -1.9, -0.5], ['fieldstone', 20, -1.2, 0.3], ['mortar', 10, 0.2, -0.9]] as const) {
          stock.items.push({ id: stock.nextId++, kind: 'heap', stuff, massKg, where: floor(x, z) });
          stock.in.gift = (stock.in.gift ?? 0) + massKg;
        }
        // One of the two bars was left out in the yard.
        stock.items.find((item: { name?: string }) => item.name === 'Bar').where = floor(2.6, 5.4);
        shop.sites.push({
          id: 'barrow', build: 'barrow', at: { x: -0.1, y: 0, z: 9.5, yaw: -Math.PI / 2 }, acts: 2, shrinksH: null,
          steps: [{ used: [], wetH: 0, cracked: false }, { used: [], wetH: 0, cracked: false }],
        });
        shop.barrow = { place: 'smithy', x: 2, y: 0, z: 6.4, yaw: 0.2 };
        Object.assign(journey, { atH: 19, rockAtH: 19 });
        Object.assign(shop, { atH: 19, driedAtH: 19 });
        const put = saves.put(journey, 'journey');
        put.onsuccess = () => (open.result.close(), resolve());
        put.onerror = () => reject(put.error);
      };
    };
  }));
  await page.goto('/?mode=journey');
  await enter(page);
  expect(await state(page)).toMatchObject({ saves: true });
}

test('the workshop: a course of the hearth, a load by barrow and rack, and the morning after', async ({ page }) => {
  const errors = watchErrors(page);
  await prepare(page);
  const shot = (name: string) => page.screenshot({ path: test.info().outputPath(`${name}.png`) });
  const dusk = (await state(page)).workshop.sun;
  await shot('1-ruin-at-dusk');

  await test.step('a bar and an armful of charcoal go into the barrow, and through the door', async () => {
    const bar = (await items(page)).find((item) => item.name === 'Bar' && item.where.at === 'floor')!;
    await use(page, `item:${bar.id}`);
    await expect.poll(async () => (await state(page)).hands?.id).toBe(bar.id);
    await use(page, 'barrow:tray');
    await expect.poll(async () => (await items(page)).find((item) => item.id === bar.id)!.where.at).toBe('barrow');
    const charcoal = (await items(page)).find((item) => item.stuff === 'charcoal')!;
    await use(page, `item:${charcoal.id}`);
    await expect.poll(async () => (await state(page)).hands?.stuff).toBe('charcoal');
    await use(page, 'barrow:tray');
    await expect.poll(async () => (await state(page)).hands).toBeNull();
    await use(page, 'barrow');
    await expect.poll(async () => (await state(page)).work).toBe('barrow');
    await walkTo(page, 2.2, 6.6);
    await walkTo(page, 1.4, 4.4);
    await shot('2-barrow');
    await walkTo(page, 1.4, 1.7);
    await page.keyboard.press('e', { delay: 60 });
    await expect.poll(async () => (await state(page)).work).toBeNull();
    expect((await state(page)).workshop.barrow!.z).toBeLessThan(1.2);
    await use(page, `item:${bar.id}`);
    await use(page, 'holder:rack');
    await expect.poll(async () => (await items(page)).find((item) => item.id === bar.id)!.where).toMatchObject({ at: 'holder', holder: 'rack' });
  });

  await test.step('the fallen stones come off the hearth, and one course goes up', async () => {
    await use(page, 'site:clearHearth');
    await work(page, 8);
    expect((await items(page)).map((item) => (item as { thing?: string }).thing)).toEqual(expect.arrayContaining(['oilPot', 'temperPlate']));
    await use(page, 'site:chimney30');
    await work(page, 6);
    expect((await state(page)).workshop.chimneyM).toBe(1.2);
    expect((await items(page)).some((item) => item.stuff === 'buildingStone')).toBe(false);
    await ev(page, 'put', { x: -0.9, z: 0.4, yaw: 0, pitch: 0.05 });
    await page.waitForTimeout(1500);
    await shot('3-first-course');
  });

  await test.step('the light is another one after a rest', async () => {
    await use(page, 'cot');
    await expect.poll(async () => (await state(page)).atH).toBeGreaterThan(29.9);
    await expect.poll(async () => (await state(page)).workshop.sun.colour).not.toBe(dusk.colour);
    expect((await state(page)).workshop.sun.power).toBeGreaterThan(dusk.power);
    await ev(page, 'put', { x: 1.4, z: 1.9, yaw: 0.75, pitch: -0.05 });
    await page.waitForTimeout(1500);
    await shot('4-morning');
  });

  await test.step('it is all there after a reload', async () => {
    const before = await state(page);
    await ev(page, 'leave');
    await page.waitForTimeout(1500);
    await page.reload();
    await enter(page);
    expect((await state(page)).workshop).toMatchObject({ sites: before.workshop.sites, chimneyM: 1.2 });
  });
  expect(errors).toEqual([]);
});
