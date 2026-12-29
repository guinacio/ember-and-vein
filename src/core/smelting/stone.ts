/** Work at the flat stone and in the stream (docs/04 §3): breaking, sorting and washing ore, and pressing bricks. */
import * as THREE from 'three';
import type { SmeltUnit } from '../../contracts/building';
import type { HeapItem } from '../../contracts/item';
import { SITE } from '../../contracts/site';
import { STUFF } from '../../contracts/stuff';
import { lowerHammer, newHammer, release, startWindUp, stepHammer, swingAngle } from '../../game/hammering';
import { crack, layOut, runsClear, startWash, stepWash, sweepBack, throwOut, unbroken01, washed, type Spread } from '../../game/smelting/dressing';
import { ROAST } from '../../smelt/roast';
import { createStonePieces, createWorkHammer } from '../../world/smelting/hands';
import { STONE_TOP_M, stoneView } from '../../world/smelting/units';
import type { Activity, Fixture } from '../areas/area';
import { at } from './bench';
import { target, type Work, type Yard } from './yard';

const name = (stuff: string) => STUFF[stuff]!.name.toLowerCase();
/** Lumps left in a heap that are not worth the stone. */
const BROKEN = 0.03;

export function stoneWork(yard: Yard, unit: SmeltUnit, view: ReturnType<typeof stoneView>): Work {
  const { host, bench, sound } = yard;
  const { input, items, camera } = host;
  const pieces = createStonePieces(view.group, STONE_TOP_M);
  const hammer = createWorkHammer(host.scenes[unit.place]);
  const raycaster = new THREE.Raycaster(), centre = new THREE.Vector2();
  let swing = newHammer(1);
  let work: { pile: number; spread: Spread; laidKg: number } | null = null;
  let aimed: { id: number; at: THREE.Vector3 } | null = null;

  const pile = () => (work ? (items.get(work.pile) as Readonly<HeapItem> | undefined) : undefined);
  const lay = (): boolean => {
    const heap = pile();
    if (!work || !heap?.ore || unbroken01(heap.ore) < BROKEN) return false;
    work.spread = layOut(heap.massKg, heap.ore);
    work.laidKg = work.spread.pieces.reduce((kg, one) => kg + one.massKg, 0);
    pieces.show(work.spread.pieces, heap.stuff);
    return true;
  };
  /** What is on the stone goes back on the heap; what was thrown out lies behind it as rubble. */
  const sweep = () => {
    const heap = pile();
    if (!work || !heap?.ore || work.laidKg === 0) return;
    const next = sweepBack(heap.massKg, heap.ore, work.laidKg, work.spread);
    // All of it thrown out leaves no heap, and rounding leaves a crumb.
    const none = next.massKg < 0.001;
    const swept = none ? items.remove(heap.id, 'furnace') : items.change(heap.id, next, 'furnace');
    if (swept.ok) bench.put(unit.place, at(unit, 0.9, 0, -0.5), 'rubble', heap.massKg - (none ? 0 : next.massKg));
    work.laidKg = 0;
    pieces.group.clear();
  };
  const aim = () => {
    raycaster.setFromCamera(centre, camera);
    raycaster.far = 2.2;
    const hit = raycaster.intersectObject(pieces.group, true)[0];
    aimed = hit ? { id: hit.object.userData.piece as number, at: hit.point } : null;
  };
  const dress: Activity = {
    id: 'dress', view: null, posesHands: true, rooted: () => true,
    begin() {
      swing = newHammer(1);
      lay();
    },
    end() {
      sweep();
      work = null;
      aimed = null;
      pieces.group.clear();
      hammer.hide();
    },
    release: () => void (swing = lowerHammer(swing)),
    step({ dtS }) {
      const heap = pile();
      if (!work || !heap || input.pressed('KeyE')) return host.end();
      if (input.leftPressed()) swing = startWindUp(swing);
      if (!input.leftHeld()) swing = release(swing);
      const { state, impact } = stepHammer(swing, dtS);
      swing = state;
      const hit = aimed && work.spread.pieces.find((one) => one.id === aimed!.id);
      if (impact) {
        sound()?.stone(impact.energy01, hit?.is !== 'lump');
        if (hit) {
          work.spread = crack(work.spread, hit.id, impact.energy01);
          if (work.spread.pieces.some((one) => one.is === 'brass')) host.say('Some bits shine like brass. Struck, they smell of brimstone.', 'brass', 120);
          if (hit.is === 'ore') host.say('It was small enough. Now it is dust.', 'dust', 10);
          pieces.show(work.spread.pieces, heap.stuff);
        }
      }
      if (input.rightPressed() && hit) {
        // Picked off the stone by hand, a lump is as easily thrown out as a pebble.
        const { spread, gone } = throwOut(work.spread, hit.id);
        work.spread = spread;
        if (gone?.is === 'ore' || gone?.is === 'lump') host.say('That was good heavy ore.', 'ore', 6);
        sound()?.scoop(true);
        pieces.show(work.spread.pieces, heap.stuff);
      }
      if (!input.pressed('KeyF')) return;
      if (work.spread.pieces.some((one) => one.is === 'lump')) return host.say('There are lumps on the stone still.');
      sweep();
      if (lay()) return;
      host.say(pile() ? 'It is all broken small.' : 'You have thrown it all out.');
      host.end();
    },
    pose() {
      aim();
      if (aimed) hammer.show(aimed.at, swingAngle(swing), host.player.yaw);
      else hammer.hide();
    },
    hud() {
      const on = work?.spread.pieces.find((one) => one.id === aimed?.id);
      const what = on && { lump: 'A lump of ore', ore: 'Good ore, walnut size', pale: 'Pale stone, light in the hand', brass: 'Brassy and glittering', dust: 'Dust' }[on.is];
      return {
        prompt: [what, 'LMB break', 'RMB throw out', work?.spread.pieces.some((one) => one.is === 'lump') ? null : 'F sweep up and lay out more', 'E leave it'].filter(Boolean).join('   ·   '),
        reticle: aimed ? 'active' : 'idle', charge01: swing.phase === 'windup' ? swing.charge01 : null,
      };
    },
  };
  /** The heap to be broken: in the hands, or beside the stone. */
  const raw = () => bench.heaps(unit, (heap) => heap.ore !== undefined && unbroken01(heap.ore) >= BROKEN)[0];
  const breaking: Fixture = {
    id: `smelt:${unit.id}`, place: unit.place, object: view.target,
    prompt() {
      const held = items.inHands();
      if (held?.kind === 'heap') return raw()?.id === held.id ? `E — break and sort the ${name(held.stuff)}` : `E — set the ${name(held.stuff)} down by the stone`;
      return held || !raw() ? null : `E — break and sort the ${name(raw()!.stuff)}`;
    },
    use() {
      const held = items.inHands();
      if (held?.kind === 'heap') bench.setBeside(unit, held, held.ore ? at(unit, -0.95, 0, 0.1) : at(unit, held.stuff === 'sand' ? 1.5 : held.stuff === 'clay' ? 0.8 : -1.2, 0, held.stuff === 'oldBrick' ? 1.1 : 0.7));
      const heap = raw();
      if (!heap || (held && !(held.kind === 'heap' && held.ore))) return;
      work = { pile: heap.id, spread: layOut(0, heap.ore!), laidKg: 0 };
      if (!host.begin(dress)) work = null;
    },
  };

  return {
    fixtures: [breaking, pressing(yard, unit)],
    update() {},
    debugState: () => ({ stone: work?.spread.pieces.map(({ id, is }) => ({ id, is })) ?? [] }),
  };
}

