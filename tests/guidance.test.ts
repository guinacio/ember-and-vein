import { describe, expect, it } from 'vitest';
import type { BilletShape, Pattern } from '../src/contracts/billet';
import { BILLET, STOCK } from '../src/contracts/constants';
import { GUIDE_MARKS } from '../src/contracts/presentation';
import { forge } from '../src/forge';
import { compareStation, dimensions, fit, measure, patterns, profile, reachableTarget } from '../src/forge/patterns';
import { at, sectionArea } from '../src/forge/shape';
import { STRIKE } from '../src/forge/tuning';
import {
  adviceFor, AS_NEAR_AS_IT_GETS, BY_TONGS_ADVICE, DONE, freehandAdvice, PARTING_ADVICE, PARTING_WEB_M, partingNear, fitText, guideAwayRemark, guideRemark, HEAT_ADVICE, markAt, markIndex, markOf, nextGuide, sideUp, stationStatus, toleranceM,
  type AdviceFacts, type BetterSpot, type CoachedBlow, type Coaching, type GuideNumbers,
} from '../src/game/guidance';
import type { HammerDie } from '../src/game/hammering';
import { greedySmith, hotState } from './helpers/smith';

const N = BILLET.stations;
const R = BILLET.radial;
const FIRST = Math.ceil(N * 0.42) + 1;

/** Station `i` set to a `width` by `height` rectangle, its length drawn out to keep the volume, as forging would. */
function setStation(shape: BilletShape, i: number, width: number, height: number): void {
  const volume = sectionArea(shape.section, i) * shape.ds[i]!;
  const part = forge.createStock({ ...STOCK, widthM: width, thicknessM: height });
  for (let j = 0; j < R; j++) {
    shape.section[at(i, j)] = part.section[at(i, j)]!;
    shape.section[at(i, j) + 1] = part.section[at(i, j) + 1]!;
  }
  shape.ds[i] = volume / (width * height);
}

/** A bar whose every scored station is exactly the section a hammer can reach for `pattern`. */
function worked(pattern: Pattern): BilletShape {
  const shape = forge.createStock(STOCK);
  for (let i = FIRST; i < N; i++) {
    const target = reachableTarget(shape, pattern, i);
    setStation(shape, i, target.width, target.height);
  }
  return shape;
}

const numbers = (over: Partial<GuideNumbers> = {}): GuideNumbers => ({
  thicknessErrM: 0, widthErrM: 0, targetThicknessM: 0.008, targetWidthM: 0.03, unreachable: false, ...over,
});

/** No blow anywhere brings the bar nearer. */
const DONE_HERE: Coaching = { do: 'done', over: false, short: false, bent: false };
const blow = (die: HammerDie, over: Partial<CoachedBlow> = {}): Coaching => ({ do: 'strike', die, power: 3, quarters: 0, lie: 'flat', ...over });
const go = (over: Partial<BetterSpot>): Coaching => ({ do: 'go', moveM: 0, underTongs: false, slide: null, ...over });
const facts = (over: Partial<Omit<AdviceFacts, 'numbers'>> & { numbers?: Partial<GuideNumbers> } = {}): AdviceFacts => ({
  struck: 'thickness', hammer: 'face', heat: 'ok', coaching: DONE_HERE, ...over, numbers: numbers(over.numbers),
});

