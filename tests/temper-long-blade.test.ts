/**
 * docs/18 Q3: the plate touched a fixed 6-36 cm from the tongs, so the tip of a bar longer than 36 cm could never be
 * tempered, and the result line kept the untempered tip's hardness. A long bar now lies with its last 30 cm on the
 * plate (as the oil pot slides a long bar back), the result line gives a range, and hardened metal left off the plate
 * is named.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { Group, PerspectiveCamera, Scene, Vector3 } from 'three';
import { BILLET, PLATE_CONTACT_M, STEELS, STOCK, TEMP_K } from '../src/contracts/constants';
import type { SmithyWorld } from '../src/contracts/world';
import { FINISH } from '../src/contracts/workpiece';
import { createBilletRig } from '../src/core/billetRig';
import { quenchedStations, steelPoints } from '../src/core/stations/roam';
import { createWorkpieceStore, newPiece } from '../src/core/workpiece';
import { forge } from '../src/forge';
import { TANG_GRIP } from '../src/game/grip';
import { resultLine } from '../src/game/narration';
import { hardnessReading, resultRange } from '../src/game/quench';
import { placementFor } from '../src/game/session';
import { stepRoam, type RoamIntents, type RoamState } from '../src/game/stations/roam';
import {
  HARD_OFF_MIN_M, HARD_OFF_PLATE_REMARK, hardOffRemark, plateContactM, plateReading, plateWindow,
} from '../src/game/temper';
import { SimEngine } from '../src/sim/simCore';
import { PLATE as PLATE_HEAT } from '../src/sim/tuning';
import { createSmithy } from '../src/world';
import { PLATE } from '../src/world/layout';

const N = BILLET.stations, R = BILLET.radial;
const L = 0.418;
const TIP_GRIP = { end: 'tip', fromEndM: 0 } as const;

describe('where the plate touches (Q3)', () => {
  it('lays a 41.8 cm bar\'s last 30 cm on the plate, and a bar up to 36 cm as before', () => {
    expect(plateContactM(L)).toEqual({ fromM: expect.closeTo(0.118, 9), toM: L });
    const tang = plateWindow(TANG_GRIP, L);
    expect(tang.from01 * L).toBeCloseTo(0.118, 9);
    expect(tang.to01).toBe(1);
    const tip = plateWindow(TIP_GRIP, L);
    expect(tip.from01).toBe(0);
    expect(tip.to01 * L).toBeCloseTo(0.3, 9);
    // 30 cm: 6-30 cm, as it always was.
    expect(plateWindow(TANG_GRIP, 0.3)).toEqual({ from01: expect.closeTo(0.2, 9), to01: 1 });
    expect(plateContactM(PLATE_CONTACT_M.toM)).toEqual(PLATE_CONTACT_M);
    // The heat and the reading use the same span.
    expect(placementFor('plate', 0, TANG_GRIP, L)).toMatchObject(tang);
  });
});

/** A short sword blank: 35 × 5 mm, the first 9 cm a 12 × 8 mm tang (the investigators' Q3 probe). */
function sword() {
  const ds = new Float32Array(N).fill(L / N), area = new Float32Array(N), perimeter = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const tang = ((i + 0.5) / N) * L < 0.09;
    const [w, t] = tang ? [0.012, 0.008] : [0.035, 0.005];
    area[i] = w * t;
    perimeter[i] = 2 * (w + t);
  }
  return { ds, area, perimeter };
}