/** For one brick (kg), from what lies beside the stone, and how long it takes to press (s). */
const BRICK: Readonly<Record<string, number>> = { clay: 1.6, sand: 0.5, oldBrick: 1.1 };
const BRICK_KG = Object.values(BRICK).reduce((a, b) => a + b, 0);
const BRICK_S = 1.4;
/** At the stone's right end. Hold the button, and one brick after another is pressed while there is stuff for it. */
function pressing({ host, bench, sound }: Yard, unit: SmeltUnit): Fixture {
  const { x, y, z } = at(unit, 0.36, STONE_TOP_M - 0.1, 0);
  // A little prouder than the stone's own, so that this end of it is for bricks.
  const object = target(0.34, 0.24, 0.74);
  object.position.add(new THREE.Vector3(x, y, z));
  object.rotation.y = unit.pose.yaw;
  host.scenes[unit.place].add(object);
  const enough = () => Object.entries(BRICK).every(([stuff, kg]) => bench.kg(unit, stuff) >= kg);
  const mould = () => bench.has(unit, 'brickMould');
  let doneS = 0;
  const work: Activity = {
    id: 'bricks', view: null, rooted: () => true,
    begin: () => void (doneS = 0),
    end() {},
    release: () => void (doneS = 0),
    step({ dtS }) {
      if (host.input.pressed('KeyE')) return host.end();
      if (!enough()) {
        host.say('There is not enough beside the stone for another.');
        return host.end();
      }
      doneS = host.input.leftHeld() ? doneS + dtS : 0;
      if (doneS < BRICK_S) return;
      doneS = 0;
      for (const [stuff, need] of Object.entries(BRICK)) bench.take(unit, stuff, need);
      bench.put(unit.place, at(unit, 1.35, 0, -0.6), 'rawBrick', BRICK_KG, { dryAtH: host.clock.atH + ROAST.brickDriesH });
      sound()?.pat();
    },
    pose() {},
    hud: () => ({ prompt: 'hold LMB press bricks in the mould   ·   E leave it', reticle: 'idle', charge01: doneS > 0 ? doneS / BRICK_S : null }),
  };
  return {
    id: `smelt:${unit.id}:bricks`, place: unit.place, object,
    prompt() {
      const held = host.items.inHands();
      if ((held && held.kind !== 'thing') || !enough()) return null;
      return mould() ? 'E — press bricks in the mould' : 'There is clay for bricks here, but no mould to press them in';
    },
    use: () => void (mould() && enough() && host.begin(work)),
  };
}

