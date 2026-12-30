/** The workshop in a Journey, played without a browser: building, hauling, storing, fuel, wet joints, light and the save. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DirectionalLight, Light, Mesh } from 'three';
import type { HeapItem, TimberItem } from '../src/contracts/item';
import { FINISHED_HEARTH, RUINED_HEARTH } from '../src/contracts/building';
import type { BuildingArea } from '../src/core/areas/area';
import { buildOf } from '../src/game/building/builds';
import { GREEN } from '../src/game/building/timber';
import { FRAME_S } from './helpers/journeyRig';
import { balance, bring, choose, drop, floor, heap, items, kgOf, named, nights, open, place, provides, raise, rig, workOn, workshop } from './helpers/workshop';

vi.setConfig({ testTimeout: 60_000 });
/** The workshop's own end of the Journey. The ledger will ask it for its plans; until then nobody else does. */
const built = vi.hoisted(() => ({ area: null as BuildingArea | null }));
vi.mock('../src/core/building', async (load) => {
  const { createBuilding } = await load<typeof import('../src/core/building')>();
  return { createBuilding: (...given: Parameters<typeof createBuilding>) => (built.area = createBuilding(...given)) };
});
afterEach(() => rig.close());

const light = () => {
  rig.lookAt(1.4, 0, 1);
  rig.clearHearth();
  rig.use('hearth');
  expect(rig.state().lit).toBe(true);
};
/** At the bellows, hard, for so many seconds or until `on` says no. */
const blow = (mostS: number, on: () => boolean) => {
  rig.standAt('bellows');
  for (let t = 0; t < mostS && on(); t += 0.9) {
    rig.swing(0.3);
    rig.seconds(0.55);
  }
};

describe('the ruin', () => {
  it('gives an orange fire, a draughty room, the stations that work and a place to break up a bloom', () => {
    open();
    expect(provides()).toMatchObject({ hearth: RUINED_HEARTH, draught: 1.2, barrow: false, chimneyM: 0.9 });
    // The hearth is under its own hood until that is lifted off.
    expect([...provides().stations].sort()).toEqual(['anvil', 'bellows', 'magnet', 'tub']);
    expect(provides().units.map((unit) => unit.kind).sort()).toEqual(['dressingStone', 'stump']);
  });

  it('becomes the finished smithy: every build in its place, stations, units and Free forge\'s own hearth', () => {
    open();
    const inOrder = ['clearHearth', 'firepot14', 'firepot18', 'chimney30', 'chimney45', 'temperPlate', 'steelBox', 'roof', 'door', 'workbench', 'grindstone', 'oilPot'];
    for (const build of inOrder) raise(build);
    rig.walkTo(1.4, 1.9);
    rig.walkTo(1.4, 6.8);
    raise('clamp', 'clamp1');
    for (const build of ['roastPit', 'bloomery', 'barrow']) raise(build);
    expect(rig.state().happened).toEqual(expect.arrayContaining(['built']));
    // Clay and mortar want their night.
    expect(provides().units.map((unit) => unit.kind)).not.toContain('bloomery');
    Object.assign(rig.player, { x: 1.4, z: 1.9 });
    nights(1);
    expect(provides()).toMatchObject({ hearth: FINISHED_HEARTH, draught: 1, barrow: true, chimneyM: 4.5 });
    expect(provides().stations).toEqual(new Set(['hearth', 'bellows', 'anvil', 'tub', 'magnet', 'plate', 'oil', 'vise', 'grindstone']));
    expect(provides().units.map((unit) => unit.kind).sort()).toEqual(['bloomery', 'clamp', 'dressingStone', 'roastPit', 'steelBox', 'stump']);
    expect(balance().held).toBeCloseTo(balance().owed, 5);
    // The bench's own station answers now.
    rig.standAt('vise');
    expect(rig.state().target).toBe('vise');
  });

  it('hides nothing of Free forge\'s room for good, and keeps the number of lights', () => {
    open();
    const lights = () => {
      let count = 0;
      rig.place().scene.traverseVisible((one) => void (count += Number((one as Light).isLight)));
      return count;
    };
    const before = lights();
    raise('workbench');
    nights(1);
    expect(lights()).toBe(before);
  });
});

