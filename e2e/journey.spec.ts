/** A Journey in the browser: chosen on the title card, walked from the anvil to the rock face, dug in, and reloaded. */
import { expect, test, watchErrors, type Page } from './fixtures';

interface State {
  place: 'smithy' | 'mine';
  pose: { x: number; y: number; z: number; yaw: number; pitch: number };
  hands: { id: number; kind: string; stuff?: string; massKg?: number } | null;
  atH: number;
  aimed: string | null;
  live: number | null;
  location: string;
  rockReady: boolean;
  saves: boolean;
  happened: string[];
}
interface Item { id: number; kind: string; name?: string; stuff?: string; massKg?: number; where: { at: string } }
interface Hook {
  state(): State;
  put(at: Partial<State['pose']>): void;
  standAt(id: string): boolean;
  standAtFixture(id: string): boolean;
  fixtures(): { id: string; prompt: string | null }[];
  items(): Item[];
  enter(): void;
  leave(): void;
}
const ev = <K extends keyof Hook>(page: Page, call: K, ...args: Parameters<Hook[K]>) =>
  page.evaluate(([name, given]) => {
    const hook = (window as unknown as { __ev: Record<string, (...a: unknown[]) => unknown> }).__ev;
    return hook[name as string]!(...(given as unknown[]));
  }, [call, args] as const) as Promise<ReturnType<Hook[K]>>;
const state = (page: Page) => ev(page, 'state');

/** Enters once the game, both workers and the hill are there. */
async function enter(page: Page) {
  await page.waitForFunction(() => '__ev' in window);
  await ev(page, 'enter');
  await expect.poll(async () => (await state(page)).rockReady).toBe(true);
}

/** Holds W and steers for the point, as a player would. */
async function walkTo(page: Page, x: number, z: number) {
  await page.keyboard.down('w');
  try {
    await expect.poll(async () => {
      const { pose } = await state(page);
      const [dx, dz] = [x - pose.x, z - pose.z];
      await ev(page, 'put', { yaw: Math.atan2(-dx, -dz) });
      return Math.hypot(dx, dz);
    }, { intervals: [30], timeout: 30_000, message: `walking to ${x}, ${z}` }).toBeLessThan(0.35);
  } finally {
    await page.keyboard.up('w');
  }
}
async function use(page: Page, fixture: string) {
  await expect.poll(() => ev(page, 'standAtFixture', fixture), { message: `standing before ${fixture}` }).toBe(true);
  await expect.poll(async () => (await state(page)).aimed).toBe(fixture);
  await page.keyboard.press('e', { delay: 60 });
}

test('a Journey: from the title card to the rock face, a lump of ore, and back after a reload', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/');
  // The first page of a run waits for the dev server to translate the whole game: 7 s where 4 s is usual, on a busy machine.
  await expect(page.getByRole('button', { name: 'Free forge' })).toHaveAttribute('aria-pressed', 'true', { timeout: 60_000 });
  await page.getByRole('button', { name: 'Journey' }).click();
  await page.waitForURL(/mode=journey/);
  await expect(page.getByRole('button', { name: 'Journey' })).toHaveAttribute('aria-pressed', 'true');
  await enter(page);
  expect(await state(page)).toMatchObject({ place: 'smithy', live: null, hands: null, saves: true });
  await page.screenshot({ path: test.info().outputPath('1-smithy.png') });

  await test.step('out of the door, across the yard and round the bend', async () => {
    for (const [x, z] of [[1.4, 1.8], [1.4, 3.8]] as const) await walkTo(page, x, z);
    await ev(page, 'put', { yaw: -1.9, pitch: 0 });
    await page.waitForTimeout(300);
    await page.screenshot({ path: test.info().outputPath('2-yard.png') });
    for (const [x, z] of [[8, 7], [12.4, 7]] as const) await walkTo(page, x, z);
    await page.screenshot({ path: test.info().outputPath('3-adit.png') });
    await walkTo(page, 15, 5.3);
    expect((await state(page)).place).toBe('mine');
    await walkTo(page, 19, 5.2);
    await page.screenshot({ path: test.info().outputPath('4-face.png') });
    await walkTo(page, 15, 5.2);
    await walkTo(page, 12.4, 7);
    expect((await state(page)).place).toBe('smithy');
  });

  let kg = 0;
  await test.step('the pick from the smithy, and ore from the bog', async () => {
    for (const [x, z] of [[8, 7], [1.4, 3.8], [1.4, 1.8]] as const) await walkTo(page, x, z);
    const pick = (await ev(page, 'items')).find((item) => item.name === 'Pick')!;
    await use(page, `item:${pick.id}`);
    await expect.poll(async () => (await state(page)).hands?.id).toBe(pick.id);
    for (const [x, z] of [[1.4, 1.8], [1.4, 3.8], [5.5, 9.2], [5.5, 11]] as const) await walkTo(page, x, z);
    await ev(page, 'put', { yaw: Math.PI, pitch: -1 });
    await page.waitForTimeout(200);
    await page.screenshot({ path: test.info().outputPath('5-bog.png') });
    const loose = async () => (await ev(page, 'fixtures')).find((one) => one.id.startsWith('rock:'))?.id;
    for (let i = 0; i < 10 && !(await loose()); i++) {
      await page.mouse.down();
      await page.waitForTimeout(900);
      await page.mouse.up();
      await page.waitForTimeout(300);
    }
    const lump = await loose();
    expect(lump).toBeDefined();
    await ev(page, 'put', { yaw: 0, pitch: -0.4 });
    await expect.poll(async () => (await state(page)).aimed).toBeNull();
    await page.keyboard.press('e', { delay: 60 });
    await expect.poll(async () => (await state(page)).hands).toBeNull();
    await use(page, lump!);
    await expect.poll(async () => (await state(page)).hands?.kind).toBe('heap');
    kg = (await state(page)).hands!.massKg!;
    // One swing's worth of peat, which is light, off a point as blunt as a finger, and less of it where the machine is too
    // busy to hold the button long.
    expect(kg).toBeGreaterThan(0.2);
    await page.screenshot({ path: test.info().outputPath('6-ore.png') });
  });

  await test.step('everything is there after a reload', async () => {
    const before = { state: await state(page), items: await ev(page, 'items') };
    await ev(page, 'leave');
    // The save is written once both workers have answered.
    await expect.poll(() => page.evaluate(() => new Promise<string | null>((resolve) => {
      const open = indexedDB.open('ember-and-vein');
      open.onsuccess = () => {
        const get = open.result.transaction('saves', 'readonly').objectStore('saves').get('journey');
        get.onsuccess = () => {
          open.result.close();
          resolve((get.result as { parts: { items: { data: unknown } } } | undefined) ? JSON.stringify(get.result.stance) : null);
        };
      };
    }))).toContain(`"x":${before.state.pose.x}`);
    await page.reload();
    await enter(page);
    const after = await state(page);
    expect(after.hands).toMatchObject({ kind: 'heap', massKg: kg });
    expect(after.pose.x).toBeCloseTo(before.state.pose.x, 3);
    expect((await ev(page, 'items')).length).toBe(before.items.length);
    expect(after.atH).toBeGreaterThanOrEqual(before.state.atH - 0.01);
  });
  expect(errors).toEqual([]);
});
