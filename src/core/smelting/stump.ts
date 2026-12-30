/** The lump under the hammer (docs/04 §5): on the stump, in the coals of the hearth, and cut into bars at the end. */
import * as THREE from 'three';
import type { SmeltUnit } from '../../contracts/building';
import { BILLET } from '../../contracts/constants';
import type { BloomItem, Item, ItemId, PieceItem } from '../../contracts/item';
import { DAY } from '../../contracts/journey';
import { forge } from '../../forge';
import { swingAngle } from '../../game/hammering';
import { stumpHints } from '../../game/lessons';
import { dropWork, startWork, stepWork } from '../../game/smelting/stump';
import { bears01, cooledK, foldLump, heatLump, LUMP, lumpOf, notReady, partLump, sandLump, strikeLump, turnLump, type Lump, type WeldFault } from '../../smelt/bloom';
import { heatWord, weldHeat, weldWords } from '../../smelt/signs';
import { HEARTH } from '../../world/layout';
import { bloomLook, type BloomLook } from '../../world/smelting/bloom';
import { createWorkHammer } from '../../world/smelting/hands';
import { STUMP_TOP_M, stumpView } from '../../world/smelting/units';
import type { Activity, AreaFrame, AreaHost, Fixture } from '../areas/area';
import { newPiece } from '../workpiece';
import { at } from './bench';
import { target, type Work, type Yard } from './yard';

/** Where a lump lies in the smithy's coals. A lump with this pose is in the fire. */
const COALS = { x: HEARTH.fire.x, y: HEARTH.fire.y - 0.05, z: HEARTH.fire.z, yaw: Math.PI / 2 } as const;
/** A gap this long is a rest: the fire was banked and the lump went cold with it (hours). */
const REST_H = 0.05;
/** A lump in the coals whose heat has settled is written down this often: well within a rest's gap (hours). */
const KEPT_H = 10 * DAY.hoursPerRealS;

/** Every lump there is: how hot each is now, how it looks, and the one in the coals. */
export function createLumps(host: AreaHost, sparks: Yard['air']['sparks']) {
  const { items, clock } = host;
  const looks = new Map<number, BloomLook>();
  const inCoals = (item: Readonly<Item>): item is BloomItem => item.kind === 'bloom' && item.where.at === 'floor' && item.where.place === 'smithy'
    && item.where.pose.x === COALS.x && item.where.pose.z === COALS.z;
  /** The lump as it is now: what it went through since it was written down, in the coals or out of them. */
  const now = (item: Readonly<BloomItem>, buried = inCoals(item)): Lump => {
    const lump = lumpOf(item), gapH = clock.atH - item.atH, seconds = gapH / DAY.hoursPerRealS;
    const fire = buried && gapH <= REST_H ? host.forge.fire() : null;
    return fire?.lit ? heatLump(lump, fire.bedK, seconds, host.provides().hearth.rawAir) : { ...lump, tempK: cooledK(lump.tempK, seconds, lump.massKg) };
  };
  const nowK = (item: Readonly<BloomItem>) => now(item).tempK;
  const set = (id: number, { massKg, iron, origin, solid01, tempK, detail }: Lump) => {
    const kept = items.change(id, { massKg, iron, origin, solid01, tempK, detail, atH: clock.atH }, 'forge');
    if (!kept.ok) console.error(`The lump stays as it was: ${kept.why}`);
  };
  let owedS = 0;
  /** The one that lay in the coals a frame ago. */
  let buried: ItemId | null = null;

  const object = target(0.5, 0.24, 0.46, 0);
  object.position.set(COALS.x, COALS.y + 0.1, COALS.z);
  host.scenes.smithy.add(object);
  const coals: Fixture = {
    id: 'smelt:coals', place: 'smithy', object,
    prompt: () => (items.inHands()?.kind !== 'bloom' ? null : host.forge.fire().lit ? 'E — bury the lump in the coals' : 'The hearth is cold'),
    use() {
      const lump = items.inHands();
      if (lump?.kind !== 'bloom' || !host.forge.fire().lit) return;
      if (host.forge.live()?.location === 'hearth') return host.say('There is a bar in the coals.');
      if (items.all().some(inCoals)) return host.say('There is a lump in the coals already.');
      set(lump.id, now(lump));
      items.move(lump.id, { at: 'floor', place: 'smithy', pose: COALS });
    },
  };

  return {
    coals, now, nowK, set,
    look(item: Readonly<BloomItem>): THREE.Object3D {
      const { massKg, iron, solid01, detail } = lumpOf(item);
      const look = bloomLook({
        massKg, solid01, slagPct: iron.slag, block: solid01 >= LUMP.block01, drawn01: detail.drawn01, seam: detail.seam?.held ?? null, sanded: detail.seam?.sand ?? false, side: detail.side,
      });
      look.heat(nowK(item));
      looks.set(item.id, look);
      return look.object;
    },
    lookOf: (id: number) => looks.get(id),
    update({ dtS, active }: AreaFrame) {
      for (const [id, look] of looks) {
        const item = items.get(id);
        if (item?.kind === 'bloom') look.heat(nowK(item));
        else looks.delete(id);
      }
      if (!active) return;
      const lump = items.all().find(inCoals);
      if (buried !== null && buried !== lump?.id) {
        // Lifted out, it takes the last seconds' heat with it.
        const lifted = items.get(buried);
        if (lifted?.kind === 'bloom') set(lifted.id, now(lifted, true));
      }
      buried = lump?.id ?? null;
      owedS += dtS;
      if (owedS < 1) return;
      owedS = 0;
      if (!lump || !host.forge.fire().lit) return;
      const hot = now(lump);
      // Every change of an item is told to everyone and saved, so only what has changed is written down.
      if (Math.abs(hot.tempK - lump.tempK) > 2 || lump.massKg - hot.massKg > 0.001 || clock.atH - lump.atH > KEPT_H) set(lump.id, hot);
      const weld = hot.detail.seam ? weldWords(hot.tempK, host.forge.fire().bedK, host.provides().hearth.peakK) : null;
      if (weld && hot.tempK < LUMP.burnsK) host.say(weld, 'weld heat', 30);
      if (hot.tempK < LUMP.burnsK) return;
      sparks(COALS.x, COALS.y + 0.12, COALS.z, 14, 1650, 1);
      host.caption('Sparks hiss from the iron in the fire');
      host.say('It throws sparks: the iron is burning.', 'burning', 6);
    },
  };
}
export type Lumps = ReturnType<typeof createLumps>;

