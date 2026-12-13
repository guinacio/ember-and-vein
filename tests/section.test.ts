import { describe, expect, it } from 'vitest';
import { BILLET, STOCK } from '../src/contracts/constants';
import { FRESH_FACET } from '../src/contracts/station';
import { forge } from '../src/forge';
import { planCut } from '../src/forge/cut';
import { clipOutline, projectRange, resampleCorners } from '../src/forge/section';
import { at, sectionArea } from '../src/forge/shape';

const R = BILLET.radial;
const H = STOCK.widthM / 2;
// Stock is a 24 mm square: corners at slots 0, 4, 8 and 12, CCW from bottom-left.
const square = () => forge.createStock(STOCK);
const point = (section: Float32Array, i: number, j: number) => [section[at(i,j)]!, section[at(i,j)+1]!];

describe('section operations', () => {
  it('projects an outline onto a direction', () => {
    const { section } = square();
    const [low, high] = projectRange(section, 3, 1, 0);
    expect([low, high]).toEqual([-Math.fround(H), Math.fround(H)]);
    const [a, b] = projectRange(section, 3, Math.SQRT1_2, Math.SQRT1_2);
    expect(a).toBeCloseTo(-H*Math.SQRT2, 9);
    expect(b).toBeCloseTo(H*Math.SQRT2, 9);
  });

  it('clips by a half-plane and keeps fractional source indices', () => {
    const { section } = square();
    // v <= 3 mm removes slots 7 to 13 and crosses edges 6 -> 7 and 13 -> 14 halfway.
    const { points, removed } = clipOutline(section, 5, 0, 1, .003);
    expect(removed).toBe(true);
    // Float32 vertices put the crossings a hair off exact halves.
    const round = (x: number) => Math.round(x*1e6)/1e6;
    expect(points.map((p) => round(p.index))).toEqual([0, 1, 2, 3, 4, 5, 6, 6.5, 13.5, 14, 15]);
    expect(points.filter((p) => p.onPlane).map((p) => round(p.index))).toEqual([6.5, 13.5]);
    const [right, left] = points.filter((p) => p.onPlane);
    expect(right!.u).toBeCloseTo(H, 8);
    expect(right!.v).toBeCloseTo(.003, 8);
    expect(left!.u).toBeCloseTo(-H, 8);
    expect(left!.v).toBeCloseTo(.003, 8);
    // Kept vertices are the stored values, untouched.
    for (const p of points.filter((p) => Number.isInteger(p.index))) {
      expect([p.u, p.v]).toEqual(point(section, 5, p.index));
    }
  });

  it('reports nothing removed when the plane misses the outline', () => {
    const { section } = square();
    const before = section.slice();
    const outside = clipOutline(section, 0, 0, 1, .02);
    expect(outside.removed).toBe(false);
    expect(outside.points.map((p) => p.index)).toEqual([...Array(R).keys()]);
    expect(outside.points.some((p) => p.onPlane)).toBe(false);
    // A plane through the top face within Float32 rounding removes nothing but touches it.
    const touching = clipOutline(section, 0, 0, 1, H);
    expect(touching.removed).toBe(false);
    expect(touching.points.filter((p) => p.onPlane).map((p) => p.index)).toEqual([8, 9, 10, 11, 12]);
    expect(section).toEqual(before);
  });

  it('keeps the corners and spreads all R slots over the straight spans', () => {
    const shape = square();
    // Bevel the top-right corner: u + v <= 12 mm leaves a pentagon.
    const { points } = clipOutline(shape.section, 2, 1, 1, H);
    expect(resampleCorners(shape, 2, points)).toBe(true);
    const corners = [[-H,-H], [H,-H], [H,0], [0,H], [-H,H]];
    const slots = Array.from({ length: R }, (_, j) => point(shape.section, 2, j));
    for (const [u, v] of corners) {
      expect(slots.some(([x, y]) => Math.abs(x!-u!) < 1e-7 && Math.abs(y!-v!) < 1e-7)).toBe(true);
    }
    expect(new Set(slots.map((p) => p.join())).size).toBe(R);
    expect(sectionArea(shape.section, 2)).toBeCloseTo(4*H*H - H*H/2, 9);
    // Other stations are untouched.
    expect(point(shape.section, 1, 9)).toEqual(point(square().section, 1, 9));
  });

  it('marks the fresh edge exposed and carries the old flags elsewhere', () => {
    const shape = square();
    const i = 7;
    shape.cutEdges = new Uint8Array(BILLET.stations * R);
    shape.cutEdges[i*R+4] = 1; // right face, survives the clip
    shape.cutEdges[i*R+14] = 1; // second edge of the left face, not where its span starts
    shape.cutEdges[(i+1)*R] = 1;
    const { points } = clipOutline(shape.section, i, 0, 1, .003);
    expect(resampleCorners(shape, i, points)).toBe(true);
    // Corners stay in slots 0, 4, 8, 12. The left span starts at index 13.5 and takes edge 13's flag.
    expect([...shape.cutEdges.subarray(i*R, (i+1)*R)]).toEqual([0,0,0,0, 1,1,1,1, 1,1,1,1, 0,0,0,0]);
    expect(shape.cutEdges[(i+1)*R]).toBe(1);
    expect(point(shape.section, i, 4)).toEqual([Math.fround(H), Math.fround(-H)]);
    expect(point(shape.section, i, 8)[1]).toBeCloseTo(.003, 8);
    expect(point(shape.section, i, 10)[0]).toBeCloseTo(0, 8);
  });

  it('refuses an outline with too few corners and leaves the shape alone', () => {
    const shape = square();
    const before = shape.section.slice();
    const { points, removed } = clipOutline(shape.section, 0, 0, 1, -.02);
    expect(removed).toBe(true);
    expect(points).toEqual([]);
    expect(resampleCorners(shape, 0, points)).toBe(false);
    expect(shape.cutEdges).toBeUndefined();
    expect(shape.section).toEqual(before);
  });

  it('records which old edge each new edge came from', () => {
    const shape = square();
    const slots = Uint8Array.from({ length: BILLET.stations * R }, (_, k) => k % R);
    const { points } = clipOutline(shape.section, 7, 0, 1, .003);
    expect(resampleCorners(shape, 7, points, slots)).toBe(true);
    const F = FRESH_FACET;
    // Same spans as the cutEdges test above: each span takes the edge its first corner sat on.
    expect([...slots.subarray(7*R, 8*R)]).toEqual([0,0,0,0, 4,4,4,4, F,F,F,F, 13,13,13,13]);
    expect([...slots.subarray(6*R, 7*R)]).toEqual([...Array(R).keys()]);
  });
});

