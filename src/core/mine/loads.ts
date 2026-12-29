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
/** Left over by rounding, and nothing one could pick up (kg). */
const CRUMB_KG = 1e-6;

/** Where a load goes and how much of it (kg), or why it goes nowhere. */
type Goes = { to: 'basket' | 'hands'; maxKg: number } | 'tooHeavy' | 'noRoom';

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
  /** The command that lifts something and where that goes, until the rock answers with what it really was. */
  let lifting: { seq: number; to: 'basket' | 'hands' } | null = null;

  const handsFree = () => !items.inHands() && host.forge.live()?.location !== 'held';
  /** Settled here alone, for the prompt, the taking and what comes of it. A block goes whole or not at all. */
  const goes = (body: RockBody): Goes => {
    const block = body.kind === 'block', room = kit.basketRoomKg();
    if (block && body.massKg > CARRY.basketKg) return 'tooHeavy';
    if (block ? body.massKg <= room : room > ROOM_KG) return { to: 'basket', maxKg: room };
    return handsFree() ? { to: 'hands', maxKg: CARRY.basketKg } : 'noRoom';
  };

  const fixtureOf = (id: number, object: Fixture['object']): Fixture => ({
    id: `rock:${id}`, place: host.place(), object,
    prompt() {
      const body = bodies.get(id);
      // With no room at all `E` is for what the hands hold.
      if (!body || lifting || (!handsFree() && kit.basketRoomKg() <= ROOM_KG)) return null;
      const what = contents(body.kg), load = goes(body);
      if (load === 'tooHeavy') return `A block of ${what}, too heavy to lift`;
      if (load === 'noRoom') return `A block of ${what}, and no room for it`;
      if (body.kind === 'block') return load.to === 'basket' ? `E — put the ${what} in the basket` : `E — lift the ${what}`;
      return load.to === 'basket' ? `E — load ${what}` : body.massKg > load.maxKg ? `E — take an armful of ${what}` : `E — pick up the ${what}`;
    },
    aside() {
      const body = bodies.get(id);
      if (!body || lifting || goes(body) === 'tooHeavy') return null;
      const what = contents(body.kg);
      return `${what[0]!.toUpperCase()}${what.slice(1)}   ·   free hands or a basket would take it`;
    },
    use() {
      const body = bodies.get(id);
      if (!body || lifting) return;
      const load = goes(body);
      if (load === 'tooHeavy') return host.say('It is too heavy to lift. Break it first, with the sledge or with wedges.');
      if (load === 'noRoom') return host.say('There is no room for it in the basket, and your hands are full.');
      lifting = { seq: rock.send({ type: 'take', body: id, maxKg: load.maxKg }), to: load.to };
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
  const intoHands = (stuff: string, massKg: number): number => (massKg > CRUMB_KG && items.add(heap(stuff, massKg, { at: 'hands' }), 'hill').ok ? 0 : massKg);
  const lifted = (kg: Readonly<Record<string, number>>, to: 'basket' | 'hands') => {
    // Hands hold one thing: the heaviest. What has no room anywhere stays at the player's feet.
    for (const [stuff, massKg] of Object.entries(kg).sort((a, b) => b[1] - a[1])) {
      const left = to === 'hands' ? intoBasket(stuff, intoHands(stuff, massKg)) : intoHands(stuff, intoBasket(stuff, massKg));
      if (left > CRUMB_KG) items.add(heap(stuff, left, kit.atFeet()), 'hill');
      host.happen({ type: 'dug', stuff, massKg });
    }
  };

  /** Rubble in the hands goes back on the ground, to fill a hole or build a step. */
  let load: Readonly<Item> | null = null;
  const canTip = () => load?.kind === 'heap' && aim.look()?.on.is !== undefined;
  const tip: Activity = {
    id: 'tip', view: null, rooted: () => false, begin() {}, end() {}, release() {}, pose() {},
    step() {
      if (!host.input.leftPressed() || load?.kind !== 'heap') return;
      const hit = aim.look();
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
      const asked = event.seq !== undefined && event.seq === lifting?.seq ? lifting : null;
      if (event.type === 'taken') lifted(event.kg, asked?.to ?? 'basket');
      if (asked) lifting = null;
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
