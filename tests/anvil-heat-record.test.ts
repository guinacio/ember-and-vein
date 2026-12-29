/**
 * What the record says of a quench and a temper, with the real heat core under it: what the bar went through, and nothing
 * that it did not. The controllers around it are left out, so half an hour of the forge takes a second here.
 */
import { describe, expect, it } from 'vitest';
import { BILLET, SIM } from '../src/contracts/constants';
import type { PieceItem, PieceRecord } from '../src/contracts/item';
import type { Happening } from '../src/contracts/journey';
import type { SimSnapshot } from '../src/contracts/sim';
import type { PieceLocation, Workpiece } from '../src/contracts/workpiece';
import { atRest, createHistory, type History } from '../src/core/stations/history';
import { newPiece } from '../src/core/workpiece';
import { forge } from '../src/forge';
import { createItemStore } from '../src/game/items/store';
import { cameOut } from '../src/game/quench';
import { placementFor } from '../src/game/session';
import { createSimCore } from '../src/sim/simCore';

const n = BILLET.stations;

/** A steel bar in the tongs, `surfaceK` at each station, and the forge around it. `dipM`: how much of it goes under. */
function smithy({ c = 0.7, thicknessM = 0.012, tempK = (_: number): number => 1130 } = {}) {
  const items = createItemStore({ volumeM3: forge.volumeM3 });
  const piece: Workpiece = {
    ...newPiece(), composition: { c, s: 0.01, p: 0.01, slag: 0.5 }, shape: forge.createStock({ lengthM: 0.26, widthM: 0.024, thicknessM }),
  };
  const lengthM = forge.lengthM(piece.shape), geometry = forge.summarize(piece.shape);
  const hearth = { lit: true, fire01: 0.6, bedK: 1200 };
  let core = createSimCore();
  core.handle({ type: 'reset', geometry, carbonPct: c });
  const cold = atRest(core.snapshot(), 6);
  const heats = Float32Array.from({ length: n }, (_, i) => tempK(i));
  const austenite = heats.map((k) => (k > 1050 ? 1 : 0));
  const rest = { ...cold, bar: { ...cold.bar, surfaceK: heats, coreK: heats.slice() }, phases: { ...cold.phases!, austenite, peakAustenite: austenite.slice() } };
  core.handle({ type: 'restore', state: { geometry, carbonPct: c, ...rest, hearth } });
  const record: PieceRecord = { blows: 0, heats: 0, hottestK: 293, quenches: [], dressings: 0, uses: {} };
  const added = items.add({ kind: 'piece', name: 'Bar', piece, record, rest, where: { at: 'live' } }, 'salvage');
  if (!added.ok) throw new Error(added.why);

  const heard: Happening[] = [];
  let location: PieceLocation = 'held', dipM: number | null = null;
  let now: SimSnapshot = core.snapshot();
  let history: History;
  const sit = () => {
    history = createHistory({
      items, live: () => added.id, piece: () => piece, location: () => location, snapshot: () => now, hoursNow: () => 6, lit: () => true,
      floor: () => ({ x: 0, y: 0, z: 0, yaw: 0 }), happen: (what) => void heard.push(what),
    });
    history.reset();
  };
  sit();
  const place = () => core.handle({ type: 'placement', placement: placementFor(location, 0, piece.grip, lengthM, 0, 'edge', undefined, dipM) });
  const s = {
    heard, now: () => now,
    record: () => (items.get(added.id) as PieceItem).record,
    /** The middle heat of the last 3 cm, as a thermometer on the edge would have it. */
    edgeK: () => Array.from(now.surfaceK.subarray(n - 5)).sort((a, b) => a - b)[2]!,
    go(to: PieceLocation, underM: number | null = null) {
      location = to;
      dipM = underM;
      core.handle({ type: 'airflow', flow01: to === 'hearth' ? 0.7 : 0 });
      history.did({ type: 'move', to });
      place();
      return s;
    },
    /** Lets time pass, a frame of it at a time, until `done`. */
    wait(seconds: number, done = () => false) {
      for (let t = 0; t < seconds && !done(); t += 2 * SIM.dt) {
        core.step();
        core.step();
        now = core.snapshot();
        history.watch();
      }
      return s;
    },
    /** The game is left and taken up again: the bar and its item come back, and what was only remembered does not. */
    reload() {
      const { atH, ...state } = atRest(now, 6);
      core = createSimCore();
      core.handle({ type: 'restore', state: { geometry, carbonPct: c, ...state, hearth } });
      place();
      now = core.snapshot();
      sit();
      history.watch();
      return s;
    },
  };
  history!.watch();
  return s;
}
const told = (s: { heard: Happening[] }) => s.heard.map((one) => one.type);

