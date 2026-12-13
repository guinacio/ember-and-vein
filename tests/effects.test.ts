/** The one effects applier, against fakes (docs/10, M0). */
import { describe, expect, it } from 'vitest';
import { STOCK } from '../src/contracts/constants';
import type { SimCommand, SimSnapshot } from '../src/contracts/sim';
import type { StationEffect, StationId } from '../src/contracts/station';
import { createEffects, type EffectPorts } from '../src/core/stations/effects';
import type { StationController, StationFrame } from '../src/core/stations/station';
import { createWorkpieceStore } from '../src/core/workpiece';
import { forge } from '../src/forge';
import { planCut } from '../src/forge/cut';
import { createSimCore } from '../src/sim/simCore';

function setup(snapshot: SimSnapshot | null = createSimCore().snapshot(), station: StationId = 'roam') {
  const log: string[] = [];
  const sent: SimCommand[] = [];
  const store = createWorkpieceStore();
  store.subscribe((change) => log.push(`store:${change}`));
  let time = 0;
  const ports: EffectPorts = {
    store,
    sim: { send: (command) => void (sent.push(command), log.push(`sim:${command.type}`)), latest: () => snapshot },
    timeS: () => time,
    remark: (text) => log.push(`remark:${text}`),
    flint: () => log.push('flint'),
    landed: (_, energy01) => log.push(`landed:${energy01}`),
    newPiece: () => log.push('hands:reset'),
  };
  const fake = (id: StationId): StationController => ({
    id,
    enter: (_, from) => log.push(`${id}:enter from ${from}`),
    exit: () => log.push(`${id}:exit`),
    release: () => log.push(`${id}:release`),
    step: () => ({ effects: [], pumping: false, walkSpeed: 0, camera: { anvilFocus: false, watchHearth: false } }),
    pose: () => null,
    hud: () => ({ prompt: null, reticle: 'idle', charge01: null, anvil: null }),
    reset: () => log.push(`${id}:reset`),
    debugState: () => ({}),
  });
  const stations = { roam: fake('roam'), anvil: fake('anvil'), inspect: fake('inspect'), vise: fake('vise'), grindstone: fake('grindstone') };
  const effects = createEffects(ports, stations, { station, lit: false });
  const frame = () => ({}) as StationFrame;
  return {
    log, sent, store, effects,
    apply: (list: StationEffect[]) => effects.apply(list, frame),
    advance: (s: number) => void (time += s),
  };
}

const hot = () => {
  const snapshot = createSimCore().snapshot();
  snapshot.surfaceK.fill(1300);
  snapshot.coreK.fill(1250);
  return snapshot;
};

