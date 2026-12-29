/** What the Journey costs to draw, counted with three's own renderer on a card that only counts (docs/07 §11). */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { NewItem } from '../src/contracts/item';
import { CLAMP, newClamp } from '../src/smelt/clamp';
import { newPit } from '../src/smelt/roast';
import { newShaft, noSlag } from '../src/smelt/shaft';
import { newBox } from '../src/smelt/steeling';
import type { SmeltState } from '../src/smelt/types';
import { countingPipeline } from './helpers/countingGl';
import { make, RIGHT, STEEL } from './helpers/madePieces';
import { createStubRenderer } from './helpers/stubRenderer';
import { bring, items, named, open, place, raise, rig } from './helpers/workshop';

vi.setConfig({ testTimeout: 60_000 });
const { game } = vi.hoisted(() => ({ game: {} as { pipeline?: ReturnType<typeof countingPipeline> | undefined } }));
// The rig has no renderer. With a pipeline, the places make their shaders while they are loaded, as in the game.
vi.mock('../src/core/shaders', async (actual) => {
  const real = await actual<typeof import('../src/core/shaders')>();
  return { makeShaders: (...[host, scene]: Parameters<typeof real.makeShaders>) => real.makeShaders({ ...host, renderer: game.pipeline?.renderer ?? host.renderer }, scene) };
});
afterEach(() => {
  rig.close();
  game.pipeline = undefined;
});

const look = (x: number, z: number, atX: number, atZ: number, y = 1.2) => {
  Object.assign(rig.player, { x, z });
  rig.frame();
  rig.lookAt(atX, y, atZ);
  rig.frame();
};
/** Draws as the engine does after each frame. */
const drawing = () => {
  const card = createStubRenderer();
  return () => card.draw(rig.place().scene, rig.host.cameraRig.camera);
};

describe('with everything built and in use', () => {
  const four = <T,>(one: (i: number) => T) => [0, 1, 2, 3].map(one);
  const FIRES: Partial<SmeltState> = {
    clamps: { clamp1: { ...newClamp(), phase: 'burning', waterKg: 0, woodKg: 0, charKg: 58, litH: 40, doneH: CLAMP.blueH + 3, cracks: four((i) => ({ angleRad: 1.5 * i, up01: 0.5, open: true, ageH: 3 })) } },
    pits: { roastPit: { ...newPit(), load: { stuff: 'limestone', massKg: 25 }, woodKg: 60, woodLaidKg: 60, lit: true, tempK: 1100 } },
    shafts: { bloomery: { ...newShaft(), lit: true, wet01: 0, tempK: newShaft().tempK.map(() => 1450), cells: { ...newShaft().cells, coal: newShaft().cells.coal.map(() => 1.4) }, slag: { ...noSlag(), kg: 4, silica: 1 }, ore: { stuff: 'hematite', kg: 5 } } },
    boxes: { steelBox: { ...newBox(), bars: four((i) => ({ id: 900 + i, thicknessM: 0.02, c: 0.1, p: 0.02, burn01: 0 })), coalKg: 6, seams: 4, lit: true, tempK: 1150, hottestK: 1150, chimneyM: 3 } },
  };
  const BUILT = ['clearHearth', 'firepot14', 'firepot18', 'chimney30', 'chimney45', 'temperPlate', 'steelBox', 'roof', 'door', 'workbench', 'grindstone', 'oilPot', 'roastPit', 'bloomery', 'barrow'];
  const away = (id: number) => items().move(id, { at: 'away', why: 'used up' });
  const store = (holder: string, names: string[]) => names.forEach((name, slot) => expect(items().move(named(name).id, { at: 'holder', holder, slot }), name).toMatchObject({ ok: true }));

  it('and the salvage hung up, a frame stays under 220 draws from the anvil to the door and from the adit\'s mouth', async () => {
    open();
    items().move(named('basket').id, { at: 'back' });
    const tools = items().all().filter(({ kind }) => kind === 'thing' || kind === 'piece').map(({ id }) => id);
    for (const id of tools) if (items().get(id)!.where.at === 'floor') away(id);
    for (const build of BUILT) raise(build);
    raise('clamp', 'clamp1');
    for (const { id } of [...items().all()]) if (!tools.includes(id)) away(id);
    const rack = place('toolRack', 1.6, 1.4, -Math.PI / 2).id, shelves = [Math.PI, Math.PI / 2].map((yaw) => place('shelf', -0.8, 1.8, yaw).id);
    place('barRack', -0.8, 1.8, -Math.PI / 2);
    place('dryingRack', 4, 5, 0);
    place('oreBin', -2.5, 3.5, Math.PI);
    place('bunker', -1, 3.5, Math.PI);
    store(rack, ['axe', 'sledge', 'woodSaw', 'pryBar', 'Pick']);
    store(shelves[0]!, ['hammer', 'hardy', 'nailPlate', 'eyePunch', 'drift']);
    store(shelves[1]!, ['woodChisel', 'drawknife', 'lamp', 'waterFlask', 'brickMould']);
    for (const [stuff, kg, x, z] of [['charcoal', 40, -1.7, 8.9], ['hematite', 12, -1.4, 7.9], ['limestone', 20, 3.6, 8.6], ['clay', 10, 5.4, 4.9], ['sand', 20, 6.1, 4.9], ['oldBrick', 14, 5.8, 6.6], ['quicklime', 8, 3.4, 4.6], ['rawBrick', 16, 6.3, 6.6]] as const) bring({ stuff, kg }, x, z);
    bring({ timber: 'plank', count: 36 }, -0.8, 11.5);
    const saved = await rig.leaveAndSave();
    rig.close();
    Object.assign((saved.parts.smelting!.data as { core: { data: SmeltState } }).core.data, structuredClone(FIRES));
    for (const hour of [9, 19, 23]) {
      open({ saved: { ...saved, atH: 24 * 6 + hour, rockAtH: 24 * 6 + hour } });
      const draw = drawing();
      for (const [from, x, z, atX, atZ] of [['the anvil to the door', -0.5, 0.1, 1.4, 2.6], ['the adit\'s mouth', 8.5, 6, 0, 6]] as const) {
        look(x, z, atX, atZ);
        rig.seconds(1);
        // What is drawn once to have its shader is gone after two frames.
        for (let i = 0; i < 3; i++) draw();
        const { calls, seen } = draw();
        expect(calls, `at ${hour} from ${from}: ${seen.length} seen, ${calls - seen.length} for shadows`).toBeLessThan(220);
      }
      rig.close();
    }
    open();
  });
});

