/** Static props: anvil on its stump, slack tub, bar rack and set dressing. */
import {
  CircleGeometry,
  CylinderGeometry,
  DataTexture,
  LinearFilter,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  RGBAFormat,
  TorusGeometry,
  UnsignedByteType,
  Vector3,
  type BufferGeometry,
  type MeshStandardMaterial,
} from 'three';
import { WORLD } from '../contracts/constants';
import { bevelBox, jitterGeometry, loftRoundedRects, taperTube, trs, type StaticBatch } from './kit';
import { ANVIL, ANVIL_X, RACK, ROOM, TUB } from './layout';
import { range, type Rng } from './rng';
import { basisAlong as basis, timber } from './architecture';

const v3 = (x: number, y: number, z: number) => new Vector3(x, y, z);

// ---------------------------------------------------------------- anvil

export function buildAnvil(batch: StaticBatch, rng: Rng): void {
  const { x: ax, z: az, stumpTopY } = ANVIL;
  const face = WORLD.anvilFaceHeightM;
  // Oak stump, slightly irregular, with two iron bands.
  // Built lying along X so the box-projected grain runs up the trunk, then stood upright.
  const stump = jitterGeometry(new CylinderGeometry(0.235, 0.26, stumpTopY, 22, 4), 0.006, rng).rotateZ(-Math.PI / 2);
  batch.add('oak', stump, trs(ax, stumpTopY / 2, az, 0, 0, Math.PI / 2), { tint: 0xcdb9a4 });
  for (const y of [0.08, stumpTopY - 0.07]) {
    const band = new TorusGeometry(y < 0.2 ? 0.258 : 0.243, 0.008, 6, 40);
    band.rotateX(Math.PI / 2);
    batch.add('iron', band, trs(ax, y, az), { tint: 0x5a5450 });
  }
  // Anvil body: lofted from wide feet through a waist up under the face.
  const mid = (ANVIL_X.face0 + ANVIL_X.face1) / 2;
  const body = loftRoundedRects([
    { y: 0, w: 0.42, d: 0.27, r: 0.035 },
    { y: 0.03, w: 0.4, d: 0.25, r: 0.03 },
    { y: 0.075, w: 0.27, d: 0.17, r: 0.03 },
    { y: 0.125, w: 0.19, d: 0.11, r: 0.025 },
    { y: 0.175, w: 0.23, d: 0.1, r: 0.02 },
    { y: 0.215, w: 0.38, d: 0.104, r: 0.014 },
    { y: 0.24, w: 0.395, d: 0.106, r: 0.012 },
  ]);
  batch.add('iron', body, trs(ax + mid, stumpTopY, az), { tint: 0x858587, vary: 0 });
  // Hardened face plate: top exactly at the contract's face height.
  const faceLen = ANVIL_X.face1 - ANVIL_X.face0;
  const faceH = 0.065;
  batch.add('anvilFace', bevelBox(faceLen, faceH, 0.11, 0.007, 3), trs(ax + mid, face - faceH / 2, az), { vary: 0 });
  // Step (softer, lower) and horn.
  const stepTop = face - 0.035;
  batch.add('iron', bevelBox(ANVIL_X.face0 - ANVIL_X.step0, 0.07, 0.1, 0.008), trs(ax + (ANVIL_X.face0 + ANVIL_X.step0) / 2, stepTop - 0.035, az), { tint: 0xafaaab, vary: 0 });
  const hornPts: Vector3[] = [];
  const hornR: number[] = [];
  const n = 12;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = ANVIL_X.step0 + 0.01 + (ANVIL_X.hornTip - ANVIL_X.step0 - 0.01) * t;
    const r = 0.047 * Math.pow(1 - t, 0.85) + 0.005;
    hornPts.push(v3(ax + x, stepTop - 0.047 + 0.035 * t * t, az));
    hornR.push(r);
  }
  batch.add('iron', taperTube(hornPts, hornR, 14, 0.92), undefined, { tint: 0xafaaab, vary: 0 });
  // Hardy and pritchel holes.
  batch.add('charcoal', bevelBox(0.024, 0.003, 0.024, 0.0), trs(ax + ANVIL_X.face1 - 0.045, face + 0.0012, az), { tint: 0x101010, vary: 0 });
  const pritchel = new CylinderGeometry(0.008, 0.008, 0.003, 10);
  batch.add('charcoal', pritchel, trs(ax + ANVIL_X.face1 - 0.1, face + 0.0012, az), { tint: 0x101010, vary: 0 });
}