describe('cut slot provenance', () => {
  const F = FRESH_FACET;
  const station = (slots: Uint8Array, i: number) => [...slots.subarray(i*R, (i+1)*R)];

  it('pins a bevel: the fresh facet across the top corner, the rest from the old edges', () => {
    const plan = planCut(square(), 'Bevel', .2, 0, .5);
    expect(plan.blocked).toBeUndefined();
    expect(station(plan.slots!, 30)).toEqual([...Array(R).keys()]);
    expect(station(plan.slots!, 40)).toEqual([0,0,0,0, 4,4,4, F,F, 10,10,10, 12,12,12,12]);
    expect(station(plan.slots!, 47)).toEqual([0,0,0,0, 4,4,4, F,F, 10,10,10, 12,12,12,12]);
    // The fresh slots are exactly the newly exposed edges.
    expect(station(plan.shape.cutEdges!, 40)).toEqual(station(plan.slots!, 40).map((s) => Number(s === F)));
  });

  it('pins a slope: the fresh face on the turned top, the rest from the old edges', () => {
    const plan = planCut(square(), 'Slope', .2, 1, .5);
    expect(plan.blocked).toBeUndefined();
    expect(station(plan.slots!, 30)).toEqual([...Array(R).keys()]);
    expect(station(plan.slots!, 40)).toEqual([1,1,1,1, 4,4,4,4, 8,8,8,8, F,F,F,F]);
    expect(station(plan.slots!, 47)).toEqual([2,2,2,2, 4,4,4,4, 8,8,8,8, F,F,F,F]);
  });

  it('leaves slots out of a trim, which keeps every edge in place', () => {
    expect(planCut(square(), 'Trim', .2, 0, .5).slots).toBeUndefined();
  });
});
