import { describe, expect, it } from 'vitest';
import { BELLOWS, restingBellows, stepBellows, type BellowsState } from '../src/game/bellows';
import { HAMMERING, moveAim, newHammer, rebaseAim, release, startWindUp, stepHammer, tickHammer } from '../src/game/hammering';
import { floorBoxes, isBlocked, stepPlayer } from '../src/game/movement';
import { newSession, placementFor, promptFor, use, type SessionState } from '../src/game/session';
import { IMMERSION_FROM, STRIKE_ENERGY_J } from '../src/contracts/constants';

function pump(pressS: number, restS: number, seconds: number): number {
  const dt = 1 / 60;
  let state: BellowsState = restingBellows;
  let sum = 0;
  let count = 0;
  for (let t = 0; t < seconds; t += dt) {
    state = stepBellows(state, t % (pressS + restS) < pressS, dt);
    if (t > seconds / 2) {
      sum += state.flow01;
      count += 1;
    }
  }
  return sum / count;
}

describe('bellows', () => {
  it('a relaxed rhythm gives a good steady flow', () => {
    const flow = pump(0.6, 0.5, 20);
    expect(flow).toBeGreaterThan(0.55);
    expect(flow).toBeLessThan(0.85);
  });

  it('frantic pumping over-delivers', () => {
    expect(pump(1 / BELLOWS.pressRate, 1 / BELLOWS.riseRate, 20)).toBeGreaterThan(1);
  });

  it('holding the handle down delivers one puff and then dies away', () => {
    expect(pump(60, 0.01, 20)).toBeLessThan(0.05);
  });
});

describe('session', () => {
  const lit: SessionState = { location: 'rack', lit: true };

  it('lights the hearth before anything goes in it', () => {
    const { state, action } = use(newSession, 'hearth');
    expect(action).toEqual({ type: 'ignite' });
    expect(state.lit).toBe(true);
  });

  it('carries the bar around the full loop', () => {
    let state = lit;
    const seen: string[] = [];
    for (const target of ['rack', 'hearth', 'hearth', 'anvil', null, 'tub', 'tub', 'rack'] as const) {
      state = use(state, target).state;
      seen.push(state.location);
    }
    expect(seen).toEqual(['held', 'hearth', 'held', 'anvil', 'held', 'tub', 'held', 'rack']);
  });

  it('ignores stations the bar is not at', () => {
    expect(use(lit, 'tub').action).toBeNull();
    expect(use(lit, 'bellows').action).toBeNull();
    expect(use(lit, null).action).toBeNull();
    expect(promptFor(lit, 'tub')).toBeNull();
  });

  it('names the anvil keys by what they do: A / D slide along, W / S push across', () => {
    const prompt = promptFor({ location: 'anvil', lit: true }, null)!;
    expect(prompt).toContain('A / D slide along');
    expect(prompt).toContain('W / S push across');
    expect(prompt).not.toContain('WASD');
  });

  // docs/18 U12: the prompt never said the mouse aims, and A / D, which slide the bar, read as the aim.
  it('starts the anvil prompt with the mouse aim, finished or not', () => {
    expect(promptFor({ location: 'anvil', lit: true }, null)).toMatch(/^Mouse aim   ·   LMB strike   ·   /);
    expect(promptFor({ location: 'anvil', lit: true }, null, true)).toMatch(/^Mouse aim   ·   /);
  });

  it('maps locations to what the solver sees', () => {
    expect(placementFor('hearth', 3)).toEqual({ medium: 'hearth', from01: IMMERSION_FROM.hearth, to01: 1, airSpeed: 0 });
    expect(placementFor('held', 1.9)).toMatchObject({ medium: 'air', airSpeed: 1.9 });
    expect(placementFor('tub', 0).medium).toBe('water');
  });
});

