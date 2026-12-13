import { Matrix4, Vector2, type PerspectiveCamera, type WebGLRenderTarget } from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

/** Short-range screen-space occlusion using the depth already drawn by the scene.
 * Reconstruct positions in view space so the radius remains in metres during zoom.
 */
export class ContactPass extends ShaderPass {
  constructor() {
    super({
      name: 'ev.contact',
      uniforms: {
        tDiffuse: { value: null },
        depthMap: { value: null },
        projectionInverse: { value: new Matrix4() },
        focal: { value: new Vector2() },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        }`,
      fragmentShader: `
        uniform sampler2D tDiffuse, depthMap;
        uniform mat4 projectionInverse;
        uniform vec2 focal;
        varying vec2 vUv;

        vec3 viewPoint(vec2 uv) {
          float depth = texture2D(depthMap, uv).r;
          vec4 p = projectionInverse * vec4(vec3(uv, depth)*2.-1., 1.);
          return p.xyz / p.w;
        }

        void main() {
          vec3 p = viewPoint(vUv);
          vec3 n = normalize(cross(dFdx(p), dFdy(p)));
          vec4 scene = texture2D(tDiffuse, vUv);
          float shade = 0.;
          // Three rings, four samples each. Fade across distant depth breaks.
          vec2 dir = vec2(.96,.28);
          for (int i = 0; i < 12; ++i) {
            float radius = .005 + .00072*float(i*i);
            vec3 delta = viewPoint(vUv + dir*focal*radius/(-p.z)) - p;
            float len = max(.0001, length(delta));
            float facing = max(0., dot(n,delta)/len - .115);
            shade += facing * (1. - smoothstep(.04,.19,len));
            dir = mat2(-.73737,.67549,-.67549,-.73737)*dir;
          }
          // Avoid dimming incandescent surfaces or the distant sky.
          float mask = (1. - smoothstep(.24, .98, max(scene.r,scene.b))) *
                       (1. - smoothstep(6.,11.,-p.z));
          scene.rgb *= 1. - mask * min(.47, shade * .125);
          gl_FragColor = scene;
        }`,
    });
  }

  prepare(camera: PerspectiveCamera, input: WebGLRenderTarget) {
    this.uniforms.depthMap.value = input.depthTexture;
    this.uniforms.projectionInverse.value = camera.projectionMatrixInverse;
    const m = camera.projectionMatrix.elements;
    this.uniforms.focal.value.set(m[0] * .5, m[5] * .5);
  }
}
