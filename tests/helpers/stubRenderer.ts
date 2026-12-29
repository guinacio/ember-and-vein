/**
 * Three's own renderer on a graphics card that only counts: which things are drawn, what is sent to the card, and which
 * shaders are compiled. It draws no picture, and how long a real card takes cannot be told from it.
 */
import { Mesh, PCFShadowMap, WebGLRenderer, type Camera, type Scene } from 'three';

export interface Drawn {
  /** Draw calls and triangles of the frame, shadows and all. */
  calls: number;
  triangles: number;
  /** Bytes of shapes and instances sent. */
  sentB: number;
  /** Shaders compiled. */
  compiled: number;
  /** What the player saw drawn, and not what only threw a shadow. */
  seen: Mesh[];
  /** Draws for the shadows of each light, by its shadow's camera. A light whose shadows stay as they are has none. */
  shadows: Map<Camera, number>;
}

export function createStubRenderer() {
  const count = { sentB: 0, compiled: 0 };
  const numbers = new Map<string, number>();
  const bytesOf = (data: unknown) => (ArrayBuffer.isView(data) ? data.byteLength : 0);
  const does: Record<string, (...given: never[]) => unknown> = {
    getContextAttributes: () => ({ alpha: false, depth: true, stencil: false, antialias: false }),
    getExtension: () => null,
    getShaderPrecisionFormat: () => ({ precision: 23, rangeMin: 127, rangeMax: 127 }),
    getParameter: (what: number) => (what === number('VERSION') ? 'WebGL 2.0' : what === number('SHADING_LANGUAGE_VERSION') ? 'WebGL GLSL ES 3.00'
      : what === number('SCISSOR_BOX') || what === number('VIEWPORT') ? new Int32Array([0, 0, 1280, 720]) : 4096),
    getProgramParameter: (_: unknown, what: number) => (what === number('ACTIVE_UNIFORMS') || what === number('ACTIVE_ATTRIBUTES') ? 0 : true),
    getShaderParameter: () => true,
    getProgramInfoLog: () => '', getShaderInfoLog: () => '',
    checkFramebufferStatus: () => number('FRAMEBUFFER_COMPLETE'),
    getError: () => 0,
    isContextLost: () => false,
    createProgram: () => ({ n: ++count.compiled }),
    bufferData: (_: number, data: unknown) => void (count.sentB += bytesOf(data)),
    bufferSubData: (_: number, _at: number, data: unknown) => void (count.sentB += bytesOf(data)),
  };
  const number = (name: string): number => numbers.get(name) ?? (numbers.set(name, numbers.size + 1), numbers.size);
  const context = new Proxy({}, {
    get: (_, name: string) => does[name] ?? (/^[A-Z][A-Z0-9_]*$/.test(name) ? number(name) : name.startsWith('create') ? () => ({}) : () => null),
  });
  const canvas = { width: 1280, height: 720, style: {}, addEventListener() {}, removeEventListener() {}, getContext: () => context };
  const renderer = new WebGLRenderer({ canvas: canvas as never, context: context as never });
  renderer.setSize(1280, 720, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.info.autoReset = false;
  return {
    draw(scene: Scene, camera: Camera): Drawn {
      renderer.info.reset();
      count.sentB = count.compiled = 0;
      const seen: Mesh[] = [], shadows: Drawn['shadows'] = new Map(), was = new Map<Mesh, Mesh['onBeforeRender']>();
      scene.traverse((one) => {
        if (!(one instanceof Mesh)) return;
        was.set(one, one.onBeforeRender);
        one.onBeforeRender = function (this: Mesh, ...given) {
          seen.push(one);
          was.get(one)!.apply(one, given);
        };
        one.onBeforeShadow = (_renderer, _object, _camera, light) => void shadows.set(light, (shadows.get(light) ?? 0) + 1);
      });
      renderer.render(scene, camera);
      for (const [mesh, own] of was) Object.assign(mesh, { onBeforeRender: own, onBeforeShadow() {} });
      return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, ...count, seen, shadows };
    },
  };
}
