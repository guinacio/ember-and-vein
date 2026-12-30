/**
 * The rock: what the main thread says to the rock core and what it hears back (docs/03, docs/07 §5).
 *
 * The core owns every block, bond, hole, prop and breath of air. It knows edges and energies, never tools or players.
 * It runs in its own worker at `ROCK.hz`; the same commands at the same ticks give the same hill, block for block.
 * R writes the core in `src/rock`. M draws what it reports and sends what the player does. J runs a second, tiny core
 * for the wedge trial.
 *
 * Coordinates are metres in the hill's frame, which is also the frame of the smithy's scene and of the mine's: x east,
 * y up, z south, origin on the smithy floor. So the bog cut and the mine need no conversion.
 *
 * Frozen for the base game (docs/19).
 */
import type { ToolEdge, ToolWear } from './tool';

export type Vec3 = readonly [number, number, number];

export const ROCK = {
  hz: 20,
  dt: 0.05,
  /** Side of a mesh chunk (m). */
  chunkM: 4,
  /** Side of a cell of a chunk's open-space grid (m): `chunkM / openCellM` cells each way. */
  openCellM: 0.1,
  openCells: 40,
  /** Farthest that drawn rock lies from its true place (m). */
  reliefM: 0.45,
  /** Rise over run of a heap of loose rock, as it is walked on and drawn. */
  heapSlope: 0.5,
} as const;

/** The kind of surface a face of rock is. `broken` is a face made by a blow or a split across the grain. */
export const PLANES = ['broken', 'bed', 'jointA', 'jointB', 'cut'] as const;
export type PlaneKind = (typeof PLANES)[number];

export type RockCommand =
  /** Where the player's feet are: what to mesh, what air they breathe, whom a fall can hit. Send when it changes. */
  | { type: 'player'; at: Vec3; heightM: number; lampLit: boolean }
  /** A swung edge lands: a pick, or the sledge on a loose block (its edge is wide and round). */
  | { type: 'blow'; at: Vec3; dir: Vec3; energyJ: number; edge: ToolEdge }
  /**
   * One blow on a drill standing at `at`. The first makes a hole and its id comes back in `drilled`; later ones name it.
   * `turnRad`: how far the drill was turned since the last blow.
   */
  | { type: 'drill'; hole: number | null; at: Vec3; dir: Vec3; energyJ: number; turnRad: number; edge: ToolEdge; wet: boolean }
  /** Draw the drill out, which clears the dust. */
  | { type: 'clearHole'; hole: number }
  /** Feathers and a wedge go into a hole. `temper` is the wedge's edge, which says when it bends or snaps. */
  | { type: 'setWedge'; hole: number; edge: ToolEdge }
  | { type: 'tapWedge'; hole: number; energyJ: number }
  /** Take a wedge out of an open split, or knock a tight one loose. */
  | { type: 'pullWedge'; hole: number }
  /** The bar's foot is in a crack at `at` and the hands push toward `dir`. Sent each tick while they push. */
  | { type: 'pry'; at: Vec3; dir: Vec3; torqueNm: number; edge: ToolEdge }
  /** A light tap to listen. */
  | { type: 'tap'; at: Vec3; dir: Vec3 }
  | { type: 'setProp'; prop: PropSpec }
  | { type: 'knockProp'; id: number }
  /** Cordwood stacked against the face at `at` and lit. */
  | { type: 'fire'; at: Vec3; woodKg: number }
  /** The player lifts a loose block or shovels from a heap. The core answers `taken` with what it really was. */
  | { type: 'take'; body: number; maxKg: number }
  /** Rock set down or tipped out. Only `rubble` and building stone come back as bodies. */
  | { type: 'put'; stuff: string; massKg: number; at: Vec3 }
  /** Hours of the day pass at once (resting). */
  | { type: 'advance'; hours: number };

