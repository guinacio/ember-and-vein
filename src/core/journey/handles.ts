/** The block (docs/05 §6): a head gets its handle here, and the first of a set gets its fellows. */
import * as THREE from 'three';
import type { HeapItem, Item, PieceItem, TimberItem } from '../../contracts/item';
import type { Handle } from '../../contracts/tool';
import type { Workpiece } from '../../contracts/workpiece';
import { cooled, HANDS_BEAR_K, hottestK } from '../../game/items/cooling';
import { whereabouts } from '../../game/items/whereabouts';
import { BLADES } from '../../game/tools/edge';
import { CHARS_K, feel, fitted, handleWood, isGreen, startFitting, stroke, tryOn, wedged, type Fitting, type Wood } from '../../game/tools/handle';
import { BLOCK, type JourneyProps } from '../../world/journey';
import type { Activity, AreaHost, Fixture } from '../areas/area';
import { createSets, isFirst } from './sets';
import { play } from './sounds';
import { strokeActivity } from './strokes';
import type { Tools } from './tools';

/** Wood is at hand when it lies this near the block (m). */
const NEAR_M = 3.5;
/** A stick split from the woodpile, when there is nothing better. */
const STICK = { kg: 1.2, wood: { wood: 'larch', moisture01: 0.2, shaped: false } satisfies Wood } as const;
const CHARS = 'It would char the wood   ·   Shift + E at the tub cools all of it, or lay it down a while';
/** A handle that has some play is worth a new wedge. */
const PLAY = 0.15;

/** Along the block's top: where a handle waits for its head, and lies while the head is driven on. */
export const HANDLE_LIES = { x: BLOCK.x + 0.03, y: BLOCK.topY, z: BLOCK.z, yaw: Math.PI / 2 } as const;
/** A bare head cold enough for its handle is carried about this long before a word is said, and so long until the next (s). */
const TELL_AFTER_S = 4, TELL_EVERY_S = 45;
/** Nearer to the block than this (m) the prompt there says it. */
const AT_BLOCK_M = 1.8;

/** The handle a piece wants; null for one that wants none. A hinge or a crank has an eye too, but it goes on a pin. */
const handleKind = (item: Readonly<PieceItem>): Handle['kind'] | null =>
  isFirst(item) ? null : item.name === 'Pick' || item.piece.eyes?.some((eye) => eye.depth01 >= 1 && eye.lengthM >= 0.02) ? 'eye'
    : BLADES.includes(item.name ?? '') ? 'tang' : null;

/** The handle an item had, by itself. */
export const asTimber = ({ wood, moisture01 }: Handle): Omit<TimberItem, 'id' | 'where'> =>
  ({ kind: 'timber', wood, form: 'handle', lengthM: 0.8, widthM: 0.032, thicknessM: 0.026, moisture01 });

/** The piece the player has with them, as it is now: in the hands, or in the tongs. */
interface Carried {
  piece: Readonly<PieceItem>;
  inTongs: boolean;
  hottestK: number;
}
function carriedBy({ items, forge, clock }: AreaHost): Carried | null {
  const inHands = items.inHands();
  if (inHands) return inHands.kind === 'piece' ? { piece: inHands, inTongs: false, hottestK: hottestK(cooled(inHands.rest, clock.atH)) } : null;
  const live = forge.live(), item = live?.location === 'held' ? items.get(live.id) : null;
  return item?.kind === 'piece' ? { piece: { ...item, piece: live!.piece as Workpiece }, inTongs: true, hottestK: live!.hottestK } : null;
}

type LooseHandle = Readonly<TimberItem>;
const isHandle = (item: Readonly<Item>): item is LooseHandle => item.kind === 'timber' && item.form === 'handle';
const onBlock = ({ where }: LooseHandle): boolean => where.at === 'floor' && where.pose.x === HANDLE_LIES.x && where.pose.y === HANDLE_LIES.y;
/** A handle that lies somewhere, best the one on the block, and where that is: "lies in the yard". */
function looseHandle({ items, holder }: AreaHost): { onBlock: boolean; where: string } | null {
  const loose = items.all().filter(isHandle);
  if (loose.some(onBlock)) return { onBlock: true, where: 'lies on the chopping block' };
  for (const one of loose) {
    const where = whereabouts(one, holder);
    if (where) return { onBlock: false, where };
  }
  return null;
}

