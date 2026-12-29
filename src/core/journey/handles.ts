/** The block (docs/05 §6): a head gets its handle here, and the first of a set gets its fellows. */
import * as THREE from 'three';
import type { HeapItem, Item, PieceItem, TimberItem } from '../../contracts/item';
import type { Handle } from '../../contracts/tool';
import { cooled, hottestK } from '../../game/items/cooling';
import { BLADES } from '../../game/tools/edge';
import { feel, fitted, handleWood, isGreen, startFitting, stroke, tryOn, wedged, type Fitting, type Wood } from '../../game/tools/handle';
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
/** Hotter than this (K), a head chars its handle. */
const TOO_HOT_K = 330;
/** A handle that has some play is worth a new wedge. */
const PLAY = 0.15;

/** The handle a piece wants; null for one that wants none. A hinge or a crank has an eye too, but it goes on a pin. */
const handleKind = (item: Readonly<PieceItem>): Handle['kind'] | null =>
  isFirst(item) ? null : item.name === 'Pick' || item.piece.eyes?.some((eye) => eye.depth01 >= 1 && eye.lengthM >= 0.02) ? 'eye'
    : BLADES.includes(item.name ?? '') ? 'tang' : null;

/** The handle an item had, as a stick of wood by itself. */
export const asPole = ({ wood, moisture01 }: Handle): Omit<TimberItem, 'id' | 'where'> =>
  ({ kind: 'timber', wood, form: 'pole', lengthM: 0.8, widthM: 0.032, thicknessM: 0.026, moisture01 });

export function handleBlock(host: AreaHost, props: JourneyProps, tools: Tools): Fixture {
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

  /** Nothing is done here with what the tongs hold, and why. */
  const inTongs = (): string | null => {
    const live = host.forge.live(), item = live?.location === 'held' ? items.get(live.id) : undefined;
    if (!live || item?.kind !== 'piece' || !(handleKind(item) || isFirst(item))) return null;
    return live.hottestK > TOO_HOT_K ? 'It is too warm for this yet   ·   lay it down to cool' : 'Lay it down, and take it up in the hand';
  };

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
        split: 'Hold left mouse, let go — split it along the grain',
        shave: {
          tight: 'It is too tight   ·   hold left mouse, let go — shave   ·   E — leave it',
          right: 'It is right   ·   hold left mouse, let go — shave   ·   E — drive the head on',
          loose: 'It is loose   ·   hold left mouse, let go — shave   ·   E — drive the head on',
        }[feel(state)],
        warm: 'Hold left mouse, let go — lay the warm tang in the hole',
        drive: kind === 'eye' ? 'Hold left mouse, let go — drive the head on and wedge it' : 'Hold left mouse, let go — drive the tang home',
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
        props.stick(state.size);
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
      const piece = held();
      if (!piece) return inTongs();
      if (piece.handle) return piece.handle.loose01 >= PLAY ? 'E — wedge the head tight' : null;
      return handleKind(piece) ? (findWood() ? 'E — fit a handle' : 'It wants a handle   ·   lay ash or a stick of firewood by the block') : sets.prompt(piece);
    },
    use() {
      const piece = held();
      if (!piece) return;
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
      if (hottestK(cooled(piece.rest, host.clock.atH)) > TOO_HOT_K) return host.say('It would char the wood. Let it cool.');
      const found = findWood();
      if (!found) return host.say('There is no wood by the block to make a handle of.');
      host.begin(fit(kind, found.wood));
    },
  };
}
