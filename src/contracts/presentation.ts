/** Audio and HUD contracts. */
import type { HammerKind } from './billet';
import type { SupportKind } from './handling';
import type { GameSettings } from './settings';

/** What a sound source plays through: the shared context, the limited master bus, and ready noise. */
export interface AudioStage {
  ctx: BaseAudioContext;
  /** Input of the master bus; connect voices here, never to the destination. */
  out: AudioNode;
  white: AudioBuffer;
  brown: AudioBuffer;
  random: () => number;
}

export interface AudioApi {
  /** Base game: for sounds an area makes itself (`src/audio/<area>/`). Null before `unlock`, or without audio. */
  stage(): AudioStage | null;
  /** Must be called from a user gesture; every other method is a safe no-op before it. */
  unlock(): void;
  /** Flint on steel. */
  flint(): void;
  /**
   * Strike v2 phase C: `crack01` is the crack at the struck station before this blow, 0..1; a cracked bar rings dead.
   * Absent or 0: a sound bar, the sound unchanged.
   */
  strike(blow: { tempK: number; energy01: number; cold: boolean; crack01?: number }): void;
  /** Strike v2 phase C: a piece fell off the bar: a snap now, and a clatter `fallS` later when it lands. */
  offcut(offcut: { tempK: number; lengthM: number; fallS: number }): void;
  /** Call every frame; implementations smooth the values. */
  setHearth(state: { fire01: number; airflow01: number }): void;
  /** Quench boiling intensity 0..1; call every frame. */
  setQuench(boil01: number): void;
  /** M5: oil flaring as a hot piece enters the oil pot, 0..1; call every frame. */
  setFlare(flare01: number): void;
  /** M5: the magnet snaps onto the steel (a short iron click). */
  magnet(): void;
  /** M6: the tool working the piece this frame, or null for silence; call every frame. Implementations smooth it. */
  setBench(state: BenchSound | null): void;
}

/** M6: what a bench tool sounds like this frame. */
export interface BenchSound {
  tool: 'saw' | 'file' | 'stone' | 'strop' | 'drill' | 'grind';
  /** Tool travel speed 0..1 (stroke speed, or wheel speed at the grindstone). */
  speed01: number;
  /** How hard it is biting 0..1: 0 is skating or running free, 1 is cutting hard. */
  bite01: number;
  /** Steel hardness at the work, so a skating file rings. */
  hardnessHRC: number;
  /** The wheel is wet (grindstone only). */
  wet: boolean;
}

/**
 * M1: what is under the bar at the aim, drawn in the cross-section. Coordinates are those of
 * `AnvilReadout.section`: metres, looking down the bar from the tongs, x across (+ toward the smith, on the right),
 * y down, origin on the tong axis.
 */
export interface SectionSupport {
  kind: SupportKind;
  /** Short words for the diagram, e.g. "On the anvil face", "Lifted 4 mm off the step", "Nothing under it". */
  label: string;
  /**
   * The anvil's top across the bar at the aim, packed (x, y) points from left to right, spanning at least the
   * bar's width where the surface exists. Several runs (a hole between them) are separated by a NaN pair. Empty
   * over nothing. The HUD fills from it downward.
   */
  surface: number[];
  /** Range of x where the bar touches, or null when it does not touch here. */
  patch: [number, number] | null;
  /** Gap under the bar at the aim (m); Infinity over nothing. */
  clearanceM: number;
  /**
   * The hammer face over the aim: the centre of its striking line (x, y on the top of the bar), its half width
   * across the bar, and its angle (rad; positive lowers the right-hand side). Strike v2 phase B: `yawRad` is the
   * head's turn, as `StrikeDie.yawRad`; absent is 0 (a peen across the bar). The HUD draws the turned peen's footprint.
   */
  hammer: { x: number; y: number; halfWidth: number; tiltRad: number; kind: HammerKind; yawRad?: number };
}

/**
 * Playtest F1 (docs/15): what a station still needs against the guide, in `AnvilReadout.guideMarks`.
 * - `none`: outside the guide (the handle), or no guide;
 * - `done`: matches the guide within tolerance;
 * - `thick`: thicker than the guide; `wide`: wider; `thickWide`: both;
 * - `thin`: thinner or narrower than the guide: over-worked; a blow gives one back only at the other's cost;
 * - `cut`: the guide is finer here than a hammer can draw it: cut or grind it at the bench.
 */
export const GUIDE_MARKS = ['none', 'done', 'thick', 'wide', 'thickWide', 'thin', 'cut'] as const;
export type GuideMark = (typeof GUIDE_MARKS)[number];

