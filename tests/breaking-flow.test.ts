/**
 * Strike v2 phase C (docs/17 §4.3–4.7, §10 C): a blow that parts the bar, carried through the core with the real
 * worker: the split gate, the cut that keeps the held side, the offcut, and the words.
 */
import { describe, expect, it } from 'vitest';
import type { BilletShape, StrikeInput, StrikeResult } from '../src/contracts/billet';
import { BILLET, IMMERSION_FROM, SIM, STEELS, STOCK } from '../src/contracts/constants';
import type { SimCommand } from '../src/contracts/sim';
import type { StationEffect, StationId } from '../src/contracts/station';
import { FINISH, type Grip, type Hole, type SteelGrade, type Workpiece } from '../src/contracts/workpiece';
import { breakAfterStrike, minHeldM, partAtM } from '../src/core/stations/breaks';
import { createEffects, type EffectPorts, type OffcutEffect } from '../src/core/stations/effects';
import type { StationController, StationFrame } from '../src/core/stations/station';
import { createWorkpieceStore, newPiece } from '../src/core/workpiece';
import { forge } from '../src/forge';
import { extentAlong } from '../src/forge/bench';
import { PART } from '../src/forge/tuning';
import { crackSeenRemark, NEARLY_THROUGH_REMARK, OPENING_REMARK, partRemark, WOULD_BREAK_REMARK } from '../src/game/breaking';
import { maxBiteM } from '../src/game/grip';
import { parseSave, toSave } from '../src/game/save';
import { SUPPORT_REMARK } from '../src/game/stations/anvil';
import { drawnDamage } from '../src/render/damageLook';
import { SimEngine } from '../src/sim/simCore';
import { WORK } from '../src/sim/tuning';

const N = BILLET.stations;
const R = BILLET.radial;

interface Rig {
  engine: SimEngine;
  store: ReturnType<typeof createWorkpieceStore>;
  sent: SimCommand[];
  remarks: string[];
  offcuts: OffcutEffect[];
  log: string[];
  /** Every station's `tangTrimmed` calls, `station:removedM`. */
  trims: string[];
  /** The worker's surface heat just before it took the last `cut`. */
  beforeCut: Float64Array | null;
  apply(effects: StationEffect[]): void;
  /** One blow through the effects applier. */
  strike(blow: StrikeInput): void;
  /** `seconds` of worker ticks. */
  wait(seconds: number): void;
  realDamage: boolean;
}

/** The real worker behind the sim port, a real store, fake stations: what the engine wires, minus the scene. */
function rig(piece: Workpiece = newPiece()): Rig {
  const engine = new SimEngine();
  const store = createWorkpieceStore();
  store.load(piece, 'anvil');
  const sent: SimCommand[] = [];
  const remarks: string[] = [];
  const offcuts: OffcutEffect[] = [];
  const log: string[] = [];
  const trims: string[] = [];
  let time = 0;
  const r: Rig = {
    engine, store, sent, remarks, offcuts, log, trims, beforeCut: null, realDamage: false,
    apply: (effects) => fx.apply(effects, () => ({}) as StationFrame),
    strike: (blow) => r.apply([{ type: 'strike', blow, energy01: 1 }]),
    wait(seconds) {
      for (let t = 0; t < Math.round(seconds / SIM.dt); t++) engine.step();
      time += seconds;
    },
  };
  const ports: EffectPorts = {
    store,
    sim: {
      send: (command) => {
        sent.push(command);
        log.push(`sim:${command.type}`);
        if (command.type === 'cut') r.beforeCut = Float64Array.from(engine.bar.surfaceK);
        engine.handle(command);
      },
      latest: () => engine.snapshot(),
    },
    timeS: () => time,
    remark: (text) => {
      remarks.push(text);
      log.push(`remark:${text}`);
    },
    flint: () => {},
    landed: () => log.push('landed'),
    newPiece: () => {},
    realDamage: () => r.realDamage,
    offcut: (offcut) => {
      offcuts.push(offcut);
      log.push('offcut');
    },
  };
  store.subscribe((change) => log.push(`store:${change}`));
  const fake = (id: StationId): StationController => ({
    id, enter: () => {}, exit: () => {}, release: () => {},
    step: () => ({ effects: [], pumping: false, walkSpeed: 0, camera: { anvilFocus: false, watchHearth: false } }),
    pose: () => null, hud: () => ({ prompt: null, reticle: 'idle', charge01: null, anvil: null }), reset: () => {}, debugState: () => ({}),
    tangTrimmed: (removedM, after) => {
      trims.push(`${id}:${removedM}`);
      // Called once the bar is cut: the piece it is handed is the shorter one.
      expect(after).toBe(store.piece());
      log.push('tangTrimmed');
    },
  });
  const fx = createEffects(ports, { roam: fake('roam'), anvil: fake('anvil'), inspect: fake('inspect'), vise: fake('vise'), grindstone: fake('grindstone') }, { station: 'anvil', lit: true });
  engine.handle({ type: 'reset', geometry: forge.summarize(store.piece().shape), carbonPct: store.carbonPct() });
  engine.handle({ type: 'placement', placement: { medium: 'anvil', from01: IMMERSION_FROM.anvil, to01: 1, airSpeed: 0 } });
  return r;
}

