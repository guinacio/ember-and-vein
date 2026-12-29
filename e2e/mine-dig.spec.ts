/**
 * The mine played with real input: in with the lamp, the face read, two holes drilled and wedged until rock comes down,
 * and a load of it carried out to the yard. The forged tools are put on the belt in the save, as if they had been made.
 */
import { make, STEEL } from '../tests/helpers/madePieces';
import { expect, test, watchErrors, type Page } from './fixtures';

interface Hole { id: number; at: number[]; depthM: number; wedge: { load01: number } | null }
interface State {
  place: 'smithy' | 'mine';
  pose: { x: number; y: number; z: number; yaw: number; pitch: number };
  hands: { id: number; kind: string; name?: string; part?: string; thing?: string; stuff?: string; massKg?: number } | null;
  aimed: string | null;
  rockReady: boolean;
  atH: number;
  happened: string[];
  lamp: { carried: boolean; lit: boolean };
  holes: Hole[];
  digging: string | null;
  drawCalls: number;
  triangles: number;
}
interface Item { id: number; kind: string; thing?: string; stuff?: string; massKg?: number; where: { at: string; place?: string } }
interface Hook {
  state(): State;
  put(at: Partial<State['pose']>): void;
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
const shot = (page: Page, name: string) => page.screenshot({ path: test.info().outputPath(`${name}.png`) });

async function enter(page: Page) {
  await page.waitForFunction(() => '__ev' in window);
  await ev(page, 'enter');
  // The clock runs: the player has been in the world for a frame, so leaving it saves.
  const { atH } = await state(page);
  await expect.poll(async () => (await state(page)).rockReady && (await state(page)).atH > atH).toBe(true);
}

/** Changes the save as it lies in the store: the forge's part of the work, done before the test begins. */
const withTools = (page: Page) => page.evaluate((drill) => new Promise<boolean>((resolve) => {
  const open = indexedDB.open('ember-and-vein');
  open.onsuccess = () => {
    const store = open.result.transaction('saves', 'readwrite').objectStore('saves');
    const get = store.get('journey');
    get.onsuccess = () => {
      const save = get.result as { parts: { items: { data: { nextId: number; items: Record<string, unknown>[] } } } } | undefined;
      if (!save) {
        open.result.close();
        return resolve(false);
      }
      const { data } = save.parts.items;
      const add = (item: Record<string, unknown>) => void data.items.push({ ...item, id: data.nextId++ });
      add({ ...drill, where: { at: 'belt', slot: 0 } });
      if (!data.items.some((item) => item.thing === 'hammer')) add({ kind: 'thing', thing: 'hammer', where: { at: 'belt', slot: 1 } });
      else data.items.find((item) => item.thing === 'hammer')!.where = { at: 'belt', slot: 1 };
      add({ kind: 'part', part: 'wedge', count: 2, quality: { hardnessHV: 220, toughness01: 0.85, fit01: 1, c: 0.1, s: 0.02, p: 0.1, slag: 1.5 }, where: { at: 'belt', slot: 2 } });
      data.items.find((item) => item.thing === 'pryBar')!.where = { at: 'floor', place: 'mine', pose: { x: 18.9, y: 0, z: 5.75, yaw: 0.2 } };
      store.put(save, 'journey').onsuccess = () => {
        open.result.close();
        resolve(true);
      };
    };
  };
}), make({ name: 'Drill', lengthM: 0.3, outline: [[0, 0.022, 0.022], [0.8, 0.022, 0.022], [1, 0.022, 0.002]], iron: STEEL, hv: 600 }));

async function walkTo(page: Page, x: number, z: number) {
  await page.keyboard.down('w');
  try {
    await expect.poll(async () => {
      const { pose } = await state(page);
      const [dx, dz] = [x - pose.x, z - pose.z];
      await ev(page, 'put', { yaw: Math.atan2(-dx, -dz), pitch: 0 });
      return Math.hypot(dx, dz);
    }, { intervals: [30], timeout: 30_000, message: `walking to ${x}, ${z}` }).toBeLessThan(0.3);
  } finally {
    await page.keyboard.up('w');
  }
}
/** Turns the eye to a point. */
async function lookAt(page: Page, [x, y, z]: readonly number[]) {
  const { pose } = await state(page);
  const [dx, dy, dz] = [x! - pose.x, y! - pose.y - 1.68, z! - pose.z];
  await ev(page, 'put', { yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) });
  await page.waitForTimeout(120);
}
async function blow(page: Page, heldMs: number) {
  await page.mouse.down();
  await page.waitForTimeout(heldMs);
  await page.mouse.up();
  await page.waitForTimeout(150);
}
async function use(page: Page, fixture: string) {
  await expect.poll(() => ev(page, 'standAtFixture', fixture), { message: `standing before ${fixture}` }).toBe(true);
  await expect.poll(async () => (await state(page)).aimed).toBe(fixture);
  await page.keyboard.press('e', { delay: 60 });
}

