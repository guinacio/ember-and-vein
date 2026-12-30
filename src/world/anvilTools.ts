/** The tools of the anvil's own kit (docs/05 §1.1): the hardy in its square hole, the eye punch and the drift. Drawn in a Journey. */
import { BufferGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, Shape, ExtrudeGeometry, Vector3 } from 'three';
import type { AnvilGeometry } from '../contracts/anvil';

/** How far the hardy's edge stands over the face (m). */
export const HARDY_EDGE_M = 0.03;

export interface AnvilTools {
  group: Group;
  /** Shows one tool: the hardy where it stands, or a hand tool with its end at `at` (world). Null hides them. */
  show(tool: 'hardy' | 'punch' | 'drift' | null, at?: Vector3): void;
}

export function createAnvilTools(anvil: AnvilGeometry): AnvilTools {
  const steel = new MeshStandardMaterial({ color: 0x4a4745, roughness: 0.55, metalness: 0.75 });
  const bright = new MeshStandardMaterial({ color: 0x8d8a86, roughness: 0.35, metalness: 0.85 });
  const group = new Group();
  group.name = 'anvilTools';
  const add = (name: string, parts: [BufferGeometry, MeshStandardMaterial][]) => {
    const tool = new Group();
    tool.name = name;
    for (const [geometry, material] of parts) {
      const mesh = new Mesh(geometry, material);
      mesh.castShadow = mesh.receiveShadow = true;
      tool.add(mesh);
    }
    tool.visible = false;
    group.add(tool);
    return tool;
  };

  // A chisel across the anvil: a square shank out of sight, a block, and an edge up.
  const wedge = new Shape();
  wedge.moveTo(-0.013, 0);
  wedge.lineTo(0.013, 0);
  wedge.lineTo(0.011, 0.012);
  wedge.lineTo(0, HARDY_EDGE_M);
  wedge.lineTo(-0.011, 0.012);
  wedge.closePath();
  const hardy = add('hardy', [[new ExtrudeGeometry(wedge, { depth: 0.05, bevelEnabled: false }).translate(0, 0, -0.025), steel]]);
  const [ox, oy, oz] = anvil.origin;
  hardy.position.set(ox + anvil.hardy.x, oy, oz);

  /** An oval bar tapering to its end at the origin, longer along the bar than across it. */
  const oval = (end: number, body: number, lengthM: number, long: number, from = 0) =>
    new CylinderGeometry(body, end, lengthM, 16).translate(0, from + lengthM / 2, 0).scale(long, 1, 1);
  const punch = add('punch', [[oval(0.005, 0.0085, 0.05, 2.2), bright], [oval(0.0085, 0.0095, 0.09, 2, 0.05), steel]]);
  const drift = add('drift', [[oval(0.003, 0.01, 0.07, 1.6), bright], [oval(0.01, 0.0075, 0.05, 1.6, 0.07), steel]]);

  return {
    group,
    show(tool, at) {
      hardy.visible = tool === 'hardy';
      punch.visible = tool === 'punch' && !!at;
      drift.visible = tool === 'drift' && !!at;
      if (at) for (const one of [punch, drift]) one.position.copy(at);
    },
  };
}
