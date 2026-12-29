/**
 * The advice line at a Journey's anvil, where a bar bends (docs/04 §8.3; review of the second anvil, finding 9): the blow
 * the line tries is the blow that is struck, and it knows what a bent bar and a bar across the horn can lie on.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BilletShape, Pattern, StrikeInput } from '../src/contracts/billet';
import { BILLET } from '../src/contracts/constants';
import type { StationHud } from '../src/core/stations/station';
import { newPiece } from '../src/core/workpiece';
import { forge } from '../src/forge';
import { fit } from '../src/forge/patterns';
import { AIM_M_PER_PX } from '../src/game/stations/anvil';
import { rig } from './helpers/anvilRig';

afterEach(() => {
  vi.restoreAllMocks();
});

/** The review's bar: 30 x 12 mm at 1400 K, bent `rad` 20 cm from the tang, the end up. */
function bentBar(rad: number): BilletShape {
  const shape = forge.createStock({ lengthM: 0.3, widthM: 0.03, thicknessM: 0.012 });
  if (rad) {
    shape.bend = new Float32Array(2 * BILLET.stations);
    shape.bend[2 * 32] = rad;
  }
  return shape;
}

function anvilWith(shape: BilletShape, guide: Pattern, tools = true) {
  const r = rig(1400, { tools });
  r.store.load({ ...newPiece(), shape, guide }, 'anvil');
  r.anvil.reset(r.store.piece());
  r.tick();
  const aimM = () => (r.anvil.debugState() as { aimM: number }).aimM;
  return {
    ...r, aimM,
    aimAt: (atM: number, acrossM = 0) => r.aim((atM - aimM()) / AIM_M_PER_PX, acrossM / AIM_M_PER_PX),
    /** The keys the line names, then the blow. */
    follow(line: string): void {
      const press = (key: string, times: string | undefined) => {
        for (let n = { ' twice': 2, ' three times': 3 }[times ?? ''] ?? 1; n > 0; n--) r.press(key);
      };
      const turns = /: Q( twice| three times)?, then/.exec(line), die = /R( twice)? for/.exec(line), power = /press (\d)/.exec(line);
      if (turns) press('KeyQ', turns[1]);
      if (die) press('KeyR', die[1]);
      if (power) r.press(`Digit${power[1]}`);
      for (let n = 0; n < 40; n++) r.tick();
      r.blow();
    },
  };
}
const advice = (hud: StationHud) => hud.anvil!.advice ?? '';

/** The blows tried until the line asks for one, and the blow that is then struck. */
function triedAndStruck(r: ReturnType<typeof anvilWith>): { tried: StrikeInput[]; struck: StrikeInput } {
  const strike = vi.spyOn(forge, 'applyStrike');
  const line = advice(r.read());
  expect(line).toMatch(/strike (flat|the edge)$/);
  const tried = strike.mock.calls.map(([, , blow]) => blow);
  const store = vi.spyOn(r.store, 'strike');
  r.follow(line);
  return { tried, struck: store.mock.calls[0]![1] };
}

describe('the blow the line tries is the blow that is struck', () => {
  it.each([['a straight bar', 0], ['a bent bar', 0.7]] as const)('%s, the hammer a little toward the smith', (_what, rad) => {
    const r = anvilWith(bentBar(rad), 'Bracket');
    r.aimAt(0.18, 0.006);
    const { tried, struck } = triedAndStruck(r);
    expect(struck.bends).toBe(true);
    expect(struck.die!.acrossM).toBeCloseTo(0.006, 6);
    expect(tried).toContainEqual(struck);
  });

  it('across the horn it follows the round of the horn', () => {
    const r = anvilWith(bentBar(0), 'Bracket');
    r.press('KeyB');
    r.aimAt(0.22);
    const { tried, struck } = triedAndStruck(r);
    expect(struck.rest!.radiusM).toBeGreaterThan(0.02);
    expect(tried).toContainEqual(struck);
  });

  it('in Free forge neither has anything of a Journey', () => {
    const r = anvilWith(bentBar(0), 'Knife', false);
    r.aimAt(0.26, 0.006);
    const { tried, struck } = triedAndStruck(r);
    expect(tried).toContainEqual(struck);
    for (const blow of [...tried, struck]) {
      expect(blow).not.toHaveProperty('bends');
      expect(blow.die).not.toHaveProperty('acrossM');
    }
  });
});

describe('on a bent bar', () => {
  // Before, from 24 cm on it promised 4 % for a blow that gave 0.2 and struck the bend out.
  it.each([16, 20, 24, 26, 28])('aimed at %i cm, what the line asks for brings the bar nearer its guide', (cm) => {
    const r = anvilWith(bentBar(0.7), 'Bracket');
    r.aimAt(cm / 100);
    let line = advice(r.read());
    const go = /the most to do is (\d+) cm toward the (tongs|free end)/.exec(line);
    if (go) {
      r.aimAt(r.aimM() + (go[2] === 'tongs' ? -1 : 1) * Number(go[1]) / 100);
      line = advice(r.read());
    }
    expect(line).toMatch(/strike (flat|the edge)$/);
    const before = fit(r.store.piece().shape, 'Bracket');
    r.follow(line);
    expect(fit(r.store.piece().shape, 'Bracket') - before).toBeGreaterThan(0.02);
    expect(r.store.piece().shape.bend![2 * 32]).toBeCloseTo(0.7, 2);
  });
});

describe('a bar laid across the horn', () => {
  it('between the tongs and the horn, the way out is B, and there is work where it leads', () => {
    const r = anvilWith(bentBar(0), 'Bracket');
    r.press('KeyB');
    r.aimAt(0.15);
    // Before, the line sent the hand to another spot that hangs as well, and a dead blow named no way out.
    expect(advice(r.read())).toBe('Nothing under the bar there. B lays it along the anvil.');
    r.press('KeyB');
    expect(advice(r.read())).toMatch(/strike flat$/);
  });
});