test('the mine: read the face by lamplight, drill, wedge, bring a block down, and carry it out', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/?mode=journey');
  await enter(page);
  await ev(page, 'leave');
  await expect.poll(() => withTools(page)).toBe(true);
  await page.reload();
  await enter(page);

  await test.step('the lamp goes along, and it is dark without it', async () => {
    const lamp = (await ev(page, 'items')).find((item) => item.thing === 'lamp')!;
    await use(page, `item:${lamp.id}`);
    await expect.poll(async () => (await state(page)).lamp).toEqual({ carried: true, lit: true });
    expect((await state(page)).hands, 'the other hand is free').toBeNull();
    for (const [x, z] of [[1.4, 1.8], [1.4, 3.8], [8, 7], [12.4, 7], [15, 5.3], [19.7, 5.2]] as const) await walkTo(page, x, z);
    expect((await state(page)).place).toBe('mine');
  });

  const FACE = 20.2, HIGH = 1.65;
  await test.step('the face is read: by eye, and by ear with the hammer', async () => {
    await lookAt(page, [FACE, 1.4, 5.1]);
    await page.keyboard.down('l');
    await page.waitForTimeout(1500);
    await shot(page, '1-face');
    await page.keyboard.up('l');
    expect((await state(page)).lamp.carried, 'held out, not hung').toBe(true);
    await page.keyboard.press('2', { delay: 60 });
    await expect.poll(async () => (await state(page)).hands?.thing).toBe('hammer');
    await blow(page, 60);
    await expect.poll(async () => (await state(page)).happened).toContain('tapped');
  });

  await test.step('two holes, the drill turned between the blows', async () => {
    await page.keyboard.press('3', { delay: 60 });
    await expect.poll(async () => (await state(page)).hands?.name).toBe('Drill');
    for (const z of [4.98, 5.16]) {
      const before = (await state(page)).holes.length;
      await lookAt(page, [FACE, HIGH, z]);
      for (let i = 0; i < 90; i++) {
        for (const _notch of [1, 2]) await page.mouse.wheel(0, 100);
        await blow(page, 520);
        const { holes } = await state(page);
        if (holes.length === before) continue;
        const hole = holes.at(-1)!;
        if (hole.depthM > 0.09) break;
      }
      const { holes } = await state(page);
      expect(holes).toHaveLength(before + 1);
      expect(holes.at(-1)!.depthM).toBeGreaterThan(0.08);
    }
    await shot(page, '2-holes');
  });

  const loose = async () => (await ev(page, 'fixtures')).filter((one) => one.id.startsWith('rock:')).map((one) => one.id);
  await test.step('wedges set and driven in turn until the rock parts', async () => {
    const { holes } = await state(page);
    await page.keyboard.press('4', { delay: 60 });
    for (const { id, at } of holes) {
      await lookAt(page, at);
      await blow(page, 60);
      await expect.poll(async () => (await state(page)).holes.find((one) => one.id === id)?.wedge ?? null).not.toBeNull();
    }
    // The last wedge has left the hand, and the hammer is in it.
    await expect.poll(async () => (await state(page)).hands?.thing).toBe('hammer');
    await shot(page, '3-wedges');
    for (let i = 0; i < 40; i++) {
      const left = (await state(page)).holes.filter((one) => one.wedge);
      if (left.length === 0) break;
      await lookAt(page, left[i % left.length]!.at);
      await blow(page, 600);
    }
    await expect.poll(async () => (await state(page)).happened).toContain('split');
  });

  await test.step('and the bar, feeling along the cracks, brings a block down', async () => {
    await page.keyboard.press('5', { delay: 60 });
    await expect.poll(async () => (await state(page)).hands?.thing).toBe('pryBar');
    for (const [dy, dz] of [[0, 0], [0, 0.1], [0, 0.2], [0, 0.3], [0.1, 0], [0.1, 0.1], [0.1, 0.2], [0.1, 0.3]] as const) {
      if ((await loose()).length > 0) break;
      await lookAt(page, [FACE, HIGH + dy, 4.98 + dz]);
      await page.mouse.down({ button: 'right' });
      await page.waitForTimeout(2500);
      await page.mouse.up({ button: 'right' });
    }
    await expect.poll(async () => (await loose()).length).toBeGreaterThan(0);
    await page.waitForTimeout(1200);
    await shot(page, '4-down');
  });

  await test.step('a load of it is lifted and carried out into the yard', async () => {
    await page.keyboard.press('e', { delay: 60 });
    const { hands } = await state(page);
    if (hands) {
      await ev(page, 'put', { yaw: Math.PI / 2, pitch: 0.2 });
      await page.waitForTimeout(150);
      await page.keyboard.press('e', { delay: 60 });
    }
    await expect.poll(async () => (await state(page)).hands).toBeNull();
    const lift = (await ev(page, 'fixtures')).find((one) => one.id.startsWith('rock:') && one.prompt?.startsWith('E'))!;
    expect(lift).toBeDefined();
    await use(page, lift.id);
    await expect.poll(async () => (await state(page)).hands?.kind).toBe('heap');
    const now = await state(page);
    expect(now.hands!.massKg!).toBeGreaterThan(1);
    // docs/07 §11: what one picture of the mine may cost, shadows included.
    console.log(`mine: draw calls ${now.drawCalls}, triangles ${now.triangles}`);
    expect(now.drawCalls).toBeLessThanOrEqual(160);
    expect(now.triangles).toBeLessThanOrEqual(300_000);
    for (const [x, z] of [[15, 5.3], [12.4, 7], [8, 7]] as const) await walkTo(page, x, z);
    const out = await state(page);
    expect(out).toMatchObject({ place: 'smithy' });
    expect(out.hands!.massKg).toBeCloseTo(now.hands!.massKg!, 6);
    await ev(page, 'put', { yaw: 0, pitch: -0.4 });
    await page.keyboard.press('e', { delay: 60 });
    await expect.poll(async () => (await state(page)).hands).toBeNull();
    expect((await ev(page, 'items')).some((item) => item.kind === 'heap' && item.where.at === 'floor' && item.where.place === 'smithy' && item.massKg === now.hands!.massKg)).toBe(true);
    await shot(page, '5-yard');
  });
  expect(errors).toEqual([]);
});
