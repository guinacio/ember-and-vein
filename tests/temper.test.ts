/** docs/15 R4: the temper colour names, the bright share on the plate, the scaled-over remark and the plate prompt. */
import { describe, expect, it } from 'vitest';
import { BILLET, PLATE_CONTACT_M, TEMP_K } from '../src/contracts/constants';
import type { StationEffect } from '../src/contracts/station';
import { FINISH } from '../src/contracts/workpiece';
import { createWorkpieceStore } from '../src/core/workpiece';
import { createEffects, type EffectPorts } from '../src/core/stations/effects';
import type { StationController, StationFrame } from '../src/core/stations/station';
import { forge } from '../src/forge';
import { heldWindow, TANG_GRIP } from '../src/game/grip';
import { stepRoam, type RoamFacts, type RoamIntents, type RoamState } from '../src/game/stations/roam';
import {
  colourName, COLOUR_NAMES, FILM_FROM, FILM_GONE, OFF_PLATE_REMARK, plateReading, plateRemark, plateTail, SCALED_BELOW01,
  scaledAtPlate, SCALED_OVER_REMARK,
} from '../src/game/temper';
import { TEMPER_BANDS, TEMPER_IN, TEMPER_OUT } from '../src/render/billetView';

const N = BILLET.stations;
const R = BILLET.radial;

describe('colourName', () => {
  it('copies the thresholds of render TEMPER_BANDS and its film range', () => {
    expect(COLOUR_NAMES.map(([t]) => t)).toEqual(TEMPER_BANDS.map(([t]) => t));
    expect(FILM_FROM).toBe(TEMPER_IN.from);
    expect(FILM_GONE).toBe(TEMPER_OUT.to);
  });

  it('names each band from its threshold up, and nothing without a film', () => {
    expect(colourName(0)).toBeNull();
    expect(colourName(0.1)).toBeNull();
    expect(colourName(0.12)).toBe('pale straw');
    expect(COLOUR_NAMES.map(([t]) => colourName(t))).toEqual(
      ['pale straw', 'golden straw', 'bronze', 'purple', 'blue', 'grey-blue']);
    expect(colourName(0.43)).toBe('bronze');
    expect(colourName(0.9)).toBe('grey-blue');
    expect(colourName(1)).toBeNull();
  });
});

describe('the plate reading', () => {
  const fresh = () => createWorkpieceStore().piece();
  const oxide = new Float32Array(N).fill(0.25);
  const window = () => {
    const piece = fresh();
    const length = forge.lengthM(piece.shape);
    const w = heldWindow(TANG_GRIP, PLATE_CONTACT_M.fromM, PLATE_CONTACT_M.toM, length);
    return { piece, from: Math.ceil(w.from01 * N), to: Math.floor(w.to01 * N) };
  };

  it('is 0 on fresh scaled stock and 1 after a stone pass over the window', () => {
    const { piece, from, to } = window();
    expect(piece.surface.finish.every((f) => f === FINISH.scale)).toBe(true);
    expect(plateReading(piece.shape, piece.surface, TANG_GRIP, oxide, 500).bright01).toBe(0);
    for (let i = from; i < to; i++) piece.surface.finish[i * R + 2] = FINISH.filed;
    expect(plateReading(piece.shape, piece.surface, TANG_GRIP, oxide, 500)).toMatchObject({ bright01: 1, oxide01: 0.25 });
  });

  it('forged black is not bright, a fresh cut face is, and a strip outside the window does not count', () => {
    const { piece, from } = window();
    piece.surface.finish.fill(FINISH.forged);
    expect(plateReading(piece.shape, piece.surface, TANG_GRIP, oxide, 500).bright01).toBe(0);
    piece.surface.finish[0] = FINISH.polished; // the tang end, under the tongs and off the plate
    expect(plateReading(piece.shape, piece.surface, TANG_GRIP, oxide, 500).bright01).toBe(0);
    piece.shape.cutEdges = new Uint8Array(N * R);
    piece.shape.cutEdges[from * R] = 1;
    const part = plateReading(piece.shape, piece.surface, TANG_GRIP, oxide, 500).bright01;
    expect(part).toBeGreaterThan(0);
    expect(part).toBeLessThan(0.2);
  });

  it('reads the window from the held end, so a tip grip mirrors it', () => {
    const { piece } = window();
    piece.surface.finish.fill(FINISH.forged);
    piece.surface.finish[0] = FINISH.filed; // the tang end: off the plate when the tang is held, on it when the tip is
    const tip = { end: 'tip', fromEndM: 0 } as const;
    expect(plateReading(piece.shape, piece.surface, TANG_GRIP, oxide, 500).bright01).toBe(0);
    expect(plateReading(piece.shape, piece.surface, tip, oxide, 500).bright01).toBeGreaterThan(0);
  });

  it('puts the colour and the plate heat in the prompt tail', () => {
    expect(plateTail({ bright01: 1, oxide01: 0.25, plateK: 513.15, brightOff: 0, hardOffM: 0 })).toBe('golden straw · plate 240 °C');
    expect(plateTail({ bright01: 1, oxide01: 0.02, plateK: 313.15, brightOff: 0, hardOffM: 0 })).toBe('no colour yet · plate 40 °C');
  });

  // Regression (GPU harness, 2026-12-13): a strip ground on a bar still at 517 °C ran past blue on the plate, and
  // the tail said "no colour yet", telling the player to wait for a colour that cannot come back.
  it('says the colours have run once the film is past grey-blue, not that none has come yet', () => {
    expect(plateTail({ bright01: 1, oxide01: FILM_GONE, plateK: 547.15, brightOff: 0, hardOffM: 0 })).toBe('past blue: the colours have run · plate 274 °C');
    expect(plateTail({ bright01: 1, oxide01: 1.4, plateK: 547.15, brightOff: 0, hardOffM: 0 })).toMatch(/^past blue/);
    expect(plateTail({ bright01: 1, oxide01: FILM_FROM, plateK: 547.15, brightOff: 0, hardOffM: 0 })).toMatch(/^no colour yet/);
  });

  it('counts a plate as warm only well above ambient', () => {
    const scaled = { bright01: 0, oxide01: 0.2, brightOff: 0, hardOffM: 0 };
    expect(scaledAtPlate({ ...scaled, plateK: TEMP_K.ambient + 5 })).toBe(false);
    expect(scaledAtPlate({ ...scaled, plateK: 500 })).toBe(true);
    expect(scaledAtPlate({ bright01: 1, oxide01: 0.2, plateK: 500, brightOff: 0, hardOffM: 0 })).toBe(false);
  });
});

