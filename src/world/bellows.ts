/**
 * Great bellows beside the hearth: fixed bottom board on a trestle, a hinged top board, a pleated
 * leather bag between them, and a rocker lever on a back post whose handle the smith pulls down.
 * bellows01: 0 = handle raised / bag full, 1 = handle pressed / bag squeezed.
 */
import {
  BufferAttribute,
  BufferGeometry,
  DynamicDrawUsage,
  ExtrudeGeometry,
  Group,
  Mesh,
  Shape,
  Vector3,
  type Material,
} from 'three';
import { bevelBox, boxUV, taperTube, trs, type StaticBatch } from './kit';
import { BELLOWS, HEARTH } from './layout';
import { timber } from './architecture';

const v3 = (x: number, y: number, z: number) => new Vector3(x, y, z);

const BOARD_T = 0.035;
const OPEN_DEG = 17;
const CLOSED_DEG = 4;
const LEVER_RAISED_DEG = 6;
const LEVER_PRESSED_DEG = 24;
/** Distance from the hinge (along -X) where the lever rod meets the top board. */
const ROD_AT = 0.56;

function boardGeometry(): BufferGeometry {
  const shape = new Shape();
  // Use the parametric outline in order around the drop.
  const ordered: [number, number][] = [];
  const len = BELLOWS.hingeX - BELLOWS.tailX;
  const N = 40;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const w = BELLOWS.halfWidth * Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.78 + 0.02)), 0.8) * (0.35 + 0.65 * t);
    ordered.push([-t * len, w]);
  }
  for (let i = N; i >= 0; i--) {
    const t = i / N;
    const w = BELLOWS.halfWidth * Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.78 + 0.02)), 0.8) * (0.35 + 0.65 * t);
    ordered.push([-t * len, -w]);
  }
  shape.moveTo(ordered[0]![0], ordered[0]![1]);
  for (const [x, z] of ordered.slice(1)) shape.lineTo(x, z);
  const g = new ExtrudeGeometry(shape, { depth: BOARD_T - 0.01, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.005, bevelSegments: 2 });
  // Shape is in XY; Rx(+90deg) sends shape Y -> world Z and the extrusion -> world -Y.
  g.rotateX(Math.PI / 2);
  g.translate(0, BOARD_T - 0.005, 0);
  g.computeVertexNormals();
  boxUV(g, 0.8, 0.2);
  return g;
}

export interface Bellows {
  group: Group;
  update(bellows01: number): void;
}

