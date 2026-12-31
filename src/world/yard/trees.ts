/** Living trees. A spray follows a bent twig, folded along the rib to hold its shape from below. */
import { BufferGeometry, CircleGeometry, Color, CylinderGeometry, Float32BufferAttribute, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { alongSegment, trs } from '../kit';
import { mulberry32, range } from '../rng';
import type { PartBatch } from '../workshop/parts';
import type { TreeWood } from './index';

const radial = (a: number, r: number, y: number) => new Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
const green = {
  fir: new Color(0.089, 0.131, 0.087),
  larch: new Color(0.207, 0.264, 0.095),
  ash: new Color(0.226, 0.257, 0.105),
  oak: new Color(0.196, 0.209, 0.075),
};

class Crown {
  private pos: number[] = [];
  private nor: number[] = [];
  private uv: number[] = [];
  private col: number[] = [];
  private index: number[] = [];

  spray(tile: number, base: Vector3, angle: number, length: number, rise: number, width: number,
    roll: number, bow: number, tint: Color, shade: number) {
    const axis = radial(angle, length, rise);
    const cross = radial(angle + Math.PI / 2, Math.cos(roll) * width, Math.sin(roll) * width);
    const start = this.pos.length / 3;
    for (const t of [0, 0.5, 1]) {
      const spine = base.clone().addScaledVector(axis, t);
      spine.y += bow * 4 * t * (1 - t);
      for (const side of [-1, 0, 1]) {
        const p = spine.clone().addScaledVector(cross, side);
        p.y -= Math.abs(side) * width * 0.44;
        const n = radial(angle, 0.36 + 0.52 * t, 0.9).addScaledVector(cross, side * 0.44 / width).normalize();
        this.pos.push(p.x, p.y, p.z);
        this.nor.push(n.x, n.y, n.z);
        this.uv.push((tile % 2 + 0.5 + side * 0.48) / 2, (Math.floor(tile / 2) + 0.02 + 0.96 * t) / 2);
        const k = shade * (0.47 + t * 0.92);
        this.col.push(tint.r * k, tint.g * k, tint.b * k);
      }
    }
    for (const i of [start, start + 1, start + 3, start + 4]) this.index.push(i, i + 1, i + 3, i + 1, i + 4, i + 3);
  }

  geometry() {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new Float32BufferAttribute(this.col, 3));
    g.setAttribute('uv', new Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.index);
    return g;
  }
}

type Limb = (a: Vector3, b: Vector3, r0: number, r1: number) => void;

/** The leader carries irregular whorls. The lower branches droop, the upper ones turn skyward. */
function spire(rng: () => number, height: number, limb?: Limb) {
  const crown = new Crown(), from = limb ? 2.64 : 1.08;
  const count = limb ? 83 : 66;
  for (let i = 0; i < count; i++) {
    const t = i / count, a = i * 2.4 + rng() * 0.6;
    const y = from + (height - from - 0.36) * t + rng() * 0.18;
    const start = new Vector3(0, y, 0);
    const r = (1.44 - 1.19 * t ** 1.35) * range(rng, 0.72, 1.22);
    const rise = (t - 0.62) * 0.93 + range(rng, -0.19, 0.23);
    const shade = range(rng, 0.71, 1.23) * (0.72 + 0.46 * t);
    crown.spray(i % 2, start, a, r, rise, r * 0.56, range(rng, -0.58, 0.58), -0.14 * r,
      limb ? green.larch : green.fir, shade);
    if (limb && i % 2 === 0) {
      const elbow = radial(a, 0.55 * r, y + rise * 0.55 - 0.14 * r);
      limb(start, elbow, 0.024 * r, 0.009 * r);
      crown.spray(1, elbow, a + range(rng, -0.72, 0.72), r * 0.61, rise * 0.48 + 0.17, r * 0.38,
        range(rng, -1.1, 1.1), -0.07, green.larch, shade * 1.17);
    }
  }
  // Narrow upright shoots break up the last whorl around the leader.
  for (let i = 0; i < 5; i++) {
    crown.spray(1, new Vector3(0, height - 0.28, 0), i * 2.4, 0.1 + i * 0.048, 0.51 - i * 0.064,
      0.145, i * 0.41, -0.04, limb ? green.larch : green.fir, 1.14);
  }
  return crown.geometry();
}

export function pineShape() {
  const trunk = new CylinderGeometry(0.012, 0.142, 7, 8, 3).translate(0, 3.5, 0);
  const uv = trunk.getAttribute('uv'), colors: number[] = [];
  for (let i = 0; i < uv.count; i++) {
    const k = (0.44 + 0.65 * uv.getY(i)) * (1 + 0.35 * Math.sin(uv.getX(i) * Math.PI * 6));
    uv.setXY(i, 0.003, 0.003);
    colors.push(0.074 * k, 0.058 * k, 0.046 * k);
  }
  trunk.setAttribute('color', new Float32BufferAttribute(colors, 3));
  return mergeGeometries([trunk, spire(mulberry32(323), 7.2)]);
}