// docs/18 T2 (regression): on a 41.8 cm bar the plate covered 6-36 cm from the tongs. A strip ground bright on the
// outer 4 cm lay past it, and the plate said "the working end is scaled over" about a bar with a bright working end.
// Q3 now lays a long bar's free end on the plate, so a strip off it lies on the held side: the words still apply there.
describe('a bright strip off the plate (T2)', () => {
  const TIP_GRIP = { end: 'tip', fromEndM: 0 } as const;
  const bar = (lengthM: number, strip: 'tip' | 'tang' | 'none') => {
    const shape = forge.createStock({ lengthM, widthM: 0.035, thicknessM: 0.005 });
    const finish = new Uint8Array(N * R).fill(FINISH.forged);
    const stations = Math.ceil(N * 0.04 / lengthM);
    for (let k = 0; k < stations && strip !== 'none'; k++) {
      const i = strip === 'tip' ? N - 1 - k : k;
      for (let s = 0; s < R; s++) finish[i * R + s] = FINISH.ground;
    }
    return { shape, surface: { finish } };
  };
  const oxide = new Float32Array(N).fill(0.25);
  const warm = TEMP_K.ambient + 250;

  it('reads "off the plate", not "scaled over", for a bar bright only off the plate, with either grip', () => {
    for (const lengthM of [0.3, 0.418]) {
      // Bright only by the tongs, held by the tang...
      const tangStrip = bar(lengthM, 'tang');
      const held = plateReading(tangStrip.shape, tangStrip.surface, TANG_GRIP, oxide, warm);
      expect(held.bright01).toBe(0);
      expect(held.brightOff).toBeGreaterThan(0);
      expect(plateRemark(held)).toBe(OFF_PLATE_REMARK);
      // ...and by the tongs, held by the tip (where G puts a smith who ground the tip).
      const tipStrip = bar(lengthM, 'tip');
      const flipped = plateReading(tipStrip.shape, tipStrip.surface, TIP_GRIP, oxide, warm);
      expect(flipped.bright01).toBe(0);
      expect(plateRemark(flipped)).toBe(OFF_PLATE_REMARK);
      // Held by the other end, as the words say, both lie on it.
      expect(plateRemark(plateReading(tangStrip.shape, tangStrip.surface, TIP_GRIP, oxide, warm))).toBeNull();
      expect(plateRemark(plateReading(tipStrip.shape, tipStrip.surface, TANG_GRIP, oxide, warm))).toBeNull();
    }
    expect(OFF_PLATE_REMARK).toBe(
      'The bright strip is by the tongs, off the plate: no colour will show there. At the anvil, take the bar by its other end (tap G).');
  });

  it('Q3: the strip that lay past the plate on a 41.8 cm bar now lies on it and shows its colour', () => {
    const tipStrip = bar(0.418, 'tip');
    const r = plateReading(tipStrip.shape, tipStrip.surface, TANG_GRIP, oxide, warm);
    expect(r.bright01).toBeGreaterThan(SCALED_BELOW01);
    expect(plateRemark(r)).toBeNull();
  });

  it('still reads "scaled over" for a bar scaled all over, or with only a sawn end face bare', () => {
    const scaled = bar(0.418, 'none');
    const r = plateReading(scaled.shape, scaled.surface, TANG_GRIP, oxide, warm);
    expect(r.brightOff).toBe(0);
    expect(plateRemark(r)).toBe(SCALED_OVER_REMARK);
    scaled.shape.trimmed = true;
    expect(plateRemark(plateReading(scaled.shape, scaled.surface, TANG_GRIP, oxide, warm))).toBe(SCALED_OVER_REMARK);
  });

  it('says nothing when the strip lies on the plate, or when the plate is cold', () => {
    const short = bar(0.3, 'tip');
    const r = plateReading(short.shape, short.surface, TANG_GRIP, oxide, warm);
    expect(r.bright01).toBeGreaterThan(SCALED_BELOW01);
    expect(plateRemark(r)).toBeNull();
    const long = bar(0.418, 'tip');
    expect(plateRemark(plateReading(long.shape, long.surface, TANG_GRIP, oxide, TEMP_K.ambient))).toBeNull();
  });

  it('reaches the player through the roam rule, under the same key', () => {
    const start: RoamState = { player: { x: 0, z: 0, yaw: 0, pitch: 0 }, pumping: false };
    const idle: RoamIntents = {
      inspect: false, use: false, lookDx: 0, lookDy: 0, forward: 0, strafe: 0, pumpHeld: false, pumpPressed: false,
      lookCloser: false,
    };
    const out = stepRoam(start, idle, {
      dtS: 1 / 60, location: 'plate', lit: true, target: null, colliders: [],
      walkBounds: { minX: -3, maxX: 3, minZ: -3, maxZ: 3 },
      temper: { bright01: 0, oxide01: 0.2, plateK: 520, brightOff: 3, hardOffM: 0 },
    });
    expect(out.effects).toContainEqual(expect.objectContaining({ type: 'remark', key: 'scaledPlate', text: OFF_PLATE_REMARK }));
    expect(out.effects.some((e) => e.type === 'remark' && e.text === SCALED_OVER_REMARK)).toBe(false);
  });
});

