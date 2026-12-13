/** Audio and HUD contracts. */

export interface AudioApi {
  /** Must be called from a user gesture; every other method is a safe no-op before it. */
  unlock(): void;
  /** Flint on steel. */
  flint(): void;
  strike(blow: { tempK: number; energy01: number; cold: boolean }): void;
  /** Call every frame; implementations smooth the values. */
  setHearth(state: { fire01: number; airflow01: number }): void;
  /** Quench boiling intensity 0..1; call every frame. */
  setQuench(boil01: number): void;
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
}

export interface Hud {
  setResult(text: string | null): void;
  setAnvil(data: AnvilReadout | null): void;
  /** Short chalk prompt near the reticle, or null to hide. */
  setPrompt(text: string | null): void;
  /** Reticle opens into a ring over something interactive. */
  setReticle(mode: 'idle' | 'active' | 'hidden'): void;
  /** Hammer wind-up 0..1, or null when not winding up. */
  setCharge(charge01: number | null): void;
  /** A brief diegetic remark that fades on its own. */
  remark(text: string): void;
  /** Developer readout (F3); null hides it. */
  setDebug(text: string | null): void;
  /** Title card with controls, shown until the player clicks in. */
  setTitleVisible(visible: boolean): void;
}

export type CreateAudio = () => AudioApi;
export type CreateHud = (root: HTMLElement) => Hud;
