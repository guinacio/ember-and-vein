/** Playtest S1 (docs/15 Part 3): the set-down bend. A blow on a station off the anvil bends the bar down onto it. */
import { describe, expect, it } from 'vitest';
import type { BilletMaterialState, BilletShape, StrikeRest } from '../src/contracts/billet';
import { BILLET, STOCK, STRIKE_ENERGY_J } from '../src/contracts/constants';
import { SUPPORT_KINDS, type BarPose } from '../src/contracts/handling';
import type { Grip } from '../src/contracts/workpiece';
import { newPiece } from '../src/core/workpiece';
import { forge } from '../src/forge';
import { extentAlong } from '../src/forge/bench';
import { plasticMomentNm, setDown } from '../src/forge/bend';
import { flowStressPa, REF_STRAIN_RATE } from '../src/forge/flow';
import { STRIKE, SUPPORT } from '../src/forge/tuning';
import {
  BRIDGE_GAP_M, BRIDGE_SPAN_M, CONTACT_TOL_M, solveContact, STRIKE_CONTACT_M, strikeRest, strikeSupport,
} from '../src/game/contact';
import { TANG_GRIP } from '../src/game/grip';
import { ANVIL_HOME } from '../src/game/pose';
import { parseSave, toSave } from '../src/game/save';
import { materialRoll, stationAt } from '../src/game/stations/anvil';
import { createSimCore } from '../src/sim/simCore';
import { ANVIL_GEOMETRY as A } from '../src/world/layout';

const N = BILLET.stations;
const C = STOCK.carbonPct;
const TIP: Grip = { end: 'tip', fromEndM: 0 };
const FACE = SUPPORT_KINDS.indexOf('face');

const at = (tempK: number, workHardening = 0): BilletMaterialState => ({
  surfaceK: new Float32Array(N).fill(tempK),
  coreK: new Float32Array(N).fill(tempK),
  workHardening: new Float32Array(N).fill(workHardening),
});
const clone = (s: BilletShape): BilletShape => ({ ...s, ds: s.ds.slice(), section: s.section.slice(), offset: s.offset.slice() });
const centre = (shape: BilletShape, i: number) => {
  let x = 0;
  for (let n = 0; n < i; n++) x += shape.ds[n]!;
  return x + shape.ds[i]! / 2;
};

/**
 * The playtest's bar: `blows` heavy blows at 1350 K over the last 6 cm of the free end, all from one side, the bar
 * held by `grip` at the hand roll `handRoll`. 45 of them leave a 3 mm tip whose centre sits 10.5 mm toward that side.
 *
 * The playtest's tip ended at the old 3 mm floor. Since strike v2 phase C the face goes on thinning below it (more
 * slowly, by the friction hill), so the smith here stops striking a spot once it is at the 3 mm a hammer finishes
 * cleanly (`STRIKE.minThicknessM`, with a 0.2 mm margin): the tip is 2.5 to 3.2 mm, as the playtest's was.
 */
function flattened(blows = 45, grip: Grip = TANG_GRIP, handRoll = 0): BilletShape {
  const shape = forge.createStock(STOCK);
  const rollRad = materialRoll(grip, handRoll);
  for (let n = 0; n < blows; n++) {
    const fromFree = (.06 * ((n % 5) + .5)) / 5;
    const atM = grip.end === 'tang' ? forge.lengthM(shape) - fromFree : fromFree;
    if (extentAlong(shape, stationAt(shape, atM), -Math.sin(rollRad), Math.cos(rollRad)) <= STRIKE.minThicknessM + 2e-4) continue;
    forge.applyStrike(shape, at(1350), { atM, rollRad, energyJ: 90, hammer: 'face' }, C);
  }
  return shape;
}

/** The bar laid on the anvil, and the lower die a blow there gets. */
function laid(shape: BilletShape, grip: Grip, handRoll: number, pose: BarPose = ANVIL_HOME) {
  const contact = solveContact(shape, grip, pose, handRoll, A);
  return { contact, rest: strikeRest(contact, grip) };
}

/** A hand-built lower die: resting on the face everywhere but `hovering`, which stands `gapM` off it. */
function restWith(hovering: number[], gapM: number, held: StrikeRest['held'] = 'tang'): StrikeRest {
  const rest: StrikeRest = {
    held, clearanceM: new Float32Array(N), contact01: new Float32Array(N).fill(1), support: new Uint8Array(N).fill(FACE),
  };
  for (const i of hovering) {
    rest.clearanceM[i] = gapM;
    rest.contact01[i] = 0;
  }
  return rest;
}
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, n) => from + n);

