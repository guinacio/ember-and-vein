/** What the player has with them, kept up to date as items change hands, so that no frame searches the store. */
import { CARRY, type Item, type ItemId, type Where } from '../../contracts/item';
import type { MiningTool } from '../../contracts/mining';
import type { Vec3 } from '../../contracts/rock';
import { SITE } from '../../contracts/site';
import type { AreaHost } from '../areas/area';
import type { Aim } from './aim';

/** The lamp's own place: in the left hand or on its hook, where it takes no room from a tool. */
export const LAMP_CARRIED: Where = { at: 'away', why: 'the lamp, in your other hand' };
/** Where a wedge is while it stands in the rock. */
export const inHole = (hole: number): Where => ({ at: 'away', why: `wedge:${hole}` });

/** What each digit asks for (docs/03 §10). */
const DIGITS: readonly { key: string; wants: readonly MiningTool[]; name: string }[] = [
  { key: 'Digit1', wants: ['pick', 'sledge'], name: 'pick' },
  { key: 'Digit2', wants: ['hammer'], name: 'hammer' },
  { key: 'Digit3', wants: ['drill'], name: 'drill' },
  { key: 'Digit4', wants: ['wedge'], name: 'wedges' },
  { key: 'Digit5', wants: ['bar'], name: 'bar' },
];
/** A long tool laid down no farther off than this is still at hand (m). */
const AT_HAND_M = 2.5;
/** It is seen so far above where it lies, past what little it lies among (m). */
const SEEN_M = 0.1;

