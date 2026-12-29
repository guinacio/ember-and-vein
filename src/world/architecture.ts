/** Shell of the smithy: walls, floor, roof, doorway, window, and the dusk valley outside. */
import {
  BackSide,
  BoxGeometry,
  Color,
  BufferAttribute,
  BufferGeometry,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Matrix4,
  Mesh,
  Path,
  Shape,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  CircleGeometry,
  type MeshStandardMaterial,
  type Object3D,
  type Texture,
} from 'three';
import { bevelBox, fieldstone, trs, type StaticBatch } from './kit';
import { DOOR, ROOM, WINDOW } from './layout';
import { mulberry32, range, type Rng } from './rng';

const SLOPE = 0.5; // roof rise per metre
const ROOF_TOP = 4.02; // top surface of the rafters at the ridge
const roofY = (absZ: number) => ROOF_TOP - SLOPE * absZ;
const ALPHA = Math.atan(SLOPE);

// ---------------------------------------------------------------- timber helper

const _x = new Vector3();
const _y = new Vector3();
const _z = new Vector3();
const UP = new Vector3(0, 1, 0);

/** Matrix whose local X runs a->b (length along X), local Y kept as upright as possible. */
export function basisAlong(a: Vector3, b: Vector3, roll = 0): Matrix4 {
  _x.subVectors(b, a).normalize();
  const ref = Math.abs(_x.dot(UP)) > 0.98 ? new Vector3(0, 0, 1) : UP;
  _z.crossVectors(_x, ref).normalize();
  _y.crossVectors(_z, _x).normalize();
  if (roll) {
    const c = Math.cos(roll);
    const s = Math.sin(roll);
    const y2 = _y.clone().multiplyScalar(c).addScaledVector(_z, s);
    const z2 = _z.clone().multiplyScalar(c).addScaledVector(_y, -s);
    _y.copy(y2);
    _z.copy(z2);
  }
  const m = new Matrix4().makeBasis(_x, _y, _z);
  m.setPosition(new Vector3().addVectors(a, b).multiplyScalar(0.5));
  return m;
}

/** A few millimetres of runout and variable chamfers along hewn beams.
 * Samples on each shared edge use the same local position to avoid splits.
 */
function hewnBeam(length: number, height: number, width: number, bevel: number, seed: number) {
  const beam = new BoxGeometry(length, height, width, Math.ceil(length/.139), 3, 3);
  const pos = beam.getAttribute('position');
  const point = new Vector3();
  const closest = new Vector3();
  const halfH = height/2, halfW = width/2;
  for (let i = 0; i < pos.count; i++) {
    point.fromBufferAttribute(pos, i);
    const x = point.x;
    const chatter = Math.sin(seed + 7.7*x)*Math.cos(15.3*x + point.z*21 + point.y*14);
    const r = bevel*(.78 + .38*chatter);
    // Place the intermediate rings at the start of each bevel.
    if (Math.abs(point.y) < halfH*.8) point.y = Math.sign(point.y)*(halfH - r);
    if (Math.abs(point.z) < halfW*.8) point.z = Math.sign(point.z)*(halfW - r);
    closest.set(x, Math.sign(point.y)*Math.min(Math.abs(point.y),halfH-r),
      Math.sign(point.z)*Math.min(Math.abs(point.z),halfW-r));
    point.sub(closest).setLength(r).add(closest);
    point.y += .0016*chatter + .0025*Math.sin(3.8*x+seed);
    point.z += .0014*Math.sin(9.4*x+seed);
    pos.setXYZ(i,point.x,point.y,point.z);
  }
  beam.computeVertexNormals();
  return beam;
}

/** A bevelled timber of cross-section w (local Z) x h (local Y) from a to b. */
export function timber(batch: StaticBatch, key: string, a: Vector3, b: Vector3, w: number, h: number, opts: { tint?: Color | number; r?: number; roll?: number } = {}): void {
  const len = a.distanceTo(b);
  const bevel = opts.r ?? .012;
  const beam = len > .58 && w >= .075 && h >= .075
    ? hewnBeam(len, h, w, bevel, 13*a.x + 7*b.y + 21*a.z)
    : bevelBox(len, h, w, bevel);
  batch.add(key, beam, basisAlong(a, b, opts.roll), { tint: opts.tint });
}

