/**
 * Round 4 playtest, item 2(b): the parting warning is for the NEXT blow. For each power cap (keys 1–3) and each peen
 * yaw, the thickest web under the die that one blow at that cap, hot, drives under `PART.throughM`, measured through
 * the forge here, so the game's table (`PARTING_WEB_M`, which may not import the forge) cannot drift from the law.
 *
 * The measure: 24 mm stock at 0.2 m on the anvil face, a groove driven by the peen at one yaw with blows of 15, 30,
 * 60 or 90 J, at every heat from 1250 K to the burn (1550 K) in 50 K steps, mild and high-carbon. Before each of those
 * blows a trial blow at each cap's full energy, at the groove and a quarter of the die's length either side of it: when
 * the trial parts the web through, the web it parted from is the thinnest station the die's contact length overlaps
 * (the forge's own through rule). The table holds the largest, rounded up to the next 0.1 mm.
 */
import { describe, expect, it } from 'vitest';
import type { BilletMaterialState, BilletShape, StrikeInput, StrikeRest } from '../src/contracts/billet';
import { BILLET, STEELS, STOCK } from '../src/contracts/constants';
import { SUPPORT_KINDS } from '../src/contracts/handling';
import { webUnderDie } from '../src/core/stations/nextBlow';
import { forge } from '../src/forge';
import { DIES, PART, STRIKE } from '../src/forge/tuning';
import { PARTING_WEB_M } from '../src/game/guidance';
import { blowEnergyJ, PEEN_YAW_RAD, POWER_CAPS, type PowerKey } from '../src/game/hammering';
import { cloneShape } from './helpers/smith';

const N = BILLET.stations;
const FACE = SUPPORT_KINDS.indexOf('face');
const KEYS = [1, 2, 3] as const;
const PEENS = { peenAcross: PEEN_YAW_RAD.across, peenAlong: PEEN_YAW_RAD.along } as const;

const held = (tempK: number): BilletMaterialState => ({
  surfaceK: new Float32Array(N).fill(tempK), coreK: new Float32Array(N).fill(tempK), workHardening: new Float32Array(N),
  crack: new Float32Array(N),
});
const copy = (s: BilletMaterialState): BilletMaterialState => ({
  surfaceK: s.surfaceK.slice(), coreK: s.coreK.slice(), workHardening: s.workHardening.slice(), crack: s.crack!.slice(),
});
const onFace: StrikeRest = {
  held: 'tang', clearanceM: new Float32Array(N), contact01: new Float32Array(N).fill(1), support: new Uint8Array(N).fill(FACE),
};
const peen = (atM: number, energyJ: number, yawRad: number): StrikeInput =>
  ({ atM, rollRad: 0, energyJ, hammer: 'peen', die: { yawRad }, rest: onFace });

/** The thickest web each cap parts in one blow, by peen yaw (m). */
function measure(): Record<PowerKey, Record<keyof typeof PEENS, number>> {
  const out = { 1: { peenAcross: 0, peenAlong: 0 }, 2: { peenAcross: 0, peenAlong: 0 }, 3: { peenAcross: 0, peenAlong: 0 } };
  for (const steel of ['mild', 'highCarbon'] as const) {
    const carbonPct = STEELS[steel].carbonPct;
    for (let tempK = 1250; tempK <= 1550; tempK += 50) {
      for (const [die, yawRad] of Object.entries(PEENS) as [keyof typeof PEENS, number][]) {
        const alongM = DIES[die].alongM;
        for (const buildJ of [15, 30, 60, 90]) {
          const shape: BilletShape = forge.createStock(STOCK);
          const state = held(tempK);
          for (let blow = 0; blow < 400; blow++) {
            for (const key of KEYS) {
              for (const off of [-0.25, 0, 0.25]) {
                const atM = 0.2 + off * alongM;
                const trial = forge.applyStrike(cloneShape(shape), copy(state), peen(atM, blowEnergyJ(POWER_CAPS[key]), yawRad), carbonPct);
                if (trial.partCause === 'through') out[key][die] = Math.max(out[key][die], webUnderDie(shape, atM, alongM, 0));
              }
            }
            if (forge.applyStrike(shape, state, peen(0.2, buildJ, yawRad), carbonPct).partCause) break;
          }
        }
      }
    }
  }
  return out;
}

describe('the parting warning, one blow ahead (round 4, item 2b)', () => {
  const measured = measure();

  it('the table is the forge\'s measure, rounded up to the next 0.1 mm, for every cap and both peen yaws', () => {
    for (const key of KEYS) for (const die of Object.keys(PEENS) as (keyof typeof PEENS)[]) {
      expect(measured[key][die], `${key} ${die}`).toBeGreaterThan(PART.throughM);
      expect(PARTING_WEB_M[key][die], `${key} ${die}`).toBeCloseTo(Math.ceil(measured[key][die] * 1e4 - 1e-6) / 1e4, 9);
    }
  });

  it('lies between the parting thickness and the 3 mm a hammer finishes: no guide at 3 mm is ever warned of', () => {
    for (const key of KEYS) for (const die of Object.keys(PEENS) as (keyof typeof PEENS)[]) {
      expect(PARTING_WEB_M[key][die]).toBeGreaterThan(PART.throughM);
      expect(PARTING_WEB_M[key][die]).toBeLessThan(STRIKE.minThicknessM);
    }
    // A heavier cap never warns later than a lighter one.
    for (const die of Object.keys(PEENS) as (keyof typeof PEENS)[]) {
      expect(PARTING_WEB_M[2][die]).toBeGreaterThanOrEqual(PARTING_WEB_M[1][die]);
      expect(PARTING_WEB_M[3][die]).toBeGreaterThanOrEqual(PARTING_WEB_M[2][die]);
    }
  });
});