describe('forge/patterns: the comparison against the guide', () => {
  it('has no comparison for the handle', () => {
    const bar = forge.createStock(STOCK);
    for (const pattern of patterns) expect(compareStation(bar, pattern, 0)).toBeNull();
    expect(compareStation(bar, 'Paddle', FIRST - 1)).toBeNull();
    expect(compareStation(bar, 'Paddle', FIRST)).not.toBeNull();
  });

  it('reads signed errors on stock: positive is thicker or wider than the guide', () => {
    const bar = forge.createStock(STOCK);
    const guide = profile('Paddle', 30);
    const c = compareStation(bar, 'Paddle', 30)!;
    expect(c.thicknessErrM).toBeCloseTo(STOCK.thicknessM - guide.height, 6);
    expect(c.widthErrM).toBeCloseTo(STOCK.widthM - guide.width, 6);
    expect(c.thicknessErrM).toBeGreaterThan(0);
    expect(c.unreachable).toBe(false);
    // The Spatula's blade is wider than the stock: stock is too narrow there, and too thick.
    const blade = compareStation(bar, 'Spatula', 44)!;
    expect(blade.widthErrM).toBeLessThan(0);
    expect(blade.thicknessErrM).toBeGreaterThan(0);
  });

  it('marks as unreachable only the guide section finer than a hammer can draw', () => {
    const bar = forge.createStock(STOCK);
    const stockFloor = (STOCK.widthM * STOCK.thicknessM * (STOCK.lengthM / N)) / STRIKE.maxStationM;
    expect(stockFloor).toBeCloseTo(144e-6, 9);
    const knife = Array.from({ length: N - FIRST }, (_, k) => FIRST + k).filter((i) => compareStation(bar, 'Knife', i)!.unreachable);
    expect(knife).toEqual([47]);
    for (const i of knife) {
      const g = profile('Knife', i);
      expect(g.width * g.height).toBeLessThan(stockFloor);
    }
    // The other guides never ask for less than a hammer can draw.
    for (const pattern of ['Spatula', 'Paddle', 'Short sword'] as const) {
      for (let i = FIRST; i < N; i++) expect(compareStation(bar, pattern, i)!.unreachable).toBe(false);
    }
  });

  it('aims an unreachable station at the nearest section a hammer can reach', () => {
    const bar = forge.createStock(STOCK);
    const c = compareStation(bar, 'Knife', N - 1)!;
    const g = profile('Knife', N - 1);
    // The guide's tip is 2.9 mm wide, under the 3 mm floor, and 4 % of the stock's area, under the area floor.
    expect(g.width).toBeLessThan(STRIKE.minThicknessM);
    expect(c.targetWidthM * c.targetThicknessM).toBeCloseTo(144e-6, 9);
    expect(Math.min(c.targetWidthM, c.targetThicknessM)).toBeGreaterThanOrEqual(STRIKE.minThicknessM);
    // The floor is taken in width alone: the target is as thick as the guide the strip draws.
    expect(c.targetThicknessM).toBeCloseTo(Math.max(g.height, STRIKE.minThicknessM), 12);
  });

  // Regression (review): the area floor scaled both axes, so the Knife tip's target was 7.3 by 19.8 mm under a guide
  // drawn 8.2 mm thick, beside a station asking for 19.9 by 8.7 mm. A tip drawn to the blade's thickness, 16 by 9 mm at
  // the 25 mm cap, read "9 mm too wide, 11 mm too thin here: Q, then strike the edge".
  it('keeps the tip as thick as the blade beside it, so a tip drawn to the blade is not told it is too thin', () => {
    const bar = forge.createStock(STOCK);
    const tip = compareStation(bar, 'Knife', N - 1)!, blade = compareStation(bar, 'Knife', N - 2)!;
    expect(tip.targetThicknessM).toBeLessThanOrEqual(blade.targetThicknessM);
    expect(tip.targetWidthM).toBeLessThanOrEqual(blade.targetWidthM);
    setStation(bar, N - 1, 0.016, 0.009);
    expect(bar.ds[N - 1]).toBeCloseTo(STRIKE.maxStationM, 9);
    const drawn = compareStation(bar, 'Knife', N - 1)!;
    expect(drawn.thicknessErrM).toBeGreaterThan(0);
    expect(markOf(drawn)).toBe('thick');
    expect(adviceFor({ numbers: drawn, struck: 'thickness', hammer: 'face', heat: 'ok', coaching: { do: 'look' } })).not.toContain('too thin');
  });

  it('reads a station worked to its target as zero error', () => {
    const bar = worked('Paddle');
    for (let i = FIRST; i < N; i++) {
      const c = compareStation(bar, 'Paddle', i)!;
      expect(Math.abs(c.thicknessErrM)).toBeLessThan(1e-5);
      expect(Math.abs(c.widthErrM)).toBeLessThan(1e-5);
    }
  });
});

