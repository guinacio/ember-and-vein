/**
 * Render pipeline: HDR scene pass -> selective bloom (half resolution, high threshold) -> ACES + sRGB
 * -> FXAA.
 */
import {
  ACESFilmicToneMapping,
  HalfFloatType,
  PCFShadowMap,
  SRGBColorSpace,
  Vector2,
  WebGLRenderer,
  WebGLRenderTarget,
  PerspectiveCamera,
  Scene,
} from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import type { CreateRenderPipeline, RenderPipeline } from '../contracts/world';
import { FxaaPass } from './fxaa';

/** Device pixel ratio cap; beyond this the fill cost outruns the visual gain on laptops. */
export const MAX_PIXEL_RATIO = 1.5;
/** Most pixels rendered per frame. The scene is fill-bound on integrated GPUs. */
export const PIXEL_BUDGET = 1600 * 900;

/** Render-buffer pixels per CSS pixel for a canvas of this CSS size. */
export function pixelRatioFor(width: number, height: number, devicePixelRatio: number): number {
  return Math.min(devicePixelRatio || 1, MAX_PIXEL_RATIO, Math.sqrt(PIXEL_BUDGET / (width * height)));
}
/** Brightest-channel threshold: lit albedo stays below it, only fire, sparks and hot steel cross it. */
export const BLOOM_THRESHOLD = 1.0;
/** Soft knee above the threshold, so orange steel glows a little and yellow steel fully. */
export const BLOOM_KNEE = 0.4;
export const BLOOM_STRENGTH = 0.5;
export const BLOOM_RADIUS = 0.55;
export const TONE_EXPOSURE = 1.0;
/**
 * ACES (doc 02's fallback) rather than AgX: AgX cannot show a saturated orange, so hot steel read
 * salmon pink. The blackbody curve is calibrated against this.
 */
export const TONE_MAPPING = ACESFilmicToneMapping;

/**
 * Makes the bloom high pass look at the brightest channel instead of luminance. Red and orange heat
 * has little luminance, so a luminance threshold low enough for it would also bloom lit walls.
 */
export function peakChannelHighPass(fragmentShader: string): string {
  const marker = 'luminance( texel.xyz )';
  if (!fragmentShader.includes(marker)) throw new Error('Bloom high-pass shader changed: update peakChannelHighPass');
  return fragmentShader.replace(marker, 'max( texel.r, max( texel.g, texel.b ) )');
}

export const createRenderPipeline: CreateRenderPipeline = (canvas: HTMLCanvasElement): RenderPipeline => {
  const renderer = new WebGLRenderer({
    canvas,
    antialias: false,
    stencil: false,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = TONE_MAPPING;
  renderer.toneMappingExposure = TONE_EXPOSURE;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  // Count a whole frame, not just the composer's last full-screen pass.
  renderer.info.autoReset = false;

  // No MSAA: on a half-float target it cost a third of the frame on integrated GPUs. FXAA instead.
  const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType });
  target.texture.name = 'ev.hdr';
  const composer = new EffectComposer(renderer, target);
  const renderPass = new RenderPass(new Scene(), new PerspectiveCamera());
  const bloom = new UnrealBloomPass(new Vector2(256, 256), BLOOM_STRENGTH, BLOOM_RADIUS, BLOOM_THRESHOLD);
  bloom.materialHighPassFilter.fragmentShader = peakChannelHighPass(bloom.materialHighPassFilter.fragmentShader);
  (bloom.highPassUniforms as Record<string, { value: number }>).smoothWidth!.value = BLOOM_KNEE;
  const output = new OutputPass();
  composer.addPass(renderPass);
  composer.addPass(bloom);
  composer.addPass(output);
  composer.addPass(new FxaaPass());

  const setSize = (width: number, height: number): void => {
    const w = Math.max(1, Math.floor(width));
    const h = Math.max(1, Math.floor(height));
    const pr = pixelRatioFor(w, h, globalThis.devicePixelRatio);
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h, false);
    composer.setPixelRatio(pr);
    composer.setSize(w, h);
    // Bloom is soft by nature: run its pyramid from a half-resolution source.
    bloom.setSize(Math.max(1, Math.round((w * pr) / 2)), Math.max(1, Math.round((h * pr) / 2)));
  };
  setSize(canvas.clientWidth || canvas.width || 1, canvas.clientHeight || canvas.height || 1);

  return {
    renderer,
    setSize,
    render(scene: Scene, camera: PerspectiveCamera) {
      renderPass.scene = scene;
      renderPass.camera = camera;
      renderer.info.reset();
      composer.render();
    },
  };
};