describe('effects applier', () => {
  it('applies effects in order, then changes station: exit on the old before enter on the new', () => {
    const t = setup();
    t.apply([
      { type: 'remark', text: 'one' },
      { type: 'enter', station: 'anvil' },
      { type: 'move', to: 'anvil' },
      { type: 'remark', text: 'two' },
    ]);
    expect(t.log).toEqual(['remark:one', 'store:location', 'remark:two', 'roam:exit', 'anvil:enter from roam']);
    expect(t.effects.active().id).toBe('anvil');
    expect(t.store.location()).toBe('anvil');
  });

  it('makes only the last station change asked for, and none to the active station', () => {
    const t = setup();
    t.apply([{ type: 'enter', station: 'inspect' }, { type: 'enter', station: 'anvil' }]);
    t.apply([{ type: 'enter', station: 'anvil' }]);
    expect(t.log).toEqual(['roam:exit', 'anvil:enter from roam']);
  });

  it('fresh stock resets every station and the hands, and returns control to roam', () => {
    const t = setup(createSimCore().snapshot(), 'anvil');
    t.store.move('anvil');
    t.store.setStatus({ worked: true, finished: true });
    t.store.setGuide('Knife');
    t.log.length = 0;
    t.apply([{ type: 'freshStock' }]);
    expect(t.log).toEqual([
      'store:replaced', 'hands:reset', 'roam:reset', 'anvil:reset', 'inspect:reset', 'vise:reset', 'grindstone:reset', 'remark:', 'sim:reset',
      'anvil:exit', 'roam:enter from anvil',
    ]);
    expect(t.effects.active().id).toBe('roam');
    expect(t.store.location()).toBe('rack');
    expect(t.store.piece()).toMatchObject({ guide: null, status: { worked: false, finished: false, decorativeGrip: true } });
    expect(t.sent.at(-1)).toMatchObject({ type: 'reset', carbonPct: STOCK.carbonPct });
  });

  it('drops a blow when there is no snapshot of the current bar', () => {
    const t = setup(null);
    const before = t.store.piece().shape.section.slice();
    t.apply([{ type: 'strike', energy01: 1, blow: { atM: .25, rollRad: 0, energyJ: 90, hammer: 'face' } }]);
    expect(t.log).toEqual([]);
    expect(t.sent).toEqual([]);
    expect(t.store.piece().shape.section).toEqual(before);
    expect(t.store.piece().status.worked).toBe(false);
  });

  it('lands a blow on the shape, then tells the worker, the senses and the piece', () => {
    const t = setup(hot());
    const length = forge.lengthM(t.store.piece().shape);
    t.apply([{ type: 'strike', energy01: 1, blow: { atM: .25, rollRad: 0, energyJ: 90, hammer: 'face' } }]);
    expect(t.log).toEqual(['store:shape', 'sim:strike', 'landed:1']);
    expect(forge.lengthM(t.store.piece().shape)).toBeGreaterThan(length);
    expect(t.store.piece().status.worked).toBe(true);
    const strike = t.sent[0] as Extract<SimCommand, { type: 'strike' }>;
    expect(strike.geometry.ds).toEqual(forge.summarize(t.store.piece().shape).ds);
  });

  it('a cold blow says so, at most every 8 seconds', () => {
    const t = setup(createSimCore().snapshot());
    const blow: StationEffect = { type: 'strike', energy01: .5, blow: { atM: .25, rollRad: 0, energyJ: 50, hammer: 'face' } };
    t.apply([blow]);
    t.apply([blow]);
    t.advance(8.1);
    t.apply([blow]);
    expect(t.log.filter((line) => line.startsWith('remark:'))).toEqual([
      'remark:A dead clink. Too cold to move — back to the coals.',
      'remark:A dead clink. Too cold to move — back to the coals.',
    ]);
  });

  it('holds a keyed remark back for its cooldown, and never an unkeyed one', () => {
    const t = setup();
    for (let i = 0; i < 2; i++) t.apply([{ type: 'remark', key: 'lit', text: 'lit' }, { type: 'remark', text: 'plain' }]);
    t.advance(20.01);
    t.apply([{ type: 'remark', key: 'lit', text: 'lit' }]);
    expect(t.log).toEqual(['remark:lit', 'remark:plain', 'remark:plain', 'remark:lit']);
  });

  it('removes material: the shape is replaced and the worker gets the cut', () => {
    const t = setup();
    const plan = planCut(t.store.piece().shape, 'Bevel', .2, 0, .5);
    t.apply([{ type: 'remove', shape: plan.shape, source: plan.source, slots: plan.slots }]);
    expect(t.log).toEqual(['store:shape', 'sim:cut']);
    expect(t.store.piece().shape).toBe(plan.shape);
    expect(t.sent[0]).toMatchObject({ type: 'cut', source: plan.source });
    expect(t.store.piece().status.worked).toBe(true);
  });

  it('ignites: lit at once, flint, and the worker is told', () => {
    const t = setup();
    t.apply([{ type: 'ignite' }]);
    expect(t.effects.lit()).toBe(true);
    expect(t.log).toEqual(['flint', 'sim:ignite']);
  });

  it('changes status and guide through the store', () => {
    const t = setup();
    t.apply([{ type: 'status', patch: { finished: true } }, { type: 'guide', guide: 'Paddle' }]);
    expect(t.log).toEqual(['store:status', 'store:guide']);
    expect(t.store.piece()).toMatchObject({ guide: 'Paddle', status: { finished: true, worked: false } });
  });
});