it('no part of the Journey has a shader to wait for once it is loaded', async () => {
  open();
  const first = await rig.leaveAndSave();
  rig.close();
  const { commissions } = (first.parts.journey as { data: { commissions: { stage: string }[] } }).data;
  commissions.forEach((one, i) => void (one.stage = i ? 'open' : 'come'));
  const { renderer, render } = game.pipeline = countingPipeline();
  open({ saved: first });
  const newest = () => Math.max(...renderer.info.programs!.map((one) => (one as unknown as { id: number }).id));
  render(rig.place().scene, rig.host.cameraRig.camera);
  const loaded = newest();
  const ready = (what: string) => {
    for (let i = 0; i < 2; i++) {
      rig.frame();
      render(rig.place().scene, rig.host.cameraRig.camera);
      expect(newest() - loaded, what).toBe(0);
    }
  };
  const hold = (item: NewItem) => {
    const put = items().add({ ...item, where: { at: 'hands' } } as NewItem, 'gift');
    if (!put.ok) throw new Error(put.why);
    return put.id;
  };
  rig.press('Tab');
  ready('the ledger');
  rig.press('Tab');
  rig.standAt('gate');
  ready('the parcel');
  rig.press('KeyE');
  ready('what was in it');
  rig.press('Tab');
  for (const id of ['alden', 'mara', 'miller', 'corin'] as const) {
    hold(RIGHT[id]());
    ready(`${id}: the piece in the hands`);
    rig.use('gate');
    expect(rig.state().work).toBe('trial');
    ready(`${id}: on the stand`);
    for (let i = 0; i < 50 && !String(rig.hud.setPrompt).includes('step back'); i++) {
      rig.swing(0.7);
      ready(`${id}: stroke ${i}`);
    }
    rig.press('KeyE');
    ready(`${id}: the thanks`);
  }
  const { id } = named('Pick');
  items().change(id, { handle: undefined }, 'lost');
  bring({ timber: 'billet', count: 1 }, -1.8, 0.6);
  items().move(id, { at: 'hands' });
  rig.use('block');
  expect(rig.state().work).toBe('handle');
  for (let i = 0; i < 40 && rig.state().work; i++) {
    if (String(rig.hud.setPrompt).includes('is right')) rig.press('KeyE');
    rig.swing(0.1);
    ready('a handle');
  }
  items().move(id, { at: 'holder', holder: 'rack', slot: 3 });
  hold({ ...make({ name: 'Knife', lengthM: 0.35, outline: [[0, 0.016, 0.01], [0.3, 0.034, 0.006], [1, 0.02, 0.004]], iron: STEEL, hv: 600 }) });
  rig.use('holder:pegs');
  ready('the blade over the hearth');
});
