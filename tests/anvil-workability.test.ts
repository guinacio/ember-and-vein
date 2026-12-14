/** docs/15 R6: the anvil label above and below the plastic floor. */
import { describe, expect, it } from 'vitest';
import { TEMP_K } from '../src/contracts/constants';
import { COOLING_BAND_K, heatTier, supportLabel, workability } from '../src/core/stations/anvil';

describe('the anvil workability label', () => {
  it('reads exactly "Too cold" below the plastic floor, whatever the guide says', () => {
    expect(workability(TEMP_K.plasticFloor - 1, null)).toBe('Too cold');
    expect(workability(TEMP_K.plasticFloor - 1, 'Matched here')).toBe('Too cold');
  });

  it('says to strike now from the floor to the cooling band, composed with the guide status', () => {
    expect(COOLING_BAND_K).toBe(925);
    expect(workability(TEMP_K.plasticFloor, null)).toBe('Cooling, strike now');
    expect(workability(900, 'Workable')).toBe('Cooling, strike now');
    expect(workability(924, 'Matched here')).toBe('Cooling, strike now   ·   Matched here');
  });

  it('reads Workable (or the guide status) above the band', () => {
    expect(workability(COOLING_BAND_K, null)).toBe('Workable');
    expect(workability(1100, 'Matched here')).toBe('Matched here');
  });

  it('gives the advice line the same tiers: cold below the floor, cooling to the band, then ok', () => {
    expect(heatTier(TEMP_K.plasticFloor - 1)).toBe('cold');
    expect(heatTier(TEMP_K.plasticFloor)).toBe('cooling');
    expect(heatTier(COOLING_BAND_K - 1)).toBe('cooling');
    expect(heatTier(COOLING_BAND_K)).toBe('ok');
  });
});

// Review fix (S1): a blow sets a proud or spanning station down, so its caption must not say "Lifted", the word
// the HUD keeps for a blow that moves nothing (held up by the tongs or the tilt).
describe('the support caption under the aim', () => {
  it('says a blow sets a proud or spanning station down, and keeps "Lifted" for one it cannot reach', () => {
    expect(supportLabel('face', 0.018, 'proud')).toBe('18 mm above the face: a blow sets it down');
    expect(supportLabel('face', 0.012, 'spanning')).toBe('12 mm above the face: a blow sets it down');
    expect(supportLabel('face', 0.006, 'lifted')).toBe('Lifted 6 mm off the face');
    expect(supportLabel('face', 0.006, 'tilted')).toBe('Lifted 6 mm off the face');
    expect(supportLabel('face', 0.004, 'hung')).toBe('Hanging 4 mm over the face');
  });

  it('names what holds a lifted station up when it is a rest toward the free end, not the tongs (docs/16 A1)', () => {
    const end = { station: 47, awayM: .14, fromFreeEndM: 0 };
    const spot = { station: 38, awayM: .06, fromFreeEndM: .06 };
    expect(supportLabel('face', 0.004, 'lifted', end)).toBe('Lifted 4 mm: the end holds it up');
    expect(supportLabel('face', 0.004, 'lifted', spot)).toBe('Lifted 4 mm: a high spot holds it up');
    // No prop: the old words. A prop is named only for a lifted station.
    expect(supportLabel('face', 0.004, 'lifted', null)).toBe('Lifted 4 mm off the face');
    expect(supportLabel('face', 0.006, 'tilted', end)).toBe('Lifted 6 mm off the face');
    expect(supportLabel('face', 0.004, 'hung', end)).toBe('Hanging 4 mm over the face');
  });
});