export function buildBellows(batch: StaticBatch, mats: { timber: Material; leather: Material; iron: Material }): Bellows {
  const { hingeX, tailX, z, bottomY, pivot, leverLength } = BELLOWS;
  const group = new Group();
  group.name = 'bellows';

  // Static: trestle, bottom board, nozzle block and pipe, lever post.
  for (const x of [tailX + 0.12, hingeX - 0.12])
    for (const s of [-1, 1]) timber(batch, 'oak', v3(x, 0, z + s * 0.2), v3(x, bottomY, z + s * 0.16), 0.06, 0.06, { tint: 0x7a6858 });
  for (const s of [-1, 1]) timber(batch, 'oak', v3(tailX + 0.06, bottomY - 0.05, z + s * 0.17), v3(hingeX - 0.06, bottomY - 0.05, z + s * 0.17), 0.05, 0.07);
  batch.add('timber', boardGeometry(), trs(hingeX, bottomY - BOARD_T, z), { tint: 0x8a7462 });
  batch.add('oak', bevelBox(0.12, 0.11, 0.14, 0.012), trs(hingeX + 0.04, bottomY + 0.03, z), { tint: 0x7a6858 });
  batch.add('iron', taperTube([v3(hingeX + 0.09, bottomY + 0.03, z), v3(HEARTH.minX - 0.02, bottomY + 0.05, z + 0.04), v3(HEARTH.minX + 0.05, bottomY + 0.06, z + 0.05)], [0.03, 0.026, 0.026], 12), undefined, { tint: 0x4a4440 });
  timber(batch, 'oak', v3(pivot.x, 0, pivot.z), v3(pivot.x, pivot.y + 0.05, pivot.z), 0.09, 0.09, { tint: 0x6a5a4c });
  timber(batch, 'oak', v3(pivot.x - 0.12, pivot.y - 0.25, pivot.z + 0.02), v3(pivot.x - 0.12, pivot.y + 0.02, pivot.z + 0.02), 0.03, 0.06);

  // Dynamic: top board (pivots about the hinge), lever (pivots about the post), rod, bag.
  const topPivot = new Group();
  topPivot.position.set(hingeX, bottomY, z);
  const topBoard = new Mesh(boardGeometry(), mats.timber);
  colorize(topBoard.geometry, 0.62, 0.54, 0.46);
  topBoard.castShadow = true;
  topBoard.receiveShadow = true;
  // A weight stone on the top board and a nozzle strap.
  const weight = new Mesh(bevelBox(0.16, 0.08, 0.13, 0.025), mats.iron);
  colorize(weight.geometry, 0.35, 0.33, 0.32);
  weight.position.set(-0.62, BOARD_T + 0.04, 0);
  weight.castShadow = true;
  topPivot.add(topBoard, weight);

  const leverPivot = new Group();
  leverPivot.position.set(pivot.x, pivot.y, pivot.z);
  const lever = new Mesh(bevelBox(leverLength, 0.065, 0.055, 0.012), mats.timber);
  boxUV(lever.geometry, 1.6, 0.4);
  colorize(lever.geometry, 0.6, 0.5, 0.42);
  // local X along the lever toward +Z
  lever.rotation.y = -Math.PI / 2;
  lever.position.set(0, 0, leverLength / 2);
  lever.castShadow = true;
  const handle = new Mesh(taperTube([v3(-0.18, 0, 0), v3(0.18, 0, 0)], [0.02, 0.02], 10), mats.timber);
  boxUV(handle.geometry, 1.6, 0.4);
  colorize(handle.geometry, 0.75, 0.62, 0.5);
  handle.position.set(0, 0, leverLength - 0.03);
  handle.castShadow = true;
  leverPivot.add(lever, handle);

  const rod = new Mesh(taperTube([v3(0, 0, 0), v3(0, 1, 0)], [0.007, 0.007], 6, 1, false), mats.iron);
  colorize(rod.geometry, 0.3, 0.29, 0.28);
  rod.castShadow = true;

  // Pleated leather bag between the boards.
  const N = 48;
  const K = 7;
  const ring = outlineRing(N);
  const bagPos = new Float32Array(N * (K + 1) * 3);
  const bagUv = new Float32Array(N * (K + 1) * 2);
  const idx: number[] = [];
  for (let k = 0; k <= K; k++)
    for (let i = 0; i < N; i++) {
      bagUv[(k * N + i) * 2] = (i / N) * 3;
      bagUv[(k * N + i) * 2 + 1] = k / K;
    }
  for (let k = 0; k < K; k++)
    for (let i = 0; i < N; i++) {
      const a = k * N + i;
      const b = k * N + ((i + 1) % N);
      idx.push(a, b, a + N, b, b + N, a + N);
    }
  const bagGeo = new BufferGeometry();
  const bagAttr = new BufferAttribute(bagPos, 3).setUsage(DynamicDrawUsage);
  bagGeo.setAttribute('position', bagAttr);
  bagGeo.setAttribute('uv', new BufferAttribute(bagUv, 2));
  bagGeo.setIndex(idx);
  colorize(bagGeo, 1, 1, 1);
  const bag = new Mesh(bagGeo, mats.leather);
  bag.castShadow = true;
  bag.receiveShadow = true;
  bag.frustumCulled = false;

  group.add(topPivot, leverPivot, rod, bag);

  const tmp = v3(0, 0, 0);
  let last = -1;
  const update = (b01: number): void => {
    const b = Math.min(1, Math.max(0, b01));
    if (Math.abs(b - last) < 1e-4) return;
    last = b;
    const theta = ((OPEN_DEG + (CLOSED_DEG - OPEN_DEG) * b) * Math.PI) / 180;
    topPivot.rotation.z = -theta; // lifts the tail (-X) end
    const phi = ((LEVER_RAISED_DEG + (LEVER_PRESSED_DEG - LEVER_RAISED_DEG) * b) * Math.PI) / 180;
    leverPivot.rotation.x = phi; // positive tips the +Z end down

    // Rod from the lever (above the board point) down to the top board.
    const boardPt = v3(hingeX - ROD_AT * Math.cos(theta), bottomY + ROD_AT * Math.sin(theta) + BOARD_T, z);
    const leverDist = (z - pivot.z) / Math.cos(phi);
    const leverPt = v3(pivot.x, pivot.y - leverDist * Math.sin(phi), z);
    rod.position.copy(boardPt);
    rod.scale.set(1, leverPt.y - boardPt.y, 1);
    rod.position.x = leverPt.x;
    tmp.set(0, 0, 0);

    // Bag: rings interpolate between the bottom board top and the top board underside,
    // bulging outward in alternating pleats that fold tighter as the bag closes.
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    for (let k = 0; k <= K; k++) {
      const f = k / K;
      const pleat = (k % 2 === 1 ? 1 : 0.25) * Math.sin(Math.PI * f) * (0.05 - 0.02 * (1 - b));
      for (let i = 0; i < N; i++) {
        const [lx, lz, nx, nz] = ring[i]!;
        // top board point (hinge-local, rotated)
        const tx = lx * cosT;
        const ty = -lx * sinT; // lx <= 0, so this lifts with theta
        const bx = lx;
        const by = 0;
        const gap = Math.max(0, ty - by);
        const bulge = pleat * Math.min(1, gap * 6 + 0.15);
        const o = (k * N + i) * 3;
        bagPos[o] = hingeX + bx + (tx - bx) * f + nx * bulge;
        bagPos[o + 1] = bottomY + by + (ty - by) * f + 0.002;
        bagPos[o + 2] = z + lz + nz * bulge;
      }
    }
    bagAttr.needsUpdate = true;
    bagGeo.computeVertexNormals();
    bagGeo.computeBoundingSphere();
  };
  update(0);
  return { group, update };
}

