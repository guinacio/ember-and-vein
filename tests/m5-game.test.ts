/**
 * M5 in the game rules and wiring: the flat plunge from rule to placement, the magnet, the stock choice, the
 * oil and plate places, crumbling burnt steel and the settings (docs/13 §4).
 */
import { describe, expect, it } from 'vitest';
import { BILLET, IMMERSION_FROM, OIL_REACH_M, PLATE_CONTACT_M, STOCK } from '../src/contracts/constants';
import type { Hud } from '../src/contracts/presentation';
import { DEFAULT_SETTINGS, type GameSettings } from '../src/contracts/settings';
import type { SimCommand, SimSnapshot } from '../src/contracts/sim';
import type { StationEffect, StationId } from '../src/contracts/station';
import { createSettings } from '../src/core/settings';
import { createEffects, type EffectPorts } from '../src/core/stations/effects';
import type { StationController, StationFrame } from '../src/core/stations/station';
import { createWorkpieceStore } from '../src/core/workpiece';
import { forge } from '../src/forge';
import { crumble } from '../src/forge/crumble';
import { resultLine } from '../src/game/narration';
import { newQuenchWatch, stepQuench } from '../src/game/quench';
import { placementFor, promptFor, use } from '../src/game/session';
import {
  freeEndPull, magnetRemark, stepRoam, type RoamFacts, type RoamIntents, type RoamState,
} from '../src/game/stations/roam';
import { TANG_GRIP } from '../src/game/grip';
import { createSimCore } from '../src/sim/simCore';
import { bladeSummary, lightFire, newBar, run, soak } from './helpers/heatTreat';

const N = BILLET.stations;

const idle: RoamIntents = {
  inspect: false, use: false, lookDx: 0, lookDy: 0, forward: 0, strafe: 0, pumpHeld: false, pumpPressed: false,
  lookCloser: false, swapStock: false,
};
const bounds = { minX: -3, maxX: 3, minZ: -3, maxZ: 3 };
const start: RoamState = { player: { x: 0, z: 0, yaw: 0, pitch: 0 }, pumping: false };
const roam = (intents: Partial<RoamIntents>, facts: Partial<RoamFacts>) =>
  stepRoam(start, { ...idle, ...intents }, {
    dtS: 1 / 60, location: 'held', lit: true, target: null, colliders: [], walkBounds: bounds, ...facts,
  });

/** The effects applier against fakes, with the real workpiece store. */
function applier(snapshot: SimSnapshot | null = createSimCore().snapshot(), realDamage = false) {
  const sent: SimCommand[] = [];
  const remarks: string[] = [];
  const store = createWorkpieceStore();
  const ports: EffectPorts = {
    store,
    sim: { send: (command) => void sent.push(command), latest: () => snapshot },
    timeS: () => 0,
    remark: (text) => remarks.push(text),
    flint: () => {},
    landed: () => {},
    newPiece: () => {},
    realDamage: () => realDamage,
  };
  const fake = (id: StationId): StationController => ({
    id, enter() {}, exit() {}, release() {},
    step: () => ({ effects: [], pumping: false, walkSpeed: 0, camera: { anvilFocus: false, watchHearth: false } }),
    pose: () => null,
    hud: () => ({ prompt: null, reticle: 'idle', charge01: null, anvil: null }),
    reset() {}, debugState: () => ({}),
  });
  const stations = { roam: fake('roam'), anvil: fake('anvil'), inspect: fake('inspect'), vise: fake('vise'), grindstone: fake('grindstone') };
  const effects = createEffects(ports, stations, { station: 'roam', lit: true });
  return { sent, remarks, store, apply: (list: StationEffect[]) => effects.apply(list, () => ({}) as StationFrame) };
}