describe('the lower die in the forge mirrors the contact solver', () => {
  it('forge may not import game, so its four distances are held equal here', () => {
    expect(SUPPORT.restM).toBe(CONTACT_TOL_M);
    expect(SUPPORT.contactM).toBe(STRIKE_CONTACT_M);
    expect(SUPPORT.reachM).toBe(BRIDGE_GAP_M);
    expect(SUPPORT.spanM).toBe(BRIDGE_SPAN_M);
  });
});

describe('plastic moment', () => {
  it('of a rectangle is σ·b·h²/4 within 1 %, about whichever axis the blow bends it', () => {
    const stock = forge.createStock(STOCK);
    // A set-down bends at its own, lower strain rate (strike v2 phase A).
    const sigma = flowStressPa(293, 0, C, REF_STRAIN_RATE * STRIKE.bendRateShare);
    const square = (sigma * STOCK.widthM * STOCK.thicknessM ** 2) / 4;
    expect(plasticMomentNm(stock, at(293), 20, 0, 1, C) / square).toBeCloseTo(1, 2);
    // 24 mm square stock cold: about 1300 N m, the figure in docs/15.
    expect(square).toBeGreaterThan(1250);
    expect(square).toBeLessThan(1350);
    // A 30 × 6 mm flat: on the flat, and nearly five times stiffer on edge.
    const flat = forge.createStock({ lengthM: .3, widthM: .03, thicknessM: .006 });
    expect(plasticMomentNm(flat, at(293), 20, 0, 1, C) / ((sigma * .03 * .006 ** 2) / 4)).toBeCloseTo(1, 2);
    expect(plasticMomentNm(flat, at(293), 20, -1, 0, C) / ((sigma * .006 * .03 ** 2) / 4)).toBeCloseTo(1, 2);
  });

  it('rises with carbon and work hardening and falls with heat', () => {
    const stock = forge.createStock(STOCK);
    const mp = (k: number, wh = 0, carbon: number = C) => plasticMomentNm(stock, at(k, wh), 20, 0, 1, carbon);
    expect(mp(293, 0, .8)).toBeGreaterThan(mp(293));
    expect(mp(293, .6)).toBeGreaterThan(mp(293));
    expect(mp(800)).toBeLessThan(mp(293));
    expect(mp(1000)).toBeLessThan(mp(800));
    expect(mp(1350)).toBeLessThan(mp(1000) / 4);
  });
});

