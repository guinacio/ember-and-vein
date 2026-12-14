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
  bedK: number;
  tipK: number;
  aimM: number;
  bar: { x: number; z: number; tiltRad: number; heldY: number; rollRad: number; grip: string; gripFromEndM: number };
  contact: { kind: string; clearanceM: number | null; contact01: number; floating: boolean; restingOn: string[] } | null;
}

interface Probe {
  solver: {
    bottomY: number[]; clearanceM: number[]; contact01: number[]; support: string[]; heldY: number; floating: boolean;
    midM: number[]; tiltRad: number; liftM: number;
  };
  mesh: { x: number[]; y: number[]; z: number[] };
  aim: { station: number; kind: string; clearanceM: number; patch: [number, number] | null } | null;
  /** The readout the HUD last drew. */
  hud: {
    bottom: number[];
    under?: (number | null)[];
    contact?: number[];
    support?: { kind: string; label: string; patch: [number, number] | null; clearanceM: number | null };
  } | null;
}

/** The caption the HUD should show under the aim for each placement. */
const LABELS: Record<string, RegExp> = {
  level: /^On the anvil face$/,
  'corner-down': /^On the anvil face$/,
  tilted: /^Lifted \d+ mm off the anvil face$/,
  'over the near edge': /near edge/,
  'fully unsupported': /^Nothing under the bar$/,
};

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
      const gap = Math.abs(p.mesh.y[i]! - p.solver.liftM - p.solver.bottomY[i]!);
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

    // What the HUD drew, against the solver and the 3D mesh.
    const hud = p.hud!;
    expect(hud, 'the HUD has drawn the anvil readout').not.toBeNull();
    const cos = Math.cos(p.solver.tiltRad), sin = Math.sin(p.solver.tiltRad);
    for (let i = 0; i < n; i++) {
      // The side profile's underside, rested where the solver rests the bar, is where the mesh's lowest point is.
      const drawnY = p.solver.heldY + p.solver.liftM - p.solver.midM[i]! * sin + hud.bottom[i]! * cos;
      expect(Math.abs(drawnY - p.mesh.y[i]!), `station ${i}: HUD underside vs mesh`).toBeLessThan(0.0015);
      // The contact strip is green exactly where the solver has the bar resting.
      expect(hud.contact![i]! > 0, `station ${i}: HUD contact vs solver`).toBe(p.solver.contact01[i]! > 0);
      // The drawn gap to the anvil top is the solver's clearance.
      const under = hud.under![i];
      const clearance = p.solver.clearanceM[i]!;
      if (typeof under === 'number' && Number.isFinite(under) && clearance !== -1) {
        expect(Math.abs((hud.bottom[i]! - under) * cos - clearance), `station ${i}: drawn gap vs clearance`).toBeLessThan(0.0015);
      }
    }
    const at = p.aim!.station;
    const support = hud.support!;
    expect(support, 'the end view shows the support').toBeTruthy();
    expect(support.kind).toBe(p.aim!.kind);
    expect(support.label).toMatch(LABELS[name]!);
    expect(support.patch === null, 'a contact patch is drawn exactly where the aim rests').toBe(!(p.solver.contact01[at]! > 0));
    if (p.aim!.clearanceM !== -1) expect(support.clearanceM).toBeCloseTo(p.aim!.clearanceM, 6);
    await expect(page.locator('.ev-under')).toHaveText(`Under the aim: ${support.label}`);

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

/** A full-strength blow. The wind-up advances per frame, so wait for it rather than for a time. */
async function strike(page: Page) {
  await page.mouse.down();
  await expect.poll(async () => (await state(page)).charge01, { intervals: [50] }).toBe(1);
  await page.mouse.up();
  await expect.poll(async () => (await state(page)).swing, { intervals: [50] }).toBe('ready');
}

async function pumpUntil(page: Page, done: (s: State) => boolean, limitS: number) {
  await face(page, 'bellows');
  const end = Date.now() + limitS * 1000;
  while (Date.now() < end) {
    if (done(await state(page))) return;
    await page.mouse.down();
    await page.waitForTimeout(600);
    await page.mouse.up();
    await page.waitForTimeout(450);
  }
  throw new Error(`bellows: condition not met in ${limitS}s: ${JSON.stringify(await state(page))}`);
}

