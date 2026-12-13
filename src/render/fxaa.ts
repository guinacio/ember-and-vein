/**
 * Compact FXAA (Lottes' loop-free "console" form). three's FXAAShader samples inside a loop, which
 * makes the D3D11 shader compiler warn on Windows; this one is cheaper and compiles cleanly.
 * Expects its input already tone mapped and in sRGB, so it runs after the OutputPass.
 */
import { Vector2 } from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

const fxaaShader = {
  name: 'ev.fxaa',
  uniforms: {
    tDiffuse: { value: null },
    texel: { value: new Vector2(1 / 1024, 1 / 512) },
  },
  vertexShader: /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
  fragmentShader: /* glsl */ `
uniform sampler2D tDiffuse;
uniform vec2 texel;
varying vec2 vUv;

float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
vec3 tap(vec2 offset) { return texture2D(tDiffuse, vUv + offset).rgb; }

void main() {
  vec4 centre = texture2D(tDiffuse, vUv);
  float nw = luma(tap(texel * vec2(-1.0, -1.0)));
  float ne = luma(tap(texel * vec2(1.0, -1.0)));
  float sw = luma(tap(texel * vec2(-1.0, 1.0)));
  float se = luma(tap(texel * vec2(1.0, 1.0)));
  float m = luma(centre.rgb);
  float lo = min(m, min(min(nw, ne), min(sw, se)));
  float hi = max(m, max(max(nw, ne), max(sw, se)));

  // Blur along the edge, which runs perpendicular to the luma gradient.
  vec2 dir = vec2((sw + se) - (nw + ne), (nw + sw) - (ne + se));
  float reduce = max((nw + ne + sw + se) * 0.03125, 0.0078125);
  dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + reduce), -8.0, 8.0) * texel;

  vec3 near = 0.5 * (tap(dir * -0.16667) + tap(dir * 0.16667));
  vec3 wide = 0.5 * near + 0.25 * (tap(dir * -0.5) + tap(dir * 0.5));
  float w = luma(wide);
  // Leave low-contrast material grain intact and smooth silhouette edges.
  float edge = smoothstep(.045, .155, hi - lo);
  vec3 colour = mix(centre.rgb, w < lo || w > hi ? near : wide, edge);
  // Lift the toe after tone mapping, leaving hot emission untouched.
  colour += vec3(.028,.024,.022) * (1. - smoothstep(.02,.24,luma(colour)));
  gl_FragColor = vec4(colour, centre.a);
}`,
};

export class FxaaPass extends ShaderPass {
  constructor() {
    super(fxaaShader);
  }

  override setSize(width: number, height: number): void {
    (this.uniforms as { texel: { value: Vector2 } }).texel.value.set(1 / width, 1 / height);
  }
}
