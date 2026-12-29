/** Pure rules for the player's game settings (M5): parsing stored values and mapping them to sim inputs. */
import { DEFAULT_SETTINGS, HEAT_GAIN, type GameSettings } from '../contracts/settings';

/** Accepts a parsed value or a JSON string; every malformed field falls back to its default. */
export function parseSettings(raw: unknown): GameSettings {
  let value = raw;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      value = null;
    }
  }
  const record = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  const pace = record.heatingPace;
  const flag = (key: Exclude<keyof GameSettings, 'heatingPace'>): boolean => {
    const stored = record[key];
    return typeof stored === 'boolean' ? stored : DEFAULT_SETTINGS[key];
  };
  return {
    heatingPace: pace === 'workshop' || pace === 'realistic' ? pace : DEFAULT_SETTINGS.heatingPace,
    realDamage: flag('realDamage'),
    journeyDamage: flag('journeyDamage'),
    captions: flag('captions'),
    colourWords: flag('colourWords'),
    steadyView: flag('steadyView'),
  };
}

export function serializeSettings(settings: GameSettings): string {
  return JSON.stringify(settings);
}

/** What the worker needs to know about the settings. */
export function simSettings(settings: GameSettings): { heatGain: number; realDamage: boolean } {
  return { heatGain: HEAT_GAIN[settings.heatingPace], realDamage: settings.realDamage };
}
