/** M1 contact solver: where the bar rests on the anvil and what supports each station (docs/12). */
import { describe, expect, it } from 'vitest';
import type { BilletShape } from '../src/contracts/billet';
import { BILLET, STOCK } from '../src/contracts/constants';
import type { BarPose } from '../src/contracts/handling';
import type { Grip } from '../src/contracts/workpiece';
import { forge } from '../src/forge';
import {
  CONTACT_TOL_M, newRolledSection, patchAcross, pointOnBar, rollStation, slabSpans, solveContact, supportKind,
  surfaceAcross, surfaceAt, surfaceUnder,
} from '../src/game/contact';
import { TANG_GRIP } from '../src/game/grip';
import { ANVIL_HOME } from '../src/game/pose';
import { ANVIL_GEOMETRY as A } from '../src/world/layout';

const N = BILLET.stations;
const R = BILLET.radial;
const TIP: Grip = { end: 'tip', fromEndM: 0 };
const stock = () => forge.createStock(STOCK);
const narrow = () => forge.createStock({ lengthM: .3, widthM: .01, thicknessM: .01 });
const pose = (patch: Partial<BarPose> = {}): BarPose => ({ ...ANVIL_HOME, ...patch });
const kinds = (c: ReturnType<typeof solveContact>) => Array.from(c.support, supportKind);
const touching = (c: ReturnType<typeof solveContact>) => [...Array(N).keys()].filter((i) => c.contact01[i]! > 0);

/**
 * Independent check: every outline point of every station, densely along each slab, is on or above the anvil,
 * and (unless floating) something is within the tolerance of it.
 */
function checkRest(shape: BilletShape, grip: Grip, p: BarPose, roll: number) {
  const c = solveContact(shape, grip, p, roll, A);
  const near = new Float64Array(N), far = new Float64Array(N);
  slabSpans(shape, grip, near, far);
  const sec = newRolledSection();
  const cos = Math.cos(p.tiltRad), sin = Math.sin(p.tiltRad);
  let lowestGap = Infinity;
  for (let i = 0; i < N; i++) {
    rollStation(shape, i, roll, grip, sec);
    for (let k = 0; k <= 8; k++) {
      const a = near[i]! + (far[i]! - near[i]!) * (k / 8);
      for (let j = 0; j < R; j++) {
        for (let m = 0; m < 4; m++) {
          // Along each outline edge too, not only at its vertices.
          const n = (j + 1) % R, t = m / 4;
          const v = sec.vertical[j]! + (sec.vertical[n]! - sec.vertical[j]!) * t;
          const l = sec.lateral[j]! + (sec.lateral[n]! - sec.lateral[j]!) * t;
          const y = surfaceAt(A, p.x + a * cos + v * sin, p.z + l).y;
          if (y === -Infinity) continue;
          lowestGap = Math.min(lowestGap, c.heldY - a * sin + v * cos - y);
        }
      }
    }
  }
  return { c, lowestGap };
}

describe('anvil surfaces', () => {
  it('reads the face, its rounded edges, the step and the horn from AnvilGeometry', () => {
    expect(surfaceAt(A, 0, 0)).toEqual({ y: 0, kind: 1 });
    const edge = surfaceAt(A, 0, A.face.halfWidth - A.face.edgeRadius / 2);
    expect(supportKind(edge.kind)).toBe('nearEdge');
    expect(edge.y).toBeLessThan(0);
    expect(edge.y).toBeGreaterThan(-A.face.edgeRadius);
    expect(supportKind(surfaceAt(A, 0, -A.face.halfWidth + .001).kind)).toBe('farEdge');
    expect(surfaceAt(A, 0, A.face.halfWidth + .001).y).toBe(-Infinity);
    // M1 keeps the bar out of the holes, which the mesh draws covered (review #15).
    expect(surfaceAt(A, A.hardy.x, 0)).toEqual({ y: 0, kind: 1 });
    expect(surfaceAt(A, A.pritchel.x, 0)).toEqual({ y: 0, kind: 1 });
    expect(surfaceAt(A, (A.step.x0 + A.step.x1) / 2, 0)).toEqual({ y: A.step.topY, kind: 4 });
    const horn = surfaceAt(A, -.45, 0);
    expect(supportKind(horn.kind)).toBe('horn');
    expect(horn.y).toBeLessThan(A.step.topY);
    expect(surfaceAt(A, -.45, .2).y).toBe(-Infinity);
  });
});