describe('the flat plunge: rule → effect → store → placement', () => {
  it('Shift+E at the tub or the oil lays the piece in flat; plain E plunges it tip-first', () => {
    for (const target of ['tub', 'oil'] as const) {
      expect(roam({ use: true, lookCloser: true }, { target }).effects).toEqual([{ type: 'move', to: target, plunge: 'flat' }]);
      expect(roam({ use: true }, { target }).effects).toEqual([{ type: 'move', to: target }]);
    }
    // Shift+E elsewhere is an ordinary place.
    expect(roam({ use: true, lookCloser: true }, { target: 'plate' }).effects).toEqual([{ type: 'move', to: 'plate' }]);
  });

  it('the store keeps the plunge beside the location until the next move, and placement reads it', () => {
    const t = applier();
    const placement = () => placementFor(t.store.location(), 0, TANG_GRIP, STOCK.lengthM, 0, t.store.plunge());
    t.apply(roam({ use: true, lookCloser: true }, { target: 'oil' }).effects);
    expect(t.store.location()).toBe('oil');
    expect(placement()).toMatchObject({ medium: 'oil', plunge: 'flat' });
    t.apply([{ type: 'move', to: 'held' }]);
    expect(t.store.plunge()).toBe('edge');
    expect(placement().plunge).toBeUndefined();
    t.apply(roam({ use: true }, { target: 'tub' }).effects);
    expect(placement()).toEqual(placementFor('tub', 0));
    t.apply([{ type: 'move', to: 'held' }, { type: 'move', to: 'tub', plunge: 'flat' }, { type: 'freshStock' }]);
    expect(t.store.plunge()).toBe('edge');
  });

  it('the worker records more warp for the flat placement it is given', () => {
    // Harden the same blade twice, plunged as the game would place it: flat with Shift+E, tip-first with E.
    const warpAfter = (plunge: 'edge' | 'flat') => {
      const sim = newBar('highCarbon', bladeSummary());
      lightFire(sim);
      soak(sim, 1100, 10);
      sim.handle({ type: 'placement', placement: placementFor('tub', 0, TANG_GRIP, STOCK.lengthM, 0, plunge) });
      run(sim, 30);
      return Math.max(...sim.snapshot().phases.warp);
    };
    expect(placementFor('hearth', 0, TANG_GRIP, STOCK.lengthM, 0, 'flat').plunge).toBeUndefined();
    expect(warpAfter('flat')).toBeGreaterThan(3 * warpAfter('edge'));
  });
});

