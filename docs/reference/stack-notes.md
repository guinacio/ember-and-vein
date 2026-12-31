# Stack notes (checked 2026-12-07)

> Historical research for the prototype. Versions below are the ones consulted. See the [lockfile](../../package-lock.json) for installed versions and [development](../development.md) for the current renderer and test setup.

Versions: three 0.187.0, vite 8.4.1, typescript 7.0.2, vitest 5.1.2, playwright 1.65.2, Node 24.
Context7 had no docs pinned to these exact versions; it served current docs.

## three.js
- Addons import from `three/addons/...` e.g. `three/addons/postprocessing/{EffectComposer,RenderPass,UnrealBloomPass,OutputPass}.js`.
- With `EffectComposer`, set `renderer.toneMapping = THREE.AgXToneMapping`; the trailing `OutputPass` applies tone mapping and sRGB conversion.
- `material.onBeforeCompile(shader)` edits `shader.vertexShader` / `fragmentShader` / `uniforms`; set `material.customProgramCacheKey` so patched programs are not shared.
- Check the installed shader chunks in `node_modules/three/src/renderers/shaders/` before replacing an `#include`.

## Vite
- Workers: `new Worker(new URL('./x.worker.ts', import.meta.url), { type: 'module' })`; the `new URL` must be inline and options must be literals.
- `compilerOptions.types: ["vite/client"]` for `import.meta.env`.
