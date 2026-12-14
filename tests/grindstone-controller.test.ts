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
  const scroll = { notches: 0, shift: false };
  /** Space pressed and let go between two frames: never held at a frame, but down for one (input.ts `down`). */
  const tap = { on: false };
  const input = {
    pressed: (key: string) => (key === 'KeyT' && fill) || (key === 'Space' && tap.on),
    held: (key: string) => (key === 'Space' && pedal) || (key === 'ShiftLeft' && scroll.shift),
    down: (key: string) => key === 'Space' && (pedal || tap.on),
    leftHeld: () => false,
    look: () => ({ dx: 0, dy: 0 }),
    wheelDelta: () => scroll.notches,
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
  /** Scrolls `perFrame` notches on each of `frames` frames, then lets go. */
  const scrollFor = (perFrame: number, frames = 1) => {
    for (let k = 0; k < frames; k++, t += 1 / 60) {
      scroll.notches = perFrame;
      grind.step(frame(t));
    }
    scroll.notches = 0;
  };
  const tiltDeg = () => ((grind.debugState!() as { grindTiltRad: number }).grindTiltRad * 180) / Math.PI;
  /** Taps Space once every `everyFrames` frames for `seconds`, each tap shorter than a frame. */
  const tapFor = (seconds: number, everyFrames: number) => {
    for (let k = 0; k < seconds * 60; k++, t += 1 / 60) {
      tap.on = k % everyFrames === 0;
      grind.step(frame(t));
    }
    tap.on = false;
  };
  return { grind, frame, pedalFor, fillTrough, tapFor, wheel, trough, shown, piece, scroll, scrollFor, tiltDeg, now: () => t };
}

// G1 (docs/18): the treadle read `held('Space')`, so a tap that went down and up between two frames trod nothing.
describe('the treadle', () => {
  it('counts a tap shorter than a frame as a frame trodden', () => {
    const r = rig();
    r.grind.enter(r.frame(0), 'roam');
    r.tapFor(3, 6);
    expect(r.wheel()).toBeGreaterThan(0.05);
  });
});

// G3 (docs/18): the tilt read `input.wheel()`, one step per scroll gesture (160 ms quiet window), so three quick
// notches tilted 5°, not 15°. It now counts every notch.
describe('the grindstone tilt counts every wheel notch', () => {
  const after = (scroll: (r: ReturnType<typeof rig>) => void) => {
    const r = rig();
    r.grind.enter(r.frame(0), 'roam');
    scroll(r);
    return r.tiltDeg();
  };

  it('tilts a step per notch, however close together the notches come', () => {
    expect(after((r) => r.scrollFor(3))).toBeCloseTo(15, 9);
    expect(after((r) => r.scrollFor(1, 3))).toBeCloseTo(15, 9);
    expect(after((r) => r.scrollFor(-2))).toBeCloseTo(-10, 9);
  });

  it('adds a trackpad\'s fractions up to whole steps, and pins 1.2 notches an event as the anvil roll does', () => {
    expect(after((r) => r.scrollFor(0.4, 3))).toBeCloseTo(5, 9);
    expect(after((r) => r.scrollFor(0.4, 2))).toBeCloseTo(0, 9);
    expect(after((r) => r.scrollFor(1.2, 5))).toBeCloseTo(30, 9);
  });

  it('takes fine steps with Shift', () => {
    expect(after((r) => {
      r.scroll.shift = true;
      r.scrollFor(1);
    })).toBeCloseTo(1, 9);
  });

  it('forgets a part-notch on leaving the wheel', () => {
    expect(after((r) => {
      r.scrollFor(0.6);
      r.grind.exit(r.frame(r.now()));
      r.grind.enter(r.frame(r.now()), 'roam');
      r.scrollFor(0.6);
    })).toBeCloseTo(0, 9);
  });
});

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