/** A pick's head carried about: it is no tool, and whoever has it hears where it gets its handle. */
export function bareHead(host: AreaHost): { with(): Activity | null } {
  let waitS = TELL_AFTER_S, told: number | null = null;
  const carried = () => {
    const now = carriedBy(host);
    return now?.piece.name === 'Pick' && !now.piece.handle ? now : null;
  };
  const tell = () => {
    const handle = looseHandle(host);
    host.say(!handle ? 'It is no tool without a handle. Handles are made at the chopping block, under the smithy\'s window.'
      : handle.onBlock ? 'It wants its handle again, which lies on the chopping block, under the smithy\'s window.'
        : `It wants its handle again, which ${handle.where}. They go together at the chopping block, under the smithy's window.`);
    waitS = TELL_EVERY_S;
  };
  const activity: Activity = {
    id: 'bareHead', view: null,
    rooted: () => false,
    begin() {},
    end() {},
    release() {},
    step({ dtS }) {
      const now = carried();
      // One that was never struck wants the fire first, and is told so (`firstFire`).
      if (!now || now.hottestK > CHARS_K || now.piece.record.blows === 0) return;
      if (told !== now.piece.id) [told, waitS] = [now.piece.id, TELL_AFTER_S];
      if (Math.hypot(host.player.x - BLOCK.x, host.player.z - BLOCK.z) < AT_BLOCK_M) return;
      // Swung as if it were whole.
      if ((waitS -= dtS) <= 0 || (!now.inTongs && host.input.leftPressed())) tell();
    },
    pose() {},
    hud: () => ({ prompt: null, reticle: 'idle', charge01: null }),
  };
  return { with: () => (carried() ? activity : null) };
}