describe('set-down: the playtest cantilever (a tip flattened on one face, turned over)', () => {
  const base = flattened();
  const tipAim = (shape: BilletShape) => forge.lengthM(shape) - .005;

  it('turned over at the home pose the thin tip stands 21 mm off the face, past its last rest: proud', () => {
    const { contact } = laid(base, TANG_GRIP, Math.PI);
    // The gap is stock thickness less tip thickness: about 24 − 3 mm (20.8 to 21.6 mm since phase C, the tip being
    // 2.5 to 3.2 mm). Since strike v2 phase A the friction hill slows the last millimetres, so station 43 is the root
    // of the tip, 5.1 mm thick: 18.9 mm up.
    for (let i = 44; i < N; i++) {
      expect(contact.clearanceM[i]).toBeCloseTo(STOCK.thicknessM - extentAlong(base, i, 0, 1), 4);
      expect(contact.clearanceM[i]).toBeGreaterThan(.0205);
      expect(contact.clearanceM[i]).toBeLessThan(.022);
    }
    expect(contact.clearanceM[43]).toBeGreaterThan(.018);
    expect(contact.clearanceM[36]).toBeLessThan(.0005);
    expect(strikeSupport(base, TANG_GRIP, ANVIL_HOME, contact, N - 1)).toBe('proud');
  });

  it('changes only the offsets, along the blow: sections and lengths are bit-identical and the volume is equal', () => {
    const shape = clone(base);
    const volume = forge.volumeM3(shape);
    const { rest } = laid(shape, TANG_GRIP, Math.PI);
    // Too cold for one light blow to land it, so nothing is forged and the set-down is all that happened.
    const result = forge.applyStrike(shape, at(800), { atM: tipAim(shape), rollRad: Math.PI, energyJ: 15, hammer: 'face', rest }, C);
    expect(result.setDownM).toBeGreaterThan(.01);
    expect(shape.ds).toEqual(base.ds);
    expect(shape.section).toEqual(base.section);
    expect(forge.volumeM3(shape)).toBe(volume);
    let moved = 0;
    for (let i = 0; i < N; i++) {
      // Turned over, the blow axis is −v: the drop raises v and leaves u alone.
      expect(shape.offset[2 * i]).toBeCloseTo(base.offset[2 * i]!, 12);
      const drop = shape.offset[2 * i + 1]! - base.offset[2 * i + 1]!;
      expect(drop).toBeGreaterThanOrEqual(0);
      if (drop > 0) moved++;
    }
    expect(moved).toBeGreaterThan(0);
  });

  it('at 1350 K one light blow drops the tip end by its whole clearance; at 800 K the same blow stops short', () => {
    const blow = (tempK: number) => {
      const shape = clone(base);
      const { rest, contact } = laid(shape, TANG_GRIP, Math.PI);
      const result = forge.applyStrike(shape, at(tempK), { atM: tipAim(shape), rollRad: Math.PI, energyJ: STRIKE_ENERGY_J.light, hammer: 'face', rest }, C);
      const after = solveContact(shape, TANG_GRIP, ANVIL_HOME, Math.PI, A);
      return { result, gap: after.clearanceM[N - 1]!, heldY: after.heldY - contact.heldY };
    };
    const hot = blow(1350);
    // The whole clearance of the tip end (20.9 mm).
    expect(hot.result.setDownM).toBeCloseTo(laid(base, TANG_GRIP, Math.PI).contact.clearanceM[N - 1]!, 6);
    expect(hot.result.setDownM).toBeCloseTo(.021, 3);
    expect(hot.result.bendJ).toBeLessThan(2);
    expect(hot.gap).toBeLessThan(1e-5);
    const dull = blow(800);
    expect(dull.result.bendJ).toBeCloseTo(STRIKE_ENERGY_J.light, 9);
    expect(dull.result.setDownM).toBeGreaterThan(.012);
    expect(dull.result.setDownM).toBeLessThan(.02);
    expect(dull.gap).toBeGreaterThan(.001);
    // A blow that does not land forges nothing.
    expect(dull.result.peakStrain).toBe(0);
    expect(Array.from(dull.result.strain).every((e) => e === 0)).toBe(true);
    // Neither moves the bar in the tongs: nothing went below the face.
    expect(Math.abs(hot.heldY)).toBeLessThan(1e-6);
    expect(Math.abs(dull.heldY)).toBeLessThan(1e-6);
  });

  it('the hinge forms where lever / plastic moment is largest, at the root of the thin tip, and the work is Mp·θ', () => {
    const hinge = (tempK: number) => {
      const shape = clone(base);
      const { contact } = laid(shape, TANG_GRIP, Math.PI);
      const gaps = Float64Array.from(contact.clearanceM);
      const out = setDown(shape, at(tempK), 'tang', gaps, N - 1, 0, -1, 1000, C);
      return { ...out.hinges[0]!, count: out.hinges.length, mp: plasticMomentNm(base, at(tempK), 44, 0, -1, C) };
    };
    const hot = hinge(1350);
    expect(hot.count).toBe(1);
    // At the root of the 3 mm tip. The design report's prototype hinged at 43 and turned 0.297 rad; since strike v2
    // phase A the 3 mm tip starts a station nearer the end (the friction hill), so the lever is shorter. 0.396 rad
    // before phase C; the tip the smith stops at 3 mm (`flattened`) is a little shorter and stands 20.9 mm up.
    expect(hot).toMatchObject({ kind: 'cantilever', station: 44 });
    expect(hot.angleRad).toBeCloseTo(.372, 2);
    expect(hot.dropM).toBeCloseTo(.021, 3);
    expect(hot.workJ).toBeCloseTo(hot.mp * hot.angleRad, 9);
    // The same bend takes more work the colder the steel: about 0.55, 3.9, 11 and 24 J.
    const work = [1350, 1000, 800, 293].map((k) => hinge(k).workJ);
    expect(work[0]).toBeGreaterThan(.5);
    expect(work[0]).toBeLessThan(.7);
    expect(work[1]! / work[0]!).toBeGreaterThan(4);
    expect(work[2]! / work[1]!).toBeGreaterThan(2);
    expect(work[3]).toBeGreaterThan(21);
    expect(work[3]).toBeLessThan(26);
  });

  it('a cantilever whose end has touched goes on as three-point in the same blow, and lands the station struck', () => {
    const shape = clone(base);
    const { contact } = laid(shape, TANG_GRIP, Math.PI);
    const gaps = Float64Array.from(contact.clearanceM);
    const aim = N - 2;
    const out = setDown(shape, at(1350), 'tang', gaps, aim, 0, -1, STRIKE_ENERGY_J.light, C);
    expect(out.hinges.map((h) => h.kind)).toEqual(['cantilever', 'threePoint']);
    expect(out.hinges[1]).toMatchObject({ station: aim });
    expect(out.landed).toBe(true);
    expect(out.bendJ).toBeLessThan(4);
    expect(out.bendJ).toBeCloseTo((out.hinges[0]!.workJ + out.hinges[1]!.workJ) / STRIKE.bendEfficiency, 9);
    const after = solveContact(shape, TANG_GRIP, ANVIL_HOME, Math.PI, A);
    expect(after.clearanceM[aim]).toBeLessThan(1e-5);
    expect(after.clearanceM[N - 1]).toBeLessThan(1e-5);
    expect(after.heldY).toBeCloseTo(contact.heldY, 6);
  });
});