describe('contact solver', () => {
  it('level on the face: rests on its flat, the tang end over the step', () => {
    const c = solveContact(stock(), TANG_GRIP, pose(), 0, A);
    expect(c.heldY).toBeCloseTo(STOCK.thicknessM / 2, 6);
    expect(c.floating).toBe(false);
    expect(c.overhangM).toBeCloseTo(0, 6);
    const k = kinds(c);
    // Stock starts 5.5 cm before the face, over the step.
    expect(k[0]).toBe('step');
    expect(c.clearanceM[0]).toBeCloseTo(-A.step.topY, 6);
    expect(k.slice(10)).toEqual(Array(N - 10).fill('face'));
    for (let i = 10; i < N; i++) {
      expect(c.contact01[i]).toBeCloseTo(1, 6);
      expect(c.clearanceM[i]).toBe(0);
      expect(c.spanM[i]).toBe(0);
    }
    expect(c.bottomY[N - 1]).toBeCloseTo(0, 9);
  });

  it('corner-down: rests on a line, higher by the half diagonal', () => {
    const c = solveContact(stock(), TANG_GRIP, pose(), Math.PI / 4, A);
    expect(c.heldY).toBeCloseTo(STOCK.thicknessM / Math.SQRT2, 6);
    for (const i of touching(c)) {
      expect(c.contact01[i]).toBeGreaterThan(0);
      expect(c.contact01[i]).toBeLessThan(.1);
    }
    expect(touching(c).length).toBeGreaterThan(30);
  });

  it('tilted tip down: only the tip touches; the rest is lifted, and lifts more toward the tongs', () => {
    const tilt = .1;
    const c = solveContact(stock(), TANG_GRIP, pose({ tiltRad: tilt }), 0, A);
    expect(touching(c)).toEqual([N - 1]);
    expect(c.heldY).toBeCloseTo(STOCK.lengthM * Math.sin(tilt) + STOCK.thicknessM / 2 * Math.cos(tilt), 4);
    expect(c.overhangM).toBeCloseTo(0, 6);
    expect(c.clearanceM[N - 10]).toBeGreaterThan(c.clearanceM[N - 2]!);
    expect(c.spanM[N - 10]).toBeGreaterThan(c.spanM[N - 2]!);
  });

  it('tilted tong end down: rests on the face edge by the step, the tip overhangs', () => {
    const c = solveContact(stock(), TANG_GRIP, pose({ tiltRad: -.1 }), 0, A);
    const on = touching(c);
    // The face's end over the step: the station across it, and its neighbour sharing that edge.
    expect(on.length).toBeGreaterThan(0);
    expect(on.length).toBeLessThanOrEqual(2);
    expect(on.every((i) => kinds(c)[i] === 'face')).toBe(true);
    expect(c.overhangM).toBeGreaterThan(.2);
    expect(c.clearanceM[N - 1]).toBeGreaterThan(.02);
  });

  it('over the near or far edge: rests on the rounded edge, partly across', () => {
    for (const [z, kind] of [[.055, 'nearEdge'], [-.055, 'farEdge']] as const) {
      const c = solveContact(stock(), TANG_GRIP, pose({ z }), 0, A);
      expect(c.floating).toBe(false);
      const on = touching(c);
      expect(on.length).toBeGreaterThan(30);
      for (const i of on) {
        expect(kinds(c)[i]).toBe(kind);
        expect(c.contact01[i]).toBeLessThan(.5);
      }
      // Part of its flat underside is still over the face's flat, so it does not drop.
      expect(c.heldY).toBeCloseTo(STOCK.thicknessM / 2, 6);
    }
  });

  it('fully unsupported: floating, nothing under any station, the tongs hold it at the face plane', () => {
    const c = solveContact(stock(), TANG_GRIP, pose({ z: .1 }), 0, A);
    expect(c.floating).toBe(true);
    expect(c.overhangM).toBeCloseTo(STOCK.lengthM, 6);
    expect(Array.from(c.clearanceM)).toEqual(Array(N).fill(Infinity));
    expect(kinds(c)).toEqual(Array(N).fill('none'));
    expect(Array.from(c.spanM)).toEqual(Array(N).fill(Infinity));
    expect(c.heldY).toBeCloseTo(STOCK.thicknessM / 2, 6);
    expect(Array.from(c.surfaceY).every(Number.isNaN)).toBe(true);
  });

  it('on the horn: rests on its crown near the base, which stands above the step', () => {
    const c = solveContact(stock(), TANG_GRIP, pose({ x: -.56 }), 0, A);
    const on = touching(c);
    expect(on.length).toBeGreaterThan(0);
    expect(on.every((i) => kinds(c)[i] === 'horn')).toBe(true);
    expect(c.heldY).toBeLessThan(A.step.topY + STOCK.thicknessM / 2 + .01);
  });

  it('even a narrow bar stays out of the holes: the mesh draws them covered (review #15)', () => {
    for (const shape of [narrow(), stock()]) {
      const c = solveContact(shape, TANG_GRIP, pose({ x: -.1 }), 0, A);
      expect(c.heldY).toBeCloseTo(-Math.min(...Array.from({ length: R }, (_, j) => shape.section[j * 2 + 1]!)), 9);
      expect(kinds(c)).not.toContain('hardy');
      expect(kinds(c)).not.toContain('pritchel');
      expect(touching(c).length).toBe(N);
    }
  });

  it('the tip grip turns the bar end for end: mirrored along and across', () => {
    // The anvil is symmetric across its centre line, so the mirrored bar rests the same way.
    for (const p of [pose(), pose({ tiltRad: .08 }), pose({ z: .05, tiltRad: -.05 })]) {
      const tang = solveContact(stock(), TANG_GRIP, { ...p, z: -p.z }, .3, A);
      const tip = solveContact(stock(), TIP, p, -.3, A);
      expect(tip.heldY).toBeCloseTo(tang.heldY, 9);
      for (let i = 0; i < N; i++) {
        expect(tip.contact01[N - 1 - i]).toBeCloseTo(tang.contact01[i]!, 6);
        expect(tip.bottomY[N - 1 - i]).toBeCloseTo(tang.bottomY[i]!, 9);
      }
    }
  });

  it('never rests inside the anvil, and always touches unless floating (seeded poses)', () => {
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const shapes = [stock(), narrow()];
    for (let n = 0; n < 60; n++) {
      const p = pose({ x: -.8 + .75 * rand(), z: -.1 + .2 * rand(), tiltRad: -.25 + .5 * rand() });
      const grip = rand() < .5 ? TANG_GRIP : TIP;
      const { c, lowestGap } = checkRest(shapes[n % 2]!, grip, p, rand() * 7);
      if (c.floating) {
        // Floating means no station is resting anywhere.
        expect(Math.min(...c.clearanceM)).toBeGreaterThan(CONTACT_TOL_M);
        continue;
      }
      // The solver's slab samples and breakpoints may miss a sliver between them: a fraction of a millimetre.
      expect(lowestGap).toBeGreaterThan(-3e-4);
      expect(lowestGap).toBeLessThan(CONTACT_TOL_M);
    }
  });
});

