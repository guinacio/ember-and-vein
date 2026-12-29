/**
 * The game's own renderer on a WebGL that draws nothing: three does all its work, culling and shadow passes too, so its
 * count of draw calls and the programs it makes are those of the game. No picture comes of it.
 */
import { createRenderPipeline } from '../../src/render/pipeline';

function idleGl(): WebGL2RenderingContext {
  const numbers = new Map<string, number>(), names = new Map<number, string>();
  /** A constant: any number, as long as it is always the same one. */
  const constant = (name: string) => {
    if (!numbers.has(name)) {
      numbers.set(name, 40_000 + numbers.size);
      names.set(numbers.get(name)!, name);
    }
    return numbers.get(name)!;
  };
  const parameter = (id: number) => {
    const name = names.get(id) ?? '';
    if (name === 'VERSION') return 'WebGL 2.0';
    if (name === 'SHADING_LANGUAGE_VERSION') return 'WebGL GLSL ES 3.00';
    if (name === 'SCISSOR_BOX' || name === 'VIEWPORT') return new Int32Array(4);
    return name.startsWith('MAX_') ? 4096 : 0;
  };
  const answers: Record<string, (...args: never[]) => unknown> = {
    getParameter: parameter,
    getExtension: (name: string) => (name === 'WEBGL_multi_draw' || name.startsWith('EXT_color_buffer') ? new Proxy({}, { get: () => () => {} }) : null),
    getSupportedExtensions: () => [],
    getContextAttributes: () => ({ alpha: false }),
    getShaderPrecisionFormat: () => ({ precision: 23, rangeMin: 127, rangeMax: 127 }),
    getShaderInfoLog: () => '', getProgramInfoLog: () => '',
    getShaderParameter: () => true,
    getProgramParameter: (_program: unknown, id: number) => (names.get(id)?.startsWith('ACTIVE_') ? 0 : true),
    checkFramebufferStatus: () => constant('FRAMEBUFFER_COMPLETE'),
    isContextLost: () => false,
    getError: () => constant('NO_ERROR'),
    getAttribLocation: () => -1, getUniformLocation: () => null, getUniformBlockIndex: () => 0,
  };
  return new Proxy({} as Record<string, unknown>, {
    get(_, key: string) {
      if (key in answers) return answers[key];
      if (/^[A-Z][A-Z0-9_]*$/.test(key)) return constant(key);
      return key.startsWith('create') || key === 'fenceSync' ? () => ({}) : () => {};
    },
  }) as unknown as WebGL2RenderingContext;
}

export function countingPipeline() {
  const gl = idleGl();
  const canvas = { width: 1600, height: 900, clientWidth: 1600, clientHeight: 900, style: {}, getContext: () => gl, addEventListener() {}, removeEventListener() {} };
  return createRenderPipeline(canvas as unknown as HTMLCanvasElement);
}
