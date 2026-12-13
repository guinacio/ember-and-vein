/** Audio and HUD contracts. */
import type { GameSettings } from './settings';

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
  /** M5: oil flaring as a hot piece enters the oil pot, 0..1; call every frame. */
  setFlare(flare01: number): void;
  /** M5: the magnet snaps onto the steel (a short iron click). */
  magnet(): void;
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
  /**
   * M5: the settings panel on the title (pause) card shows `current`; the player's changes call `onChange` with the
   * whole new value. Clicking the panel never starts play. Call again to replace the shown value and callback.
   */
  setSettings(current: GameSettings, onChange: (next: GameSettings) => void): void;
}

export type CreateAudio = () => AudioApi;
export type CreateHud = (root: HTMLElement) => Hud;
