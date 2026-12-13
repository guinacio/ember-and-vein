/** The grindstone controller between visits (lead review regressions for M6). */
import { describe, expect, it } from 'vitest';
import { createGrindstone } from '../src/core/stations/grindstone';
import { newPiece } from '../src/core/workpiece';
import { TREADLE } from '../src/game/treadle';

function rig() {
  const shown: { angleRad: number; pedal01: number; water01: number }[] = [];
  const world = { bench: { setGrindstone: (s: (typeof shown)[number]) => shown.push({ ...s }) } };
  const grind = createGrindstone({ world: world as never, billet: {} as never, sound: () => {} });
  let pedal = false, fill = false;
  const input = {
    pressed: (key: string) => key === 'KeyT' && fill,
    held: (key: string) => key === 'Space' && pedal,
    leftHeld: () => false,
    look: () => ({ dx: 0, dy: 0 }),
    wheel: () => 0,
  };
  const piece = newPiece();
  const frame = (timeS: number, dtS = 1 / 60) => ({ dtS, timeS, active: true, input, piece, snapshot: null }) as never;
  let t = 0;
  const pedalFor = (seconds: number) => {
    for (const end = t + seconds; t < end; t += 1 / 60) {
      pedal = t % 0.85 < 0.4;
      fill = false;
      grind.step(frame(t));
    }
    pedal = false;
  };
  const fillTrough = () => {
    fill = true;
    grind.step(frame(t));
    fill = false;
  };
  const wheel = () => (grind.debugState!() as { wheel01: number }).wheel01;
  const trough = () => (grind.debugState!() as { trough01: number }).trough01;
  return { grind, frame, pedalFor, fillTrough, wheel, trough, shown, piece, now: () => t };
}

describe('the grindstone between visits', () => {
  it('runs down on screen while the smith works elsewhere', () => {
    const r = rig();
    r.grind.enter(r.frame(0), 'roam');
    r.pedalFor(6);
    const spinning = r.wheel();
    expect(spinning).toBeGreaterThan(0.3);
    r.grind.exit(r.frame(r.now()));
    const before = r.shown.length;
    for (let k = 0; k < 60 * 5; k++) r.grind.idle(1 / 60);
    expect(r.wheel()).toBeCloseTo(spinning * Math.exp(-5 / TREADLE.spinDownS), 3);
    // The prop was told each frame, and its angle kept advancing.
    const frames = r.shown.slice(before);
    expect(frames.length).toBeGreaterThan(250);
    expect(frames.at(-1)!.angleRad).toBeGreaterThan(frames[0]!.angleRad);
  });

  it('does not count paused time as time away', () => {
    const r = rig();
    r.grind.enter(r.frame(0), 'roam');
    r.pedalFor(6);
    const spinning = r.wheel();
    r.grind.exit(r.frame(r.now()));
    // A long pause: game time moves on, but no frame of play passes, so the engine never calls idle.
    r.grind.enter(r.frame(r.now() + 600), 'roam');
    expect(r.wheel()).toBeCloseTo(spinning, 9);
  });

  it('keeps the wheel turning and the water across fresh stock', () => {
    const r = rig();
    r.grind.enter(r.frame(0), 'roam');
    r.fillTrough();
    r.pedalFor(6);
    const wheel = r.wheel(), trough = r.trough();
    expect(wheel).toBeGreaterThan(0.3);
    r.grind.reset(r.piece);
    expect(r.wheel()).toBe(wheel);
    expect(r.trough()).toBe(trough);
  });
});