/** `named`: a piece that has just left the forge gets its name. */
export function handleBlock(host: AreaHost, props: JourneyProps, tools: Tools, named: () => void): Fixture {
  const { items } = host;
  const sets = createSets(host);
  /** On the floor, or on a rack or in a bin that stands there. */
  const near = ({ where }: Readonly<Item>): boolean => {
    const holder = where.at === 'holder' ? host.holder(where.holder) : undefined;
    const lies = where.at === 'floor' ? { place: where.place, ...where.pose } : where.at === 'holder' && holder ? { place: holder.place, ...holder.slots[where.slot]! } : null;
    return lies?.place === 'smithy' && Math.hypot(lies.x - BLOCK.x, lies.z - BLOCK.z) < NEAR_M;
  };
  /** The best wood at hand: an old handle, then dry ash, then what there is. */
  const findWood = (): { item: Readonly<TimberItem | HeapItem>; wood: Wood } | null => {
    let best: { item: Readonly<TimberItem | HeapItem>; wood: Wood; worth: number } | null = null;
    for (const item of items.all()) {
      if (!near(item)) continue;
      const wood = item.kind === 'timber' ? handleWood(item) : item.kind === 'heap' && item.stuff === 'cordwood' && item.massKg >= STICK.kg ? STICK.wood : null;
      if (!wood) continue;
      const worth = (item.kind === 'timber' ? 1 : 0) + (wood.wood === 'ash' ? 2 : 0) + (isGreen(wood.moisture01) ? 0 : 2) + (wood.shaped ? 1 : 0);
      if (!best || worth > best.worth) best = { item: item as TimberItem | HeapItem, wood, worth };
    }
    return best;
  };
  const held = (): Readonly<PieceItem> | null => {
    const item = items.inHands();
    return item?.kind === 'piece' ? item : null;
  };

  /** The hands hold a handle, and none waits on the block yet. */
  const mayLay = (): boolean => {
    const item = items.inHands();
    return !!item && isHandle(item) && !items.all().some((one) => isHandle(one) && onBlock(one));
  };

  /** The head, by what it is called. */
  const the = ({ name = 'Bar' }: Readonly<PieceItem>) => (name === 'Bar' ? 'head' : name.toLowerCase());

  const fit = (kind: Handle['kind'], first: Wood): Activity => {
    let state: Fitting = startFitting(kind, first);
    const say = (text: string) => host.say(text);
    const finish = () => {
      const piece = held();
      const found = findWood();
      if (!piece || !found) return;
      const { item } = found;
      const spent = item.kind === 'heap' && item.massKg > STICK.kg + 0.01 ? items.change(item.id, { massKg: item.massKg - STICK.kg }, 'build') : items.remove(item.id, 'build');
      if (!spent.ok) return say(spent.why);
      const handle = fitted(state);
      const done = items.change(piece.id, { handle });
      if (!done.ok) return say(done.why);
      host.happen({ type: 'handled', item: piece.id, wood: handle.wood, green: isGreen(handle.moisture01) });
      say(handle.loose01 > PLAY ? 'It holds. There is some play in it.' : 'It holds. The head does not move.');
    };
    return strokeActivity(host, {
      id: 'handle', view: props.blockCamera,
      prompt: () => ({
        split: 'Hold left mouse, then let go — split it along the grain',
        shave: {
          tight: 'It is too tight   ·   hold left mouse, then let go — shave   ·   E — leave it',
          right: 'It is right   ·   hold left mouse, then let go — shave   ·   E — drive the head on',
          loose: 'It is loose   ·   hold left mouse, then let go — shave   ·   E — drive the head on',
        }[feel(state)],
        warm: 'Hold left mouse, then let go — lay the warm tang in the hole',
        drive: kind === 'eye' ? 'Hold left mouse, then let go — drive the head on and wedge it' : 'Hold left mouse, then let go — drive the tang home',
        done: '',
      }[state.step] + (state.step === 'shave' ? '' : '   ·   E — leave it')),
      stroke(power01) {
        const was = state;
        state = stroke(state, power01);
        play(host.audio(), was.step === 'shave' ? 'shave' : was.step === 'warm' ? 'cut' : 'thud');
        if (was.step === 'shave' && feel(was) === 'tight' && feel(state) !== 'tight') say(feel(state) === 'right' ? 'It fills the hole.' : 'That took a little too much.');
        if (state.step !== 'done') return;
        finish();
        host.end();
      },
      use() {
        if (state.step !== 'shave' || feel(state) === 'tight') return host.end();
        state = tryOn(state);
      },
      pose(look, windup01) {
        // An old handle lies there itself.
        props.stick(first.shaped ? null : state.size);
        if (!look) return;
        const { x, y, z } = props.blockTop;
        const scene = host.scenes.smithy;
        if (look.parent !== scene) scene.add(look);
        look.visible = true;
        look.position.set(x + 0.04, y + 0.05 + 0.12 * windup01, z + (state.step === 'drive' ? 0.3 - 0.06 * state.driven01 : 0.42));
        look.quaternion.setFromEuler(new THREE.Euler(0, 0, 0));
      },
      ended: () => props.stick(null),
    });
  };

  return {
    id: 'block', place: 'smithy', object: props.block,
    prompt() {
      if (mayLay()) return 'E — lay the handle on the block';
      const now = carriedBy(host);
      if (!now) return null;
      const { piece, inTongs, hottestK } = now;
      if (piece.handle) return piece.handle.loose01 >= PLAY && !inTongs ? 'E — wedge the head tight' : null;
      if (!handleKind(piece)) {
        if (!inTongs) return sets.prompt(piece);
        return !isFirst(piece) ? null : hottestK > HANDS_BEAR_K ? 'It is too warm for this yet   ·   let it cool' : 'E — take it in the hand';
      }
      if (hottestK > CHARS_K) return CHARS;
      const found = findWood(), handle = found ? null : looseHandle(host);
      return handle ? `It wants its handle   ·   it ${handle.where}`
        : !found ? 'It wants a handle   ·   lay ash or cordwood by the block'
        : found.wood.shaped ? `E — put the ${the(piece)} on its handle` : `E — make a handle for the ${the(piece)}`;
    },
    use() {
      if (mayLay()) return void items.move(items.inHands()!.id, { at: 'floor', place: 'smithy', pose: HANDLE_LIES });
      const now = carriedBy(host);
      if (!now) return;
      const wants = handleKind(now.piece);
      if (now.hottestK > CHARS_K && !now.piece.handle && wants) return host.say(CHARS);
      if (now.inTongs) {
        // This is work for the hands.
        if (!wants && (now.hottestK > HANDS_BEAR_K || !isFirst(now.piece))) return;
        const put = host.forge.putAway({ at: 'hands' });
        if (!put.ok) return host.say(put.why);
        named();
        // What comes of a set is seen before it is made.
        if (!wants) return;
      }
      const piece = held()!;
      if (piece.handle) {
        const handle = wedged(piece.handle);
        items.change(piece.id, { handle });
        play(host.audio(), 'thud');
        return host.say(isGreen(handle.moisture01) ? 'Tighter. The wood has shrunk, and will again.' : 'Tight.');
      }
      const kind = handleKind(piece);
      if (!kind) {
        // A set copies its first as it is now, with the last blows it struck.
        tools.settle(piece.id);
        return sets.make(held()!);
      }
      const found = findWood();
      if (!found) return host.say('There is no wood by the block to make a handle of.');
      if (found.wood.shaped) items.move(found.item.id, { at: 'floor', place: 'smithy', pose: HANDLE_LIES });
      host.begin(fit(kind, found.wood));
    },
  };
}