describe('forge/patterns: fit counts only what a hammer can reach', () => {
  /** The fit as it was before F3: against the guide itself. */
  function guideFit(shape: BilletShape, pattern: Pattern) {
    let remaining = 0, total = 0;
    const diff = (w: number, h: number, cw: number, ch: number) => {
      const u = Math.log(w / cw), v = Math.log(h / ch);
      return Math.max(Math.abs(u), Math.abs(v), Math.abs(u + v));
    };
    for (let i = FIRST; i < N; i++) {
      const g = profile(pattern, i), c = dimensions(shape, i);
      total += diff(g.width, g.height, STOCK.widthM, STOCK.thicknessM);
      remaining += diff(g.width, g.height, c.width, c.height);
    }
    return Math.max(0, 1 - remaining / total);
  }

  it('is unchanged where nothing is out of reach', () => {
    for (const pattern of ['Spatula', 'Paddle', 'Short sword'] as const) {
      expect(fit(forge.createStock(STOCK), pattern)).toBeCloseTo(guideFit(forge.createStock(STOCK), pattern), 9);
      const smith = greedySmith((s) => guideFit(s, pattern), { maxBlows: 12, stride: 3, energies: [30, 90] });
      expect(fit(smith.shape, pattern)).toBeCloseTo(guideFit(smith.shape, pattern), 9);
    }
  });

  it('reads 0 on stock and 100 % on a bar worked to the reachable target, even where the guide is not reachable', () => {
    for (const pattern of patterns) {
      expect(fit(forge.createStock(STOCK), pattern)).toBeCloseTo(0, 9);
      expect(fit(worked(pattern), pattern)).toBeGreaterThan(0.999);
    }
    // For the Knife the guide itself is out of reach at the tip, so the old fit could never read 100 %.
    expect(guideFit(worked('Knife'), 'Knife')).toBeLessThan(0.999);
  });

  it('is measured in one pass, to the last digit what the sums gave one station and one guide at a time', () => {
    // As `fit` and `squaredError` were written before the anvil called them for every trial blow (review of round 6).
    const floorM2 = STOCK.widthM * STOCK.thicknessM * (STOCK.lengthM / N) / STRIKE.maxStationM;
    const summed = (shape: BilletShape, pattern: Pattern) => {
      let remaining = 0, total = 0, squares = 0;
      for (let i = FIRST; i < N; i++) {
        const guide = profile(pattern, i), current = dimensions(shape, i), target = reachableTarget(shape, pattern, i);
        const height = Math.max(guide.height, STRIKE.minThicknessM);
        let width = Math.max(guide.width, STRIKE.minThicknessM);
        if (width * height < floorM2) width = floorM2 / height;
        total += Math.max(Math.abs(Math.log(width / STOCK.widthM)), Math.abs(Math.log(height / STOCK.thicknessM)),
          Math.abs(Math.log(width * height / (STOCK.widthM * STOCK.thicknessM))));
        const u = Math.log(target.width / current.width), v = Math.log(target.height / current.height);
        remaining += Math.max(Math.abs(u), Math.abs(v), Math.abs(u + v));
        squares += u * u + v * v;
      }
      return { fit: Math.max(0, 1 - remaining / total), squaredError: squares / (N - FIRST) };
    };
    for (const pattern of [...patterns, 'Chisel'] as const) {
      const bar = forge.createStock(STOCK);
      for (let blow = 0; blow < 12; blow++) {
        expect(measure(bar, pattern), `${pattern} after ${blow} blows`).toEqual(summed(bar, pattern));
        forge.applyStrike(bar, hotState(1300), { atM: 0.15 + 0.012 * blow, rollRad: (blow % 3) * Math.PI / 2, energyJ: 60, hammer: blow % 2 ? 'peen' : 'face' }, STOCK.carbonPct);
      }
    }
  });

  it('does not let the area floor move with the bar: drawing a station out keeps its volume, so its floor', () => {
    const bar = forge.createStock(STOCK);
    const before = reachableTarget(bar, 'Knife', N - 1);
    setStation(bar, N - 1, 0.012, 0.012);
    const after = reachableTarget(bar, 'Knife', N - 1);
    expect(after.width * after.height).toBeCloseTo(before.width * before.height, 8);
  });
});

