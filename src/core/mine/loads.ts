/** Lifting and loading what came loose (docs/03 §8): by the armful, into the basket on the back, and tipped out again. */
import type { Item, NewItem } from '../../contracts/item';
import { CARRY } from '../../contracts/item';
import type { RockBody, RockEvent } from '../../contracts/rock';
import { STUFF } from '../../contracts/stuff';
import type { RockView } from '../../render/rock';
import type { Activity, AreaHost, Fixture } from '../areas/area';
import type { Aim } from './aim';
import type { Kit } from './kit';

/** What the rock takes back as ground (`RockCommand` put). */
const GOES_BACK = new Set(['rubble', 'buildingStone']);
/** Tipped out so far before the rock: it falls to the ground from there, and does not hang on a wall (m). */
const TIPS_M = 0.25;
/** Less room than this in the basket is none (kg). */
const ROOM_KG = 0.5;

/** "bog iron and clay", the most of it first. */
export function contents(kg: Readonly<Record<string, number>>): string {
  const names = Object.entries(kg).filter(([, mass]) => mass > 0.05).sort((a, b) => b[1] - a[1]).map(([stuff]) => (STUFF[stuff]?.name ?? stuff).toLowerCase());
  return names.length > 2 ? `${names[0]}, ${names[1]} and more` : names.join(' and ') || 'grit';
}

export function createLoads(host: AreaHost, view: RockView, aim: Aim, kit: Kit) {
  const { rock, items } = host;
  let fixtures: Fixture[] = [];
  let made = new Map<number, Fixture>();
  /** What the rock last said of each body. */
  let bodies = new Map<number, RockBody>();
  /** The command that lifts something, until the rock answers: what it really was goes where there was room for it. */
  let lifting: number | null = null;

  const tongs = () => host.forge.live()?.location === 'held';
  /** How much can be taken now (kg); none when neither the back nor the hands have room. */
  const roomKg = () => {
    const basket = kit.basketRoomKg();
    return basket > ROOM_KG ? basket : items.inHands() || tongs() ? 0 : CARRY.basketKg;
  };
  const tooHeavy = (body: RockBody, room: number) => body.kind === 'block' && body.massKg > room;

  const fixtureOf = (id: number, object: Fixture['object']): Fixture => ({
    id: `rock:${id}`, place: host.place(), object,
    prompt() {
      const body = bodies.get(id), room = roomKg();
      if (!body || lifting !== null || room === 0) return null;
      const what = contents(body.kg);
      if (tooHeavy(body, room)) return `A block of ${what}, too heavy to lift`;
      const into = kit.basketRoomKg() > ROOM_KG;
      if (body.kind === 'block') return into ? `E — put the ${what} in the basket` : `E — lift the ${what}`;
      return into ? `E — load ${what}` : body.massKg > room ? `E — take an armful of ${what}` : `E — pick up the ${what}`;
    },
    use() {
      const body = bodies.get(id), room = roomKg();
      if (!body) return;
      if (tooHeavy(body, room)) return host.say(body.massKg > CARRY.basketKg ? 'It is too heavy to lift. Break it first, with the sledge or with wedges.' : 'There is no room in the basket for all of it.');
      lifting = rock.send({ type: 'take', body: id, maxKg: room });
    },
  });

  const heap = (stuff: string, massKg: number, where: NewItem['where']): NewItem => {
    const ore = STUFF[stuff]?.ore;
    return { kind: 'heap', stuff, massKg, where, ...(ore ? { ore: { ...ore } } : {}) };
  };
  /** As much as fits goes on the back, with what is there of the same stuff. Gives what is left. */
  const intoBasket = (stuff: string, massKg: number): number => {
    const part = Math.min(massKg, kit.basketRoomKg());
    if (part <= 0) return massKg;
    const same = items.all().find((item) => item.where.at === 'basket' && item.kind === 'heap' && item.stuff === stuff);
    const added = items.add(heap(stuff, part, { at: 'basket' }), 'hill');
    if (!added.ok) return massKg;
    if (same) items.merge(added.id, same.id);
    return massKg - part;
  };
  const lifted = (kg: Readonly<Record<string, number>>) => {
    // Hands hold one thing: the heaviest. The rest stays at the player's feet.
    for (const [stuff, massKg] of Object.entries(kg).sort((a, b) => b[1] - a[1])) {
      const left = intoBasket(stuff, massKg);
      if (left > 1e-6 && !items.add(heap(stuff, left, { at: 'hands' }), 'hill').ok) items.add(heap(stuff, left, kit.atFeet()), 'hill');
      host.happen({ type: 'dug', stuff, massKg });
    }
  };

  /** Rubble in the hands goes back on the ground, to fill a hole or build a step. */
  let load: Readonly<Item> | null = null;
  const canTip = () => load?.kind === 'heap' && aim.look(false)?.on.is !== undefined;
  const tip: Activity = {
    id: 'tip', view: null, rooted: () => false, begin() {}, end() {}, release() {}, pose() {},
    step() {
      if (!host.input.leftPressed() || load?.kind !== 'heap') return;
      const hit = aim.look(false);
      if (!hit) return;
      const { stuff, massKg, id } = load;
      if (!items.remove(id, 'hill').ok) return;
      load = null;
      rock.send({ type: 'put', stuff, massKg, at: aim.before(hit, TIPS_M) });
    },
    hud: () => ({ prompt: canTip() ? 'Click — tip it out there' : null, reticle: 'idle', charge01: null }),
  };

  return {
    fixtures: () => fixtures,
    tipping(item: Readonly<Item> | null): Activity | null {
      load = item?.kind === 'heap' && GOES_BACK.has(item.stuff) ? item : null;
      return load ? tip : null;
    },
    hear(event: RockEvent) {
      if (event.type === 'taken') lifted(event.kg);
      if (event.seq !== undefined && event.seq === lifting) lifting = null;
    },
    /** The rock has moved: the loose pieces there are now. */
    changed() {
      bodies = new Map(rock.near().bodies.map((body) => [body.id, body]));
      const next = new Map<number, Fixture>();
      const place = host.place();
      for (const [id, object] of view.bodies) {
        const old = made.get(id);
        next.set(id, old && old.object === object && old.place === place ? old : fixtureOf(id, object));
      }
      made = next;
      fixtures = [...next.values()];
    },
  };
}
export type Loads = ReturnType<typeof createLoads>;