describe('a long blade tempered on the plate (Q3, through the sim core)', () => {
  const steel = steelPoints(STEELS['highCarbon'].carbonPct);
  const reading = (sim: SimEngine) =>
    hardnessReading(quenchedStations(sim.snapshot(), STEELS['highCarbon'].carbonPct, 'held'), { first: 0, last: N - 1 }, steel);
  const done = { worked: true, finished: true, decorativeGrip: false };

  function quenchedSword() {
    const sim = new SimEngine();
    sim.handle({ type: 'reset', geometry: sword(), carbonPct: STEELS.highCarbon.carbonPct });
    sim.bar.surfaceK.fill(1100); sim.bar.coreK.fill(1100); sim.phases.austenite.fill(1); sim.phases.peakAustenite.fill(1);
    sim.handle({ type: 'placement', placement: placementFor('oil', 0, TANG_GRIP, L) });
    for (let t = 0; t < 120; t += 0.05) sim.step();
    sim.handle({ type: 'placement', placement: placementFor('held', 0, TANG_GRIP, L) });
    for (let t = 0; t < 120; t += 0.05) sim.step();
    return sim;
  }

  /** 120 s on a plate over embers (about 270 °C), then a dip in the tub to stop the colours. */
  function temper(sim: SimEngine) {
    sim.hearth.lit = true; sim.hearth.fire01 = 1; sim.hearth.bedK = 970; sim.hearth.flow01 = 0;
    sim.plateK = TEMP_K.ambient + PLATE_HEAT.gain * (970 - TEMP_K.ambient);
    sim.handle({ type: 'placement', placement: placementFor('plate', 0, TANG_GRIP, L) });
    for (let t = 0; t < 120; t += 0.05) sim.step();
    sim.handle({ type: 'placement', placement: placementFor('tub', 0, TANG_GRIP, L) });
    for (let t = 0; t < 30; t += 0.05) sim.step();
    sim.handle({ type: 'placement', placement: placementFor('held', 0, TANG_GRIP, L) });
    for (let t = 0; t < 30; t += 0.05) sim.step();
  }

  it('tempers the tip, which stayed at 63 HRC when the plate stopped at 36 cm', () => {
    const sim = quenchedSword();
    const asQuenched = sim.snapshot().hardnessHRC[N - 1]!;
    expect(asQuenched).toBeGreaterThan(62);
    temper(sim);
    expect(sim.snapshot().hardnessHRC[N - 1]!).toBeLessThan(61);
  });

  it('the result line gives a range once a dry-ground patch has drawn part of it soft', () => {
    const sim = quenchedSword();
    temper(sim);
    // A dry grind at 20 cm: friction heat into three stations, past 400 °C.
    for (let k = 0; k < 40; k++) {
      const heatJ = new Float32Array(N);
      for (const i of [22, 23, 24]) heatJ[i] = 60;
      sim.handle({ type: 'friction', heatJ });
      sim.step();
    }
    for (let t = 0; t < 120; t += 0.05) sim.step();
    const range = resultRange(reading(sim))!;
    const line = resultLine('held', done, L, range.hardestHRC, range.softestHRC)!;
    const [, low, high] = /about (\d+)–(\d+) HRC$/.exec(line) ?? [];
    expect(Number(low)).toBeLessThanOrEqual(55);
    expect(Number(high)).toBeGreaterThan(Number(low));
  });

  it('an even piece still reads one number, and a soft one "soft"', () => {
    expect(resultLine('held', done, 0.3, 63.6, 62.8)).toBe('Finished  ·  30.0 cm  ·  Bare metal  ·  about 64 HRC');
    expect(resultLine('held', done, 0.3, 63.4, 57.2)).toBe('Finished  ·  30.0 cm  ·  Bare metal  ·  about 57–63 HRC');
    expect(resultLine('held', done, 0.3, 12, 12)).toBe('Finished  ·  30.0 cm  ·  Bare metal  ·  soft');
    expect(resultLine('held', done, 0.3, 63.6)).toBe('Finished  ·  30.0 cm  ·  Bare metal  ·  about 64 HRC');
  });
});

