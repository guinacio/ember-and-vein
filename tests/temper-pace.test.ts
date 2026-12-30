/**
 * docs/18 T1: on a working-fire plate (479 °C) a 30 × 4 mm high-carbon blade runs from golden straw to bronze in about
 * 2.5 s and lifting it off does not stop it, so the plate prompt names the colour and the one it is turning to, read
 * through the real sim core.
 */
import { describe, expect, it } from 'vitest';
import { BILLET, STEELS, TEMP_K } from '../src/contracts/constants';
import { FINISH, type Workpiece } from '../src/contracts/workpiece';
import { createHands } from '../src/core/stations/hands';
import { createRoam } from '../src/core/stations/roam';
import type { StationFrame } from '../src/core/stations/station';
import { newPiece } from '../src/core/workpiece';
import { forge } from '../src/forge';
import { TANG_GRIP } from '../src/game/grip';
import { placementFor } from '../src/game/session';
import {
  COLOURS_RUN, COLOURS_RUN_ABOVE_K, colourWords, LIFT_HOT_REMARK, plateLiftRemark, plateReading, plateTail,
} from '../src/game/temper';
import { SimEngine } from '../src/sim/simCore';
import { PLATE } from '../src/sim/tuning';

const N = BILLET.stations, R = BILLET.radial;

/** A 30 × 4 mm high-carbon blade quenched hard in oil, ground bright all over, laid on a plate under a fire at `bedK`. */
function onPlate(bedK: number) {
  const shape = forge.createStock({ lengthM: 0.3, widthM: 0.03, thicknessM: 0.004 });
  const sim = new SimEngine();
  sim.handle({ type: 'reset', geometry: forge.summarize(shape), carbonPct: STEELS.highCarbon.carbonPct });
  sim.bar.surfaceK.fill(1123); sim.bar.coreK.fill(1123); sim.phases.austenite.fill(1); sim.phases.peakAustenite.fill(1);
  sim.handle({ type: 'placement', placement: { medium: 'oil', from01: 0, to01: 1, airSpeed: 0 } });
  for (let t = 0; t < 600 && Math.max(...sim.bar.surfaceK, ...sim.bar.coreK) > 345; t += 0.05) sim.step();
  sim.hearth.lit = true; sim.hearth.fire01 = 1; sim.hearth.bedK = bedK; sim.hearth.flow01 = 0;
  sim.plateK = TEMP_K.ambient + PLATE.gain * (bedK - TEMP_K.ambient);
  sim.handle({ type: 'placement', placement: placementFor('plate', 0, TANG_GRIP, 0.3) });
  const surface = { finish: new Uint8Array(N * R).fill(FINISH.ground) };
  return { sim, read: () => { const s = sim.snapshot(); return { s, r: plateReading(shape, surface, TANG_GRIP, s.oxide01, s.plateK) }; } };
}

describe('the plate names the colour and the one it is turning to, and counts no seconds (round 6 F2)', () => {
  /** The words, one after another, on a plate left to itself for `forS`. */
  const wordsOver = (bedK: number, forS: number) => {
    const { sim, read } = onPlate(bedK);
    const said: string[] = [];
    for (let t = 0; t < forS; t += 0.05) {
      sim.step();
      const words = plateTail(read().r).split(' · ')[0]!;
      if (said.at(-1) !== words) said.push(words);
    }
    return said;
  };
  const ORDER = ['no colour yet', 'pale straw', 'pale straw, turning golden straw', 'golden straw', 'golden straw, turning bronze', 'bronze',
    'bronze, turning purple', 'purple', 'purple, turning blue', 'blue', 'blue, turning grey-blue', 'grey-blue', 'grey-blue, turning past blue', COLOURS_RUN];

  it.each([[1500, 'a working fire'], [1000, 'a banked fire, cooling']] as const)('at a bed of %s K (%s) the words only ever go on', (bedK, _fire) => {
    const said = wordsOver(bedK, 120);
    const at = said.map((words) => ORDER.indexOf(words));
    expect(at, said.join(' | ')).not.toContain(-1);
    expect(at).toEqual([...at].sort((x, y) => x - y));
    expect(said.length).toBeGreaterThan(3);
    expect(said.join()).not.toMatch(/\d/);
  });

  it('names the next colour in the later half of a band', () => {
    expect(colourWords(0.23)).toBe('golden straw');
    expect(colourWords(0.27)).toBe('golden straw, turning bronze');
    expect(colourWords(0.9)).toBe('grey-blue, turning past blue');
    expect(colourWords(0.02)).toBe('no colour yet');
    expect(plateTail({ bright01: 1, oxide01: 0.27, plateK: 753.15, brightOff: 0, hardOffM: 0 })).toBe('golden straw, turning bronze · plate 480 °C');
  });
});

