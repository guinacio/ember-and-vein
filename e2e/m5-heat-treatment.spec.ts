/**
 * M5 with real keyboard and mouse input: choose high-carbon stock, read the magnet cold and hot, harden in the
 * oil, temper on the plate, and set the title-card settings (docs/13). Pointer lock is faked (e2e/fixtures.ts).
 */
import { expect, test, type Page } from './fixtures';

type Target = 'hearth' | 'bellows' | 'rack' | 'oil' | 'plate' | 'magnet';

interface State {
  location: string;
  lit: boolean;
  target: string | null;
  bedK: number;
  tipK: number;
  maxK: number;
  steel: string;
  surfaceHRC: number;
  austenite01: number;
  martensite01: number;
  grain: number;
  oxide01: number;
  magnetPull01: number;
  plateK: number;
  flare01: number;
  maxCrack: number;
}

interface Hook {
  state(): State;
  standAt(id: Target): boolean;
  enter(): void;
}

const state = (page: Page) => page.evaluate(() => (window as unknown as { __ev: Hook }).__ev.state());

async function face(page: Page, id: Target) {
  const ok = await page.evaluate((target) => (window as unknown as { __ev: Hook }).__ev.standAt(target), id);
  expect(ok, `can stand within reach of the ${id}`).toBe(true);
  await expect.poll(async () => (await state(page)).target, { message: `aim settles on ${id}` }).toBe(id);
}

async function use(page: Page, id: Target, expected: Partial<State>) {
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

function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') errors.push(message.text());
  });
  return errors;
}

test('the settings on the title card stay put and do not start play', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/');
  await page.waitForFunction(() => '__ev' in window && '__fakePointerLock' in window);
  const panel = page.locator('.ev-settings');
  const realistic = panel.locator('[data-setting=heatingPace] [data-value=realistic]');
  const workshop = panel.locator('[data-setting=heatingPace] [data-value=workshop]');
  const damage = panel.locator('button[data-setting=realDamage]');
  await expect(panel).toBeVisible();
  await expect(workshop).toHaveAttribute('aria-pressed', 'true');
  await expect(damage).toHaveAttribute('aria-pressed', 'false');

  await realistic.click();
  await damage.click();
  await expect(realistic).toHaveAttribute('aria-pressed', 'true');
  await expect(damage).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.ev-hud')).toHaveClass(/ev-title-open/);

  await page.reload();
  await page.waitForFunction(() => '__ev' in window);
  await expect(realistic).toHaveAttribute('aria-pressed', 'true');
  await expect(damage).toHaveAttribute('aria-pressed', 'true');
  await workshop.click();
  await damage.click();
  await expect(workshop).toHaveAttribute('aria-pressed', 'true');
  await expect(damage).toHaveAttribute('aria-pressed', 'false');
  expect(errors).toEqual([]);
});

test('high-carbon stock: magnet, oil hardening and a temper on the plate', async ({ page }, info) => {
  const errors = watchErrors(page);
  const shot = (name: string) => page.screenshot({ path: info.outputPath(`${name}.png`) });
  await page.goto('/');
  await page.waitForFunction(() => '__ev' in window && '__fakePointerLock' in window);
  await page.mouse.click(800, 450);
  await page.evaluate(() => (window as unknown as { __ev: Hook }).__ev.enter());
  await page.waitForTimeout(400);

  // Q at the rack swaps the unworked stock for the other grade.
  await face(page, 'rack');
  expect((await state(page)).steel).toBe('mild');
  await page.keyboard.press('q', { delay: 60 });
  await expect.poll(async () => (await state(page)).steel).toBe('highCarbon');
  await use(page, 'rack', { location: 'held', steel: 'highCarbon' });

  // Cold steel: the magnet snaps on.
  await face(page, 'magnet');
  await expect.poll(async () => (await state(page)).magnetPull01).toBeGreaterThan(0.9);
  await page.keyboard.press('e', { delay: 60 });
  await expect(page.locator('.ev-remark')).toContainText('snaps');
  await shot('1-magnet-cold');

  await use(page, 'hearth', { lit: true });
  await pumpUntil(page, (s) => s.bedK > 1350, 60);
  await use(page, 'hearth', { location: 'hearth' });
  await pumpUntil(page, (s) => s.austenite01 > 0.95 && s.tipK > 1150, 180);
  const hot = await state(page);
  console.log(`soaked: tip ${hot.tipK.toFixed(0)} K, austenite ${hot.austenite01.toFixed(2)}, grain ${hot.grain.toFixed(2)}`);

  // Austenite is not magnetic: the magnet hangs slack off the free end.
  await use(page, 'hearth', { location: 'held' });
  await face(page, 'magnet');
  await page.keyboard.press('e', { delay: 60 });
  await expect(page.locator('.ev-remark')).toContainText(/slack|weak/);
  expect((await state(page)).magnetPull01).toBeLessThan(0.6);
  await shot('2-magnet-hot');

  await use(page, 'oil', { location: 'oil' });
  await expect.poll(async () => (await state(page)).flare01, { message: 'the oil flares', timeout: 5_000, intervals: [50] })
    .toBeGreaterThan(0.2);
  await shot('3-oil-flare');
  // Thick stock in oil hardens its skin and the thin tip; the mean over the free end is a mix.
  await expect.poll(async () => (await state(page)).maxK, { timeout: 120_000 }).toBeLessThan(420);
  expect((await state(page)).martensite01).toBeGreaterThan(0.3);
  const hard = await state(page);
  console.log(`oil-hardened: ${hard.surfaceHRC.toFixed(1)} HRC, martensite ${hard.martensite01.toFixed(2)}, crack ${hard.maxCrack.toFixed(2)}`);
  expect(hard.surfaceHRC).toBeGreaterThan(55);
  expect(hard.maxCrack, 'oil does not crack the high-carbon stock').toBeLessThan(0.1);

  // The plate warms off the fire; keep the fire up while it does.
  await use(page, 'oil', { location: 'held' });
  await pumpUntil(page, (s) => s.plateK > 560, 150);
  await use(page, 'plate', { location: 'plate' });
  await expect.poll(async () => (await state(page)).oxide01, { message: 'temper colours run', timeout: 120_000 })
    .toBeGreaterThan(0.1);
  await shot('4-temper-colour');
  const tempered = await state(page);
  console.log(`tempered: plate ${tempered.plateK.toFixed(0)} K, oxide ${tempered.oxide01.toFixed(2)}, ${tempered.surfaceHRC.toFixed(1)} HRC`);
  expect(tempered.surfaceHRC).toBeLessThan(hard.surfaceHRC);
  expect(tempered.surfaceHRC).toBeGreaterThan(45);
  expect(errors).toEqual([]);
});