// ---------------------------------------------------------------- coopered vessels

/** Staves + hoops; returns nothing, adds to the batch. Used by the tub, barrel and bucket. */
export function cooper(
  batch: StaticBatch,
  rng: Rng,
  at: Vector3,
  opts: { radius: number; height: number; staves: number; hoops: number[]; bulge?: number; lid?: boolean; tint?: number },
): void {
  const { radius, height, staves } = opts;
  const bulge = opts.bulge ?? 0;
  const sw = ((2 * Math.PI * radius) / staves) * 1.02;
  for (let i = 0; i < staves; i++) {
    const a = (i / staves) * Math.PI * 2;
    const h = height - rng() * 0.012;
    // Barrel bulge: two half-staves angled out to the belly.
    const segs = bulge > 0 ? 2 : 1;
    for (let s = 0; s < segs; s++) {
      const y0 = (s * h) / segs;
      const y1 = ((s + 1) * h) / segs;
      const r0 = radius + (bulge > 0 ? (s === 0 ? 0 : bulge) : 0);
      const r1 = radius + (bulge > 0 ? (s === 0 ? bulge : 0) : 0.012);
      const p0 = v3(at.x + Math.cos(a) * r0, at.y + y0, at.z + Math.sin(a) * r0);
      const p1 = v3(at.x + Math.cos(a) * r1, at.y + y1, at.z + Math.sin(a) * r1);
      const len = p0.distanceTo(p1);
      const geo = bevelBox(len, sw, 0.029, 0.006);
      const tilt = Math.atan2(r1 - r0, y1 - y0);
      // local Y along the stave height, local X tangential, local Z radial
      batch.add('timber', geo, trs((p0.x + p1.x) / 2, (p0.y + p1.y) / 2, (p0.z + p1.z) / 2, 0, -a + Math.PI / 2, 0).multiply(trs(0, 0, 0, tilt, 0, Math.PI / 2)), {
        tint: opts.tint ?? 0xe2d9cd,
        vary: 0.12,
      });
    }
  }
  for (const hy of opts.hoops) {
    const t = hy / height;
    const r = radius + (bulge > 0 ? bulge * (1 - Math.abs(t * 2 - 1)) : 0.012 * t) + 0.013;
    const hoop = new TorusGeometry(r, 0.007, 8, 48);
    hoop.rotateX(Math.PI / 2);
    hoop.scale(1, 2.6, 1);
    batch.add('iron', hoop, trs(at.x, at.y + hy, at.z), { tint: 0xd2cbc3 });
  }
  const bottom = new CylinderGeometry(radius - 0.01, radius - 0.01, 0.03, 24);
  batch.add('timber', bottom, trs(at.x, at.y + 0.05, at.z), { tint: 0x6a5a4c });
  if (opts.lid) {
    const lid = new CylinderGeometry(radius - 0.004, radius - 0.004, 0.025, 24);
    batch.add('timber', lid, trs(at.x, at.y + height - 0.03, at.z), { tint: 0x8a7a68 });
  }
}

