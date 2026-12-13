/** M1 free handling at the anvil, played with real keys, mouse and wheel (docs/12). */
import { expect, test, type Page } from './fixtures';

type Station = 'hearth' | 'bellows' | 'anvil' | 'tub' | 'rack';

interface State {
  location: string;
  lit: boolean;
  target: string | null;
  lengthM: number;
  volumeM3: number;
  swing: string;
  charge01: number;
  kind: string;
  lastHit: number;
  rollRad: number;
  quarterTurns: number;
  hearthDrawM: number;
  bar: { x: number; z: number; tiltRad: number; heldY: number; rollRad: number; grip: string; gripFromEndM: number };
  contact: { kind: string; clearanceM: number | null; contact01: number; floating: boolean; restingOn: string[] } | null;
}

interface Probe {
  solver: { bottomY: number[]; clearanceM: number[]; contact01: number[]; support: string[]; heldY: number; floating: boolean };
  mesh: { x: number[]; y: number[]; z: number[] };
  aim: { station: number; kind: string; clearanceM: number; patch: [number, number] | null } | null;
}

interface Hook {
  state(): State;
  standAt(id: Station): boolean;
  enter(): void;
  probeBar(): Probe | null;
}

const state = (page: Page) => page.evaluate(() => (window as unknown as { __ev: Hook }).__ev.state());
const probe = (page: Page) => page.evaluate(() => (window as unknown as { __ev: Hook }).__ev.probeBar());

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

