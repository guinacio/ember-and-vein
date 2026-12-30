/** The workpiece store and grip-aware placement (docs/10, M0). */
import { describe, expect, it } from 'vitest';
import { BILLET, IMMERSION_FROM, STOCK } from '../src/contracts/constants';
import { FRESH_FACET } from '../src/contracts/station';
import { FINISH, type Grip } from '../src/contracts/workpiece';
import { createWorkpieceStore, newPiece, remapFinish, type PieceChange } from '../src/core/workpiece';
import { forge } from '../src/forge';
import { planCut } from '../src/forge/cut';
import { TANG_GRIP } from '../src/game/grip';
import { HAMMERING, moveAim, newHammer } from '../src/game/hammering';
import { placementFor } from '../src/game/session';
import { createSimCore } from '../src/sim/simCore';

const N = BILLET.stations;
const R = BILLET.radial;
const TIP: Grip = { end: 'tip', fromEndM: 0 };

function watched() {
  const store = createWorkpieceStore();
  const changes: PieceChange[] = [];
  store.subscribe((change) => changes.push(change));
  return { store, changes };
}

describe('workpiece store', () => {
  it('starts with mild stock on the rack, tang grip, mill scale and no guide', () => {
    const { store } = watched();
    const piece = store.piece();
    expect(store.location()).toBe('rack');
    expect(piece).toMatchObject({
      steel: 'mild', grip: { end: 'tang', fromEndM: 0 }, guide: null,
      status: { worked: false, finished: false, decorativeGrip: true },
    });
    expect(piece.surface.finish).toEqual(new Uint8Array(N * R).fill(FINISH.scale));
    expect(piece.shape).toEqual(forge.createStock(STOCK));
    expect(store.carbonPct()).toBe(STOCK.carbonPct);
  });

  it('a blow that moves metal changes the shape and marks the piece worked; a cold one does not', () => {
    const cold = watched();
    const coldResult = cold.store.strike(createSimCore().snapshot(), { atM: .25, rollRad: 0, energyJ: 90, hammer: 'face' });
    expect(coldResult.cold).toBe(true);
    expect(cold.store.piece().status.worked).toBe(coldResult.peakStrain > 0);

    const { store, changes } = watched();
    const snapshot = createSimCore().snapshot();
    snapshot.surfaceK.fill(1300);
    snapshot.coreK.fill(1250);
    const result = store.strike(snapshot, { atM: .25, rollRad: 0, energyJ: 90, hammer: 'face' });
    expect(result.peakStrain).toBeGreaterThan(0);
    expect(store.piece().status.worked).toBe(true);
    expect(forge.lengthM(store.piece().shape)).toBeGreaterThan(forge.lengthM(forge.createStock(STOCK)));
    expect(changes).toEqual(['shape']);
  });

  it('removing material replaces the shape, marks it worked and remaps the finish', () => {
    const { store, changes } = watched();
    const plan = planCut(store.piece().shape, 'Trim', .2, 0, .5);
    expect(plan.blocked).toBeUndefined();
    store.remove(plan.shape, plan.source, plan.slots);
    expect(store.piece().shape).toBe(plan.shape);
    expect(store.piece().status.worked).toBe(true);
    expect(store.piece().surface.finish).toHaveLength(N * R);
    expect(changes).toEqual(['shape']);
  });

  it('status, guide, move, fresh stock and load each go through the store and are announced', () => {
    const { store, changes } = watched();
    store.setStatus({ finished: true });
    expect(store.piece().status).toEqual({ worked: false, finished: true, decorativeGrip: true });
    store.setGuide('Spatula');
    expect(store.piece().guide).toBe('Spatula');
    store.move('held');
    expect(store.location()).toBe('held');
    store.fresh();
    expect(store.location()).toBe('rack');
    // Scrapping keeps the guide: it is the player's goal, not part of the piece.
    expect(store.piece()).toMatchObject({ guide: 'Spatula', status: { finished: false } });
    const saved = { ...newPiece(), guide: 'Knife' as const };
    store.load(saved, 'hearth');
    expect(store.piece()).toBe(saved);
    expect(store.location()).toBe('hearth');
    expect(changes).toEqual(['status', 'guide', 'location', 'replaced', 'replaced']);
  });

  it('keeps the guide through a scrap and through a steel swap, and starts clean otherwise', () => {
    const { store } = watched();
    store.fresh();
    expect(store.piece().guide).toBeNull();
    store.setGuide('Knife');
    store.setStatus({ worked: true, finished: true });
    store.fresh();
    expect(store.piece()).toMatchObject({ guide: 'Knife', steel: 'mild', status: { worked: false, finished: false } });
    store.fresh('highCarbon');
    expect(store.piece()).toMatchObject({ guide: 'Knife', steel: 'highCarbon' });
    store.setGuide(null);
    store.fresh();
    expect(store.piece().guide).toBeNull();
  });

  it('stops announcing to a listener that unsubscribed', () => {
    const store = createWorkpieceStore();
    const seen: PieceChange[] = [];
    const stop = store.subscribe((change) => seen.push(change));
    store.move('held');
    stop();
    store.move('rack');
    expect(seen).toEqual(['location']);
  });
});

