/** M6 bench rules: stroke, treadle, vise, grindstone and finish. Pure, driven by intents and facts. */
import { describe, expect, it } from 'vitest';
import { BILLET } from '../src/contracts/constants';
import { FRESH_FACET, type StationEffect } from '../src/contracts/station';
import { FINISH } from '../src/contracts/workpiece';
import { edgeGrade, finishCounts, SCALE_OVER_K, scaleOver, withToolFinish } from '../src/game/finish';
import { DRILL_BITS_M } from '../src/game/holes';
import { GRIND, frictionW, idleGrind, isWet, newGrind, stepGrind, type GrindIntents, type GrindState } from '../src/game/stations/grindstone';
import { TOOLS, VISE, allowedAim, fitVise, hardFactor, inJaws, kerfAtM, newVise, stepVise, type ViseFacts, type ViseIntents, type ViseState } from '../src/game/stations/vise';
import { STROKE, restingStroke, stepStroke, type StrokeState } from '../src/game/stroke';
import { TREADLE, restingTreadle, stepTreadle } from '../src/game/treadle';

const N = BILLET.stations;
const R = BILLET.radial;
const DT = 1 / 60;

const remarks = (effects: StationEffect[]) => effects.filter((e): e is Extract<StationEffect, { type: 'remark' }> => e.type === 'remark');

/** Small seeded PRNG so the property loops are reproducible. */
function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('stroke rule', () => {
  it('a push starts on press without moving, then travels at pushRate', () => {
    const first = stepStroke(restingStroke, true, DT);
    expect(first.state.phase).toBe('push');
    expect(first.state.travel01).toBe(0);
    expect(first.ended).toBeNull();
    const second = stepStroke(first.state, true, DT);
    expect(second.state.travel01).toBeCloseTo(STROKE.pushRate * DT);
    expect(second.state.delivered01).toBeCloseTo(STROKE.pushRate * DT);
    expect(second.ended).toBeNull();
  });

  it('releasing mid-push ends it and reports the travel delivered', () => {
    let state: StrokeState = stepStroke(restingStroke, true, DT).state;
    for (let i = 0; i < 20; i++) state = stepStroke(state, true, DT).state;
    const travelled = state.travel01;
    const out = stepStroke(state, false, DT);
    expect(out.ended).toBeCloseTo(travelled);
    expect(out.state.phase).toBe('back');
    expect(out.state.delivered01).toBe(0);
  });

  it('reaching travel 1 ends the push with the full delivery; holding there delivers nothing more', () => {
    let step = stepStroke(restingStroke, true, DT);
    let ended: number | null = null;
    for (let i = 0; i < 200 && ended === null; i++) {
      step = stepStroke(step.state, true, DT);
      ended = step.ended;
    }
    expect(ended).toBeCloseTo(1);
    expect(step.state).toMatchObject({ phase: 'spent', travel01: 1, delivered01: 0 });
    for (let i = 0; i < 100; i++) {
      const held = stepStroke(step.state, true, DT);
      expect(held.ended).toBeNull();
      expect(held.state).toEqual(step.state);
    }
    // Released: returns, and the return reports nothing.
    const back = stepStroke(step.state, false, DT);
    expect(back.ended).toBeNull();
    expect(back.state.phase).toBe('back');
    expect(back.state.travel01).toBeCloseTo(1 - STROKE.returnRate * DT);
  });

  it('a new push can start mid-return from where the tool is, and delivers only what it travels', () => {
    const midway: StrokeState = { travel01: 0.5, phase: 'back', delivered01: 0 };
    const start = stepStroke(midway, true, DT);
    expect(start.state).toEqual({ travel01: 0.5, phase: 'push', delivered01: 0 });
    let step = start;
    let ended: number | null = null;
    for (let i = 0; i < 200 && ended === null; i++) {
      step = stepStroke(step.state, true, DT);
      ended = step.ended;
    }
    expect(ended).toBeCloseTo(0.5);
  });

  it('the return removes nothing: it only reports ended on the frame a push ends', () => {
    let state: StrokeState = { travel01: 1, phase: 'back', delivered01: 0 };
    for (let i = 0; i < 100; i++) {
      const out = stepStroke(state, false, DT);
      expect(out.ended).toBeNull();
      state = out.state;
    }
    expect(state.travel01).toBe(0);
  });
});

