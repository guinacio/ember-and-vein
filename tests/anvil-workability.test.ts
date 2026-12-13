/** docs/15 R6: the anvil label above and below the plastic floor. */
import { describe, expect, it } from 'vitest';
import { TEMP_K } from '../src/contracts/constants';
import { COOLING_BAND_K, heatTier, workability } from '../src/core/stations/anvil';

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