const v3 = (x: number, y: number, z: number) => new Vector3(x, y, z);

// ---------------------------------------------------------------- walls

function extrudeWall(shape: Shape, depth: number): ExtrudeGeometry {
  return new ExtrudeGeometry(shape, {
    depth: depth - 0.04,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.02,
    bevelSegments: 2,
    curveSegments: 4,
  });
}

function rectShape(pts: [number, number][]): Shape {
  const s = new Shape();
  s.moveTo(pts[0]![0], pts[0]![1]);
  for (let i = 1; i < pts.length; i++) s.lineTo(pts[i]![0], pts[i]![1]);
  s.closePath();
  return s;
}

/** The recess is lined through the full thickness of the wall. */
function buildWindow(batch: StaticBatch): void {
  const { minX: inside, wallT } = ROOM;
  const outside = inside - wallT;
  const { minZ, maxZ, minY, maxY } = WINDOW;
  const midZ = (minZ + maxZ) / 2;
  const detail = mulberry32(8124);
  const weatheredOak = new Color(.54, .65, .81);

  // Three projecting flags. Keep the top clear of the wall's bevel.
  const edges = [minZ - .115, minZ + .23, maxZ - .18, maxZ + .115];
  for (let i = 1; i < edges.length; i++) {
    const a = edges[i - 1], b = edges[i];
    const slab = fieldstone(b-a-.002, .072, wallT+.133, detail, .77);
    batch.add('hearthStone', slab, trs(inside-wallT/2+.023, minY-.032, (a+b)/2, 0, Math.PI/2), {
      keepUV: true, tint: 0xc2bbaf,
    });
  }
  // Stagger the joints across the depth of each jamb. The wall behind
  // the stones remains visible only in the recessed mortar gaps.
  for (const side of [-1, 1]) {
    const edge = side < 0 ? minZ : maxZ;
    const courses = [minY, minY+.159, minY+.363, minY+.54, maxY];
    for (let row = 1; row < courses.length; row++) {
      const y0 = courses[row-1], y1 = courses[row];
      const split = outside + wallT * (row % 2 ? .38 : .62) + range(detail,-.022,.022);
      for (const [a,b] of [[outside, split], [split, inside-.007]]) {
        const depth = range(detail,.117,.176);
        const z = edge + side * (depth/2 - range(detail,.008,.018));
        const block = fieldstone(b-a-.003, y1-y0-.005, depth, detail, .57);
        batch.add('hearthStone', block, trs((a+b)/2,(y0+y1)/2,z), {
          keepUV: true, tint: 0xe2e1de, vary: .13, rng: detail,
        });
      }
    }
    // Recessed oak stops on the outside edge of the stonework.
    batch.add('oak', bevelBox(maxY-minY,.047,.066,.005),
      trs(outside+.031,(minY+maxY)/2,edge-side*.012,0,0,Math.PI/2),
      { tint: weatheredOak, rng: detail });
  }
  for (const y of [minY-.002, maxY-.017]) {
    batch.add('oak', bevelBox(maxZ-minZ,.048,.067,.005),
      trs(outside+.031,y,midZ,0,Math.PI/2), { tint: weatheredOak, rng: detail });
  }
  const x = inside - wallT/2 + .04;
  timber(batch, 'oak', v3(x,maxY+.062,minZ-.15), v3(x,maxY+.062,maxZ+.15), wallT+.10,.14, { tint: 0xdfd8d6 });
}

