/**
 * Billet mesh buffers.
 *
 * Rings: ring 0 at x = 0, rings 1..N at each slab centre, ring N+1 at x = length.
 * A tapered final slab uses its base and scaled cap for the last two rings.
 * Each outline point has two vertices per ring,
 * one for each side face it borders (s = 0: face j-1, s = 1: face j), so creases can split.
 * Then two flat end caps, each a pole plus a copy of its end ring.
 *
 * Coordinates are billet-local: x along the bar, y = v, z = u. Triangles wind counter-clockwise
 * seen from outside.
 */
import type { BilletMeshBuffers, BilletShape } from '../contracts/billet';
import { isBent, newSpine, spineOf } from '../contracts/spine';
import { N, R, at, sectionCentre } from './shape';
import { MESH } from './tuning';

export const RINGS = N + 2;
const PER_RING = R * 2;
const SIDE_VERTS = RINGS * PER_RING;
const CAP_VERTS = R + 1;
export const VERTEX_COUNT = SIDE_VERTS + 2 * CAP_VERTS;
export const INDEX_COUNT = (RINGS - 1) * R * 6 + 2 * R * 3;
const CAP0 = SIDE_VERTS;
const CAP1 = SIDE_VERTS + CAP_VERTS;
const COS_CREASE = Math.cos((MESH.creaseAngleDeg * Math.PI) / 180);

function sideVertex(ring: number, j: number, s: number): number {
  return ring * PER_RING + (j % R) * 2 + s;
}

function ringStation(ring: number): number {
  return Math.min(Math.max(ring - 1, 0), N - 1);
}

export function createMeshBuffers(): BilletMeshBuffers {
  const positions = new Float32Array(VERTEX_COUNT * 3);
  const normals = new Float32Array(VERTEX_COUNT * 3);
  const indices = new Uint16Array(INDEX_COUNT);
  const vertexStation = new Uint16Array(VERTEX_COUNT);

  let k = 0;
  for (let r = 0; r < RINGS - 1; r++) {
    for (let e = 0; e < R; e++) {
      const a = sideVertex(r, e, 1);
      const b = sideVertex(r, e + 1, 0);
      const c = sideVertex(r + 1, e + 1, 0);
      const d = sideVertex(r + 1, e, 1);
      indices[k++] = a;
      indices[k++] = c;
      indices[k++] = b;
      indices[k++] = a;
      indices[k++] = d;
      indices[k++] = c;
    }
  }
  for (let j = 0; j < R; j++) {
    const j1 = (j + 1) % R;
    // Tang cap faces -x.
    indices[k++] = CAP0;
    indices[k++] = CAP0 + 1 + j;
    indices[k++] = CAP0 + 1 + j1;
    // Tip cap faces +x.
    indices[k++] = CAP1;
    indices[k++] = CAP1 + 1 + j1;
    indices[k++] = CAP1 + 1 + j;
  }

  for (let r = 0; r < RINGS; r++) vertexStation.fill(ringStation(r), r * PER_RING, (r + 1) * PER_RING);
  vertexStation.fill(0, CAP0, CAP0 + CAP_VERTS);
  vertexStation.fill(N - 1, CAP1, CAP1 + CAP_VERTS);
  // Side vertex s = 1 of outline point j borders face j; s = 0 borders face j - 1. Caps have no edge.
  const vertexEdge = new Uint8Array(VERTEX_COUNT).fill(255);
  for (let r = 0; r < RINGS; r++) {
    for (let j = 0; j < R; j++) {
      vertexEdge[sideVertex(r, j, 0)] = (j + R - 1) % R;
      vertexEdge[sideVertex(r, j, 1)] = j;
    }
  }

  return { positions, normals, indices, vertexStation, vertexEdge, fresh: new Float32Array(VERTEX_COUNT) };
}

// Scratch, reused across calls.
// Absolute outlines feed both the vertices and the longitudinal normal differences.
const section = new Float32Array((N + 1) * R * 2);
const ringX = new Float64Array(RINGS);
/** Unit normal of each side quad between ring g and g+1, face e: [(g * R + e) * 3]. */
const quadN = new Float64Array((RINGS - 1) * R * 3);
/** Unit normal of face e at ring r: [(r * R + e) * 3]. */
const faceN = new Float64Array(RINGS * R * 3);