describe('set-down: cold stout stock resists', () => {
  // 24 mm square stock, its last 25 mm standing 12 mm off the face.
  const overhang = () => restWith(range(44, N - 1), .012);
  const blow = (tempK: number) => {
    const shape = forge.createStock(STOCK);
    const result = forge.applyStrike(shape, at(tempK), { atM: .297, rollRad: 0, energyJ: STRIKE_ENERGY_J.heavy, hammer: 'face', rest: overhang() }, C);
    return { result, shape };
  };

  it('a 24 mm square overhang at 293 K moves under 1 mm with a full 90 J blow, and the blow is spent', () => {
    const { result, shape } = blow(293);
    expect(result.setDownM).toBeGreaterThan(0);
    expect(result.setDownM).toBeLessThan(.001);
    expect(result.bendJ).toBeCloseTo(STRIKE_ENERGY_J.heavy, 9);
    expect(result.peakStrain).toBe(0);
    expect(shape.section).toEqual(forge.createStock(STOCK).section);
  });

  it('the same overhang at 1350 K lands, and what the bend left forges it', () => {
    const { result } = blow(1350);
    expect(result.setDownM).toBeCloseTo(.012, 6);
    expect(result.bendJ).toBeLessThan(STRIKE_ENERGY_J.heavy);
    expect(result.peakStrain).toBeGreaterThan(0);
  });
});

describe('set-down: three-point, a hollow between two rests', () => {
  /** Stock bowed up 12 mm over 8.75 cm, its crest at station 30. */
  const bowed = () => {
    const shape = forge.createStock(STOCK);
    for (let i = 0; i < N; i++) {
      const dx = (i - 30) * (STOCK.lengthM / N);
      if (Math.abs(dx) < .04) shape.offset[2 * i + 1] = .012 * (1 - (dx / .04) ** 2);
    }
    return shape;
  };

  it('the station struck drops onto the face, no station ends below it, and neither rest moves', () => {
    const shape = bowed();
    const before = clone(shape);
    const { contact, rest } = laid(shape, TANG_GRIP, 0);
    expect(contact.clearanceM[30]).toBeCloseTo(.012, 5);
    expect(contact.contact01[23]).toBeGreaterThan(0);
    expect(contact.contact01[37]).toBeGreaterThan(0);
    expect(strikeSupport(shape, TANG_GRIP, ANVIL_HOME, contact, 30)).toBe('spanning');
    const result = forge.applyStrike(shape, at(1350), { atM: centre(shape, 30), rollRad: 0, energyJ: STRIKE_ENERGY_J.heavy, hammer: 'face', rest }, C);
    expect(result.setDownM).toBeCloseTo(.012, 5);
    expect(result.bendJ).toBeGreaterThan(20);
    expect(result.bendJ).toBeLessThan(STRIKE_ENERGY_J.heavy);
    for (let i = 0; i < N; i++) {
      const drop = before.offset[2 * i + 1]! - shape.offset[2 * i + 1]!;
      if (i <= 23 || i >= 37) expect(drop, `rest ${i}`).toBe(0);
      else if (i !== 30) expect(drop, `station ${i}`).toBeLessThanOrEqual(.012 + 1e-9);
    }
  });

  it('the drop is a tent: largest under the hammer, falling to nothing at each rest', () => {
    const shape = bowed();
    const before = clone(shape);
    const { contact } = laid(shape, TANG_GRIP, 0);
    const gaps = Float64Array.from(contact.clearanceM);
    const out = setDown(shape, at(1350), 'tang', gaps, 30, 0, 1, STRIKE_ENERGY_J.heavy, C);
    expect(out.hinges.every((h) => h.kind === 'threePoint' && h.station === 30)).toBe(true);
    expect(out.landed).toBe(true);
    const drop = (i: number) => before.offset[2 * i + 1]! - shape.offset[2 * i + 1]!;
    for (let i = 24; i < 30; i++) expect(drop(i + 1)).toBeGreaterThan(drop(i));
    for (let i = 30; i < 36; i++) expect(drop(i + 1)).toBeLessThan(drop(i));
    expect(drop(23)).toBe(0);
    expect(drop(37)).toBe(0);
    // The forge's own account of the gaps is the solver's afterwards: nothing below the face, the bar not lifted.
    const after = solveContact(shape, TANG_GRIP, ANVIL_HOME, 0, A);
    expect(after.heldY).toBeCloseTo(contact.heldY, 6);
    for (let i = 20; i <= 40; i++) expect(after.clearanceM[i]).toBeCloseTo(gaps[i]!, 5);
  });

  it('colder, the same blow closes less of it: the energy is spent before the bar lands', () => {
    const closed = (tempK: number) => {
      const shape = bowed();
      const { rest } = laid(shape, TANG_GRIP, 0);
      return forge.applyStrike(shape, at(tempK), { atM: centre(shape, 30), rollRad: 0, energyJ: STRIKE_ENERGY_J.heavy, hammer: 'face', rest }, C);
    };
    const warm = closed(1000), cold = closed(293);
    expect(warm.bendJ).toBeCloseTo(STRIKE_ENERGY_J.heavy, 9);
    expect(warm.setDownM).toBeGreaterThan(.002);
    expect(warm.setDownM).toBeLessThan(.012);
    expect(cold.setDownM).toBeLessThan(warm.setDownM! / 4);
    expect(warm.peakStrain).toBe(0);
  });
});