export function buildWalls(batch: StaticBatch, rng: Rng): void {
  const { wallT, eaveY } = ROOM;
  const outerX = ROOM.maxX + wallT;
  const outerZ = ROOM.maxZ + wallT;
  const base = -0.1;
  const i = 0.02; // bevel inset

  // Front wall (doorway), in XY, extruded +Z from the inner face z = +2.4.
  const front = rectShape([
    [-outerX + i, base],
    [DOOR.minX - i, base],
    [DOOR.minX - i, DOOR.topY + i],
    [DOOR.maxX + i, DOOR.topY + i],
    [DOOR.maxX + i, base],
    [outerX - i, base],
    [outerX - i, eaveY - i],
    [-outerX + i, eaveY - i],
  ]);
  batch.add('stone', extrudeWall(front, wallT), trs(0, 0, ROOM.maxZ + 0.02));

  // Back wall.
  const back = rectShape([
    [-outerX + i, base],
    [outerX - i, base],
    [outerX - i, eaveY - i],
    [-outerX + i, eaveY - i],
  ]);
  batch.add('stone', extrudeWall(back, wallT), trs(0, 0, -outerZ + 0.02));

  // Gables in (z, y), rotated so local X -> world Z and extrusion -> world -X.
  const gable = (ruined: boolean): Shape => {
    const pts: [number, number][] = [
      [ROOM.minZ + i, base],
      [ROOM.maxZ - i, base],
      [ROOM.maxZ - i, eaveY - i],
      [outerZ - i, eaveY - i],
    ];
    if (ruined) {
      // Broken masonry on the front half of the right gable, where the roof has fallen in.
      pts.push([2.1, roofY(2.1) - 0.12], [1.7, 2.78], [1.35, 3.0], [1.0, 2.82], [0.62, 3.2], [0.3, 3.55]);
    }
    pts.push([0, roofY(0) - 0.07], [-outerZ + i, eaveY - i], [ROOM.minZ + i, eaveY - i]);
    return rectShape(pts);
  };
  const left = gable(false);
  const hole = new Path();
  // Leave a bed for the jambs, sill and lintel behind the finished opening.
  hole.moveTo(WINDOW.minZ-.045, WINDOW.minY-.045);
  hole.lineTo(WINDOW.minZ-.045, WINDOW.maxY+.035);
  hole.lineTo(WINDOW.maxZ+.045, WINDOW.maxY+.035);
  hole.lineTo(WINDOW.maxZ+.045, WINDOW.minY-.045);
  hole.closePath();
  left.holes.push(hole);
  batch.add('stone', extrudeWall(left, wallT), trs(ROOM.minX - 0.02, 0, 0, 0, -Math.PI / 2, 0));
  batch.add('stone', extrudeWall(gable(true), wallT), trs(outerX - 0.02, 0, 0, 0, -Math.PI / 2, 0));

  // Quoins around the doorway (both faces): slightly proud dressed stones.
  for (const face of [ROOM.maxZ - 0.012, ROOM.maxZ + wallT + 0.012]) {
    let y = 0;
    let k = 0;
    while (y < DOOR.topY - 0.05) {
      const h = range(rng, 0.22, 0.32);
      const hh = Math.min(h, DOOR.topY - y);
      for (const side of [-1, 1]) {
        const long = (k + (side > 0 ? 1 : 0)) % 2 === 0;
        const w = long ? 0.36 : 0.22;
        const x = side < 0 ? DOOR.minX - w / 2 + 0.03 : DOOR.maxX + w / 2 - 0.03;
        batch.add('hearthStone', bevelBox(w, hh - 0.012, 0.06, 0.018), trs(x, y + hh / 2, face), { tint: 0xd8d0c4, vary: 0.1 });
      }
      y += hh;
      k++;
    }
  }
  // Threshold slab.
  batch.add('hearthStone', bevelBox(DOOR.maxX - DOOR.minX + 0.1, 0.08, wallT + 0.12, 0.02), trs((DOOR.minX + DOOR.maxX) / 2, -0.015, ROOM.maxZ + wallT / 2));
  buildWindow(batch);
  // Door lintel through the wall.
  for (const z of [ROOM.maxZ - 0.03, ROOM.maxZ + wallT + 0.03])
    timber(batch, 'oak', v3(DOOR.minX - 0.2, DOOR.topY + 0.09, z), v3(DOOR.maxX + 0.2, DOOR.topY + 0.09, z), 0.1, 0.18);

  // Rubble from the broken gable, inside and outside the right-front corner.
  for (let n = 0; n < 9; n++) {
    const inside = n < 4;
    const x = inside ? range(rng, 2.45, 2.9) : range(rng, 3.6, 4.6);
    const z = inside ? range(rng, 1.55, 2.3) : range(rng, 0.2, 2.6);
    const s = range(rng, 0.1, 0.24);
    batch.add('hearthStone', bevelBox(s * 1.4, s * 0.7, s, 0.025), trs(x, s * 0.3, z, range(rng, -0.2, 0.2), rng() * 3, range(rng, -0.2, 0.2)), { tint: 0xc8c0b4, vary: 0.15 });
  }
}

