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
}

export const DEFAULT_SETTINGS: Readonly<GameSettings> = { heatingPace: 'workshop', realDamage: false };

/** Heating gain sent to the worker for each pace. */
export const HEAT_GAIN: Readonly<Record<HeatingPace, number>> = { workshop: 3.5, realistic: 1 };
