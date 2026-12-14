import { describe, expect, it } from 'vitest';
import type { BilletShape, Pattern } from '../src/contracts/billet';
import { BILLET, STOCK } from '../src/contracts/constants';
import { GUIDE_MARKS } from '../src/contracts/presentation';
import { forge } from '../src/forge';
import { compareStation, dimensions, fit, patterns, profile, reachableTarget } from '../src/forge/patterns';
import { at, sectionArea } from '../src/forge/shape';
import { STRIKE } from '../src/forge/tuning';
import {
  adviceFor, DONE, freehandAdvice, lighterAdvice, PARTING_ADVICE, PARTING_WEB_M, partingNear, fitText, guideAwayRemark, guideRemark, HEAT_ADVICE, markAt, markIndex, markOf, nextGuide, stationStatus, toleranceM,
  type AdviceFacts, type GuideNumbers,
} from '../src/game/guidance';
import { adviceSpread } from '../src/core/stations/anvil';
import { blowEnergyJ, PEEN_YAW_RAD, POWER_CAPS, type HammerDie, type PowerKey } from '../src/game/hammering';
import { trialBlow } from '../src/core/stations/nextBlow';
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

const facts = (over: Partial<Omit<AdviceFacts, 'numbers'>> & { numbers?: Partial<GuideNumbers> } = {}): AdviceFacts => ({
  struck: 'thickness', hammer: 'face', heat: 'ok', tipwardWork: false, ...over, numbers: numbers(over.numbers),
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
    expect(adviceFor({ numbers: drawn, struck: 'thickness', hammer: 'face', heat: 'ok', tipwardWork: false })).not.toContain('too thin');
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
    // It wants more width than the face gives as it thins (strike v2 phase B): the peen along the bar, two R away.
    expect(adviceFor({ numbers: c, struck: 'thickness', hammer: 'face', heat: 'ok', tipwardWork: false }))
      .toMatch(/^\d+ mm too thick, \d+ mm too narrow here: R twice, the peen along the bar, spreads it as it thins/);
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
  it('says nothing at the handle', () => {
    expect(adviceFor(null)).toBeNull();
  });

  it('tells a thick station to strike flat when the bar lies flat, and to turn it first when it stands on edge', () => {
    expect(adviceFor(facts({ numbers: { thicknessErrM: 0.003 } })))
      .toBe('3 mm too thick here: strike flat, then Q and knock the width back on the edge');
    expect(adviceFor(facts({ struck: 'width', numbers: { thicknessErrM: 0.003 } })))
      .toBe('3 mm too thick here: Q, then strike flat');
  });

  it('tells a wide station to strike the edge, turning the bar first when it lies flat', () => {
    expect(adviceFor(facts({ numbers: { widthErrM: 0.003 } }))).toBe('3 mm too wide here: Q, then strike the edge');
    expect(adviceFor(facts({ struck: 'width', numbers: { widthErrM: 0.003 } }))).toBe('3 mm too wide here: strike the edge');
  });

  it('gives both orders for a section too thick and too wide', () => {
    expect(adviceFor(facts({ numbers: { thicknessErrM: 0.002, widthErrM: 0.003 } })))
      .toBe('2 mm too thick, 3 mm too wide here: strike flat, Q, strike the edge, in turn');
    expect(adviceFor(facts({ struck: 'width', numbers: { thicknessErrM: 0.002, widthErrM: 0.003 } })))
      .toBe('2 mm too thick, 3 mm too wide here: strike the edge, Q, strike flat, in turn');
  });

  it('tells stock too thick and much too narrow to spread it with the peen along the bar, counting the R presses', () => {
    const stock = { thicknessErrM: 0.013, widthErrM: -0.022, targetThicknessM: 0.011, targetWidthM: 0.046 };
    expect(adviceFor(facts({ numbers: stock })))
      .toBe('13 mm too thick, 22 mm too narrow here: R twice, the peen along the bar, spreads it as it thins');
    expect(adviceFor(facts({ struck: 'width', numbers: stock })))
      .toBe('13 mm too thick, 22 mm too narrow here: Q, then R twice, the peen along the bar, spreads it as it thins');
    expect(adviceFor(facts({ hammer: 'peenAcross', numbers: stock })))
      .toBe('13 mm too thick, 22 mm too narrow here: R, the peen along the bar, spreads it as it thins');
    expect(adviceFor(facts({ hammer: 'peenAlong', numbers: stock })))
      .toBe('13 mm too thick, 22 mm too narrow here: strike flat: the peen along the bar spreads it as it thins');
    expect(adviceFor(facts({ hammer: 'peenAlong', struck: 'width', numbers: stock })))
      .toBe('13 mm too thick, 22 mm too narrow here: Q, then strike flat: the peen along the bar spreads it as it thins');
    expect(adviceFor(facts({ numbers: { thicknessErrM: -0.002, widthErrM: 0.03 } })))
      .toBe('30 mm too wide, 2 mm too thin here: Q, then strike the edge: it thickens as it narrows');
  });

  it('keeps the face for a station that wants about as much width as the face gives, and leaves the peen out of it', () => {
    // 14 by 29 mm against 8 by 30: a little width for a lot of thickness.
    const little = { thicknessErrM: 0.006, widthErrM: -0.001 };
    expect(adviceFor(facts({ numbers: little }))).toBe('6 mm too thick, 1 mm too narrow here: strike flat: it widens as it thins');
    expect(adviceFor(facts({ struck: 'width', numbers: little })))
      .toBe('6 mm too thick, 1 mm too narrow here: Q, then strike flat: it widens as it thins');
    expect(adviceFor(facts({ hammer: 'peenAcross', numbers: little })))
      .toBe('6 mm too thick, 1 mm too narrow here: strike flat: it widens as it thins; R twice, then the face');
    expect(adviceFor(facts({ hammer: 'peenAlong', numbers: little })))
      .toBe('6 mm too thick, 1 mm too narrow here: strike flat: it widens as it thins; R, then the face');
  });

  it('says leave it where the station matches', () => {
    expect(adviceFor(facts())).toBe('On the guide here: leave it');
  });

  it('does not promise to put back what is over-worked', () => {
    const thin = adviceFor(facts({ numbers: { thicknessErrM: -0.003 } }))!;
    expect(thin).toBe('3 mm too thin here: an edge blow thickens it, but only by narrowing it');
    // The width back by the die that spreads most for the thickness it costs: the peen along the bar.
    const narrow = adviceFor(facts({ numbers: { widthErrM: -0.006 } }))!;
    expect(narrow).toBe('6 mm too narrow here: R twice, the peen along the bar, spreads it, but only by thinning it');
    expect(adviceFor(facts({ hammer: 'peenAcross', numbers: { widthErrM: -0.006 } })))
      .toBe('6 mm too narrow here: R, the peen along the bar, spreads it, but only by thinning it');
    expect(adviceFor(facts({ hammer: 'peenAlong', struck: 'width', numbers: { widthErrM: -0.006 } })))
      .toBe('6 mm too narrow here: Q, then strike flat: the peen along the bar spreads it, but only by thinning it');
    // The dead end has a way out.
    expect(adviceFor(facts({ numbers: { thicknessErrM: -0.003, widthErrM: -0.006 } })))
      .toBe('6 mm too thin and narrow here: no blow gives both back; cut it back (C, then 3 to trim, with the tang in the tongs) or start a new bar (Backspace twice)');
  });

  it('says the point is cut or ground once a hammer has gone as far as it can, and what is left while it has not', () => {
    expect(adviceFor(facts({ numbers: { unreachable: true } })))
      .toBe('Cut or grind this part at the bench: a hammer cannot draw it this fine');
    expect(adviceFor(facts({ numbers: { unreachable: true, thicknessErrM: 0.003 } })))
      .toBe('3 mm too thick here: strike flat, then Q and knock the width back on the edge; the rest is cut or ground at the bench');
  });

  it('teaches the taper: from the tip back, and the peen across the bar to draw then the face to dress', () => {
    const base = { numbers: { thicknessErrM: 0.006 } };
    expect(adviceFor(facts({ ...base, tipwardWork: true }))).toContain('; start nearer the tip');
    expect(adviceFor(facts({ ...base, tipwardWork: false }))).not.toContain('tip');
    expect(adviceFor(facts({ numbers: { thicknessErrM: 0.006 } }))).toBe(
      '6 mm too thick here: strike flat, then Q and knock the width back on the edge; R, the peen across the bar, draws faster');
    expect(adviceFor(facts({ numbers: { thicknessErrM: 0.002 } }))).not.toContain('; R');
    expect(adviceFor(facts({ hammer: 'peenAcross', numbers: { thicknessErrM: 0.006 } }))).not.toContain('; R');
    expect(adviceFor(facts({ hammer: 'peenAcross', numbers: { thicknessErrM: 0.001 + toleranceM(0.008) } })))
      .toContain('; R twice, then dress it with the face');
    // The peen along the bar spreads, which no line here wants: back to the peen across, or on to the face.
    expect(adviceFor(facts({ hammer: 'peenAlong', numbers: { thicknessErrM: 0.006 } })))
      .toContain('; R twice, the peen across the bar, draws faster');
    expect(adviceFor(facts({ hammer: 'peenAlong', numbers: { thicknessErrM: 0.002 } })))
      .toContain('; R, then the face');
    expect(adviceFor(facts({ hammer: 'peenAlong', numbers: { thicknessErrM: 0.001 + toleranceM(0.008) } })))
      .toContain('; R, then dress it with the face');
  });

  it('says dress only for the last millimetre and a half: further off, only the die to change to (review of strike v2 B)', () => {
    // 6, 4 and 2 mm too thick: not dressing, whichever peen is in hand.
    for (const thicknessErrM of [0.006, 0.004, 0.002]) {
      for (const hammer of ['peenAcross', 'peenAlong'] as const) {
        const line = adviceFor(facts({ hammer, numbers: { thicknessErrM, widthErrM: -0.001 } }))!;
        expect(line, `${hammer} ${thicknessErrM}`).not.toContain('dress');
        expect(line, `${hammer} ${thicknessErrM}`).toMatch(/; R( twice)?, then the face$/);
      }
    }
    // Within DRESS_M (1.5 mm) of the guide it is dressing.
    expect(adviceFor(facts({ hammer: 'peenAlong', numbers: { thicknessErrM: 0.0015 } })))
      .toBe('2 mm too thick here: strike flat, then Q and knock the width back on the edge; R, then dress it with the face');
  });

  it('yields to the heat in the cooling band and when the steel is too cold', () => {
    const off = { numbers: { thicknessErrM: 0.006 } };
    expect(adviceFor(facts({ ...off, heat: 'cooling' }))).toBe(HEAT_ADVICE.cooling);
    expect(adviceFor(facts({ ...off, heat: 'cold' }))).toBe(HEAT_ADVICE.cold);
    expect(adviceFor(facts({ heat: 'cooling', numbers: { unreachable: true } }))).toBe(HEAT_ADVICE.cooling);
    expect(adviceFor(facts({ ...off, heat: 'ok' }))).toContain('too thick');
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
  // Too thick and too narrow against the guide: the guide's thickness is to be struck. 10 mm narrow, not 20: at 20 the
  // station wants more spread than the face gives and the line names the peen along the bar (strike v2 phase B).
  const numbers = { thicknessErrM: .01, widthErrM: -.01, targetThicknessM: .006, targetWidthM: .04, unreachable: false };
  const say = (struck: 'thickness' | 'width', lie: 'flat' | 'edge' | null) =>
    adviceFor({ numbers, struck, lie, hammer: 'face', heat: 'ok', tipwardWork: false })!;

  it('a section near square keeps the old words: the thickness struck flat, the width on edge', () => {
    expect(say('thickness', null)).toContain(': strike flat: it widens as it thins');
    expect(say('width', null)).toContain(': Q, then strike flat: it widens as it thins');
  });

  it('edge blows have made the thickness the broad face: struck on the width it lies flat, so Q stands it on edge', () => {
    expect(say('width', 'flat')).toContain(': Q, then strike the edge: it widens as it thins');
    expect(say('thickness', 'edge')).toContain(': strike the edge: it widens as it thins');
    // And the plain case, said the same way as before.
    expect(say('thickness', 'flat')).toContain(': strike flat: it widens as it thins');
    expect(say('width', 'edge')).toContain(': Q, then strike flat: it widens as it thins');
  });

  it('the peen along the bar in hand: its spread is struck on the face up, in the same words (strike v2 phase B)', () => {
    // 20 mm narrow: more spread than the face gives, so the line names the peen along the bar.
    const narrow = { ...numbers, widthErrM: -.02 };
    const along = (struck: 'thickness' | 'width', lie: 'flat' | 'edge' | null) =>
      adviceFor({ numbers: narrow, struck, lie, hammer: 'peenAlong', heat: 'ok', tipwardWork: false })!;
    expect(along('thickness', null)).toContain(': strike flat: the peen along the bar spreads it as it thins');
    expect(along('thickness', 'edge')).toContain(': strike the edge: the peen along the bar spreads it as it thins');
    expect(along('width', 'flat')).toContain(': Q, then strike the edge: the peen along the bar spreads it as it thins');
    // Too narrow and on the guide's thickness: the same words, and the cost.
    const thin = { ...narrow, thicknessErrM: 0 };
    expect(adviceFor({ numbers: thin, struck: 'thickness', lie: 'edge', hammer: 'peenAlong', heat: 'ok', tipwardWork: false }))
      .toBe('20 mm too narrow here: strike the edge: the peen along the bar spreads it, but only by thinning it');
  });
});

describe('the line keeps the die in hand while it can still meet the need (review of strike v2 B, item 1)', () => {
  // 16 mm against 8 thick: ln 2 of thickness to lose. The width a station wants for it, as a share of that log.
  const wanting = (share: number) => ({ thicknessErrM: 0.008, widthErrM: 0.03 * Math.exp(-share * Math.log(2)) - 0.03 });
  const ALONG = /the peen along the bar/;

  it('names the peen along only past the midpoint of the two shares, and keeps it down to the share of the face', () => {
    // The stock's shares: face 0.506, peen along 0.739, midpoint 0.62.
    expect(adviceFor(facts({ hammer: 'face', numbers: wanting(0.58) }))).not.toMatch(ALONG);
    expect(adviceFor(facts({ hammer: 'face', numbers: wanting(0.66) }))).toMatch(ALONG);
    // In hand, the peen along is kept while the face would leave the station wanting more ...
    expect(adviceFor(facts({ hammer: 'peenAlong', numbers: wanting(0.58) }))).toMatch(ALONG);
    expect(adviceFor(facts({ hammer: 'peenAlong', numbers: wanting(0.52) }))).toMatch(ALONG);
    // ... and let go once the face alone gets there.
    expect(adviceFor(facts({ hammer: 'peenAlong', numbers: wanting(0.48) })))
      .toBe('8 mm too thick, 8 mm too narrow here: strike flat: it widens as it thins; R, then the face');
  });

  it('weighs the shares the forge gives at the width there: a face 38 mm across spreads 0.39, so 0.58 is for the peen', () => {
    const wide = adviceSpread(0.04, false);
    expect(wide.face).toBeCloseTo(0.391, 3);
    expect(wide.peenAlong).toBeCloseTo(0.739, 3);
    expect(adviceFor(facts({ hammer: 'face', numbers: wanting(0.58), spread: wide }))).toMatch(ALONG);
    expect(adviceFor(facts({ hammer: 'peenAlong', numbers: wanting(0.45), spread: wide }))).toMatch(ALONG);
    // On the horn's strip the face spreads as the peen along does (0.734 and 0.739): no reason to change.
    const horn = adviceSpread(0.04, true);
    expect(adviceFor(facts({ hammer: 'face', numbers: wanting(0.9), spread: horn }))).not.toMatch(ALONG);
  });

  /**
   * A player who follows the line at one station from the stock: the die it names each blow, struck through the real
   * forge with that die's yaw as the anvil sends it, at a working heat. Heavy blows while the station is more than
   * DRAW_FASTER_M (4 mm) off, light ones (digit 1, about 30 J) for the last of it, as a smith would.
   */
  function follow(pattern: Pattern, i: number) {
    const bar = forge.createStock(STOCK);
    const centre = () => bar.ds.slice(0, i).reduce((x, d) => x + d, 0) + bar.ds[i]! / 2;
    let die: HammerDie = 'face', changes = 0, thickWide = false;
    const trail: HammerDie[] = [];
    for (let blow = 0; blow < 40; blow++) {
      const n = compareStation(bar, pattern, i)!;
      const mark = markOf(n);
      if (mark === 'done' || mark === 'cut' || mark === 'thin') break;
      const struck = mark === 'thick' ? 'thickness' : mark === 'wide' ? 'width' : (thickWide = !thickWide) ? 'thickness' : 'width';
      const line: string = adviceFor({
        numbers: n, struck, lie: null, hammer: die, heat: 'ok', tipwardWork: false,
        spread: adviceSpread(n.targetWidthM + n.widthErrM, false),
      })!;
      const named: HammerDie = /the peen along the bar/.test(line) ? 'peenAlong' : /the peen across the bar/.test(line) ? 'peenAcross'
        : /the face/.test(line) ? 'face' : die;
      if (named !== die) changes++;
      die = named;
      trail.push(die);
      const worst = Math.max(Math.abs(n.thicknessErrM), Math.abs(n.widthErrM));
      forge.applyStrike(bar, hotState(1250), {
        atM: centre(), rollRad: struck === 'thickness' ? 0 : Math.PI / 2, energyJ: worst > 0.004 ? 90 : 30,
        hammer: die === 'face' ? 'face' : 'peen', die: { yawRad: die === 'peenAlong' ? PEEN_YAW_RAD.along : PEEN_YAW_RAD.across },
      }, STOCK.carbonPct);
    }
    return { changes, trail, mark: markOf(compareStation(bar, pattern, i)) };
  }

  it.each([['Short sword', 24], ['Paddle', 44]] as const)(
    '%s station %s, too thick and too narrow from the stock: two die changes, not one a blow', (pattern, i) => {
      const { changes, trail, mark } = follow(pattern, i);
      // Before: F A F A F A A (Short sword 24) and F A F A F A (Paddle 44), five changes each.
      expect(trail.length).toBeGreaterThan(4);
      expect(changes, trail.join(' ')).toBeLessThanOrEqual(2);
      // Once the line lets the peen along go it does not come back to it.
      const runs = trail.join(' ').split(/(?:face|peenAcross)/).filter((r) => r.includes('peenAlong'));
      expect(runs.length, trail.join(' ')).toBe(1);
      expect(mark).toBe('done');
    });
});

describe('the line asks for a lighter blow before a full one goes past the guide (round 4, item 3)', () => {
  const STRIKE_AS = (die: HammerDie) => ({ hammer: die === 'face' ? 'face' as const : 'peen' as const,
    die: { yawRad: die === 'peenAlong' ? PEEN_YAW_RAD.along : PEEN_YAW_RAD.across } });

  /**
   * A player who keeps the full swing (key 3, 90 J) and follows the line at one station from the stock: the die it
   * names, the turn it asks for, and a lighter key when it asks for one (then kept). The line is given what the anvil
   * gives it: the key in use, and what a full blow at each key would leave there, from trial blows through the forge
   * (`core/stations/nextBlow`). Returns the dies struck, the keys, and each blow's axis errors before it.
   */
  function followKeeping90(pattern: Pattern, i: number) {
    const bar = forge.createStock(STOCK);
    const centre = () => bar.ds.slice(0, i).reduce((x, d) => x + d, 0) + bar.ds[i]! / 2;
    let die: HammerDie = 'face', power: PowerKey = 3, changes = 0, thickWide = false;
    const trail: HammerDie[] = [], keys: PowerKey[] = [], lines: string[] = [];
    const width: number[] = [], thickness: number[] = [];
    for (let blow = 0; blow < 60; blow++) {
      const n = compareStation(bar, pattern, i)!;
      const mark = markOf(n);
      if (mark === 'done' || mark === 'cut' || mark === 'thin') break;
      const struck = mark === 'thick' ? 'thickness' : mark === 'wide' ? 'width' : (thickWide = !thickWide) ? 'thickness' : 'width';
      const rollRad = struck === 'thickness' ? 0 : Math.PI / 2;
      const afterBlow: AdviceFacts['afterBlow'] = {};
      for (const key of ['tap', 1, 2, 3] as const) {
        if (key !== 'tap' && key > power) break;
        afterBlow[key] = trialBlow(bar, hotState(1250),
          { atM: centre(), rollRad, energyJ: blowEnergyJ(key === 'tap' ? 0 : POWER_CAPS[key]), ...STRIKE_AS(die) },
          STOCK.carbonPct, pattern, i)!;
      }
      const line: string = adviceFor({
        numbers: n, struck, lie: null, hammer: die, heat: 'ok', tipwardWork: false,
        spread: adviceSpread(n.targetWidthM + n.widthErrM, false), power, afterBlow,
      })!;
      lines.push(`${line}   [t ${(n.thicknessErrM * 1000).toFixed(1)} w ${(n.widthErrM * 1000).toFixed(1)}, key ${power}, ${die}]`);
      const lighter = /^Press (\d) for a lighter blow/.exec(line);
      if (lighter) power = Number(lighter[1]) as PowerKey;
      // A tap is one short wind-up: the least blow, this once.
      const tap = /^Tap it/.test(line);
      const named: HammerDie = /the peen along the bar/.test(line) ? 'peenAlong' : /the peen across the bar/.test(line) ? 'peenAcross'
        : /the face/.test(line) ? 'face' : die;
      if (named !== die) changes++;
      die = named;
      trail.push(die);
      keys.push(power);
      thickness.push(n.thicknessErrM - Math.sign(n.thicknessErrM) * Math.min(Math.abs(n.thicknessErrM), toleranceM(n.targetThicknessM)));
      width.push(n.widthErrM - Math.sign(n.widthErrM) * Math.min(Math.abs(n.widthErrM), toleranceM(n.targetWidthM)));
      forge.applyStrike(bar, hotState(1250),
        { atM: centre(), rollRad, energyJ: blowEnergyJ(tap ? 0 : POWER_CAPS[power]), ...STRIKE_AS(die) }, STOCK.carbonPct);
    }
    return { changes, trail, keys, lines, thickness, width, mark: markOf(compareStation(bar, pattern, i)) };
  }

  /**
   * How many times an axis error, outside its tolerance, changes sign: too narrow to too wide, or back. One is a single
   * crossing (the line's own "strike flat, then knock the width back" goes wide on purpose); two is ping-pong.
   */
  const flips = (errors: number[]) => {
    const signs = errors.filter((e) => e !== 0).map(Math.sign);
    return signs.slice(1).filter((s, k) => s !== signs[k]).length;
  };

  // Spatula 30 (round 4 review): a tap the trial says goes past was asked for, and the station ended thin.
  it.each([['Short sword', 24], ['Paddle', 44], ['Spatula', 30]] as const)(
    '%s station %s at 90 J: at most two die changes, no ping-pong, and it gets there', (pattern, i) => {
      const run = followKeeping90(pattern, i);
      const why = run.lines.join('\n');
      expect(run.changes, why).toBeLessThanOrEqual(2);
      // No ping-pong: an axis that crossed the guide never comes back across it.
      expect(flips(run.width), why).toBeLessThanOrEqual(1);
      expect(flips(run.thickness), why).toBeLessThanOrEqual(1);
      expect(run.mark, why).toBe('done');
    });

  it('names the key, and only when a full blow at the key in use would go past', () => {
    const run = followKeeping90('Short sword', 24);
    // Before: at 90 J the station went from 0.6 mm too thick to 0.6 mm too thin and 2 mm too wide, then to 8 mm narrow.
    expect(run.lines.some((l) => /^Press [12] for a lighter blow: a full 90 J one goes past the guide here /.test(l)), run.lines.join('\n')).toBe(true);
    expect(run.keys.at(-1)).toBeLessThan(3);
    // Far from the guide a full blow never goes past: the first lines are the dies, at 90 J.
    expect(run.lines[0]).not.toMatch(/lighter/);
    expect(run.keys[0]).toBe(3);
  });

  it('says nothing of power without trials, at key 1, or when the blow struck has nothing to lose on its axis', () => {
    const n = { thicknessErrM: 0.0006, widthErrM: -0.0002, targetThicknessM: 0.006, targetWidthM: 0.03, unreachable: false };
    const past = { 1: { thicknessErrM: 0, widthErrM: 0.0001 }, 2: { thicknessErrM: -0.0002, widthErrM: 0.0004 },
      3: { thicknessErrM: -0.0006, widthErrM: 0.002 } };
    const base = { numbers: n, struck: 'thickness' as const, lie: null, hammer: 'face' as const, heat: 'ok' as const, tipwardWork: false };
    expect(adviceFor({ ...base, power: 3, afterBlow: past })).toBe(lighterAdvice(2, 3));
    expect(lighterAdvice(2, 3)).toBe('Press 2 for a lighter blow: a full 90 J one goes past the guide here');
    // Key 2 also goes past: key 1. Every key goes past: a tap, the least blow there is.
    expect(adviceFor({ ...base, power: 3, afterBlow: { ...past, 2: past[3] } })).toBe(lighterAdvice(1, 3));
    expect(adviceFor({ ...base, power: 3, afterBlow: { 1: past[3], 2: past[3], 3: past[3] } })).toBe(lighterAdvice('tap', 3));
    expect(adviceFor({ ...base, power: 1, afterBlow: { 1: past[3], tap: past[1] } })).toBe('Tap it, a short wind-up: a full 30 J one goes past the guide here');
    expect(adviceFor({ ...base, power: 3 })).not.toMatch(/lighter|Tap/);
    expect(adviceFor({ ...base, power: 1, afterBlow: past })).not.toMatch(/lighter|Tap/);
    // On edge the width is struck, and it is not too wide: the turn is the answer, not a lighter blow.
    expect(adviceFor({ ...base, struck: 'width', power: 3, afterBlow: past })).not.toMatch(/lighter/);
    // Heat and parting still come first.
    expect(adviceFor({ ...base, heat: 'cold', power: 3, afterBlow: past })).toBe(HEAT_ADVICE.cold);
  });

  it('a tap its own trial says goes past too is not asked for where the line hands over to the face (round 4 review)', () => {
    // Spatula station 30 at blow 5: the peen across, on edge, 1.1 mm too wide (tolerance 0.54 mm); key 1 and a tap
    // both take the width past the guide. The face dresses it: the line says so.
    const n = { thicknessErrM: -0.00022, widthErrM: 0.00114, targetThicknessM: 0.006, targetWidthM: 0.018, unreachable: false };
    const pastWidth = { thicknessErrM: -0.0002, widthErrM: -0.0006 };
    const base = { numbers: n, struck: 'width' as const, lie: null, hammer: 'peenAcross' as const, heat: 'ok' as const, tipwardWork: false };
    const line = adviceFor({ ...base, power: 1, afterBlow: { 1: { thicknessErrM: -0.0002, widthErrM: -0.002 }, tap: pastWidth } });
    expect(line).toMatch(/dress it with the face/);
    expect(line).not.toMatch(/^Tap it/);
    expect(line).toBe(adviceFor({ ...base, power: 1 }));
    // A tap that lands is still asked for.
    expect(adviceFor({ ...base, power: 1, afterBlow: { 1: pastWidth, tap: { thicknessErrM: -0.0002, widthErrM: 0.0002 } } }))
      .toBe(lighterAdvice('tap', 1));
    // Where the line would keep the die in hand (the face, near the guide), a tap that goes past is still the least
    // blow there is: falling through on every such tap left more stations thin.
    expect(adviceFor({ ...base, hammer: 'face', power: 1, afterBlow: { 1: pastWidth, tap: pastWidth } })).toBe(lighterAdvice('tap', 1));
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
