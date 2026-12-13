/**
 * M5 x M6, once both have merged: the bench tools read the hardness M5 computes, and the grindstone's friction heat
 * draws M5's temper (docs/11 "Grinding burns the temper"; docs/14 "the file test", and the exit check that waited on
 * M5). Neither needs code of its own: the file reads `SimSnapshot.hardnessHRC`, and the phases follow the surface
 * temperature the friction raises.
 */
import { describe, expect, it } from 'vitest';
import { SIM, STOCK, TEMP_K } from '../src/contracts/constants';
import { hardestIn } from '../src/core/stations/bench';
import { heatPerStation } from '../src/core/stations/grindstone';
import { newPiece } from '../src/core/workpiece';
import { forge } from '../src/forge';
import { stationsIn } from '../src/forge/bench';
import { GRIND, isWet, newGrind, stepGrind, type GrindIntents } from '../src/game/stations/grindstone';
import { bandOf, newVise, stepVise, type ViseFacts, type ViseIntents, type ViseState } from '../src/game/stations/vise';
import type { SimEngine } from '../src/sim/simCore';
import { bladeSummary, coolIn, lightFire, newBar, place, run, soak } from './helpers/heatTreat';

const DT = 1 / 60;
/** The bar the stations measure: the stock's 48 stations over its 30 cm, as the blade summary has them. */
const piece = newPiece('highCarbon');
const lengthM = forge.lengthM(piece.shape);
expect(lengthM).toBeCloseTo(STOCK.lengthM, 6);

/** A high-carbon blade, 30 mm wide and 4 mm thick unless given, austenitized and water-quenched: fully hard. */
function hardenedBlade(thicknessM = 0.004): SimEngine {
  const sim = newBar('highCarbon', bladeSummary(0.03, thicknessM));
  lightFire(sim);
  soak(sim, 1080, 10);
  coolIn(sim, 'water');
  place(sim, 'air');
  return sim;
}

const mean = (values: ArrayLike<number>, stations: number[]) => stations.reduce((sum, i) => sum + values[i]!, 0) / stations.length;

describe('the file reads the hardness M5 computes', () => {
  const idle: ViseIntents = { take: false, digit: null, slide: 0, turn: 0, tilt: 0, fine: false, alongPx: 0, held: false };
  const facts = (hardnessHRC: number): ViseFacts =>
    ({ dtS: DT, lengthM, hasSnapshot: true, hardnessHRC, throughM: 0.005, drillBlocked: null });

  /** One full push of the file at the work point, with the hardness the vise controller would read there. */
  function fileStroke(sim: SimEngine) {
    let state: ViseState = newVise(lengthM);
    expect(state.tool).toBe('file');
    const band = bandOf(state);
    const hardnessHRC = hardestIn(piece, sim.snapshot(), band.fromM, band.toM);
    const works: NonNullable<ReturnType<typeof stepVise>['work']>[] = [];
    const remarks: string[] = [];
    for (let frame = 0; frame < 120; frame++) {
      const out = stepVise(state, { ...idle, held: frame < 100 }, facts(hardnessHRC));
      state = out.state;
      if (out.work) works.push(out.work);
      for (const e of out.effects) if (e.type === 'remark') remarks.push(e.text);
    }
    return { hardnessHRC, works, remarks };
  }

  it('bites annealed high-carbon stock', () => {
    const stroke = fileStroke(newBar('highCarbon', bladeSummary()));
    console.log(`annealed stock under the file: ${stroke.hardnessHRC.toFixed(1)} HRC`);
    expect(stroke.hardnessHRC).toBeLessThan(30);
    expect(stroke.works).toHaveLength(1);
    const work = stroke.works[0]!;
    expect(work.kind).toBe('abrade');
    expect(work.kind === 'abrade' && work.depthM).toBeGreaterThan(0);
  });

  it('skates on the same blade once it is hardened', () => {
    const stroke = fileStroke(hardenedBlade());
    console.log(`hardened blade under the file: ${stroke.hardnessHRC.toFixed(1)} HRC`);
    // M5's hardness, not the annealed placeholder the shared base sent.
    expect(stroke.hardnessHRC).toBeGreaterThan(60);
    expect(stroke.works).toHaveLength(0);
    expect(stroke.remarks).toContain('The file skates. This steel is hard.');
  });
});

