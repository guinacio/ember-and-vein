# Ember & Vein · Development

[Quick start](../README.md#quick-start) · [Simulation](#what-the-simulation-models) · [Commands and tests](#development) · [Design documents](#design-documents)

The game runs in a desktop browser and uses TypeScript and Three.js. For a walkthrough of the stations and their controls, see the [player’s guide](players-guide.md).

## Design direction

The goal is a workshop the player can learn by watching, listening and experimenting. A few principles guide development.

- **Let the material remember.** Heat fades, scale builds up and a dent stays on the face that took the blow. Each action should leave evidence the next action can build on.
- **Connect the workshop.** Airflow changes the fire. Cold stock draws heat from the coals. Hot iron casts light on nearby objects. The same simulation state should drive the mechanics, sound and image.
- **Make cause and effect visible.** The ring of a hit, the colour of the bar and the response of the metal should help players judge their work. The side view and optional diagnostics make those relationships easier to learn.
- **Let the player define success.** Every shape can be finished, including deliberately asymmetric work. Guides help players compare shapes and explore alternatives. The longer-term goal is to let grip, contact, temperature and impact determine what players can make.
- **Keep the workshop readable.** Cool dusk light, warm coals, worn materials and procedural sound give the room character. The player should still be able to see the edge of the work against the anvil.

### Grounded Dusk

The [visual reference guide](./reference/grounded-dusk/README.md) pairs the four target views with practical checks for lighting, materials and effects. The game uses local textures, procedural surface detail, a distant valley backdrop and simulation-driven fire and water.

Press `F2` during play to cycle quality. Balanced starts with a 1600 × 900 pixel budget. High allows up to 2560 × 1440. Performance caps the budget at 1152 × 648 and disables bloom and screen-space contact shading. These limits preserve the window aspect ratio. A smaller display may look the same on High and Balanced. Use `F3` to check the current setting and frame rate.

### What the simulation models

A 20 Hz worker tracks surface and core heat, conduction between sections, cooling, scale, work hardening and damage. The bar has 48 sections with 16 outline points each. Blows redistribute metal while conserving section volume. Each section can move away from the original axis, so compressing one face leaves the lower face at its previous height.

The model defaults to accelerated heating and simplified support. The bar moves, tilts and rolls freely and rests on whatever part of the anvil is under it; the cross-section view shows the support, the contact patch and the hammer's footprint. A blow moves metal where the bar rests on the anvil, and also where a dented section hovers up to a centimetre over a hollow with the bar resting within about 4 cm of the blow, since a hot bar is driven down there. Where the bar stands proud of the anvil or spans a gap, a blow first sets it down: a hot bar bends onto the anvil and the rest of the blow forges it there, while cold, stout stock only springs. Along the horn the bar spreads more than it lengthens, and a blow half over the heel end or the step's edge sets a shoulder. Where the tongs or the tilt hold the bar off the anvil, or nothing is under it, a blow moves no metal. The anvil draws heat only from the part of the bar that touches it. In Free forge, preview cuts from the tang end. Tap `G` to take it if you hold the tip. Quenching cools the work with steam in water and flame in oil.

Free forge offers mild (0.2% carbon) and high-carbon (0.8%) stock. In Journey the [smelt and subsequent work](04_metallurgy_and_smithing_system.md) determine carbon, sulphur, phosphorus and slag. The carbon sets the temperatures at which the steel transforms and burns, how fast a quench has to be, and how hard it gets. The worker tracks the steel's structure along the bar: heating past the transformation turns it to austenite, a quench fast enough to beat pearlite turns that to hard martensite, tempering draws the hardness back over time, and overheating coarsens the grain until a normalizing cycle refines it ([M5 plan](./13_m5_heat_treatment_plan.md)). The bench tools cut the same mesh the hammer shapes, and the grindstone heats the edge by friction.

**What shipped** — The milestone numbers come from the [smithing roadmap](09_end_to_end_smithing_plan.md). Journey drew on several at once.

- M0, the foundation: station controllers, the workpiece and saves
- M1, free handling at the anvil
- M5, steel and heat treatment
- M6, the vise, files, saw, drill and grindstone
- the [playtest fixes](./15_playtest_fixes_plan.md), which carry the first slice of M2: the set-down, the horn's spread, the shoulder and cooling only where the bar touches
- [Journey](06_gameplay_loop_progression_and_originality.md), including the mine, smelting and workshop restoration. It adds bending and punched eyes (M3), straight hot cuts on the hardy (part of M4), simple handles (M7) and piece records (M8)

**Still design proposals**

- the rest of M2: the angled blow, which forges a bevel or a wedge, and drawing across the horn
- more of M4, including slitting and shaping with the hardy
- the rest of M7: guards and full assembly
- more ores, coal, casting, pumps and weather: [docs/00](./00_master_index.md) keeps the list

## Development

| Command | Purpose |
| --- | --- |
| `npm run typecheck` | Check TypeScript without emitting files |
| `npm test` | Run the Vitest suite |
| `npm run journey` | Play a whole Journey without a browser, from the letter to the blade over the hearth. It takes minutes, so `npm test` leaves it out |
| `npm run build` | Typecheck and produce the production build in `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm run e2e` | Run the browser suite in Chromium: the forge from cold hearth to finished piece, heat treatment, the bench, bends and eyes, the rock face and the mine, ore to bar, a day in the workshop, and saves |
| `npm run film` | Cut a film of the Journey, played by the script. How: [tools/film](../tools/film/README.md) |

Install Chromium once with `npx playwright install chromium`. Playwright needs a free port for its own Vite server. It defaults to 5199. Set `EV_E2E_PORT` to use a different one. On Windows the suite runs full Chromium on the GPU through Direct3D 11. Elsewhere, or with `EV_E2E_GL=software`, it draws on the CPU, which is much slower ([playwright.config.ts](../playwright.config.ts)). It plays in real time, so a busy machine can make its timing-sensitive checks fail. Import `test` from [the browser fixtures](../e2e/fixtures.ts) to fake pointer lock and keep automated tests from capturing the desktop cursor.

For a short check from the title, run `npm run e2e -- journey.spec.ts loop.spec.ts`. This exercises the Journey opening, the mine and reload, plus Free forge. The browser tests can position the player with development helpers. The [full Journey](../tests/journey-whole.test.ts) is scripted separately and cannot establish whether a new player will find the route unaided.

The simulation and geometry modules are [sim](../src/sim/), [forge](../src/forge/), [rock](../src/rock/) and [smelt](../src/smelt/). [Journey areas](../src/core/areas/journey.ts) keep the mine and workshop running across scene changes. [Game rules](../src/game/) and [core](../src/core/) connect input to the [world](../src/world/), [renderer](../src/render/), [audio](../src/audio/) and [HUD](../src/ui/). Shared types and constants live in [contracts](../src/contracts/).

## Design documents

Start with [the current index](00_master_index.md#what-to-read-now). The [prototype](../PLAN.md) and these project records preserve the original proposals, measurements and decisions. Use the commands above for current builds and tests.

- [09 · End-to-end smithing roadmap](./09_end_to_end_smithing_plan.md) ([visual companion](./09_end_to_end_smithing_plan.html)), which supersedes [08 · Freehand forging](./08_freehand_forging_plan.md)
- [10 · M0 foundation](./10_m0_foundation_plan.md) and [11 · Parallel tracks](./11_parallel_tracks.md)
- [12 · M1 handling](./12_m1_handling_plan.md), [13 · M5 heat treatment](./13_m5_heat_treatment_plan.md) and [14 · M6 bench tools](./14_m6_bench_tools_plan.md)
- [15 · Playtest fixes](./15_playtest_fixes_plan.md) ([visual companion](./15_playtest_fixes_plan.html)), [16 · Replay fixes and strike v2](./16_replay_fixes_and_strike_v2_plan.md), [17 · Strike v2 design](./17_strike_v2_design.md) and [18 · Bench and heat follow-ups](./18_bench_and_heat_followups_plan.md)
- [19 · The base game](./19_base_game_plan.md) ([visual companion](./19_base_game_plan.html)), [20 · Design choices](./20_design_choices.md) ([with a search](./20_design_choices.html)) and [21 · The six briefs](./21_track_briefs.md)

The requirements include acceptance targets. The system notes link to the implementation where details matter.

| The game | How it works |
| --- | --- |
| [00 · Vision and index](./00_master_index.md) | [03 · Mining and geology](./03_mining_and_geology_system.md) |
| [01 · Product requirements](./01_prd.md) | [04 · Smelting and smithing](./04_metallurgy_and_smithing_system.md) |
| [02 · Art and audio](./02_art_and_audio_direction.md) | [05 · Workshop and crafting](./05_workshop_building_and_crafting.md) |
| [06 · The Journey](./06_gameplay_loop_progression_and_originality.md) | [07 · Architecture](./07_system_architecture_and_tech_spec.md) |
