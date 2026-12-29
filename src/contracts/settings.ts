/**
 * Game settings (M5). Player preferences, not part of a save: stored in localStorage and shown on the title card.
 */

/** How fast the coals heat the bar: `workshop` is the game's 3.5x heating gain, `realistic` is 1x. */
export type HeatingPace = 'workshop' | 'realistic';

export interface GameSettings {
  heatingPace: HeatingPace;
  /**
   * Burn and cold-work cracks have real consequences: burnt sections crumble under the hammer and cracks grow
   * when quenched. Off keeps the 2026-12-07 decision that damage is visual only.
   */
  realDamage: boolean;
  /** Base game: the same rule in a Journey, where it is on by default because the commissions rest on it. */
  journeyDamage: boolean;
  /** Base game: words for sounds the player must act on: "Hollow behind". */
  captions: boolean;
  /** Base game: name the heat and temper colours. */
  colourWords: boolean;
  /** Base game: no camera shake or head movement. */
  steadyView: boolean;
}

export const DEFAULT_SETTINGS: Readonly<GameSettings> = {
  heatingPace: 'workshop', realDamage: false, journeyDamage: true, captions: true, colourWords: false, steadyView: false,
};

/** Heating gain sent to the worker for each pace. */
export const HEAT_GAIN: Readonly<Record<HeatingPace, number>> = { workshop: 3.5, realistic: 1 };

/** Base game: how much faster than life a drill goes at each pace (`RockOptions.drillGain`). */
export const DRILL_GAIN: Readonly<Record<HeatingPace, number>> = { workshop: 8, realistic: 1 };