describe('grinding heat draws the temper', () => {
  /**
   * Grind a hardened blade at the wheel's work point for `seconds`, treading briskly and bearing down, with the
   * worker ticking alongside; then let it cool in the air. The rule's friction goes to the worker as the applier
   * sends it. The worker lumps a station's whole section, so the heat spreads over the blade's full width and
   * thickness rather than flashing at an edge: a thin blade and a long, hard grind are what it takes.
   */
  function grind(water01: number, seconds: number, thicknessM: number) {
    const sim = hardenedBlade(thicknessM);
    let state = { ...newGrind(lengthM), water01 };
    const band = stationsIn(piece.shape, state.aimM - GRIND.halfBandM, state.aimM + GRIND.halfBandM)
      .filter((b) => b.overlapM > 0.5 * piece.shape.ds[b.station]!).map((b) => b.station);
    const before = mean(sim.snapshot().hardnessHRC, band);
    let peakK = 0;
    let sentJ = 0;
    for (let t = 0; t < seconds; t += SIM.dt) {
      const intents: GrindIntents = {
        take: false, pedal: t % 0.7 < 0.35, press: t > 3, fine: t > 3, alongPx: 0, tilt: 0, turn: 0, fill: false,
      };
      const hardnessHRC = hardestIn(piece, sim.snapshot(), state.aimM - GRIND.halfBandM, state.aimM + GRIND.halfBandM);
      const out = stepGrind(state, intents, { dtS: SIM.dt, lengthM, hasSnapshot: true, hardnessHRC });
      state = out.state;
      if (out.heat) {
        sentJ += out.heat.joules;
        sim.handle({ type: 'friction', heatJ: heatPerStation(piece.shape, out.heat.fromM, out.heat.toM, out.heat.joules) });
      }
      sim.step();
      peakK = Math.max(peakK, ...band.map((i) => sim.bar.surfaceK[i]!));
    }
    const stillWet = isWet(state);
    run(sim, 180);
    const after = mean(sim.snapshot().hardnessHRC, band);
    const tang = mean(sim.snapshot().hardnessHRC, [4, 5, 6]);
    return { before, after, peakK, sentJ, tang, stillWet };
  }

  const report = (label: string, r: ReturnType<typeof grind>, seconds: number) =>
    console.log(`${label}: ${(r.sentJ / seconds).toFixed(1)} W into the steel, peak ${r.peakK.toFixed(0)} K, ` +
      `${r.before.toFixed(1)} -> ${r.after.toFixed(1)} HRC under the wheel, ${r.tang.toFixed(1)} HRC at the tang`);

  it('two and a half minutes dry and borne down on a 2 mm blade draw the temper; a wet wheel much less', () => {
    const seconds = 150;
    const dry = grind(0, seconds, 0.002);
    const wet = grind(1, seconds, 0.002);
    report('dry', dry, seconds);
    report('wet', wet, seconds);
    expect(dry.before).toBeGreaterThan(60);
    // Dry: the edge runs hot and loses its hardness.
    expect(dry.peakK).toBeGreaterThan(TEMP_K.ambient + 250);
    expect(dry.before - dry.after).toBeGreaterThan(5);
    // Away from the wheel the blade keeps its hardness.
    expect(dry.tang).toBeGreaterThan(dry.before - 1);
    // Wet the whole time (the trough has not run dry): far less heat, and far less of the temper drawn.
    expect(wet.stillWet).toBe(true);
    expect(wet.sentJ).toBeLessThan(dry.sentJ * 0.25);
    expect(wet.peakK - TEMP_K.ambient).toBeLessThan((dry.peakK - TEMP_K.ambient) * 0.5);
    expect(wet.before - wet.after).toBeLessThan((dry.before - dry.after) * 0.25);
    // Five minutes of simulated grinding: about 6 s when every test file runs at once.
  }, 30_000);
});
