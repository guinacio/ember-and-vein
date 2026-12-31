/**
 * Geometry kit: bevelled primitives, lofts, box-projected metre UVs and a static batcher that
 * merges every static piece sharing a material into one mesh (one draw call per material).
 */
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  Euler,
  Float32BufferAttribute,
  Matrix4,
  Mesh,
  Quaternion,
  Vector3,
  type Material,
  type Object3D,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { range, type Rng } from './rng';

// ---------------------------------------------------------------- transforms

const _q = new Quaternion();
const _e = new Euler();
const _s = new Vector3(1, 1, 1);
const _p = new Vector3();

/** Matrix from position + Euler rotation (XYZ, radians). */
export function trs(x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): Matrix4 {
  _q.setFromEuler(_e.set(rx, ry, rz));
  return new Matrix4().compose(_p.set(x, y, z), _q, _s);
}

/** A matrix placing local +X along the segment a->b, centred between them. */
export function alongSegment(a: Vector3, b: Vector3, roll = 0): Matrix4 {
  const dir = new Vector3().subVectors(b, a);
  const len = dir.length();
  dir.divideScalar(len || 1);
  const q = new Quaternion().setFromUnitVectors(new Vector3(1, 0, 0), dir);
  if (roll) q.multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), roll));
  return new Matrix4().compose(new Vector3().addVectors(a, b).multiplyScalar(0.5), q, _s);
}

// ---------------------------------------------------------------- primitives

/** Box with rounded (bevelled) edges. Plain box when the radius is tiny. */
export function bevelBox(w: number, h: number, d: number, r = 0.015, seg = 2): BufferGeometry {
  const rr = Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4);
  if (rr < 0.002) return new BoxGeometry(w, h, d);
  return new RoundedBoxGeometry(w, h, d, seg, rr);
}

/** Cut the UVs on the flat faces before rounding and chipping the edges. */
export function fieldstone(w: number, h: number, d: number, rng: Rng, tileSize?: number, spacing = 0.024): BufferGeometry {
  // Spend subdivisions on the visible plane. Along the buried axis we
  // only need the two bevel bands and the flat span between them.
  const slab = h < .1;
  const segments = (span: number) => Math.max(4, Math.ceil(span / (slab ? .016 : spacing)));
  const block = new BoxGeometry(w, h, d, segments(w), slab ? 3 : segments(h), slab ? segments(d) : 3);
  const pos = block.getAttribute('position');
  const radius = Math.min(.026, .29 * Math.min(w,h,d));
  const axis = slab ? 1 : 2;
  const half = (slab ? h : d)/2;
  for (let i = 0; i < pos.count; i++) {
    const coord = pos.getComponent(i, axis);
    if (Math.abs(coord) < half*.8) pos.setComponent(i, axis, Math.sign(coord)*(half-radius));
  }
  const tile = tileSize ?? (slab ? .37 : .69);
  // Keep the mirror seams off large, uninterrupted faces.
  const offset = (span: number) => tileSize ? range(rng, span/(2*tile), 1-span/(2*tile)) : rng();
  boxUV(block, tile, tile, offset(w), offset(Math.max(h,d)));
  const extent = new Vector3(w,h,d).multiplyScalar(.5).addScalar(-radius);
  const low = extent.clone().negate();
  const point = new Vector3();
  const core = new Vector3();
  const seed = rng() * 31;
  for (let i = 0; i < pos.count; i++) {
    point.fromBufferAttribute(pos, i);
    core.copy(point).clamp(low, extent);
    const { x, y, z } = point;
    const chip = Math.sin(51*x + 41*y + seed) * Math.cos(34*z - 28*y + seed)
      + .6*Math.sin(109*z + 94*y - 71*x);
    const nick = slab && Math.abs(z) > d/2-radius ? .11*Math.sin(161*x + seed) : 0;
    point.sub(core).setLength(radius * (1 + chip*.17 + nick)).add(core);
    pos.setXYZ(i, point.x, point.y, point.z);
  }
  block.computeVertexNormals();
  return block;
}

/** Pushes every vertex outward along its normal by a smooth random amount (organic lumps). */
export function jitterGeometry(geo: BufferGeometry, amount: number, rng: Rng): BufferGeometry {
  const g = geo.index ? geo : geo;
  const pos = g.getAttribute('position') as BufferAttribute;
  // Displace by position-hashed noise so coincident vertices stay welded.
  const seed = rng() * 1000;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n =
      Math.sin(x * 37.1 + seed) * Math.sin(y * 29.7 + seed * 1.3) * Math.sin(z * 33.3 + seed * 0.7) +
      0.5 * Math.sin(x * 91 + y * 57 + seed);
    const len = Math.hypot(x, y, z) || 1;
    const k = 1 + (n * amount) / len;
    pos.setXYZ(i, x * k, y * k, z * k);
  }
  g.computeVertexNormals();
  return g;
}

