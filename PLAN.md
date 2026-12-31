# POC Plan — "Cold Hearth → Glowing Taper"

> **Archived prototype.** This was the first Free forge experiment. For the current modes, controls and setup, see the [player’s guide](docs/players-guide.md), [development guide](docs/development.md) and [design index](docs/00_master_index.md).

## Goal

Prove the core feel of the game in a browser: light the hearth, pump the bellows, heat a bar until it
glows, carry it to the anvil, draw a taper that actually deforms the mesh, and quench it.
Temperature is read from colour and sound only (`F3` shows numbers for development).

## In scope

- First-person walk + look, one smithy room (hearth, bellows, anvil, slack tub, bar rack)
- Procedural geometry and textures only (no downloaded assets)
- 20 Hz thermal + hearth solver in a Web Worker
- Deformable billet (48 stations × 16 radial), flat-face and cross-peen hammer, 90° rotation
- Temperature-gated plasticity, cold-work cracks, overheating burn, scale
- Blackbody incandescence, ACES tone mapping, bloom, sparks, embers, steam
- Procedural Web Audio (anvil ring, bellows, fire, quench)

## Out of scope (later milestones)

Mining, workshop building, smelting, alloy chemistry beyond carbon %, quench hardening and temper,
horn / hardy / punching, spine resampling, ink-crease pass, saves, ledger, Rapier, ECS, Preact.

## Architecture

```
contracts/  types + constants only. Everything may import it; it imports nothing (type-only `three`).
sim/        pure TS. Hearth, thermal, damage. Runs in a worker. No three, no DOM.
forge/      pure TS. Billet shape, strike deformation, mesh buffers. No three, no DOM.
render/     three. Pipeline, billet view + material, blackbody.
world/      three. Smithy scene, props, lights, particles.
audio/      Web Audio.
ui/         DOM overlay.
game/       gameplay rules: player, interaction, stations. Talks to the above through contracts.
core/       engine loop, worker client, wiring.
```

Sibling modules never import each other, with these exceptions: `world → render` (blackbody and
material helpers), and `core` / `main.ts`, which wire everything. `tests/boundaries.test.ts`
enforces this.

State ownership: the **main thread owns shape** (`forge`), the **worker owns heat and damage**
(`sim`). A strike deforms the shape from the latest snapshot, then sends the per-station strain and
new geometry to the worker.

## Work split

| Part | Owner | Model |
| :--- | :--- | :--- |
| Scaffold, `contracts/`, `game/`, `core/`, `main.ts`, boundaries test, e2e | lead | lead session |
| `sim/` + tests | agent | Opus |
| `forge/` + tests | agent | Opus |
| `world/` + `render/` + tests | agent | Opus |
| `audio/` + `ui/` + tests | agent | Sonnet |

Contracts are frozen. An agent that needs a change reports it; it does not edit `contracts/`.

## QA gate

1. `npm run typecheck`, `npm test`, `npm run build` pass.
2. Playwright e2e plays the whole loop in real Chromium with no console errors. Pointer lock is faked
   there (`e2e/fixtures.ts`), so a run never takes the real mouse.
3. Screenshots reviewed by the lead.
4. Adversarial review workflow; only verified findings are fixed, each bug with a regression test.

## Deviations from the design docs (POC decisions)

| Doc says | POC does | Why |
| :--- | :--- | :--- |
| 07 §3.1: polar radii per station | `(u,v)` points per station, strikes are linear maps | Exact volume conservation and a convex outline stays convex, so no self-intersection |
| 07 §4.1: axial conduction `/ Δs²` | `/ Δs` | The documented formula has units of W/m, not W |
| 04 §2.3 and 07 §4.3 give different burn temperatures | `1660 − 220·C%` (doc 04) | Differs by 2 K at POC carbon; doc 04 owns metallurgy |
| 04 §2.1: 16–32 stations; 07: 48 | 48 stations, surface + core shells | Follows the tech spec |
| 07 §2.1: Vite 6, TS 5.6 | Vite 8, TS 7, three r187 | Current releases |
| 07: Rapier worker, ECS, Preact | none | Nothing in this loop needs them |
| 02 §3: AgX tone mapping, ACES as fallback | ACES | AgX cannot show a saturated orange, so hot steel read salmon pink |
| 02 §3.1 A: linear HDR emission values | Recalibrated to the screen colours in doc 04 | The doc 02 values, once tone mapped, show cherry red as salmon |
| 02 §3: bloom on luminance above 1.05 | Bloom on the brightest channel above 1.0, soft knee | Orange has little luminance; a lower luminance threshold blooms the walls |
| 07: device pixel ratio, antialiasing on the scene target | FXAA, at most 1600×900 rendered pixels | 4× MSAA on a half-float target held an integrated GPU near 40 FPS |
| 04 §5: burnt steel crumbles, a crack grows or snaps | Burn and cracks only show on the bar; they do not change how it forges | Decided 2026-12-07: stays visual until heating and hammering have been judged by playing |
| 07: spine resampling | A station draws out to at most 25 mm, then only spreads | Without a cap, stretched stations left spots no blow could reach |