describe('oil pot, temper plate and magnet', () => {
  it('places and takes the piece at the oil and the plate, with their prompts', () => {
    expect(use({ location: 'held', lit: true }, 'oil').state.location).toBe('oil');
    expect(use({ location: 'plate', lit: true }, 'plate')).toMatchObject({ state: { location: 'held' } });
    expect(promptFor({ location: 'held', lit: true }, 'oil')).toBe('E — quench it in the oil   ·   Shift+E — lay it in flat');
    expect(promptFor({ location: 'held', lit: true }, 'plate')).toBe('E — lay it on the temper plate');
    expect(promptFor({ location: 'held', lit: true }, 'tub')).toBe('E — plunge it in the tub   ·   Shift+E — lay it in flat');
    expect(placementFor('oil', 0)).toMatchObject({ medium: 'oil', to01: 1 });
    expect(placementFor('plate', 0)).toMatchObject({ medium: 'plate', from01: 0.2, to01: 1 });
  });

  it('the magnet only answers a held piece, and says how it pulls in words', () => {
    expect(promptFor({ location: 'held', lit: true }, 'magnet')).toBe('E — touch the magnet to the steel');
    expect(promptFor({ location: 'tub', lit: true }, 'magnet')).toBeNull();
    expect(roam({ use: true }, { target: 'magnet', magnetPull01: 1 }).effects).toEqual([{ type: 'remark', text: magnetRemark(1) }]);
    expect(roam({ use: true }, { target: 'magnet', magnetPull01: 0 }).effects).toEqual([{ type: 'remark', text: magnetRemark(0) }]);
    expect(magnetRemark(1)).toMatch(/snaps/);
    expect(magnetRemark(0.3)).toMatch(/weak/);
    expect(magnetRemark(0)).toMatch(/slack/);
    expect(magnetRemark(0, 1)).toBe('The tip lets go; further up the magnet still snaps. Heat the rest.');
    expect(magnetRemark(0, 0.3)).toMatch(/slack/);
    expect(magnetRemark(1, 0)).toMatch(/snaps/);
    expect(roam({ use: true }, { target: 'magnet', magnetPull01: 0, magnetBodyPull01: 1 }).effects)
      .toEqual([{ type: 'remark', text: magnetRemark(0, 1) }]);
    expect(roam({ use: true }, { target: 'magnet', location: 'tub' }).effects).toEqual([]);
  });

  it('the magnet reads the free end of the piece, whichever end is held', () => {
    const magnetic = new Float32Array(N).fill(1);
    magnetic.fill(0, Math.floor(N * 0.7)); // the tip third is austenite
    const ds = forge.createStock(STOCK).ds;
    expect(freeEndPull(magnetic, ds, TANG_GRIP)).toEqual({ tip01: 0, body01: 0 });
    expect(freeEndPull(magnetic, ds, { end: 'tip', fromEndM: 0 })).toEqual({ tip01: 1, body01: 1 });
  });

  /** A bar `lengthM` long whose outer `hotM` at the tip is hot (non-magnetic); the rest pulls. */
  const hotTip = (lengthM: number, hotM: number) => {
    const ds = new Float32Array(N).fill(lengthM / N);
    const magnetic = new Float32Array(N).fill(1);
    magnetic.fill(0, N - Math.round(hotM / (lengthM / N)));
    return freeEndPull(magnetic, ds, TANG_GRIP);
  };

  it('a short hot tip on a long bar reads slack at the tip while the body still pulls (docs/15 R5)', () => {
    const long = hotTip(0.5, 0.05); // 5 cm of a 50 cm bar: the old 30 % mean read 0.67 and said "snaps"
    expect(long.tip01).toBeLessThan(0.15);
    expect(long.body01).toBeGreaterThanOrEqual(0.6);
    expect(magnetRemark(long.tip01, long.body01)).toMatch(/tip lets go/);
    const short = hotTip(0.3, 0.03); // 3 cm of a 30 cm bar
    expect(short.tip01).toBeLessThan(0.15);
    expect(magnetRemark(short.tip01, short.body01)).toMatch(/tip lets go/);
  });

  it('the tip reading spans 3 cm by length and at least three stations', () => {
    const ds = new Float32Array(N).fill(0.5 / N); // about 1 cm a station
    const magnetic = new Float32Array(N).fill(1);
    magnetic.fill(0, N - 3); // the outer three stations are slack
    expect(freeEndPull(magnetic, ds, TANG_GRIP).tip01).toBe(0);
    magnetic.fill(1);
    magnetic[N - 4] = 0; // the fourth from the tip lies outside 3 stations of 1 cm
    expect(freeEndPull(magnetic, ds, TANG_GRIP).tip01).toBe(1);
    const fine = new Float32Array(N).fill(0.1 / N); // 2 mm stations: 3 cm is 15 of them
    const m2 = new Float32Array(N).fill(1);
    m2[N - 10] = 0;
    expect(freeEndPull(m2, fine, TANG_GRIP).tip01).toBeCloseTo(14 / 15, 5);
  });

  it('a fully magnetic bar snaps, at the tip and in the body', () => {
    const r = hotTip(0.3, 0);
    expect(r).toEqual({ tip01: 1, body01: 1 });
    expect(magnetRemark(r.tip01, r.body01)).toMatch(/snaps/);
  });

  it('a magnetic tip snaps even with a hot body behind it (the body-lag line is for the opposite case)', () => {
    const ds = new Float32Array(N).fill(0.3 / N);
    const magnetic = new Float32Array(N).fill(0);
    magnetic.fill(1, N - 5); // 3 cm of 6.25 mm stations
    const r = freeEndPull(magnetic, ds, TANG_GRIP);
    expect(r.tip01).toBe(1);
    expect(magnetRemark(r.tip01, r.body01)).toMatch(/snaps/);
  });

  it('a worked piece quenched cold in the oil counts as finished, as in the tub', () => {
    const status = { worked: true, finished: false, decorativeGrip: true };
    // The oil pot's watch finishes it as the tub's does (review C8 moved the finish there from the narration).
    const watch = newQuenchWatch({ hardening: false, late: new Uint8Array(1), thickEnd: false });
    const step = stepQuench(watch, { hottestK: 340, hardestHRC: 10, settledHRC: 10, lateSoftM: 0, settled: true },
      { maxSurfaceK: 340, status, inHand: false }, { ac1K: 1000, msK: 496, noseK: 820 });
    expect(step.effects).toContainEqual({ type: 'status', patch: { finished: true, decorativeGrip: false } });
  });

  it('a finished piece in the oil shows its result line, as in the tub (M5 review)', () => {
    const status = { worked: true, finished: true, decorativeGrip: false };
    expect(resultLine('oil', status, 0.3)).toBe(resultLine('tub', status, 0.3));
    expect(resultLine('oil', status, 0.3)).not.toBeNull();
    expect(resultLine('plate', status, 0.3)).toBeNull();
  });
});