export interface LoftLevel {
  y: number;
  /** Full size along X and Z. */
  w: number;
  d: number;
  /** Corner radius. */
  r: number;
  /** Optional centre offset. */
  x?: number;
  z?: number;
}

/** Lofts rounded rectangles through the given levels (ascending y), capped at both ends. */
export function loftRoundedRects(levels: readonly LoftLevel[], cornerSeg = 4): BufferGeometry {
  const ringN = cornerSeg * 4 + 4;
  const positions: number[] = [];
  const ring = (lv: LoftLevel): void => {
    const r = Math.min(lv.r, lv.w / 2 - 1e-4, lv.d / 2 - 1e-4);
    const hx = lv.w / 2 - r;
    const hz = lv.d / 2 - r;
    const corners: [number, number, number][] = [
      [hx, hz, 0],
      [-hx, hz, Math.PI / 2],
      [-hx, -hz, Math.PI],
      [hx, -hz, (3 * Math.PI) / 2],
    ];
    for (const [cx, cz, a0] of corners) {
      for (let k = 0; k <= cornerSeg; k++) {
        const a = a0 + (k / cornerSeg) * (Math.PI / 2);
        positions.push((lv.x ?? 0) + cx + Math.cos(a) * r, lv.y, (lv.z ?? 0) + cz + Math.sin(a) * r);
      }
    }
  };
  for (const lv of levels) ring(lv);
  const L = levels.length;
  // caps: centre vertices
  const bottomC = positions.length / 3;
  positions.push(levels[0]!.x ?? 0, levels[0]!.y, levels[0]!.z ?? 0);
  const topC = positions.length / 3;
  positions.push(levels[L - 1]!.x ?? 0, levels[L - 1]!.y, levels[L - 1]!.z ?? 0);
  const idx: number[] = [];
  for (let l = 0; l < L - 1; l++) {
    for (let i = 0; i < ringN; i++) {
      const a = l * ringN + i;
      const b = l * ringN + ((i + 1) % ringN);
      const c = (l + 1) * ringN + i;
      const d = (l + 1) * ringN + ((i + 1) % ringN);
      idx.push(a, c, b, b, c, d);
    }
  }
  for (let i = 0; i < ringN; i++) {
    idx.push(bottomC, i, (i + 1) % ringN);
    const t0 = (L - 1) * ringN;
    idx.push(topC, t0 + ((i + 1) % ringN), t0 + i);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(positions, 3));
  g.setIndex(idx);
  // Split caps from walls for crisp normals: convert to non-indexed then compute flat-ish normals
  // would facet the sides, so instead compute smooth normals and accept soft cap edges (bevel look).
  g.computeVertexNormals();
  return g;
}

/**
 * Tube along a polyline of centres with per-point radius (and optional vertical squash),
 * used for the horn, reins and handles.
 */