describe('hammering', () => {
  const run = (windS: number) => {
    let state = startWindUp(newHammer(0.3));
    state = stepHammer(state, windS).state;
    state = release(state);
    const hit = stepHammer(state, HAMMERING.downswingS + 0.001);
    return { hit, after: stepHammer(hit.state, 0.01) };
  };

  it('lands exactly once, with energy set by the wind-up', () => {
    const light = run(0.01);
    const heavy = run(5);
    expect(heavy.hit.impact?.energyJ).toBe(STRIKE_ENERGY_J.heavy);
    expect(light.hit.impact!.energyJ).toBeLessThan(STRIKE_ENERGY_J.light + 3);
    expect(heavy.after.impact).toBeNull();
  });

  // Regression: taking the bar mid wind-up left the charge arc on screen for good.
  it('puts the hammer down when the bar leaves the anvil, without landing a blow', () => {
    const winding = stepHammer(startWindUp(newHammer(0.3)), 0.4).state;
    const away = tickHammer(winding, 1 / 60, false);
    expect(away.state).toMatchObject({ phase: 'ready', charge01: 0 });
    expect(away.impact).toBeNull();
    const swinging = tickHammer(release(winding), HAMMERING.downswingS + 0.01, false);
    expect(swinging.impact).toBeNull();
    expect(tickHammer(release(winding), HAMMERING.downswingS + 0.01, true).impact).not.toBeNull();
  });

  it('keeps the aim on the bar, clear of the tongs', () => {
    const hammer = newHammer(0.3);
    expect(moveAim(hammer, 5, 0.3).aimM).toBeCloseTo(0.3);
    expect(moveAim(hammer, -5, 0.3).aimM).toBeCloseTo(HAMMERING.jawClearM);
    expect(moveAim(hammer, -5, 0.3, { end: 'tang', fromEndM: .05 }).aimM).toBeCloseTo(.05 + HAMMERING.jawClearM);
  });

  it('rebases the aim when the tang end falls off a bar held by the tip (review of strike v2 C, item 2)', () => {
    const tip = { end: 'tip', fromEndM: 0 } as const;
    // The aim was on the metal that fell: it goes to the new free end.
    expect(rebaseAim({ ...newHammer(0.3214), aimM: 0.12 }, 0.1238, 0.1976, tip).aimM).toBeCloseTo(0, 12);
    // Past the part: it moves by what fell, so it stays the same distance from the tongs.
    const before = 0.3214, removed = 0.1238, after = before - removed;
    const moved = rebaseAim({ ...newHammer(before), aimM: 0.2 }, removed, after, tip);
    expect(moved.aimM).toBeCloseTo(0.2 - removed, 12);
    expect(after - moved.aimM).toBeCloseTo(before - 0.2, 12);
    // Still clear of the jaws.
    expect(rebaseAim({ ...newHammer(before), aimM: 0.31 }, removed, after, tip).aimM).toBeCloseTo(after - HAMMERING.jawClearM, 12);
  });
});

describe('movement', () => {
  const bounds = { minX: -3, maxX: 3, minZ: -3, maxZ: 3 };
  const box = { minX: -0.5, maxX: 0.5, minZ: -1.5, maxZ: -1 };

  it('walks down -Z at yaw 0 and stops at a prop', () => {
    let pos = { x: 0, y: 0, z: 0 };
    for (let i = 0; i < 200; i++) pos = stepPlayer(pos, 0, { forward: 1, strafe: 0 }, 1 / 60, floorBoxes([box], bounds));
    expect(pos.z).toBeLessThan(-0.6);
    expect(isBlocked(pos.x, pos.z, [box], bounds)).toBe(false);
  });

  it('does not move faster diagonally', () => {
    const moved = stepPlayer({ x: 0, y: 0, z: 0 }, 0, { forward: 1, strafe: 1 }, 0.1, floorBoxes([], bounds));
    const straight = stepPlayer({ x: 0, y: 0, z: 0 }, 0, { forward: 1, strafe: 0 }, 0.1, floorBoxes([], bounds));
    expect(moved.speed).toBeCloseTo(straight.speed);
  });
});