describe('game/guidance: marks', () => {
  it('maps every case to a mark of the frozen list', () => {
    const tol = toleranceM(0.008);
    expect(markOf(null)).toBe('none');
    expect(markOf(numbers())).toBe('done');
    expect(markOf(numbers({ thicknessErrM: 0.006 }))).toBe('thick');
    expect(markOf(numbers({ widthErrM: 0.009 }))).toBe('wide');
    expect(markOf(numbers({ thicknessErrM: 0.006, widthErrM: 0.009 }))).toBe('thickWide');
    expect(markOf(numbers({ thicknessErrM: -0.003 }))).toBe('thin');
    expect(markOf(numbers({ widthErrM: -0.004 }))).toBe('thin');
    // Too wide is still work when the section is smaller than any done one: the edge blow narrows it and gives some
    // thickness back. Only over on neither axis is it past the guide.
    expect(markOf(numbers({ thicknessErrM: -0.003, widthErrM: 0.01 }))).toBe('wide');
    // Over on one axis and under on the other with metal to spare is work, not over-work.
    expect(markOf(numbers({ thicknessErrM: 0.016, widthErrM: -0.006 }))).toBe('thick');
    expect(markOf(numbers({ thicknessErrM: -0.002, widthErrM: 0.03 }))).toBe('wide');
    // Within tolerance either side reads done.
    expect(markOf(numbers({ thicknessErrM: tol * 0.9, widthErrM: -tol * 0.9 }))).toBe('done');
    // Out of reach: still hammer work while it is thick, cut work once it is at the reachable section.
    expect(markOf(numbers({ unreachable: true }))).toBe('cut');
    expect(markOf(numbers({ unreachable: true, thicknessErrM: 0.006 }))).toBe('thick');
    for (const mark of GUIDE_MARKS) expect(markAt(markIndex(mark))).toBe(mark);
    expect(markAt(99)).toBe('none');
  });

  it('marks the stations of a bar worked to its target done, and the Knife tip cut', () => {
    for (const pattern of patterns) {
      const bar = worked(pattern);
      const marks = Array.from({ length: N }, (_, i) => markOf(compareStation(bar, pattern, i)));
      expect(marks.slice(0, FIRST)).toEqual(new Array(FIRST).fill('none'));
      expect(new Set(marks.slice(FIRST))).toEqual(new Set(pattern === 'Knife' ? ['done', 'cut'] : ['done']));
    }
    const knife = worked('Knife');
    expect([46, 47].map((i) => markOf(compareStation(knife, 'Knife', i)))).toEqual(['done', 'cut']);
  });

  // Regression (GPU harness, 2026-12-13): fresh 24 mm stock under the Knife guide read "too thin" along the blade
  // ("22 mm too narrow here: a flat blow widens it, but only by thinning it"). It is too thick and too narrow, and
  // striking flat is exactly the work: nothing a smith has not yet touched can be over-worked.
  it('never calls fresh stock over-worked under any guide', () => {
    for (const pattern of patterns) {
      const bar = forge.createStock(STOCK);
      for (let i = FIRST; i < N; i++) expect(markOf(compareStation(bar, pattern, i)), `${pattern} ${i}`).not.toBe('thin');
    }
  });

  // Regression (review): two blows later the same complaint came back. Two flat 60 J blows left Knife station 24 at
  // 26.5 by 19.7 mm against 47.8 by 12.2, still 7.5 mm too thick, and an area rule marked it over-worked ("21 mm too
  // narrow here: a flat blow widens it, but only by thinning it") while the same flat blow kept raising the fit.
  it('keeps calling a blade station too thick while flat blows are still thinning it', () => {
    const bar = forge.createStock(STOCK);
    const i = 24;
    const atM = bar.ds.slice(0, i).reduce((sum, ds) => sum + ds, 0) + bar.ds[i]! / 2;
    for (let blow = 0; blow < 2; blow++) {
      forge.applyStrike(bar, hotState(1250), { atM, rollRad: 0, energyJ: 60, hammer: 'face' }, STOCK.carbonPct);
    }
    const c = compareStation(bar, 'Knife', i)!;
    expect(c.thicknessErrM).toBeGreaterThan(0.005);
    expect(c.widthErrM).toBeLessThan(-0.01);
    expect(markOf(c)).toBe('thick');
  });

  it('never calls fresh stock cut work, and calls the handle none', () => {
    for (const pattern of patterns) {
      const bar = forge.createStock(STOCK);
      for (let i = 0; i < N; i++) {
        const mark = markOf(compareStation(bar, pattern, i));
        expect(i < FIRST ? mark === 'none' : mark !== 'cut' && mark !== 'none').toBe(true);
      }
    }
  });

  it('names the status the heat line carries', () => {
    expect(stationStatus('none')).toBe('Outside pattern');
    expect(stationStatus('done')).toBe('Matched here');
    for (const mark of ['thick', 'wide', 'thickWide', 'thin', 'cut'] as const) expect(stationStatus(mark)).toBe('Workable');
  });
});

