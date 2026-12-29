/**
 * How a track plugs into a Journey (docs/07 §3, docs/19).
 *
 * An area is one track's part of the game on the main thread: the mine, smelting, building, the Journey itself. It puts
 * things into the scenes, says which of them can be used, and takes the player's hands for as long as a piece of work
 * lasts. It never sees another area: what it needs from one comes through `AreaHost`.
 *
 * A frame runs in this order, in the smithy and in the mine alike:
 *   1. `Activity.step` of the work in hand, if there is one. Else the player walks, `E` uses what the reticle rests on
 *      (or `Area.elsewhere`), and the tool in the hands works as `Area.inHand` says.
 *   2. The camera moves.
 *   3. `Activity.pose`, with the camera where it will be drawn from.
 *   4. `Area.update` of every area, in either place, also while the game is paused or the player reads (`frame.active` false).
 *   5. The HUD shows the activity's, or the prompt of the fixture under the reticle.
 *
 * Lead-owned and frozen with the contracts: a track fills in its own `index.ts` and leaves this file alone.
 */
import type * as THREE from 'three';
import type { Holder, Plan, Provides } from '../../contracts/building';
import type { Done, Item, ItemId, ItemStore, Where } from '../../contracts/item';
import type { Clock, Happening, SavedPart } from '../../contracts/journey';
import type { MiningTool } from '../../contracts/mining';
import type { PlaceId, Stance, WalkSpace } from '../../contracts/place';
import type { AudioStage, Prompt } from '../../contracts/presentation';
import type { GameSettings } from '../../contracts/settings';
import type { ToolEdge, ToolWear } from '../../contracts/tool';
import type { FloorBox } from '../../contracts/world';
import type { PieceLocation, Workpiece } from '../../contracts/workpiece';
import type { FocusView } from '../cameraRig';
import type { Input } from '../input';
import type { RockClient } from '../rockClient';

export interface AreaFrame {
  readonly dtS: number;
  readonly timeS: number;
  /** False while the player is out of the world: read no input, and let nothing move on. */
  readonly active: boolean;
}

/** Something that can be used where it stands: a woodpile, a rack, the letter box, a half-built wall. */
export interface Fixture {
  readonly id: string;
  readonly place: PlaceId;
  /** What the reticle must rest on. An invisible mesh does, as the smithy's proxies do. */
  readonly object: THREE.Object3D;
  /** How near the player must be, measured over the floor (m). 2 when left out. */
  readonly reachM?: number;
  /** What `E` does here now: "E — stack the clamp". Null: nothing to do here, and no prompt. */
  prompt(): string | null;
  /** What to say of it while `prompt` has nothing to offer. `E` stays with what the hands hold. */
  aside?(): string | null;
  /** `E` was pressed. Usually begins an activity or moves an item. */
  use(): void;
}

export interface ActivityHud {
  prompt: Prompt;
  reticle: 'idle' | 'active' | 'hidden';
  /** Wind-up or progress of one stroke, 0..1; null hides the arc. */
  charge01: number | null;
}

/** Work that has the player's hands. */
export interface Activity {
  readonly id: string;
  /** It draws what the hands hold, in `pose`. Otherwise an item in the hands is held before the camera for it. */
  readonly posesHands?: boolean;
  /** Where the eye goes for it; null: the player's own head, which then looks round with the mouse. */
  readonly view: FocusView | null;
  /** One hand does for it: the tongs may keep hold of the bar meanwhile. */
  readonly oneHanded?: boolean;
  /** The player may not walk. Read every frame, so a bar set in a crack can plant the feet. Always true with a `view`. */
  rooted(): boolean;
  begin(): void;
  /** The work ends, for whatever reason. Let go of anything half-done, as `release` does. */
  end(): void;
  /** Focus was lost, perhaps between frames: nothing half-done may happen later. */
  release(): void;
  /** Input and rules, only while the player is in the world. Leave with `AreaHost.end`. */
  step(frame: AreaFrame): void;
  /** Place what the hands hold, after the camera moved. */
  pose(frame: AreaFrame): void;
  hud(): ActivityHud;
}

/** Floor that is not flat at 0. The first ground that covers a point decides there. */
export interface Ground {
  covers(x: number, z: number): boolean;
  walk: WalkSpace;
}