function setVec(arr: Float32Array, v: number, x: number, y: number, z: number): void {
  arr[v * 3] = x;
  arr[v * 3 + 1] = y;
  arr[v * 3 + 2] = z;
}

export function writeMesh(shape: BilletShape, buffers: BilletMeshBuffers): void {
  const { ds, offset } = shape;
  const { positions, normals } = buffers;
  buffers.fresh.fill(0);
  if (shape.trimmed) buffers.fresh.fill(1, CAP1);
  if (shape.trimmedTang) buffers.fresh.fill(1, CAP0, CAP1);

  let x = 0;
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < R; j++) {
      const k = at(i, j);
      section[k] = shape.section[k]! + offset[2 * i]!;
      section[k + 1] = shape.section[k + 1]! + offset[2 * i + 1]!;
    }
    ringX[i + 1] = x + ds[i]! / 2;
    x += ds[i]!;
  }
  ringX[0] = 0;
  ringX[RINGS - 1] = x;
  if (shape.endScale !== undefined) ringX[N] = x - ds[N-1];
  const scale = shape.endScale ?? 1;
  const endU = sectionCentre(shape,N-1,0,scale), endV = sectionCentre(shape,N-1,1,scale);
  for (let j = 0; j < R; j++) {
    section[at(N,j)] = shape.section[at(N-1,j)] * scale + endU;
    section[at(N,j)+1] = shape.section[at(N-1,j)+1] * scale + endV;
  }

  // Positions: both vertices of every outline point.
  for (let r = 0; r < RINGS; r++) {
    const base = at(Math.max(0, r-1), 0);
    const rx = ringX[r]!;
    for (let j = 0; j < R; j++) {
      const u = section[base + j * 2]!;
      const v = section[base + j * 2 + 1]!;
      setVec(positions, sideVertex(r, j, 0), rx, v, u);
      setVec(positions, sideVertex(r, j, 1), rx, v, u);
      if (shape.cutEdges?.[ringStation(r)*R+j]) {
        buffers.fresh[sideVertex(r,j,1)] = 1;
        buffers.fresh[sideVertex(r,(j+1)%R,0)] = 1;
      }
    }
  }

  // Quad normals. Quad A=(g,e) B=(g,e+1) C=(g+1,e+1) D=(g+1,e) winds A,D,C,B from outside;
  // its area-weighted normal is (C - A) x (B - D).
  for (let g = 0; g < RINGS - 1; g++) {
    const b0 = at(ringStation(g), 0);
    const b1 = at(g, 0);
    const dx = ringX[g + 1]! - ringX[g]!;
    for (let e = 0; e < R; e++) {
      const e1 = (e + 1) % R;
      // (x, y=v, z=u) components.
      const cax = dx;
      const cay = section[b1 + e1 * 2 + 1]! - section[b0 + e * 2 + 1]!;
      const caz = section[b1 + e1 * 2]! - section[b0 + e * 2]!;
      const bdx = -dx;
      const bdy = section[b0 + e1 * 2 + 1]! - section[b1 + e * 2 + 1]!;
      const bdz = section[b0 + e1 * 2]! - section[b1 + e * 2]!;
      const o = (g * R + e) * 3;
      quadN[o] = cay * bdz - caz * bdy;
      quadN[o + 1] = caz * bdx - cax * bdz;
      quadN[o + 2] = cax * bdy - cay * bdx;
      // Adjacent rings can have very different lengths. Average unit directions
      // so a long neighbouring quad cannot hide the face of a shorter one.
      const size = Math.hypot(quadN[o], quadN[o+1], quadN[o+2]) || 1;
      quadN[o] /= size;
      quadN[o+1] /= size;
      quadN[o+2] /= size;
    }
  }

  // Face normals per ring: smooth along the bar across the neighbouring quads.
  for (let r = 0; r < RINGS; r++) {
    for (let e = 0; e < R; e++) {
      let nx = 0;
      let ny = 0;
      let nz = 0;
      if (r > 0) {
        const o = ((r - 1) * R + e) * 3;
        nx += quadN[o]!;
        ny += quadN[o + 1]!;
        nz += quadN[o + 2]!;
      }
      if (r < RINGS - 1) {
        const o = (r * R + e) * 3;
        nx += quadN[o]!;
        ny += quadN[o + 1]!;
        nz += quadN[o + 2]!;
      }
      let len = Math.hypot(nx, ny, nz);
      if (!(len > 0)) {
        // Degenerate face: fall back to the outward edge normal in the section plane.
        const base = at(ringStation(r), 0);
        const du = section[base + ((e + 1) % R) * 2]! - section[base + e * 2]!;
        const dv = section[base + ((e + 1) % R) * 2 + 1]! - section[base + e * 2 + 1]!;
        nx = 0;
        ny = -du;
        nz = dv;
        len = Math.hypot(ny, nz) || 1;
      }
      const o = (r * R + e) * 3;
      faceN[o] = nx / len;
      faceN[o + 1] = ny / len;
      faceN[o + 2] = nz / len;
    }
  }

  // Vertex normals: smooth across the outline point only when its two faces nearly agree.
  for (let r = 0; r < RINGS; r++) {
    for (let j = 0; j < R; j++) {
      const p = (r * R + ((j + R - 1) % R)) * 3;
      const q = (r * R + j) * 3;
      const px = faceN[p]!;
      const py = faceN[p + 1]!;
      const pz = faceN[p + 2]!;
      const qx = faceN[q]!;
      const qy = faceN[q + 1]!;
      const qz = faceN[q + 2]!;
      if (px * qx + py * qy + pz * qz > COS_CREASE) {
        const sx = px + qx;
        const sy = py + qy;
        const sz = pz + qz;
        const len = Math.hypot(sx, sy, sz);
        setVec(normals, sideVertex(r, j, 0), sx / len, sy / len, sz / len);
        setVec(normals, sideVertex(r, j, 1), sx / len, sy / len, sz / len);
      } else {
        setVec(normals, sideVertex(r, j, 0), px, py, pz);
        setVec(normals, sideVertex(r, j, 1), qx, qy, qz);
      }
    }
  }

  // End caps.
  const capRing = [0, RINGS - 1] as const;
  const capStart = [CAP0, CAP1] as const;
  for (let c = 0; c < 2; c++) {
    const start = capStart[c];
    const rx = ringX[capRing[c]]!;
    const base = at(c === 0 ? 0 : N, 0);
    const nx = c === 0 ? -1 : 1;
    setVec(positions, start, rx, c ? endV : offset[1], c ? endU : offset[0]);
    setVec(normals, start, nx, 0, 0);
    for (let j = 0; j < R; j++) {
      setVec(positions, start + 1 + j, rx, section[base + j * 2 + 1]!, section[base + j * 2]!);
      setVec(normals, start + 1 + j, nx, 0, 0);
    }
  }
  if (isBent(shape)) bendMesh(shape, buffers);
}

