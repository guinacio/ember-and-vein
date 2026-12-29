/**
 * Finding what a ray meets in a chunk of rock without trying all of its ten thousand triangles: they are sorted into half
 * metre boxes the first time a ray comes near, and a ray looks only into the boxes it passes through.
 */
import * as THREE from 'three';
import { ROCK, type RockChunk } from '../../contracts/rock';

const PER_SIDE = 8;
/** A chunk's rock stands a little out of it. */
const BOX_M = (ROCK.chunkM + 2 * ROCK.reliefM) / PER_SIDE;
const boxOf = (v: number) => Math.min(PER_SIDE - 1, Math.max(0, Math.floor(v / BOX_M)));

/** Triangles by box: those of box `b` are `list[start[b]]` up to `list[start[b + 1]]`. */
function sort(p: Float32Array, count: number, [x0, y0, z0]: readonly number[]): { start: Uint32Array; list: Uint32Array } {
  const start = new Uint32Array(PER_SIDE ** 3 + 1);
  const lo = new Uint8Array(count * 3), hi = new Uint8Array(count * 3);
  const from = [x0!, y0!, z0!];
  const each = (t: number, visit: (box: number) => void) => {
    for (let y = lo[t * 3 + 1]!; y <= hi[t * 3 + 1]!; y++) for (let z = lo[t * 3 + 2]!; z <= hi[t * 3 + 2]!; z++) for (let x = lo[t * 3]!; x <= hi[t * 3]!; x++) visit(x + PER_SIDE * (z + PER_SIDE * y));
  };
  for (let t = 0; t < count; t++) {
    for (let k = 0; k < 3; k++) {
      const a = p[t * 9 + k]!, b = p[t * 9 + 3 + k]!, c = p[t * 9 + 6 + k]!;
      lo[t * 3 + k] = boxOf(Math.min(a, b, c) - from[k]! - 1e-4);
      hi[t * 3 + k] = boxOf(Math.max(a, b, c) - from[k]! + 1e-4);
    }
    each(t, (box) => void start[box + 1]!++);
  }
  for (let b = 1; b < start.length; b++) start[b]! += start[b - 1]!;
  const at = start.slice(), list = new Uint32Array(start[start.length - 1]!);
  for (let t = 0; t < count; t++) each(t, (box) => void (list[at[box]!++] = t));
  return { start, list };
}

const [a, b, c, point, normal] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
const box = new THREE.Box3(), entry = new THREE.Vector3();

/**
 * In place of a mesh's own `raycast`. The mesh lies at the origin, unturned, with three corners for each triangle. What is
 * met is told as a triangle of the core's list, also where the lining has cut that one in two (`fromLining`).
 */
export function chunkRaycast(positions: Float32Array, front: readonly number[], { seen, key }: Pick<RockChunk, 'seen' | 'key'>): THREE.Mesh['raycast'] {
  const from = key.map((v) => v * ROCK.chunkM - ROCK.reliefM), count = front.length + seen;
  let sorted: ReturnType<typeof sort> | null = null;
  return function (this: THREE.Mesh, { ray, near, far }, hits) {
    box.min.set(from[0]!, from[1]!, from[2]!);
    box.max.copy(box.min).addScalar(BOX_M * PER_SIDE);
    if (!box.containsPoint(ray.origin) && !(ray.intersectBox(box, entry) && entry.distanceTo(ray.origin) <= far)) return;
    const { start, list } = (sorted ??= sort(positions, count, from));
    const { origin: o, direction: d } = ray;
    let t = box.containsPoint(ray.origin) ? 0 : entry.distanceTo(o);
    const cell = [boxOf(o.x + d.x * t - from[0]!), boxOf(o.y + d.y * t - from[1]!), boxOf(o.z + d.z * t - from[2]!)];
    const dir = [d.x, d.y, d.z], org = [o.x, o.y, o.z];
    let best = Infinity, face = -1;
    for (let steps = 0; steps < PER_SIDE * 3 + 2; steps++) {
      const at = cell[0]! + PER_SIDE * (cell[2]! + PER_SIDE * cell[1]!);
      for (let i = start[at]!; i < start[at + 1]!; i++) {
        const tri = list[i]! * 9;
        a.fromArray(positions, tri);
        b.fromArray(positions, tri + 3);
        c.fromArray(positions, tri + 6);
        if (!ray.intersectTriangle(a, b, c, true, point)) continue;
        const away = point.distanceTo(o);
        if (away < near || away > far || away >= best) continue;
        best = away;
        face = tri / 9;
      }
      // On to the box behind the nearest wall of this one.
      let axis = 0, wall = Infinity;
      for (let k = 0; k < 3; k++) {
        if (Math.abs(dir[k]!) < 1e-9) continue;
        const to = (from[k]! + (cell[k]! + (dir[k]! > 0 ? 1 : 0)) * BOX_M - org[k]!) / dir[k]!;
        if (to < wall) [wall, axis] = [to, k];
      }
      t = wall;
      cell[axis]! += dir[axis]! > 0 ? 1 : -1;
      // A triangle can reach out of its box, so one found is the nearest only when the ray has come as far as it.
      if (best <= t || t > far || cell[axis]! < 0 || cell[axis]! >= PER_SIDE) break;
    }
    if (face < 0) return;
    a.fromArray(positions, face * 9);
    b.fromArray(positions, face * 9 + 3);
    c.fromArray(positions, face * 9 + 6);
    THREE.Triangle.getNormal(a, b, c, normal);
    const own = front[face] ?? face - front.length;
    hits.push({
      distance: best, point: ray.at(best, new THREE.Vector3()), object: this, faceIndex: own,
      face: { a: own * 3, b: own * 3 + 1, c: own * 3 + 2, normal: normal.clone(), materialIndex: 0 },
    });
  };
}
