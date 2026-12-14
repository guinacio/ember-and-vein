/** docs/15 R6, strike v2 phase A: the anvil label above and below the steel's working floor. */
import { describe, expect, it } from 'vitest';
import { STEELS, TEMP_K, burnPointK, coolingBandK, forgeFloorK } from '../src/contracts/constants';
import { BURNT_SHOWN, DIE_NAME, supportLabel, workability } from '../src/core/stations/anvil';
import { heatTier } from '../src/game/guidance';
import { NEAR_BURN_K } from '../src/game/narration';
import { rig } from './helpers/anvilRig';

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

// docs/18 H1: a bar burnt in the coals read "Workable" at the anvil, and "Matched here" with a guide.
describe('the anvil label over an overheated or burnt station', () => {
  const mild = (burn01: number, realDamage = false) => ({ burn01, burnK: burnPointK(MILD), realDamage });

  it('reads "Burnt" from where the render shows it, whatever the guide says, with words that follow Real damage', () => {
    expect(workability(1540, null, MILD, mild(0.5))).toBe('Burnt — brittle here');
    expect(workability(1540, 'Matched here', MILD, mild(0.5))).toBe('Burnt — brittle here');
    expect(workability(1540, 'Matched here', MILD, mild(0.5, true))).toBe('Burnt — it will crumble');
    expect(workability(1540, null, MILD, mild(BURNT_SHOWN, true))).toBe('Burnt — it will crumble');
    // Cooled down, it is still burnt: burn never heals.
    expect(workability(700, null, MILD, mild(0.3))).toBe('Burnt — brittle here');
    // A trace too faint to show leaves the label as it was.
    expect(workability(1540, null, MILD, mild(BURNT_SHOWN - 0.01))).toBe('Workable');
  });

  it('reads "Too hot" within NEAR_BURN_K of the burn point, as the hearth does, and "Workable" below it', () => {
    expect(workability(1600, null, MILD, mild(0))).toBe('Too hot');
    expect(workability(1600, 'Matched here', MILD, mild(0))).toBe('Too hot');
    expect(workability(burnPointK(MILD) - NEAR_BURN_K, null, MILD, mild(0))).toBe('Workable');
    expect(workability(1540, null, MILD, mild(0))).toBe('Workable');
    expect(workability(burnPointK(HIGH) - NEAR_BURN_K + 1, null, HIGH, { burn01: 0, burnK: burnPointK(HIGH), realDamage: false }))
      .toBe('Too hot');
  });

  it('on the panel: the station at the aim reads burnt from the snapshot, and the setting picks the words', () => {
    for (const realDamage of [false, true]) {
      const r = rig(1500, { realDamage });
      expect(r.tick().anvil!.stats).toMatch(/·   Workable$/);
      r.snapshot.burn.fill(0.5);
      expect(r.tick().anvil!.stats).toMatch(realDamage ? /·   Burnt — it will crumble$/ : /·   Burnt — brittle here$/);
    }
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
