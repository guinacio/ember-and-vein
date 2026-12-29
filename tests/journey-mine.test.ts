/** The Journey and the mine together, by the keys (`journeyRig.ts`): what real blows do to the player's tools, what is written of it, and what brings the parcels. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { NewItem, PieceItem } from '../src/contracts/item';
import { workingEnd } from '../src/game/tools/edge';
import { openJourney, type JourneyRig } from './helpers/journeyRig';
import { make, pickHead, reading, STEEL } from './helpers/madePieces';

vi.setConfig({ testTimeout: 60_000 });
let rig: JourneyRig;
const open = (options?: Parameters<typeof openJourney>[0]) => (rig = openJourney(options));
afterEach(() => rig.close());

const items = () => rig.journey.items;
const named = (name: string) => items().all().filter((item): item is PieceItem => item.kind === 'piece' && item.name === name);
const thing = (name: string) => items().all().find((item) => item.kind === 'thing' && item.thing === name)!;
const give = (item: NewItem) => {
  const done = items().add(item, 'gift');
  if (!done.ok) throw new Error(done.why);
  return done.id;
};
const kg = (list = items().all()) => list.reduce((sum, item) => sum + items().massKg(item), 0);
const balanced = () => {
  const { in: came, out } = items().ledger();
  const sum = (by: object) => Object.values(by).reduce((a: number, b: number) => a + b, 0);
  expect(kg()).toBeCloseTo(sum(came) - sum(out), 5);
};
/** Half the thickness of the end that works (m). */
const pointM = (item: PieceItem) => {
  const read = reading(item);
  return read.endRadiusM[workingEnd(read)];
};
const walk = (...way: (readonly [number, number])[]) => {
  for (const [x, z] of way) expect(rig.walkTo(x, z), `to ${x}, ${z}`).toBe(true);
};
/** From the door of the smithy to the bare face of the old adit, looking at it. */
const toFace = () => {
  walk([1.4, 1.9], [1.4, 3.6], [8.4, 7], [12.6, 7], [15, 5.2], [19.4, 5.2]);
  rig.lookAt(20.2, 1.3, 5.2);
};
const notes = () => rig.state().notes as string[];
interface Hole { id: number; at: [number, number, number]; depthM: number; wedge: { load01: number } | null }
const holes = () => rig.state().holes as Hole[];

describe('in the mine', () => {
  it('a soft point goes round, a green handle lets go, and both are seen, said and written', () => {
    open();
    items().remove(named('Pick')[0]!.id, 'lost');
    const pick = give(pickHead(0.0054, 150, { wood: 'larch', moisture01: 0.5 }));
    toFace();
    const now = () => items().get(pick) as PieceItem;
    const was = pointM(now());
    for (let i = 0; i < 45 && now().handle; i++) {
      rig.lookAt(20.2, 0.6 + 0.2 * (i % 5), 4.9 + 0.1 * (i % 7));
      rig.swing();
    }
    expect(rig.said).toContain('The edge is blunt.');
    expect(rig.said.filter((line) => line.startsWith('The head'))).toEqual(['The head rattles on its handle.', 'The head turns on its handle.', 'The head comes off the handle.']);
    expect(notes()).toEqual(expect.arrayContaining(['dulled', 'cameLoose']));
    expect(pointM(now())).toBeGreaterThan(was + 1e-5);
    expect(now().handle).toBeUndefined();
    expect(items().all().find((item) => item.kind === 'timber' && item.wood === 'larch'), 'the stick lies where it fell').toMatchObject({ form: 'handle', where: { at: 'floor', place: 'mine' } });

    const send = vi.spyOn(rig.rock, 'send');
    rig.swing();
    expect(send.mock.calls.filter(([{ type }]) => type === 'blow'), 'a head alone is no pick').toEqual([]);
    balanced();
  });

  it('a glass-hard wedge breaks in its hole and leaves both halves; sound ones part the rock, and with the first smelt that brings the parcels', () => {
    open();
    const drill = give({ ...make({ name: 'Drill', lengthM: 0.3, outline: [[0, 0.022, 0.022], [0.8, 0.022, 0.022], [1, 0.022, 0.0016]], iron: STEEL, hv: 600 }), where: { at: 'belt', slot: 0 } });
    items().move(thing('hammer').id, { at: 'belt', slot: 1 });
    toFace();
    rig.press('Digit3');
    expect(items().inHands()?.id).toBe(drill);
    for (const z of [4.98, 5.16]) {
      const before = holes().length;
      rig.lookAt(20.2, 1.65, z);
      for (let i = 0; i < 90 && !(holes()[before]?.depthM! > 0.1); i++) {
        vi.spyOn(rig.host.input, 'wheelDelta').mockReturnValueOnce(2);
        rig.frame();
        rig.swing(0.6);
      }
    }
    expect(holes().map(({ depthM }) => depthM > 0.1)).toEqual([true, true]);

    const glass = make({ name: 'Wedge', lengthM: 0.12, outline: [[0, 0.024, 0.02], [1, 0.022, 0.003]], iron: { ...STEEL, c: 0.9 }, hv: 860 });
    const wedge = give({ ...glass, where: { at: 'belt', slot: 2 } });
    const wholeKg = items().massKg(items().get(wedge)!);
    const strike = ({ at }: Hole, heldS: number) => {
      rig.lookAt(...at);
      rig.swing(heldS);
      rig.frame(3);
    };
    rig.press('Digit4');
    strike(holes()[0]!, 0.1);
    expect(holes()[0]!.wedge).not.toBeNull();
    for (let i = 0; i < 20 && holes()[0]?.wedge; i++) strike(holes()[0]!, 1);
    expect(rig.said).toContain('It has snapped.');
    expect(notes()).toContain('snapped');
    const halves = items().all().filter(({ id }) => id >= wedge);
    expect(halves.map((half) => (half.kind === 'heap' ? half.stuff : half.kind)), 'one is too short for anything but the pile').toEqual(['piece', 'scrap']);
    for (const half of halves) expect(half.where).toMatchObject({ at: 'floor', place: 'mine' });
    expect(kg(halves)).toBeCloseTo(wholeKg, 6);

    give({ kind: 'part', part: 'wedge', count: 2, quality: { hardnessHV: 200, toughness01: 0.8, fit01: 1, c: 0.1, s: 0.02, p: 0.1, slag: 2 }, where: { at: 'belt', slot: 2 } });
    rig.press('Digit4');
    for (const hole of holes()) strike(hole, 0.1);
    for (let i = 0; i < 40 && holes().some((one) => one.wedge); i++) {
      const left = holes().filter((one) => one.wedge);
      strike(left[i % left.length]!, 0.6);
    }
    expect(notes().filter((key) => key.startsWith('split'))).toHaveLength(1);
    expect((items().get(drill) as PieceItem).record.uses, 'and it is on the page of the drill').toMatchObject({ split: 1 });
    balanced();

    // The smelter's part of the day (`smelting-journey.test.ts`).
    rig.journey.happen({ type: 'smelted', smelt: 1, ore: 'bogIron', bloomKg: 5, burn: 'good', tapped: true });
    walk([15, 5.2], [12.6, 7], [8.4, 7], [1.4, 3.6], [1.4, 1.2]);
    const stage = (id: string) => (rig.state().commissions as Record<string, { stage: string }>)[id]!.stage;
    const lying = () => rig.journey.fixtures('smithy').find((one) => one.id === 'gate')!.object.children.some((child) => child.name === 'parcel' && child.visible);
    // The second comes while the first still lies at the gate.
    for (let i = 0; i < 5; i++) rig.use('cot');
    expect([stage('alden'), stage('mara')]).toEqual(['come', 'come']);
    for (const [id, more] of [['alden', true], ['mara', false]] as const) {
      expect(lying()).toBe(true);
      walk([1.4, 1.2]);
      rig.use('gate');
      rig.press('Tab');
      rig.frame(2);
      expect(stage(id)).toBe('open');
      expect(lying(), `after ${id}'s`).toBe(more);
    }
  });
});

