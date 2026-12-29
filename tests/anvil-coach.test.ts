/**
 * The advice line's blows, tried through the real anvil controller (review of round 6, findings 7 to 13 and 18): the
 * line promises only what was tried as it would be struck, and what that costs is counted, not timed.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { BilletShape, Pattern } from '../src/contracts/billet';
import { BILLET, STOCK } from '../src/contracts/constants';
import type { StationHud } from '../src/core/stations/station';
import { newPiece } from '../src/core/workpiece';
import { forge } from '../src/forge';
import { stationAt } from '../src/forge/bench';
import { compareStation, HANDLE_TO, reachableTarget } from '../src/forge/patterns';
import { AS_NEAR_AS_IT_GETS } from '../src/game/guidance';
import { AIM_M_PER_PX } from '../src/game/stations/anvil';
import { followAdvice } from './helpers/adviceSmith';
import { rig } from './helpers/anvilRig';
import { cloneShape } from './helpers/smith';

const N = BILLET.stations;

afterEach(() => {
  vi.restoreAllMocks();
});

/** The rig with this bar on the anvil and this guide. */
function rigWith(shape: BilletShape, guide: Pattern, tempK = 1300) {
  const r = rig(tempK);
  r.store.load({ ...newPiece(), shape, guide }, 'anvil');
  r.anvil.reset(r.store.piece());
  r.tick();
  const aimM = () => (r.anvil.debugState() as { aimM: number }).aimM;
  return { ...r, aimM, aimAt: (atM: number) => r.aim((atM - aimM()) / AIM_M_PER_PX) };
}

/** Station `i` scaled to `thickness` and `width` times what the guide asks of a hammer there. */
function setStation(shape: BilletShape, pattern: Pattern, i: number, thickness: number, width: number): void {
  const target = reachableTarget(shape, pattern, i);
  const part = forge.createStock({ ...STOCK, widthM: target.width * width, thicknessM: target.height * thickness });
  shape.section.set(part.section.subarray(0, 32), i * 32);
}
const middleOf = (shape: BilletShape, i: number) => shape.ds.slice(0, i).reduce((x, d) => x + d, 0) + shape.ds[i]! / 2;
const advice = (hud: StationHud) => hud.anvil!.advice ?? '';

describe('what the advice costs: no frame strikes more than 18 trial blows, whatever moves (findings 8 to 10)', () => {
  const bars: [string, Pattern, () => BilletShape][] = [
    ['fresh stock', 'Knife', () => forge.createStock(STOCK)],
    ['a Knife at 78 %', 'Knife', () => cloneShape(nearly.Knife!)],
    ['a Short sword at 78 %', 'Short sword', () => cloneShape(nearly['Short sword']!)],
  ];
  const nearly: Partial<Record<Pattern, BilletShape>> = {};
  beforeAll(() => {
    // Nearly done is the dearest: nothing worth striking at most spots, so the search goes on along the bar.
    for (const guide of ['Knife', 'Short sword'] as const) {
      nearly[guide] = followAdvice(guide, { untilFit: 0.78, aimErrorM: 0.006, seed: 7 }).store.piece().shape;
    }
  }, 60_000);

  it.each(bars)('%s', (_what, guide, make) => {
    const r = rigWith(make(), guide);
    const strike = vi.spyOn(forge, 'applyStrike');
    let most = 0, all = 0;
    const count = () => {
      const { length } = strike.mock.calls;
      strike.mockClear();
      most = Math.max(most, length);
      all += length;
      return length;
    };
    const frames = (n: number, move: () => void = () => void r.tick()) => {
      for (let k = 0; k < n; k++) { move(); count(); }
    };
    // Still, at the tip half and at the middle of the bar.
    for (const at of [0.8, 0.6]) { r.aimAt(at * forge.lengthM(r.store.piece().shape)); count(); frames(90); }
    expect(all).toBeGreaterThan(100);
    // While a hand moves the bar or the aim the search waits: before, each of these frames struck up to 102.
    const before = all;
    r.hold('KeyA', 60, count);
    r.hold('KeyD', 90, count);
    let way = 1;
    frames(120, () => void r.aim((way = r.aimM() > 0.85 * forge.lengthM(r.store.piece().shape) ? -1 : r.aimM() < 0.15 ? 1 : way) * 0.005 / AIM_M_PER_PX));
    expect(all).toBe(before);
    // Moves with a pause between them, and every key that changes the blow.
    for (const move of [
      () => r.tilt(12), () => r.roll(1), () => r.press('KeyR'), () => r.press('Digit1'), () => r.press('Digit3'), () => r.press('KeyQ'),
      () => r.press('KeyX'), () => r.hold('KeyA', 3), () => r.aimAt(0.7 * forge.lengthM(r.store.piece().shape)),
    ]) {
      move();
      count();
      frames(25);
    }
    expect(all).toBeGreaterThan(before);
    expect(most).toBeLessThanOrEqual(18);
  });
});