/** A piece of `steel` with `shape`, held by `grip`. */
function pieceOf(shape: BilletShape, grip: Grip = { end: 'tang', fromEndM: 0 }, steel: SteelGrade = 'mild'): Workpiece {
  return { ...newPiece(steel), shape, grip };
}

const heat = (r: Rig, tempK: number) => {
  r.engine.bar.surfaceK.fill(tempK);
  r.engine.bar.coreK.fill(tempK);
};

const peen = (atM: number): StrikeInput => ({ atM, rollRad: 0, energyJ: 90, hammer: 'peen', die: { yawRad: 0 } });
const face = (atM: number): StrikeInput => ({ atM, rollRad: 0, energyJ: 90, hammer: 'face', die: { yawRad: 0 } });
/** A flat bar 1.6 mm thick: one peen blow drives it through. */
const sheet = () => forge.createStock({ lengthM: STOCK.lengthM, widthM: STOCK.widthM, thicknessM: 0.0016 });
const cuts = (r: Rig) => r.sent.filter((c) => c.type === 'cut');

describe('the user\'s test: the peen driven into one spot of a hot bar (docs/17 §4.3)', () => {
  for (const steel of ['mild', 'highCarbon'] as const) {
    it(`${steel}: from 1450 K, 90 J a second, it parts in 8 to 20 blows, and the kept piece and the offcut keep the volume`, () => {
      // Measured: mild 12 blows, high-carbon 11; both driven through.
      const r = rig(pieceOf(forge.createStock(STOCK), undefined, steel));
      expect(r.store.carbonPct()).toBe(STEELS[steel].carbonPct);
      heat(r, 1450);
      let blows = 0, before = 0;
      while (r.offcuts.length === 0 && blows < 40) {
        before = forge.volumeM3(r.store.piece().shape);
        r.strike(peen(0.2));
        blows++;
        r.wait(1);
      }
      expect(blows).toBeGreaterThanOrEqual(8);
      expect(blows).toBeLessThanOrEqual(20);
      const [offcut] = r.offcuts;
      const kept = forge.volumeM3(r.store.piece().shape);
      expect(kept + offcut!.lengthM * offcut!.areaM2).toBeCloseTo(before, 12);
      expect(Math.abs(kept + offcut!.lengthM * offcut!.areaM2 - before) / before).toBeLessThan(1e-6);
      // Held by the tang, the tip falls, hot, and the bar is that much shorter.
      expect(offcut).toMatchObject({ end: 'tip' });
      expect(offcut!.tempK).toBeGreaterThan(900);
      expect(forge.lengthM(r.store.piece().shape)).toBeCloseTo(offcut!.atM, 9);
      expect(r.remarks.at(-1)).toBe(partRemark('through', 'tip', false));
      // The worker cut its bar the same way.
      expect(cuts(r)).toHaveLength(1);
    });
  }
});

