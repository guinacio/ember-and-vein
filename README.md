# Ember & Vein

*A tactile study in stone, iron, and ash*

Ember & Vein is a first-person blacksmithing simulator built with TypeScript and Three.js. In a small workshop at dusk, you light the hearth, work the bellows, carry hot iron to the anvil and shape it one blow at a time. Turn the bar over and the marks you made are still there.

**Playable today** — One workshop, one bar at a time, freehand forging, four optional guides, shape editing and a quench tub. You decide when a piece is finished. This is a desktop WebGL2 prototype. The wider journey from mining ore to building a workshop is in design.

## Run locally

Use Node.js 24, npm and a desktop browser with WebGL2. A mouse and keyboard are recommended.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. Click the game to capture the mouse and enable audio. Press `Esc` to pause and release the pointer. Click again to resume. The game saves itself in the browser a second after each change and whenever you pause, so a reload brings back the piece, its heat, where it lies and where you stand.

## Your first session

1. Walk with `W A S D` and look with the mouse. Face the hearth and press `E` to light it.
2. Take a bar from the rack with `E`. Return to the hearth and press `E` to put it in the coals.
3. Face the bellows or keep looking at the bar in the hearth. Hold `Shift` at the hearth for a closer view. Press and release the left mouse button in a steady rhythm. Each downward stroke delivers a puff of air. Holding the button down leaves the handle at the bottom.
4. When the bar glows orange, take it with `E` and set it on the anvil with `E`. The camera moves closer and the mouse now aims the hammer.
5. Try a light hit, then a stronger one nearby. Watch the outline against the dashed centreline. Press `Q` twice to flip the work. If the bar cools, take it back to the hearth. Reheating preserves the shape.
6. Press `F` at the anvil when you like the result. You can also let a worked piece finish by cooling it in the tub. Take it with `E`, inspect with `I`, and display it on the rack or keep shaping it.

## Controls

| Input | In the workshop |
| --- | --- |
| W A S D / mouse | Walk / look around |
| E | Use the targeted station, take the bar or set it down |
| Left mouse at the bellows or with the bar in the hearth | Press and release to pump |
| Hold Shift while looking at the bar in the hearth | Zoom in to watch the metal heat up |
| Wheel with the bar in the hearth | Push it deeper or draw it back, a centimetre a notch |
| Backspace twice within 3 s | Discard the current piece and put fresh stock of the same steel on the rack |
| Q at the rack, before the piece there is worked | Swap it for the other steel: mild or high-carbon |
| E at the magnet with the bar in hand | Touch the magnet to the steel. It stops pulling once the steel turns non-magnetic, around 770 °C, the sign that it is ready to quench |
| E at the oil pot / temper plate | Quench the piece in oil / lay it on the plate to temper |
| Shift + E at the tub or the oil pot | Lay the piece in flat instead of tip-first |
| E at the vise / grindstone | Clamp the piece in the vise / take it to the grindstone |
| I | Inspect any piece in hand. Move the mouse to rotate and press I or E to return |
| F2 | Cycle Balanced, High and Performance graphics |
| F3 | Toggle simulation and rendering diagnostics |
| Esc | Pause and release the mouse |

| Input | At the anvil |
| --- | --- |
| Mouse / Shift + mouse | Aim along and across the bar / fine aim |
| Hold left mouse, then release | Build power and strike. A quick tap delivers 15 J in game |
| 1 / 2 / 3 | Set the power limit to 30 / 60 / 90 J |
| W / S | Push the bar away / draw it toward you across the face |
| A / D | Slide the bar toward the horn / the heel. Shift slows it |
| Wheel | Roll the bar in the tongs, 10° a notch |
| Q | Square the bar, then turn it a quarter at a time |
| Hold right mouse + move up or down | Tilt the bar |
| Hold Z + move left or right | Angle the hammer, up to 30° either way |
| X | Level: bar flat, hammer square, roll squared |
| G | Tap to take the other end in the tongs. Hold and move left or right to slide the tongs up the bar |
| Hold V | Sight down the bar in the cross-section view |
| R | Switch between the flat face and cross-peen |
| P | Cycle through Spatula, Paddle, Knife, Short sword and Freehand |
| F | Mark any shape finished or reopen it while the hammer is idle |
| H | Show or hide the decorative grip on a finished piece |
| C | Enter or cancel the cut preview |
| E | Lift the bar and leave the anvil view |

| Input | At the vise |
| --- | --- |
| Mouse left or right | Move the tool along the bar. It stays out of the jaws |
| A / D | Loosen the jaws and slide the piece through them |
| Q / X | Turn the piece a quarter turn / over in the jaws |
| Wheel / Shift + wheel | Tilt the tool about the bar, 5° / 1° a notch. Tilted, the readout gives the width of the bevel under the tool and the thickness left at that edge |
| 1 | Hacksaw |
| 2 | File. Press again to switch between cross-filing and draw-filing |
| 3 | Brace drill. Press again to change the bit (5 mm or 3 mm). The readout gives the hole's depth against the metal it has to go through |
| 4 | Whetstones. Press again for coarse, fine and the strop. They take a hundredth of a millimetre a stroke at most: cut a bevel with the file or at the wheel first |
| Hold left mouse, then release | One stroke: the tool cuts on the push and returns on release. Files, saw and drill skate on hardened steel |
| Shift + left mouse | Bear down for more bite |
| E | Loosen the vise and take the piece |