describe('building by hand', () => {
  it('goes act by act, waits half done, and takes the materials of one step only when it begins', () => {
    open();
    const lay = kgOf('fieldstone');
    raise('clearHearth');
    expect(kgOf('fieldstone') - lay, 'good stones go to the pile').toBe(60);
    expect(['temperPlate', 'oilPot', 'compass'].map((thing) => named(thing)?.where.at)).toEqual(['floor', 'floor', 'floor']);
    for (const need of buildOf('chimney30').steps[0]!.takes) bring(need, -0.2, -0.4);
    rig.use('site:chimney30');
    rig.swing(0.5);
    expect(kgOf('buildingStone')).toBe(0);
    expect(workshop().chimneyM, 'not yet').toBe(0.9);
    rig.press('KeyE');
    expect(rig.state().work).toBeNull();
    rig.use('site:chimney30');
    expect(rig.hud.setPrompt).toContain('corner stones');
    workOn();
    expect(workshop().chimneyM).toBe(1.2);
    expect(provides().hearth.peakK).toBeGreaterThan(RUINED_HEARTH.peakK);
    rig.standAt('site:chimney30');
    expect(rig.hud.setPrompt).toContain('bring 51 kg of building stone');
  });

  it('forgets a stroke that Esc cut off', () => {
    open();
    rig.use('site:clearHearth');
    rig.left(true);
    rig.seconds(0.5);
    rig.frame(1, false);
    rig.left(false);
    rig.frame(3);
    expect(workshop().sites[0]!.steps).toBe(0);
  });

  it('a full fire on wet mortar blows the joints, and the chimney is lower until they are pointed', () => {
    open();
    raise('clearHearth');
    for (const need of buildOf('chimney30').steps[0]!.takes) bring(need, -0.2, -0.4);
    rig.use('site:chimney30');
    workOn();
    rig.lookAt(1.4, 0, 1);
    rig.clearHearth();
    rig.use('hearth');
    expect(rig.state().lit).toBe(true);
    rig.standAt('bellows');
    for (let i = 0; i < 80 && workshop().chimneyM > 1; i++) {
      rig.swing(0.3);
      rig.seconds(0.6);
    }
    expect(workshop().chimneyM).toBe(0.9);
    expect(rig.said).toContain('Steam hisses out of the wet joints.');
    expect(rig.said.join(' ')).toContain('blew out of the joints');
    expect(rig.state().happened).toContain('mortarFailed');
    bring({ stuff: 'mortar', kg: 4 }, -0.2, -0.4);
    rig.use('site:chimney30');
    workOn(3);
    expect(workshop().chimneyM).toBe(1.2);
  });

  it('what blew or cracked can be mended though the next build stands ready to go on top of it', () => {
    open();
    for (const build of ['clearHearth', 'firepot14', 'chimney30']) raise(build);
    const plan = (id: string) => built.area!.plans().find((one) => one.id === id)!;
    expect(plan('chimney30').state).toBe('done');
    light();
    blow(60, () => workshop().chimneyM > 1);
    expect(workshop().chimneyM).toBe(0.9);
    expect(rig.said.join(' ')).toContain('It wants patching.');
    // Until the coals have sunk again.
    rig.seconds(180);
    for (const [below, above, stuff, whole] of [['chimney30', 'chimney45', 'mortar', 28], ['firepot14', 'firepot18', 'clay', 12]] as const) {
      expect(plan(below)).toMatchObject({ state: 'begun', needs: [{ want: whole }] });
      bring({ stuff, kg: whole }, -0.2, -0.4);
      expect(() => rig.standAt(`site:${above}`), 'not before the one below is whole').toThrow();
      rig.use(`site:${below}`);
      expect(workOn()).toBeNull();
      expect(plan(below).state).toBe('done');
      rig.standAt(`site:${above}`);
    }
    expect(workshop().chimneyM).toBe(3);
  });

  it('wet joints hiss and steam long enough before they blow, at any moment of the clock, and stand it when the bellows stop', () => {
    open();
    raise('clearHearth');
    for (const need of buildOf('chimney30').steps[0]!.takes) bring(need, -0.2, -0.4);
    rig.use('site:chimney30');
    workOn();
    light();
    const steam = rig.place().scene.getObjectByName('workshop:steam')!;
    const wet = () => workshop().chimneyM > 1;
    const heard = () => rig.said.includes('Steam hisses out of the wet joints.');
    // Heard, and left alone in time.
    blow(60, () => !heard());
    expect(steam.visible).toBe(true);
    rig.seconds(60);
    expect(wet()).toBe(true);
    for (const phaseS of [0.4, 1.3, 2.2]) {
      rig.said.length = 0;
      rig.seconds(phaseS);
      rig.standAt('bellows');
      let signS = 0;
      for (let i = 0; i < 2000 && wet(); i++) {
        rig.left(i % 14 < 6);
        rig.frame();
        if (heard()) signS += FRAME_S;
      }
      rig.left(false);
      expect(wet()).toBe(false);
      expect(signS, `the clock at ${phaseS}`).toBeGreaterThan(2);
      rig.seconds(60);
      bring({ stuff: 'mortar', kg: 4 }, -0.2, -0.4);
      rig.use('site:chimney30');
      workOn(3);
      expect(wet()).toBe(true);
    }
  });
});