describe('the plate in the roam controller (T1)', () => {
  function rig() {
    const roam = createRoam({
      world: { colliders: [], walkBounds: { minX: -3, maxX: 3, minZ: -3, maxZ: 3 } } as never,
      player: { x: 0, z: 0, yaw: 0, pitch: 0 }, billet: { place() {} }, hands: createHands(), findTarget: () => null, plunge: () => 'edge',
    });
    const shape = forge.createStock({ lengthM: 0.3, widthM: 0.03, thicknessM: 0.004 });
    const piece: Workpiece = { ...newPiece('highCarbon'), shape, surface: { ...newPiece().surface, finish: new Uint8Array(N * R).fill(FINISH.ground) } };
    const frame = (sim: SimEngine, location: StationFrame['location'], press?: string): StationFrame => ({
      dtS: 1 / 60, timeS: 0, active: true, camera: {} as never, lit: true, location, target: 'plate', piece,
      snapshot: sim.snapshot(),
      input: {
        look: () => ({ dx: 0, dy: 0 }), pressed: (code: string) => code === press, held: () => false,
        leftHeld: () => false, leftPressed: () => false, wheelDelta: () => 0,
      } as never,
    });
    return { roam, frame, piece };
  }

  it('the prompt carries the colour and the plate\'s heat', () => {
    const { sim } = onPlate(1500);
    const { roam, frame } = rig();
    for (let t = 0; t < 14; t += 0.05) sim.step();
    roam.step(frame(sim, 'plate'));
    expect(roam.hud(frame(sim, 'plate')).prompt).toMatch(/   ·   (pale|golden) straw(, turning (golden straw|bronze))? · plate 4\d\d °C$/);
  });

  it('lifted off the plate still hot, it is told the colours keep running; cold, nothing is said', () => {
    const { sim } = onPlate(1500);
    const { roam, frame } = rig();
    for (let t = 0; t < 14; t += 0.05) sim.step();
    expect(Math.max(...sim.snapshot().surfaceK)).toBeGreaterThan(COLOURS_RUN_ABOVE_K);
    const lift = roam.step(frame(sim, 'plate', 'KeyE')).effects;
    expect(lift).toContainEqual({ type: 'move', to: 'held' });
    expect(lift).toContainEqual({ type: 'remark', text: LIFT_HOT_REMARK });
    expect(LIFT_HOT_REMARK).toBe('The colours keep running while it is hot — dip it in the tub to stop them.');
    sim.bar.surfaceK.fill(COLOURS_RUN_ABOVE_K - 20);
    sim.tick += 1;
    expect(roam.step(frame(sim, 'plate', 'KeyE')).effects.filter((e) => e.type === 'remark')).toEqual([]);
  });

  it('is not said of a scaled bar, which shows no colours to run', () => {
    expect(plateLiftRemark({ bright01: 0, oxide01: 0.3, plateK: 750, brightOff: 0, hardOffM: 0 }, 700)).toBeNull();
    expect(plateLiftRemark({ bright01: 1, oxide01: 0.3, plateK: 750, brightOff: 0, hardOffM: 0 }, 700)).toBe(LIFT_HOT_REMARK);
  });
});