export interface Area {
  readonly id: string;
  /** Asked every frame: keep one array and change it when something is built. */
  fixtures(): readonly Fixture[];
  /** Footprints on the yard's or the smithy's floor that nobody walks through. Asked every frame, as `fixtures`. */
  colliders?(): readonly FloorBox[];
  ground?(place: PlaceId): Ground | null;
  /**
   * What this area does with the thing in the hands while the player walks: a pick at rock, an axe at a log. Return the
   * same object while the answer stays the same. Null: not mine.
   */
  inHand?(item: Readonly<Item> | null, place: PlaceId): Activity | null;
  /**
   * What `E` does while the reticle rests on nothing that can be used: set down what the hands hold. A prompt of no hints: it
   * would come to nothing here, and `use` says why.
   */
  elsewhere?(place: PlaceId): { prompt(): Prompt; use(): void } | null;
  /** What the reticle cannot reach through: walls, solid rock. Asked while something that can be used is under it. */
  solid?(place: PlaceId): THREE.Object3D | null;
  /**
   * How an item of this area's looks. Null: not mine. It may build: it is asked again only when something about the item
   * other than its place and its record has changed.
   */
  look?(item: Readonly<Item>): THREE.Object3D | null;
  /** Everything that goes on by itself: what moves, sounds, grows or drips. */
  update(frame: AreaFrame): void;
  /** The player is reading something of this area's. The world stands still until they are done, as on the title card. */
  reading?(): boolean;
  /** Hours of the day passed at once. One call of 9 must end as nine of 1 do. */
  advance?(hours: number): void;
  /**
   * Plain data and typed arrays. Called with every other owner's, so they are from one moment. Null: this area's worker has
   * commands still to handle, and the whole save waits for it.
   */
  save?(): SavedPart | null;
  /** This area's keys in `__ev.state()`, for browser tests. */
  debugState?(): Record<string, unknown>;
}

/** W's area, which also says what the workshop gives. */
export interface BuildingArea extends Area {
  /** The same object until something is finished. */
  provides(): Provides;
  plans(): readonly Plan[];
  /** The player chose it in the ledger: begin it, or let them say where it goes. Says why when it cannot be. */
  startPlan(id: string): void;
}

/** J's area, which also knows what a tool is and hears what happened. */
export interface JourneyArea extends Area {
  readonly tools: ToolsPort;
  happened(what: Happening): void;
}

/**
 * Builds an area, from what it saved or fresh. A save it cannot read makes it throw: it is then built again without
 * one, and the game keeps the old record and does not save over it.
 *
 * While it is being built, an area may use the host's scenes, items, clock and camera. The ports that other areas stand
 * behind (`provides`, `tools`, `forge`, `rock`) are there from the first `update` on.
 */
export type CreateArea<A extends Area = Area> = (host: AreaHost, saved?: SavedPart) => A;

/** The bar in the forge, for everyone who hands one over or takes one away. Only one is live at a time (docs/07 §4). */
export interface ForgePort {
  /** Null: the forge is empty. `piece`: as it is now, which its item hears of only when it is put away. */
  live(): { id: ItemId; location: PieceLocation; hottestK: number; piece: Readonly<Workpiece> } | null;
  /** The smith is at the anvil, the vise or the wheel, or holds the bar up to look at it: hands and eyes are taken. */
  atWork(): boolean;
  /** The hearth's fire as it is, wherever the player is. The bed is hotter than its embers alone while it is blown. */
  fire(): { lit: boolean; fire01: number; bedK: number };
  /** A piece at rest goes into the tongs, as hot as the clock has left it. Needs free hands and an empty forge. */
  take(id: ItemId): Done;
  /** The bar in the tongs goes to a rack, the floor, a belt. Its heat and structure are kept with it. */
  putAway(to: Where): Done;
}

/** Items as tools. J knows edges, handles and wear; the others only strike with them. */
export interface ToolsPort {
  /** Which mining tool it serves as; null for a thing that is none. */
  miningTool(item: Readonly<Item>): MiningTool | null;
  /** The working end of a piece or a found tool; null for a thing that has none. */
  edgeOf(item: Readonly<Item>): ToolEdge | null;
  /** What a blow did to it. Tells the player in words when it matters. */
  wear(id: ItemId, wear: ToolWear): void;
}

/** What the lead lends every area. The same object for all of them. */
export interface AreaHost {
  readonly scenes: Readonly<Record<PlaceId, THREE.Scene>>;
  readonly camera: THREE.PerspectiveCamera;
  readonly input: Input;
  readonly player: Readonly<Stance>;
  place(): PlaceId;
  /** The floor of the place the player is in. */
  walk(): WalkSpace;
  settings(): Readonly<GameSettings>;

  readonly items: ItemStore;
  /** An item as something to put in a scene. The same object for the same item until the item changes. */
  look(item: Readonly<Item>): THREE.Object3D;
  readonly forge: ForgePort;
  readonly rock: RockClient;

  readonly clock: Clock;
  /** Rest until the morning, or pass some hours: every area's `advance`, the rock, the fire and the bar. */
  rest(hours: number): void;
  readonly tools: ToolsPort;
  provides(): Provides;
  holder(id: string): Holder | undefined;
  /** For the ledger. */
  plans(): readonly Plan[];
  startPlan(id: string): void;

  /** Something a person standing there would notice (`Happening`). */
  happen(what: Happening): void;
  /** A line of words. With a key, the same words are not said again within `everyS`. */
  say(text: string, key?: string, everyS?: number): void;
  /** Words for a sound the player should act on; shown when the setting is on. */
  caption(text: string): void;
  /** For sounds an area makes itself. Null until the first click, or without audio. */
  audio(): AudioStage | null;

  /** Take the player's hands. Refused, with the reason said, while other work or a bar in the tongs has them. */
  begin(activity: Activity): boolean;
  /** The work in hand is over. */
  end(): void;
  /** Put the player somewhere, perhaps in the other place: a wake at the mouth. */
  go(place: PlaceId, at: Stance): void;
}