describe('set-down: only toward the anvil, and only where a hinge can form', () => {
  it('a station over nothing is not bent: there is no finite gap to close', () => {
    const shape = forge.createStock(STOCK);
    const rest = restWith(range(44, N - 1), Infinity);
    const before = clone(shape);
    const result = forge.applyStrike(shape, at(1350), { atM: .297, rollRad: 0, energyJ: 90, hammer: 'face', rest }, C);
    expect(result.setDownM).toBeUndefined();
    expect(result.bendJ).toBeUndefined();
    expect(shape.offset.subarray(2 * 44)).toEqual(before.offset.subarray(2 * 44));
    // And nothing over the air took strain (F7).
    expect(Array.from(result.strain.subarray(44)).every((e) => e === 0)).toBe(true);
  });

  it('resting only toward the free end there is no hinge: the tongs carry that part', () => {
    const shape = forge.createStock(STOCK);
    // Tang held: stations 10 to 20 stand 15 mm off the face, and the only rests are beyond them.
    const rest = restWith(range(0, 20), .015);
    const before = shape.offset.slice();
    const result = forge.applyStrike(shape, at(1350), { atM: centre(shape, 15), rollRad: 0, energyJ: 90, hammer: 'face', rest }, C);
    expect(result.setDownM).toBeUndefined();
    expect(shape.offset).toEqual(before);
  });

  it('the solver agrees with the forge after any set-down: same rest height, nothing inside the anvil (seeded)', () => {
    let seed = 7;
    const random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    let bent = 0;
    for (let n = 0; n < 300; n++) {
      const grip = random() < .5 ? TANG_GRIP : TIP;
      const shape = forge.createStock(STOCK);
      // Two or three smooth bows, up to 2 cm high.
      for (let b = 0; b < 2 + Math.floor(random() * 2); b++) {
        const mid = 4 + random() * 40, width = 2 + random() * 8, height = (random() - .2) * .02;
        for (let i = 0; i < N; i++) shape.offset[2 * i + 1] = shape.offset[2 * i + 1]! + height * Math.exp(-(((i - mid) / width) ** 2));
      }
      const pose: BarPose = { x: -.3 + random() * .25, z: (random() - .5) * .04, tiltRad: 0 };
      const contact = solveContact(shape, grip, pose, 0, A);
      const aim = Math.floor(random() * N);
      const gap = contact.clearanceM[aim]!;
      if (!(gap > STRIKE_CONTACT_M) || !Number.isFinite(gap)) continue;
      const gaps = Float64Array.from(contact.clearanceM);
      const before = shape.offset.slice();
      const out = setDown(shape, at(293 + random() * 1100), grip.end, gaps, aim, 0, 1, 5 + random() * 200, C);
      const after = solveContact(shape, grip, pose, 0, A);
      expect(after.heldY, `case ${n}`).toBeCloseTo(contact.heldY, 6);
      for (let i = 0; i < N; i++) {
        expect(shape.offset[2 * i + 1]!, `case ${n} station ${i} only ever drops`).toBeLessThanOrEqual(before[2 * i + 1]!);
        if (Number.isFinite(gaps[i]!)) expect(after.clearanceM[i], `case ${n} station ${i}`).toBeCloseTo(gaps[i]!, 5);
      }
      expect(out.bendJ).toBeGreaterThanOrEqual(0);
      if (out.setDownM > 0) bent++;
    }
    expect(bent).toBeGreaterThan(40);
  });
});