describe('treadle rule', () => {
  const rhythm = (seconds: number, loadN = 0) => {
    let state = restingTreadle;
    let t = 0;
    while (t < seconds) {
      state = stepTreadle(state, t % 1 < 0.5, loadN, DT);
      t += DT;
    }
    return state;
  };

  it('a steady 1 Hz rhythm settles near 0.8 within 20 s', () => {
    const state = rhythm(20);
    expect(state.speed01).toBeGreaterThan(0.6);
    expect(state.speed01).toBeLessThan(1.0);
    // And it has settled: another 5 s changes it little.
    const later = rhythm(25);
    expect(Math.abs(later.speed01 - state.speed01)).toBeLessThan(0.25);
  });

  it('no pedalling spins the wheel down to a standstill', () => {
    let state = { pedal01: 0, speed01: 1 };
    for (let i = 0; i < 60 * 40; i++) state = stepTreadle(state, false, 0, DT);
    expect(state.speed01).toBe(0);
  });

  it('a load lowers the steady speed', () => {
    expect(rhythm(20, 25).speed01).toBeLessThan(rhythm(20, 0).speed01);
  });

  it('speed is capped at maxSpeed01', () => {
    let state = restingTreadle;
    for (let i = 0; i < 60 * 60; i++) state = stepTreadle(state, i % 30 < 15, 0, DT);
    expect(state.speed01).toBeLessThanOrEqual(TREADLE.maxSpeed01);
    const huge = stepTreadle({ pedal01: 0, speed01: TREADLE.maxSpeed01 }, true, 0, 0.01);
    expect(huge.speed01).toBe(TREADLE.maxSpeed01);
  });
});