describe('a day in the mine', () => {
  it('is there after a reload: the hour, the lamp in the other hand, the worn tool in this one, and the rock', async () => {
    open();
    rig.use(`item:${thing('lamp').id}`);
    rig.use(`item:${named('Pick')[0]!.id}`);
    toFace();
    const was = pointM(named('Pick')[0]!);
    for (let i = 0; i < 6; i++) rig.swing();
    expect(pointM(named('Pick')[0]!), 'what nobody could see is not written yet').toBe(was);
    const before = { notes: notes(), x: rig.player.x };
    const saved = await rig.leaveAndSave();
    const pick = named('Pick')[0]!;
    expect(pointM(pick), 'but it is in the save').toBeGreaterThan(was);
    rig.close();

    open({ saved });
    expect(rig.state()).toMatchObject({ place: 'mine', lamp: { carried: true, lit: true }, notes: before.notes });
    expect(rig.player.x).toBeCloseTo(before.x, 3);
    expect(rig.journey.hoursNow()).toBeCloseTo(saved.atH, 2);
    expect(items().inHands()).toEqual(pick);
    const send = vi.spyOn(rig.rock, 'send');
    rig.lookAt(20.2, 1.3, 5.2);
    rig.swing();
    expect(send.mock.calls.filter(([{ type }]) => type === 'blow')).toHaveLength(1);
    balanced();
  });

  it('ends on the cot, and the next one begins in the morning with the tools as they were left', async () => {
    open();
    rig.use(`item:${named('Pick')[0]!.id}`);
    toFace();
    for (let i = 0; i < 6; i++) rig.swing();
    walk([15, 5.2], [12.6, 7], [8.4, 7], [1.4, 3.6], [1.4, 1.9]);
    rig.use('cot');
    expect(rig.said.at(-1)).toMatch(/^Morning/);
    const morningH = rig.journey.hoursNow();
    expect(morningH).toBeGreaterThan(24);
    const pick = named('Pick')[0]!, held = pick.handle!.loose01;
    expect(held, 'six blows are six blows, slept on or not').toBeCloseTo(0.2 + (6 * 1.2) / 900, 4);
    const saved = await rig.leaveAndSave();
    rig.close();
    open({ saved });
    expect(rig.journey.hoursNow()).toBeCloseTo(morningH, 1);
    expect(named('Pick')[0]).toEqual(pick);
    toFace();
    expect(rig.place().id).toBe('mine');
    balanced();
  });
});
