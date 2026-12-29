/** What dims the player's own sight: bad air closes in from the edges, and a fall makes everything black. */
import * as THREE from 'three';

export interface Veil {
  readonly mesh: THREE.Mesh;
  /** Each 0..1. */
  set(black01: number, edges01: number): void;
}

export function createVeil(): Veil {
  const uniforms = { uBlack: { value: 0 }, uEdges: { value: 0 } };
  const material = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 vAt; void main() { vAt = position.xy; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `varying vec2 vAt; uniform float uBlack; uniform float uEdges;
void main() {
  float edge = smoothstep(1.35 - 1.1 * uEdges, 1.6 - .5 * uEdges, length(vAt)) * uEdges;
  gl_FragColor = vec4(0., 0., 0., max(uBlack, edge));
}`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  mesh.name = 'mine:veil';
  mesh.frustumCulled = false;
  mesh.renderOrder = 100;
  return {
    mesh,
    set(black01, edges01) {
      uniforms.uBlack.value = black01;
      uniforms.uEdges.value = edges01;
      // With nothing to dim it covers no pixel, but stays in the picture so that its shader is ready.
      mesh.geometry.setDrawRange(0, black01 + edges01 > 0.001 ? Infinity : 0);
    },
  };
}
