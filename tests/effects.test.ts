/** The one effects applier, against fakes (docs/10, M0). */
import { describe, expect, it } from 'vitest';
import type { StrikeInput, StrikeRest, StrikeResult } from '../src/contracts/billet';
import { BILLET, STOCK } from '../src/contracts/constants';
import { SUPPORT_KINDS, type SupportKind } from '../src/contracts/handling';
import type { SimCommand, SimSnapshot } from '../src/contracts/sim';
import type { StationEffect, StationId } from '../src/contracts/station';
import { createEffects, type EffectPorts } from '../src/core/stations/effects';
import type { StationController, StationFrame } from '../src/core/stations/station';
import { createWorkpieceStore } from '../src/core/workpiece';
import { forge } from '../src/forge';
import { planCut } from '../src/forge/cut';
import { COLD_BLOW_REMARK, HEAT_ADVICE } from '../src/game/guidance';
import { setDownRemark, SUPPORT_REMARK } from '../src/game/stations/anvil';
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
    // The guide is the player's goal: the scrap keeps it.
    expect(t.store.piece()).toMatchObject({ guide: 'Knife', status: { worked: false, finished: false, decorativeGrip: true } });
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
      `remark:${COLD_BLOW_REMARK}`,
      `remark:${COLD_BLOW_REMARK}`,
    ]);
  });

  it('a cold blow still moves the metal, and neither the remark nor the advice says it moved nothing (round 4)', () => {
    // The forge never refuses a cold blow: it flags it and moves the metal, less.
    const t = setup(createSimCore().snapshot());
    const before = forge.volumeM3(t.store.piece().shape);
    const shape = t.store.piece().shape.section.slice();
    t.apply([{ type: 'strike', energy01: 1, blow: { atM: .2, rollRad: 0, energyJ: 90, hammer: 'face' } }]);
    const strike = t.sent.find((c) => c.type === 'strike') as Extract<SimCommand, { type: 'strike' }>;
    expect(Math.max(...strike.strain)).toBeGreaterThan(0);
    expect(t.store.piece().shape.section).not.toEqual(shape);
    expect(forge.volumeM3(t.store.piece().shape)).toBeCloseTo(before, 12);
    expect(t.log).toContain(`remark:${COLD_BLOW_REMARK}`);
    // So the words must not read as a refusal; they name the risk instead.
    const refusal = /moved? nothing|won'?t move|will not move|does not move|doesn'?t move|too cold to move|refus/i;
    for (const words of [COLD_BLOW_REMARK, HEAT_ADVICE.cold]) {
      expect(words).not.toMatch(refusal);
      expect(words).toMatch(/crack/);
      expect(words).toMatch(/reheat|coals|fire/i);
    }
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

describe('stale remarks about what the bar rests on (docs/16 A2)', () => {
  const remarks = (log: string[]) => log.filter((line) => line.startsWith('remark:'));
  const LIFTED = 'The end holds the bar up off the face — turn it over (Q twice) and it lies flat.';
  const AIR = 'Nothing under the bar there — the blow has no anvil to work against.';
  const dead: StationEffect = { type: 'strike', energy01: 1, blow: { atM: .2, rollRad: 0, energyJ: 0, hammer: 'face' } };
  const unsupported = (text: string): StationEffect => ({ type: 'remark', key: SUPPORT_REMARK.unsupported, everyS: 6, text });
  /** A hot blow that lands and has nothing of its own to say: no lower die, so no set-down. */
  const landed: StationEffect = { type: 'strike', energy01: 1, blow: { atM: .2, rollRad: 0, energyJ: 90, hammer: 'face' } };

  it('a blow that lands takes the dead blow\'s advice down (the replay: "lower the tongs" stayed up beside "Hanging 3 mm")', () => {
    const t = setup(hot());
    t.apply([dead, unsupported(LIFTED)]);
    t.advance(2);
    t.apply([landed]);
    expect(remarks(t.log)).toEqual([`remark:${LIFTED}`, 'remark:']);
    // Cleared, the same advice is said again at the next dead blow, within its cooldown.
    t.advance(1);
    t.apply([dead, unsupported(LIFTED)]);
    expect(remarks(t.log).at(-1)).toBe(`remark:${LIFTED}`);
  });

  it('a blow that says something of its own replaces the advice instead: the set-down text wins', () => {
    const t = setup(hot());
    t.apply([dead, unsupported(LIFTED)]);
    const rest = {
      held: 'tang' as const,
      clearanceM: new Float32Array(BILLET.stations).map((_, i) => (i >= 44 ? .012 : 0)),
      contact01: new Float32Array(BILLET.stations).map((_, i) => (i >= 44 ? 0 : 1)),
      support: new Uint8Array(BILLET.stations).fill(SUPPORT_KINDS.indexOf('face')),
    };
    t.apply([{ type: 'strike', energy01: 1, blow: { atM: .297, rollRad: 0, energyJ: 90, hammer: 'face', rest } }]);
    expect(remarks(t.log)).toEqual([`remark:${LIFTED}`, 'remark:The blow sets the tip down onto the face.']);
  });

  it('leaves other remarks alone: an unrelated keyed one, an unkeyed one, and a dead blow\'s own', () => {
    const t = setup(hot());
    t.apply([{ type: 'remark', key: 'lit', text: 'The kindling catches.' }, landed]);
    t.apply([{ type: 'remark', text: "The hammer's face." }, landed]);
    t.apply([unsupported(LIFTED), dead]);
    expect(remarks(t.log)).toEqual(['remark:The kindling catches.', "remark:The hammer's face.", `remark:${LIFTED}`]);
  });

  it('a hung blow that lands with its own advice keeps the advice up, even while that advice waits out its cooldown', () => {
    const t = setup(hot());
    const propped: StationEffect = { type: 'remark', key: SUPPORT_REMARK.propped, everyS: 12, text: 'The end holds the bar up, so this part is forged in the air — dress it.' };
    t.apply([landed, propped]);
    t.advance(1);
    t.apply([landed, propped]);
    expect(remarks(t.log)).toEqual([`remark:${(propped as { text: string }).text}`]);
  });

  it('a different reason under the same key is said at once; the same reason waits out its cooldown', () => {
    const t = setup(hot());
    t.apply([dead, unsupported(LIFTED)]);
    t.advance(1);
    t.apply([dead, unsupported(LIFTED)]);
    t.apply([dead, unsupported(AIR)]);
    t.advance(1);
    t.apply([dead, unsupported(AIR)]);
    expect(remarks(t.log)).toEqual([`remark:${LIFTED}`, `remark:${AIR}`]);
  });

  it('a move takes any keyed remark down, and leaves an unkeyed one', () => {
    const t = setup(hot(), 'anvil');
    t.apply([unsupported(LIFTED)]);
    t.apply([{ type: 'move', to: 'held' }]);
    t.apply([{ type: 'remark', key: 'scaledPlate', text: 'Scaled over.' }]);
    t.apply([{ type: 'move', to: 'plate' }]);
    t.apply([{ type: 'remark', text: 'The magnet hangs slack.' }]);
    t.apply([{ type: 'move', to: 'held' }]);
    expect(remarks(t.log)).toEqual([`remark:${LIFTED}`, 'remark:', 'remark:Scaled over.', 'remark:', 'remark:The magnet hangs slack.']);
  });

  it('a hung blow whose own advice is held back by its cooldown still takes a dead blow\'s remark down (review C3)', () => {
    const t = setup(hot());
    const propped: StationEffect = { type: 'remark', key: SUPPORT_REMARK.propped, everyS: 12, text: 'The end holds the bar up, so this part is forged in the air — dress it.' };
    t.apply([landed, propped]);
    t.advance(1);
    t.apply([dead, unsupported(AIR)]);
    t.advance(1);
    // Hung again within 12 s: the same advice waits out its cooldown, so it cannot replace "Nothing under the bar".
    t.apply([landed, propped]);
    expect(remarks(t.log).at(-1)).toBe('remark:');
  });

  it('a move takes the line down but keeps its cooldown, so the same words re-sent that frame stay held back (review C9)', () => {
    // As narrate does after E at the hearth, or roam's quench watch on the frame the piece leaves the oil: the
    // rule still reads where the piece was and sends its keyed advice again, after the move.
    const t = setup(hot(), 'anvil');
    const sparks: StationEffect = { type: 'remark', key: 'nearBurn', everyS: 10, text: 'A few bright sparks fly — pull it out.' };
    t.apply([sparks]);
    t.advance(1);
    t.apply([{ type: 'move', to: 'held' }, sparks]);
    t.apply([{ type: 'move', to: 'anvil' }]);
    t.apply([sparks]);
    expect(remarks(t.log)).toEqual(['remark:A few bright sparks fly — pull it out.', 'remark:']);
    // Its interval over, it may be said again.
    t.advance(10);
    t.apply([sparks]);
    expect(remarks(t.log).at(-1)).toBe('remark:A few bright sparks fly — pull it out.');
  });
});

describe('set-down remarks (playtest S1)', () => {
  const N = BILLET.stations;
  /** A lower die: on `kind` everywhere, the stations from `from` on standing `gapM` off it. */
  const rest = (from: number, gapM: number, kind: SupportKind = 'face'): StrikeRest => ({
    held: 'tang',
    clearanceM: new Float32Array(N).map((_, i) => (i >= from ? gapM : 0)),
    contact01: new Float32Array(N).map((_, i) => (i >= from ? 0 : 1)),
    support: new Uint8Array(N).fill(SUPPORT_KINDS.indexOf(kind)),
  });
  const remarks = (log: string[]) => log.filter((line) => line.startsWith('remark:'));

  it('a blow that sets the tip down says so, and where', () => {
    const t = setup(hot());
    const before = t.store.piece().shape.offset.slice();
    t.apply([{ type: 'strike', energy01: 1, blow: { atM: .297, rollRad: 0, energyJ: 90, hammer: 'face', rest: rest(44, .012) } }]);
    expect(remarks(t.log)).toEqual(['remark:The blow sets the tip down onto the face.']);
    expect(t.store.piece().shape.offset[2 * 47 + 1]!).toBeLessThan(before[2 * 47 + 1]! - .01);
    // The worker is still told of the blow, with the strain the rest of it forged.
    expect(t.log).toContain('sim:strike');
  });

  it('cold stout stock says it is too cold and too stout to bend, and that is the remark left showing', () => {
    const t = setup(createSimCore().snapshot());
    t.apply([{ type: 'strike', energy01: 1, blow: { atM: .297, rollRad: 0, energyJ: 90, hammer: 'face', rest: rest(44, .012) } }]);
    expect(remarks(t.log).at(-1)).toBe('remark:Too cold and too stout to bend — the blow only springs it.');
    // Nothing was forged: the worker gets a blow with no strain, which it ignores.
    const strike = t.sent[0] as Extract<SimCommand, { type: 'strike' }>;
    expect(Array.from(strike.strain).every((e) => e === 0)).toBe(true);
  });

  it('is worded for the part of the bar and the surface, and stays quiet for a small set-down', () => {
    const blow = (atM: number, kind: SupportKind): StrikeInput => ({ atM, rollRad: 0, energyJ: 90, hammer: 'face', rest: rest(0, .01, kind) });
    const result = (setDownM: number, bendJ: number): StrikeResult =>
      ({ strain: new Float32Array(N), peakStrain: 0, cold: false, tempAtHitK: 1300, setDownM, bendJ });
    const say = (atM: number, kind: SupportKind, setDownM: number, bendJ: number) => setDownRemark(blow(atM, kind), result(setDownM, bendJ), 10, .3)?.text;
    expect(say(.28, 'face', .02, 3)).toBe('The blow sets the tip down onto the face.');
    expect(say(.15, 'horn', .008, 20)).toBe('The blow sets the bar down onto the horn.');
    expect(say(.03, 'step', .008, 20)).toBe('The blow sets the tang end down onto the step.');
    expect(say(.15, 'nearEdge', .008, 20)).toBe('The blow sets the bar down onto the face.');
    // The whole blow went into the bend and the bar is not down yet.
    expect(say(.28, 'face', .009, 90)).toBe('The blow bends the tip down toward the face — not there yet.');
    expect(say(.28, 'face', .0008, 90)).toBe('Too cold and too stout to bend — the blow only springs it.');
    // A dent driven back a millimetre is every other blow of a draw-out: not worth a word.
    expect(say(.28, 'face', .0015, 2)).toBeUndefined();
    // No set-down, no remark; and never without the lower die.
    expect(setDownRemark(blow(.28, 'face'), { strain: new Float32Array(N), peakStrain: .1, cold: false, tempAtHitK: 1300 }, 10, .3)).toBeNull();
    expect(setDownRemark({ atM: .28, rollRad: 0, energyJ: 90, hammer: 'face' }, result(.02, 3), 10, .3)).toBeNull();
  });

  it('each keeps its own cooldown, like the other keyed remarks', () => {
    expect(setDownRemark({ atM: .28, rollRad: 0, energyJ: 90, hammer: 'face', rest: rest(0, .01) },
      { strain: new Float32Array(N), peakStrain: 0, cold: false, tempAtHitK: 1300, setDownM: .02, bendJ: 3 }, 10, .3))
      .toMatchObject({ key: 'setdown', everyS: 12 });
    expect(setDownRemark({ atM: .28, rollRad: 0, energyJ: 90, hammer: 'face', rest: rest(0, .01) },
      { strain: new Float32Array(N), peakStrain: 0, cold: true, tempAtHitK: 300, setDownM: .0002, bendJ: 90 }, 10, .3))
      .toMatchObject({ key: 'stout', everyS: 8 });
    // "Not there yet" and the landing that follows it a blow later do not share a cooldown.
    expect(setDownRemark({ atM: .28, rollRad: 0, energyJ: 90, hammer: 'face', rest: rest(0, .02) },
      { strain: new Float32Array(N), peakStrain: 0, cold: false, tempAtHitK: 1000, setDownM: .008, bendJ: 90 }, 10, .3))
      .toMatchObject({ key: 'setdown-part', everyS: 6 });
  });
});