describe('a break, through the core', () => {
  it('drops the offcut before the remove, sends the damage with the strike, and its words are said last', () => {
    const r = rig(pieceOf(sheet()));
    heat(r, 1300);
    r.apply([
      { type: 'strike', blow: peen(0.15), energy01: 1 },
      // A station's own remark later in the batch (a hung blow's advice) does not cover the break.
      { type: 'remark', text: 'Hanging in the air', key: SUPPORT_REMARK.unsupported },
    ]);
    const strike = r.sent.find((c) => c.type === 'strike');
    expect(strike?.type === 'strike' && strike.crackDelta).toBeInstanceOf(Float32Array);
    const order = r.log.filter((l) => l === 'offcut' || l === 'sim:cut' || l === 'sim:strike' || l === 'landed');
    expect(order).toEqual(['sim:strike', 'landed', 'offcut', 'sim:cut']);
    expect(r.remarks.at(-1)).toBe(partRemark('through', 'tip', false));
  });

  for (const end of ['tang', 'tip'] as const) {
    it(`keeps the held side (${end} in the tongs), remaps holes and finish, and the worker's heat follows source`, () => {
      const shape = sheet();
      const atM = 0.15;
      const piece = pieceOf(shape, { end, fromEndM: 0 });
      // A hole on the kept side, well clear of the break, and a ground face on the kept side.
      const keptStation = end === 'tang' ? 6 : N - 7;
      const hole: Hole = { station: keptStation, along01: 0.5, axisRad: Math.PI / 2, acrossM: 0, diameterM: 0.004, depthM: 0.001 };
      piece.holes = [hole];
      piece.surface.finish.fill(FINISH.scale);
      for (let s = 0; s < R; s++) piece.surface.finish[keptStation * R + s] = FINISH.ground;
      const r = rig(piece);
      // A heat that rises along the bar, so the worker's remap can be read.
      for (let i = 0; i < N; i++) {
        r.engine.bar.surfaceK[i] = 1200 + 2 * i;
        r.engine.bar.coreK[i] = 1200 + 2 * i;
      }
      const lengthBefore = forge.lengthM(shape);
      // The store holds this piece and replaces its parts as it changes: keep the finish as it was.
      const finish = piece.surface.finish.slice();
      r.strike(peen(atM));
      const [offcut] = r.offcuts;
      expect(offcut).toMatchObject({ end: end === 'tang' ? 'tip' : 'tang' });
      const after = r.store.piece();
      const cut = cuts(r)[0];
      if (cut?.type !== 'cut') throw new Error('expected a cut');
      // The kept side is the held one: its stations come from that end.
      // The blow drew the bar a little longer; the kept side and the offcut make up the bar it left.
      const struckM = forge.lengthM(after.shape) + offcut!.lengthM;
      expect(struckM).toBeGreaterThan(lengthBefore);
      if (end === 'tang') {
        expect(cut.source[0]).toBe(0);
        expect(forge.lengthM(after.shape)).toBeCloseTo(offcut!.atM, 9);
        expect(after.shape.trimmed).toBe(true);
      } else {
        expect(cut.source[N - 1]).toBe(N - 1);
        expect(forge.lengthM(after.shape)).toBeCloseTo(struckM - offcut!.atM, 9);
        expect(after.shape.trimmedTang).toBe(true);
      }
      // The hole stays in the same metal, and the ground face follows its station.
      expect(after.holes).toHaveLength(1);
      expect(cut.source[after.holes![0]!.station]).toBe(keptStation);
      expect(after.surface.finish.filter((f) => f === FINISH.ground).length).toBeGreaterThanOrEqual(R);
      for (let k = 0; k < N; k++) {
        const from = cut.source[k]!;
        for (let s = 0; s < R; s++) expect(after.surface.finish[k * R + s]).toBe(finish[from * R + s]);
        // The worker's heat follows source.
        expect(r.engine.bar.surfaceK[k]).toBe(r.beforeCut![from]);
      }
    });
  }

  it('tells every station when the tang end fell (tip held), after the cut, with the length that fell; not when the tip fell', () => {
    const tip = rig(pieceOf(sheet(), { end: 'tip', fromEndM: 0 }));
    heat(tip, 1300);
    tip.strike(peen(0.15));
    expect(tip.offcuts).toHaveLength(1);
    const fell = tip.offcuts[0]!.lengthM;
    expect(tip.trims.sort()).toEqual(['anvil', 'grindstone', 'inspect', 'roam', 'vise'].map((id) => `${id}:${fell}`));
    expect(tip.log.indexOf('tangTrimmed')).toBeGreaterThan(tip.log.indexOf('sim:cut'));

    const tang = rig(pieceOf(sheet(), { end: 'tang', fromEndM: 0 }));
    heat(tang, 1300);
    tang.strike(peen(0.15));
    expect(tang.offcuts).toHaveLength(1);
    expect(tang.trims).toEqual([]);
  });

  it('slides the tong bite back when the shorter bar holds less of it', () => {
    const r = rig(pieceOf(sheet(), { end: 'tang', fromEndM: 0.1 }));
    heat(r, 1300);
    r.strike(peen(0.15));
    expect(r.offcuts).toHaveLength(1);
    const lengthM = forge.lengthM(r.store.piece().shape);
    expect(r.store.piece().grip.fromEndM).toBeCloseTo(maxBiteM(lengthM), 12);
    expect(r.store.piece().grip.fromEndM).toBeLessThan(0.1);
  });

  it('a break that would leave too little in the tongs is refused, with the remark', () => {
    const r = rig(pieceOf(sheet(), { end: 'tang', fromEndM: 0 }));
    heat(r, 1300);
    // 4 cm from the tongs' end: the aim may go there (3 cm clear of the jaws), but 4 cm is too little to hold.
    expect(minHeldM(0)).toBeGreaterThan(0.045);
    r.strike(peen(0.04));
    expect(r.offcuts).toHaveLength(0);
    expect(cuts(r)).toHaveLength(0);
    expect(r.remarks.at(-1)).toBe(NEARLY_THROUGH_REMARK);
    // The web is through all the same: the next blow there is refused the same way, not cut.
    const shape = r.store.piece().shape;
    let at = 0;
    for (let x = 0; at < N && x + shape.ds[at]! < 0.04; at++) x += shape.ds[at]!;
    expect(extentAlong(shape, at, 0, 1)).toBeLessThan(PART.throughM);
  });

  it('cuts at the held face of the parted station, or of the failed run that holds it', () => {
    const shape = sheet();
    const face = (k: number) => shape.ds.slice(0, k).reduce((x, d) => x + d, 0);
    // Alone: the tang kept, its tang face; the tip kept, its tip face. The failed station falls.
    expect(partAtM(shape, 10, 'tang')).toBeCloseTo(face(10), 12);
    expect(partAtM(shape, 10, 'tip')).toBeCloseTo(face(11), 12);
    // A run 8..12 failed: the walk goes toward the held end and stops at the run's held face.
    const run = (i: number) => i >= 8 && i <= 12;
    expect(partAtM(shape, 10, 'tang', run)).toBeCloseTo(face(8), 12);
    expect(partAtM(shape, 10, 'tip', run)).toBeCloseTo(face(13), 12);
    // The end station failed with that end kept: the cut is off the bar.
    expect(partAtM(shape, 0, 'tang')).toBe(0);
    expect(partAtM(shape, N - 1, 'tip')).toBeCloseTo(forge.lengthM(shape), 12);
  });

  for (const [end, at] of [['tang', 0], ['tip', N - 1]] as const) {
    it(`a part at the held end's own station (${end} kept, station ${at}) is not keepable: nearly through`, () => {
      const shape = sheet();
      const piece = pieceOf(shape, { end, fromEndM: 0 });
      const strain = new Float32Array(N);
      const result: StrikeResult = { strain, peakStrain: 0, cold: false, tempAtHitK: 1300, damage: new Float32Array(N), partAt: at, partCause: 'through' };
      const step = breakAfterStrike(piece, { crack: new Float32Array(N), surfaceK: new Float32Array(N).fill(1300) }, result, true);
      expect(step.cut).toBeNull();
      expect(step.remark?.text).toBe(NEARLY_THROUGH_REMARK);
    });
  }

  it('a tapered end slab with the tang kept falls whole, and the volume is kept', () => {
    const shape = sheet();
    shape.endScale = 0.5;
    const piece = pieceOf(shape);
    const result: StrikeResult = { strain: new Float32Array(N), peakStrain: 0, cold: false, tempAtHitK: 1300, damage: new Float32Array(N), partAt: N - 1, partCause: 'through' };
    const step = breakAfterStrike(piece, { crack: new Float32Array(N), surfaceK: new Float32Array(N).fill(1300) }, result, true);
    expect(step.cut).not.toBeNull();
    const { offcut, remove } = step.cut!;
    expect(offcut.atM).toBeCloseTo(forge.lengthM(shape) - shape.ds[N - 1]!, 12);
    expect(remove.shape.endScale).toBeUndefined();
    const total = forge.volumeM3(shape);
    expect(Math.abs(forge.volumeM3(remove.shape) + offcut.lengthM * offcut.areaM2 - total) / total).toBeLessThan(1e-9);
  });
});