/** Collects page errors, console errors and warnings; assert `errors` is empty at the end. */
function watch(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('response', (response) => {
    if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`);
  });
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') errors.push(message.text());
  });
  return errors;
}

/** Into the game with a cold bar laid on the anvil. */
async function atAnvil(page: Page) {
  await page.goto('/');
  await page.waitForFunction(() => '__ev' in window && '__fakePointerLock' in window);
  await page.mouse.click(800, 450);
  await page.evaluate(() => (window as unknown as { __ev: Hook }).__ev.enter());
  await use(page, 'rack', { location: 'held' });
  await use(page, 'anvil', { location: 'anvil' });
  await page.waitForTimeout(600);
}

/** Holds a key until the bar reaches `z`, then lets go. */
async function slideZTo(page: Page, atLeast: number, fine = false) {
  if (fine) await page.keyboard.down('Shift');
  await page.keyboard.down('s');
  try {
    await expect.poll(async () => (await state(page)).bar.z, { intervals: [15], timeout: 10_000 }).toBeGreaterThanOrEqual(atLeast);
  } finally {
    await page.keyboard.up('s');
    if (fine) await page.keyboard.up('Shift');
  }
  await page.waitForTimeout(150);
}

/** Pushes the bar to the far end of the tongs hand's reach (z 0.1 m), clear of the anvil. */
async function unsupported(page: Page) {
  await slideZTo(page, 0.1);
  expect((await state(page)).bar.z).toBeCloseTo(0.1, 9);
}

const placements: Record<string, (page: Page) => Promise<void>> = {
  level: async () => {},
  'corner-down': async (page) => {
    await page.mouse.wheel(0, 450);
    await expect.poll(async () => Math.abs((await state(page)).rollRad)).toBeGreaterThan(Math.PI / 4 - 0.02);
    const roll = Math.abs((await state(page)).rollRad);
    expect(roll).toBeGreaterThan(Math.PI / 4 - 0.03);
    expect(roll).toBeLessThan(Math.PI / 4 + 0.03);
  },
  tilted: async (page) => {
    await page.mouse.move(800, 450);
    await page.mouse.down({ button: 'right' });
    for (let step = 1; step <= 10; step++) await page.mouse.move(800, 450 - step * 10);
    await page.mouse.up({ button: 'right' });
    await expect.poll(async () => Math.abs((await state(page)).bar.tiltRad)).toBeGreaterThan(0.02);
  },
  'over the near edge': async (page) => {
    // Shift moves the bar at a quarter of the speed, so a slow poll cannot overshoot the edge.
    await slideZTo(page, 0.055, true);
    const z = (await state(page)).bar.z;
    expect(z).toBeGreaterThanOrEqual(0.055);
    expect(z).toBeLessThan(0.075);
  },
  'fully unsupported': unsupported,
};

for (const [name, drive] of Object.entries(placements)) {
  test(`placement ${name}: the diagram matches the 3D view`, async ({ page }, info) => {
    const errors = watch(page);
    await atAnvil(page);
    await drive(page);
    await page.waitForTimeout(700);

    const s = await state(page);
    const p = (await probe(page))!;
    expect(p, 'the bar has been solved').not.toBeNull();
    const n = p.solver.bottomY.length;
    expect(p.mesh.y.length).toBe(n);
    let worst = 0;
    for (let i = 0; i < n; i++) {
      const gap = Math.abs(p.mesh.y[i]! - p.solver.bottomY[i]!);
      worst = Math.max(worst, gap);
      expect(gap, `station ${i}: mesh ${p.mesh.y[i]} vs solver ${p.solver.bottomY[i]}`).toBeLessThan(0.0015);
      const clearance = p.solver.clearanceM[i]!;
      if (clearance !== -1) {
        expect(clearance, `station ${i} is not inside the anvil`).toBeGreaterThanOrEqual(-1e-6);
        expect(p.mesh.y[i]!, `station ${i} mesh is not below the anvil top`).toBeGreaterThanOrEqual(-0.0015);
      }
    }
    console.log(`${name}: worst mesh/solver gap ${(worst * 1000).toFixed(3)} mm, aim ${JSON.stringify(p.aim)}`);

    expect(p.aim, 'the aim station is summarised').not.toBeNull();
    expect(s.contact, 'the HUD contact is summarised').not.toBeNull();
    expect(p.aim!.kind).toBe(s.contact!.kind);
    expect(s.contact!.floating).toBe(name === 'fully unsupported');
    expect(p.solver.floating).toBe(name === 'fully unsupported');
    if (name === 'level') {
      expect(p.aim!.kind).toBe('face');
      expect(p.aim!.clearanceM).toBeGreaterThanOrEqual(-1e-6);
      expect(p.aim!.clearanceM).toBeLessThan(0.001);
    }
    if (name === 'corner-down') expect(Math.abs(s.rollRad)).toBeGreaterThan(Math.PI / 4 - 0.03);
    if (name === 'tilted') expect(Math.abs(s.bar.tiltRad)).toBeGreaterThan(0.02);
    if (name === 'over the near edge') expect(p.solver.support).toContain('nearEdge');

    await expect(page.locator('.ev-anvil')).toBeVisible();
    await page.screenshot({ path: info.outputPath(`${name.replace(/ /g, '-')}.png`) });
    expect(errors).toEqual([]);
  });
}

test('a blow where the bar does not touch moves no metal', async ({ page }) => {
  const errors = watch(page);
  await atAnvil(page);
  await unsupported(page);
  const before = await state(page);
  expect(before.contact?.floating).toBe(true);

  await page.mouse.down();
  await expect.poll(async () => (await state(page)).charge01, { intervals: [50] }).toBe(1);
  await page.mouse.up();
  await expect.poll(async () => (await state(page)).swing, { intervals: [50] }).toBe('ready');

  const after = await state(page);
  expect(after.volumeM3).toBe(before.volumeM3);
  expect(after.lengthM).toBe(before.lengthM);
  expect(after.lastHit).toBe(0);
  await expect(page.locator('.ev-remark')).toContainText(/tongs|knock/i);
  expect(errors).toEqual([]);
});

test('G takes the other end', async ({ page }) => {
  const errors = watch(page);
  await atAnvil(page);
  expect((await state(page)).bar.grip).toBe('tang');
  await page.keyboard.down('g');
  await page.waitForTimeout(80);
  await page.keyboard.up('g');
  await expect.poll(async () => (await state(page)).bar.grip).toBe('tip');
  await page.keyboard.down('g');
  await page.waitForTimeout(80);
  await page.keyboard.up('g');
  await expect.poll(async () => (await state(page)).bar.grip).toBe('tang');
  expect(errors).toEqual([]);
});

test('G held with the mouse slides the tongs up the bar', async ({ page }) => {
  const errors = watch(page);
  await atAnvil(page);
  await page.mouse.move(700, 450);
  await page.keyboard.down('g');
  for (let step = 1; step <= 10; step++) await page.mouse.move(700 + step * 8, 450);
  await page.keyboard.up('g');
  await expect.poll(async () => (await state(page)).bar.gripFromEndM).toBeGreaterThan(0.01);
  // A slide is not a tap: the tongs still hold the tang.
  expect((await state(page)).bar.grip).toBe('tang');
  expect(errors).toEqual([]);
});

test('R swaps the hammer face', async ({ page }) => {
  const errors = watch(page);
  await atAnvil(page);
  expect((await state(page)).kind).toBe('face');
  await page.keyboard.press('r', { delay: 60 });
  await expect.poll(async () => (await state(page)).kind).toBe('peen');
  expect((await state(page)).location, 'R no longer discards').toBe('anvil');
  expect(errors).toEqual([]);
});

test('Backspace asks before it discards', async ({ page }) => {
  const errors = watch(page);
  await atAnvil(page);
  await page.keyboard.press('Backspace', { delay: 60 });
  await expect(page.locator('.ev-remark')).toContainText('Backspace again');
  expect((await state(page)).location).toBe('anvil');
  await page.keyboard.press('Backspace', { delay: 60 });
  await expect.poll(async () => (await state(page)).location).toBe('rack');
  expect(errors).toEqual([]);
});

test('the wheel pushes the bar deeper into the hearth and draws it back', async ({ page }) => {
  const errors = watch(page);
  await page.goto('/');
  await page.waitForFunction(() => '__ev' in window && '__fakePointerLock' in window);
  await page.mouse.click(800, 450);
  await page.evaluate(() => (window as unknown as { __ev: Hook }).__ev.enter());
  await use(page, 'hearth', { lit: true });
  await use(page, 'rack', { location: 'held' });
  await use(page, 'hearth', { location: 'hearth' });
  await face(page, 'hearth');
  expect((await state(page)).hearthDrawM).toBe(0);

  for (let notch = 0; notch < 3; notch++) {
    await page.mouse.wheel(0, 100);
    await page.waitForTimeout(250);
  }
  // A centimetre a notch.
  await expect.poll(async () => (await state(page)).hearthDrawM).toBeCloseTo(0.03, 6);

  for (let notch = 0; notch < 6; notch++) {
    await page.mouse.wheel(0, -100);
    await page.waitForTimeout(250);
  }
  await expect.poll(async () => (await state(page)).hearthDrawM).toBe(0);
  expect(errors).toEqual([]);
});