/** A prop or a timber set, measured where it stands. */
export interface PropSpec {
  id: number;
  /** Foot of the prop, or the middle of a set. */
  at: Vec3;
  /** A person's yaw: with 0 the set faces -z, and its cap lies along x. */
  yaw: number;
  kind: 'prop' | 'set';
  heightM: number;
  /** Clear width of a set (m); 0 for a single prop. */
  widthM: number;
  thicknessM: number;
  /** A key of `WOODS`. */
  wood: string;
  moisture01: number;
  /** How hard it was wedged against the roof. */
  tight01: number;
}

export type SoundKind = 'ring' | 'knock' | 'drum' | 'rattle';

/** Every event names the tick it happened in, and `seq` when a command caused it (the client numbers them). */
export type RockEvent = { tick: number; seq?: number } & (
  /** Rock came off as chips. `kg` by stuff, already lying as rubble at `at`. */
  | { type: 'chipped'; at: Vec3; kg: Readonly<Record<string, number>>; wear: ToolWear; bounced: boolean; sparks01: number }
  | { type: 'drilled'; hole: number; at: Vec3; dir: Vec3; depthM: number; stepM: number; dust01: number; jammed: boolean; noteHz: number; wear: ToolWear }
  /** Load on the line, 0..1 of what splits it. */
  | { type: 'wedged'; hole: number; load01: number; noteHz: number; wear: ToolWear; stuck: boolean }
  /** The rock parted along `plane`, through these holes. `beside`: through the block next to that plane and not along it. */
  | { type: 'split'; at: Vec3; normal: Vec3; plane: PlaneKind; beside: boolean; holes: readonly number[]; clean: boolean }
  /** These holes went with their rock; a wedge that stood in one lies at `at`. Not for holes named in a `split`. */
  | { type: 'holesLost'; holes: readonly number[]; at: Vec3 }
  /** A block lost its last hold and is moving. */
  | { type: 'freed'; body: number; at: Vec3; massKg: number }
  | { type: 'landed'; body: number; at: Vec3; massKg: number; speedMps: number }
  | { type: 'pried'; at: Vec3; moved01: number; wear: ToolWear }
  | { type: 'heard'; at: Vec3; kind: SoundKind; pitchHz: number; lastsS: number; gain: number }
  /** The roof over `at`: 1 a trickle of grit, 2 dust and cracking, 3 the crack before it falls. */
  | { type: 'roof'; at: Vec3; level: 1 | 2 | 3; safety: number }
  | { type: 'fell'; at: Vec3; massKg: number; hitPlayer: boolean }
  | { type: 'propCreaks'; id: number; load01: number }
  | { type: 'propBroke'; id: number }
  /** The player knocked it out, and its timber is whole. */
  | { type: 'propOut'; prop: PropSpec }
  | { type: 'fireOut'; at: Vec3 }
  /** Bodies and heaps taken: what the item store may now add. */
  | { type: 'taken'; body: number; kg: Readonly<Record<string, number>> }
  /** The lamp went out, or the player has been without air for too long. */
  | { type: 'air'; what: 'lampOut' | 'fainted' }
  /** A command could not be done: a hole too near an edge, a bar with no crack to enter. */
  | { type: 'refused'; why: string }
);