export function createKit(host: AreaHost, aim: Aim) {
  const { items } = host;
  let stale = true;
  let mine: { lamp: Readonly<Item> | null; hands: Readonly<Item> | null; belt: Readonly<Item>[]; basket: boolean; basketKg: number; wedges: Map<number, ItemId>; floor: Readonly<Item>[] };
  items.subscribe(() => void (stale = true));
  const now = () => {
    if (!stale && mine) return mine;
    stale = false;
    mine = { lamp: null, hands: null, belt: [], basket: false, basketKg: 0, wedges: new Map(), floor: [] };
    for (const item of items.all()) {
      const { where } = item;
      if (item.kind === 'thing' && item.thing === 'lamp') mine.lamp ??= item;
      if (where.at === 'hands') mine.hands = item;
      else if (where.at === 'belt') mine.belt.push(item);
      else if (where.at === 'back') mine.basket = true;
      else if (where.at === 'basket') mine.basketKg += items.massKg(item);
      else if (where.at === 'floor') mine.floor.push(item);
      else if (where.at === 'away' && where.why.startsWith('wedge:')) mine.wedges.set(Number(where.why.slice(6)), item.id);
    }
    return mine;
  };
  const toolOf = (item: Readonly<Item>) => host.tools.miningTool(item);
  const atFeet = (dx = 0): Where => {
    const { x, y, z, yaw } = host.player;
    return { at: 'floor', place: host.place(), pose: { x: x + Math.cos(yaw) * dx, y, z: z - Math.sin(yaw) * dx, yaw } };
  };

  /** Into the hands if they are free, else the belt, else down at the feet. */
  const receive = (id: ItemId) => {
    if (items.move(id, { at: 'hands' }).ok) return;
    for (let slot = 0; slot < CARRY.beltSlots; slot++) if (items.move(id, { at: 'belt', slot }).ok) return;
    items.move(id, atFeet());
  };

  /** Down on the ground under a spot in the hill, in whichever scene that is: parts that are alike as one set. */
  const drop = (ids: readonly ItemId[], [x, y, z]: Vec3) => ids.forEach((id, i) => {
    if (ids.slice(0, i).some((other) => items.get(other) && items.merge(id, other).ok)) return;
    const pose = { x: x + 0.1 * i, y: host.walk().floorAt(x + 0.1 * i, z, y) ?? y, z, yaw: i };
    items.move(id, { at: 'floor', place: x < SITE.bendX ? 'smithy' : 'mine', pose });
  });

  /** What is in the hands makes room: a small tool goes to the belt, a long one down beside the player. */
  const stow = (held: Readonly<Item>): boolean => {
    if (!toolOf(held)) {
      host.say('Set down what you are carrying first.');
      return false;
    }
    for (let slot = 0; slot < CARRY.beltSlots; slot++) if (items.move(held.id, { at: 'belt', slot }).ok) return true;
    return items.move(held.id, atFeet(0.3)).ok;
  };

  const find = (wants: readonly MiningTool[]): Readonly<Item> | null => {
    const { belt, floor } = now();
    const suits = (item: Readonly<Item>) => {
      const is = toolOf(item);
      return is !== null && wants.includes(is);
    };
    const near = (item: Readonly<Item>) => {
      const { where } = item;
      return where.at === 'floor' && where.place === host.place()
        ? Math.hypot(where.pose.x - host.player.x, where.pose.z - host.player.z, where.pose.y - host.player.y) : Infinity;
    };
    // Not through rock, nor from under what fell on it.
    const inSight = ({ where }: Readonly<Item>) => where.at === 'floor' && aim.sees({ ...where.pose, y: where.pose.y + SEEN_M });
    return belt.find(suits) ?? floor.filter((item) => near(item) < AT_HAND_M && suits(item)).sort((a, b) => near(a) - near(b)).find(inSight) ?? null;
  };

  /** Everything at hand, by its digit: "1 pick, 2 hammer". */
  const list = (): string => {
    const { hands } = now();
    return DIGITS.flatMap(({ wants, name }, i) => {
      const held = hands && toolOf(hands);
      return (held && wants.includes(held)) || find(wants) ? [`${i + 1} ${name}`] : [];
    }).join(', ');
  };

  return {
    now, atFeet, receive, drop, list,
    /** The wedges that stand in these holes. */
    wedgesIn: (holes: readonly number[]): ItemId[] => holes.flatMap((hole) => now().wedges.get(hole) ?? []),
    /** The hammer that strikes a drill or a wedge: on the belt, or in the hands. */
    hammer(): Readonly<Item> | null {
      const { belt, hands } = now();
      return belt.find((item) => toolOf(item) === 'hammer') ?? (hands && toolOf(hands) === 'hammer' ? hands : null);
    },
    /** Water for the drill. */
    flask: () => now().belt.some((item) => item.kind === 'thing' && item.thing === 'waterFlask'),
    basketRoomKg: () => (now().basket ? Math.max(0, CARRY.basketKg - now().basketKg) : 0),
    /** Takes a tool of this kind into the hands. False: there is none, or the hands are full. */
    take(wants: readonly MiningTool[]): boolean {
      const { hands } = now();
      const next = find(wants);
      if (!next) return false;
      if (hands && !stow(hands)) return false;
      const { where } = next;
      const took = items.move(next.id, { at: 'hands' });
      if (!took.ok) host.say(took.why);
      // The belt was full, and now has a place: what was laid down for want of one goes there.
      else if (hands && where.at === 'belt' && items.get(hands.id)?.where.at === 'floor') items.move(hands.id, where);
      return took.ok;
    },
    /** The digits, while the player walks. */
    keys() {
      for (const { key, wants, name } of DIGITS) {
        if (!host.input.pressed(key)) continue;
        if (host.forge.live()?.location === 'held') return host.say('Put the bar down first.');
        const { hands } = now();
        const held = hands && toolOf(hands);
        // Pressed again, 1 changes from the pick to the sledge, if both are here.
        const others = held && wants.includes(held) ? wants.filter((one) => one !== held) : wants;
        if (find(others)) this.take(others);
        else if (!(held && wants.includes(held))) {
          const rest = list(), bare = name === 'pick' && [hands, ...now().belt].some((item) => item?.kind === 'piece' && item.name === 'Pick');
          host.say(`${bare ? 'The pick is no use without its handle.' : `You have no ${name} with you.`}${rest ? ` At hand: ${rest}.` : ''}`);
        }
        return;
      }
    },
  };
}
export type Kit = ReturnType<typeof createKit>;
