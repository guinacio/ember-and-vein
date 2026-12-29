/**
 * A Journey: the items, the clock, the rock, the four areas and the save that both places share (docs/07 §3 and §9).
 *
 * The places own the frame. The smithy and the mine each ask the `runner` for the player's hands and call `update` once
 * a frame. Here is everything that belongs to neither, and the only code that knows all the areas.
 */
import type { Provides } from '../../contracts/building';
import type { Item, ItemId } from '../../contracts/item';
import { JOURNEY_SAVE_VERSION, type JourneySave, type SavedPart, type SavePartId } from '../../contracts/journey';
import type { PlaceId, Stance, WalkSpace } from '../../contracts/place';
import { DRILL_GAIN } from '../../contracts/settings';
import { SITE } from '../../contracts/site';
import type { Scene } from 'three';
import type { FloorBox } from '../../contracts/world';
import { forge } from '../../forge';
import { createItemStore } from '../../game/items/store';
import { createClock } from '../../game/journey/clock';
import { createBuilding } from '../building';
import { createJourneyArea } from '../journey';
import { startingItems } from '../journey/start';
import { createMine } from '../mine';
import type { Host } from '../place';
import { createRockClient, rockWorker, type RockClient } from '../rockClient';
import { createAutosave, type Autosave, type Saves } from '../save';
import { createSmelting } from '../smelting';
import type { Area, AreaFrame, AreaHost, CreateArea, Fixture, ForgePort, Ground } from './area';
import { smithyGround } from './ground';
import { createLooks, plainLook } from './looks';
import { createRunner, type Runner } from './runner';

/** What the smithy does for a Journey, wherever the player is. */
export interface SmithySide {
  readonly forge: ForgePort;
  /** Null while its worker has commands still to handle: the save then waits. */
  save(): SavedPart | null;
  /** The fire burns and the bar in it heats while the player is anywhere in the world. */
  run(on: boolean): void;
  rest(hours: number): void;
}

export interface JourneyOptions {
  scenes: Readonly<Record<PlaceId, Scene>>;
  /** The smithy's room and what stands in it, before anything is built. */
  room: { bounds: FloorBox; colliders: readonly FloorBox[] };
  saves: Pick<Saves<JourneySave>, 'save'>;
  saved: JourneySave | null;
  /** Whether the record may be written: never over one that could not be read. */
  canSave(): boolean;
}

export interface Journey {
  readonly runner: Runner;
  readonly items: AreaHost['items'];
  readonly rock: RockClient;
  readonly autosave: Autosave;
  /** Where the player begins. */
  readonly start: { place: PlaceId; at: Stance } | null;
  /** The smithy's own part of the save, if there is one. */
  readonly smithySaved: SavedPart | undefined;
  /** A part could not be read. The record stays as it is, and this Journey is not saved. */
  unreadable(part: SavePartId, why: unknown): void;
  attach(smithy: SmithySide): void;
  /** What happened at the anvil and in the fire. */
  readonly happen: AreaHost['happen'];
  provides(): Provides;
  walk(place: PlaceId): WalkSpace;
  hoursNow(): number;
  presence(active: boolean): void;
  enter(place: PlaceId): void;
  leave(): void;
  /** Everything of a frame that belongs to no place, after the camera moved. */
  update(frame: AreaFrame, fastSave: boolean): void;
  /** The bar in the forge. */
  live(): ReturnType<ForgePort['live']>;
  /** What can be used in a place now, for tooling. */
  fixtures(place: PlaceId): Fixture[];
  state(): Record<string, unknown>;
}

/** Every part but the rock's, all from one moment. */
type Draft = Omit<JourneySave, 'savedAt'> & { rock: Promise<SavedPart> };

/** The rock is awake while the player is this near to some (m). */
const ROCK_NEAR_M = 5;