describe('vise rule', () => {
  const idle: ViseIntents = { take: false, digit: null, slide: 0, turn: 0, tilt: 0, fine: false, alongPx: 0, held: false };
  const facts = (patch: Partial<ViseFacts> = {}): ViseFacts => ({ dtS: DT, lengthM: 0.3, hasSnapshot: true, hardnessHRC: 20, throughM: 0.005, drillBlocked: null, ...patch });
  const run = (state: ViseState, intents: Partial<ViseIntents> = {}, f: Partial<ViseFacts> = {}) => stepVise(state, { ...idle, ...intents }, facts(f));
  const withTool = (digit: 1 | 2 | 3 | 4, state = newVise(0.3)) => run(state, { digit }).state;

  /** One stroke: hold for `frames` push frames, then release. Returns the release step and the state on the way. */
  function stroke(state: ViseState, frames: number, intents: Partial<ViseIntents> = {}, f: Partial<ViseFacts> = {}) {
    // Let the previous stroke's return finish, so each push starts from the drawn-back end.
    for (let i = 0; i < 120 && state.stroke.travel01 > 0; i++) state = run(state, { ...intents, held: false }, f).state;
    let step = run(state, { ...intents, held: true }, f); // starts the push, no travel yet
    for (let i = 0; i < frames; i++) {
      step = run(step.state, { ...intents, held: true }, f);
      expect(step.work).toBeNull();
    }
    return run(step.state, { ...intents, held: false }, f);
  }
  const delivered = (frames: number) => frames * STROKE.pushRate * DT;

  it('digits choose tools, cycle files and stones, and cycle drill bits; each says so', () => {
    const start = newVise(0.3);
    expect(start.tool).toBe('file');
    const saw = run(start, { digit: 1 });
    expect(saw.state.tool).toBe('saw');
    expect(remarks(saw.effects)).toHaveLength(1);

    const draw = run(start, { digit: 2 });
    expect(draw.state.tool).toBe('drawFile');
    expect(remarks(draw.effects)).toHaveLength(1);
    const again = run(draw.state, { digit: 2 });
    expect(again.state.tool).toBe('file');
    expect(remarks(again.effects)).toHaveLength(1);

    const seen: string[] = [];
    let state = start;
    for (let i = 0; i < 4; i++) {
      const out = run(state, { digit: 4 });
      expect(remarks(out.effects)).toHaveLength(1);
      state = out.state;
      seen.push(state.tool);
    }
    expect(seen).toEqual(['coarseStone', 'fineStone', 'strop', 'coarseStone']);

    const drill = run(start, { digit: 3 });
    expect(drill.state).toMatchObject({ tool: 'drill', bit: 0 });
    expect(remarks(drill.effects)[0]!.text).toContain(`${DRILL_BITS_M[0]! * 1000}`);
    const bit = run(drill.state, { digit: 3 });
    expect(bit.state).toMatchObject({ tool: 'drill', bit: 1 % DRILL_BITS_M.length });
    expect(remarks(bit.effects)).toHaveLength(1);
    if (DRILL_BITS_M.length > 1) expect(remarks(bit.effects)[0]!.text).toContain(`${DRILL_BITS_M[1]! * 1000}`);
  });

  it('Q and X turn the piece and lose a kerf with a remark; no remark without one', () => {
    const kerfed: ViseState = { ...withTool(1), kerf: { atM: 0.2, depthM: 0.001 } };
    const turned = run(kerfed, { turn: 1 });
    expect(turned.state).toMatchObject({ turns: 1, kerf: null });
    expect(remarks(turned.effects)).toHaveLength(1);
    expect(run(turned.state, { turn: 2 }).state.turns).toBe(3);
    expect(run({ ...turned.state, turns: 3 }, { turn: 1 }).state.turns).toBe(0);
    expect(remarks(run(newVise(0.3), { turn: 1 }).effects)).toHaveLength(0);
  });

  it('the wheel tilts by 5 degrees, Shift by 1, and clamps at 80', () => {
    const deg = (rad: number) => (rad * 180) / Math.PI;
    expect(deg(run(newVise(0.3), { tilt: 1 }).state.tiltRad)).toBeCloseTo(5);
    expect(deg(run(newVise(0.3), { tilt: -1 }).state.tiltRad)).toBeCloseTo(-5);
    expect(deg(run(newVise(0.3), { tilt: 1, fine: true }).state.tiltRad)).toBeCloseTo(1);
    let state = newVise(0.3);
    for (let i = 0; i < 40; i++) state = run(state, { tilt: 1 }).state;
    expect(deg(state.tiltRad)).toBeCloseTo(80);
    for (let i = 0; i < 100; i++) state = run(state, { tilt: -1 }).state;
    expect(deg(state.tiltRad)).toBeCloseTo(-80);
  });

  it('A and D slide the clamp and open the jaws; a stroke cannot run while they are open', () => {
    const start = newVise(0.3);
    const slid = run(start, { slide: 1, held: true });
    expect(slid.state.clampM).toBeCloseTo(start.clampM + VISE.slideMPerS * DT);
    expect(slid.state.open01).toBeGreaterThan(0);
    expect(slid.state.stroke.phase).toBe('back');
    expect(run(start, { slide: -1 }).state.clampM).toBeLessThan(start.clampM);

    // Stop sliding but keep pressing: nothing starts until the jaws have closed again.
    let state = slid.state;
    let frames = 0;
    while (state.open01 > 0) {
      const out = run(state, { held: true });
      // The frame that closes the jaws may start the push; any frame that leaves them open may not.
      if (out.state.open01 > 0) expect(out.state.stroke.phase).toBe('back');
      state = out.state;
      expect(++frames).toBeLessThan(120);
    }
    expect(run(state, { held: true }).state.stroke.phase).toBe('push');
  });

  it('the work point never enters the jaws, whatever the mouse and the slide do', () => {
    const rand = mulberry32(1234);
    const tools: (1 | 2 | 3 | 4)[] = [1, 2, 3, 4];
    for (let trial = 0; trial < 20; trial++) {
      let state = withTool(tools[trial % 4]!);
      for (let i = 0; i < 400; i++) {
        const out = run(state, {
          alongPx: (rand() - 0.5) * 4000,
          slide: (Math.floor(rand() * 3) - 1) as -1 | 0 | 1,
          fine: rand() < 0.3,
          digit: rand() < 0.01 ? tools[Math.floor(rand() * 4)]! : null,
        });
        state = out.state;
        const half = TOOLS[state.tool].halfBandM;
        const lo = state.clampM - VISE.jawHalfM - half;
        const hi = state.clampM + VISE.jawHalfM + half;
        const inside = state.aimM > lo + 1e-9 && state.aimM < hi - 1e-9;
        expect(inside, `aim ${state.aimM} in jaws (${lo}, ${hi}) trial ${trial} step ${i}`).toBe(false);
        expect(state.aimM).toBeGreaterThanOrEqual(0);
        expect(state.aimM).toBeLessThanOrEqual(0.3);
      }
    }
    // allowedAim directly: keeps the side it came from.
    expect(allowedAim(0.15, 0.2, 0.15, 0.01, 0.4)).toBeCloseTo(0.15 + VISE.jawHalfM + 0.01);
    expect(allowedAim(0.15, 0.1, 0.15, 0.01, 0.4)).toBeCloseTo(0.15 - VISE.jawHalfM - 0.01);
  });

  it('E loosens the vise and hands back to roam', () => {
    const out = run({ ...newVise(0.3), kerf: { atM: 0.2, depthM: 0.001 } }, { take: true });
    expect(out.effects).toEqual([{ type: 'move', to: 'held' }, { type: 'enter', station: 'roam' }]);
    expect(out.state.kerf).toBeNull();
    expect(out.state.open01).toBe(1);
    expect(out.work).toBeNull();
    expect(out.camera.anvilFocus).toBe(false);
  });

  it('a file stroke at low hardness abrades by biteM times the delivered travel, more with Shift', () => {
    const frames = 30;
    const out = stroke(newVise(0.3), frames);
    expect(out.work).toMatchObject({ kind: 'abrade', finish: TOOLS.file.finish, minEdgeM: TOOLS.file.minEdgeM });
    const work = out.work as Extract<NonNullable<typeof out.work>, { kind: 'abrade' }>;
    expect(work.depthM).toBeCloseTo(TOOLS.file.biteM * delivered(frames), 9);
    expect(work.toM - work.fromM).toBeCloseTo(2 * TOOLS.file.halfBandM);
    // Nothing more comes on the return.
    expect(run(out.state, {}).work).toBeNull();

    const bear = stroke(newVise(0.3), frames, { fine: true });
    const bearWork = bear.work as Extract<NonNullable<typeof bear.work>, { kind: 'abrade' }>;
    expect(bearWork.depthM).toBeCloseTo(TOOLS.file.biteM * delivered(frames) * VISE.bearDown, 9);
  });

  it('a push shorter than minPush01 does nothing', () => {
    expect(stroke(newVise(0.3), 1).work).toBeNull();
  });

  it('no work without a snapshot', () => {
    const out = stroke(newVise(0.3), 30, {}, { hasSnapshot: false });
    expect(out.work).toBeNull();
    const saw = stroke(withTool(1), 30, {}, { hasSnapshot: false });
    expect(saw.work).toBeNull();
    expect(saw.state.kerf).toBeNull();
  });

  it('hard steel skates: no work and the skate remark', () => {
    for (const [digit, hrc] of [[2, 45], [2, 60], [1, 50], [3, 45]] as const) {
      const out = stroke(withTool(digit), 30, {}, { hardnessHRC: hrc });
      expect(out.work).toBeNull();
      expect(remarks(out.effects)).toMatchObject([{ key: 'skate' }]);
    }
    // Stones cut anything.
    expect(stroke(withTool(4), 30, {}, { hardnessHRC: 64 }).work).toMatchObject({ kind: 'abrade' });
  });

  describe('V2: hot steel under a hardened tool', () => {
    const C = (celsius: number) => celsius + 273.15;
    // The vise starts with the cross file in hand; 2 swaps to the draw file.
    const tools = [
      [() => withTool(1), 'saw', 'Too hot to saw'],
      [() => newVise(0.3), 'file', 'Too hot to file'],
      [() => withTool(2), 'drawFile', 'Too hot to file'],
      [() => withTool(3), 'drill', 'Too hot to drill'],
    ] as const;

    it('at 450 °C the saw, the files and the drill skate and say why, with the cure', () => {
      for (const [make, tool, words] of tools) {
        const state = make();
        expect(state.tool).toBe(tool);
        const out = stroke(state, 30, {}, { hottestK: C(450) });
        expect(out.work).toBeNull();
        expect(out.state.kerf).toBeNull();
        const said = remarks(out.effects);
        expect(said).toMatchObject([{ key: 'hot', everyS: VISE.hotEveryS }]);
        expect(said[0]!.text).toContain(words);
        expect(said[0]!.text).toContain('temper');
        expect(said[0]!.text).toContain('Let it cool, or cool it in the tub.');
      }
      expect(remarks(stroke(newVise(0.3), 30, {}, { hottestK: C(450) }).effects)[0]!.text)
        .toBe("Too hot to file: it would draw the file's temper. Let it cool, or cool it in the tub.");
      // The push sounds like the hard-steel skate: no bite.
      let state = newVise(0.3);
      let sound = null;
      for (let i = 0; i < 10; i++) {
        const out = run(state, { held: true }, { hottestK: C(450) });
        state = out.state;
        sound = out.sound;
      }
      expect(sound).toMatchObject({ tool: 'file', bite01: 0 });
      expect(VISE.hotK).toBe(573);
    });

    it('at 250 °C they cut', () => {
      expect(stroke(withTool(1), 30, {}, { hottestK: C(250) }).state.kerf?.depthM).toBeGreaterThan(0);
      expect(stroke(newVise(0.3), 30, {}, { hottestK: C(250) }).work).toMatchObject({ kind: 'abrade' });
      expect(stroke(withTool(2), 30, {}, { hottestK: C(250) }).work).toMatchObject({ kind: 'abrade' });
      expect(stroke(withTool(3), 30, {}, { hottestK: C(250) }).work).toMatchObject({ kind: 'drill' });
    });

    it('the stones and the strop cut hot', () => {
      let state = withTool(4);
      for (const tool of ['coarseStone', 'fineStone', 'strop']) {
        expect(state.tool).toBe(tool);
        const out = stroke(state, 30, {}, { hottestK: C(450) });
        expect(out.work).toMatchObject({ kind: 'abrade' });
        expect(remarks(out.effects)).toHaveLength(0);
        state = run(out.state, { digit: 4 }).state;
      }
    });

    it('hard and hot: the hardness is said, since cooling would not cure it', () => {
      const out = stroke(newVise(0.3), 30, {}, { hardnessHRC: 60, hottestK: C(450) });
      expect(out.work).toBeNull();
      expect(remarks(out.effects)).toMatchObject([{ key: 'skate' }]);
    });
  });

  it('hardFactor: 1 at 30 and below, 0 at the limit, linear between, 1 with no limit', () => {
    expect(hardFactor(45, 10)).toBe(1);
    expect(hardFactor(45, 30)).toBe(1);
    expect(hardFactor(45, 37.5)).toBeCloseTo(0.5);
    expect(hardFactor(45, 45)).toBe(0);
    expect(hardFactor(45, 60)).toBe(0);
    expect(hardFactor(50, 40)).toBeCloseTo(0.5);
    expect(hardFactor(null, 64)).toBe(1);
  });

  describe('saw', () => {
    const sawing = (patch: Partial<ViseState> = {}) => ({ ...withTool(1), ...patch });

    it('repeated strokes deepen the kerf, then sever keeping the tang side when the jaws hold the tang', () => {
      let state = sawing();
      const frames = 30;
      const per = TOOLS.saw.biteM * delivered(frames);
      const throughM = per * 2.5;
      let out = stroke(state, frames, {}, { throughM });
      expect(out.work).toBeNull();
      expect(out.state.kerf).toMatchObject({ atM: state.aimM });
      expect(out.state.kerf!.depthM).toBeCloseTo(per, 9);
      state = out.state;
      out = stroke(state, frames, {}, { throughM });
      expect(out.work).toBeNull();
      expect(out.state.kerf!.depthM).toBeCloseTo(2 * per, 9);
      out = stroke(out.state, frames, {}, { throughM });
      expect(out.work).toEqual({ kind: 'sever', atM: state.aimM, keep: 'tang' });
      expect(out.state.kerf).toBeNull();
      expect(state.clampM).toBeLessThan(state.aimM);
    });

    it('keeps the tip when the jaws hold the tip side', () => {
      const state = sawing({ clampM: 0.2, aimM: 0.1 });
      const out = stroke(state, 30, {}, { throughM: 0.0001 });
      expect(out.work).toEqual({ kind: 'sever', atM: 0.1, keep: 'tip' });
    });

    it('refuses to keep a piece shorter than minKeptM, with a remark, and stays almost through', () => {
      const state = sawing({ clampM: 0.3, aimM: 0.25 });
      const out = stroke(state, 30, {}, { throughM: 0.0001 });
      expect(out.work).toBeNull();
      expect(remarks(out.effects)).toMatchObject([{ key: 'short' }]);
      expect(out.state.kerf!.atM).toBeLessThan(0.3 - 0.05);
      expect(0.3 - out.state.kerf!.atM).toBeLessThan(VISE.minKeptM);
      expect(out.state.kerf!.depthM).toBeLessThan(0.0001);
    });

    it('a stroke elsewhere starts a new kerf', () => {
      const first = stroke(sawing(), 30, {}, { throughM: 1 });
      const moved = { ...first.state, aimM: first.state.aimM + 0.02 };
      const second = stroke(moved, 30, {}, { throughM: 1 });
      expect(second.state.kerf!.atM).toBeCloseTo(moved.aimM);
      expect(second.state.kerf!.depthM).toBeCloseTo(first.state.kerf!.depthM, 9);
    });
  });

  describe('drill', () => {
    it('is blocked with the reason as a remark and no work', () => {
      const out = stroke(withTool(3), 30, {}, { drillBlocked: 'Too close to the edge.' });
      expect(out.work).toBeNull();
      expect(remarks(out.effects)).toMatchObject([{ text: 'Too close to the edge.', key: 'drill' }]);
    });

    it('otherwise drills the bit diameter, a turn at a time', () => {
      const out = stroke(withTool(3), 30);
      expect(out.work).toMatchObject({ kind: 'drill', diameterM: DRILL_BITS_M[0] });
      const work = out.work as Extract<NonNullable<typeof out.work>, { kind: 'drill' }>;
      expect(work.depthM).toBeCloseTo(TOOLS.drill.biteM * delivered(30), 9);
      const second = stroke(withTool(3, withTool(3)), 30);
      expect(second.work).toMatchObject({ kind: 'drill', diameterM: DRILL_BITS_M[1 % DRILL_BITS_M.length] });
    });
  });
});