function broadleaf(wood: 'oak' | 'ash', rng: () => number, limb: Limb, fork: Vector3) {
  const crown = new Crown(), oak = wood === 'oak';
  const pick = (a: number, b: number) => range(rng, a, b);
  const phase = rng() * 6.28;
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4 + phase + rng() * 0.42, t = i / 9;
    const spread = (oak ? 1.34 : 0.93) * (1 - t * 0.63);
    const elbow = fork.clone().add(radial(a, spread * 0.42, pick(0.25, 0.52) + t * 0.64));
    const tip = fork.clone().add(radial(a + pick(-0.32, 0.32), spread, 0.76 + t * (oak ? 1.45 : 1.94)));
    limb(fork, elbow, 0.076, 0.051);
    limb(elbow, tip, 0.054, 0.026);
    for (let j = -1; j <= 1; j++) {
      const angle = a + j * 1.16;
      const bud = tip.clone().add(radial(angle, pick(0.26, 0.58), pick(-0.18, 0.52)));
      limb(tip, bud, 0.028, 0.009);
      const shade = pick(0.76, 1.24) * (0.77 + 0.46 * t);
      for (let k = 0; k < 7; k++) {
        crown.spray(oak ? 3 : 2, bud, angle + k * 2.4, pick(0.46, 0.93), pick(-0.56, 0.71),
          pick(0.36, 0.61), pick(-1.05, 1.05), 0.15, green[wood], shade * pick(0.78, 1.25));
      }
    }
  }
  return crown.geometry();
}

const bark = { larch: new Color(1.09, 0.84, 0.69), ash: new Color(1.53, 1.66, 1.7), oak: new Color(0.93, 0.89, 0.81) };

export function standingTree(far: PartBatch, wood: TreeWood, n: number, origin: Vector3) {
  const rng = mulberry32(165 + n + wood.length * 791);
  const r = wood === 'larch' ? 0.14 : wood === 'ash' ? 0.15 : 0.18;
  const limb: Limb = (a, b, r0, r1) => {
    const length = a.distanceTo(b);
    const g = new CylinderGeometry(r0, r1, length, r0 > 0.11 ? 11 : 6).rotateZ(Math.PI / 2);
    const uv = g.getAttribute('uv'), offset = rng();
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.min(1, r0 * 8), offset + uv.getY(i) * length / 1.8);
    far.add('timber', g, alongSegment(a.clone().add(origin), b.clone().add(origin)), { tint: bark[wood], keepUV: true, rng });
  };

  // The flare widens in folds that run into the sloping bank. Only its top is sawn flat.
  const stump = new CylinderGeometry(r, r, 0.54, 22, 4);
  const pos = stump.getAttribute('position'), uv = stump.getAttribute('uv');
  const phase = rng() * Math.PI;
  for (let i = 0; i < pos.count; i++) {
    const depth = 0.5 - pos.getY(i) / 0.54;
    const a = Math.atan2(pos.getZ(i), pos.getX(i));
    const fold = (0.5 + 0.5 * Math.cos(6 * a + Math.sin(a * 3) + phase)) ** 2;
    const flare = 1 + (0.59 + 1.84 * fold) * depth ** 2;
    pos.setXYZ(i, pos.getX(i) * flare, pos.getY(i), pos.getZ(i) * flare);
    uv.setY(i, depth * 0.34);
  }
  stump.computeVertexNormals();
  far.add('timber', stump, trs(origin.x, origin.y + 0.05, origin.z), { tint: bark[wood], keepUV: true, rng });
  // End grain stays visible when the tagged trunk and its crown go.
  const cut = new Vector3(0, 0.32, 0);
  const disc = new CircleGeometry(r * 0.9, 22).rotateX(-Math.PI / 2);
  far.add('timber', disc, trs(origin.x, origin.y + 0.322, origin.z), { tint: new Color(3.6, 2.98, 1.91), rng });
  far.part(`tree:${wood}:${n}`, () => {
    const fork = radial(rng() * 6.28, wood === 'larch' ? 0 : 0.125, range(rng, 2.13, 2.79));
    limb(cut, fork, r, r * 0.79);
    const height = range(rng, 6.33, 7.72);
    if (wood === 'larch') limb(fork, new Vector3(0, height - 0.14, 0), r * 0.79, 0.018);
    const foliage = wood === 'larch' ? spire(rng, height, limb) : broadleaf(wood, rng, limb, fork);
    far.add('leaf', foliage, trs(origin.x, origin.y, origin.z), { keepUV: true, keepColor: true, rng });
  });
}