describe('finish remap', () => {
  // In play every value is still mill scale, so test with a finish that differs per station and edge.
  const varied = () => Uint8Array.from({ length: N * R }, (_, k) => (Math.floor(k / R) + k) % 5);

  it('follows source to the old station and slots to the old edge; a fresh facet is forged', () => {
    const finish = varied();
    const source = Uint8Array.from({ length: N }, (_, i) => Math.floor(i / 2));
    const slots = Uint8Array.from({ length: N * R }, (_, k) => (k % R + 3) % R);
    slots[5 * R + 7] = FRESH_FACET;
    const next = remapFinish(finish, source, slots);
    for (let i = 0; i < N; i++) {
      for (let s = 0; s < R; s++) {
        const expected = i === 5 && s === 7 ? FINISH.forged : finish[source[i]! * R + (s + 3) % R];
        expect(next[i * R + s], `station ${i} edge ${s}`).toBe(expected);
      }
    }
  });

  it('keeps each edge in place without slots, as for a trim', () => {
    const finish = varied();
    const source = Uint8Array.from({ length: N }, (_, i) => Math.min(i, 20));
    const next = remapFinish(finish, source);
    expect([...next.subarray(30 * R, 31 * R)]).toEqual([...finish.subarray(20 * R, 21 * R)]);
    expect([...next.subarray(3 * R, 4 * R)]).toEqual([...finish.subarray(3 * R, 4 * R)]);
  });

  it('a bevel moves the finish the same way it moves the exposed-edge flags', () => {
    const store = createWorkpieceStore();
    const piece = store.piece();
    piece.surface.finish = varied();
    const before = piece.surface.finish.slice();
    const plan = planCut(piece.shape, 'Bevel', .2, 0, .5);
    store.remove(plan.shape, plan.source, plan.slots);
    const after = store.piece().surface.finish;
    const i = 40;
    for (let s = 0; s < R; s++) {
      const from = plan.slots![i * R + s]!;
      expect(after[i * R + s]).toBe(from === FRESH_FACET ? FINISH.forged : before[i * R + from]);
      expect(plan.shape.cutEdges![i * R + s]).toBe(Number(from === FRESH_FACET));
    }
    // Untouched stations keep their finish exactly.
    expect([...after.subarray(10 * R, 11 * R)]).toEqual([...before.subarray(10 * R, 11 * R)]);
  });
});

describe('grip-aware placement', () => {
  it('with the tang grip equals the old rules exactly', () => {
    for (const lengthM of [.3, .2, .4137]) {
      for (const location of ['rack', 'held', 'hearth', 'anvil', 'tub'] as const) {
        const medium = location === 'hearth' ? 'hearth' : location === 'anvil' ? 'anvil' : location === 'tub' ? 'water' : 'air';
        // Today's engine: IMMERSION_FROM, then "the tongs stay at a fixed distance from the rim".
        let from01: number = IMMERSION_FROM[medium];
        if (medium === 'hearth' || medium === 'water') from01 *= STOCK.lengthM / lengthM;
        // docs/18 H2: a bar with less than 21 cm free keeps half of it out of the coals, not a stock bar's 10.5 cm.
        if (medium === 'hearth') from01 = Math.min(from01, 0.5);
        // Round 6 F5: and one shorter than stock keeps the share of itself out of the tub that stock does.
        if (medium === 'water') from01 = Math.min(from01, IMMERSION_FROM.water);
        const placed = placementFor(location, 1.5, TANG_GRIP, lengthM);
        expect(placed).toEqual({ medium, from01: expect.any(Number), to01: 1, airSpeed: location === 'held' ? 1.5 : 0 });
        expect(placed.from01).toBeCloseTo(from01, 12);
      }
      const aim = newHammer(lengthM);
      // M1: the aim may go anywhere clear of the tongs' jaws.
      expect(moveAim(aim, -9, lengthM, TANG_GRIP).aimM).toBe(HAMMERING.jawClearM);
      expect(moveAim(aim, 9, lengthM, TANG_GRIP).aimM).toBe(lengthM);
    }
  });

  it('with the tip grip covers the same length, measured from the tang end instead', () => {
    const lengthM = .36;
    const tang = placementFor('hearth', 0, TANG_GRIP, lengthM);
    const tip = placementFor('hearth', 0, TIP, lengthM);
    expect(tip).toMatchObject({ medium: 'hearth', from01: 0, airSpeed: 0 });
    expect(tip.to01).toBeCloseTo(1 - tang.from01, 12);
    expect(placementFor('anvil', 0, TIP, lengthM)).toMatchObject({ from01: 0, to01: 1 - IMMERSION_FROM.anvil });
    expect(placementFor('held', 2, TIP, lengthM)).toEqual({ medium: 'air', from01: 0, to01: 1, airSpeed: 2 });
    const aim = newHammer(lengthM);
    expect(moveAim(aim, -9, lengthM, TIP).aimM).toBe(0);
    expect(moveAim(aim, 9, lengthM, TIP).aimM).toBeCloseTo(lengthM - HAMMERING.jawClearM, 12);
  });
});