/** A new bar, as hot as the lump it was cut from. */
function bar({ iron, origin, tempK }: Lump, lengthM: number, flaw01: number, atH: number, where: PieceItem['where']): Omit<PieceItem, 'id'> {
  const all = (value: number) => new Float32Array(BILLET.stations).fill(value);
  return {
    kind: 'piece', name: 'Bar', where,
    piece: {
      ...newPiece(iron.c > 0.5 ? 'highCarbon' : 'mild'), shape: forge.createStock({ lengthM, widthM: LUMP.thickM, thicknessM: LUMP.thickM }),
      composition: { ...iron }, origin: { ...origin },
    },
    // A weld that never took is a crack along the bar, and the forge knows what to do with cracks.
    rest: { atH, bar: { surfaceK: all(tempK), coreK: all(tempK), scale01: all(0.8), workHardening: all(0), crack: all(0.6 * flaw01), burn: all(0) } },
    record: { blows: 0, heats: 0, hottestK: tempK, quenches: [], dressings: 0, uses: {} },
  };
}

const SPRANG: Readonly<Record<WeldFault, string>> = {
  dirty: 'The faces were not clean.', cold: 'It was not hot enough to weld.', light: 'The blows were too light to close it.',
  inward: 'Struck from the ends inward, it had its slag shut in.', burnt: 'The iron was burning, and burnt faces do not hold.',
};