describe('the hearth\'s fuel', () => {
  it('is burnt by the hour, dies to ash, and is fed from the hands, with every kilogram in the ledger', () => {
    open();
    rig.clearHearth();
    rig.use('hearth');
    rig.seconds(4);
    nights(2);
    expect(workshop().fuel.charcoal).toBe(0);
    expect(provides().hearth.peakK).toBeLessThan(750);
    expect(rig.said.join(' ')).toContain('ash');
    items().split(heap('charcoal')[0]!.id, { massKg: 10 }, { at: 'hands' });
    rig.use('fuel');
    expect(workshop().fuel.charcoal).toBeCloseTo(10, 1);
    expect(provides().hearth).toEqual(RUINED_HEARTH);
    expect(items().ledger().out.fire).toBeCloseTo(10, 6);
  });

  it('is said to be too little when it is, for a fire that never was full gives no other warning', () => {
    open();
    rig.clearHearth();
    rig.use('hearth');
    nights(2);
    const little = 'So little is soon burnt. The fire wants more than that.';
    items().split(heap('charcoal')[0]!.id, { massKg: 0.6 }, { at: 'hands' });
    rig.use('fuel');
    expect(rig.said).toContain(little);
    rig.said.length = 0;
    items().split(heap('charcoal')[0]!.id, { massKg: 3 }, { at: 'hands' });
    rig.use('fuel');
    expect(rig.said).not.toContain(little);
  });

  it('is banked while the player sleeps, however hot it was blown before', () => {
    open();
    rig.clearHearth();
    items().split(heap('charcoal')[0]!.id, { massKg: 6 }, { at: 'hands' });
    rig.use('fuel');
    light();
    blow(20, () => true);
    const { charcoal } = workshop().fuel, atH = rig.state().atH as number;
    rig.use('cot');
    const hours = (rig.state().atH as number) - atH;
    expect(hours).toBeGreaterThan(8);
    expect(charcoal - workshop().fuel.charcoal).toBeCloseTo(0.3 * hours, 0);
  });

  it('dries timber faster beside the chimney only for the hours it burns', () => {
    open();
    raise('clearHearth');
    for (const need of buildOf('chimney30').steps[0]!.takes) bring(need, -0.2, -0.4);
    rig.use('site:chimney30');
    workOn();
    const [near] = bring({ timber: 'post', count: 1 }, -1.2, -0.6, GREEN), [far] = bring({ timber: 'post', count: 1 }, 2, 1.2, GREEN);
    const lost = (id: number) => GREEN - (items().get(id) as TimberItem).moisture01;
    nights(1);
    expect(lost(far!)).toBeGreaterThan(0.05);
    expect(lost(near!), 'nobody lit it').toBeCloseTo(lost(far!), 6);
    // Six kilograms last twenty hours. After them the hearth is as cold as the rest of the room.
    light();
    const was = [lost(near!), lost(far!)] as const, atH = rig.state().atH as number;
    nights(2);
    const hours = (rig.state().atH as number) - atH, perH = (lost(far!) - was[1]) / hours;
    expect(workshop().fuel.charcoal).toBe(0);
    expect(hours).toBeGreaterThan(22);
    expect((lost(near!) - was[0]) / perH - hours).toBeGreaterThan(18);
    expect((lost(near!) - was[0]) / perH - hours).toBeLessThan(21);
  });

  it('takes half-burnt brands too', () => {
    open();
    rig.clearHearth();
    const [brands] = bring({ stuff: 'brands', kg: 5 }, 1.4, 1);
    items().move(brands!, { at: 'hands' });
    rig.standAt('fuel');
    expect(rig.hud.setPrompt).toContain('half-burnt brands');
    rig.press('KeyE');
    expect(workshop().fuel.cordwood).toBeCloseTo(5, 6);
  });
});