// ---------------------------------------------------------------- floor

export function floorGeometry(): BufferGeometry {
  const { minX, maxX, minZ, maxZ } = ROOM;
  const nx = 24;
  const nz = 20;
  const pos: number[] = [];
  const uv: number[] = [];
  const nor: number[] = [];
  for (let j = 0; j <= nz; j++)
    for (let i = 0; i <= nx; i++) {
      const u = i / nx;
      const v = j / nz;
      pos.push(minX + u * (maxX - minX), 0, minZ + v * (maxZ - minZ));
      uv.push(u, v);
      nor.push(0, 1, 0);
    }
  const idx: number[] = [];
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i;
      idx.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2);
    }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

// ---------------------------------------------------------------- roof

/** A panel of boards and slates: where its middle is, and its width down the slope. */
export interface RoofPanel {
  x: number;
  y: number;
  z: number;
  widthM: number;
}
export const ROOF = { panelM: 1.2, slope: ALPHA } as const;

/** Gives the panels that have fallen in. */
export function buildRoof(batch: StaticBatch, rng: Rng): RoofPanel[] {
  const fallen: RoofPanel[] = [];
  const eaveZ = 3.2;
  const xs: number[] = [];
  for (let x = -3.35; x <= 3.36; x += 0.56) xs.push(x);
  const slopeLen = eaveZ / Math.cos(ALPHA);
  // Gap in the front slope over the right-front corner (ruin), in slope distance from the ridge.
  const inGap = (x: number, s: number, d: number) => s > 0 && x > 1.0 && d > 0.7 && d < 2.6 - (x > 2.6 ? 0 : 0.3);

  for (const s of [-1, 1]) {
    for (const x of xs) {
      // Rafters: two of them in the gap are snapped short.
      const broken = s > 0 && x > 1.2 && x < 2.6 && Math.round(x * 10) % 2 === 0;
      const zEnd = broken ? s * 1.6 : s * eaveZ;
      const top = v3(x, roofY(0) - 0.06, 0);
      const end = v3(x, roofY(Math.abs(zEnd)) - 0.06, zEnd);
      timber(batch, 'timber', top, end, 0.085, 0.145, { tint: 0xd9cfc6 });
    }
    // Boards and slates in panels along the slope.
    const strips = 12;
    const panelW = ROOF.panelM;
    for (let k = 0; k < strips; k++) {
      const d0 = (k / strips) * slopeLen;
      const d1 = ((k + 1) / strips) * slopeLen;
      const dm = (d0 + d1) / 2;
      const zc = s * dm * Math.cos(ALPHA);
      const yc = roofY(Math.abs(zc));
      for (let px = -3.6; px < 3.6 - 1e-3; px += panelW) {
        const xm = px + panelW / 2;
        const width = d1 - d0 + .005;
        if (inGap(xm, s, dm) || (inGap(xm, s, d0) && rng() < 0.6) || (inGap(xm, s, d1) && rng() < 0.4)) {
          fallen.push({ x: xm, y: yc, z: zc, widthM: width });
          continue;
        }
        // boards (seen from inside)
        batch.add('timber', bevelBox(panelW, 0.025, width - .01, 0), trs(xm, yc + 0.0125, zc, s * ALPHA, 0, 0), { tint: 0x93887f, vary: 0.15 });
        // slates, each course lifted slightly at its lower edge
        batch.add('slate', bevelBox(panelW, 0.03, width + 0.04, 0), trs(xm, yc + 0.045, zc + s * 0.01, s * (ALPHA - 0.03), 0, 0), { vary: 0.12 });
      }
    }
  }
  // Ridge beam, wall plates, tie beams, king posts and struts.
  timber(batch, 'oak', v3(-3.5, roofY(0) - 0.15, 0), v3(3.5, roofY(0) - 0.15, 0), 0.12, 0.18);
  for (const s of [-1, 1]) timber(batch, 'oak', v3(-3.5, 2.535, s * 2.46), v3(3.5, 2.535, s * 2.46), 0.22, 0.09);
  for (const x of [-2.15, 0.35, 2.15]) {
    timber(batch, 'oak', v3(x, 2.6, -2.85), v3(x, 2.6, 2.85), 0.14, 0.17, { r: 0.018 });
    timber(batch, 'oak', v3(x, 2.68, 0), v3(x, roofY(0) - 0.22, 0), 0.12, 0.12);
    for (const s of [-1, 1]) timber(batch, 'oak', v3(x, 2.75, s * 0.08), v3(x, roofY(1.25) - 0.15, s * 1.25), 0.09, 0.09);
  }
  return fallen;
}

