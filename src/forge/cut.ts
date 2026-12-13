/** Non-destructive previews. Each plane is expressed in the unrolled mesh's local frame. */
import type { BilletShape } from '../contracts/billet';
import { at, lengthM, minWidth, N, R, recentre, sectionArea, volumeM3 } from './shape';

export type CutMode = 'Bevel' | 'Slope' | 'Trim';
export interface CutPlan {
  mode: CutMode;
  start: number;
  depth: number;
  shape: BilletShape;
  /** Original station for each retained slab, including any subdivisions. */
  source: Uint8Array;
  /** Signed distance coefficients for the renderer, packed as x, y, z, bias. */
  planes: Float32Array;
  removed: number;
  blocked?: string;
}

type Point = { u: number; v: number; index: number };

function clip(shape: BilletShape, i: number, a: number, b: number, limit: number, spanU: number, spanV: number): boolean {
  const { section } = shape;
  const points: Point[] = [];
  let removed = false;
  // A Float32 vertex on the preview boundary can round just outside it.
  // Classify it consistently on both edges so the corner cannot disappear.
  const distance = (u: number, v: number) => {
    const d = u*a + v*b - limit;
    return Math.abs(d) < 1e-8 ? 0 : d;
  };
  // Clip the polygon, retaining the fractional index of each new intersection.
  for (let j = 0; j < R; j++) {
    const k = at(i,j), next = at(i,(j+1)%R);
    const u = section[k], v = section[k+1];
    const du = section[next]-u, dv = section[next+1]-v;
    const d = distance(u,v), e = distance(section[next],section[next+1]);
    if (d <= 0) points.push({ u, v, index: j });
    if (d > 1e-8) removed = true;
    if (d*e < 0) {
      const t = d/(d-e);
      points.push({ u: u+t*du, v: v+t*dv, index: j+t });
    }
  }
  if (!removed) return true;
  // Keep actual corners, then subdivide straight spans.
  const corners = points.filter((p,j) => {
    const prev = points[(j+points.length-1)%points.length], next = points[(j+1)%points.length];
    const x = p.u-prev.u, y = p.v-prev.v, dx = next.u-p.u, dy = next.v-p.v;
    return x*dy-y*dx > 1e-5 * Math.hypot(x,y)*Math.hypot(dx,dy);
  });
  if (corners.length < 3 || corners.length > R) return false;
  const exposed = shape.cutEdges ??= new Uint8Array(N*R);
  const previous = exposed.slice(i*R, (i+1)*R);
  // Assign slots in a unit box so a change in aspect ratio along the bar
  // cannot twist a facet into its neighbour. Keep the actual points in metres.
  const ordered = corners.map((p,j) => {
    const prev = corners[(j+corners.length-1)%corners.length], next = corners[(j+1)%corners.length];
    const from = Math.atan2((prev.u-p.u)/spanU, (p.v-prev.v)/spanV);
    const to = Math.atan2((p.u-next.u)/spanU, (next.v-p.v)/spanV);
    const angle = Math.atan2(Math.sin(from)+Math.sin(to),Math.cos(from)+Math.cos(to));
    // Stock corner zero points to -135 degrees. Wrap between slots R-1 and 0.
    const order = ((angle/(2*Math.PI)+1.375)*R+.5)%R-.5;
    return { ...p, slot: Math.round(order), order };
  }).sort((p,q)=>p.order-q.order);
  const first = ordered[0].slot;
  let slot = first;
  for (let j = 0; j < corners.length; j++) {
    const p = ordered[j], q = ordered[(j+1)%ordered.length];
    const fresh = Math.abs(a*p.u+b*p.v-limit) < 1e-8 && Math.abs(a*q.u+b*q.v-limit) < 1e-8;
    const end = j+1 === corners.length ? first+R :
      Math.min(first+R-(corners.length-j-1), Math.max(slot+1, q.slot));
    for (let s = slot; s < end; s++) {
      const k = at(i,s%R), t = (s-slot)/(end-slot);
      section[k] = p.u + t*(q.u-p.u);
      section[k+1] = p.v + t*(q.v-p.v);
      exposed[i*R+s%R] = fresh ? 1 : previous[Math.floor(p.index)];
    }
    slot = end;
  }
  recentre(section, i, shape.offset);
  return minWidth(section, at(i,0)) >= .00045 && sectionArea(section,i) > 1e-6;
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
  };
  const depth = Math.max(.05, Math.min(.975, fraction));
  const plan: CutPlan = {
    mode, shape, depth, start: Math.max(0,Math.min(length,aim)), removed: 0,
    source: Uint8Array.from({length: N}, (_,i) => i), planes: new Float32Array(4*N),
  };
  if (![aim,turns,fraction].every(Number.isFinite)) return { ...plan, blocked: 'Invalid cut' };
  if (mode === 'Trim') {
    trim(original,plan);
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
      let low = Infinity, high = -Infinity, far = Infinity, near = -Infinity;
      for (let j = 0; j < R; j++) {
        const k = at(i,j);
        const u = shape.section[k], v = shape.section[k+1];
        const y = v*c-u*s, z = u*c+v*s;
        low = Math.min(low,y);
        high = Math.max(high,y);
        far = Math.min(far,z);
        near = Math.max(near,z);
      }
      // One plane across the visible upper corner, or a progressive cut
      // across the top face. Never mirror the cut onto the opposite face.
      const side = mode === 'Bevel' ? (high-low)/(near-far) : 0;
      const amount = mode === 'Slope' ? progress : Math.min(1,(end-plan.start)/.012);
      const limit = high + side*near - depth*amount*(high-low);
      const a = side*c-s, b = c+side*s;
      plan.planes.set([0,b,a,-limit-a*shape.offset[i*2]-b*shape.offset[i*2+1]],base);
      const spanU = c ? near-far : high-low;
      const spanV = c ? high-low : near-far;
      if (!clip(shape,i,a,b,limit,spanU,spanV)) {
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