describe('storing', () => {
  it('a bar rack goes against a wall, takes bars, and comes down again with all its oak and iron', () => {
    open();
    const { id } = place('barRack', 0.55, 1.2, Math.PI);
    const [post] = items().all().filter((item) => item.kind === 'timber');
    expect(post).toBeUndefined();
    const holder = provides().holders.find((one) => one.id === id)!;
    expect(holder.slots.every((slot) => slot.z > 1.9 && slot.z < 2.4), 'by the south wall').toBe(true);
    const bar = named('Bar');
    rig.use(`item:${bar.id}`);
    rig.use(`holder:${id}`);
    expect(items().get(bar.id)!.where).toMatchObject({ at: 'holder', holder: id });
    rig.hold('ShiftLeft');
    expect(() => rig.use(`holder:${id}`), 'not with a bar on it').toThrow();
    items().move(bar.id, floor(1.4, 1));
    rig.hold('ShiftLeft');
    rig.use(`holder:${id}`);
    rig.hold();
    expect(provides().holders.map((one) => one.id)).toEqual(['rack', 'pegs']);
    expect(items().all().filter((item) => item.kind === 'timber')).toHaveLength(2);
    expect(items().all().find((item) => item.kind === 'part')).toMatchObject({ part: 'bracket', count: 2 });
    expect(balance().held).toBeCloseTo(balance().owed, 5);
  });

  it('what there is none of is said with where it comes from, there and in the plan', () => {
    open();
    rig.clearHearth();
    choose('firepot14');
    const words = 'Firebrick is clay, sand and old brick, pressed in the mould at the dressing stone, dried for a night and burnt in the roast pit.';
    expect(rig.said.at(-1)).toContain(words);
    const need = () => built.area!.plans().find((plan) => plan.id === 'firepot14')!.needs.find(({ what }) => what === 'firebrick')!;
    expect(need().whence).toBe(words);
    // Some of it lies somewhere: it is only to be fetched.
    expect(items().add({ kind: 'heap', stuff: 'firebrick', massKg: 5, where: { at: 'floor', place: 'smithy', pose: { x: 1, y: 0, z: 12, yaw: 0 } } }, 'gift').ok).toBe(true);
    expect(need().whence).toBeUndefined();
  });

  it('a place only marked out can be walked through, waits for its wood, and can be given up', () => {
    open();
    const at = { x: 0.55, z: 0.7, yaw: Math.PI, pitch: -0.3 };
    Object.assign(rig.player, at);
    choose('barRack');
    rig.press('KeyE');
    expect(rig.said.at(-1)).toContain('Marked out');
    const [site] = workshop().sites;
    expect(site).toMatchObject({ build: 'barRack', steps: 0 });
    expect(rig.walkTo(0.55, 2.1), 'nothing stands there').toBe(true);
    rig.walkTo(0.55, 0.7);
    rig.hold('ShiftLeft');
    rig.use(`site:${site!.id}`);
    rig.hold();
    expect(workshop().sites).toHaveLength(0);
  });

  it('nobody walls themselves in, two marked places cannot close the way between them, and nothing is set on the only pick', () => {
    open();
    Object.assign(rig.player, { x: 0.55, z: 0.7, yaw: Math.PI });
    choose('barRack');
    rig.press('KeyE');
    const [site] = workshop().sites;
    for (const need of buildOf('barRack').steps[0]!.takes) bring(need, 1.8, 1.7);
    // Into the marked place itself, and to work from there.
    Object.assign(rig.player, { x: 0.55, z: 2.1, yaw: 0, pitch: -1.2 });
    rig.journey.fixtures('smithy').find((one) => one.id === `site:${site!.id}`)!.use();
    workOn(2);
    expect(rig.said.at(-1)).toBe('You are standing in its place.');
    expect(workshop().sites[0]!.steps).toBe(0);

    const pick = named('Pick');
    items().move(pick.id, floor(-0.2, -0.75 + 1.35));
    Object.assign(rig.player, { x: -0.2, z: 1.9, yaw: 0 });
    choose('oreBin');
    expect(rig.hud.setPrompt).toContain('Something stands there already');
    rig.right(true);
    rig.right(false);

    // One bin leaves a way past to the west of it and one to the east; the second may take only what is left over.
    items().move(pick.id, { at: 'holder', holder: 'rack', slot: 3 });
    const marked = () => workshop().sites.length;
    let refused = 0;
    for (let x = -1.2; x <= 0.7; x += 0.2) {
      Object.assign(rig.player, { x, z: -0.05 + 1.35 + 0.6, yaw: 0, pitch: -0.4 });
      const before = marked();
      choose('oreBin');
      const why = String(rig.hud.setPrompt);
      rig.press('KeyE');
      if (marked() === before) refused += Number(why.includes('It would block the'));
      if (rig.state().work) rig.right(true);
      rig.right(false);
    }
    expect(marked()).toBeGreaterThan(1);
    expect(refused, 'the last gap stays').toBeGreaterThan(0);
  });

  it('nothing goes where it would block the door', () => {
    open();
    Object.assign(rig.player, { x: 1.4, z: 0.6, yaw: Math.PI });
    choose('oreBin');
    expect(rig.hud.setPrompt).toContain('It would block the door');
    rig.press('KeyE');
    expect(workshop().sites).toHaveLength(0);
    rig.right(true);
    expect(rig.state().work).toBeNull();
  });

  it('a bin takes more of what is in it, and nothing else', () => {
    open();
    const { id } = place('bunker', 4.2, 4.85, 0);
    items().split(heap('charcoal')[0]!.id, { massKg: 8 }, { at: 'hands' });
    rig.use(`holder:${id}`);
    items().split(heap('charcoal').find((one) => one.where.at === 'floor')!.id, { massKg: 7 }, { at: 'hands' });
    rig.use(`holder:${id}`);
    expect(items().inHolder(id)).toMatchObject([{ stuff: 'charcoal', massKg: 15 }]);
    bring({ stuff: 'sand', kg: 5 }, 1.4, 1);
    items().move(heap('sand')[0]!.id, { at: 'hands' });
    rig.frame();
    expect(rig.journey.fixtures('smithy').find((one) => one.id === `holder:${id}`)!.prompt()).toBeNull();
  });

  it('the belt takes three small things and the basket 25 kg, by B and V', () => {
    open();
    // Not the lamp: that goes to the other hand.
    const id = bring({ thing: 'graver' }, 1.4, 1)[0]!;
    rig.use(`item:${id}`);
    rig.press('KeyB');
    expect(items().get(id)!.where).toEqual({ at: 'belt', slot: 0 });
    rig.press('KeyB');
    expect(items().inHands()?.id).toBe(id);
    rig.press('KeyB');
    bring({ thing: 'basket' }, 1.4, 1);
    rig.use(`item:${named('basket').id}`);
    expect(named('basket').where).toEqual({ at: 'back' });
    for (const kg of [15, 15]) {
      items().split(heap('cordwood')[0]!.id, { massKg: kg }, { at: 'hands' });
      rig.press('KeyV');
    }
    const inBasket = heap('cordwood').filter((one) => one.where.at === 'basket');
    expect(inBasket).toHaveLength(1);
    expect(inBasket[0]!.massKg).toBeCloseTo(25, 6);
    expect((items().inHands() as HeapItem).massKg, 'the rest stays in the hands').toBeCloseTo(5, 6);
    drop();
    rig.press('KeyV');
    expect((items().inHands() as HeapItem).massKg).toBeCloseTo(25, 6);
  });

  it('does not reach for belt or basket while other work has the hands', () => {
    open();
    const { id } = named('lamp');
    items().move(id, { at: 'belt', slot: 0 });
    rig.use('site:clearHearth');
    rig.press('KeyB');
    expect(items().get(id)!.where.at).toBe('belt');
  });
});

