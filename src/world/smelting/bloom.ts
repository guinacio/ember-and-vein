/** The lump from the furnace, as it looks at each step: a sponge, a block, a long flat, folded on itself (docs/04 §5). */
import * as THREE from 'three';
import { bevelBox } from '../kit';
import { mulberry32 } from '../rng';
import { glow, lump, matt, mesh, placed } from './parts';

export interface LumpLook {
  massKg: number;
  slagPct: number;
  /** 0 a loose sponge, 1 solid metal. */
  solid01: number;
  /** Solid enough to be a block. */
  block: boolean;
  drawn01: number;
  /** Folded, and how well each part of the seam holds; null: not folded. */
  seam: readonly number[] | null;
  sanded: boolean;
  /** Quarter turns. */
  side: number;
}
export interface BloomLook {
  object: THREE.Object3D;
  /** Its long axis is x, and it is this long and this high (m). */
  lengthM: number;
  heightM: number;
  heat(kelvin: number): void;
}

export function bloomLook(look: LumpLook): BloomLook {
  const rng = mulberry32(11);
  // Iron with holes in it takes more room than iron.
  const volume = look.massKg / ((7850 * (100 - look.slagPct) + 3500 * look.slagPct) / 100) / (0.45 + 0.55 * look.solid01);
  const skin = matt(0x3b3634, 0.8, 0.35);
  const group = new THREE.Group();
  let lengthM: number, heightM: number;
  if (!look.block) {
    const r = Math.cbrt((3 * volume) / (4 * Math.PI));
    const parts = [lump(r, rng, 2, 0.3 * (1.2 - look.solid01))];
    // Knobs and holes close as it is worked.
    const knobs = Math.round(16 * (1 - look.solid01));
    for (let i = 0; i < knobs; i++) {
      const a = i * 2.4, up = 1 - (2 * (i + 0.5)) / knobs, out = Math.sqrt(1 - up * up);
      parts.push(placed(lump(r * (0.2 + 0.15 * rng()), rng, 0, 0.35), Math.sin(a) * out * r * 0.9, up * r * 0.9, Math.cos(a) * out * r * 0.9));
    }
    [lengthM, heightM] = [2.2 * r, 1.7 * r];
    const body = mesh(parts, skin, rng, 0.3);
    body.scale.set(1.1, 0.85, 1);
    body.rotation.x = (look.side * Math.PI) / 2;
    body.position.y = heightM / 2;
    group.add(body);
  } else {
    // A block twice as long as it is thick grows to a flat eight times as long.
    const slender = 2 + 6 * look.drawn01 * look.drawn01;
    const thick = Math.cbrt(volume / (slender * (1 + 0.6 * look.drawn01)));
    const wide = thick * (1 + 0.6 * look.drawn01);
    lengthM = volume / (thick * wide);
    heightM = thick;
    if (look.seam) {
      lengthM /= 2;
      heightM = 2 * thick;
      const { seam } = look, part = lengthM / seam.length;
      const halves: THREE.BufferGeometry[] = [placed(bevelBox(lengthM, thick, wide, 0.006), 0, thick / 2, 0)];
      // The upper half lies down where it holds, and gapes where it does not.
      seam.forEach((held, i) => halves.push(placed(bevelBox(part * 1.04, thick, wide, 0.005), (i + 0.5) * part - lengthM / 2, 1.5 * thick + 0.012 * (1 - held), 0)));
      group.add(mesh(halves, skin, rng, 0.2));
      if (look.sanded) {
        const sand = matt(0xc9b27e, 0.5);
        group.add(mesh(placed(new THREE.BoxGeometry(lengthM * 0.98, 0.008, wide * 1.02), 0, thick + 0.004, 0), sand, rng));
      }
    } else {
      const body = mesh(bevelBox(lengthM, thick, wide, 0.012, 3), skin, rng, 0.25);
      body.rotation.x = (look.side * Math.PI) / 2;
      body.position.y = thick / 2;
      group.add(body);
    }
  }
  return {
    object: group, lengthM, heightM,
    heat(kelvin) {
      glow(skin, kelvin);
      // At welding heat the face is wet and slick.
      skin.roughness = kelvin > 1480 ? 0.2 : 0.8;
    },
  };
}