describe('set-down: the bar drops toward the anvil whichever end is held', () => {
  // The tip grip mirrors the roll into the section frame (`materialRoll`), so the blow axis flips with it.
  for (const grip of [TANG_GRIP, TIP]) {
    for (const handRoll of [0, Math.PI / 2, Math.PI, -Math.PI / 2, .3]) {
      it(`${grip.end} held, hand roll ${handRoll.toFixed(2)}: the free end struck from the far side comes down`, () => {
        // Flattened with that side up, then turned over: the free end stands off the face.
        const shape = flattened(20, grip, handRoll + Math.PI);
        const { contact, rest } = laid(shape, grip, handRoll);
        const atM = grip.end === 'tang' ? forge.lengthM(shape) - .004 : .004;
        const aim = stationAt(shape, atM);
        const gap = contact.clearanceM[aim]!;
        expect(gap).toBeGreaterThan(.005);
        expect(strikeSupport(shape, grip, ANVIL_HOME, contact, aim)).toBe('proud');
        expect(rest.held).toBe(grip.end);
        const result = forge.applyStrike(shape, at(1350), { atM, rollRad: materialRoll(grip, handRoll), energyJ: 1, hammer: 'face', rest }, C);
        expect(result.setDownM).toBeGreaterThan(.004);
        const after = solveContact(shape, grip, ANVIL_HOME, handRoll, A);
        // Toward the anvil, not away, and never through it.
        expect(after.clearanceM[aim]!).toBeLessThan(gap - .004);
        expect(after.heldY).toBeCloseTo(contact.heldY, 6);
      });
    }
  }
});

describe('set-down: what the bend leaves forges the bar', () => {
  // Ten blows: the tip is 13 mm up when turned over and still thick enough to be forged.
  const base = flattened(10);
  const strike = (shape: BilletShape, energyJ: number) => {
    const { rest } = laid(shape, TANG_GRIP, Math.PI);
    return forge.applyStrike(shape, at(1350), { atM: forge.lengthM(shape) - .005, rollRad: Math.PI, energyJ, hammer: 'face', rest }, C);
  };

  it('a blow that lands forges with E − bendJ: the same as a blow that only lands, then a blow with the rest', () => {
    const once = clone(base);
    const whole = strike(once, STRIKE_ENERGY_J.heavy);
    expect(whole.setDownM).toBeGreaterThan(.01);
    expect(whole.bendJ).toBeGreaterThan(0);
    expect(whole.bendJ).toBeLessThan(STRIKE_ENERGY_J.heavy / 2);
    expect(whole.peakStrain).toBeGreaterThan(.02);

    const twice = clone(base);
    const landing = strike(twice, whole.bendJ!);
    expect(landing.bendJ).toBeCloseTo(whole.bendJ!, 9);
    expect(landing.peakStrain).toBe(0);
    const forging = strike(twice, STRIKE_ENERGY_J.heavy - whole.bendJ!);
    expect(forging.setDownM ?? 0).toBe(0);
    expect(forging.peakStrain).toBeCloseTo(whole.peakStrain, 5);
    for (let i = 0; i < N; i++) {
      expect(twice.ds[i]).toBeCloseTo(once.ds[i]!, 7);
      expect(twice.offset[2 * i + 1]).toBeCloseTo(once.offset[2 * i + 1]!, 6);
    }
  });

  it('a blow that does not land has no strain at all, so the worker sees no work', () => {
    const shape = clone(base);
    const result = strike(shape, .2);
    expect(result.bendJ).toBeCloseTo(.2, 9);
    expect(result.setDownM).toBeGreaterThan(0);
    expect(result.peakStrain).toBe(0);
    expect(Array.from(result.strain).every((e) => e === 0)).toBe(true);
    expect(shape.section).toEqual(base.section);
    expect(shape.ds).toEqual(base.ds);
  });
});