describe('game/guidance: the tolerance a smith can reach', () => {
  it('is wider than one light blow moves a section and narrower than a heavy one', () => {
    // 15 J at 1200 K on a 30 by 8 mm section: the finest step a smith has.
    const blow = (energyJ: number, tempK = 1200) => {
      const bar = forge.createStock({ ...STOCK, widthM: 0.03, thicknessM: 0.008 });
      forge.applyStrike(bar, hotState(tempK), { atM: 0.2, rollRad: 0, energyJ, hammer: 'face' }, STOCK.carbonPct);
      const i = 32;
      return 0.008 - dimensions(bar, i).height;
    };
    const light = blow(15), heavy = blow(90);
    expect(light).toBeGreaterThan(0);
    expect(light).toBeLessThanOrEqual(toleranceM(0.008) * 1.01);
    expect(heavy).toBeGreaterThan(toleranceM(0.008));
    // The old rule, 1 % of the log, asked for less than a tenth of a millimetre of a 8 mm blade.
    expect(0.008 * 0.01).toBeLessThan(DONE.floorM / 5);
  });

  it('is met by a one-blow-lookahead smith on a good share of the Short sword, which the 1 % rule hardly allows', () => {
    const smith = greedySmith((s) => fit(s, 'Short sword'));
    const marks = Array.from({ length: N }, (_, i) => markOf(compareStation(smith.shape, 'Short sword', i)));
    const done = marks.filter((m) => m === 'done').length;
    const oldDone = Array.from({ length: N }, (_, i) => compareStation(smith.shape, 'Short sword', i))
      .filter((c) => c && Math.max(Math.abs(Math.log(1 + c.thicknessErrM / c.targetThicknessM)),
        Math.abs(Math.log(1 + c.widthErrM / c.targetWidthM))) < 0.01).length;
    expect(done).toBeGreaterThanOrEqual(10);
    expect(oldDone).toBeLessThan(done);
  }, 60_000);
});

describe('game/guidance: advice', () => {
  it('at the handle, outside the guide, says only where the work is, or that there is none', () => {
    const handle = (coaching: Coaching, heat: AdviceFacts['heat'] = 'ok') => adviceFor({ ...facts({ coaching, heat }), numbers: null });
    expect(handle({ do: 'look' })).toBeNull();
    expect(handle(blow('face'))).toBeNull();
    expect(handle({ do: 'look' }, 'cold')).toBeNull();
    expect(handle(go({ moveM: 0.1 }))).toBe('Outside the guide: the most to do is 10 cm toward the free end');
    expect(handle(go({ moveM: 0.1 }), 'cold')).toBe('Outside the guide: the most to do is 10 cm toward the free end');
    expect(handle(DONE_HERE)).toBe(AS_NEAR_AS_IT_GETS);
    expect(handle(DONE_HERE, 'cold')).toBeNull();
  });

  it('names the errors here, then the keys to the blow found by trial, in the order they are pressed (round 6 F8)', () => {
    const thick = { thicknessErrM: 0.013, widthErrM: -0.022, targetThicknessM: 0.011, targetWidthM: 0.046 };
    const say = (coaching: Coaching, over: Parameters<typeof facts>[0] = {}) => adviceFor(facts({ numbers: thick, coaching, ...over }));
    expect(say(blow('face'))).toBe('13 mm too thick, 22 mm too narrow here: strike flat');
    expect(say(blow('peenAlong'))).toBe('13 mm too thick, 22 mm too narrow here: R twice for the peen along the bar, then strike flat');
    expect(say(blow('peenAlong'), { hammer: 'peenAcross' })).toContain(': R for the peen along the bar, then strike flat');
    expect(say(blow('peenAlong'), { hammer: 'peenAlong' })).toContain('here: strike flat');
    expect(say(blow('face', { quarters: 1, lie: 'edge' }))).toContain(': Q, then strike the edge');
    expect(say(blow('face', { quarters: 2 }))).toContain(': Q twice, then strike flat');
    expect(say(blow('peenAcross', { quarters: 1, lie: 'edge', power: 1 }))).toContain(': Q, then R for the peen across the bar, then press 1, then strike the edge');
    // The key in hand is not named again.
    expect(say(blow('face', { power: 2 }), { power: 2 })).toContain('here: strike flat');
    expect(say(blow('face'), { power: 2 })).toContain('here: press 3, then strike flat');
  });

  it('while the blows are still being tried, the numbers stand alone', () => {
    expect(adviceFor(facts({ numbers: { thicknessErrM: 0.013 }, coaching: { do: 'look' } }))).toBe('13 mm too thick here');
    expect(adviceFor(facts({ coaching: { do: 'look' } }))).toBe('On the guide here');
  });

  it('a spot on the guide says so, also when a blow there mends its neighbours', () => {
    expect(adviceFor(facts({ coaching: blow('face') }))).toBe('On the guide here: strike flat');
    expect(adviceFor(facts({ numbers: { thicknessErrM: -0.003, widthErrM: 0.004 }, coaching: blow('face', { quarters: 1, lie: 'edge' }) })))
      .toBe('3 mm too thin, 4 mm too wide here: Q, then strike the edge');
  });

  it('with better work elsewhere it says where, and the key that puts the anvil or the hammer in reach of it', () => {
    expect(adviceFor(facts({ coaching: go({ moveM: 0.062 }) }))).toBe('Leave it here: the most to do is 6 cm toward the free end');
    expect(adviceFor(facts({ coaching: go({ moveM: -0.004 }) }))).toBe('Leave it here: the most to do is 1 cm toward the tongs');
    expect(adviceFor(facts({ coaching: go({ moveM: 0.16, slide: 'A' }) })))
      .toBe('Leave it here: the most to do is 16 cm toward the free end. Hold A to slide it back over the face');
    expect(adviceFor(facts({ coaching: go({ moveM: -0.1, underTongs: true }) })))
      .toBe("Leave it here: the most to do is in the tongs' jaws. Take the other end in them (tap G)");
  });

  it('with no blow left anywhere, the words go by what is left: the bench takes metal off, and nothing puts any back', () => {
    const left = (over: boolean, short: boolean) => adviceFor(facts({ coaching: { do: 'done', over, short, bent: false } }))!;
    for (const [over, short] of [[false, false], [true, false], [false, true], [true, true]] as const) {
      expect(left(over, short)).toMatch(new RegExp(`^${AS_NEAR_AS_IT_GETS}`));
      expect(/ground at the bench/.test(left(over, short))).toBe(over);
      expect(/nothing puts that metal back/.test(left(over, short))).toBe(short);
      // Two short sentences at most.
      expect(left(over, short).split('. ').length).toBeLessThanOrEqual(2);
    }
  });

  it('on a bent bar the hammer is not done for good: what stands over may only be out of its reach', () => {
    const left = (over: boolean) => adviceFor(facts({ coaching: { do: 'done', over, short: false, bent: true } }))!;
    expect(left(true)).toBe(`${AS_NEAR_AS_IT_GETS} while it is bent: strike it straight to go on, or cut and grind what stands over at the bench`);
    expect(left(false)).toBe(AS_NEAR_AS_IT_GETS);
  });

  it('yields to the heat in the cooling band and when the steel is too cold', () => {
    const off = { numbers: { thicknessErrM: 0.006 } };
    expect(adviceFor(facts({ ...off, heat: 'cooling' }))).toBe(HEAT_ADVICE.cooling);
    expect(adviceFor(facts({ ...off, heat: 'cold' }))).toBe(HEAT_ADVICE.cold);
    expect(adviceFor(facts({ heat: 'cooling', numbers: { unreachable: true } }))).toBe(HEAT_ADVICE.cooling);
    expect(adviceFor(facts({ ...off, heat: 'ok', coaching: blow('face') }))).toContain('too thick');
  });

  it('by the tongs, where the fire does not reach, says to take the other end', () => {
    const near = { numbers: { thicknessErrM: 0.006 }, byTongs: true };
    expect(adviceFor(facts({ ...near, heat: 'cold' }))).toBe(BY_TONGS_ADVICE.cold);
    expect(adviceFor(facts({ ...near, heat: 'cooling' }))).toBe(BY_TONGS_ADVICE.cooling);
    expect(adviceFor(facts({ ...near, heat: 'ok', coaching: blow('face') }))).toContain('too thick');
  });
});

