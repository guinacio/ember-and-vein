/** The real hill in the browser: sounded, worked with the pick and the bar until a block comes out of the old face. */
import { expect, test, watchErrors, type Page } from './fixtures';
import { changeSave } from './journey-save';

interface State { place: string; pose: { x: number; y: number; z: number }; hands: { id: number } | null; rockReady: boolean; happened: string[]; rockNear: { chunks: number; bodies: number } }
interface Item { id: number; name?: string; thing?: string }
interface Hook {
  state(): State;
  put(at: Partial<{ x: number; y: number; z: number; yaw: number; pitch: number }>): void;
  standAtFixture(id: string): boolean;
  fixtures(): { id: string; prompt: string | null }[];
  items(): Item[];
  enter(): void;
}
const ev = <K extends keyof Hook>(page: Page, call: K, ...args: Parameters<Hook[K]>) =>
  page.evaluate(([name, given]) => (window as unknown as { __ev: Record<string, (...a: unknown[]) => unknown> }).__ev[name as string]!(...(given as unknown[])), [call, args] as const) as Promise<ReturnType<Hook[K]>>;
const state = (page: Page) => ev(page, 'state');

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
      const [dx, dz] = [x - pose.x, z - pose.z];
      await ev(page, 'put', { yaw: Math.atan2(-dx, -dz) });
      return Math.hypot(dx, dz);
    }, { intervals: [30], timeout: 30_000, message: `walking to ${x}, ${z}` }).toBeLessThan(0.35);
  } finally {
    await page.keyboard.up('w');
  }
}
async function take(page: Page, match: (item: Item) => boolean) {
  const { id } = (await ev(page, 'items')).find(match)!;
  await expect.poll(() => ev(page, 'standAtFixture', `item:${id}`)).toBe(true);
  await expect.poll(async () => {
    if ((await state(page)).hands?.id !== id) await page.keyboard.press('e', { delay: 60 });
    await page.waitForTimeout(200);
    return (await state(page)).hands?.id;
  }).toBe(id);
}
const IN: readonly (readonly [number, number])[] = [[1.4, 1.8], [1.4, 3.8], [8, 7], [12.4, 7], [15, 5.3], [19, 5.2]];
/** Stands before the old face and looks at a point of it. */
const aim = (page: Page, y: number, z: number) => {
  const [dx, dy, dz] = [20.2 - 19.1, y - 1.68, z - 5.2];
  return ev(page, 'put', { x: 19.1, z: 5.2, yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) });
};

test('the old face: tap it, open its cracks with the pick, and lever a block out', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/?mode=journey');
  await enter(page);
  // As the ruin leaves it the pick is too round to bite, and drawn out it is still too thick for limestone. This one has been to the wheel as well.
  await changeSave(page, { piece: 'Pick', thin: { at01: 0.8, from: 1, to: 0.04 } });
  await enter(page);
  // Both tools go to the face: the bar first, and it is laid down on the way.
  await take(page, (item) => item.thing === 'pryBar');
  for (const [x, z] of IN.slice(0, 5)) await walkTo(page, x, z);
  await walkTo(page, 17.5, 5.2);
  await ev(page, 'put', { yaw: Math.PI / 2, pitch: 0.4 });
  await page.waitForTimeout(200);
  await page.keyboard.press('e', { delay: 60 });
  await expect.poll(async () => (await state(page)).hands).toBeNull();
  for (const [x, z] of [...IN].reverse().slice(1)) await walkTo(page, x, z);
  await take(page, (item) => item.name === 'Pick');
  for (const [x, z] of IN) await walkTo(page, x, z);
  expect((await state(page)).place).toBe('mine');
  await aim(page, 1, 5.2);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: test.info().outputPath('1-old-face.png') });

  await test.step('a quick tap sounds it', async () => {
    await page.mouse.click(400, 300, { delay: 40 });
    await expect.poll(async () => (await state(page)).happened).toContain('tapped');
  });

  // Round one block low in the middle, close beside its cracks: first the two joints with clay in them, which give to the pick.
  const spots: readonly (readonly [number, number])[] = [[0.78, 5.38], [0.61, 5.32], [0.79, 4.94], [0.93, 5.18], [0.6, 5.09]];
  await test.step('the pick opens the cracks', async () => {
    for (let i = 0; i < 24; i++) {
      await aim(page, ...spots[i % spots.length]!);
      await page.waitForTimeout(80);
      await page.mouse.down();
      await page.waitForTimeout(760);
      await page.mouse.up();
      await page.waitForTimeout(80);
    }
    await page.screenshot({ path: test.info().outputPath('2-picked.png') });
  });

  const setDown = async () => {
    await ev(page, 'put', { x: 18.6, z: 5.2, yaw: Math.PI / 2, pitch: 0.4 });
    await page.waitForTimeout(150);
    await page.keyboard.press('e', { delay: 60 });
    await expect.poll(async () => (await state(page)).hands).toBeNull();
  };
  await test.step('the bar brings a block out, too heavy to lift', async () => {
    await setDown();
    await expect.poll(async () => {
      await take(page, (item) => item.thing === 'pryBar');
      for (const [y, z] of spots) {
        await aim(page, y, z);
        await page.waitForTimeout(80);
        await page.mouse.down({ button: 'right' });
        await page.waitForTimeout(4500);
        await page.mouse.up({ button: 'right' });
      }
      await setDown();
      // Hands can tell a block from a handful of chips.
      for (const { id } of (await ev(page, 'fixtures')).filter((one) => one.id.startsWith('rock:'))) {
        if (!(await ev(page, 'standAtFixture', id))) continue;
        await page.waitForTimeout(150);
        await page.keyboard.press('e', { delay: 60 });
        if (await page.getByText('It is too heavy to lift').first().waitFor({ timeout: 1500 }).then(() => true, () => false)) return true;
        if ((await state(page)).hands) await setDown();
      }
      return false;
    }, { timeout: 180_000, intervals: [50], message: 'a block on the floor' }).toBe(true);
    await ev(page, 'put', { x: 18, z: 5, yaw: -Math.PI / 2 - 0.15, pitch: -0.4 });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: test.info().outputPath('3-block-out.png') });
  });
  expect(errors).toEqual([]);
});