/** The surface remarks a break or a would-be break says. */
const BREAK_WORDS = new Set<string>([
  NEARLY_THROUGH_REMARK, WOULD_BREAK_REMARK,
  ...(['through', 'fracture'] as const).flatMap((cause) =>
    (['tip', 'tang end'] as const).flatMap((falls) => [true, false].map((cold) => partRemark(cause, falls, cold)))),
]);

describe('after a part, the kept end is sound (review of strike v2 C, item 1)', () => {
  for (const end of ['tang', 'tip'] as const) {
    it(`fracture, ${end} held: the cracked station falls, and a hot blow 2 cm back from the new end parts nothing`, () => {
      const r = rig(pieceOf(forge.createStock({ lengthM: STOCK.lengthM, widthM: STOCK.widthM, thicknessM: 0.006 }), { end, fromEndM: 0 }, 'highCarbon'));
      r.realDamage = true;
      heat(r, 700);
      // Only one station is on the edge of breaking; the rest is sound.
      const at = end === 'tang' ? 32 : 15;
      r.engine.bar.crack[at] = 0.998;
      const shape = r.store.piece().shape;
      const middle = shape.ds.slice(0, at).reduce((x, d) => x + d, 0) + shape.ds[at]! / 2;
      r.strike(face(middle));
      expect(r.offcuts).toHaveLength(1);
      expect(r.remarks.at(-1)).toBe(partRemark('fracture', end === 'tang' ? 'tip' : 'tang end', true));
      expect(Math.max(...r.engine.snapshot().crack)).toBeLessThan(WORK.crackSeen);
      // A reheat, then a blow near the new end.
      heat(r, 1350);
      r.wait(10);
      const L = forge.lengthM(r.store.piece().shape);
      const heard = r.remarks.length;
      r.strike(face(end === 'tang' ? L - 0.02 : 0.02));
      expect(r.offcuts).toHaveLength(1);
      expect(cuts(r)).toHaveLength(1);
      expect(r.remarks.slice(heard).filter((t) => BREAK_WORDS.has(t))).toEqual([]);
    });
  }

  it('through: the peen parts 24 mm stock at 1450 K, no kept web is under the parting thickness, and the next blow at the new end drops nothing', () => {
    const r = rig(pieceOf(forge.createStock(STOCK)));
    let blows = 0;
    while (r.offcuts.length === 0 && blows < 40) {
      heat(r, 1450);
      r.strike(peen(0.2));
      blows++;
      r.wait(1);
    }
    expect(r.offcuts).toHaveLength(1);
    const kept = r.store.piece().shape;
    for (let i = 0; i < N; i++) expect(extentAlong(kept, i, 0, 1)).toBeGreaterThanOrEqual(PART.throughM);
    heat(r, 1450);
    const heard = r.remarks.length;
    r.strike(peen(forge.lengthM(kept) - 0.005));
    expect(r.offcuts).toHaveLength(1);
    expect(r.remarks.slice(heard).filter((t) => BREAK_WORDS.has(t))).toEqual([]);
  });
});