describe('grindstone rule', () => {
  const idle: GrindIntents = { take: false, pedal: false, press: false, fine: false, alongPx: 0, tilt: 0, turn: 0, fill: false };
  const facts = (hardnessHRC = 20) => ({ dtS: DT, lengthM: 0.3, hasSnapshot: true, hardnessHRC });
  const spinning = (water01 = 0): GrindState => ({ ...newGrind(0.3), treadle: { pedal01: 0, speed01: 1 }, water01 });

  /** Press until the first work and heat come; the expected totals are summed from the speeds the rule used. */
  function grindUntil(start: GrindState, intents: Partial<GrindIntents>, hardnessHRC = 20) {
    const bearing = !!intents.fine;
    let state = start;
    let wet = false;
    let depthSum = 0, jouleSum = 0, workDepth = 0, heatJ = 0;
    let work: ReturnType<typeof stepGrind>['work'] = null;
    let heat: ReturnType<typeof stepGrind>['heat'] = null;
    let workFrames = 0, heatFrames = 0, frame = 0;
    let workSum = 0, heatSum = 0;
    while ((!work || !heat) && frame < 600) {
      frame++;
      const out = stepGrind(state, { ...idle, press: true, ...intents }, facts(hardnessHRC));
      state = out.state;
      wet = isWet(state);
      const speed = state.treadle.speed01;
      const hard = hardnessHRC > GRIND.hardHRC ? 0.5 : 1;
      depthSum += GRIND.rateMPerS * speed * (bearing ? 2.2 : 1) * hard * DT;
      jouleSum += frictionW(speed, bearing, wet) * DT;
      if (out.work && !work) { work = out.work; workDepth = depthSum; workFrames = frame; workSum = depthSum; }
      if (out.heat && !heat) { heat = out.heat; heatJ = jouleSum; heatFrames = frame; heatSum = jouleSum; }
    }
    return { state, work, heat, workDepth, heatJ, workFrames, heatFrames, workSum, heatSum };
  }

  it('pressing a still wheel gives the still remark and no work', () => {
    const out = stepGrind(newGrind(0.3), { ...idle, press: true }, facts());
    expect(out.work).toBeNull();
    expect(out.heat).toBeNull();
    expect(remarks(out.effects)).toMatchObject([{ key: 'still' }]);
  });

  it('with the wheel turning, work comes every grindEveryS with depth from rate, speed and time', () => {
    const run = grindUntil(spinning(), {});
    expect(run.work).not.toBeNull();
    expect(run.workFrames * DT).toBeGreaterThanOrEqual(GRIND.grindEveryS - 1e-9);
    expect(run.workFrames * DT).toBeLessThan(GRIND.grindEveryS + 2 * DT);
    expect(run.work!.depthM).toBeCloseTo(run.workDepth, 12);
    expect(run.work!.depthM).toBeGreaterThan(0);
    expect(run.work).toMatchObject({ finish: GRIND.finish, minEdgeM: GRIND.minEdgeM });
    expect(run.work!.toM - run.work!.fromM).toBeCloseTo(2 * GRIND.halfBandM);
  });

  it('heat comes every heatEveryS with joules from frictionW times time', () => {
    const run = grindUntil(spinning(), {});
    expect(run.heat).not.toBeNull();
    expect(run.heatFrames * DT).toBeGreaterThanOrEqual(GRIND.heatEveryS - 1e-9);
    expect(run.heatFrames * DT).toBeLessThan(GRIND.heatEveryS + 2 * DT);
    expect(run.heat!.joules).toBeCloseTo(run.heatJ, 9);
    expect(run.heat!.joules).toBeGreaterThan(0);
  });

  it('applied work resets the pending tally, so the next one is the same size again', () => {
    let state = spinning();
    const depths: number[] = [];
    for (let i = 0; i < 90 && depths.length < 2; i++) {
      const out = stepGrind(state, { ...idle, press: true, pedal: true }, facts());
      state = out.state;
      if (out.work) depths.push(out.work.depthM);
    }
    expect(depths).toHaveLength(2);
    expect(depths[1]!).toBeGreaterThan(0);
    expect(depths[1]! / depths[0]!).toBeGreaterThan(0.5);
    expect(depths[1]! / depths[0]!).toBeLessThan(2);
  });

  it('bearing down (Shift) grinds and heats more', () => {
    const light = grindUntil(spinning(), {});
    const bear = grindUntil(spinning(), { fine: true });
    expect(bear.work!.depthM).toBeCloseTo(bear.workDepth, 12);
    expect(bear.heat!.joules).toBeCloseTo(bear.heatJ, 9);
    expect(bear.work!.depthM).toBeGreaterThan(light.work!.depthM);
    expect(bear.heat!.joules).toBeGreaterThan(light.heat!.joules);
    expect(frictionW(1, true, false)).toBeGreaterThan(frictionW(1, false, false));
  });

  it('wet heat is intoSteelWet / intoSteelDry of dry', () => {
    expect(frictionW(1, false, true) / frictionW(1, false, false)).toBeCloseTo(GRIND.intoSteelWet / GRIND.intoSteelDry);
    const dry = grindUntil(spinning(0), {});
    const wet = grindUntil(spinning(1), {});
    expect(wet.heat!.joules / dry.heat!.joules).toBeCloseTo(GRIND.intoSteelWet / GRIND.intoSteelDry, 3);
    // A dry wheel warns once.
    const first = stepGrind(spinning(0), { ...idle, press: true }, facts());
    expect(remarks(first.effects)).toMatchObject([{ key: 'dry' }]);
    expect(remarks(stepGrind(spinning(1), { ...idle, press: true }, facts()).effects)).toEqual([]);
  });

  it('T fills the trough to 1 with a remark; the trough drains while the wheel turns', () => {
    const filled = stepGrind(newGrind(0.3), { ...idle, fill: true }, facts());
    expect(filled.state.water01).toBe(1);
    expect(remarks(filled.effects)).toHaveLength(1);
    expect(isWet(filled.state)).toBe(true);

    const turning = stepGrind({ ...spinning(1) }, idle, { ...facts(), dtS: 1 });
    expect(turning.state.water01).toBeLessThan(1);
    expect(turning.state.water01).toBeCloseTo(1 - turning.state.treadle.speed01 / GRIND.drainS);
    const still = stepGrind({ ...newGrind(0.3), water01: 1 }, idle, { ...facts(), dtS: 1 });
    expect(still.state.water01).toBe(1);
  });

  it('above 45 HRC the removal halves', () => {
    const soft = grindUntil(spinning(), {}, 45);
    const hard = grindUntil(spinning(), {}, 46);
    expect(hard.work!.depthM).toBeCloseTo(hard.workDepth, 12);
    expect(hard.work!.depthM / soft.work!.depthM).toBeCloseTo(0.5, 6);
  });

  it('releasing LMB clears the pending work and heat', () => {
    let state = spinning();
    for (let i = 0; i < 5; i++) state = stepGrind(state, { ...idle, press: true }, facts()).state;
    expect(state.pendingM).toBeGreaterThan(0);
    expect(state.heatJ).toBeGreaterThan(0);
    const released = stepGrind(state, idle, facts());
    expect(released.state).toMatchObject({ pendingM: 0, pendingS: 0, heatJ: 0, heatS: 0, pressing: false });
    expect(released.work).toBeNull();
    expect(released.heat).toBeNull();
  });

  it('no work without a snapshot', () => {
    let state = spinning();
    for (let i = 0; i < 60; i++) {
      const out = stepGrind(state, { ...idle, press: true }, { ...facts(), hasSnapshot: false });
      expect(out.work).toBeNull();
      expect(out.heat).toBeNull();
      state = out.state;
    }
  });

  it('E leaves the wheel and drops the press', () => {
    const out = stepGrind({ ...spinning(), pressing: true, pendingM: 0.1 }, { ...idle, take: true, press: true }, facts());
    expect(out.effects).toEqual([{ type: 'move', to: 'held' }, { type: 'enter', station: 'roam' }]);
    expect(out.state).toMatchObject({ pressing: false, pendingM: 0 });
    expect(out.work).toBeNull();
  });
});