export function buildTub(batch: StaticBatch, rng: Rng, waterMat: MeshStandardMaterial): Mesh {
  cooper(batch, rng, v3(TUB.x, 0, TUB.z), { radius: TUB.radius - 0.012, height: TUB.height, staves: 22, hoops: [0.1, 0.32, TUB.height - 0.07] });
  const water = new Mesh(new CircleGeometry(TUB.radius - 0.02, 40), waterMat);
  water.rotation.x = -Math.PI / 2;
  water.position.set(TUB.x, TUB.waterY, TUB.z);
  water.receiveShadow = true;
  water.name = 'water';
  return water;
}

// ---------------------------------------------------------------- rack

export function buildRack(batch: StaticBatch, rng: Rng): void {
  const { minX, maxX, minZ, maxZ, topY } = RACK;
  const cx = (minX + maxX) / 2;
  const cz = (minZ + maxZ) / 2;
  const w = maxX - minX;
  const d = maxZ - minZ;
  batch.add('oak', bevelBox(w, 0.07, d, 0.015), trs(cx, topY - 0.035, cz), { tint: 0xe2d2c5 });
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const x = cx + sx * (w / 2 - 0.08);
      const z = cz + sz * (d / 2 - 0.06);
      timber(batch, 'oak', v3(x + sx * 0.03, 0, z + sz * 0.02), v3(x, topY - 0.07, z), 0.07, 0.07, { tint: 0xbfac9c });
    }
  for (const sz of [-1, 1]) timber(batch, 'oak', v3(minX + 0.08, 0.22, cz + sz * (d / 2 - 0.06)), v3(maxX - 0.08, 0.22, cz + sz * (d / 2 - 0.06)), 0.05, 0.06);
  // Spare stock: square and round bars along the back of the bench.
  for (let i = 0; i < 4; i++) {
    const len = range(rng, 0.45, 0.75);
    const s = i % 2 === 0 ? 0.02 : 0.016;
    const z = minZ + 0.06 + i * 0.045;
    const x = cx + range(rng, -0.05, 0.05);
    const geo = i === 3 ? new CylinderGeometry(s / 2, s / 2, len, 10).rotateZ(Math.PI / 2) : bevelBox(len, s, s, 0.002);
    batch.add('iron', geo, trs(x, topY + s / 2, z, 0, range(rng, -0.04, 0.04), 0), { tint: 0x898582 });
  }
  // Long bars leaning on the wall beside the bench.
  for (let i = 0; i < 5; i++) {
    const x = maxX + 0.1 + i * 0.05;
    const top = v3(x + range(rng, -0.02, 0.02), range(rng, 1.25, 1.45), ROOM.minZ + 0.03);
    const foot = v3(x + range(rng, 0.0, 0.08), 0.0, ROOM.minZ + 0.3 + range(rng, -0.03, 0.03));
    const s = i % 2 ? 0.018 : 0.022;
    batch.add('iron', bevelBox(top.distanceTo(foot), s, s, 0.002), basis(foot, top), { tint: 0x898582 });
  }
}

// ---------------------------------------------------------------- dressing


/** Builders for hand tools, exported for the hanging set dressing too. */
export interface ToolParts {
  add(key: string, geo: BufferGeometry, x: number, y: number, z: number, rx?: number, ry?: number, rz?: number): void;
}