/**
 * Playtest S1 (docs/15): the dead end. A tip drawn from one side and turned over stands off the face, and in M1
 * every blow on it did nothing. Now the first blow sets it down and the blows after it forge.
 */
test('a tip turned over is knocked down onto the face, then forged', async ({ page }, info) => {
  const errors = watch(page);
  await page.goto('/');
  await page.waitForFunction(() => '__ev' in window && '__fakePointerLock' in window);
  await page.mouse.click(800, 450);
  await page.evaluate(() => (window as unknown as { __ev: Hook }).__ev.enter());
  await use(page, 'hearth', { lit: true });
  await pumpUntil(page, (s) => s.bedK > 1400, 60);
  await use(page, 'rack', { location: 'held' });
  await use(page, 'hearth', { location: 'hearth' });
  await pumpUntil(page, (s) => s.tipK > 1350, 90);
  await use(page, 'hearth', { location: 'held' });
  await use(page, 'anvil', { location: 'anvil' });
  await page.waitForTimeout(600);

  // Aim at the tip (moving right walks the aim toward it) and draw it from one side only.
  for (let step = 1; step <= 40; step++) await page.mouse.move(800 + step * 15, 450);
  const stock = await state(page);
  expect(stock.aimM, 'the aim is out at the tip').toBeGreaterThan(stock.lengthM * 0.9);
  for (let blow = 0; blow < 10; blow++) await strike(page);
  expect((await probe(page))!.aim!.clearanceM, 'drawn from above, the tip still lies on the face').toBeLessThan(0.001);

  // Turn it over: the flat side is up and the thinned tip stands off the face.
  await page.keyboard.press('q', { delay: 40 });
  await page.waitForTimeout(150);
  await page.keyboard.press('q', { delay: 40 });
  await expect.poll(async () => (await state(page)).quarterTurns).toBe(2);
  await page.waitForTimeout(700);
  const lifted = (await probe(page))!;
  expect(lifted.aim!.clearanceM, 'the turned-over tip stands off the face').toBeGreaterThan(0.004);
  // A blow sets this down (S1), so the caption says so rather than "lifted", the word for a blow that moves nothing.
  expect(lifted.hud!.support!.label).toMatch(/^\d+ mm above the anvil face: a blow sets it down$/);
  await page.screenshot({ path: info.outputPath('turned-over.png') });

  // The first blow bends it down (it did nothing in M1) and says so; a blow or two more and it lies on the face.
  const before = await state(page);
  await strike(page);
  expect((await state(page)).lastHit, 'the blow lands').toBeGreaterThan(0);
  await expect(page.locator('.ev-remark')).toContainText(/the blow (sets|bends) the tip down/i);
  let gap = (await probe(page))!.aim!.clearanceM;
  expect(gap, 'the tip has come down').toBeLessThan(lifted.aim!.clearanceM - 0.002);
  let blows = 1;
  for (; gap >= 0.001 && blows < 4; blows++) {
    await strike(page);
    await page.waitForTimeout(200);
    gap = (await probe(page))!.aim!.clearanceM;
  }
  console.log(`turned-over tip: ${(lifted.aim!.clearanceM * 1000).toFixed(1)} mm off the face, down in ${blows} blow(s)`);
  expect(gap, 'the tip lies on the face').toBeLessThan(0.001);
  await page.waitForTimeout(300);
  expect((await probe(page))!.hud!.support!.label).toMatch(/^On the anvil face$/);

  // Lying on the face it is forged like any other part of the bar, and no iron went anywhere on the way down.
  await strike(page);
  const after = await state(page);
  expect(after.lastHit).toBeGreaterThan(0);
  expect((await probe(page))!.aim!.clearanceM, 'it stays down').toBeLessThan(0.001);
  expect(Math.abs(after.volumeM3 / before.volumeM3 - 1), 'iron is conserved').toBeLessThan(1e-3);
  await page.screenshot({ path: info.outputPath('set-down.png') });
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
  await expect(page.locator('.ev-prompt')).toContainText('Backspace again');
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