describe('hardened metal off the plate (Q3)', () => {
  const shape = forge.createStock({ lengthM: L, widthM: 0.035, thicknessM: 0.005 });
  const surface = { finish: new Uint8Array(N * R).fill(FINISH.ground) };
  const oxide = new Float32Array(N).fill(0.25);
  const warm = TEMP_K.ambient + 250;

  it('is measured off the plate and named, with no word of G', () => {
    const hard = new Float32Array(N).fill(0.9);
    const r = plateReading(shape, surface, TANG_GRIP, oxide, warm, hard);
    // Off the plate: the first 11.8 cm of the bar, by the tongs.
    expect(r.hardOffM).toBeCloseTo(0.118, 2);
    expect(hardOffRemark(r)).toBe(HARD_OFF_PLATE_REMARK);
    expect(HARD_OFF_PLATE_REMARK).toBe('Hardened metal near the tongs hangs off the plate — it will not temper there.');
    expect(HARD_OFF_PLATE_REMARK).not.toMatch(/\bG\b/);
    // Only the working end hardened (a tip-first dip): nothing hard off the plate, nothing said.
    const tipOnly = new Float32Array(N).map((_, i) => (i >= N / 2 ? 0.9 : 0));
    expect(hardOffRemark(plateReading(shape, surface, TANG_GRIP, oxide, warm, tipOnly))).toBeNull();
    // A cold plate says nothing; under HARD_OFF_MIN_M of it is not worth a word.
    expect(hardOffRemark({ ...r, plateK: TEMP_K.ambient })).toBeNull();
    expect(hardOffRemark({ ...r, hardOffM: HARD_OFF_MIN_M / 2 })).toBeNull();
  });

  it('is said through the roam rule, after the plate\'s own warnings', () => {
    const start: RoamState = { player: { x: 0, z: 0, yaw: 0, pitch: 0 }, pumping: false };
    const idle: RoamIntents = {
      inspect: false, use: false, lookDx: 0, lookDy: 0, forward: 0, strafe: 0, pumpHeld: false, pumpPressed: false,
      lookCloser: false,
    };
    const facts = (temper: Parameters<typeof hardOffRemark>[0]) => stepRoam(start, idle, {
      dtS: 1 / 60, location: 'plate', lit: true, target: null, colliders: [], walkBounds: { minX: -3, maxX: 3, minZ: -3, maxZ: 3 },
      temper,
    }).effects.filter((e) => e.type === 'remark');
    expect(facts({ bright01: 1, oxide01: 0.2, plateK: 520, brightOff: 0, hardOffM: 0.1 }))
      .toEqual([{ type: 'remark', key: 'hardOffPlate', everyS: 60, text: HARD_OFF_PLATE_REMARK }]);
    // A scaled bar is told that first.
    expect(facts({ bright01: 0, oxide01: 0.2, plateK: 520, brightOff: 0, hardOffM: 0.1 }).map((e) => e.key)).toEqual(['scaledPlate']);
  });
});

describe('the rig lays a long bar along the plate (Q3)', () => {
  let world: SmithyWorld;
  beforeAll(() => {
    world = createSmithy();
  }, 60_000);

  const overPlate = (p: Vector3) => p.x > PLATE.minX && p.x < PLATE.maxX && p.z > PLATE.minZ && p.z < PLATE.maxZ;

  it('slides a 42 cm bar back so its free end lies on the plate; stock lies as before', () => {
    for (const factor of [1, 1.4]) {
      const shape = structuredClone(newPiece().shape);
      shape.ds = shape.ds.map((d) => d * factor);
      const lengthM = STOCK.lengthM * factor;
      const store = createWorkpieceStore();
      store.load({ ...newPiece(), shape }, 'rack');
      const rig = createBilletRig({ ...world, scene: new Scene(), tongs: new Group(), patternTrim: world.patternTrim.clone(), reflectBar: () => {} }, store);
      rig.place('plate', new PerspectiveCamera(), 0);
      rig.mesh.updateWorldMatrix(true, false);
      const at = (s: number) => rig.mesh.localToWorld(new Vector3(s, 0, 0));
      const { fromM, toM } = plateContactM(lengthM);
      for (let s = fromM + 0.01; s <= toM - 0.01; s += 0.01) expect(overPlate(at(s)), `${factor}x at ${s.toFixed(2)} m`).toBe(true);
    }
  });
});
