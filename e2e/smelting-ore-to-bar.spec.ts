/**
 * The smelter's scenario in the browser, with real input: a dried furnace charged and tapped, the bloom beaten to bars on
 * the stump, and one of them laid on the anvil. The works stand where the workshop will build them, through its contract,
 * and what a day of digging and dressing gives lies beside them. Neither is in the game: the test wraps two modules as
 * the dev server sends them.
 */
import { DRESSED, PLACES } from '../tests/helpers/smeltingYard';
import { expect, test, watchErrors, type Page } from './fixtures';

interface Item { id: number; kind: string; name?: string; stuff?: string; massKg?: number; piece?: { origin?: { smelt?: number }; composition?: { slag: number } }; where: { at: string } }
interface Shaft { lit: boolean; wet01: number; cracked01: number; tempK: number[]; slag: { kg: number }; cells: Record<'coal' | 'oxide' | 'iron', number[]>; ore: { kg: number } | null }
interface State {
  pose: { x: number; z: number };
  hands: Item | null; aimed: string | null; target: string | null; drawCalls: number; triangles: number; work: string | null; live: number | null; location: string; rockReady: boolean; happened: string[];
  smelting: { shafts: Record<string, Shaft>; clamps: Record<string, { phase: string }>; lumps: { id: number; nowK: number; solid01: number; detail: { drawn01: number } | null }[] };
}
type Call = 'state' | 'put' | 'standAt' | 'standAtFixture' | 'items' | 'enter' | 'fixtures';
const ev = <T,>(page: Page, call: Call, ...args: unknown[]) => page.evaluate(([name, given]) => {
  const hook = (window as unknown as { __ev: Record<string, (...a: unknown[]) => unknown> }).__ev;
  return hook[name as string]!(...(given as unknown[]));
}, [call, args] as const) as Promise<T>;
const state = (page: Page) => ev<State>(page, 'state');
const items = (page: Page) => ev<Item[]>(page, 'items');