describe('game/guidance: the fit text', () => {
  it('prints one decimal and the change since the last blow', () => {
    expect(fitText(23.4, 1.2)).toBe('23.4% fit (+1.2)');
    expect(fitText(22.2, -0.8)).toBe('22.2% fit (-0.8)');
    expect(fitText(23, null)).toBe('23.0% fit');
    expect(fitText(23, 0)).toBe('23.0% fit');
    expect(fitText(23, 0.01)).toBe('23.0% fit');
  });
});

describe('what each guide can reach by hammering (a fit-greedy smith at working heat)', () => {
  // Measured with one-blow lookahead, flat and on edge, face and peen, 15 to 90 J, at 1200 K. Before F3 the Knife
  // read 67.5 %; the others had nothing out of reach and are unchanged. The Spatula, Paddle and Knife stop short of
  // 100 % because a face blow sends half its strain into length (the width-versus-length limit), not for want of
  // reach; F3 does not move that. Strike v2 phase A lowered them (Spatula 79.0, Paddle 85.2, Knife 72.6 % before).
  // Part of it is the lifted strain cap, which lets the heaviest blows on hot thin metal draw further (with the old
  // 0.25 cap: Spatula 74.9, Knife 70.6 %); the rest is the friction hill, under which a thin wide section resists.
  // With no die that spreads the bar, the greedy smith lengthens what it cannot widen back. These blows carry no die
  // (the fixed shares).
  it.each([
    ['Spatula', 70, 71.5],
    ['Paddle', 74, 75.5],
    ['Knife', 68.5, 70],
    ['Short sword', 95, 97],
  ] as const)('%s plateaus at %s to %s %%', (pattern, low, high) => {
    const smith = greedySmith((s) => fit(s, pattern));
    expect(smith.score * 100).toBeGreaterThanOrEqual(low);
    expect(smith.score * 100).toBeLessThanOrEqual(high);
    // Nothing the smith does can leave the bar thinner than the floor.
    for (let i = 0; i < N; i++) {
      const c = dimensions(smith.shape, i);
      expect(Math.min(c.width, c.height)).toBeGreaterThanOrEqual(STRIKE.minThicknessM * 0.999);
    }
  }, 120_000);
});