/** One chunk of rock as triangles, and the open space in it for walking. Buffers are the receiver's to keep. */
export interface RockChunk {
  /** Chunk indices; its corner is at `key * ROCK.chunkM`. */
  key: readonly [number, number, number];
  /** As it is drawn: with relief, which lies up to `ROCK.reliefM` off the flat sides that the core reckons with. */
  positions: Float32Array;
  normals: Float32Array;
  /** The same corners where they truly are, on the face of their block and in this chunk. What is sent to the core is told in these. */
  rest: Float32Array;
  /** Per vertex: how far it is to the outline of its block's face, where the crack is (m). */
  outline: Float32Array;
  /** Per vertex: how far the crack at that part of the outline gapes, 0..255. */
  gapes: Uint8Array;
  /** Per vertex: layer index (into `RockHello.layers`), ore share 0..255, wetness 0..255, heat damage 0..255. */
  ground: Uint8Array;
  /** Per triangle: index into `PLANES`. */
  planes: Uint8Array;
  /** Per triangle: a number equal for all faces of one block, for prompts and highlights in development. */
  blocks: Uint32Array;
  /** So many triangles, from the first on, are what is seen. Those from `castsFrom` to the end, some of them the same, throw the shadow. */
  seen: number;
  castsFrom: number;
  /**
   * One bit for each `openCellM` cell, set where there is no rock: x fastest, then z, then y. The air over the yard within
   * a metre of the bog cut counts too, so that a body can stand at its edge; the yard's own ground does not.
   */
  open: Uint8Array;
}

/** A loose block, or a heap of rubble. */
export interface RockBody {
  id: number;
  kind: 'block' | 'heap';
  massKg: number;
  kg: Readonly<Record<string, number>>;
  position: Vec3;
  /** Quaternion x, y, z, w. */
  rotation: readonly [number, number, number, number];
  resting: boolean;
  /** Set when the shape is new or changed: triangles about `position`, laid out as in `RockChunk`. */
  mesh?: Pick<RockChunk, 'positions' | 'normals' | 'rest' | 'outline' | 'gapes' | 'ground' | 'planes'>;
}

export interface RockHole {
  id: number;
  at: Vec3;
  dir: Vec3;
  depthM: number;
  radiusM: number;
  wedge: { load01: number; bentRad: number } | null;
}

export interface RockAir {
  /** Percent. Fresh air is 20.9. */
  oxygen: number;
  smoke01: number;
  /** Draught at the player (m/s) and where it blows. */
  draught: Vec3;
}

/** Sent after each tick that changed something. Lists hold only what is within 14 m of the player. */
export interface RockSnapshot {
  tick: number;
  /** Commands handled so far, as the sim's: a save waits until it equals the number sent. */
  handled: number;
  /** New or rebuilt chunks, and the keys of chunks that are gone or out of range. */
  chunks: RockChunk[];
  /** Chunks whose open space changed while their rock did not. */
  opens: { key: RockChunk['key']; open: Uint8Array }[];
  dropped: (readonly [number, number, number])[];
  bodies: RockBody[];
  holes: RockHole[];
  props: (PropSpec & { load01: number })[];
  fires: { at: Vec3; heat01: number }[];
  /** Places where the roof is working: dust falls here. */
  dust: { at: Vec3; amount01: number }[];
  drips: Vec3[];
  air: RockAir;
  /** The compass needle's yaw at the player, magnetite included. */
  needleYaw: number;
}

/** Sent once when the core starts. */
export interface RockHello {
  /** Layer ids in index order: `RockChunk.ground` counts into this. */
  layers: readonly string[];
  /** Where a player who fainted or was buried wakes, and where the smithy and mine scenes swap. */
  mouth: { x: number; y: number; z: number; yaw: number };
  bend: { x: number; y: number; z: number; yaw: number };
}

/** Opaque to everyone but the rock. Plain data and typed arrays only. */
export interface RockSave {
  version: number;
  data: unknown;
}

export interface RockCore {
  hello(): RockHello;
  handle(command: RockCommand, seq?: number): void;
  /** Advance exactly one `ROCK.dt`. */
  step(): void;
  /** Events since the last call. */
  events(): RockEvent[];
  /** What changed since the last call; the first call has everything near the player. */
  snapshot(): RockSnapshot;
  save(): RockSave;
}

/** `hill`: the designed hill. `block`: one loose limestone block on the ground at the origin, for the wedge trial. */
export interface RockOptions {
  scene: 'hill' | 'block';
  /** Drilling pace (`DRILL_GAIN`). */
  drillGain: number;
}

export type CreateRockCore = (options: RockOptions, saved?: RockSave) => RockCore;
