import type { BilletShape, Pattern } from '../contracts/billet';
import { STOCK } from '../contracts/constants';
import { at, N, R } from './shape';

export const patterns: Pattern[] = ['Spatula', 'Paddle', 'Knife', 'Short sword'];

// Stylised game silhouettes in material coordinates. The third value is
// usually stretch. The faceted silhouette specifies both spans directly.
type Knot = [position: number, width: number, stretchOrHeight: number];
const outlines: Record<Pattern, Knot[]> = {
  Spatula: [[0, 1, 1], [.35, .75, 1.45], [.62, 2.3, 1.35], [1, 2.65, 1.4]],
  Paddle: [[0, 1, 1], [.25, .85, 1.25], [.55, 1.6, 1.25], [.84, 1.8, 1.3], [1, 1.1, 1.5]],
  Knife: [[0, 1, 1], [.04, 1.12, .68], [.08, 1.98, .52], [.32, 2.06, .45],
    [.64, 1.98, .41], [.84, 1.8, .39], [.95, 1.57, .37], [1, 1.37, .34]],
  'Short sword': [[0, 1, 1], [.1, 1.95, 1.3], [.19, 1.25, 2.2], [.8, 1.05, 2.45], [1, .28, 3.7]],
};

const start = Math.ceil(N * .42);
const faceRatio = .08;
const facetWeight = .52;
export const guideEndScale = (pattern: Pattern) => pattern === 'Knife' ? .024 : 1;

export function profile(pattern: Pattern, i: number) {
  const t = Math.max(0, (i - start) / (N - 1 - start));
  const knots = outlines[pattern];
  let j = 1;
  while (knots[j]![0] < t) j++;
  const [x, w, l] = knots[j - 1]!;
  const [end, width, length] = knots[j]!;
  const f = (t - x) / (end - x);
  const u = w + f * (width - w);
  const z = l + f * (length - l);
  return { width: STOCK.widthM * u, height: STOCK.thicknessM * (pattern === 'Knife' ? z : 1 / (u * z)) };
}

// Only the last cap sweeps away from the centre of the stylised profile.
const sweep = profile('Knife', N-1).width * .24;
export function guideEndShift(pattern: Pattern, sin: number) {
  return pattern === 'Knife' ? -sin * (1 - guideEndScale(pattern)) * sweep : 0;
}

/** Project the target polygon in the same centroid frame as the workpiece. */
export function guideBounds(pattern: Pattern, i: number, sin: number, cos: number) {
  const { width, height } = profile(pattern, i);
  const w = -sin * width, h = Math.abs(cos) * height / 2;
  const radius = Math.abs(w) / 2 + h;
  if (pattern !== 'Knife' || i <= start) return { min: -radius, max: radius };
  // Two missing triangular corners on the first quarter of the profile.
  const missing = (1 - faceRatio) / 8;
  const shift = w * (5/12) * missing / (1 - missing);
  return {
    min: Math.min(-w/2 - h*faceRatio, -w/4 - h, w/2 - h) - shift,
    max: Math.max(-w/2 + h*faceRatio, -w/4 + h, w/2 + h) - shift,
  };
}

export function dimensions(shape: BilletShape, i: number) {
  // A clipped corner may no longer lie at either extreme.
  let left = Infinity, right = -Infinity, bottom = Infinity, top = -Infinity;
  for (let j = 0; j < R; j++) {
    const k = at(i, j);
    const u = shape.section[k], v = shape.section[k + 1];
    left = Math.min(u, left);
    right = Math.max(u, right);
    bottom = Math.min(v, bottom);
    top = Math.max(v, top);
  }
  return { width: right-left, height: top-bottom };
}

function difference(shape: BilletShape, pattern: Pattern, i: number) {
  const current = dimensions(shape, i);
  const target = profile(pattern, i);
  const u = Math.log(target.width / current.width);
  const v = Math.log(target.height / current.height);
  let error = Math.max(Math.abs(u), Math.abs(v), Math.abs(u + v));
  let facet = 0;
  if (pattern === 'Knife' && i > start) {
    // Only untouched rectangular topology has the original four edge groups.
    // Keep the polygon that the player made on any manually clipped section.
    if (!shape.cutEdges?.subarray(i*R, (i+1)*R).some(Boolean)) {
      const span = shape.section[at(i, 3*R/4)+1] - shape.section[at(i, 0)+1];
      facet = faceRatio * current.height - span;
      error = Math.max(error, Math.abs(facet) / current.height * facetWeight);
    }
  }
  if (i === N-1) error = Math.max(error, Math.abs((shape.endScale ?? 1) - guideEndScale(pattern)));
  return { u, v, facet, error };
}

/** Report both axes so the HUD can distinguish a match from a hidden mismatch. */
export function sectionStatus(shape: BilletShape, pattern: Pattern, i: number) {
  if (i <= start) return 'Outside pattern';
  return difference(shape, pattern, i).error < .01 ? 'Matched here' : 'Workable';
}

// A virtual closed die redirects the local strain budget along all three
// axes. The caller recovers slab length from conserved volume.
export function press(shape: BilletShape, pattern: Pattern, i: number, budget: number) {
  if (i <= start) return 0;
  const { u, v, facet, error } = difference(shape, pattern, i);
  if (error < 1e-6) return 0;
  const used = Math.min(budget, error);
  const blend = used / error;
  const su = Math.exp(u * blend);
  const sv = Math.exp(v * blend);
  if (i === N-1 && (pattern === 'Knife' || shape.endScale !== undefined)) {
    const current = shape.endScale ?? 1;
    shape.endScale = current + (guideEndScale(pattern) - current) * blend;
    if (pattern === 'Knife') shape.endBias ??= [sweep, 0];
    if (shape.endScale === 1) {
      shape.endScale = undefined;
      shape.endBias = undefined;
    }
  }
  if (facet) {
    for (let j = 0; j <= R/4; j++) {
      const k = at(i,(3*R/4 + j) % R);
      shape.section[k+1] += facet * blend * (.5 - j/(R/4));
    }
  }
  for (let j = 0; j < R; j++) {
    const k = at(i, j);
    shape.section[k]! *= su;
    shape.section[k + 1]! *= sv;
  }
  return used;
}

export function fit(shape: BilletShape, pattern: Pattern) {
  let remaining = 0;
  let total = 0;
  for (let i = start + 1; i < N; i++) {
    const { width, height } = profile(pattern, i);
    const initial = Math.max(Math.abs(Math.log(width / STOCK.widthM)), Math.abs(Math.log(height / STOCK.thicknessM)),
      Math.abs(Math.log(width * height / (STOCK.widthM * STOCK.thicknessM))));
    total += pattern === 'Knife' ? Math.max(initial, (1 - faceRatio) * facetWeight, i === N-1 ? 1 - guideEndScale(pattern) : 0) : initial;
    remaining += difference(shape, pattern, i).error;
  }
  return Math.max(0, 1 - remaining / total);
}