describe('Real damage: the split gate (docs/16 Decisions 1)', () => {
  /** A cold high-carbon plate whose struck stations are on the edge of breaking. */
  function cracked(realDamage: boolean): Rig {
    const r = rig(pieceOf(forge.createStock({ lengthM: STOCK.lengthM, widthM: STOCK.widthM, thicknessM: 0.006 }), undefined, 'highCarbon'));
    r.realDamage = realDamage;
    heat(r, 700);
    // A blow on a 6 mm plate at 700 K adds about 0.004.
    r.engine.bar.crack.fill(0.998);
    return r;
  }

  it('off: damage stops at 1, the bar holds and it is said; on: it snaps', () => {
    const off = cracked(false);
    off.strike(face(0.2));
    expect(off.offcuts).toHaveLength(0);
    expect(cuts(off)).toHaveLength(0);
    expect(Math.max(...off.engine.snapshot().crack)).toBe(1);
    expect(off.remarks.at(-1)).toBe(WOULD_BREAK_REMARK);
    // More blows: still 1, still whole.
    for (let n = 0; n < 5; n++) off.strike(face(0.2));
    expect(Math.max(...off.engine.snapshot().crack)).toBe(1);
    expect(off.offcuts).toHaveLength(0);

    const on = cracked(true);
    on.strike(face(0.2));
    expect(on.offcuts).toHaveLength(1);
    expect(on.remarks.at(-1)).toBe(partRemark('fracture', 'tip', true));
  });

  it('off: a web driven through still parts', () => {
    const r = rig(pieceOf(sheet()));
    r.realDamage = false;
    heat(r, 1300);
    r.strike(peen(0.15));
    expect(r.offcuts).toHaveLength(1);
    expect(r.remarks.at(-1)).toBe(partRemark('through', 'tip', false));
  });

  it('a crack the game says is seen is drawn plainly, and still is after a long hot hold (review of strike v2 C, item 4)', () => {
    const r = rig(pieceOf(forge.createStock({ lengthM: STOCK.lengthM, widthM: STOCK.widthM, thicknessM: 0.006 }), undefined, 'highCarbon'));
    // Just short of showing; cold blows carry it over.
    r.engine.bar.crack.fill(0.28);
    let blows = 0;
    while (!r.remarks.includes(crackSeenRemark(true)) && blows < 40) {
      heat(r, 700);
      r.strike(face(0.2));
      blows++;
    }
    expect(r.remarks).toContain(crackSeenRemark(true));
    const drawn = () => {
      const { crack, burn } = r.engine.snapshot();
      return Math.max(...drawnDamage(crack, burn, new Float32Array(N)));
    };
    expect(drawn()).toBeGreaterThanOrEqual(0.25);
    // A seen crack never anneals: held at 1300 K for 40 s it shows the same.
    heat(r, 1300);
    r.wait(40);
    expect(Math.max(...r.engine.snapshot().crack)).toBeGreaterThanOrEqual(WORK.crackSeen);
    expect(drawn()).toBeGreaterThanOrEqual(0.25);
  });

  it('a crack crossing 0.7 is said, keyed', () => {
    const r = rig(pieceOf(forge.createStock({ lengthM: STOCK.lengthM, widthM: STOCK.widthM, thicknessM: 0.006 }), undefined, 'highCarbon'));
    heat(r, 700);
    r.engine.bar.crack.fill(0.699);
    r.strike(face(0.2));
    expect(r.remarks.at(-1)).toBe(OPENING_REMARK);
  });
});