export interface AnvilReadout {
  name: string;
  stats: string;
  aim: number;
  top: number[];
  bottom: number[];
  guideTop: number[];
  guideBottom: number[];
  cap?: { min: number; max: number };
  heat: Float32Array;
  edges: number[];
  power: number;
  section: number[];
  cut?: { after: number[]; start: number; trim: boolean; slope: number; blocked: boolean };
  /** M1: the anvil's top under each station, in the frame of `top` and `bottom`; NaN over nothing. */
  under?: number[];
  /** M1: share of each station's underside touching the anvil, 0..1. */
  contact?: number[];
  /** M1: the support, contact patch and hammer footprint at the aim, for the cross-section. */
  support?: SectionSupport;
  /**
   * M1: V is held — sight down the bar. Every station's outline, packed like `section`, from the tong end to
   * the free end. The HUD draws these end-on in place of the cross-section.
   */
  sight?: number[][];
  /** Playtest F1: per station, in the order of `top`, an index into `GUIDE_MARKS`; absent without a guide. */
  guideMarks?: number[];
  /** Playtest F1 and F2: one line of advice for the station at the aim; absent when there is nothing to say. */
  advice?: string;
  /**
   * Round 3: the bar is held by the tip, so it lies the other way round in the view: the HUD draws the strip, which
   * runs from the tang like every array here, mirrored to match. Absent or false: the tang on the left.
   */
  mirrored?: boolean;
  /**
   * docs/18 S1b: the saw's kerf at the vise. `at` is where it lies along the strip (0..1, in the frame of `aim`), and
   * `depth01` how far it has cut through, 0..1. Absent: no kerf started.
   */
  kerf?: { at: number; depth01: number };
  /**
   * docs/18 D1c: the bar's holes, along the strip (0..1, in the frame of `aim`): `through` when bored through, else
   * `depth01` of the way. Absent or empty: no holes.
   */
  holes?: { at: number; through: boolean; depth01: number }[];
}

/**
 * Replay fix H1 (docs/16): the bar's heat while it lies in the hearth, shown without Shift. The anvil panel keeps
 * its own strip (`AnvilReadout.heat`); this one exists only at the hearth.
 */
export interface HeatReadout {
  /**
   * Surface temperature (K) sampled evenly along the bar's length, from the tong end to the free end, so it lines up
   * with `inFire01` even where drawing has stretched some stations.
   */
  strip: Float32Array;
  /** Share of the bar's length that lies in the coals, 0..1, measured from the free end. */
  inFire01: number;
  /** One line, colour name first, e.g. "orange · tip 1010 °C · middle 640 °C". */
  label: string;
}

/** A key as the browser names it (`KeyE`), a mouse button, or the wheel. */
export type Press = 'left' | 'right' | 'wheel' | (string & {});

/** One thing a prompt says. */
export interface Hint {
  words: string;
  /**
   * A key the player learns by using it (`game/lessons.ts`). A place teaches one at a time, in the order it lists them,
   * and says no more of a key that has been used. Absent: always said.
   */
  teaches?: { id: string; by: readonly Press[]; /** How often it must be used. Once when left out. */ times?: number };
  /** Said only once this lesson of the same place has been learnt: the key is known, and now it is wanted again. */
  after?: string;
}

/** What a place says it can do now. Words are a single hint that is always said. */
export type Prompt = string | readonly Hint[] | null;

export interface Hud {
  setResult(text: string | null): void;
  setAnvil(data: AnvilReadout | null): void;
  /** Replay fix H1: the hearth's heat strip and label, or null to hide it. */
  setHeat(data: HeatReadout | null): void;
  /** Short chalk prompt near the reticle, or null to hide. */
  setPrompt(text: string | null): void;
  /** Reticle opens into a ring over something interactive. */
  setReticle(mode: 'idle' | 'active' | 'hidden'): void;
  /** Hammer wind-up 0..1, or null when not winding up. */
  setCharge(charge01: number | null): void;
  /** A brief diegetic remark that fades on its own. */
  remark(text: string): void;
  /** Base game: words for a sound the player should act on. Fades on its own. The caller checks the setting. */
  caption(text: string): void;
  /** Developer readout (F3); null hides it. */
  setDebug(text: string | null): void;
  /** Title card, shown until the player clicks in. Its keys stay folded until they are asked for. */
  setTitleVisible(visible: boolean): void;
  /** Every key of where the player is: a station, or a piece of work by its id. Null hides them. */
  setKeys(at: string | null): void;
  /**
   * M5: the settings panel on the title (pause) card shows `current`; the player's changes call `onChange` with the
   * whole new value. Clicking the panel never starts play. Call again to replace the shown value and callback.
   */
  setSettings(current: GameSettings, onChange: (next: GameSettings) => void): void;
  /** Base game: the title offers both ways to play and marks `current`. Choosing the other one calls `onChoose`. */
  setModes(current: GameMode, onChoose: (mode: GameMode) => void): void;
}

/** Base game (docs/19 decision 6). */
export type GameMode = 'journey' | 'forge';

export type CreateAudio = () => AudioApi;
export type CreateHud = (root: HTMLElement) => Hud;