describe('set-down: a carried station is set down only when that is cheap', () => {
  // A hollow 4 mm deep with a rest 25 mm away on each side: M1's bridged blow, the hammer's face reaching both rests.
  const hollow = () => restWith(range(27, 33), .004);
  const blow = (dims: { widthM: number; thicknessM: number }, tempK: number, energyJ: number) => {
    const shape = forge.createStock({ lengthM: .3, ...dims });
    const before = clone(shape);
    const result = forge.applyStrike(shape, at(tempK), { atM: centre(shape, 30), rollRad: 0, energyJ, hammer: 'face', rest: hollow() }, C);
    return { result, dropped: before.offset[2 * 30 + 1]! - shape.offset[2 * 30 + 1]!, thinned: before.section[(30 * BILLET.radial + 8) * 2 + 1]! - shape.section[(30 * BILLET.radial + 8) * 2 + 1]! };
  };

  it('stout stock (24 mm at 1200 K) is forged where it hovers, as in M1: no set-down, the whole blow forges', () => {
    const { result, thinned } = blow({ widthM: .024, thicknessM: .024 }, 1200, STRIKE_ENERGY_J.heavy);
    expect(result.setDownM).toBeUndefined();
    expect(result.bendJ).toBeUndefined();
    expect(result.peakStrain).toBeGreaterThan(.1);
    expect(thinned).toBeGreaterThan(0);
    // Bending it over 25 mm would have taken more than a quarter of the blow; the share allowed is a tenth.
    const shape = forge.createStock(STOCK);
    const gaps = Float64Array.from(hollow().clearanceM);
    const needed = plasticMomentNm(shape, at(1200), 30, 0, 1, C) * .004 * (2 / .025);
    expect(needed / STRIKE.efficiency).toBeGreaterThan(.25 * STRIKE_ENERGY_J.heavy);
    expect(setDown(shape, at(1200), 'tang', gaps, 30, 0, 1, STRIKE_ENERGY_J.heavy, C)).toMatchObject({ carried: true, landed: false, setDownM: 0, bendJ: 0 });
    // Refused, the gaps are left as they were for the forging that follows.
    expect(Array.from(gaps)).toEqual(Array.from(hollow().clearanceM));
  });

  it('a thin hot tip (5 mm at 1350 K) in the same hollow is set down, for well under a tenth of the blow, then forged', () => {
    const { result, dropped } = blow({ widthM: .024, thicknessM: .005 }, 1350, STRIKE_ENERGY_J.heavy);
    expect(result.setDownM).toBeCloseTo(.004, 6);
    expect(result.bendJ).toBeLessThan(SUPPORT.carriedShare * STRIKE_ENERGY_J.heavy);
    expect(result.bendJ).toBeGreaterThan(0);
    expect(result.peakStrain).toBeGreaterThan(0);
    // Down by the hollow, less the half of its thinning that pins the underside.
    expect(dropped).toBeGreaterThan(.003);
  });

  it('cold, 8 mm stock in the same hollow is past the threshold again: it is forged where it hovers', () => {
    const { result, thinned } = blow({ widthM: .024, thicknessM: .008 }, 293, STRIKE_ENERGY_J.heavy);
    expect(result.setDownM).toBeUndefined();
    expect(result.bendJ).toBeUndefined();
    expect(thinned).toBeGreaterThan(0);
  });

  it('is not carried when a rest is farther than a face width, or the hollow deeper than a blow reaches', () => {
    const shape = forge.createStock(STOCK);
    const far = Float64Array.from(restWith(range(22, 38), .004).clearanceM);
    expect(setDown(shape, at(1350), 'tang', far, 30, 0, 1, 90, C)).toMatchObject({ carried: false, landed: true });
    const deep = Float64Array.from(restWith(range(27, 33), .012).clearanceM);
    expect(setDown(forge.createStock(STOCK), at(1350), 'tang', deep, 30, 0, 1, 90, C).carried).toBe(false);
  });
});