describe('the barrow', () => {
  const ready = () => {
    open();
    rig.walkTo(1.4, 1.9);
    rig.walkTo(1.4, 6.8);
    raise('barrow');
  };

  it('carries 80 kg from the yard, is tipped out, and stands where it was left after a reload', async () => {
    ready();
    bring({ stuff: 'bogIron', kg: 100 }, 1.8, 11.6);
    for (let i = 0; i < 4; i++) {
      items().split(heap('bogIron').find((one) => one.where.at === 'floor')!.id, { massKg: 25 }, { at: 'hands' });
      rig.use('barrow');
    }
    expect(heap('bogIron').find((one) => one.where.at === 'barrow')!.massKg).toBeCloseTo(80, 6);
    expect(items().inHands(), 'what does not fit stays in the hands').toMatchObject({ massKg: 20 });
    items().move(items().inHands()!.id, floor(2.6, 12));
    rig.use('barrow');
    expect(rig.state().work).toBe('barrow');
    // Out between the stone and the stump.
    for (const [x, z] of [[0.6, 9.5], [1.3, 9.5], [1.6, 7]] as const) expect(rig.walkTo(x, z)).toBe(true);
    const at = workshop().barrow!;
    expect(Math.hypot(at.x - rig.player.x, at.z - rig.player.z)).toBeCloseTo(1, 1);
    rig.left(true);
    rig.frame();
    rig.left(false);
    rig.press('KeyE');
    expect(rig.state().work).toBeNull();
    expect(items().all().filter((item) => item.where.at === 'barrow')).toHaveLength(0);
    const kept = workshop().barrow!;
    const saved = await rig.leaveAndSave();
    const was = structuredClone(items().all()), sites = workshop().sites;
    rig.close();
    open({ saved });
    expect(items().all()).toEqual(was);
    expect(workshop().barrow).toEqual(kept);
    expect(workshop().sites).toEqual(sites);
    expect(provides().barrow).toBe(true);
    expect(rig.state().saves).toBe(true);
  });

  it('goes round the bend into the mine in the player\'s hands, and back', () => {
    ready();
    rig.use('barrow');
    for (const [x, z] of [[0.6, 9.5], [1.3, 9.5], [1.6, 7], [8.4, 7], [12, 7.1], [13.6, 6.3], [14.3, 5.75]] as const) expect(rig.walkTo(x, z), `to ${x}`).toBe(true);
    rig.frame(3);
    expect(rig.state()).toMatchObject({ place: 'mine', work: 'barrow' });
    expect(workshop().barrow!.place).toBe('mine');
    // It cannot be pushed into the face.
    rig.walkTo(16.5, 5.2);
    expect(rig.walkTo(20, 5.2)).toBe(false);
    expect(rig.player.x).toBeLessThan(19.6);
    for (const [x, z] of [[15.6, 5.2], [13.4, 6.4]] as const) expect(rig.walkTo(x, z), `back to ${x}`).toBe(true);
    rig.frame(3);
    expect(rig.state()).toMatchObject({ place: 'smithy', work: 'barrow' });
  });
});

