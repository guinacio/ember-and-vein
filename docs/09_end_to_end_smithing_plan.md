# 09 · End-to-end smithing — realism roadmap

**Status** — Accepted on 2026-12-13 (see [Decisions](#decisions)). Shipped: M0 (#5), M1 (#8), M5 (#7) and M6 (#9), then the [playtest fixes](./15_playtest_fixes_plan.md) (#10), which also carry the first slice of M2: the set-down, the horn's spread, the shoulder and cooling only where the bar touches. The remaining M2 proposals include the angled blow and drawing across the horn. Supersedes the [continuous handling plan](./08_freehand_forging_plan.md), whose five steps become milestones M1–M3 here. Written against `main` at `dad6397` (typecheck clean, 154 unit tests passing).

> **Roadmap history.** Journey later added bending, eyes, straight hot parting, handles and piece records across several milestones. See [what shipped](development.md#what-the-simulation-models) for the current split and the [player’s guide](players-guide.md#controls) for controls.

## Player outcome

The player takes any piece from bar stock to a finished, usable object in the workshop. A blade, for example, means cutting stock with a tool, forging the point and bevels by moving the bar and angling blows, and straightening the curl that bevel forging causes. It then needs normalizing, hardening and tempering by colour, grinding and polishing, a fitted guard and handle, and sharpening. Every step uses a physical tool and leaves evidence on the piece.

The tools are generic, and no single piece drives the design. Optional guides cover the knife, short sword, spatula, paddle and more pieces added over time. A guide shows the target outline, as today. It also lists the steps that piece usually goes through, such as whether it needs hardening or which handle style suits it. A guide never changes what the tools do, and freehand work stays possible. The knife and the short sword are the test pieces for the exit checks below.

## Where the game is today

The heat, the hearth and volume-conserving deformation are simulated. Several steps are abstractions that the player can see through.

| Area | What is real | What is an abstraction |
| --- | --- | --- |
| Holding the bar | Tongs always grip station 0 | No choice of grip end or grip position. The bar sits at a fixed spot on the face and is assumed supported from 20 % of its length to the tip |
| Moving the bar | Roll animates smoothly | Strikes resolve in quarter turns. No tilt, no sliding along or across the face, no edge, horn, step or hardy |
| Striking | Energy, temperature, work hardening and flow stress set the strain. The face and peen differ | Aim is along the length only. The blow is always vertical and compresses the whole cross-section with a linear map, so one face can never become thinner than the other. A bevel cannot be forged |
| Shape | 48 stations, 16-point convex outlines, offsets per station | The spine is straight, so nothing can bend, curl, twist or warp. Convex outlines rule out fullers, hollow grinds and holes |
| Cutting | Clipping conserves the retained heat and damage | `C` bevels, slopes and trims at any temperature with no tool |
| Finishing | The player decides when a piece is done | `F` only adds a label and `H` toggles a decorative grip. Nothing is ground, polished or assembled |
| Heat | Two-shell thermal model, scale, burn, recrystallisation | Heating is accelerated 3.5×. The bar always sits at the same depth in the coals. Anvil contact cooling uses a fixed fraction |
| Steel | Carbon enters flow stress and burn point | Only 0.2 % C stock exists, and it barely hardens. There are no phase changes, so quenching only cools. Burn and cracks are visual only, as decided on 2026-12-07 |
| Persistence | — | No saves. A full knife takes far longer than today's loop, so losing it on reload would hurt |

## What does not fit the current architecture

These are the refactors the features need. Under the project's working rules, each needs approval before code is written.

1. **`core/engine.ts` holds every station's rules.** Anvil focus, cut editing, finish, grip and inspect all live in one 494-line frame loop. Adding a vise, a grindstone, an oil pot and a handle bench there would mean bolting four more modes onto it. **Refactor:** stations become controllers with one interface. Each controller turns intents into effects as pure game rules in `src/game/stations/`, and `src/core` wires input in and applies effects to forge, sim, world, audio and the HUD. The engine only routes. *Size:* medium, roughly 600 lines moved, with no visible change in behaviour.
2. **The tang end is hard-wired as the held end.** `IMMERSION_FROM`, aim limits, hearth and tub coverage, and the rig all assume the tongs hold station 0. **Refactor:** add a `grip` to the workpiece (which end, how far up) and compute coverage from the free end. *Size:* small to medium.
3. **The strike is a whole-section linear map.** It cannot produce a wedge, an angled blow or a partial footprint. **Refactor:** move section operations (clip by plane, spread, corner-preserving resample) out of `forge/cut.ts` into a shared `forge/section.ts`. A hammer blow becomes a squeeze between the hammer die and the anvil support. Hot cuts, chisels, files and the grindstone use the same clip operations. *Size:* large, and the core of M2.
4. **The spine is straight.** Bending, the curl from forging bevels, straightening, quench warp and horn work all need a curved centreline. **Refactor:** give each station a frame (position plus orientation), use it in the mesh writer, contact and pose code, and track material length separately from projected length. *Size:* large. The `BilletShape` contract changes, so it gets a milestone of its own (M3).
5. **`BilletShape` is the whole piece.** Surface finish, steel grade, grip and assembled parts have nowhere to live. **Refactor:** a serializable `Workpiece` contract wraps the shape. The worker keeps ownership of heat and metallurgy, and the main thread owns shape, surface and assembly, as it does today. *Size:* small, and it unlocks saving.

**Stopgap if the refactors are declined:** M1 (handling) can ship on the current engine with modifier keys, as docs/08 proposed. Each later station would add more special cases to `engine.ts`, so I don't recommend going past M1 that way.

## Milestones

Each milestone ships as one or more reviewed pull requests with its own exit check. M0 comes first. After it, three tracks can run in parallel because their file scopes don't overlap.

```
M0 Foundation ──┬── Track A (anvil):      M1 Handling → M2 Local blows → M3 Bending → M4 Hot cuts
                ├── Track B (metallurgy): M5 Heat treatment
                └── Track C (bench):      M6 Vise, files, saw, grindstone → M7 Handle and assembly
                                                                  all ──→ M8 Testing, record, saves
```

### M0 · Foundation (no visible change)

- Station controllers with intents in and effects out (refactor 1). Move anvil focus, cut preview and inspect into controllers, then delete the inline versions.
- `Workpiece` contract with shape, steel grade, grip, surface and an empty assembly (refactors 2 and 5). `Medium` gains `'oil'` and `'plate'` so later milestones don't reopen the worker protocol.
- `AnvilGeometry` data contract published by `world`: face box, near and far edge radii, step, horn cone, hardy and pritchel holes. `world/layout.ts` already defines the extents.
- `forge/section.ts` extracted from `cut.ts` (refactor 3), with today's tests pointed at it.
- Minimal save and load of the workpiece plus sim state to IndexedDB, so long sessions survive a reload.
- **Exit check:** the existing unit and e2e suites pass unchanged. A save made mid-heat reloads with the same shape, temperatures and location.

### M1 · Free handling at the anvil (docs/08 steps 1–2)

The left hand holds the tongs and the right hand holds the hammer.

| Input at the anvil | Behaviour |
| --- | --- |
| Mouse | Aim the hammer at any point on the visible bar, across as well as along it |
| W / S | Push the bar away from you or draw it back, toward or over the far edge |
| A / D | Slide the bar toward the horn or the heel, over the step or the hardy |
| Wheel | Roll continuously. `Q` snaps to the nearest quarter turn |
| Hold RMB + mouse | Raise or lower the tong end to tilt the bar on the face or an edge |
| Z / C | Tilt the hammer face left or right for angled blows. `X` levels both |
| G | Change grip: take the other end, or move the tongs up the bar |
| V | Sight down the length of the bar to judge straightness and twist |
| 1–3, LMB, P, F | Keep today's power limit, wind-up, guide and finish |

These bindings are a playtest proposal. The hammer face swap moves from RMB to `R`, and discard moves to `Backspace` behind a confirmation.

- The pose the player asks for is resolved against `AnvilGeometry`. No penetration, the bar stays within reach, and the last valid pose is kept when a request is invalid.
- A contact solver reports support per station: clearance, contact fraction, which surface supports it (face, edge, horn, step, over the hardy) and overhang.
- The HUD cross-section at the aim point shows the rotated outline, the support surface, the contact patch and the hammer footprint.
- Strikes use the visible pose exactly. Quarter-turn rounding is gone.
- At the hearth, the tongs hand slides the bar deeper into the coals or draws it back, so only the part being worked gets hot. Coverage comes from the free end and the actual depth, not a fixed 35 %.
- **Exit check:** replay the same gestures at 30, 60 and 144 Hz and get the same final pose. Level, corner-down, tilted, over-edge and fully unsupported placements match between the diagram and the 3D view.

### M2 · Local, angled blows (docs/08 steps 3–4)

- A blow is a squeeze between two dies. The hammer die (flat, crowned, cross-peen or straight-peen, at the player's angle) clips the section from above. The support (face, edge radius, horn, or nothing) bounds it from below. The displaced area spreads sideways and lengthens the station, so volume is still conserved exactly. Clipping keeps outlines convex.
- The footprint is the die shape projected onto the bar, along and across. Hitting near one edge thins that edge, so tilted blows forge bevels and corner blows forge a point.
- Half-face blows over the near edge set a shoulder for a tang. Blows over an unsupported span don't compress it; they shift it down, which stands in for bending until M3.
- Outlines are resampled after each blow with corners preserved. If 16 radial points can't hold a crisp edge, raising `BILLET.radial` to 24 is measured here.
- Contact patches feed anvil cooling, sparks, sound and scale loss. A miss rings the anvil and changes nothing.
- **Exit check:** equal-energy centre and edge blows give distinct outlines. A tilted sequence produces a wedge. Volume drifts less than 0.1 % over 1,000 seeded blows. Normals stay finite and no outline inverts.

### M3 · Bending, curl and straightening (docs/08 step 5)

- Stations carry frames along a curved centreline (refactor 4). Heat stays per station along the material length.
- A blow on an overhang bends it at the support edge once the moment exceeds the hot section's yield. A cold section resists.
- Forging bevels lengthens the edge more than the spine, so the blade curls toward the spine. Smiths pre-curve the blank or straighten it afterwards, and the player does the same: lay the bow up on the face and strike the high point, or use the horn.
- Horn blows bend around the horn's radius, for hooks and curves.
- **Exit check:** an overhang bends and a supported span compresses. Bevel forging produces curl, and straightening removes it. Rotating, reheating and regripping preserve the bend.

### M4 · Hot cutting at the anvil (Track A, needs M2)

- A tool rack beside the anvil holds a hot-cut hardy and a hot chisel. Set the hardy in the hardy hole, lay the bar over it and strike. The wedge clips the bar from below while the hammer flattens the top. Flip it and work the cut from both sides. Once the web is thin enough, a final blow over the edge breaks off the end.
- A hot chisel struck from above does the same from the top side, and the step protects the face.
- Cutting cold chips the tool edge and cracks the bar.
- `C` and its bevel, slope and trim edits are retired once the hardy, chisel, saw, files and grindstone cover the same results. Whichever of M4 and M6 lands second removes them.
- **Exit check:** an end cut off on the hardy matches the volume removed from the piece. A cold attempt leaves cracks and a ringing miss.

### M5 · Steel and heat treatment (Track B, the `sim` worker)

- Two kinds of stock on the rack: mild steel at 0.2 % C for spatulas and practice, and high-carbon steel at about 0.8 % C for blades.
- The worker tracks phases per station: austenite on heating past Ac3 for the steel's carbon, then pearlite or martensite depending on the cooling path. Pearlite forms by additivity across the nose of a simplified TTT curve, and martensite forms below Ms. The worker also tracks hardness, grain growth from overheating, and a normalizing count.
- A magnet on a chain by the hearth stops pulling above the Curie point (1043 K). That is the hardening cue, without reading numbers.
- An oil pot sits beside the water tub. Water hardens faster but cracks thin, high-carbon edges and coarse-grained steel. Oil flares on entry. Plunging the piece flat warps it, which becomes a bend once M3 lands.
- Tempering on a heated iron plate at the hearth edge shows oxide colours from straw to blue on bright metal. Dipping in water stops the colour.
- A switch turns burn and cold-work cracks from visual into real consequences: burnt sections crumble, and cracks grow when quenched. This revisits the 2026-12-07 decision, so it ships behind a setting.
- The 3.5× heating gain becomes a "time scale" setting with an option for realistic timing.
- **Exit check:** seeded heat-treat paths give the expected hardness: annealed, normalized, water-hardened, oil-hardened, tempered to straw and tempered to blue. Overheating coarsens grain and raises the risk of quench cracks.

### M6 · Vise, files, saw and grindstone (Track C)

- A workbench with a leg vise. Clamp the piece at any station.
  - **Hacksaw:** a push-pull stroke rhythm. It cuts soft steel and skates on hardened steel.
  - **Files:** stroke at a chosen angle to establish bevels, plunge lines and profile. They bite only below about 45 HRC, which is the real file test. Draw-filing improves the surface.
  - **Brace drill:** for tang holes and pin holes, before hardening.
- A treadle grindstone uses a pedalling rhythm like the bellows. Press the piece to the wheel at an angle. Removal depends on pressure and wheel speed. Friction heats the edge through a new `friction` sim command, and grinding dry burns the temper blue. A water trough prevents it.
- Whetstones and a strop take the edge from coarse to keen. Each surface goes from scale to filed to ground to polished and shows in the billet shader. A bright surface is what makes temper colours readable.
- Material removal reuses the M0 section clipping, applied per stroke rather than as one preview.
- **Exit check:** a filed bevel and a ground bevel match the planes predicted by the section tests. Grinding a hardened edge dry lowers its hardness locally, and the colour shows it.

### M7 · Guard, handle and assembly (Track C)

The decorative grip and `H` are replaced by building the handle.

- **Hidden tang:** drill a block of ash or oak. Burn in the heated tang while a wet rag protects the blade's temper. Fit a brass guard drilled and filed to the tang's section at the shoulder. Peen the tang end over a washer at the anvil with a ball-peen hammer.
- **Full tang:** cut two scales, drill them through the tang holes, pin them, and shape them with a rasp.
- Fit is checked against the real tang geometry: shoulder width, tang length and hole positions. A sloppy fit shows as gaps.
- The wood is shaped by rasp strokes on a lofted handle that reuses the forge shape operations with a wood material.
- A short sword uses the same parts at a larger size: a longer grip, a cross guard and a peened pommel.
- **Exit check:** a knife and a short sword each assemble from a forged tang without overlapping meshes. A tang that is too short or too wide is refused with a physical reason.

### M8 · Testing, record and saves

- Tests at the bench: file bite, a brass rod for the edge, chopping a seasoned oak block, and a ring test where pitch and decay come from geometry and cracks.
- A per-piece record of stock, heats, peak temperature, quench medium, temper colour and any damage. This is the start of the provenance design in docs/06.
- A displayed-work shelf. Saves cover multiple pieces.

## Architecture notes

- **Ownership stays as it is.** The worker owns heat, phases and damage. The main thread owns shape, surface and assembly. A new mutating command (`friction`, `quench` medium, `temper`) goes through `SimCommand`, and every snapshot carries the generation.
- **One clipping core.** The hammer die, hot cut, chisel, file, saw and grindstone all clip sections by planes through `forge/section.ts`. The hammer adds spread and elongation. Testing the core once covers every tool.
- **Pure rules, thin wiring.** `game/stations/*` are pure and unit-tested: intent and state go in, state and effects come out. `core/stations/*` map input to intents and apply effects. The boundary test gains these folders.
- **New world props are data and meshes only.** Vise, grindstone, oil pot, tool rack, temper plate and handle bin each publish an anchor, an interactable and a focus camera, the way the anvil does today.
- **Guides grow with the tools.** A guide is data: an outline plus an ordered list of process steps for one piece. When a milestone adds a step, each guide that uses it gains an entry. Guides only read the workpiece, so they can't change a result.
- **Performance budget.** The current Balanced 1600 × 900 budget and draw-call ceiling still hold. Every milestone records before and after frame times on the same hardware.

## Delegation

| Work | Owner | Model |
| --- | --- | --- |
| Contracts (`Workpiece`, `AnvilGeometry`, intents and effects, sim protocol), arbitration when contracts drift, reviews | Lead session | Lead |
| M0 station-controller refactor and save/load | Agent | Opus |
| M1 pose resolver and contact solver; M2 die-squeeze strike; M3 curved centreline | Agent, sequential on Track A | Opus |
| M5 metallurgy in `sim` | Agent, Track B | Opus |
| M6 tool rules and M7 assembly geometry | Agent, Track C | Opus |
| World props (bench, vise, grindstone, oil pot, racks, handle parts), HUD readouts, audio for new tools, docs | Agents | Sonnet |

Contracts are frozen before each track starts. An agent that needs a change reports it and does not edit `src/contracts`. Browser runs by agents use `e2e/fixtures.ts` so they never take the real mouse.

## QA gate

Each pull request passes typecheck, unit tests, the production build and the Chromium e2e suite. Every bug fix gets a regression test. Each milestone adds an e2e scenario for its station. For the M0 refactor and the M2 and M3 forge rewrites, an adversarial multi-agent review runs before merge, and only verified findings are fixed. Screenshots at low and high heat are checked against the [Grounded Dusk](./reference/grounded-dusk/README.md) references.

## Decisions

Recorded on 2026-12-13.

1. **Foundation first.** The M0 refactors land before any feature work. The M1-only stopgap is not used.
2. **Retire the magic cuts.** `C` goes once physical tools cover bevel, slope and trim. It is not kept as an assisted option.
3. **No single reference piece.** Tools are generic. Guides cover the knife, short sword and other pieces, and the knife and short sword serve as test pieces.
4. **Bending is in scope** as M3 on the anvil track, after local blows.
