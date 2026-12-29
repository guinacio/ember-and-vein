/**
 * Stations: which controller has the smith's hands, and the changes their rules ask for.
 *
 * A station is a mode of play with its own controls. M0 has three: walking the smithy (`roam`), working at the
 * anvil (`anvil`) and turning the piece over in hand (`inspect`). Later milestones add more (hearth tongs, vise,
 * grindstone, bench). Each station has two halves:
 *
 * - A rule in `src/game/stations/<id>.ts`: a pure function from the station's state and this frame's intents to a
 *   new state and a list of effects. Intent and state types are private to the station and live beside its rule.
 * - A controller in `src/core/stations/<id>.ts`: it reads input into intents, runs the rule, adds effects that need
 *   another layer (a cut plan from `forge`), and poses the piece and tools.
 *
 * `core/engine.ts` routes each frame to the active controller and applies every effect, in order, in one place.
 * Effects are shared because all stations' effects go through that one applier.
 *
 * Frozen by docs/10 (M0). New stations append to `StationId` and new effects to `StationEffect` through the lead
 * session. Nothing here is renamed or removed while a track depends on it.
 */
import type { BilletShape, Pattern, StrikeInput } from './billet';
import type { Eye, Grip, Hole, PieceLocation, PieceStatus, SteelGrade, Workpiece } from './workpiece';

export type StationId = 'roam' | 'anvil' | 'inspect' | 'vise' | 'grindstone';

/** Marks a newly cut face in `remove.slots`: there was no edge there before. */
export const FRESH_FACET = 255;

export type StationEffect =
  /**
   * Say something in the HUD. `''` clears the line. With `key`, the same remark is held back for `everyS`
   * seconds (default 20) after it was last shown. A different text under the same key is news and shows at once
   * (docs/16 A2), so a keyed text must not change from frame to frame: no live numbers in it.
   */
  | { type: 'remark'; text: string; key?: string; everyS?: number }
  /** Give control to another station once this frame's effects are applied. */
  | { type: 'enter'; station: StationId }
  /** Strike flint into the kindling. */
  | { type: 'ignite' }
  /**
   * Take the piece in the tongs (`held`) or set it down somewhere. M5: `plunge` says how it went into a quench
   * (`tub`, `oil`): `flat` slaps a face down and warps it, `edge` (default) goes in tip- or edge-first.
   */
  | { type: 'move'; to: PieceLocation; plunge?: 'edge' | 'flat' }
  /**
   * A blow lands with this pose and energy. Applied to the shape against the latest snapshot, then sent to the
   * worker, sound, camera shake and sparks. Dropped when there is no snapshot of the current bar yet.
   */
  | { type: 'strike'; blow: StrikeInput; energy01: number }
  /**
   * Material was removed: the shape is replaced. `source[i]` is the old station that new station `i` came from,
   * as in the worker's `cut` command. Cuts use it in M0; hot cuts, files and the grindstone use it later.
   *
   * `slots[i * R + s]` is the old outline edge (of old station `source[i]`) that new edge `s` of station `i` came
   * from, or `FRESH_FACET` for a newly cut face. Per-edge state such as `SurfaceState.finish` follows it.
   * Omitted when every station keeps its edges as they were (a trim), so edge `s` stays edge `s`.
   */
  | { type: 'remove'; shape: BilletShape; source: Uint8Array; slots?: Uint8Array }
  /** Change the piece's status flags. */
  | { type: 'status'; patch: Partial<PieceStatus> }
  /** Choose or clear the guide for this piece. */
  | { type: 'guide'; guide: Pattern | null }
  /**
   * Discard the piece and take fresh stock from the rack. Control returns to `roam`. `steel` (M5) picks the grade;
   * omitted keeps the current piece's grade.
   */
  | { type: 'freshStock'; steel?: SteelGrade }
  /** M1: the tongs take a new hold on the piece (the other end, or further up the bar). */
  | { type: 'grip'; grip: Grip }
  /**
   * M6: replace the per-edge surface finish (`SurfaceState.finish`, length N * R). A bench stroke sends it after
   * its `remove`, to give the faces it made the tool's finish; heat sends it when a bright face scales over.
   */
  | { type: 'surface'; finish: Uint8Array }
  /** M6: friction heat (J per station, length BILLET.stations) from the grindstone, for the worker's `friction`. */
  | { type: 'friction'; heatJ: Float32Array }
  /** M6: replace the piece's holes (a hole started or drilled deeper). At most `MAX_HOLES`. */
  | { type: 'holes'; holes: Hole[] }
  /**
   * Strike v2 phase C: a piece fell off the bar (a break; later a hot cut). Cosmetic and not saved: the world drops
   * a glowing prop that cools and fades, and the audio snaps and clatters. `atM` is where it parted, metres from the
   * tang of the bar before the cut; `end` is the end that fell; `areaM2` its mean section; `tempK` its mean surface
   * heat. Applied before the `remove` that shortens the bar, so the scene still shows the whole bar.
   */
  | { type: 'offcut'; atM: number; end: 'tang' | 'tip'; lengthM: number; areaM2: number; tempK: number;
      /** Base game: what fell off as a piece of its own. In a Journey it becomes an item; Free forge leaves it out. */
      piece?: Workpiece }
  /** Base game: replace the piece's eyes (one punched deeper or drifted wider). */
  | { type: 'eyes'; eyes: Eye[] };