describe('finish rules', () => {
  const finishOf = (level: number) => new Uint8Array(N * R).fill(level);

  it('withToolFinish sets only the fresh facet slots and copies', () => {
    const finish = finishOf(FINISH.forged);
    const slots = new Uint8Array(N * R).map((_, k) => k % R);
    slots[7] = FRESH_FACET;
    slots[100] = FRESH_FACET;
    const next = withToolFinish(finish, slots, FINISH.ground);
    expect(next).not.toBe(finish);
    expect(next[7]).toBe(FINISH.ground);
    expect(next[100]).toBe(FINISH.ground);
    expect(next.filter((v) => v === FINISH.ground)).toHaveLength(2);
    expect(finish.every((v) => v === FINISH.forged)).toBe(true);
  });

  it('scaleOver is null when cold, or when nothing is above forged', () => {
    const cold = new Float32Array(N).fill(SCALE_OVER_K);
    expect(scaleOver(finishOf(FINISH.polished), cold)).toBeNull();
    expect(scaleOver(finishOf(FINISH.polished), new Float32Array(N).fill(600))).toBeNull();
    const hot = new Float32Array(N).fill(1300);
    expect(scaleOver(finishOf(FINISH.forged), hot)).toBeNull();
    expect(scaleOver(finishOf(FINISH.scale), hot)).toBeNull();
  });

  it('scaleOver drops only the hot stations bright faces to forged', () => {
    const finish = finishOf(FINISH.polished);
    finish[3 * R] = FINISH.scale; // a scaled face on a hot station stays scaled
    const surfaceK = new Float32Array(N).fill(300);
    surfaceK[3] = SCALE_OVER_K + 1;
    surfaceK[5] = SCALE_OVER_K; // not above
    const next = scaleOver(finish, surfaceK)!;
    expect(next).not.toBeNull();
    expect(next).not.toBe(finish);
    for (let i = 0; i < N; i++) {
      for (let s = 0; s < R; s++) {
        const expected = i === 3 ? (s === 0 ? FINISH.scale : FINISH.forged) : FINISH.polished;
        expect(next[i * R + s], `station ${i} slot ${s}`).toBe(expected);
      }
    }
    expect(finish[3 * R + 1]).toBe(FINISH.polished);
  });

  it('tempering heats never change the finish', () => {
    expect(scaleOver(finishOf(FINISH.polished), new Float32Array(N).fill(600))).toBeNull();
    expect(scaleOver(finishOf(FINISH.ground), new Float32Array(N).fill(SCALE_OVER_K - 1))).toBeNull();
  });

  it('edgeGrade by width and apex finish', () => {
    expect(edgeGrade(0.0007, FINISH.polished)).toBe('blunt');
    expect(edgeGrade(Number.NaN, FINISH.polished)).toBe('blunt');
    expect(edgeGrade(0.0006, FINISH.filed)).toBe('coarse');
    expect(edgeGrade(0.0006, FINISH.polished)).toBe('coarse');
    expect(edgeGrade(0.0002, FINISH.ground)).toBe('coarse');
    expect(edgeGrade(0.0002, FINISH.polished)).toBe('fine');
    expect(edgeGrade(0.0003, FINISH.polished)).toBe('fine');
    expect(edgeGrade(0.00012, FINISH.polished)).toBe('keen');
    expect(edgeGrade(0.00005, FINISH.polished)).toBe('keen');
    expect(edgeGrade(0.00005, FINISH.ground)).toBe('coarse');
  });

  it('finishCounts counts faces per level', () => {
    const finish = finishOf(FINISH.forged);
    finish[0] = FINISH.polished;
    finish[1] = FINISH.polished;
    finish[2] = FINISH.filed;
    const counts = finishCounts(finish);
    expect(counts).toEqual({ scale: 0, forged: N * R - 3, filed: 1, ground: 0, polished: 2 });
    expect(Object.values(counts).reduce((a, b) => a + b, 0)).toBe(N * R);
  });
});

