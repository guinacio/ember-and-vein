/** Walking on a `WalkSpace`: the smithy's flat boxes walk exactly as before, and uneven ground steps, drops and crouches. */
import { describe, expect, it } from 'vitest';
import { BODY, type WalkSpace } from '../src/contracts/place';
import type { FloorBox } from '../src/contracts/world';
import { floorBoxes, isBlocked, PLAYER, stepPlayer, type MoveInput } from '../src/game/movement';
import { COLLIDERS, ROOM } from '../src/world';
import { mulberry32 } from '../src/world/rng';

/** `stepPlayer` as it was before `WalkSpace`, copied word for word: the reference for the flat smithy. */
function stepPlayerBefore(
  from: { x: number; z: number },
  yaw: number,
  input: MoveInput,
  dtS: number,
  colliders: readonly FloorBox[],
  bounds: FloorBox,
): { x: number; z: number; speed: number } {
  const length = Math.hypot(input.forward, input.strafe);
  if (length === 0 || dtS <= 0) return { x: from.x, z: from.z, speed: 0 };

  const step = (PLAYER.speed * dtS) / Math.max(length, 1);
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  const dx = (-sin * input.forward + cos * input.strafe) * step;
  const dz = (-cos * input.forward - sin * input.strafe) * step;

  // A player already inside a collider must still be able to walk out.
  const stuck = isBlocked(from.x, from.z, colliders, bounds);
  let { x, z } = from;
  if (stuck || !isBlocked(x + dx, z, colliders, bounds)) x += dx;
  if (stuck || !isBlocked(x, z + dz, colliders, bounds)) z += dz;

  return { x, z, speed: Math.hypot(x - from.x, z - from.z) / dtS };
}

describe('the smithy floor', () => {
  const bounds: FloorBox = { minX: ROOM.minX, maxX: ROOM.maxX, minZ: ROOM.minZ, maxZ: ROOM.maxZ };
  const smithy = floorBoxes(COLLIDERS, bounds);

  it('walks bit for bit as it did before WalkSpace, from anywhere, stuck in a prop or not', () => {
    const rng = mulberry32(7);
    const between = (min: number, max: number) => min + (max - min) * rng();
    const seen = { free: 0, slid: 0, stuck: 0 };
    let differed = 0;
    for (let walk = 0; walk < 400; walk++) {
      // Starts are anywhere in the room and a little beyond it, so many are inside a prop or a wall.
      let was = { x: between(-3.3, 3.3), z: between(-2.7, 2.7) };
      let now = { ...was, y: 0 };
      let yaw = between(-7, 7);
      for (let i = 0; i < 250; i++) {
        yaw += between(-0.2, 0.2);
        const input = { forward: Math.round(between(-1, 1)), strafe: Math.round(between(-1, 1)) };
        const dtS = rng() < 0.05 ? 0 : between(0.001, 0.05);
        if (isBlocked(was.x, was.z, COLLIDERS, bounds)) seen.stuck++;
        const before = stepPlayerBefore(was, yaw, input, dtS, COLLIDERS, bounds);
        const after = stepPlayer(now, yaw, input, dtS, smithy);
        const same = Object.is(after.x, before.x) && Object.is(after.z, before.z) && Object.is(after.speed, before.speed);
        if (!same || after.y !== 0 || after.crouching) differed++;
        if (before.speed > 0) seen[before.speed > PLAYER.speed * 0.999 ? 'free' : 'slid']++;
        was = before;
        now = after;
      }
    }
    expect(differed).toBe(0);
    // The walks really did cover the open floor, sliding along props, and walking out of them.
    expect(Math.min(seen.free, seen.slid, seen.stuck)).toBeGreaterThan(1000);
  });
});