describe('a quench is no temper', () => {
  it('a full plunge, and the bar held after it', () => {
    const s = smithy({ thicknessM: 0.024 }).go('tub').wait(25);
    expect(s.heard).toEqual([{ type: 'quenched', item: 1, in: 'water', cracked: expect.any(Boolean), came: 'hard' }]);
    s.go('held').wait(30);
    expect(s.record()).toMatchObject({ quenches: ['water'], temperedK: undefined });
    expect(told(s)).toEqual(['quenched']);
  });

  it('an edge dip, while the waterline cools through the heats of a temper', () => {
    const s = smithy({ c: 0.5 }).go('tub', 0.03);
    // After the quench is recorded there is hard steel over 450 K, still on its way down.
    let waterline = false;
    s.wait(12, () => {
      const { surfaceK, phases } = s.now();
      waterline ||= s.heard.length > 0 && surfaceK.some((k, i) => k > 450 && phases.martensite[i]! > 0.2);
      return false;
    });
    expect(waterline).toBe(true);
    expect(told(s)).toEqual(['quenched']);
    expect(s.record().temperedK).toBeUndefined();
  });

  it('a plunge with the tong end left glowing, and the bar held for 90 s', () => {
    const s = smithy({ thicknessM: 0.024, tempK: () => 1200 }).go('tub').wait(25).go('held');
    expect(s.now().surfaceK[0]).toBeGreaterThan(900);
    s.wait(90);
    // Its heat runs back into the hard steel beside it, and not as far as the edge.
    const { surfaceK, phases: { martensite, msLowK } } = s.now();
    expect(surfaceK.some((k, i) => martensite[i]! > 0.2 && k > 500 && k > msLowK[i]! + 25)).toBe(true);
    expect(s.edgeK()).toBeLessThan(450);
    expect(s.record().temperedK).toBeUndefined();
    expect(told(s)).toEqual(['quenched']);
  });
});

describe('a temper is recorded near its true heat, and told once', () => {
  /** Hardened through and cold. */
  const hard = () => smithy().go('tub').wait(20);
  /** Warmed on the plate until the edge is at `untilK`, and the highest it then was. */
  const warm = (s: ReturnType<typeof smithy>, untilK: number) => s.go('plate').wait(400, () => s.edgeK() >= untilK);

  it('to straw on the plate', () => {
    const s = warm(hard().go('held'), 500);
    expect(s.edgeK()).toBeGreaterThanOrEqual(500);
    expect(told(s), 'not while it is on the plate').toEqual(['quenched']);
    s.go('held').wait(20);
    expect(told(s)).toEqual(['quenched', 'tempered']);
    const peakK = s.record().temperedK!;
    expect(peakK).toBeGreaterThan(495);
    expect(peakK).toBeLessThan(515);
    expect(s.heard[1]).toMatchObject({ peakK });
    // Taken up and put down again, it is not news.
    s.go('tub').wait(5).go('held').wait(5);
    warm(s, 460).go('held').wait(10);
    expect(told(s)).toEqual(['quenched', 'tempered']);
    expect(s.record().temperedK).toBe(peakK);
  });

  it('by the heat that runs back from the body into the edge', () => {
    const s = smithy({ thicknessM: 0.024 }).go('tub', 0.03).wait(10).go('held');
    expect(s.edgeK()).toBeLessThan(420);
    let peakK = 0;
    s.wait(120, () => {
      peakK = Math.max(peakK, s.edgeK());
      return s.edgeK() < peakK - 3;
    });
    expect(peakK).toBeGreaterThan(480);
    s.go('tub').wait(5);
    expect(told(s)).toEqual(['quenched', 'tempered']);
    expect(Math.abs(s.record().temperedK! - peakK)).toBeLessThan(15);
  });

  it('with the game left half way, on the plate and in the tongs', () => {
    const s = warm(hard().go('held'), 420).reload();
    expect(s.record().temperedK).toBeUndefined();
    s.wait(400, () => s.edgeK() >= 480).reload();
    expect(told(s)).toEqual(['quenched']);
    s.wait(400, () => s.edgeK() >= 500).go('held').wait(3).reload().wait(20);
    expect(told(s)).toEqual(['quenched', 'tempered']);
    expect(s.record().temperedK).toBeGreaterThan(495);
    expect(s.record().temperedK).toBeLessThan(515);
  });

  it('and not when the steel was heated through to be forged again', () => {
    const s = hard().go('held');
    s.go('hearth').wait(600, () => s.edgeK() > 1080);
    expect(s.edgeK()).toBeGreaterThan(1080);
    s.go('held').wait(3);
    expect(told(s)).toEqual(['quenched']);
    expect(s.record().temperedK).toBeUndefined();
  });
});