/** Outline with outward normals, slightly inset from the board edge. */
function outlineRing(n: number): [number, number, number, number][] {
  const len = BELLOWS.hingeX - BELLOWS.tailX;
  const raw: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const s = i / n; // around: 0..0.5 one side hinge->tail, 0.5..1 back
    const t = s < 0.5 ? s * 2 : 2 - s * 2;
    const side = s < 0.5 ? 1 : -1;
    const tt = 0.03 + t * 0.95;
    const w = (BELLOWS.halfWidth - 0.02) * Math.pow(Math.sin(Math.PI * Math.min(1, tt * 0.78 + 0.02)), 0.8) * (0.35 + 0.65 * tt);
    raw.push([-tt * len, side * w]);
  }
  return raw.map((p, i) => {
    const a = raw[(i - 1 + n) % n]!;
    const b = raw[(i + 1) % n]!;
    let nx = b[1] - a[1];
    let nz = -(b[0] - a[0]);
    const l = Math.hypot(nx, nz) || 1;
    nx /= l;
    nz /= l;
    // ensure outward (away from the board's centre line)
    const cx = -len * 0.5;
    if ((p[0] - cx) * nx + p[1] * nz < 0) {
      nx = -nx;
      nz = -nz;
    }
    return [p[0], p[1], nx, nz];
  });
}

/** Constant vertex colour so vertex-coloured materials render these dynamic meshes. */
function colorize(g: BufferGeometry, r: number, gg: number, b: number): void {
  const n = g.getAttribute('position').count;
  const c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    c[i * 3] = r;
    c[i * 3 + 1] = gg;
    c[i * 3 + 2] = b;
  }
  g.setAttribute('color', new BufferAttribute(c, 3));
}