describe('while the aim moves the line has the numbers of the spot under it, and no step from another one (finding 9)', () => {
  it('sweeps along a bar', () => {
    const r = rigWith(forge.createStock(STOCK), 'Knife');
    r.aimAt(0.2);
    expect(advice(r.read())).toMatch(/strike/);
    const { shape } = r.store.piece();
    let stations = 0, last = stationAt(shape, 0.2);
    for (let k = 0; k < 60; k++) {
      const line = advice(r.aim(0.003 / AIM_M_PER_PX)), i = stationAt(shape, r.aimM());
      if (i !== last) {
        last = i;
        stations++;
        expect(line, `station ${i}`).not.toMatch(/strike|press|Q/);
      }
      const { thicknessErrM } = compareStation(shape, 'Knife', i)!;
      expect(line, `station ${i}`).toMatch(new RegExp(`^${Math.round(thicknessErrM * 1000)} mm too thick`));
    }
    expect(stations).toBeGreaterThan(8);
  });

  it('a place to go stays where it is on the bar, and its distance follows the aim', () => {
    const r = rigWith(forge.createStock(STOCK), 'Knife');
    r.aimAt(0.02);
    const cm = (hud: StationHud) => Number(/the most to do is (\d+) cm toward the free end/.exec(advice(hud))?.[1]);
    const from = r.aimM(), told = cm(r.read());
    expect(told).toBeGreaterThan(8);
    for (let k = 1; k <= 8; k++) {
      const now = cm(r.aim(0.01 / AIM_M_PER_PX));
      expect(Math.abs(now - (told - (r.aimM() - from) * 100))).toBeLessThanOrEqual(1);
    }
  });
});

describe('a bar rolled off square: the line knows what Q does (finding 7)', () => {
  const guides: Pattern[] = ['Knife', 'Paddle', 'Spatula', 'Short sword', 'Chisel'];
  it.each(guides.flatMap((guide) => [20, 40, 50, 60, 80].map((deg) => [guide, deg] as const)))('%s, fresh stock at %i°', (guide, deg) => {
    const r = rigWith(forge.createStock(STOCK), guide);
    r.roll(deg / 10);
    const line = advice(r.read());
    // Before, "As near the guide as the hammer gets it" on a bar 13 to 15 mm too thick.
    expect(line).not.toContain(AS_NEAR_AS_IT_GETS);
    const [, turns = '', lie] = /here: (?:(Q twice|Q), then )?(?:.*, then )?(?:R.* for the peen .*, then )?strike (.*)$/.exec(line) ?? [];
    expect(lie, line).toBeDefined();
    for (let q = { '': 0, Q: 1, 'Q twice': 2 }[turns]!; q > 0; q--) r.press('KeyQ');
    const then = r.read();
    // Turned as told, the side it named is up, and no more turns are asked for.
    expect(advice(then), line).not.toMatch(/Q/);
    expect(advice(then), line).toMatch(new RegExp(`strike ${lie}$`));
  });
});

describe('a span already short of the guide is not squeezed further (finding 18)', () => {
  it('too thin and too narrow at the aim: the line does not say to strike it flat', () => {
    const shape = forge.createStock(STOCK);
    // The blade as in the review: under its thickness by 1.5 mm and narrow, its neighbours still thick.
    for (let i = HANDLE_TO + 1; i < N; i++) setStation(shape, 'Knife', i, Math.abs(i - 29) <= 1 ? 0.85 : 1.25, 0.85);
    const { thicknessErrM } = compareStation(shape, 'Knife', 29)!;
    expect(thicknessErrM).toBeLessThan(-0.001);
    const r = rigWith(shape, 'Knife');
    r.aimAt(middleOf(shape, 29));
    expect(advice(r.read())).toMatch(/^Leave it here|strike the edge/);
  });
});

describe('the last line goes by what is left (finding 13)', () => {
  const last = (thickness: number, width: number, at = [30, 34]) => {
    const shape = forge.createStock(STOCK);
    for (let i = HANDLE_TO + 1; i < N; i++) {
      const off = i >= at[0]! && i <= at[1]!;
      setStation(shape, 'Spatula', i, off ? thickness : 1, off ? width : 1);
    }
    const r = rigWith(shape, 'Spatula');
    r.aimAt(middleOf(shape, 32));
    return advice(r.read());
  };

  it('on the guide: only that it is done', () => {
    expect(last(1, 1)).toBe(AS_NEAR_AS_IT_GETS);
  });

  it('metal missing: that nothing puts it back, and nothing about grinding', () => {
    const line = last(0.8, 0.8);
    expect(line).toMatch(new RegExp(`^${AS_NEAR_AS_IT_GETS}\\. .*too thin or too narrow`));
    expect(line).not.toMatch(/ground|bench/);
  });
});