| Input | At the grindstone |
| --- | --- |
| Space, pressed and released in a rhythm | Tread the pedal. The wheel runs down by itself and under load |
| Hold left mouse / Shift + left mouse | Press the piece to the wheel / bear down |
| Mouse left or right | Move the piece across the wheel. The strip is drawn as you see the bar, tip on the left, and its marker follows the mouse; the readout says where the wheel touches |
| Wheel | Tilt the piece against the wheel. Tilted, the readout gives the bevel's width and the thickness left at the edge |
| Q / X | Turn the piece a quarter turn / over in the hands |
| T | Fill the trough. A wet wheel carries away most of the heat; dry grinding can draw a hardened blade's temper |
| E | Take the piece away from the wheel |

Settings are on the title (pause) screen: **Heating pace** (Workshop, the default, heats the coals 3.5× faster; Realistic uses true forge times) and **Real damage** (off by default; burnt steel crumbles and cracks grow in the quench).

### Editing the shape

Press `C` at the anvil while the hammer is idle. The red overlay shows material that would come off. The small end view shows the retained cross-section in grey. The number keys temporarily select an edit instead of a power limit.

| Key | Edit | Preview |
| --- | --- | --- |
| 1 | Bevel | Clips one corner of the cross-section from the cursor toward the end |
| 2 | Slope | Removes a progressively deeper wedge from one side |
| 3 | Trim | Shortens the piece at a section boundary, keeping at least 16 cm in the game |

Move the mouse horizontally to set the start and vertically to change depth. Hold `Shift` for finer control. `Q` or the wheel rotates the view and the piece together. With a guide active, the preview compares current and projected fit. Left-click to apply, or right-click to cancel. Applying a cut is permanent for this piece. The game discards the offcut and preserves the retained material's heat and damage.

These edits are a game abstraction available at any temperature. They affect the actual mesh and simulated volume. Hammering still conserves volume. The small end face stays finite so the mesh remains closed.

### Reading the work

The coloured strip is a side view of the bar. Its outline follows the displaced metal and its colour tracks local heat. The white line marks your aim; along the underside, green marks where the bar rests on the anvil and dashed brown where there is a gap. The inset labelled **AT AIM** shows the rotated cross-section there over the anvil's top, with the contact patch in green and the hammer's face in white, and the line below the strip says what is under the aim. The numbers show the current or last blow, selected power limit and surface temperature at the aim point.

**Freehand** starts with plain stock. The selected hammer face changes how broadly a hit spreads and how much the bar lengthens. A hit on one face can move a section away from the dashed line, which marks the original axis of the bar.

**Optional guides** draw two brass lines around the original axis. Press `P` to cycle through the outlines and back to Freehand. A guide never changes a hit, moves your aim or removes material. The same inputs under the same conditions give you the same metal with any guide.

**Fit** compares local width and thickness with the reference. With a guide active the percentage has one decimal and, in brackets, how far the last blow moved it. “Matched here” means both spans are within 3 % of the guide (never less than half a millimetre) at your cursor; “Outside pattern” marks the unscored end. The percentage has no effect on completion and says nothing about the quality of your work.