/** Ground that varies along x only: surfaces with a height span of open air above each, and walls at no floor. */
function ground(at: (x: number) => { floorY: number; roofY: number }[]): WalkSpace {
  return {
    floorAt(x, _z, fromY) {
      const reachable = at(x).map((s) => s.floorY).filter((y) => y <= fromY + BODY.stepM + 1e-9 && y >= fromY - 3);
      return reachable.length ? Math.max(...reachable) : null;
    },
    blocked: (x, _z, y, heightM) => !at(x).some((s) => y >= s.floorY - 1e-9 && y + heightM <= s.roofY + 1e-9),
  };
}

describe('uneven ground', () => {
  const OPEN = 10;
  /** Walks toward +X (yaw -90°) for `seconds` from x = 0. */
  function walkEast(space: WalkSpace, seconds = 1, y = 0) {
    let body = { x: 0, y, z: 0, speed: 0, crouching: false };
    for (let t = 0; t < seconds; t += 1 / 60) body = stepPlayer(body, -Math.PI / 2, { forward: 1, strafe: 0 }, 1 / 60, space);
    return body;
  }

  it('climbs a step of 0.3 m, and not a higher one', () => {
    const step = (heightM: number) => ground((x) => [{ floorY: x > 0.5 ? heightM : 0, roofY: OPEN }]);
    expect(walkEast(step(BODY.stepM))).toMatchObject({ y: BODY.stepM, crouching: false });
    const stopped = walkEast(step(BODY.stepM + 0.01));
    expect(stopped.y).toBe(0);
    expect(stopped.x).toBeLessThanOrEqual(0.5);
    expect(stopped.speed).toBeCloseTo(0, 12);
  });

  it('follows the floor down, and stops where there is none', () => {
    const drop = ground((x) => (x > 1 ? [] : [{ floorY: x > 0.5 ? -2 : 0, roofY: OPEN }]));
    const at = walkEast(drop, 2);
    expect(at.y).toBe(-2);
    expect(at.x).toBeGreaterThan(0.9);
    expect(at.x).toBeLessThanOrEqual(1);
  });

  it('crouches under a low roof, stands up past it, and is stopped by one too low to crouch under', () => {
    const tunnel = (heightM: number) => ground((x) => [{ floorY: 0, roofY: x > 0.5 && x < 1.5 ? heightM : OPEN }]);
    expect(walkEast(tunnel(1.5), 0.5)).toMatchObject({ crouching: true, y: 0 });
    expect(walkEast(tunnel(1.5), 1)).toMatchObject({ crouching: false });
    expect(walkEast(tunnel(BODY.standingM), 0.5).crouching).toBe(false);
    expect(walkEast(tunnel(BODY.crouchedM), 0.5).crouching).toBe(true);
    const stopped = walkEast(tunnel(BODY.crouchedM - 0.01));
    expect(stopped.x).toBeLessThanOrEqual(0.5);
    expect(stopped.crouching).toBe(false);
  });

  it('keeps the floor and the crouch while standing still', () => {
    const still = (space: WalkSpace, y: number) => stepPlayer({ x: 0, y, z: 0 }, 0, { forward: 0, strafe: 0 }, 1 / 60, space);
    expect(still(ground(() => [{ floorY: -1, roofY: OPEN }]), 0)).toEqual({ x: 0, y: -1, z: 0, speed: 0, crouching: false });
    expect(still(ground(() => [{ floorY: 0, roofY: 1.4 }]), 0)).toMatchObject({ y: 0, crouching: true });
    expect(still(ground(() => []), 2)).toMatchObject({ y: 2, crouching: false });
  });

  it('walks out of something solid, but not off the floor', () => {
    const buried = ground((x) => (x < -0.5 ? [] : [{ floorY: 0, roofY: x < 0.5 ? 0.5 : OPEN }]));
    expect(walkEast(buried).x).toBeGreaterThan(1);
    let body = { x: 0, y: 0, z: 0, speed: 0, crouching: false };
    for (let i = 0; i < 60; i++) body = stepPlayer(body, Math.PI / 2, { forward: 1, strafe: 0 }, 1 / 60, buried);
    expect(body.x).toBeGreaterThanOrEqual(-0.5);
  });
});