describe('where the plate and the oil touch a drawn-out bar (M5 review)', () => {
  const L = STOCK.lengthM * 1.6;

  it('the plate heats only the metal lying on it, measured from the held end, for either grip', () => {
    // docs/18 Q3: a bar longer than the plate slides back along it, so its last 30 cm (the free end) lie on it.
    const span = PLATE_CONTACT_M.toM - PLATE_CONTACT_M.fromM;
    const tang = placementFor('plate', 0, TANG_GRIP, L);
    expect(tang.from01).toBeCloseTo(1 - span / L, 9);
    expect(tang.to01).toBe(1);
    const tip = placementFor('plate', 0, { end: 'tip', fromEndM: 0 }, L);
    expect(tip.from01).toBe(0);
    expect(tip.to01).toBeCloseTo(span / L, 9);
    // A bar no longer than the plate lies as it always has, from 6 cm past the tongs.
    const atPlate = placementFor('plate', 0, TANG_GRIP, PLATE_CONTACT_M.toM);
    expect(atPlate.from01).toBeCloseTo(PLATE_CONTACT_M.fromM / PLATE_CONTACT_M.toM, 9);
    expect(atPlate.to01).toBe(1);
    // Stock shorter than the plate lies on it to the end.
    expect(placementFor('plate', 0, TANG_GRIP, 0.3).to01).toBe(1);
  });

  it('only the last OIL_REACH_M of a long bar goes under the oil; stock goes in as before', () => {
    expect(placementFor('oil', 0, TANG_GRIP, 2 * STOCK.lengthM).from01).toBeCloseTo(1 - OIL_REACH_M / (2 * STOCK.lengthM), 9);
    expect(placementFor('oil', 0, { end: 'tip', fromEndM: 0 }, 2 * STOCK.lengthM).to01).toBeCloseTo(OIL_REACH_M / (2 * STOCK.lengthM), 9);
    expect(placementFor('oil', 0, TANG_GRIP, STOCK.lengthM).from01).toBeCloseTo(IMMERSION_FROM.oil, 9);
  });
});

describe('stock on the rack', () => {
  it('Q at the rack swaps unworked stock for the other grade, and nothing else', () => {
    const swap = roam({ swapStock: true }, { location: 'rack', target: 'rack', steel: 'mild', worked: false });
    expect(swap.effects[0]).toEqual({ type: 'freshStock', steel: 'highCarbon' });
    expect(roam({ swapStock: true }, { location: 'rack', target: 'rack', steel: 'highCarbon' }).effects[0])
      .toEqual({ type: 'freshStock', steel: 'mild' });
    expect(roam({ swapStock: true }, { location: 'rack', target: 'rack', worked: true }).effects).toEqual([]);
    expect(roam({ swapStock: true }, { location: 'held', target: 'rack' }).effects).toEqual([]);
  });

  it('fresh stock takes the grade asked for, else keeps the current one, and tells the worker its carbon', () => {
    const t = applier();
    t.apply([{ type: 'freshStock', steel: 'highCarbon' }]);
    expect(t.store.piece().steel).toBe('highCarbon');
    expect(t.sent.at(-1)).toMatchObject({ type: 'reset', carbonPct: 0.8 });
    t.apply([{ type: 'freshStock' }]);
    expect(t.store.piece().steel).toBe('highCarbon');
    t.apply([{ type: 'freshStock', steel: 'mild' }]);
    expect(t.sent.at(-1)).toMatchObject({ type: 'reset', carbonPct: 0.2 });
  });
});