**The guide band** is a row of colour under the strip, one block per part of the bar, and a line of advice sits under it for the part at your aim. Green is on the guide. Orange is too thick, blue too wide, violet both. Red is too thin or too narrow: the work has gone past the guide, and a blow can give some of it back only by costing the other dimension. Hatched grey is the part a hammer cannot draw that fine (a bar keeps its volume and a part can only be drawn out to 25 mm of length, so its area cannot fall below a quarter of the stock's, and no side below 3 mm): hammer it as far as it goes, then cut or grind the rest at the bench. Fit counts only what a hammer can reach, so a bar worked to the reachable section reads 100 %. The advice yields to the heat: in the cooling band or below it the line tells you to strike now or reheat, and nothing else.

### Drawing a taper

A blow squeezes the side you strike and sends half of that squeeze into the other side and half into length; the cross-peen sends four fifths into length. That is why a flat bar struck only on its flat face grows into a spatula. The advice line follows this method:

1. Work from the tip back, so each blow draws metal along toward a part you have not worked yet.
2. Strike, `Q`, strike: a few blows on the flat, a quarter turn, then blows on the edge. The flat blows thin the bar and widen it; the edge blows bring the width back and thicken it a little. Alternating draws a taper without spreading it.
3. Knock the width back on the edge when it spreads. A part that is too wide is struck on the edge; a part that is too thick is struck flat.
4. Press `R` for the cross-peen to draw faster while the part is far from the guide, then switch back to the flat face to dress it.
5. Stop at “leave it”: past the guide, nothing a blow does takes the metal back without taking something else.

**Finished work** keeps every dent, offset, cut and surface mark. The only addition is an optional wood and brass grip. Finishing never reshapes or polishes the metal. `F` works at any temperature, even with no guide. A piece changed by striking or cutting also finishes automatically when cooled in the tub. You can change guides, reheat, cut or hammer without losing the finish. `H` toggles the grip independently. The grip is hidden while the piece is in the hearth or tub. `Backspace`, pressed twice, discards the piece and resets its settings. There is no undo: the save holds only the current piece, so a discarded piece is gone.

### Hardening and tempering

Work in the order a smith would, because hardened steel refuses the soft-steel tools:

1. **Shape it, then saw, file and drill while it is soft.** The saw, the files and the drill skate on hardened steel.
2. **Harden.** Heat the working end until the magnet lets go at its tip (it reads the outer 3 cm; if only the tip lets go and further up still snaps, heat the rest), then quench: water hardest, oil gentler and less likely to crack. Only high-carbon steel gets truly hard; mild steel barely changes.
3. **Brighten a strip.** Temper colours show only on bright metal, never through scale or forge black. Stone or grind a strip bright before tempering.
4. **Temper** on the plate and watch the strip (the prompt names the colour and the plate's heat; a scaled-over bar shows none, so stone or grind a strip bright first): straw for a hard edge, purple to blue for a tougher one. Lift the piece off when the colour you want reaches the edge.
5. **Grind and stone the edge.** Rough the bevels on the grindstone, wet so the edge stays cool; dry grinding heats it and can draw the temper. The stones and the strop are for the last fraction of a millimetre, not for cutting a bevel.

## Design direction

The goal is a workshop the player can learn by watching, listening and experimenting. A few principles guide development.

- **Let the material remember.** Heat fades, scale builds up and a dent stays on the face that took the blow. Each action should leave evidence the next action can build on.
- **Connect the workshop.** Airflow changes the fire. Cold stock draws heat from the coals. Hot iron casts light on nearby objects. The same simulation state should drive the mechanics, sound and image.
- **Make cause and effect visible.** The ring of a hit, the colour of the bar and the response of the metal should help players judge their work. The side view and optional diagnostics make those relationships easier to learn.
- **Let the player define success.** Every shape can be finished, including deliberately asymmetric work. Guides help players compare shapes and explore alternatives. The longer-term goal is to let grip, contact, temperature and impact determine what players can make.
- **Keep the workshop readable.** Cool dusk light, warm coals, worn materials and procedural sound give the room character. The player should still be able to see the edge of the work against the anvil.

### Grounded Dusk

The [visual reference guide](./docs/reference/grounded-dusk/README.md) pairs the four target views with practical checks for lighting, materials and effects. The game uses local textures, procedural surface detail, a distant valley backdrop and simulation-driven fire and water.

Press `F2` during play to cycle quality. Balanced starts with a 1600 × 900 pixel budget. High allows up to 2560 × 1440. Performance caps the budget at 1152 × 648 and disables bloom and screen-space contact shading. These limits preserve the window aspect ratio. A smaller display may look the same on High and Balanced. Use `F3` to check the current setting and frame rate.

### What the simulation models

A 20 Hz worker tracks surface and core heat, conduction between sections, cooling, scale, work hardening and damage. The bar has 48 sections with 16 outline points each. Blows redistribute metal while conserving section volume. Each section can move away from the original axis, so compressing one face leaves the lower face at its previous height.

The model uses accelerated heating and simplified support. The bar moves, tilts and rolls freely and rests on whatever part of the anvil is under it; the cross-section view shows the support, the contact patch and the hammer's footprint. A blow moves metal where the bar rests on the anvil, and also where a dented section hovers up to a centimetre over a hollow with the bar resting within about 4 cm of the blow, since a hot bar is driven down there. Where the bar stands proud of the anvil or spans a gap, a blow first sets it down: a hot bar bends onto the anvil and the rest of the blow forges it there, while cold, stout stock only springs. Along the horn the bar spreads more than it lengthens, and a blow half over the heel end or the step's edge sets a shoulder. Where the tongs or the tilt hold the bar off the anvil, or nothing is under it, a blow moves no metal. The anvil draws heat only from the part of the bar that touches it. Cuts work from the tang end: tap `G` to take it if you hold the tip. Quenching cools the work with steam in water and flame in oil. The worker also tracks the steel's structure: heating past the transformation turns it to austenite, a fast enough quench turns that to hard martensite, and tempering draws the hardness back over time (docs/13).

**Next milestone** — [Continuous handling and anvil contact](./docs/08_freehand_forging_plan.md). Free handling and the contact display are in ([M1 plan](./docs/12_m1_handling_plan.md)), and so is the first slice of M2, local blows: the set-down, the horn's spread, the shoulder and cooling only where the bar touches ([playtest fixes](./docs/15_playtest_fixes_plan.md)). The rest of M2 is the angled blow, which forges a bevel or a wedge, and drawing across the horn, which waits for the bar to swing across the anvil. Bending round an edge or the horn, and the curl of a bevelled blade, come with M3.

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
