/** Non-destructive previews. Each plane is expressed in the unrolled mesh's local frame. */
import type { BilletShape } from '../contracts/billet';
import { clipOutline, projectRange, resampleCorners } from './section';
import { at, lengthM, minWidth, N, R, recentre, sectionArea, volumeM3 } from './shape';
import { bendThrough } from './spine';

export type CutMode = 'Bevel' | 'Slope' | 'Trim';
export interface CutPlan {
  mode: CutMode;
  start: number;
  depth: number;
  shape: BilletShape;
  /** Original station for each retained slab, including any subdivisions. */
  source: Uint8Array;
  /**
   * Bevel and Slope: the old outline edge each new edge came from, or `FRESH_FACET` (`remove.slots` in
   * contracts/station.ts). Absent for a trim, which keeps every station's edges as they were.
   */
  slots?: Uint8Array;
  /** Signed distance coefficients for the renderer, packed as x, y, z, bias. */
  planes: Float32Array;
  removed: number;
  blocked?: string;
}

/** Cuts station `i` to a·u + b·v <= limit. False when too little would be left to keep. */
function clip(shape: BilletShape, i: number, a: number, b: number, limit: number, slots: Uint8Array): boolean {
  const { points, removed } = clipOutline(shape.section, i, a, b, limit);
  if (!removed) return true;
  if (!resampleCorners(shape, i, points, slots)) return false;
  recentre(shape.section, i, shape.offset);
  return minWidth(shape.section, at(i,0)) >= .00045 && sectionArea(shape.section,i) > 1e-6;
}

/** Split long retained slabs rather than interpolating across the discarded
 * end. Both children inherit their parent's material and cross-section. */
function trim(original: BilletShape, plan: CutPlan) {
  const { ds, section, offset } = original;
  const spans: number[] = [];
  let kept = 0;
  for (let i = 0; i < N; i++) {
    plan.planes[i*4] = 1;
    if (kept + ds[i] <= plan.start + 1e-8) {
      spans.push(ds[i]);
      kept += ds[i];
    }
  }
  plan.start = kept;
  for (let i = 0; i < N; i++) plan.planes[4*i+3] = -kept;
  if (kept < .16 || spans.length === N) {
    plan.blocked = kept < .16 ? 'Keep at least 16 cm' : 'Move the cut inside the bar';
    return;
  }
  const count = spans.map(() => 1);
  for (let n = count.length; n < N; n++) {
    let longest = 0;
    for (let i = 1; i < count.length; i++) {
      if (spans[i]/count[i] > spans[longest]/count[longest]) longest = i;
    }
    count[longest]++;
  }
  let dst = 0;
  plan.shape.trimmed = true;
  count.forEach((parts, i) => {
    for (let part = 0; part < parts; part++, dst++) {
      plan.source[dst] = i;
      plan.shape.ds[dst] = spans[i]/parts;
      plan.shape.offset.set(offset.subarray(i*2, i*2+2), dst*2);
      plan.shape.section.set(section.subarray(at(i,0),at(i+1,0)),at(dst,0));
      if (original.cutEdges) plan.shape.cutEdges!.set(original.cutEdges.subarray(i*R,(i+1)*R),dst*R);
    }
  });
}

export function planCut(original: BilletShape, mode: CutMode, aim: number, turns: number, fraction: number): CutPlan {
  const length = lengthM(original);
  const shape: BilletShape = {
    ds: original.ds.slice(), offset: original.offset.slice(), section: original.section.slice(),
    cutEdges: original.cutEdges?.slice(), trimmed: original.trimmed,
    endScale: mode === 'Trim' ? undefined : original.endScale,
    ...(original.bend ? { bend: original.bend.slice() } : {}),
  };
  const depth = Math.max(.05, Math.min(.975, fraction));
  const plan: CutPlan = {
    mode, shape, depth, start: Math.max(0,Math.min(length,aim)), removed: 0,
    source: Uint8Array.from({length: N}, (_,i) => i), planes: new Float32Array(4*N),
    slots: mode === 'Trim' ? undefined : Uint8Array.from({length: N*R}, (_,k) => k % R),
  };
  if (![aim,turns,fraction].every(Number.isFinite)) return { ...plan, blocked: 'Invalid cut' };
  if (mode === 'Trim') {
    trim(original,plan);
    if (original.bend) shape.bend = bendThrough(original, plan.source)!;
  } else {
    // A tapered end is a single interval from its base ring to its cap.
    const tipBase = length - shape.ds[N-1];
    if (shape.endScale !== undefined && plan.start < length) plan.start = Math.min(plan.start, tipBase);
    const angle = Math.round(turns)*Math.PI/2;
    const c = Math.round(Math.cos(angle)), s = Math.round(Math.sin(angle));
    let end = 0;
    for (let i = 0; i < N; i++) {
      end += shape.ds[i];
      const progress = (end-plan.start)/Math.max(1e-6,length-plan.start);
      const base = 4*i;
      plan.planes[base+3] = -1;
      if (progress <= 0) continue;
      // y = v·c - u·s is up in the turned view; z = u·c + v·s is across it.
      const [low, high] = projectRange(shape.section, i, -s, c);
      const [far, near] = projectRange(shape.section, i, c, s);
      // One plane across the visible upper corner, or a progressive cut
      // across the top face. Never mirror the cut onto the opposite face.
      const side = mode === 'Bevel' ? (high-low)/(near-far) : 0;
      const amount = mode === 'Slope' ? progress : Math.min(1,(end-plan.start)/.012);
      const limit = high + side*near - depth*amount*(high-low);
      const a = side*c-s, b = c+side*s;
      plan.planes.set([0,b,a,-limit-a*shape.offset[i*2]-b*shape.offset[i*2+1]],base);
      if (!clip(shape,i,a,b,limit,plan.slots!)) {
        plan.blocked = 'Section too small · reduce depth';
        break;
      }
      if (i === N-1 && shape.endScale !== undefined) {
        // Keep the opposite side fixed. Scale the preview plane about the
        // same point as the mesh so both rings show the committed boundary.
        const [du,dv] = original.endBias ?? [0,0];
        shape.endBias = [du + original.offset[2*i] - shape.offset[2*i],
          dv + original.offset[2*i+1] - shape.offset[2*i+1]];
        const dx = (limit - a*du - b*dv) * (1-shape.endScale) / shape.ds[i];
        plan.planes[base] = dx;
        plan.planes[base+3] -= dx * tipBase;
      }
    }
  }
  plan.removed = Math.max(0,volumeM3(original)-volumeM3(shape));
  if (!plan.blocked && plan.removed < 1e-9) plan.blocked = 'No material selected';
  return plan;
}