describe('the scaled-over remark', () => {
  const idle: RoamIntents = {
    inspect: false, use: false, lookDx: 0, lookDy: 0, forward: 0, strafe: 0, pumpHeld: false, pumpPressed: false,
    lookCloser: false, swapStock: false,
  };
  const start: RoamState = { player: { x: 0, z: 0, yaw: 0, pitch: 0 }, pumping: false };
  const bounds = { minX: -3, maxX: 3, minZ: -3, maxZ: 3 };
  const roam = (facts: Partial<RoamFacts>) => stepRoam(start, idle, {
    dtS: 1 / 60, location: 'plate', lit: true, target: null, colliders: [], walkBounds: bounds, ...facts,
  });
  const remark = (e: StationEffect[]) => e.filter((x) => x.type === 'remark');

  it('is said at a warm plate under a scaled working end, keyed so it repeats at most once per interval', () => {
    const [r] = remark(roam({ temper: { bright01: 0, oxide01: 0.2, plateK: 520, brightOff: 0, hardOffM: 0 } }).effects) as Extract<StationEffect, { type: 'remark' }>[];
    expect(r).toMatchObject({ text: SCALED_OVER_REMARK, key: 'scaledPlate' });
    expect(r!.everyS).toBeGreaterThan(5);
  });

  it('is silent when the strip is bright, when the plate is cold, and away from the plate', () => {
    expect(remark(roam({ temper: { bright01: 1, oxide01: 0.2, plateK: 520, brightOff: 0, hardOffM: 0 } }).effects)).toEqual([]);
    expect(remark(roam({ temper: { bright01: 0, oxide01: 0, plateK: TEMP_K.ambient, brightOff: 0, hardOffM: 0 } }).effects)).toEqual([]);
    expect(remark(roam({ location: 'held', temper: { bright01: 0, oxide01: 0.2, plateK: 520, brightOff: 0, hardOffM: 0 } }).effects)).toEqual([]);
    expect(remark(roam({}).effects)).toEqual([]);
  });

  it('reaches the HUD once per interval through the remark effect', () => {
    let t = 0;
    const said: string[] = [];
    const ports: EffectPorts = {
      store: createWorkpieceStore(), sim: { send() {}, latest: () => null }, timeS: () => t, remark: (x) => said.push(x),
      flint() {}, landed() {}, newPiece() {}, realDamage: () => false,
    };
    const fake = (id: StationController['id']): StationController => ({
      id, enter() {}, exit() {}, release() {},
      step: () => ({ effects: [], pumping: false, walkSpeed: 0, camera: { anvilFocus: false, watchHearth: false } }),
      pose: () => null, hud: () => ({ prompt: null, reticle: 'idle', charge01: null, anvil: null }),
      reset() {}, debugState: () => ({}),
    });
    const stations = { roam: fake('roam'), anvil: fake('anvil'), inspect: fake('inspect'), vise: fake('vise'), grindstone: fake('grindstone') };
    const effects = createEffects(ports, stations, { station: 'roam', lit: true });
    const frame = () => roam({ temper: { bright01: 0, oxide01: 0.2, plateK: 520, brightOff: 0, hardOffM: 0 } }).effects;
    for (t = 0; t < 10; t += 1) effects.apply(frame(), () => ({}) as StationFrame);
    expect(said).toEqual([SCALED_OVER_REMARK]);
    t = 60;
    effects.apply(frame(), () => ({}) as StationFrame);
    expect(said).toHaveLength(2);
  });
});