/** Anywhere along the stream, with ore in the hands and the basket on the back. */
export function washing({ host, sound, air }: Yard): Fixture {
  const { items, input } = host;
  const { minX, maxX, minZ, maxZ } = SITE.stream;
  const object = target(maxX - minX, 0.1, maxZ - minZ, 0);
  object.position.set((minX + maxX) / 2, 0, (minZ + maxZ) / 2);
  host.scenes.smithy.add(object);
  let wash = startWash;
  const inHands = (): Readonly<HeapItem & { ore: NonNullable<HeapItem['ore']> }> | null => {
    const item = items.inHands();
    return item?.kind === 'heap' && item.ore ? (item as HeapItem & { ore: NonNullable<HeapItem['ore']> }) : null;
  };
  const work: Activity = {
    id: 'wash', view: null, rooted: () => true,
    begin: () => void (wash = startWash),
    end() {
      const heap = inHands();
      sound()?.wash(0);
      const clear = runsClear(wash);
      if (heap && (clear || wash.lost01 > 0)) items.change(heap.id, washed(heap.massKg, heap.ore, wash), 'lost');
      if (heap && !clear && wash.clean01 > 0.01) host.say('Lifted out too soon: the clay is still in it.');
      wash = startWash;
    },
    release() {
      wash = { ...wash, speed01: 0 };
      sound()?.wash(0);
    },
    step({ dtS }) {
      const heap = inHands();
      if (!heap || input.pressed('KeyE')) return host.end();
      wash = stepWash(wash, input.leftHeld(), dtS, heap.ore.size01);
      sound()?.wash(wash.speed01);
      const { x, y, z, yaw } = host.player;
      if (wash.speed01 > 0.3 && wash.clean01 < 0.85) air.smoke('brown', x - Math.sin(yaw) * 0.7, y + 0.05, z - Math.cos(yaw) * 0.7, 2 * (1 - wash.clean01), dtS, 0.15);
      if (wash.speed01 > 0.8) host.say('Ore rattles over the rim. Slower.', 'rattle', 5);
    },
    pose() {},
    hud: () => ({
      prompt: `The water runs ${runsClear(wash) ? 'clear' : wash.clean01 > 0.45 ? 'cloudy' : 'brown'}   ·   LMB swirl, not too hard   ·   E lift it out`,
      reticle: 'hidden', charge01: wash.speed01,
    }),
  };
  const basket = () => items.all().some((item) => item.kind === 'thing' && item.thing === 'basket' && item.where.at === 'back');
  return {
    id: 'smelt:stream', place: 'smithy', object,
    prompt() {
      const heap = inHands();
      if (!heap || heap.ore.washed) return null;
      if (unbroken01(heap.ore) >= BROKEN) return 'The clay sits between the lumps and in them. Break it small before you wash it';
      return basket() ? `E — wash the ${name(heap.stuff)} in the stream` : 'Washing ore wants a basket';
    },
    use() {
      const heap = inHands();
      if (heap && unbroken01(heap.ore) < BROKEN && basket()) host.begin(work);
    },
  };
}