const spine = newSpine();
/** Lays every ring of a straight bar's mesh into the frame of its place on the bent centre line. */
function bendMesh(shape: BilletShape, { positions, normals }: BilletMeshBuffers): void {
  const { at: begins, m } = spineOf(shape, spine);
  const lay = (from: number, to: number, ring: number) => {
    const i = ringStation(ring), k = i * 9;
    const along = ringX[ring]! - slabX(shape, i);
    for (let v = from; v < to; v++) {
      const o = v * 3;
      const y = positions[o + 1]!, z = positions[o + 2]!;
      const nx = normals[o]!, ny = normals[o + 1]!, nz = normals[o + 2]!;
      for (let a = 0; a < 3; a++) {
        const x = m[k + a]!, up = m[k + 3 + a]!, side = m[k + 6 + a]!;
        positions[o + a] = begins[3 * i + a]! + x * along + up * y + side * z;
        normals[o + a] = x * nx + up * ny + side * nz;
      }
    }
  };
  for (let r = 0; r < RINGS; r++) lay(r * PER_RING, (r + 1) * PER_RING, r);
  lay(CAP0, CAP0 + CAP_VERTS, 0);
  lay(CAP1, CAP1 + CAP_VERTS, RINGS - 1);
}

/** Where slab `i` begins on a straight bar. */
function slabX(shape: BilletShape, i: number): number {
  let x = 0;
  for (let n = 0; n < i; n++) x += shape.ds[n]!;
  return x;
}