/** Gives a module's function another body, which may call the real one as `real`. */
async function wrap(page: Page, path: string, name: string, body: string) {
  await page.route(`**${path}*`, async (route) => {
    const response = await route.fetch();
    const source = await response.text();
    expect(source).toContain(`export function ${name}(`);
    await route.fulfill({ response, body: `${source.replace(`export function ${name}(`, 'function real(')}\nexport function ${name}(...given) { ${body} }` });
  });
}
async function standTheWorks(page: Page) {
  await wrap(page, '/src/core/building/index.ts', 'createBuilding', `
    const area = real(...given);
    let units = Object.entries(${JSON.stringify(PLACES)}).map(([id, [x, z, yaw]]) => ({
      id, kind: id, place: 'smithy', pose: { x, y: 0, z, yaw }, spent() { units = units.filter((unit) => unit.id !== id); },
    }));
    let last = null;
    return { ...area, provides() {
      const of = area.provides();
      if (last?.of !== of || last.units !== units) last = { of, units, sum: { ...of, units } };
      return last.sum;
    } };`);
  const [x, z] = PLACES.bloomery;
  await wrap(page, '/src/core/journey/start.ts', 'startingItems', `
    const lies = (stuff, massKg, x, z, more) => ({ from: 'gift', item: { kind: 'heap', stuff, massKg, ...more, where: { at: 'floor', place: 'smithy', pose: { x, y: 0, z, yaw: 0 } } } });
    return [...real(...given), lies('hematite', 9, ${x - 0.95}, ${z - 1.25}, { ore: ${JSON.stringify(DRESSED)} }), lies('charcoal', 60, ${x - 1.25}, ${z - 0.25})];`);
}

async function walkTo(page: Page, x: number, z: number) {
  await page.keyboard.down('w');
  try {
    await expect.poll(async () => {
      const { pose } = await state(page);
      await ev(page, 'put', { yaw: Math.atan2(-(x - pose.x), -(z - pose.z)) });
      return Math.hypot(x - pose.x, z - pose.z);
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
const shot = (page: Page, name: string) => page.screenshot({ path: test.info().outputPath(`${name}.png`) });
const sum = (list: readonly number[]) => list.reduce((a, b) => a + b, 0);

test('ore to bar: the furnace is dried, charged, tapped and broken open, and the bloom becomes bars for the anvil', async ({ page }) => {
  test.setTimeout(15 * 60_000);
  const errors = watchErrors(page);
  await standTheWorks(page);
  await page.goto('/?mode=journey');
  await page.waitForFunction(() => '__ev' in window);
  await ev(page, 'enter');
  await expect.poll(async () => (await state(page)).rockReady).toBe(true);

  const shaft = async () => (await state(page)).smelting.shafts.bloomery;
  const stroke = async (restMs = 650) => {
    await page.mouse.down();
    await page.waitForTimeout(350);
    await page.mouse.up();
    await page.waitForTimeout(restMs);
  };

  await test.step('a clamp is lit on the way', async () => {
    for (const [x, z] of [[1.4, 1.8], [1.4, 3.8]] as const) await walkTo(page, x, z);
    await use(page, 'smelt:clamp');
    await expect.poll(async () => (await state(page)).smelting.clamps.clamp?.phase).toBe('burning');
    await page.waitForTimeout(3000);
    await ev(page, 'put', { x: 2.4, z: 5.2, yaw: Math.atan2(3.4, -5.5), pitch: -0.12 });
    await page.waitForTimeout(1500);
    await shot(page, '1-yard');
    const { drawCalls, triangles } = await state(page);
    console.log(`the yard with every work in it: ${drawCalls} draw calls, ${triangles} triangles`);
    // docs/07 §11. The smithy alone uses all 380 000 triangles from here, so what the works add is held down in
    // tests/smelting-signs.test.ts.
    expect(drawCalls).toBeLessThan(220);
  });

  await test.step('a small fire dries the clay', async () => {
    await use(page, 'smelt:bloomery');
    await expect.poll(async () => (await state(page)).work).toBe('furnace');
    for (let i = 0; i < 2; i++) await page.mouse.click(800, 450, { button: 'right', delay: 60 });
    await expect.poll(async () => sum((await shaft())?.cells.coal ?? [])).toBeGreaterThan(3.5);
    await page.keyboard.press('f', { delay: 60 });
    await expect.poll(async () => (await shaft())?.lit).toBe(true);
    await expect.poll(async () => {
      await stroke(2600);
      const now = (await shaft())!;
      if (now.cells.coal[0]! < 0.8) await page.mouse.click(800, 450, { button: 'right', delay: 60 });
      return now.wet01;
    }, { intervals: [10], timeout: 120_000 }).toBeLessThan(0.2);
    expect((await shaft())!.cracked01).toBe(0);
  });

  await test.step('charcoal and ore in turns, under a steady blast, and the slag tapped when it gurgles', async () => {
    let turn = 0, seen = false;
    const ore = async () => (await items(page)).filter((item) => item.stuff === 'hematite').reduce((kg, item) => kg + item.massKg!, 0);
    await expect.poll(async () => {
      await stroke();
      const now = (await shaft())!;
      const room = sum(now.cells.coal) < 17;
      if (now.slag.kg > 3) await page.keyboard.press('f', { delay: 60 });
      if (now.tempK[0]! > 1400 && !seen) {
        seen = true;
        await shot(page, '2-furnace');
      }
      const left = await ore();
      if (room && left > 0) {
        if (now.tempK[0]! > 1350 && turn++ % 2 === 0) await page.keyboard.press('r', { delay: 60 });
        else await page.mouse.click(800, 450, { button: 'right', delay: 60 });
      }
      return left > 0 ? 99 : sum(now.cells.oxide) + sum(now.cells.iron);
    }, { intervals: [10], timeout: 8 * 60_000 }).toBeLessThan(0.4);
    expect((await state(page)).happened).not.toContain('smelted');
    await expect.poll(async () => (await shaft())!.slag.kg, { timeout: 60_000 }).toBeGreaterThan(0.6);
    await page.keyboard.press('f', { delay: 60 });
    await page.waitForTimeout(1600);
    await shot(page, '3-tapped');
    await page.keyboard.down('g');
    await expect.poll(async () => (await state(page)).hands?.kind).toBe('bloom');
    await page.keyboard.up('g');
    expect((await state(page)).happened).toContain('smelted');
  });

  await test.step('the bloom, tapped shut and beaten out on the stump', async () => {
    for (const [x, z] of [[1.4, 5], [1.4, 3.6], [1.4, 1.9]] as const) await walkTo(page, x, z);
    await use(page, 'smelt:stump');
    await expect.poll(async () => (await state(page)).work).toBe('stump');
    // One picture a second is drawn without a GPU, and the eye glides.
    await page.waitForTimeout(1500);
    await shot(page, '4-bloom');
    let blows = 0;
    await expect.poll(async () => {
      const lump = (await state(page)).smelting.lumps[0]!;
      if (lump.detail?.drawn01 === 1) return true;
      await page.mouse.down();
      await page.waitForTimeout(lump.solid01 < 0.6 ? 120 : lump.solid01 < 0.75 ? 220 : 420);
      await page.mouse.up();
      await page.waitForTimeout(250);
      if (++blows % 3 === 0) await page.mouse.click(800, 450, { button: 'right', delay: 60 });
      return false;
    }, { intervals: [10], timeout: 120_000 }).toBe(true);
    await shot(page, '5-long');
    await page.keyboard.press('g', { delay: 60 });
  });

  await test.step('a bar of it lies on the anvil', async () => {
    const bars = async () => (await items(page)).filter((item) => item.kind === 'piece' && item.piece?.origin?.smelt === 1);
    await expect.poll(async () => (await bars()).length).toBeGreaterThan(0);
    const bar = (await bars())[0]!;
    expect(bar.piece!.composition!.slag).toBeGreaterThan(3);
    await use(page, `item:${bar.id}`);
    await expect.poll(async () => { const now = await state(page); return now.live ?? now.hands?.id; }).toBe(bar.id);
    await expect.poll(() => ev(page, 'standAt', 'anvil')).toBe(true);
    await expect.poll(async () => (await state(page)).target).toBe('anvil');
    await page.keyboard.press('e', { delay: 60 });
    await expect.poll(async () => (await state(page)).location).toBe('anvil');
    expect((await state(page)).live).toBe(bar.id);
    await page.waitForTimeout(1500);
    await shot(page, '6-anvil');
  });
  expect(errors).toEqual([]);
});
