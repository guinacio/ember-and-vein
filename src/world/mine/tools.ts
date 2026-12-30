/**
 * The tools that are found and not forged: hammer, sledge, pry bar and compass. In the hands the working direction of every
 * tool is +X and a handle runs to +Z. Laid down, a tool lies lengthwise along x about the middle of its underside, as a bar
 * does, with the end it hangs by at +X, so a handled one is a part called `IN_HAND` turned inside its group.
 */
import * as THREE from 'three';
import { ASH_WOOD, IRON, joined, shaded, shadowed, standard, WORN_IRON } from './build';

export const IN_HAND = 'in hand';

/** A head with two worn faces across a handle of ash. */
function hammer(headM: number, thickM: number, handleM: number): THREE.Group {
  const group = new THREE.Group();
  const y = thickM / 2;
  const r = Math.min(0.017, thickM * 0.36);
  const cheek = (side: number) => [new THREE.CylinderGeometry(thickM * 0.5, thickM * 0.46, headM * 0.26, 12), side * headM * 0.36, y, 0, 0, 0, -side * Math.PI / 2] as const;
  const face = (side: number) => [new THREE.CylinderGeometry(thickM * 0.44, thickM * 0.5, 0.006, 12), side * (headM / 2 - 0.004), y, 0, 0, 0, -side * Math.PI / 2] as const;
  group.add(
    shadowed(joined([new THREE.BoxGeometry(headM * 0.5, thickM * 0.98, thickM * 0.94), 0, y], cheek(1), cheek(-1)), standard(IRON)),
    shaded(joined(face(1), face(-1)), standard(WORN_IRON)),
    shadowed(joined(
      [new THREE.CylinderGeometry(r, r * 0.82, handleM, 9), 0, y, handleM / 2 - thickM * 0.6, -Math.PI / 2],
      [new THREE.CylinderGeometry(r * 1.12, r, handleM * 0.1, 9), 0, y, handleM * 0.94 - thickM * 0.6, -Math.PI / 2],
    ), standard(ASH_WOOD)),
  );
  group.name = IN_HAND;
  group.rotation.y = -Math.PI / 2;
  group.position.x = handleM / 2;
  return new THREE.Group().add(group);
}

/** A crow bar a metre long: a chisel foot with a heel, and a round shaft gone bright where hands hold it. */
function pryBar(): THREE.Group {
  const group = new THREE.Group();
  const foot = new THREE.CylinderGeometry(0.004, 0.018, 0.12, 4).rotateY(Math.PI / 4);
  group.add(
    shadowed(joined(
      [new THREE.CylinderGeometry(0.0135, 0.0135, 0.42, 10), 0.13, 0.0165, 0, 0, 0, Math.PI / 2],
      // It runs on inside the bright part, so that the bar's shadow is whole.
      [new THREE.CylinderGeometry(0.0122, 0.0122, 0.37, 10), -0.265, 0.0165, 0, 0, 0, Math.PI / 2],
      [foot, 0.4, 0.0165, 0, 0, 0, -Math.PI / 2],
      [new THREE.SphereGeometry(0.0165, 10, 8), -0.45, 0.0165],
    ), standard(IRON)),
    shaded(joined([new THREE.CylinderGeometry(0.0132, 0.0132, 0.37, 10), -0.265, 0.0165, 0, 0, 0, Math.PI / 2]), standard(WORN_IRON)),
  );
  return group;
}

/** A pocket compass, its lid open. The child called `needle` turns; its red end is the north one, toward -z. */
export function compassLook(): THREE.Group {
  const group = new THREE.Group();
  const half = (side: number, look: THREE.MeshStandardMaterialParameters) =>
    shaded(joined([new THREE.ConeGeometry(0.003, 0.034, 4), 0, 0.0125, side * 0.017, side * Math.PI / 2]), standard(look));
  const needle = new THREE.Group().add(half(-1, { color: 0xa33a26, roughness: 0.5, metalness: 0.2 }), half(1, { color: 0x27384f, roughness: 0.35, metalness: 0.7 }));
  needle.name = 'needle';
  group.add(
    shadowed(joined([new THREE.CylinderGeometry(0.046, 0.044, 0.011, 24), 0, 0.0055], [new THREE.CylinderGeometry(0.046, 0.046, 0.004, 24), 0, 0.046, -0.05, 1.35]), standard({ color: 0x8c6a35, roughness: 0.4, metalness: 0.8 })),
    shaded(joined([new THREE.CylinderGeometry(0.039, 0.039, 0.001, 24), 0, 0.0113]), standard({ color: 0xcfc4a4, roughness: 0.85 })),
    needle,
  );
  return group;
}

/** How a thing of `THINGS` looks if it is one of the mine's. Everything in it is its own, and may be freed. */
export function foundTool(thing: string): THREE.Group | null {
  switch (thing) {
    case 'hammer': return hammer(0.11, 0.04, 0.32);
    case 'sledge': return hammer(0.16, 0.062, 0.82);
    case 'pryBar': return pryBar();
    case 'compass': return compassLook();
    default: return null;
  }
}