export function buildDressing(batch: StaticBatch, rng: Rng): void {
  // Right wall: workbench, tool rail with hanging tools, shelf with crocks.
  const wx = ROOM.maxX;
  const bench = { z0: -1.05, z1: 0.55, top: 0.84, depth: 0.5 };
  batch.add('oak', bevelBox(bench.depth, 0.07, bench.z1 - bench.z0, 0.015), trs(wx - bench.depth / 2, bench.top - 0.035, (bench.z0 + bench.z1) / 2), { tint: 0xe2d2c5 });
  for (const z of [bench.z0 + 0.08, bench.z1 - 0.08])
    for (const x of [wx - bench.depth + 0.07, wx - 0.07]) timber(batch, 'oak', v3(x, 0, z), v3(x, bench.top - 0.07, z), 0.07, 0.07, { tint: 0x7a6858 });
  timber(batch, 'oak', v3(wx - 0.25, 0.2, bench.z0 + 0.08), v3(wx - 0.25, 0.2, bench.z1 - 0.08), 0.05, 0.06);
  // Leg vise post and screw.
  timber(batch, 'oak', v3(wx - bench.depth - 0.03, 0, bench.z1 - 0.3), v3(wx - bench.depth - 0.03, bench.top + 0.06, bench.z1 - 0.3), 0.08, 0.06);
  batch.add('iron', new CylinderGeometry(0.012, 0.012, 0.3, 8).rotateZ(Math.PI / 2), trs(wx - bench.depth - 0.02, bench.top - 0.08, bench.z1 - 0.3), { tint: 0x898582 });
  // Things on the bench.
  batch.add('hearthStone', bevelBox(0.22, 0.05, 0.07, 0.012), trs(wx - 0.3, bench.top + 0.025, bench.z0 + 0.3, 0, 0.3, 0), { tint: 0xb0a090 });
  cooper(batch, rng, v3(wx - 0.22, bench.top, -0.25), { radius: 0.13, height: 0.24, staves: 12, hoops: [0.05, 0.19] });

  // Tool rail.
  const railY = 1.5;
  timber(batch, 'oak', v3(wx - 0.04, railY, -1.15), v3(wx - 0.04, railY, 0.65), 0.05, 0.1);
  for (let i = 0; i < 7; i++) {
    const z = -1.0 + i * 0.25;
    batch.add('timber', new CylinderGeometry(0.011, 0.012, 0.09, 8).rotateZ(Math.PI / 2), trs(wx - 0.1, railY - 0.02, z), { tint: 0x8a7a68 });
  }
  // Hanging tongs and hammers built from the same parts as the held tools.
  const hang: ToolParts = {
    add: (key, geo, x, y, z, rx = 0, ry = 0, rz = 0) => batch.add(key, geo, trs(x, y, z, rx, ry, rz)),
  };
  for (let i = 0; i < 3; i++) {
    const z = -1.0 + i * 0.25;
    tongsParts(withMatrix(hang, trs(wx - 0.11, railY - 0.04, z, 0, Math.PI / 2, Math.PI / 2 + range(rng, -0.05, 0.05))), 0.42 + i * 0.05);
  }
  for (let i = 0; i < 2; i++) {
    const z = -0.25 + i * 0.25;
    hammerParts(withMatrix(hang, trs(wx - 0.12, railY - 0.36, z, 0, Math.PI / 2, range(rng, -0.04, 0.04))), i === 0 ? 1.0 : 0.8);
  }
  // Horseshoes on a nail.
  for (let i = 0; i < 3; i++) {
    const shoe = new TorusGeometry(0.06, 0.008, 5, 16, Math.PI * 1.4);
    batch.add('iron', shoe, trs(wx - 0.05, railY - 0.1 - i * 0.012, 0.5, 0, Math.PI / 2, -Math.PI * 0.2 + i * 0.1), { tint: 0xd2cbc3 });
  }
  // Shelf with crocks and jars.
  const shelfY = 1.92;
  batch.add('oak', bevelBox(0.26, 0.04, 1.5, 0.01), trs(wx - 0.13, shelfY, -0.3), { tint: 0xe2d2c5 });
  for (const z of [-0.9, 0.3]) batch.add('oak', bevelBox(0.22, 0.04, 0.05, 0.008), trs(wx - 0.11, shelfY - 0.08, z, 0, 0, 0.6));
  let z = -0.95;
  while (z < 0.35) {
    const r = range(rng, 0.04, 0.075);
    const h = range(rng, 0.1, 0.22);
    const jar = new CylinderGeometry(r * 0.75, r, h, 14, 2);
    const pos = jar.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const k = 1 + 0.25 * Math.sin(((y / h) + 0.5) * Math.PI);
      pos.setX(i, pos.getX(i) * k);
      pos.setZ(i, pos.getZ(i) * k);
    }
    jar.computeVertexNormals();
    batch.add('clay', jar, trs(wx - 0.13, shelfY + 0.02 + h / 2, z + r), { tint: [0xc8a088, 0x9a8a70, 0x6a5040][Math.floor(rng() * 3)], vary: 0.1 });
    z += r * 2 + range(rng, 0.03, 0.1);
  }

  // Front-left corner: a water barrel, charcoal sacks, and a coal box by the window wall.
  cooper(batch, rng, v3(-2.62, 0, 2.0), { radius: 0.25, height: 0.82, staves: 18, hoops: [0.1, 0.4, 0.72], bulge: 0.035, lid: true });
  for (let i = 0; i < 2; i++) {
    const sack = jitterGeometry(new CylinderGeometry(0.17, 0.21, 0.55, 14, 5), 0.025, rng);
    const p = sack.getAttribute('position');
    for (let k = 0; k < p.count; k++) {
      const y = p.getY(k);
      if (y > 0.2) {
        const s = 1 - (y - 0.2) * 1.6;
        p.setX(k, p.getX(k) * s);
        p.setZ(k, p.getZ(k) * s);
      }
    }
    sack.computeVertexNormals();
    batch.add('hessian', sack, trs(-2.05 + i * 0.42, 0.27, 2.12, range(rng, -0.08, 0.08), rng() * 3, range(rng, -0.12, 0.12)));
  }
  const box = { x: -2.72, z: -0.65 };
  for (const [w, d, x, zz] of [
    [0.5, 0.03, 0, -0.3],
    [0.5, 0.03, 0, 0.3],
    [0.03, 0.6, -0.235, 0],
    [0.03, 0.6, 0.235, 0],
  ] as const)
    batch.add('timber', bevelBox(w, 0.36, d, 0.006), trs(box.x + x, 0.18, box.z + zz), { tint: 0x8a7a68 });
  for (let i = 0; i < 70; i++) {
    const r = range(rng, 0.02, 0.04);
    const lump = jitterGeometry(new CylinderGeometry(r, r * 0.9, r * 1.3, 6, 1), 0.006, rng);
    const lx = box.x + range(rng, -0.2, 0.2);
    const lz = box.z + range(rng, -0.26, 0.26);
    const mound = 0.36 + 0.03 * (1 - Math.hypot((lx - box.x) / 0.25, (lz - box.z) / 0.3));
    batch.add('charcoal', lump, trs(lx, mound - r * 0.3, lz, rng() * 3, rng() * 3, rng() * 3), { vary: 0.2 });
  }
  // A shovel and poker leaning against the hearth's right side.
  const hx = -0.27;
  timber(batch, 'timber', v3(hx + 0.02, 0.05, -1.62), v3(hx + 0.01, 1.05, -1.9), 0.03, 0.03, { tint: 0xe2d2c5 });
  batch.add('iron', bevelBox(0.17, 0.2, 0.012, 0.004), trs(hx + 0.03, 0.1, -1.58, 0.28, Math.PI / 2, 0), { tint: 0x403a38 });
  batch.add('iron', new CylinderGeometry(0.006, 0.006, 0.95, 6), basis(v3(hx + 0.05, 0.02, -1.55), v3(hx + 0.03, 0.95, -1.95)).multiply(trs(0, 0, 0, 0, 0, Math.PI / 2)), { tint: 0x303030 });
}