describe('the guide cycle', () => {
  const guides = ['Spatula', 'Paddle', 'Knife', 'Short sword'] as const;

  it('goes through the guides, then to Freehand (null), then round again', () => {
    expect(nextGuide(guides, null)).toBe('Spatula');
    expect(nextGuide(guides, 'Knife')).toBe('Short sword');
    expect(nextGuide(guides, 'Short sword')).toBeNull();
  });

  it('names the guide shown and the one P brings next', () => {
    expect(guideRemark(guides, 'Spatula')).toBe('Guide: Spatula   ·   P next: Paddle');
    expect(guideRemark(guides, 'Short sword')).toBe('Guide: Short sword   ·   P next: Freehand');
    expect(guideRemark(guides, null)).toBe('No guide: Freehand   ·   P next: Spatula');
  });

  // docs/18 U4: with the bar in the tongs at the anvil, "Guides are picked at the anvil." read as false.
  it('answers P with the bar off the anvil by the way there from where it is, and is silent on the anvil', () => {
    expect(guideAwayRemark('anvil')).toBeNull();
    expect(guideAwayRemark('held')).toBe('Lay the bar on the anvil (E), then P picks a guide.');
    for (const at of ['vise', 'grindstone'] as const) {
      expect(guideAwayRemark(at)).toBe('Take the piece out (E) and lay it on the anvil: P picks a guide there.');
    }
    expect(guideAwayRemark('rack')).toBe('Take the bar from the rack and lay it on the anvil: P picks a guide there.');
    expect(guideAwayRemark('oil')).toBe('Take the bar from the oil pot and lay it on the anvil: P picks a guide there.');
    const places = ['rack', 'held', 'hearth', 'tub', 'oil', 'plate', 'vise', 'grindstone'] as const;
    for (const at of places) {
      expect(guideAwayRemark(at)).toMatch(/lay (it|the bar) on the anvil/i);
      expect(guideAwayRemark(at)).not.toMatch(/undefined|Guides are picked at the anvil/);
    }
  });

  // docs/18 review: in the inspect view the bar is held too, but E there first ends the inspection.
  it('held while inspecting, names leaving the inspection (I or E) before E lays the bar on the anvil', () => {
    expect(guideAwayRemark('held', true))
      .toBe('Put the bar down from inspecting (I or E), lay it on the anvil (E), then P picks a guide.');
    expect(guideAwayRemark('held', false)).toBe('Lay the bar on the anvil (E), then P picks a guide.');
    expect(guideAwayRemark('held')).toBe(guideAwayRemark('held', false));
    expect(guideAwayRemark('anvil', true)).toBeNull();
  });
});

describe('advice names the face that is up, as the strip title does (round 3b item 2)', () => {
  it('a section near square: the thickness struck flat, the width on edge', () => {
    expect(sideUp(null, 'thickness')).toBe('flat');
    expect(sideUp(null, 'width')).toBe('edge');
  });

  it('an oblong one: by the face that is up, whichever axis of the guide that is', () => {
    expect(sideUp('flat', 'width')).toBe('flat');
    expect(sideUp('edge', 'thickness')).toBe('edge');
  });
});

