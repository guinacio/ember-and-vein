import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, HEAT_GAIN } from '../src/contracts/settings';
import { parseSettings, serializeSettings, simSettings } from '../src/game/settings';

describe('parseSettings', () => {
  it('reads a stored value, as a string or an object', () => {
    const value = {
      heatingPace: 'realistic', realDamage: true, journeyDamage: false, captions: false, colourWords: true, steadyView: true,
    };
    expect(parseSettings(value)).toEqual(value);
    expect(parseSettings(JSON.stringify(value))).toEqual(value);
  });

  it('falls back to the defaults for garbage', () => {
    for (const raw of [null, undefined, 5, 'nope', '{', '[]', [], true, {}]) {
      expect(parseSettings(raw)).toEqual(DEFAULT_SETTINGS);
    }
  });

  it('falls back field by field', () => {
    expect(parseSettings({ heatingPace: 'realistic', realDamage: 'yes' })).toEqual({ ...DEFAULT_SETTINGS, heatingPace: 'realistic' });
    expect(parseSettings({ heatingPace: 'fast', realDamage: true })).toEqual({ ...DEFAULT_SETTINGS, realDamage: true });
    // Stored before the base game: what it lacks is the default.
    expect(parseSettings('{"heatingPace":"workshop","realDamage":true}')).toEqual({ ...DEFAULT_SETTINGS, realDamage: true });
  });
});

describe('serializeSettings', () => {
  it('round-trips through parseSettings', () => {
    for (const heatingPace of ['workshop', 'realistic'] as const) {
      for (const realDamage of [false, true]) {
        const s = { ...DEFAULT_SETTINGS, heatingPace, realDamage };
        expect(parseSettings(serializeSettings(s))).toEqual(s);
      }
    }
  });
});

describe('simSettings', () => {
  it('maps pace to heating gain and passes realDamage', () => {
    expect(simSettings({ ...DEFAULT_SETTINGS, heatingPace: 'workshop', realDamage: false })).toEqual({ heatGain: HEAT_GAIN.workshop, realDamage: false });
    expect(simSettings({ ...DEFAULT_SETTINGS, heatingPace: 'realistic', realDamage: true })).toEqual({ heatGain: 1, realDamage: true });
  });
});
