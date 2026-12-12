# Ember & Vein

> *A Tactile Study in Stone, Iron, and Ash*  
> A realistic, painterly Three.js browser simulator of geological mining, bloomery & crucible metallurgy, tactile blacksmithing, and physical 3D workshop construction.

---

## Project Documentation

All product, game design, visual, audio, and Three.js technical documentation lives in [`docs/`](./docs/):

1. **[00 — Master Vision & Index](./docs/00_master_index.md)** — Executive pitch, design pillars, world topology, and canonical simulation constants.
2. **[01 — Product Requirements Document (PRD)](./docs/01_prd.md)** — Personas, core/meta loops, MVP vs. roadmap scope, functional & browser performance requirements, KPIs, and risk register.
3. **[02 — Art, Shaders & Audio Direction](./docs/02_art_and_audio_direction.md)** — *Painterly Folk-Industrial* visual style, color scripts, custom Three.js GLSL shaders (blackbody, temper thin-film, ink-crease, brushwork), lighting budgets, and procedural Web Audio foley.
4. **[03 — Mining & Geological Simulation](./docs/03_mining_and_geology_system.md)** — Stratigraphy, acoustic rock sounding, feather-and-wedge cleavage splitting, timber shoring & cave-ins, ventilation/water hazards, and ore crushing/sluicing/roasting.
5. **[04 — Metallurgy & Smithing Mechanics](./docs/04_metallurgy_and_smithing_system.md)** — Thermodynamic node solver, bellows/chimney draft, bloomery slag consolidation, crucible steel, 3D anvil deformation, forge-welding, differential clay quenching (*hamon*), tempering, and hafting.
6. **[05 — Workshop Building & Toolcrafting](./docs/05_workshop_building_and_crafting.md)** — Ruined smithy restoration, masonry hearth & chimney physics, timber joinery (shelves, pegboards, racks, slack tubs), toolsmithing (tongs, hammers, hardies, files), and waterwheel mechanization.
7. **[06 — Gameplay Loops, Progression & Originality](./docs/06_gameplay_loop_progression_and_originality.md)** — Spatial thermodynamic choreography, Wabi-Sabi metallurgical provenance, diagnostic engineering commissions, seasonal weather coupling, diegetic Workshop Ledger UI, and difficulty modes.
8. **[07 — Three.js System Architecture & Tech Spec](./docs/07_system_architecture_and_tech_spec.md)** — TypeScript + Three.js + Web Worker + Rapier3D architecture, pre-allocated deformable billet mesh engine, SDF/Dual-Contouring mine chunks, thermal solver math, OPFS/IndexedDB persistence, and 60 FPS performance budgets.

---

## Play the proof of concept

"Cold Hearth → Glowing Taper": light the hearth, pump the bellows, heat a bar, draw a taper on the
anvil and quench it. Needs Node 24 and a desktop browser with WebGL2.

```
npm install
npm run dev
```

Open the address Vite prints and click to enter.

1. `E` at the hearth to light it, `E` at the rack to take a bar, `E` at the hearth to bury it.
2. At the bellows, press and release the left mouse button in a steady rhythm.
3. When the bar glows orange to yellow, take it (`E`) to the anvil (`E`).
4. Move the mouse to aim, hold and release the left button to strike, `Q` to turn the bar,
   right click for the cross-peen.
5. Quench it in the tub. `R` fetches a fresh bar, `F3` shows the numbers, `Esc` pauses.

### Working at the anvil

Hold the left button to build power and release to strike. A tap delivers 15 J in game.
Use `1`, `2`, or `3` to cap a swing at 30, 60, or 90 J. The panel shows the current
or last hit beside the selected limit. Hold Shift while aiming for finer movement.

Press `P` to cycle through Spatula, Paddle, Knife, Short sword, and Freehand.
The coloured strip shows the current profile and heat along the bar. The white tick
marks the aim point. Rotate the bar to see the other dimension. The side view shows the struck face above the supported face.
A brass line marks the target upper surface and the fit score accounts for both dimensions.

Patterns are a game assist. A virtual die moves only the hot material around each hit
toward a stylised silhouette. A pattern is ready for the tub at 94% fit. Switching
patterns keeps your work. Freehand uses the selected hammer face and bar rotation
to determine how the metal spreads. The result is a shaped bar without separate
handles or assembly.

## Development

| Command | What it does |
| :--- | :--- |
| `npm run typecheck` | TypeScript, no output |
| `npm test` | unit tests (Vitest, node) |
| `npm run build` | production build into `dist/` |
| `npm run e2e` | plays the whole loop in Chromium (first time: `npx playwright install chromium`) |

Browser automation must take `test` from `e2e/fixtures.ts`, which fakes pointer lock. A real
`requestPointerLock()` takes your mouse cursor even from a headless browser.

Scope, architecture and where the build departs from the design documents: [`PLAN.md`](./PLAN.md).

## Quick Status

- **Phase:** first vertical slice built (proof of concept)
- **Target Runtime:** Modern Desktop Browsers (WebGL2 / WebGPU-ready, 60 FPS @ 1080p)
- **Next Step:** play it and judge the feel of heating and hammering before widening the scope.