describe('set-down: carrying ends where forging does', () => {
  // The dead end found in the browser. A drawn tip turned over came half down with the first blow: its end landed
  // and the station struck was left arched 8.4 mm up, 5.6 mm thick, between rests 6 mm and 25 mm away. Landing it
  // took about 40 % of a blow, so the carried rule refused every blow after, and each one only thinned it in the air.
  const ARCH = [.0013, .0049, .0115, .0084];
  const arched = (): StrikeRest => {
    const rest = restWith([], 0);
    ARCH.forEach((gap, n) => {
      rest.clearanceM[43 + n] = gap;
      rest.contact01[43 + n] = 0;
    });
    return rest;
  };
  const tongue = (thicknessM: number) => forge.createStock({ lengthM: .3, widthM: .05, thicknessM });

  it('a thin tip arched under a centimetre between two near rests is bent down, whatever that takes', () => {
    const shape = tongue(.0056);
    const result = forge.applyStrike(shape, at(1040), { atM: centre(shape, 46), rollRad: 0, energyJ: STRIKE_ENERGY_J.heavy, hammer: 'face', rest: arched() }, C);
    expect(result.setDownM).toBeCloseTo(.0084, 4);
    // Far more than the tenth a carried station may take, and well inside one blow.
    expect(result.bendJ).toBeGreaterThan(2 * SUPPORT.carriedShare * STRIKE_ENERGY_J.heavy);
    expect(result.bendJ).toBeLessThan(STRIKE_ENERGY_J.heavy);
    const gaps = Float64Array.from(arched().clearanceM);
    expect(setDown(tongue(.0056), at(1040), 'tang', gaps, 46, 0, 1, STRIKE_ENERGY_J.heavy, C)).toMatchObject({ carried: false, landed: true });
  });

  it('the line is twice the thickness left to forge: at 7.5 mm the same arch is carried, at 6.9 mm it is not', () => {
    // 8.4 mm deep: carried while 2 × (thickness − 3 mm) reaches it, so from 7.2 mm up.
    for (const [thicknessM, carried] of [[.0075, true], [.0069, false]] as const) {
      const gaps = Float64Array.from(arched().clearanceM);
      expect(setDown(tongue(thicknessM), at(1040), 'tang', gaps, 46, 0, 1, STRIKE_ENERGY_J.heavy, C).carried, `${thicknessM * 1000} mm`).toBe(carried);
    }
    expect(SUPPORT.carriedDepth * (.0072 - STRIKE.minThicknessM)).toBeCloseTo(.0084, 9);
  });

  it('stock at its least thickness is never carried, however shallow it hovers', () => {
    const gaps = Float64Array.from(restWith(range(27, 33), .002).clearanceM);
    const shape = forge.createStock({ lengthM: .3, widthM: .024, thicknessM: STRIKE.minThicknessM });
    expect(setDown(shape, at(293), 'tang', gaps, 30, 0, 1, STRIKE_ENERGY_J.heavy, C).carried).toBe(false);
  });

  it('no blow on a hovering station is wasted: it sets the bar down, or it forges the station struck', () => {
    let bent = 0, forged = 0;
    for (const thicknessM of [.003, .0035, .0045, .0056, .007, .009, .012, .018, .024]) {
      for (const gapM of [.0015, .003, .005, .0084, .0095]) {
        for (const tempK of [293, 800, 1040, 1350]) {
          const shape = forge.createStock({ lengthM: .3, widthM: .03, thicknessM });
          const rest = restWith(range(44, 46), gapM);
          const result = forge.applyStrike(shape, at(tempK), { atM: centre(shape, 46), rollRad: 0, energyJ: STRIKE_ENERGY_J.heavy, hammer: 'face', rest }, C);
          const where = `${thicknessM * 1000} mm thick, ${gapM * 1000} mm up, ${tempK} K`;
          if ((result.setDownM ?? 0) > 0) bent++;
          else {
            forged++;
            expect(result.strain[46], where).toBeGreaterThan(0);
          }
        }
      }
    }
    // Both happen across the sweep.
    expect(bent).toBeGreaterThan(40);
    expect(forged).toBeGreaterThan(20);
  });
});

describe('set-down: a save keeps it', () => {
  it('the offsets round-trip through toSave and parseSave', () => {
    const piece = newPiece();
    piece.shape = flattened();
    const { rest } = laid(piece.shape, TANG_GRIP, Math.PI);
    const result = forge.applyStrike(piece.shape, at(1350), { atM: forge.lengthM(piece.shape) - .005, rollRad: Math.PI, energyJ: 15, hammer: 'face', rest }, C);
    expect(result.setDownM).toBeCloseTo(.021, 3);
    const player = { x: 0, z: 0, yaw: 0, pitch: 0 };
    const game = toSave(piece, 'anvil', player, createSimCore().snapshot(), true, forge.summarize(piece.shape), '2026-12-13T00:00:00.000Z');
    const back = parseSave(structuredClone(game));
    expect(back).not.toBeNull();
    expect(back!.piece.shape.offset).toEqual(piece.shape.offset);
    expect(back!.piece.shape.ds).toEqual(piece.shape.ds);
    expect(back!.piece.shape.section).toEqual(piece.shape.section);
    // Laid down again it rests as it did: the tip on the face.
    const after = solveContact(back!.piece.shape, TANG_GRIP, ANVIL_HOME, Math.PI, A);
    expect(after.clearanceM[N - 1]).toBeLessThan(1e-5);
  });
});