describe('real damage: burnt steel crumbles', () => {
  const burntHot = () => {
    const snapshot = createSimCore().snapshot();
    snapshot.surfaceK.fill(1400);
    snapshot.coreK.fill(1400);
    snapshot.burn.fill(0.8, N - 10);
    return snapshot;
  };
  const blow = { type: 'strike' as const, blow: { atM: 0.28, rollRad: 0, energyJ: 90, hammer: 'face' as const }, energy01: 1 };

  it('loses volume at burnt stations only with the setting on, and sends the crumbled geometry', () => {
    const on = applier(burntHot(), true);
    const off = applier(burntHot(), false);
    on.apply([blow]);
    off.apply([blow]);
    const volumeOn = forge.volumeM3(on.store.piece().shape);
    const volumeOff = forge.volumeM3(off.store.piece().shape);
    expect(volumeOn).toBeLessThan(volumeOff * 0.995);
    expect(on.remarks.some((r) => /crumbles/.test(r))).toBe(true);
    const sent = on.sent.find((c) => c.type === 'strike');
    expect(sent?.type === 'strike' && sent.geometry.area).toEqual(forge.summarize(on.store.piece().shape).area);
  });

  it('crumble leaves unburnt or unstruck stations alone and never removes a section entirely', () => {
    const shape = forge.createStock(STOCK);
    const before = Float32Array.from(shape.section);
    const burn = new Float32Array(N).fill(1);
    const strain = new Float32Array(N);
    expect(crumble(shape, burn, strain)).toBeNull();
    strain.fill(1);
    burn.fill(0.1);
    expect(crumble(shape, burn, strain)).toBeNull();
    expect(shape.section).toEqual(before);
    burn.fill(1);
    for (let k = 0; k < 50; k++) crumble(shape, burn, strain);
    expect(forge.summarize(shape).area.every((a) => a >= 4e-6 * 0.999)).toBe(true);
  });
});

describe('settings', () => {
  it('load defaults, reach the worker on start and on every change', () => {
    const sent: SimCommand[] = [];
    let shown: GameSettings | null = null;
    let change: ((next: GameSettings) => void) | null = null;
    const hud: Pick<Hud, 'setSettings'> = {
      setSettings(current, onChange) {
        shown = current;
        change = onChange;
      },
    };
    const settings = createSettings(hud, { send: (c) => void sent.push(c) });
    expect(shown).toEqual({ ...DEFAULT_SETTINGS, heatingPace: 'workshop', realDamage: false });
    expect(sent).toEqual([{ type: 'settings', heatGain: 3.5, realDamage: false }]);
    change!({ ...DEFAULT_SETTINGS, heatingPace: 'realistic', realDamage: true });
    expect(settings.current()).toEqual({ ...DEFAULT_SETTINGS, heatingPace: 'realistic', realDamage: true });
    expect(sent.at(-1)).toEqual({ type: 'settings', heatGain: 1, realDamage: true });
    expect(shown).toEqual({ ...DEFAULT_SETTINGS, heatingPace: 'realistic', realDamage: true });
  });

  it('tells a worker that joins later where the settings stand, and every change after that', () => {
    const first: SimCommand[] = [], second: SimCommand[] = [];
    let change: (next: GameSettings) => void = () => {};
    const settings = createSettings({ setSettings: (_current, onChange) => void (change = onChange) }, { send: (c) => void first.push(c) });
    change({ ...DEFAULT_SETTINGS, heatingPace: 'realistic', realDamage: false });
    settings.follow({ send: (c) => void second.push(c) });
    expect(second).toEqual([{ type: 'settings', heatGain: 1, realDamage: false }]);
    change({ ...DEFAULT_SETTINGS, heatingPace: 'realistic', realDamage: true });
    expect(second.at(-1)).toEqual({ type: 'settings', heatGain: 1, realDamage: true });
    expect(first).toHaveLength(3);
  });
});