// Review regressions (M6 adversarial review).
describe('vise and grindstone review fixes', () => {
  const idle: ViseIntents = { take: false, digit: null, slide: 0, turn: 0, tilt: 0, fine: false, alongPx: 0, held: false };
  const facts: ViseFacts = { dtS: DT, lengthM: 0.3, hasSnapshot: true, hardnessHRC: 20, throughM: 0.005, drillBlocked: null };

  it('sliding the piece in the jaws loses a saw cut, with a remark', () => {
    const sawing: ViseState = { ...newVise(0.3), tool: 'saw', kerf: { atM: 0.2, depthM: 0.004 } };
    const slid = stepVise(sawing, { ...idle, slide: 1 }, facts);
    expect(slid.state.kerf).toBeNull();
    expect(remarks(slid.effects).map((r) => r.text)).toEqual(['Sliding it in the jaws loses the saw cut.']);
    const plain = stepVise({ ...newVise(0.3), tool: 'saw' }, { ...idle, slide: 1 }, facts);
    expect(remarks(plain.effects)).toEqual([]);
  });

  it('the saw cuts in its kerf only within 2 mm of the aim, the same place the controller measures', () => {
    const kerf = { atM: 0.2, depthM: 0.004 };
    expect(kerfAtM({ kerf, aimM: 0.201 })).toBe(0.2);
    expect(kerfAtM({ kerf, aimM: 0.21 })).toBe(0.21);
    expect(kerfAtM({ kerf: null, aimM: 0.21 })).toBe(0.21);
  });

  it('fits the grip and the aim to a piece that came back shorter', () => {
    const state: ViseState = { ...newVise(0.3), clampM: 0.25, aimM: 0.28 };
    const fitted = fitVise(state, 0.15);
    expect(fitted.clampM).toBeLessThanOrEqual(0.13);
    expect(fitted.aimM).toBeLessThanOrEqual(0.15);
    expect(fitted.aimM).toBe(allowedAim(0.15, 0.15, fitted.clampM, TOOLS[state.tool].halfBandM, 0.15));
  });

  // Lead review regression: on short kept pieces (6-10 cm) the work point sat inside the 10 cm jaws.
  it('refuses a stroke whose band would be inside the jaws, with a remark', () => {
    const short = fitVise(newVise(0.06), 0.06);
    expect(inJaws(short.aimM, short.clampM, TOOLS.file.halfBandM)).toBe(true);
    let state = short;
    const shortFacts = { ...facts, lengthM: 0.06 };
    let effects: StationEffect[] = [];
    let work = null;
    for (let k = 0; k < 120 && !work; k++) {
      const out = stepVise(state, { ...idle, held: k < 50 }, shortFacts);
      state = out.state;
      effects = effects.concat(out.effects);
      work = out.work;
    }
    expect(work).toBeNull();
    expect(remarks(effects).map((r) => r.text)).toContain('No room to work outside the jaws. Slide it (A/D) to clamp it by one end.');
    // A piece clamped by one end with room beyond the jaws still works.
    const room = fitVise({ ...newVise(0.3), clampM: 0.02 }, 0.1);
    expect(inJaws(room.aimM, room.clampM, TOOLS.file.halfBandM)).toBe(false);
  });

  it('a wheel left alone runs down and throws water meanwhile', () => {
    const state: GrindState = { ...newGrind(0.3), treadle: { pedal01: 0.5, speed01: 1 }, water01: 1 };
    const back = idleGrind(state, 10);
    expect(back.treadle.speed01).toBeCloseTo(Math.exp(-10 / TREADLE.spinDownS), 9);
    expect(back.treadle.pedal01).toBe(0);
    expect(back.water01).toBeCloseTo(1 - (TREADLE.spinDownS * (1 - Math.exp(-10 / TREADLE.spinDownS))) / GRIND.drainS, 9);
    expect(idleGrind(state, 300).treadle.speed01).toBe(0);
    expect(idleGrind(state, 0)).toBe(state);
  });
});