/** Wraps a ToolParts sink so every part is pre-multiplied by `m`. */
function withMatrix(sink: ToolParts, m: Matrix4): ToolParts {
  return {
    add(key, geo, x, y, z, rx = 0, ry = 0, rz = 0) {
      geo.applyMatrix4(trs(x, y, z, rx, ry, rz));
      geo.applyMatrix4(m);
      sink.add(key, geo, 0, 0, 0);
    },
  };
}

// ---------------------------------------------------------------- hand tools

/** Cross-peen hammer: grip at the origin, handle along +Y, face toward -Z, peen toward +Z. */
export function hammerParts(out: ToolParts, scale = 1): void {
  const L = 0.36 * scale;
  const handle: Vector3[] = [];
  const radii: number[] = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    handle.push(v3(-0.06 + t * (L + 0.06), 0, 0));
    radii.push(0.0165 - 0.005 * Math.sin(t * Math.PI * 0.9) + (t > 0.92 ? 0.002 : 0));
  }
  // Built along X (grain follows the handle), stood up along +Y.
  out.add('timber', taperTube(handle, radii, 10, 0.75), 0, 0, 0, 0, 0, Math.PI / 2);
  const hy = L - 0.012;
  const head = 0.036 * scale;
  out.add('iron', bevelBox(head, head, 0.08 * scale, 0.004), 0, hy, -0.005);
  // Face: short rounded cylinder pointing -Z.
  const faceGeo = new CylinderGeometry(head * 0.58, head * 0.62, 0.035 * scale, 16);
  out.add('anvilFace', faceGeo, 0, hy, -0.045 * scale - 0.02 * scale, Math.PI / 2, 0, 0);
  // Cross peen: wedge narrowing toward +Z with its edge along X.
  const peen = loftRoundedRects([
    { y: 0, w: head, d: head, r: 0.004 },
    { y: 0.05 * scale, w: head * 1.05, d: 0.008, r: 0.003 },
  ]);
  out.add('iron', peen, 0, hy, 0.03 * scale, Math.PI / 2, 0, 0);
  // Wedge plate on top of the eye.
  out.add('iron', bevelBox(0.008, 0.004, 0.02, 0.001), 0, hy + head / 2 + 0.001, -0.005);
}