describe('the game left with the bar in the bath', () => {
  it('early in the quench, it is recorded once and as it came out', () => {
    const s = smithy({ thicknessM: 0.024 }).go('tub').wait(1).reload().wait(25);
    expect(told(s)).toEqual(['quenched']);
    expect(s.heard[0]).toMatchObject({ in: 'water', came: 'hard' });
    expect(s.record().quenches).toEqual(['water']);
  });

  it('after it, with the tong end still glowing over the water, it is not counted twice, nor told as a temper', () => {
    const s = smithy({ thicknessM: 0.024, tempK: () => 1200 }).go('tub', 0.05).wait(8);
    expect(s.record().quenches).toEqual(['water']);
    expect(s.now().phases.austenite[2]).toBeGreaterThan(0.5);
    s.reload().wait(20);
    expect(s.record().quenches).toEqual(['water']);
    expect(told(s)).toEqual(['quenched']);
  });
});

it('dipped and lifted at once is no quench', () => {
  const s = smithy({ thicknessM: 0.024 }).go('tub').wait(0.2).go('held').wait(3);
  expect(s.heard).toEqual([]);
  expect(s.record().quenches).toEqual([]);
});

it('lifted out with only part of it hard yet, it was quenched all the same', () => {
  const s = smithy({ thicknessM: 0.024 }).go('tub');
  s.wait(60, () => s.now().phases.martensite[n - 1]! > 0.3 && s.now().surfaceK[n - 1]! > 425);
  expect(s.now().surfaceK[n - 1]).toBeGreaterThan(420);
  s.go('held').wait(2);
  expect(s.record().quenches).toEqual(['water']);
});

describe('hard, partly and soft mean on the screen what they mean in the ledger', () => {
  it.each([[0.02, 'soft'], [0.25, 'partly'], [0.7, 'hard']] as const)('at %s percent carbon it comes out %s', (c, came) => {
    const s = smithy({ c, tempK: () => 1200 }).go('tub').wait(20);
    expect(s.heard[0]).toMatchObject({ type: 'quenched', came });
  });

  it('part of it gone soft before it went in: not hard, however hard the rest', () => {
    const s = smithy({ thicknessM: 0.004, tempK: (i) => 1130 + 2 * (n - i) });
    s.wait(60, () => s.edgeK() < 930).go('oil').wait(30);
    expect(Math.max(...s.now().hardnessHRC)).toBeGreaterThan(50);
    expect(s.heard[0]).toMatchObject({ type: 'quenched', in: 'oil', came: 'partly' });
  });

  it('rounds as the number on the screen does', () => {
    expect([19.4, 19.6, 49.4, 49.6].map((hrc) => cameOut(hrc, false))).toEqual(['soft', 'partly', 'partly', 'hard']);
    expect(cameOut(62, true)).toBe('partly');
  });
});