export function createJourney(host: Host, options: JourneyOptions): Journey {
  const { scenes, room, saved } = options;
  let readable = true;
  let place: PlaceId = saved?.place ?? 'smithy';
  let smithy: SmithySide | null = null;
  const side = (): SmithySide => {
    if (!smithy) throw new Error('The smithy is not there yet');
    return smithy;
  };
  const unreadable = (part: SavePartId, why: unknown) => {
    readable = false;
    console.error(`The Journey's save is kept as it is, and this session is not saved: ${part}`, why);
  };
  /** An owner reads its own part. One that cannot starts fresh, and the record is left alone. */
  const open = <T>(part: SavePartId, make: (from?: SavedPart) => T): T => {
    const from = saved?.parts[part];
    if (!from) return make();
    try {
      return make(from);
    } catch (why) {
      unreadable(part, why);
      return make();
    }
  };

  const clock = createClock(saved?.atH);
  const tongsFull = () => smithy?.forge.live()?.location === 'held';
  const items = open('items', (from) => createItemStore({ volumeM3: forge.volumeM3, handsBusy: tongsFull }, from));
  // A hill for a Journey is as slow to drill as the pace it was opened with.
  const rock = createRockClient(rockWorker(), { scene: 'hill', drillGain: DRILL_GAIN[host.settings.current().heatingPace] }, saved?.parts.rock);

  const looks = createLooks((item) => {
    for (const area of areas) {
      const own = area.look?.(item);
      if (own) return own;
    }
    return plainLook(item);
  }, () => clock.atH);
  const said = new Map<string, { untilS: number; text: string }>();
  const say = (text: string, key?: string, everyS = 20) => {
    if (key !== undefined) {
      const last = said.get(key);
      if (last && last.untilS > host.timeS() && last.text === text) return;
      said.set(key, { untilS: host.timeS() + everyS, text });
    }
    host.remark(text);
  };

  const walks: Record<PlaceId, WalkSpace> = {
    smithy: smithyGround(room.bounds, function* () {
      yield room.colliders;
      for (const area of areas) if (area.colliders) yield area.colliders();
    }, () => grounds.smithy),
    // The mine is all one ground, and rock everywhere else.
    mine: {
      floorAt: (x, z, fromY) => grounds.mine.find((g) => g.covers(x, z))?.walk.floorAt(x, z, fromY) ?? null,
      blocked: (x, z, y, heightM) => grounds.mine.find((g) => g.covers(x, z))?.walk.blocked(x, z, y, heightM) ?? true,
      sidesteps: true,
    },
  };

  const areaHost: AreaHost = {
    scenes, camera: host.cameraRig.camera, input: host.input, player: host.player,
    place: () => place,
    walk: () => walks[place],
    settings: host.settings.current,
    items,
    look: looks.of,
    forge: {
      live: () => side().forge.live(),
      atWork: () => side().forge.atWork(),
      fire: () => side().forge.fire(),
      take: (id) => side().forge.take(id),
      putAway: (to) => side().forge.putAway(to),
    },
    rock, clock,
    rest(hours) {
      for (const area of areas) area.advance?.(hours);
      side().rest(hours);
      clock.advance(hours);
      catchUp();
      autosave.changed();
    },
    tools: {
      miningTool: (item) => journeyArea.tools.miningTool(item),
      edgeOf: (item) => journeyArea.tools.edgeOf(item),
      wear: (id, wear) => journeyArea.tools.wear(id, wear),
    },
    provides: () => building.provides(),
    holder: (id) => building.provides().holders.find((one) => one.id === id),
    plans: () => building.plans(),
    startPlan: (id) => building.startPlan(id),
    happen: (what) => journeyArea.happened(what),
    say,
    caption(text) {
      if (host.settings.current().captions) host.hud.caption(text);
    },
    audio: () => host.audio.stage(),
    begin: (activity) => runner.begin(activity),
    end: () => runner.end(),
    go(to, at) {
      runner.leave();
      if (to === place) Object.assign(host.player, at);
      else host.go(to, at);
    },
  };
  const area = <A extends Area>(part: SavePartId, create: CreateArea<A>): A => open(part, (from) => create(areaHost, from));
  const building = area('building', createBuilding);
  const smelting = area('smelting', createSmelting);
  const mine = area('mine', createMine);
  const journeyArea = area('journey', createJourneyArea);
  // The order in which they are asked for a look, a tool in the hands and what `E` does on nothing.
  const areas: readonly Area[] = [mine, smelting, journeyArea, building];
  const grounds: Record<PlaceId, Ground[]> = { smithy: [], mine: [] };
  for (const id of ['smithy', 'mine'] as const) for (const one of areas) {
    const ground = one.ground?.(id);
    if (ground) grounds[id].push(ground);
  }

  let provided = building.provides();
  items.setHolders(provided.holders);
  // Nothing has ever come in: a new Journey, or one whose items could not be read.
  if (Object.keys(items.ledger().in).length === 0) {
    for (const { item, from } of startingItems()) {
      const put = items.add(item, from);
      if (!put.ok) throw new Error(`The Journey cannot begin: ${put.why}`);
    }
  }

  const runner = createRunner({
    areas, input: host.input, camera: host.cameraRig.camera, scenes, inHands: items.inHands, tongsFull, look: looks.of, say,
  });

  const collect = (): Draft | null => {
    if (!rock.settled()) return null;
    const smithyPart = side().save();
    if (!smithyPart) return null;
    const parts: JourneySave['parts'] = { smithy: smithyPart };
    for (const [id, one] of [['mine', mine], ['building', building], ['smelting', smelting], ['journey', journeyArea]] as const) {
      const part = one.save?.();
      if (part === null) return null;
      if (part) parts[id] = part;
    }
    // After the areas': each writes into its items first what it had gathered for them.
    parts.items = items.save();
    // The rock answers later, and play goes on meanwhile: everything else is copied now.
    const now = structuredClone({ version: JOURNEY_SAVE_VERSION as typeof JOURNEY_SAVE_VERSION, atH: clock.atH, rockAtH, place, stance: { ...host.player }, parts });
    return { ...now, rock: rock.save() };
  };
  const saving = () => readable && rock.readable() && !rock.failed() && options.canSave();
  const autosave = createAutosave<Draft>({
    saves: {
      save: ({ rock: later, ...rest }) => later.then((part) =>
        options.saves.save({ ...rest, parts: { ...rest.parts, rock: part }, savedAt: new Date().toISOString() })),
    },
    collect,
    writable: saving,
    now: () => performance.now() / 1000,
  });
  items.subscribe((change) => {
    autosave.changed();
    if (change.type === 'removed') looks.forget(change.item.id);
  });

  /** Said once, as soon as the player is there to hear it. */
  const tellUnsaved = () => {
    if (saving()) return;
    say(rock.failed() ? 'Something broke in the hill, and it stands still. Nothing you do now is saved: load the page again to go on from your last save.'
      : options.canSave() ? 'This Journey was saved by another version of the game. It is kept as it was, and nothing you do now is saved.'
        : 'Your saved Journey could not be opened. It is left as it is, and nothing you do now is saved.', 'unsaved', Infinity);
  };

  let active = false;
  /** The player is in the world and not reading. The forge, the rock, the clock and every area stand still while it is false. */
  let goesOn = false;
  /** The hour the rock has lived up to. Awake it lives by itself; asleep it falls behind the clock. */
  let rockAtH = saved?.rockAtH ?? clock.atH;
  const catchUp = () => {
    const hours = clock.atH - rockAtH;
    if (hours < 0.01) return;
    rock.send({ type: 'advance', hours });
    rockAtH = clock.atH;
  };

  const nearRock = ({ x, z }: Readonly<Stance>): boolean => {
    if (place === 'mine') return true;
    const { bog, hill } = SITE;
    const toBog = Math.hypot(Math.max(bog.minX - x, 0, x - bog.maxX), Math.max(bog.minZ - z, 0, z - bog.maxZ));
    return x > hill.minX - ROCK_NEAR_M || toBog < ROCK_NEAR_M;
  };
  const tendRock = () => {
    if (rock.awake()) rockAtH = clock.atH;
    rock.setAwake(goesOn && nearRock(host.player));
    if (rock.awake()) catchUp();
  };
  const goOnOrStandStill = () => {
    const on = active && !areas.some((one) => one.reading?.());
    if (on === goesOn) return;
    goesOn = on;
    side().run(on);
    tendRock();
  };

  return {
    runner, items, rock, autosave,
    start: saved ? { place: saved.place, at: saved.stance } : null,
    smithySaved: saved?.parts.smithy,
    unreadable,
    attach(port) {
      smithy = port;
    },
    happen: areaHost.happen,
    provides: () => provided,
    walk: (id) => walks[id],
    hoursNow: () => clock.atH,
    presence(on) {
      active = on;
      goOnOrStandStill();
      if (!on) {
        runner.release();
        autosave.flush();
      }
    },
    enter(id) {
      place = id;
    },
    leave: () => runner.leave(),
    update(frame, fastSave) {
      if (goesOn) clock.run(frame.dtS);
      if (frame.active) tellUnsaved();
      looks.sweep();
      tendRock();
      for (const one of areas) one.update({ ...frame, active: goesOn });
      goOnOrStandStill();
      const next = building.provides();
      if (next !== provided) {
        provided = next;
        items.setHolders(provided.holders);
      }
      autosave.tick(frame.active, fastSave);
    },
    live: () => side().forge.live(),
    fixtures: (id) => areas.flatMap((one) => one.fixtures().filter((fixture) => fixture.place === id)),
    state() {
      const hands: Readonly<Item> | null = items.inHands();
      const count = (at: Item['where']['at']): ItemId[] => items.all().filter((item) => item.where.at === at).map((item) => item.id);
      return {
        atH: clock.atH, hands, belt: count('belt'), floor: count('floor'), aimed: runner.aimed()?.id ?? null, work: runner.work()?.id ?? null,
        rockReady: rock.hello() !== null, saves: saving(),
        ...Object.assign({}, ...areas.map((one) => one.debugState?.() ?? {})),
      };
    },
  };
}