/** Flat-jaw tongs: jaws at the origin (bar runs +X), reins toward -X, opening in the XY plane. */
export function tongsParts(out: ToolParts, length = 0.45): void {
  for (const side of [-1, 1]) {
    const jaw = bevelBox(0.065, 0.008, 0.026, 0.002);
    out.add('iron', jaw, 0.012, side * 0.016, 0);
    const pts = [v3(-0.02, side * 0.016, 0), v3(-0.055, side * 0.006, 0), v3(-0.09, -side * 0.004, 0), v3(-0.2, -side * 0.016, 0), v3(-length, -side * 0.012, 0)];
    const radii = [0.006, 0.0085, 0.0075, 0.0058, 0.005];
    out.add('iron', taperTube(pts, radii, 8, 0.8), 0, 0, 0);
  }
  out.add('iron', new CylinderGeometry(0.008, 0.008, 0.032, 10), -0.07, 0, 0, Math.PI / 2, 0, 0);
}

// ---------------------------------------------------------------- contact shadows

export function createBlobMaterial(): MeshBasicMaterial {
  const N = 64;
  const data = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const d = Math.hypot((x + 0.5) / N - 0.5, (y + 0.5) / N - 0.5) * 2;
      const a = Math.max(0, 1 - d);
      const i = (y * N + x) * 4;
      data[i] = 0;
      data[i + 1] = 0;
      data[i + 2] = 0;
      data[i + 3] = Math.round(a * a * (3 - 2 * a) * 255);
    }
  const tex = new DataTexture(data, N, N, RGBAFormat, UnsignedByteType);
  tex.magFilter = LinearFilter;
  tex.minFilter = LinearFilter;
  tex.needsUpdate = true;
  return new MeshBasicMaterial({
    color: 0x000000,
    map: tex,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
}

export function addBlob(batch: StaticBatch, x: number, z: number, sx: number, sz: number): void {
  const g = new PlaneGeometry(sx, sz);
  g.rotateX(-Math.PI / 2);
  batch.add('blob', g, trs(x, 0.004, z), { keepUV: true, vary: 0 });
}