describe('where a place asks for a sidestep', () => {
  const post = { x: 0, z: 0, r: 0.12 };
  /** One post on an open floor, and a wall 2 m past it that runs askew. */
  const standing = (sidesteps?: boolean): WalkSpace => ({
    floorAt: () => 0,
    blocked: (x, z) => Math.hypot(x - post.x, z - post.z) < post.r + PLAYER.radius || x + 0.5 * z > 2,
    ...(sidesteps ? { sidesteps } : {}),
  });
  /** Straight at the middle of the post from 1 m off, `s` seconds long. */
  const at = (headingRad: number, s: number, walk: WalkSpace, asideM = 0) => {
    const dir = { x: -Math.sin(headingRad), z: -Math.cos(headingRad) };
    let body = { x: -dir.x - dir.z * asideM, y: 0, z: -dir.z + dir.x * asideM };
    for (let i = 0; i < s * 60; i++) body = stepPlayer(body, headingRad, { forward: 1, strafe: 0 }, 1 / 60, walk);
    return { ...body, pastM: body.x * dir.x + body.z * dir.z };
  };

  it('nobody sticks at a post, from any side', () => {
    let stuck = 0;
    for (let k = 0; k < 48; k++) {
      for (const asideM of [-0.1, 0, 0.1]) {
        const heading = (k / 48) * 2 * Math.PI;
        expect(at(heading, 2, standing(true), asideM).pastM, `${k}, ${asideM} m aside`).toBeGreaterThan(0.36);
        if (at(heading, 2, standing(), asideM).pastM < 0) stuck++;
      }
    }
    expect(stuck).toBeGreaterThan(0);
  });

  it('a wall that runs askew is walked along, whichever way it runs, but never over an edge', () => {
    /** Four seconds at a wall 1 m off whose face is turned by `askewRad`; the ground ends 0.5 m to either side, or goes on. */
    const along = (headingRad: number, askewRad: number, edge: boolean) => {
      const dir = { x: -Math.sin(headingRad), z: -Math.cos(headingRad) }, n = { x: -Math.sin(headingRad + askewRad), z: -Math.cos(headingRad + askewRad) };
      const walk: WalkSpace = {
        floorAt: (x, z) => (edge && Math.abs(x * dir.z - z * dir.x) > 0.5 ? -2 : 0), blocked: (x, z) => x * n.x + z * n.z > 1, sidesteps: true,
      };
      let body = { x: 0, y: 0, z: 0, speed: 0, crouching: false };
      for (let i = 0; i < 240; i++) body = stepPlayer(body, headingRad, { forward: 1, strafe: 0 }, 1 / 60, walk);
      return { ...body, pastM: body.x * dir.x + body.z * dir.z };
    };
    for (let k = 0; k < 24; k++) {
      const heading = (k / 24) * 2 * Math.PI;
      for (const askew of [-1, -0.6, -0.4, 0.4, 0.6, 1]) expect(along(heading, askew, false).pastM, `${k}, ${askew}`).toBeGreaterThan(1.4);
    }
    // Due south the two axes alone never slide, so whatever moves the body aside is the sidestep.
    expect(along(0, 0.6, true).y).toBe(0);
  });

  it('straight at a wall one still stands, and does not creep along it', () => {
    const wall: WalkSpace = { floorAt: () => 0, blocked: (x) => x > 1, sidesteps: true };
    let body = { x: 0, y: 0, z: 0, speed: 0, crouching: false };
    for (let i = 0; i < 300; i++) body = stepPlayer(body, -Math.PI / 2, { forward: 1, strafe: 0 }, 1 / 60, wall);
    expect(body.speed).toBeCloseTo(0, 9);
    expect(Math.abs(body.z)).toBeLessThan(0.05);
  });
});
