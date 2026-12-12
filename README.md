# Ember & Vein

*A tactile study in stone, iron, and ash*

Ember & Vein is a first-person blacksmithing simulator built with TypeScript and Three.js. In a small workshop at dusk, you light the hearth, work the bellows, carry hot iron to the anvil and shape it one blow at a time. Turn the bar over and the marks you made are still there.

**Playable today** — One workshop, one bar at a time, freehand forging, four assisted patterns and a quench tub. This is a desktop WebGL2 prototype. The wider journey from mining ore to building a workshop is in design.

## Run locally

Use Node.js 24, npm and a desktop browser with WebGL2. A mouse and keyboard are recommended.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. Click the game to capture the mouse and enable audio. Press `Esc` to pause and release the pointer. Click again to resume. There are no saved games yet.

## Your first session

1. Walk with `W A S D` and look with the mouse. Face the hearth and press `E` to light it.
2. Take a bar from the rack with `E`. Return to the hearth and press `E` to put it in the coals.
3. Face the bellows. Press and release the left mouse button in a steady rhythm. Each downward stroke delivers a puff of air. Holding the button down leaves the handle at the bottom.
4. When the bar glows orange, take it with `E` and set it on the anvil with `E`. The camera moves closer and the mouse now aims the hammer.
5. Try a light hit, then a stronger one nearby. Watch the upper edge in the side view. Press `Q` twice to inspect the opposite face. If the bar cools, take it back to the hearth. Reheating preserves the shape.
6. Take the bar to the tub and press `E` to quench. You can set the piece back on the rack or start over with `R`.

## Controls

| Input | In the workshop |
| --- | --- |
| W A S D / mouse | Walk / look around |
| E | Use the targeted station, take the bar or set it down |
| Left mouse at the bellows | Press and release to pump |
| R | Discard the current piece and put fresh stock on the rack |
| F3 | Toggle simulation and rendering diagnostics |
| Esc | Pause and release the mouse |

| Input | At the anvil |
| --- | --- |
| Mouse / Shift + mouse | Aim along the bar / fine aim |
| Hold left mouse, then release | Build power and strike. A quick tap delivers 15 J in game |
| 1 / 2 / 3 | Set the power limit to 30 / 60 / 90 J |
| Q / wheel | Turn the bar a quarter turn / turn in either direction |
| Right mouse | Switch between the flat face and cross-peen |
| P | Cycle through Spatula, Paddle, Knife, Short sword and Freehand |
| E | Lift the bar and leave the anvil view |

### Reading the work

The coloured strip is a side view of the bar. Its outline follows the displaced metal and its colour tracks local heat. The white line marks your aim. The numbers show the current or last blow, selected power limit and surface temperature at the aim point.

**Freehand** starts with plain stock. The selected hammer face changes how broadly a hit spreads and how much the bar lengthens. The game recognizes a drawn taper near the end of the bar and acknowledges it after quenching.

**Assisted patterns** add a brass target line. Each hit moves nearby hot sections toward a stylized shape. The fit score measures both width and thickness, so rotate the bar to inspect both. At 94% fit the game prompts you to quench. Switching patterns keeps your existing work. The result is a shaped blank. Handles and assembly are future work.

## Design direction

The goal is a workshop the player can learn by watching, listening and experimenting. A few principles guide development.

- **Let the material remember.** Heat fades, scale builds up and a dent stays on the face that took the blow. Each action should leave evidence the next action can build on.
- **Connect the workshop.** Airflow changes the fire. Cold stock draws heat from the coals. Hot iron casts light on nearby objects. The same simulation state should drive the mechanics, sound and image.
- **Make cause and effect visible.** The ring of a hit, the colour of the bar and the response of the metal should help players judge their work. The side view and optional diagnostics make those relationships easier to learn.
- **Keep freehand play central.** Patterns provide a guided way to explore shapes. The longer-term goal is to let grip, contact, temperature and impact determine what players can make.
- **Keep the painterly workshop readable.** Cool dusk light, warm coals, worn materials and procedural sound give the room character. The player should still be able to see the edge of the work against the anvil.

### What the simulation models

A 20 Hz worker tracks surface and core heat, conduction between sections, cooling, scale, work hardening and damage. The bar has 48 sections with 16 outline points each. Blows redistribute metal while conserving section volume. Each section can move away from the original axis, so compressing one face leaves the lower face at its previous height.

The model uses accelerated heating and simplified support. The bar turns in quarter turns, aim follows its length and the solver assumes local support even across a gap. Quenching cools the work and produces steam. Phase transformations, quench hardening and tempering are outside the current build.

**Next milestone** — [Continuous handling and anvil contact](./docs/08_freehand_forging_plan.md). The plan starts with continuous rotation, tilt, sliding and a cross-section display. Later steps cover localized impacts, contact-dependent cooling and bending over an unsupported span.

## Development

| Command | Purpose |
| --- | --- |
| `npm run typecheck` | Check TypeScript without emitting files |
| `npm test` | Run the Vitest suite |
| `npm run build` | Typecheck and produce the production build in `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm run e2e` | Run the workshop loop and anvil controls in Chromium |

Install Chromium once with `npx playwright install chromium`. Stop the local Vite dev server before running the default browser suite. Playwright starts its own server on port 5199. Import `test` from [the browser fixtures](./e2e/fixtures.ts) to fake pointer lock and keep automated tests from capturing the desktop cursor.

The pure simulation and geometry code lives in [sim](./src/sim/) and [forge](./src/forge/). [Game rules](./src/game/) and [core](./src/core/) connect input to the [world](./src/world/), [renderer](./src/render/), [audio](./src/audio/) and [HUD](./src/ui/). Shared types and constants live in [contracts](./src/contracts/).

## Design documents

The [original prototype plan](./PLAN.md) records the first milestone. The design documents below describe the broader vision and include systems that have yet to ship.

| Vision and experience | Simulation and engineering |
| --- | --- |
| [00 · Master vision](./docs/00_master_index.md) | [03 · Mining and geology](./docs/03_mining_and_geology_system.md) |
| [01 · Product requirements](./docs/01_prd.md) | [04 · Metallurgy and smithing](./docs/04_metallurgy_and_smithing_system.md) |
| [02 · Art and audio](./docs/02_art_and_audio_direction.md) | [05 · Workshop and toolcraft](./docs/05_workshop_building_and_crafting.md) |
| [06 · Gameplay and progression](./docs/06_gameplay_loop_progression_and_originality.md) | [07 · Technical architecture](./docs/07_system_architecture_and_tech_spec.md) |

## License

Released under the [MIT License](./LICENSE).