export function taperTube(
  points: readonly Vector3[],
  radii: readonly number[],
  radial = 10,
  squashY = 1,
  capEnds = true,
): BufferGeometry {
  const positions: number[] = [];
  const idx: number[] = [];
  const n = points.length;
  const up = new Vector3(0, 1, 0);
  const t = new Vector3();
  const nrm = new Vector3();
  const bin = new Vector3();
  for (let i = 0; i < n; i++) {
    const p = points[i]!;
    const a = points[Math.max(0, i - 1)]!;
    const b = points[Math.min(n - 1, i + 1)]!;
    t.subVectors(b, a).normalize();
    const ref = Math.abs(t.dot(up)) > 0.95 ? new Vector3(1, 0, 0) : up;
    bin.crossVectors(t, ref).normalize();
    nrm.crossVectors(bin, t).normalize();
    for (let k = 0; k < radial; k++) {
      const ang = (k / radial) * Math.PI * 2;
      const c = Math.cos(ang) * radii[i]!;
      const s = Math.sin(ang) * radii[i]! * squashY;
      positions.push(p.x + nrm.x * s + bin.x * c, p.y + nrm.y * s + bin.y * c, p.z + nrm.z * s + bin.z * c);
    }
  }
  for (let i = 0; i < n - 1; i++)
    for (let k = 0; k < radial; k++) {
      const a = i * radial + k;
      const b = i * radial + ((k + 1) % radial);
      const c = a + radial;
      const d = b + radial;
      idx.push(a, b, c, b, d, c);
    }
  if (capEnds) {
    const c0 = positions.length / 3;
    positions.push(points[0]!.x, points[0]!.y, points[0]!.z);
    const c1 = positions.length / 3;
    positions.push(points[n - 1]!.x, points[n - 1]!.y, points[n - 1]!.z);
    for (let k = 0; k < radial; k++) {
      idx.push(c0, (k + 1) % radial, k);
      idx.push(c1, (n - 1) * radial + k, (n - 1) * radial + ((k + 1) % radial));
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(positions, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// ---------------------------------------------------------------- UVs

/**
 * Box-projected UVs in metres (divided by tile size), computed in the geometry's local frame so
 * the grain of a timber built along local X follows the timber after rotation.
 */
export function boxUV(geo: BufferGeometry, tileU: number, tileV = tileU, offU = 0, offV = 0): void {
  const pos = geo.getAttribute('position') as BufferAttribute;
  const nor = geo.getAttribute('normal') as BufferAttribute;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ax = Math.abs(nor.getX(i));
    const ay = Math.abs(nor.getY(i));
    const az = Math.abs(nor.getZ(i));
    let u: number;
    let v: number;
    if (ax >= ay && ax >= az) {
      u = z;
      v = y;
    } else if (ay >= az) {
      u = x;
      v = z;
    } else {
      u = x;
      v = y;
    }
    uv[i * 2] = u / tileU + offU;
    uv[i * 2 + 1] = v / tileV + offV;
  }
  geo.setAttribute('uv', new BufferAttribute(uv, 2));
}

// ---------------------------------------------------------------- static batch

export interface BatchAddOptions {
  /** Isolate a detail's variations from the rest of the room. */
  rng?: Rng;
  /** Linear tint multiplier (vertex colour). */
  tint?: Color | number;
  /** Random brightness variation +-; default 0.08. */
  vary?: number;
  /** Texture tile size in metres (u, v); default from the material entry. */
  tile?: [number, number];
  /** Keep the geometry's own UVs instead of box-projecting. */
  keepUV?: boolean;
  /** Retain the colours already painted on the vertices. */
  keepColor?: boolean;
}

interface BatchEntry {
  material: Material;
  tile: [number, number];
  pieces: BufferGeometry[];
  castShadow: boolean;
  receiveShadow: boolean;
}

const _c = new Color();

export class StaticBatch {
  private readonly entries = new Map<string, BatchEntry>();
  constructor(private readonly rng: Rng) {}

  define(key: string, material: Material, tile: [number, number], shadows = { cast: true, receive: true }): void {
    this.entries.set(key, { material, tile, pieces: [], castShadow: shadows.cast, receiveShadow: shadows.receive });
  }

  /** Adds a piece in local space transformed by `matrix`. The geometry is consumed. */
  add(key: string, geometry: BufferGeometry, matrix?: Matrix4, options: BatchAddOptions = {}): void {
    const entry = this.entries.get(key);
    if (!entry) throw new Error(`StaticBatch: unknown material key ${key}`);
    const rng = options.rng ?? this.rng;
    let g = geometry;
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    const painted = options.keepColor && g.getAttribute('color');
    for (const name of Object.keys(g.attributes)) {
      if (name !== 'position' && name !== 'normal' && !(options.keepUV && name === 'uv')) g.deleteAttribute(name);
    }
    if (!options.keepUV) {
      const tile = options.tile ?? entry.tile;
      boxUV(g, tile[0], tile[1], rng(), rng());
    }
    if (!g.index) {
      const n = g.getAttribute('position').count;
      const ix = new (n > 65535 ? Uint32Array : Uint16Array)(n);
      for (let i = 0; i < n; i++) ix[i] = i;
      g.setIndex(new BufferAttribute(ix, 1));
    }
    if (painted) g.setAttribute('color', painted);
    else {
      const count = g.getAttribute('position').count;
      const vary = options.vary ?? 0.08;
      _c.set(options.tint ?? 0xffffff);
      const k = 1 + (rng() * 2 - 1) * vary;
      const col = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        col[i * 3] = _c.r * k;
        col[i * 3 + 1] = _c.g * k;
        col[i * 3 + 2] = _c.b * k;
      }
      g.setAttribute('color', new BufferAttribute(col, 3));
    }
    if (matrix) g.applyMatrix4(matrix);
    // Normalise index type so mergeGeometries does not choke on mixed widths.
    entry.pieces.push(g);
  }

  /** Merges each material's pieces into one mesh and adds them to `parent`. */
  build(parent: Object3D): Mesh[] {
    const meshes: Mesh[] = [];
    for (const [key, entry] of this.entries) {
      if (entry.pieces.length === 0) continue;
      const merged = mergeGeometries(entry.pieces.map(toUint32Index), false);
      if (!merged) throw new Error(`StaticBatch: merge failed for ${key}`);
      merged.computeBoundingSphere();
      merged.computeBoundingBox();
      const mesh = new Mesh(merged, entry.material);
      mesh.name = `static:${key}`;
      mesh.castShadow = entry.castShadow;
      mesh.receiveShadow = entry.receiveShadow;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      parent.add(mesh);
      meshes.push(mesh);
      for (const p of entry.pieces) p.dispose();
      entry.pieces.length = 0;
    }
    return meshes;
  }
}

function toUint32Index(g: BufferGeometry): BufferGeometry {
  const index = g.index!;
  if (index.array instanceof Uint32Array) return g;
  g.setIndex(new BufferAttribute(Uint32Array.from(index.array as ArrayLike<number>), 1));
  return g;
}
