/** A Journey's anvil in the browser, worked with keys and the mouse: what the `anvil-*` scenarios share. */
import { expect, test, type Page } from './fixtures';

export interface State {
  location: string; station: string; live: number | null; lit: boolean; work: string | null; hands: { id: number } | null; aimed: string | null; target: string | null;
  aimM: number; tool: string; across: boolean; kerfM: number; rockReady: boolean; happened: string[]; maxK: number;
}
interface Piece { shape: { bend?: Record<string, number>; ds: Record<string, number> }; eyes?: { depth01: number; widthM: number; lengthM: number }[] }
export interface Item { id: number; kind: string; name?: string; stuff?: string; where: { at: string }; piece?: Piece; record?: { blows: number; heats: number } }
export const call = <T>(page: Page, name: string, ...args: unknown[]) => page.evaluate(([fn, given]) => {
  const hook = (window as unknown as { __ev: Record<string, (...a: unknown[]) => unknown> }).__ev;
  return hook[fn as string]!(...(given as unknown[]));
}, [name, args] as const) as Promise<T>;
export const state = (page: Page) => call<State>(page, 'state');
export const items = (page: Page) => call<Item[]>(page, 'items');
/** What the advice line and the remark line say. */
export const words = (page: Page) => page.evaluate(() => document.body.innerText);

export const press = (page: Page, key: string) => page.keyboard.press(key, { delay: 60 });
export async function use(page: Page, station: string) {
  await expect.poll(() => call<boolean>(page, 'standAt', station), { message: `standing before the ${station}` }).toBe(true);
  await expect.poll(async () => (await state(page)).target).toBe(station);
  await press(page, 'e');
}
export const hottest = async (page: Page) => (await state(page)).maxK;
export async function strike(page: Page) {
  await page.mouse.down();
  await page.waitForTimeout(780);
  await page.mouse.up();
  await page.waitForTimeout(330);
}

/** The ruin's hearth, with its short chimney, brings a bar to an orange heat and no further. */
export const HOT_K = 1250;

/** Into the coals and the bellows until it is `toK` hot, and back onto the anvil. */
export async function heat(page: Page, toK: number) {
  if ((await state(page)).location === 'anvil') await press(page, 'e');
  if ((await state(page)).location !== 'hearth') {
    await expect.poll(async () => (await state(page)).location).toBe('held');
    await use(page, 'hearth');
  }
  await expect.poll(async () => (await state(page)).location).toBe('hearth');
  await call(page, 'standAt', 'bellows');
  for (let k = 0; k < 90 && (await hottest(page)) < toK; k++) {
    await page.mouse.down();
    await page.waitForTimeout(120);
    await page.mouse.up();
    await page.waitForTimeout(880);
  }
  expect(await hottest(page)).toBeGreaterThan(toK - 1);
  await use(page, 'hearth');
  await expect.poll(async () => (await state(page)).location).toBe('held');
  await use(page, 'anvil');
  await expect.poll(async () => (await state(page)).location).toBe('anvil');
}
export async function tool(page: Page, name: string) {
  for (let k = 0; k < 4 && (await state(page)).tool !== name; k++) {
    await press(page, 't');
    await page.waitForTimeout(100);
  }
  expect((await state(page)).tool).toBe(name);
}
/** Slides the bar until the spot under the tool is `atM` from the tang. */
export async function slideTo(page: Page, atM: number) {
  for (let k = 0; k < 60; k++) {
    const off = (await state(page)).aimM - atM;
    if (Math.abs(off) < 0.004) return;
    await page.keyboard.press(off > 0 ? 'd' : 'a', { delay: Math.min(300, Math.max(20, Math.abs(off) * 3000)) });
  }
  throw new Error('It never came over the tool');
}
/** What the player sees now: a small picture, unless there is a GPU. */
export const shot = (page: Page, name: string) => page.screenshot({ path: test.info().outputPath(`${name}.png`) });

/** Into a new Journey: the fallen hood off the hearth, and a bar from its rack from there to a lit fire and hot onto the anvil. */
export async function begin(page: Page): Promise<Item> {
  await page.goto('/?mode=journey');
  await page.waitForFunction(() => '__ev' in window);
  await call(page, 'enter');
  await expect.poll(async () => (await state(page)).rockReady).toBe(true);
  await expect.poll(() => call<boolean>(page, 'standAtFixture', 'site:clearHearth')).toBe(true);
  await expect.poll(async () => (await state(page)).aimed).toBe('site:clearHearth');
  await press(page, 'e');
  await expect.poll(async () => (await state(page)).work).toBe('build');
  for (let k = 0; k < 12 && (await state(page)).work; k++) await strike(page);
  expect((await state(page)).work).toBeNull();
  const bar = (await items(page)).find((item) => item.name === 'Bar')!;
  await expect.poll(() => call<boolean>(page, 'standAtFixture', `item:${bar.id}`)).toBe(true);
  // `standAtFixture` aims by itself. Until the next frame the target is still the hearth, and `E` would light it.
  await expect.poll(async () => (({ aimed, target }) => ({ aimed, target }))(await state(page))).toEqual({ aimed: `item:${bar.id}`, target: null });
  await press(page, 'e');
  await expect.poll(async () => (await state(page)).hands?.id).toBe(bar.id);
  // Flint first: at a cold hearth the bar waits in the hand.
  if (!(await state(page)).lit) await use(page, 'hearth');
  await expect.poll(async () => (await state(page)).lit).toBe(true);
  await use(page, 'hearth');
  await expect.poll(async () => (await state(page)).live).toBe(bar.id);
  await heat(page, HOT_K);
  return bar;
}

/** Out of the tongs, onto the floor where nothing is in the way, and the item as it is then. */
export async function layDown(page: Page, id: number): Promise<Item> {
  await press(page, 'e');
  await expect.poll(async () => (await state(page)).location).toBe('held');
  await call(page, 'put', { x: 1.2, z: 0.6, yaw: 0, pitch: -0.5 });
  await expect.poll(async () => (await state(page)).target).toBeNull();
  await press(page, 'e');
  await expect.poll(async () => (await state(page)).live).toBeNull();
  return (await items(page)).find((item) => item.id === id)!;
}