describe('a break, saved and reloaded', () => {
  it('gives the same piece and the same bar in the worker', () => {
    const r = rig(pieceOf(sheet(), { end: 'tip', fromEndM: 0.02 }));
    heat(r, 1300);
    r.strike(peen(0.15));
    expect(r.offcuts).toHaveLength(1);
    const piece = r.store.piece();
    const snapshot = r.engine.snapshot();
    const game = toSave(piece, 'anvil', { x: 0, z: 0, yaw: 0, pitch: 0 }, snapshot, true, forge.summarize(piece.shape), '2026-12-14T00:00:00.000Z');
    const back = parseSave(structuredClone(game));
    expect(back).not.toBeNull();
    expect(back!.piece.shape.ds).toEqual(piece.shape.ds);
    expect(back!.piece.shape.section).toEqual(piece.shape.section);
    expect(back!.piece.shape.offset).toEqual(piece.shape.offset);
    expect(back!.piece.shape.trimmedTang).toBe(true);
    expect(back!.piece.grip).toEqual(piece.grip);
    expect(back!.piece.surface.finish).toEqual(piece.surface.finish);
    const restored = new SimEngine();
    restored.handle({ type: 'restore', state: back!.sim });
    const again = restored.snapshot();
    expect(again.crack).toEqual(snapshot.crack);
    expect(again.surfaceK).toEqual(snapshot.surfaceK);
    expect(forge.volumeM3(back!.piece.shape)).toBeCloseTo(forge.volumeM3(piece.shape), 15);
  });
});
