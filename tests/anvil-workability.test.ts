/** docs/15 R6, strike v2 phase A: the anvil label above and below the steel's working floor. */
import { describe, expect, it } from 'vitest';
import { STEELS, TEMP_K, coolingBandK, forgeFloorK } from '../src/contracts/constants';
import { DIE_NAME, supportLabel, workability } from '../src/core/stations/anvil';
import { heatTier } from '../src/game/guidance';

const MILD = STEELS.mild.carbonPct, HIGH = STEELS.highCarbon.carbonPct;

describe('the anvil workability label', () => {
  it('reads exactly "Too cold" below the steel floor, whatever the guide says', () => {
    expect(workability(TEMP_K.plasticFloor - 1, null, MILD)).toBe('Too cold');
    expect(workability(TEMP_K.plasticFloor - 1, 'Matched here', MILD)).toBe('Too cold');
    expect(workability(999, 'Matched here', HIGH)).toBe('Too cold');
  });

  it('says to strike now from the floor to the cooling band, composed with the guide status', () => {
    expect(workability(TEMP_K.plasticFloor, null, MILD)).toBe('Cooling, strike now');
    expect(workability(900, 'Workable', MILD)).toBe('Cooling, strike now');
    expect(workability(924, 'Matched here', MILD)).toBe('Cooling, strike now   ·   Matched here');
    expect(workability(1000, null, HIGH)).toBe('Cooling, strike now');
    expect(workability(1074, 'Matched here', HIGH)).toBe('Cooling, strike now   ·   Matched here');
  });

  it('reads Workable (or the guide status) above the band', () => {
    expect(workability(925, null, MILD)).toBe('Workable');
    expect(workability(1100, 'Matched here', MILD)).toBe('Matched here');
    expect(workability(1075, null, HIGH)).toBe('Workable');
  });

  // docs/17 §10 A: the cooling band starts at the steel's floor plus 75 K for both grades.
  it('gives the advice line the same tiers for both grades: cold below the floor, cooling for 75 K, then ok', () => {
    expect(forgeFloorK(MILD)).toBe(850);
    expect(forgeFloorK(HIGH)).toBe(1000);
    for (const c of [MILD, HIGH]) {
      const floor = forgeFloorK(c);
      expect(coolingBandK(c)).toBe(floor + 75);
      expect(heatTier(floor - 1, c)).toBe('cold');
      expect(heatTier(floor, c)).toBe('cooling');
      expect(heatTier(floor + 74, c)).toBe('cooling');
      expect(heatTier(floor + 75, c)).toBe('ok');
      for (const t of [floor - 1, floor, floor + 74, floor + 75]) {
        const tier = heatTier(t, c);
        expect(workability(t, null, c)).toBe(tier === 'cold' ? 'Too cold' : tier === 'cooling' ? 'Cooling, strike now' : 'Workable');
      }
    }
    // High-carbon goes "Too cold" sooner than mild steel.
    expect(heatTier(950, HIGH)).toBe('cold');
    expect(heatTier(950, MILD)).toBe('ok');
  });
});

// Review fix (S1): a blow sets a proud or spanning station down, so its caption must not say "Lifted", the word
// the HUD keeps for a blow that moves nothing (held up by the tongs or the tilt).
describe('the support caption under the aim', () => {
  it('says a blow sets a proud or spanning station down, and keeps "Lifted" for one it cannot reach', () => {
    expect(supportLabel('face', 0.018, 'proud')).toBe('18 mm above the anvil face: a blow sets it down');
    expect(supportLabel('face', 0.012, 'spanning')).toBe('12 mm above the anvil face: a blow sets it down');
    expect(supportLabel('face', 0.006, 'lifted')).toBe('Lifted 6 mm off the anvil face');
    expect(supportLabel('face', 0.006, 'tilted')).toBe('Lifted 6 mm off the anvil face');
    expect(supportLabel('face', 0.004, 'hung')).toBe('Hanging 4 mm over the anvil face');
  });

  it('names what holds a lifted station up when it is a rest toward the free end, not the tongs (docs/16 A1)', () => {
    const end = { station: 47, awayM: .14, fromFreeEndM: 0 };
    const spot = { station: 38, awayM: .06, fromFreeEndM: .06 };
    expect(supportLabel('face', 0.004, 'lifted', end)).toBe('Lifted 4 mm: the end holds it up');
    expect(supportLabel('face', 0.004, 'lifted', spot)).toBe('Lifted 4 mm: a high spot holds it up');
    // No prop: the old words. A prop is named only for a lifted station.
    expect(supportLabel('face', 0.004, 'lifted', null)).toBe('Lifted 4 mm off the anvil face');
    expect(supportLabel('face', 0.006, 'tilted', end)).toBe('Lifted 6 mm off the anvil face');
    expect(supportLabel('face', 0.004, 'hung', end)).toBe('Hanging 4 mm over the anvil face');
  });

  // docs/18 U2: "On the face" beside "bar on edge" read as the bar's broad side. The anvil's surfaces say whose they are.
  it('names the anvil\'s surfaces as the anvil\'s; the step and the horn stay', () => {
    expect(supportLabel('face', 0, 'touching')).toBe('On the anvil face');
    expect(supportLabel('nearEdge', 0, 'touching')).toBe('On the anvil\'s near edge');
    expect(supportLabel('farEdge', 0.003, 'bridged')).toBe('Bridging 3 mm over the anvil\'s far edge');
    expect(supportLabel('step', 0.035, 'lifted')).toBe('Lifted 35 mm off the step');
    expect(supportLabel('horn', 0, 'touching')).toBe('On the horn');
  });
});

// docs/18 U3: "Flat face" read as "strike flat". The die is the face; "flat" only says how the bar lies.
describe('the die in the panel title', () => {
  it('is "Face", with no "flat" in it', () => {
    expect(DIE_NAME).toEqual({ face: 'Face', peenAcross: 'Peen across', peenAlong: 'Peen along' });
    for (const name of Object.values(DIE_NAME)) expect(name).not.toMatch(/flat/i);
  });
});