describe('a hair from parting (strike v2 phase C, docs/17 §4.6; round 4, item 2)', () => {
  // A blade guide 2 mm thick here, the bar 1.5 mm: under every key's parting web but the lightest along the bar.
  const thin = { targetThicknessM: 0.002, thicknessErrM: -0.0005, targetWidthM: 0.03, widthErrM: 0 };
  const PEENS = ['peenAcross', 'peenAlong'] as const;

  it('under the peen, either way, a web the next full blow could part says so, whatever the guide asks', () => {
    for (const hammer of PEENS) {
      expect(adviceFor(facts({ hammer, numbers: thin }))).toBe(PARTING_ADVICE);
      // Too thick against a thinner guide, or on it: still a hair from parting.
      expect(adviceFor(facts({ hammer, numbers: { ...thin, targetThicknessM: 0.001, thicknessErrM: 0.0005 } }))).toBe(PARTING_ADVICE);
    }
  });

  it("warns at each key's own web, from the table the forge measures (tests/parting-web.test.ts)", () => {
    for (const power of [1, 2, 3] as const) {
      for (const hammer of PEENS) {
        const at = PARTING_WEB_M[power][hammer];
        const web = (m: number) => ({ ...thin, thicknessErrM: m - thin.targetThicknessM });
        expect(adviceFor(facts({ hammer, power, numbers: web(at) }))).toBe(PARTING_ADVICE);
        expect(adviceFor(facts({ hammer, power, numbers: web(at + 0.0001) }))).not.toBe(PARTING_ADVICE);
        expect(partingNear(hammer, at, power)).toBe(true);
        expect(partingNear(hammer, at + 0.0001, power)).toBe(false);
      }
    }
    // Key 2 does not part 1.75 mm; the full swing can (round 4 review: keys 1 and 2 are alike). Omitted, the key is
    // the full swing.
    const web175 = { ...thin, thicknessErrM: 0.00175 - thin.targetThicknessM };
    expect(adviceFor(facts({ hammer: 'peenAlong', power: 2, numbers: web175 }))).not.toBe(PARTING_ADVICE);
    expect(adviceFor(facts({ hammer: 'peenAlong', power: 3, numbers: web175 }))).toBe(PARTING_ADVICE);
    expect(partingNear('peenAlong', 0.0015)).toBe(partingNear('peenAlong', 0.0015, 3));
  });

  it('reads the web the die reaches when it is given, not only the station at the aim', () => {
    const aim = { ...thin, thicknessErrM: 0.0004 };
    expect(adviceFor(facts({ hammer: 'peenAcross', numbers: aim }))).not.toBe(PARTING_ADVICE);
    expect(adviceFor(facts({ hammer: 'peenAcross', numbers: aim, webM: 0.0015 }))).toBe(PARTING_ADVICE);
  });

  it('reads the section along the blow: on edge, the width', () => {
    const edge = { targetThicknessM: 0.002, thicknessErrM: 0, targetWidthM: 0.0015, widthErrM: 0 };
    expect(adviceFor(facts({ hammer: 'peenAcross', struck: 'width', numbers: edge }))).toBe(PARTING_ADVICE);
    // Flat, the thickness is struck: 2 mm, which no blow parts.
    expect(adviceFor(facts({ hammer: 'peenAcross', struck: 'thickness', numbers: edge }))).not.toBe(PARTING_ADVICE);
  });

  it('the face never says it, and a web a blow cannot part is advised as before', () => {
    expect(adviceFor(facts({ hammer: 'face', numbers: thin }))).not.toBe(PARTING_ADVICE);
    expect(partingNear('face', 0.0013)).toBe(false);
    // The old 2.5 mm: no key parts it in one blow, so the line gives the guide's advice.
    expect(adviceFor(facts({ hammer: 'peenAcross', numbers: { ...thin, thicknessErrM: 0.0005 } }))).not.toBe(PARTING_ADVICE);
  });

  it('too cold comes first, then the parting warning, then the cooling words (review of strike v2 C, item 3)', () => {
    // In the cooling band a hot web still parts: the warning is not hidden behind "strike now".
    for (const hammer of PEENS) {
      expect(adviceFor(facts({ hammer, numbers: thin, heat: 'cooling' }))).toBe(PARTING_ADVICE);
      // Too cold, a blow moves little and may crack: reheat comes first.
      expect(adviceFor(facts({ hammer, numbers: thin, heat: 'cold' }))).toBe(HEAT_ADVICE.cold);
    }
    // Under the face a thin web is not a hair from parting: cooling says cooling.
    expect(adviceFor(facts({ hammer: 'face', numbers: thin, heat: 'cooling' }))).toBe(HEAT_ADVICE.cooling);
  });
});

describe('Freehand shows the parting warning too (round 4, item 2a)', () => {
  it('under either peen, when the next blow at the key in use could part the web, and nothing else', () => {
    for (const hammer of ['peenAcross', 'peenAlong'] as const) {
      for (const power of [1, 2, 3] as const) {
        const at = PARTING_WEB_M[power][hammer];
        expect(freehandAdvice({ hammer, webM: at, power })).toBe(PARTING_ADVICE);
        expect(freehandAdvice({ hammer, webM: at + 0.0001, power })).toBeNull();
      }
      expect(freehandAdvice({ hammer, webM: 0.0013 })).toBe(PARTING_ADVICE);
      expect(freehandAdvice({ hammer, webM: 0.024 })).toBeNull();
    }
    expect(freehandAdvice({ hammer: 'face', webM: 0.0013 })).toBeNull();
  });
});