// ---------------------------------------------------------------- door leaf

export function buildDoorLeaf(batch: StaticBatch, rng: Rng): void {
  const hinge = v3(DOOR.maxX - 0.02, 0, ROOM.maxZ + ROOM.wallT + 0.04);
  const ang = (110 * Math.PI) / 180;
  const dir = v3(-Math.cos(ang), 0, Math.sin(ang));
  const width = DOOR.maxX - DOOR.minX - 0.04;
  const planks = 5;
  const pw = width / planks;
  for (let p = 0; p < planks; p++) {
    const c = hinge.clone().addScaledVector(dir, pw * (p + 0.5));
    const h = 2.0 - rng() * 0.04;
    timber(batch, 'timber', v3(c.x, 0.04, c.z), v3(c.x, 0.04 + h, c.z), pw - 0.006, 0.035, { roll: Math.atan2(-dir.z, dir.x), tint: 0x9a8676 });
  }
  for (const y of [0.35, 1.7]) {
    const a = hinge.clone().addScaledVector(dir, 0.04).setY(y);
    const b = hinge.clone().addScaledVector(dir, width - 0.04).setY(y);
    const n = v3(dir.z, 0, -dir.x).multiplyScalar(-0.035);
    timber(batch, 'oak', a.add(n), b.add(n), 0.03, 0.12);
  }
}

// ---------------------------------------------------------------- outside

const skyVert = /* glsl */ `
varying vec3 vDir;
varying vec3 vSight;
void main() {
  vDir = normalize(position);
  vSight = position - cameraPosition;
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww;
}
`;

/** The sky at dusk, which is all Free forge has. A Journey's day turns them (`workshop/daylight.ts`). */
export const DUSK_SKY = {
  zenith: [0.010, 0.018, 0.045], high: [0.035, 0.060, 0.125], horizon: [.38, .47, .61], sunward: [0.62, 0.24, 0.10],
  /** The glow right above the sun, dark and lit cloud, what the hills are seen by, and the stars. */
  glow: [0.35, 0.12, 0.04], cloud: [0.05, 0.05, 0.08], cloudLit: [0.42, 0.16, 0.09], hills: [.81, .81, .81], stars: [0.5, 0.55, 0.7],
} as const;
export type SkyColours = Record<keyof typeof DUSK_SKY, readonly [number, number, number]>;

/** Where the picture of the valley lies on the sky: the height in it of the horizon, and how much of it goes to a look upward by 1. */
export const PANORAMA = { horizon: 0.672, perH: 3.8 } as const;
/** How far below the horizon the wood under the yard begins: well before the picture ends. */
export const NEAR_WOOD = -0.1;