describe('timber and stone', () => {
  const toBank = () => {
    rig.walkTo(1.4, 1.9);
    rig.walkTo(1.4, 6.8);
    rig.walkTo(0.9, 11.6);
  };

  it.each([['ash', 0.6], ['oak', 3.9]] as const)('fells the %s with its whole crown and leaves six lengths', (wood, x) => {
    open();
    toBank();
    for (const thing of ['axe', 'woodSaw']) bring({ thing }, x, 13.2);
    const leaves = (rig.place().scene.getObjectByName('static:leaf') as Mesh).geometry;
    const before = leaves.drawRange.count;
    rig.use(`tree:${wood}`);
    workOn();
    expect(leaves.drawRange.count).toBeLessThan(before);
    expect(leaves.drawRange.count).toBeGreaterThan(0);
    expect(items().all().filter(item => item.kind === 'timber' && item.wood === wood && item.form === 'log')).toHaveLength(6);
  });

  it('a larch is felled with axe and saw, sawn on the trestles, and dries under cover', () => {
    open();
    toBank();
    expect(() => rig.use('tree:larch')).not.toThrow();
    expect(rig.said.at(-1)).toContain('wants an axe');
    for (const thing of ['axe', 'woodSaw']) bring({ thing }, -1.6, 13.2);
    const { drawRange: leaves } = (rig.place().scene.getObjectByName('static:leaf') as Mesh).geometry, seen = () => leaves.count;
    const before = seen();
    rig.use('tree:larch');
    workOn();
    expect(seen(), 'one tree fewer').toBeLessThan(before);
    const logs = () => items().all().filter((item): item is TimberItem => item.kind === 'timber' && item.form === 'log');
    expect(logs()).toHaveLength(6);
    expect(items().ledger().in.wood).toBeCloseTo(288, 0);
    rig.use('trestles');
    workOn(4);
    if (rig.state().work) rig.press('KeyE');
    const posts = items().all().filter((item): item is TimberItem => item.kind === 'timber' && item.form === 'post');
    expect(posts).toHaveLength(1);
    expect(logs()).toHaveLength(5);
    expect(balance().held).toBeCloseTo(balance().owed, 5);
    const [post] = posts, left = logs()[0]!;
    items().move(post!.id, floor(1.4, 1));
    Object.assign(rig.player, { x: 1.4, z: 1.9 });
    nights(2);
    const now = (id: number) => (items().get(id) as TimberItem).moisture01;
    expect(now(post!.id)).toBeLessThan(GREEN - 0.25);
    expect(now(left.id), 'slower in the open').toBeGreaterThan(now(post!.id) + 0.15);
    expect(items().ledger().out.air).toBeGreaterThan(1);
  });

  it('clay, sand and stone come from the stream, and lime and sand make mortar', () => {
    open();
    const lay = kgOf('sand');
    toBank();
    for (const stuff of ['clay', 'sand', 'fieldstone']) {
      rig.use(`dig:${stuff}`);
      workOn();
      expect(items().inHands()).toMatchObject({ stuff, massKg: 25 });
      items().move(items().inHands()!.id, floor(1.6, 11.6));
    }
    bring({ stuff: 'quicklime', kg: 5 }, 1.6, 11.6);
    rig.use('trough');
    workOn();
    expect(kgOf('mortar')).toBe(22);
    expect(kgOf('sand') - lay).toBe(10);
    expect(kgOf('quicklime')).toBe(0);
  });

  it('a post is stood and wedged under the roof of the drift', () => {
    open();
    rig.walkTo(1.4, 1.9);
    for (const [x, z] of [[1.4, 3.6], [8.4, 7], [12.6, 7], [15, 5.2], [18.5, 5.2]] as const) expect(rig.walkTo(x, z)).toBe(true);
    const [id] = bring({ timber: 'post', count: 1 }, 18, 5.2);
    items().move(id!, { at: 'hands' });
    const send = vi.spyOn(rig.rock, 'send');
    rig.frame(3);
    expect(rig.hud.setPrompt).toContain('stand the post');
    for (let i = 0; i < 4; i++) rig.swing(0.4);
    const set = send.mock.calls.map(([command]) => command).find((command) => command.type === 'setProp');
    expect(set).toMatchObject({ prop: { kind: 'prop', wood: 'larch', tight01: 1 } });
    expect(items().get(id!)).toBeUndefined();
  });
});