describe('what the HUD draws', () => {
  it('the surface across meets the outline where the bar touches', () => {
    const shape = stock();
    const i = N - 5;
    const c = solveContact(shape, TANG_GRIP, pose({ z: .05 }), 0, A);
    const surface = surfaceAcross(shape, TANG_GRIP, pose({ z: .05 }), 0, A, c, i);
    const patch = patchAcross(shape, TANG_GRIP, pose({ z: .05 }), 0, A, c, i)!;
    expect(patch).not.toBeNull();
    // Section screen frame: y down. The bar's underside is at +half thickness; the surface under the patch meets it.
    let met = false;
    for (let k = 0; k < surface.length; k += 2) {
      const x = surface[k]!, y = surface[k + 1]!;
      if (Number.isNaN(x)) continue;
      expect(y).toBeGreaterThanOrEqual(STOCK.thicknessM / 2 - 1e-6);
      if (x >= patch[0] && x <= patch[1] && Math.abs(y - STOCK.thicknessM / 2) < 1e-6) met = true;
    }
    expect(met).toBe(true);
    // The face ends under the bar: the surface stops (to the right, toward the smith) before the outline does.
    expect(Math.max(...surface.filter((_, k) => k % 2 === 0 && !Number.isNaN(surface[k])))).toBeLessThan(.03);
  });

  it('the surface stops where the face ends; nothing under the bar leaves it empty', () => {
    const shape = narrow();
    // Over the face's far side, the rounded edge falls away inside the margin drawn around the bar.
    const p = pose({ z: -.035 });
    const c = solveContact(shape, TANG_GRIP, p, 0, A);
    const runs = surfaceAcross(shape, TANG_GRIP, p, 0, A, c, 30);
    const across = runs.filter((_, k) => k % 2 === 0);
    expect(across.every(Number.isFinite)).toBe(true);
    expect(Math.min(...across)).toBeCloseTo(-A.face.halfWidth - p.z, 5);
    const free = solveContact(shape, TANG_GRIP, pose({ z: .1 }), 0, A);
    expect(surfaceAcross(shape, TANG_GRIP, pose({ z: .1 }), 0, A, free, 30)).toEqual([]);
    expect(surfaceUnder(shape, TANG_GRIP, pose({ z: .1 }), 0, free).every(Number.isNaN)).toBe(true);
  });

  it('the side profile reads the anvil under each station against the tong axis', () => {
    const c = solveContact(stock(), TANG_GRIP, pose(), 0, A);
    const under = surfaceUnder(stock(), TANG_GRIP, pose(), 0, c);
    expect(under[N - 1]).toBeCloseTo(-STOCK.thicknessM / 2, 9);
    expect(under[0]).toBeCloseTo(A.step.topY - STOCK.thicknessM / 2, 9);
  });

  it("the side profile shows the solver's gap even where a station straddles the step and the face", () => {
    // Tilted, the station over the step's end has its underside over the step and a side point closest to the face.
    for (const tiltRad of [.15, -.1, .05]) {
      for (const roll of [0, .4]) {
        const p = pose({ tiltRad });
        const c = solveContact(stock(), TANG_GRIP, p, roll, A);
        const under = surfaceUnder(stock(), TANG_GRIP, p, roll, c);
        const sec = newRolledSection();
        for (let i = 0; i < N; i++) {
          if (!Number.isFinite(c.clearanceM[i]!)) continue;
          rollStation(stock(), i, roll, TANG_GRIP, sec);
          expect((sec.minV - under[i]!) * Math.cos(tiltRad), `station ${i}`).toBeCloseTo(c.clearanceM[i]!, 9);
        }
      }
    }
  });

  it('pointOnBar finds the top where the hammer lands', () => {
    const c = solveContact(stock(), TANG_GRIP, pose(), 0, A);
    const top = pointOnBar(stock(), TANG_GRIP, pose(), 0, c.heldY, .25, 0)!;
    expect(top.y).toBeCloseTo(STOCK.thicknessM, 9);
    expect(top.x).toBeCloseTo(ANVIL_HOME.x + .25, 6);
    const flipped = pointOnBar(stock(), TIP, pose(), 0, c.heldY, .25, 0)!;
    expect(flipped.x).toBeCloseTo(ANVIL_HOME.x + .05, 6);
    expect(pointOnBar(stock(), TANG_GRIP, pose(), 0, c.heldY, .25, .05)).toBeNull();
  });

  it('a bar resting only on a surface edge rests there, not floating (review #1)', () => {
    const corners: BarPose[] = [
      // The horn's tip, tilted up as far as the hand can.
      pose({ x: -.8, tiltRad: -.25 }),
      // Just over the step's corner, and the face's end at the heel.
      pose({ x: A.step.x1 - .2, tiltRad: -.2 }),
      pose({ x: A.face.x1 - .3, tiltRad: .2 }),
    ];
    for (const p of corners) {
      for (const grip of [TANG_GRIP, TIP]) {
        const c = solveContact(stock(), grip, p, 0, A);
        expect(Math.min(...c.clearanceM), JSON.stringify(p)).toBeLessThanOrEqual(CONTACT_TOL_M);
        expect(c.floating, JSON.stringify(p)).toBe(false);
        expect(c.overhangM).toBeLessThan(forge.lengthM(stock()));
        expect(touching(c).length).toBeGreaterThan(0);
      }
    }
    // Scanning along the reach at a steep tilt, resting and floating never disagree.
    for (const tiltRad of [-.2, .2]) {
      for (let n = 0; n <= 1500; n++) {
        const c = solveContact(stock(), TANG_GRIP, pose({ x: -.8 + n * .0005, tiltRad }), 0, A);
        const rests = Math.min(...c.clearanceM) <= CONTACT_TOL_M;
        if (c.floating === rests) throw new Error(`x ${-.8 + n * .0005} tilt ${tiltRad}: floating ${c.floating}, min clearance ${Math.min(...c.clearanceM)}`);
      }
    }
  });
});