const skyFrag = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uZenith, uHigh, uHorizon, uSunward, uGlow, uCloud, uCloudLit, uHills, uStars;
uniform sampler2D uValley;
varying vec3 vDir;
varying vec3 vSight;
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float n21(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 sunH = normalize(vec3(uSunDir.x, 0.0, uSunDir.z));
  float toward = max(dot(normalize(vec3(d.x, 0.0, d.z)), sunH), 0.0);
  vec3 col = mix(uHigh, uZenith, smoothstep(0.15, 0.85, h));
  vec3 hz = mix(uHorizon, uSunward, pow(toward, 3.0));
  col = mix(hz, col, smoothstep(-0.02, 0.28 + 0.12 * toward, h));
  // Afterglow right above the set sun.
  col += uGlow * pow(toward, 24.0) * smoothstep(0.25, 0.0, h);
  // Long streaks of cloud, lit underneath on the sunset side.
  vec2 cp = d.xz / max(h + 0.12, 0.05);
  float c = n21(cp * vec2(1.2, 5.0)) * 0.6 + n21(cp * vec2(2.7, 11.0)) * 0.4;
  float cloud = smoothstep(0.55, 0.85, c) * smoothstep(0.02, 0.12, h) * smoothstep(0.6, 0.2, h);
  col = mix(col, mix(uCloud, uCloudLit, pow(toward, 2.0)), cloud * 0.7);
  // A few early stars.
  vec2 sp = d.xz / max(h, 0.05) * 60.0;
  float star = step(0.9975, h21(floor(sp))) * smoothstep(0.35, 0.8, h);
  col += uStars * star;
  #ifdef VALLEY
  // The west window looks down the wooded valley. Keep the panorama
  // fixed in direction, even when standing right against the sill.
  vec3 view = normalize(vSight);
  float t = (${ROOM.minX.toFixed(1)} - cameraPosition.x) / min(view.x,-.001);
  vec2 opening = cameraPosition.zy + t*view.zy;
  vec2 center = vec2(${(WINDOW.minZ+WINDOW.maxZ)/2},${(WINDOW.minY+WINDOW.maxY)/2});
  vec2 halfSize = vec2(${(WINDOW.maxZ-WINDOW.minZ)/2},${(WINDOW.maxY-WINDOW.minY)/2});
  vec3 hills;
  if (view.x < 0. && all(lessThan(abs(opening-center),halfSize+.05))) {
    float a = atan(view.z,-view.x);
    float angle = a + .16;
    // Fit the full valley across the range of oblique sightlines.
    vec2 uv = vec2(.54 + .46*angle/sqrt(.087+angle*angle), .735 + 3.8*view.y);
    hills = texture2D(uValley,uv).rgb;
    hills *= vec3(.80,1.05,1.39);
    hills += vec3(.015,.026,.045);
    // Near wooded slopes occlude the bottom of the panorama. Sample
    // progressively closer canopy as the player looks down over the sill.
    float elevation = asin(view.y);
    float tree = a*365. + n21(vec2(a*96.,0.));
    float fir = 1.-abs(fract(tree)*2.-1.);
    float crown = fir*(.001+.004*h21(vec2(floor(tree),1.))) + .005*n21(vec2(a*85.,0.));
    float farSlope = -.039+.027*sin(9.*a+1.16)+crown*.72;
    vec3 ridge = texture2D(uValley,vec2(.82+a*.53,.37+1.5*elevation)).rgb;
    hills = mix(hills,ridge*.79+vec3(.042,.077,.13),smoothstep(-.0006,.0006,farSlope-elevation));
    float drop = -.058-.021*sin(a*8.+1.61)+crown-elevation;
    vec3 forest = texture2D(uValley,vec2(.315-.73*a,.31+1.8*(elevation+.052))).rgb;
    forest = forest*vec3(1.18,1.11,1.06) + vec3(.008,.016,.029);
    hills = mix(hills,forest,smoothstep(-.0007,.0007,drop));
    float slope = -.163-.028*sin(6.*a+1.) + 1.5*crown-elevation;
    vec3 trees = texture2D(uValley,vec2(.245+.178*a,.265+.46*(elevation+.167))).rgb;
    hills = mix(hills,trees*vec3(.99,1.13,1.26)+vec3(.004,.008,.016),smoothstep(-.007,.012,slope));
  } else {
    vec2 uv = vec2(atan(d.z, -d.x) * (2.0/3.14159265) + .74, ${PANORAMA.horizon} + h*${PANORAMA.perH});
    hills = texture2D(uValley,uv).rgb;
    #ifdef YARD
    // The picture ends a little below the horizon. From the yard one looks
    // farther down, on row after row of the wood that climbs toward it, each
    // nearer and larger than the last and dark at its foot. The nearest row
    // that reaches this high is the one that is seen.
    float around = atan(d.z, -d.x);
    for (int row = 8; row >= 0; row--) {
      float k = float(row), size = .016*pow(1.34, k), crest = ${NEAR_WOOD.toFixed(3)}*pow(1.28, k);
      if (h > crest + 2.*size) continue;
      float tree = around / size + k*17.3, id = floor(tree), across = fract(tree)*2. - 1.;
      float tall = h21(vec2(id, k)), fir = step(.55, h21(vec2(id, k + 9.)));
      float crown = mix(.8*sqrt(max(0., 1. - across*across)), 1.5*(1. - abs(across)), fir) * (.6 + .8*tall);
      float under = crest + size*crown + .5*size*(n21(vec2(tree*7., h/size*5.)) - .5)
        + (.02 + .3*size)*(n21(vec2(around*3.1 + k*5., k)) - .5) - h;
      if (under < 0.) continue;
      vec2 leaf = vec2(tree*.013 + k*.21, (h - crest)/size*.03);
      vec3 wood = textureLod(uValley, vec2(.03 + .3*abs(fract(leaf.x)*2. - 1.), .04 + .15*abs(fract(leaf.y)*2. - 1.)), 0.).rgb;
      wood *= (.7 + .6*tall) * mix(1.05, .3, smoothstep(0., 1.9*size, under)) * mix(vec3(1., .95, .7), vec3(.55, .72, .45), fir);
      // Air lies between the rows.
      hills = mix(vec3(.020,.034,.034), wood, min(1., .5 + .1*k));
      break;
    }
    #endif
  }
  col = mix(hills * uHills, col, smoothstep(.04,.16,h));
  #else
  // Receding ridges below the smithy. Angular coordinates keep the skyline
  // distant as the player crosses the room. Fine peaks suggest conifer crowns.
  float angle = atan(d.z, d.x);
  for (int layer = 0; layer < 4; layer++) {
    float k = float(layer);
    float a = angle + k * 9.0;
    float ridge = .015 - k * .047 + .027*sin(6.0*a) + .014*sin(13.0*a);
    ridge += (n21(vec2(a*41.,k))-.5)*.012;
    float trees = a * (370. - 80.*k);
    float crown = (1. - abs(fract(trees)*2.-1.)) * h21(vec2(floor(trees),k));
    ridge += crown * (.003 + .005*k);
    float canopy = n21(vec2(trees, h*82.))*.55 + n21(vec2(a*38., h*27.))*.45;
    vec3 tint = mix(vec3(.115,.181,.257),vec3(.018,.033,.046),k/3.);
    tint += vec3(.032,.035,.023) * canopy * k;
    col = mix(col,tint*uHills/.81,smoothstep(-.001,.001,ridge-h));
  }
  #endif
  gl_FragColor = vec4(col, 1.0);
}
`;

export const skyUniform = (name: string): string => `u${name[0]!.toUpperCase()}${name.slice(1)}`;

export function buildOutside(parent: Object3D, ground: MeshStandardMaterial, sunDir: Vector3, valley?: Texture): Mesh<SphereGeometry, ShaderMaterial> {
  const sky = new Mesh(
    new SphereGeometry(450, 32, 16),
    new ShaderMaterial({
      vertexShader: skyVert,
      fragmentShader: skyFrag,
      defines: valley ? { VALLEY: 1 } : {},
      uniforms: {
        uValley: { value: valley }, uSunDir: { value: sunDir.clone().normalize() },
        ...Object.fromEntries(Object.entries(DUSK_SKY).map(([name, rgb]) => [skyUniform(name), { value: new Vector3(...rgb) }])),
      },
      side: BackSide,
      depthWrite: false,
    }),
  );
  sky.name = 'sky';
  sky.renderOrder = 10;
  sky.frustumCulled = false;
  parent.add(sky);

  const g = new CircleGeometry(7, 48);
  g.rotateX(-Math.PI / 2);
  const uv = g.getAttribute('uv') as BufferAttribute;
  const pos = g.getAttribute('position') as BufferAttribute;
  for (let i = 0; i < uv.count; i++) {
    // The clearing ends at the drop just beyond the west wall.
    pos.setX(i, Math.max(ROOM.minX - ROOM.wallT - .04, pos.getX(i)));
    uv.setXY(i, pos.getX(i) / 4, pos.getZ(i) / 4);
  }
  const colors = new Float32Array(pos.count * 3).fill(1);
  g.setAttribute('color', new BufferAttribute(colors, 3));
  const groundMesh = new Mesh(g, ground);
  ground.vertexColors = true;
  groundMesh.position.y = -0.02;
  groundMesh.receiveShadow = true;
  groundMesh.name = 'ground';
  parent.add(groundMesh);
  return sky;
}