describe('the day', () => {
  it('changes the light with the clock, and never the number of lights', async () => {
    open();
    const saved = await rig.leaveAndSave();
    const seen = [6, 12, 19, 23].map((hour) => {
      rig.close();
      open({ saved: { ...saved, atH: hour, rockAtH: hour } });
      rig.frame();
      let lights = 0;
      rig.place().scene.traverse((one) => void (lights += Number((one as Light).isLight)));
      const sun = rig.place().scene.getObjectByName('sky:sun') as DirectionalLight;
      return { lights, power: sun.intensity, colour: sun.color.getHex(), side: Math.sign(sun.position.x - sun.target.position.x), shine: rig.place().scene.environmentIntensity };
    });
    const [morning, noon, dusk, night] = seen;
    expect(new Set(seen.map((one) => one.lights)).size).toBe(1);
    expect(new Set(seen.map((one) => one.colour)).size).toBe(4);
    expect(noon!.power).toBeGreaterThan(morning!.power);
    expect(morning!.power).toBeGreaterThan(dusk!.power);
    expect(dusk!.power).toBeGreaterThan(night!.power);
    expect(noon!.shine).toBeGreaterThan(night!.shine);
    expect([morning!.side, dusk!.side], 'from the east, then the west').toEqual([1, -1]);
  });
});