export function stumpWork({ host, bench, air, sound }: Yard, unit: SmeltUnit, view: ReturnType<typeof stumpView>, lumps: Lumps): Work {
  const { items, input } = host;
  const hammer = createWorkHammer(host.scenes[unit.place]);
  let hands = startWork(LUMP.zones);
  const onStump = (): Readonly<BloomItem> | undefined => items.all().find((item): item is BloomItem => item.kind === 'bloom' && item.where.at === 'floor'
    && item.where.place === unit.place && Math.hypot(item.where.pose.x - unit.pose.x, item.where.pose.z - unit.pose.z) < 0.05);
  /** Over the part the hammer is aimed at. */
  const spot = new THREE.Vector3();
  const over = (item: Readonly<BloomItem>) => {
    const look = lumps.lookOf(item.id);
    const along = ((hands.zone - (LUMP.zones - 1) / 2) / LUMP.zones) * (look?.lengthM ?? 0.2);
    const { x, y, z } = at(unit, along, STUMP_TOP_M + (look?.heightM ?? 0.1), 0);
    return spot.set(x, y, z);
  };

  const strike = (item: Readonly<BloomItem>, energy01: number) => {
    const before = lumps.now(item);
    const { lump, slagKg, knocked, weld, fault } = strikeLump(before, { energy01, zone: hands.zone });
    lumps.set(item.id, lump);
    const { x, y, z } = over(item), wants = weldHeat(host.provides().hearth.peakK);
    // Slag flies as bright drops, scale as a few sparks.
    air.sparks(x, y, z, Math.min(40, Math.round(4 * energy01 + 500 * slagKg)), before.tempK, 0.6 + energy01);
    sound()?.lump(before.solid01, energy01, before.tempK);
    if (knocked) {
      bench.put(unit.place, at(unit, 0.75, 0, 0.35), 'scrap', knocked.massKg, { iron: knocked.iron });
      host.happen({ type: 'bloomBroke', hard: energy01 > bears01(before) });
      sound()?.split(0.7);
      host.say('A piece flies off. So loose a lump takes only light blows.');
    } else if (weld) {
      sound()?.weld(weld === 'took');
      host.happen({ type: 'folded', took: weld === 'took', folds: lump.origin.folds ?? 0 });
      host.say(fault ? `The fold springs open again. ${SPRANG[fault]}${fault === 'cold' ? ` ${wants}` : ''}`
        : lump.detail.flaw01 > 0.1 ? 'It holds, but a dark line runs along the edge.' : 'It is one piece. No line shows.');
    } else if (before.detail.seam && before.tempK < LUMP.weldFromK) host.say(`It only thuds. The faces slide on each other: it is not hot enough to weld. ${wants}`, 'cold weld', 6);
    else if (before.solid01 < LUMP.block01 && before.tempK < LUMP.worksK) host.say('It is too cold to close. The blows only crack it.', 'too cold', 8);
    else if (before.solid01 < LUMP.block01 && before.tempK < LUMP.slagRunsK - 50) host.say('No more slag runs. It has gone stiff inside, and the blows shut it in.', 'stiff', 8);
    else if (before.solid01 < LUMP.block01 && before.detail.run >= 5) host.say('It only spreads. Turn it.', 'turn', 5);
    else if (before.solid01 < LUMP.block01 && lump.solid01 >= LUMP.block01) host.say('It rings now: a block, and solid. Beat it out long.');
    else if (before.detail.drawn01 < 1 && lump.detail.drawn01 === 1) host.say('Long enough to fold, or to cut into bars.');
  };
  const cut = (item: Readonly<BloomItem>) => {
    const lump = lumps.now(item), why = notReady(lump, 'part');
    if (why) return host.say(why);
    const { barsM, scrapKg, flaw01 } = partLump(lump);
    items.remove(item.id, 'forge');
    barsM.forEach((lengthM, i) => {
      const { x, y, z } = at(unit, 0.15 * (i % 2), 0, 0.5 + 0.12 * i);
      const made = items.add(bar(lump, lengthM, flaw01, host.clock.atH, { at: 'floor', place: unit.place, pose: { x, y: y, z, yaw: unit.pose.yaw } }), 'forge');
      if (!made.ok) console.error(`A bar was lost: ${made.why}`);
    });
    bench.put(unit.place, at(unit, 0.75, 0, 0.35), 'scrap', scrapKg, { iron: { ...lump.iron } });
    sound()?.lump(1, 0.8, lump.tempK);
    host.say(barsM.length === 0 ? 'There is not enough here for a bar.' : barsM.length === 1 ? 'One bar, for the anvil.' : `${['Two', 'Three', 'Four', 'Five', 'Six'][barsM.length - 2] ?? 'Many'} bars, for the anvil.`);
    host.end();
  };
  const sand = (item: Readonly<BloomItem>) => {
    const lump = lumps.now(item);
    if (!lump.detail.seam) return host.say('There is no fold to sand.');
    if (bench.kg(unit, 'sand') < LUMP.sandKg) return host.say('There is no sand beside the stump.');
    bench.take(unit, 'sand', LUMP.sandKg);
    sound()?.hiss();
    const sanded = sandLump(lump);
    if (sanded === lump) return host.say('The sand only lies on it. It must be orange to melt it.');
    lumps.set(item.id, sanded);
  };

  const eye = at(unit, 0.1, 1.28, 0.62), aim = at(unit, 0, STUMP_TOP_M + 0.06, 0);
  const work: Activity = {
    id: 'stump', posesHands: true,
    view: { position: new THREE.Vector3(eye.x, eye.y, eye.z), target: new THREE.Vector3(aim.x, aim.y, aim.z) },
    rooted: () => true,
    begin: () => void (hands = startWork(LUMP.zones)),
    end() {
      hands = dropWork(hands);
      hammer.hide();
    },
    release: () => void (hands = dropWork(hands)),
    step({ dtS }) {
      const item = onStump();
      if (!item) return host.end();
      if (input.pressed('KeyE')) {
        const lifted = items.move(item.id, { at: 'hands' });
        if (!lifted.ok) host.say(lifted.why);
        return host.end();
      }
      const shift = Number(input.pressed('KeyD')) - Number(input.pressed('KeyA')) + input.wheelDelta();
      const next = stepWork(hands, { dtS, strike: input.leftPressed(), held: input.leftHeld(), shift }, LUMP.zones);
      hands = next.hands;
      if (next.blow01 !== null) return strike(item, next.blow01);
      if (input.rightPressed() && !lumpOf(item).detail.seam) lumps.set(item.id, turnLump(lumps.now(item)));
      if (input.pressed('KeyF')) {
        const lump = lumps.now(item), why = notReady(lump, 'fold');
        if (why) return host.say(why);
        lumps.set(item.id, foldLump(lump));
        sound()?.lump(1, 0.6, lump.tempK);
      }
      if (input.pressed('KeyR')) sand(item);
      if (input.pressed('KeyG')) cut(item);
    },
    pose() {
      const item = onStump();
      if (item) hammer.show(over(item), swingAngle(hands.hammer), unit.pose.yaw + Math.PI);
    },
    hud() {
      const item = onStump();
      const charge01 = hands.hammer.phase === 'windup' ? hands.hammer.charge01 : null;
      if (!item) return { prompt: null, reticle: 'hidden', charge01 };
      const { solid01, tempK, detail } = lumps.now(item);
      const looks = detail.seam ? (tempK >= LUMP.weldK ? 'wet and slick' : detail.seam.sand ? 'sand glazes the seam' : 'folded, the faces scaling')
        : solid01 < 0.65 ? 'a loose sponge' : solid01 < LUMP.block01 ? 'closing' : detail.drawn01 < 1 ? 'a solid block' : 'a long flat';
      const is = detail.seam ? 'folded' : solid01 < LUMP.block01 ? 'sponge' : detail.drawn01 >= 1 ? 'flat' : 'block';
      const heat = heatWord(tempK);
      return { prompt: stumpHints(`${heat[0]!.toUpperCase()}${heat.slice(1)}, ${looks}`, is), reticle: 'hidden', charge01 };
    },
  };

  return {
    fixtures: [{
      // Wider than the lump, so that working it comes before picking it up.
      id: `smelt:${unit.id}`, place: unit.place, object: (() => {
        const object = target(0.66, STUMP_TOP_M + 0.3, 0.66);
        view.group.add(object);
        return object;
      })(),
      prompt() {
        const item = items.inHands();
        if (item?.kind === 'bloom') return onStump() ? null : 'E — lay the lump on the stump';
        return !item && onStump() ? 'E — work the lump' : null;
      },
      use() {
        const item = items.inHands();
        if (item?.kind === 'bloom') {
          const { x, y, z, yaw } = unit.pose;
          const laid = items.move(item.id, { at: 'floor', place: unit.place, pose: { x, y: y + STUMP_TOP_M, z, yaw } });
          if (!laid.ok) return host.say(laid.why);
        }
        host.begin(work);
      },
    }],
    update() {},
  };
}
