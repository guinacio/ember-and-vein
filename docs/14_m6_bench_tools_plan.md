# M6 · Vise, files, saw and grindstone

Status: shipped in #9 on 2026-12-13 (Track C, branch `m6/bench-tools`). Parent plan: [End-to-end smithing plan](./09_end_to_end_smithing_plan.md), milestone M6. Track rules: [Parallel tracks](./11_parallel_tracks.md). The track used port 5206. See [development](development.md#development) for the current browser setup.

M6 is the cold bench work that turns a forging into a finished blade. Every step is a real tool at a real station: the piece is clamped in a leg vise and sawn, filed and stoned there, or held to a treadle grindstone. Each stroke removes material through the same section clipping the cuts use, and each face keeps its own surface finish, from mill scale to polished, which the billet shader shows.

## Exit check

- A filed bevel and a ground bevel match the planes predicted by section tests: after enough strokes at angle θ, every station under the tool is bounded by the same plane `n(θ)·p = L`, its new facet lies on that plane, and the volume removed equals the clipped area times the slab length (`tests/bench.test.ts`).
- Grinding heats the edge locally: friction heat goes only to the stations under the wheel, so they warm while the rest of the bar stays near ambient (unit test on the sim core, plus the e2e grindstone scenario). Wet grinding puts in about an eighth of the heat.
- The file and the saw read `SimSnapshot.hardnessHRC`. A file bites only below about 45 HRC and a hacksaw below about 50; above that they skate and remove nothing (unit tests with a hardened snapshot; the e2e suite can only see annealed steel until M5).
- `e2e/m6-bench.spec.ts` has a scenario for the vise (file, saw through, stones) and one for the grindstone (treadle, dry heat, wet trough).
- Gate: `npm run typecheck`, `npx vitest run`, `npx vite build`, `EV_E2E_PORT=5206 npx playwright test`. The performance budget in docs/09 holds (two new props, batched into the static geometry, and one wheel mesh that moves).

What waits on M5: the hardness drop from grinding dry ("burns the temper blue") comes from M5's tempering model reacting to the friction heat. M6 verifies the heating only. The file test on hardened steel is unit-tested against a fake snapshot until M5 produces real hardness.

## Stations and controls

Two new stations follow M0's pattern: a pure rule in `src/game/stations/<id>.ts`, a controller in `src/core/stations/<id>.ts`, effects through `core/stations/effects.ts`.

You reach them like the anvil: carry the piece in the tongs, look at the vise or the grindstone, press `E`. The roam rule hands control to the station whose location the piece now has (a small generalisation of today's `location === 'anvil'` line). `E` at the station takes the piece back in the tongs.

### Vise (workbench with a leg vise)

The leg vise stands at the end of the workbench nearest the anvil. The piece is clamped horizontally, its length parallel to the bench edge. The camera glides to a focus view over the jaws, as at the anvil.

| Input | Behaviour |
| --- | --- |
| Mouse ↔ | Move the tool along the bar (the work point). It cannot enter the jaws. |
| A / D | Loosen the jaws and slide the piece through them: clamp it at any station. |
| Q / X | Turn the piece in the jaws a quarter turn / over. |
| Wheel | Tilt the tool about the bar, 5° a notch (Shift: 1°). Shows as the tool's angle and on the section diagram. |
| 1 | Hacksaw. |
| 2 | File. Press again to switch between cross-filing and draw-filing. |
| 3 | Brace drill. Press again to change bits (5 mm tang hole, 3 mm pin hole). Drills across the bar along the turned piece's up face (see Holes). |
| 4 | Whetstones. Press again for coarse → fine → strop. |
| LMB, held then released | One stroke: the tool travels forward while held and cuts on the push, then returns when released. Steady full strokes cut best; holding at the end of the stroke does nothing. |
| Shift + LMB | Bear down: more bite, same hardness limits. |
| E | Loosen the vise and take the piece. |

### Grindstone (treadle)

A sandstone wheel on a frame under the window, with a foot treadle, a crank and a water trough under the wheel.

| Input | Behaviour |
| --- | --- |
| Space, pressed and released in a rhythm | Pedal the treadle. Wheel speed builds like the bellows' airflow and runs down by itself and under load, also while the smith is away from the wheel: the engine calls the controller's `idle(dtS)` every unpaused frame another station has the input, so the wheel visibly slows and the trough drains in play time. Fresh stock (Backspace twice) resets the station but keeps the wheel's speed and the water. |
| LMB held | Press the piece to the wheel. Shift: bear down. |
| Mouse ↔ | Slide the piece across the wheel: the contact band moves along the bar. |
| Wheel | Tilt the piece against the wheel (the bevel angle). |
| Q / X | Turn the piece a quarter turn / over in the hands. |
| T | Fill the trough from the bucket. A wet wheel carries the heat away; the trough slowly empties as the wheel throws water. It starts dry. |
| E | Take the piece away from the wheel. |

Keys inside these stations are M6's; they never clash with the anvil because only one station has the input at a time (docs/11). Backspace (twice, for fresh stock), `F2` and `F3` stay global.

## The stroke model (`src/forge/bench.ts`, on `section.ts`)

Every removal tool is a half-space in the bar's own frame. With the piece's roll φ (quarter turns in the jaws or the hands) and the tool's tilt θ, the tool face's outward normal in the section plane is

```
up(φ)     = (-sin φ,  cos φ)        // as in StrikeInput: the face that looks up
across(φ) = ( cos φ,  sin φ)
n(φ, θ)   = up · cos θ + across · sin θ
```

and the tool keeps the material where `n · (s + o_i) ≤ L`, with `s` a section point and `o_i` the station's offset. Per station that is exactly `clipOutline(section, i, n_u, n_v, L − n·o_i)`, then `resampleCorners` and `recentre`, as `planCut` does.

- **The tool rides on the high points.** A flat file or a wheel rests on the highest material under it, so a stroke's limit is `L = max over the band of max_j n·p_ij − bite`. Repeated strokes at one angle converge to one plane across the band. That plane is what the exit-check tests predict.
- **The band** is the length of bar under the tool: ±10 mm for a cross file, ±30 mm for draw-filing, ±15 mm for stones, ±12 mm on the wheel. Stations partly under the band are clipped (the band edge leaves a plunge line).
- **Bite per push stroke** (metres of depth), times the hardness factor, the rhythm (the fraction of a full push delivered) and 1.6 when bearing down:

| Tool | Band | Bite | Stops biting at | Leaves | Finest edge it can make |
| --- | --- | --- | --- | --- | --- |
| Hacksaw | 1 mm kerf at the work point | 1.2 mm of kerf | 50 HRC | sawn end (filed) | — |
| Cross file | ±10 mm | 0.06 mm | 45 HRC | filed | 0.5 mm |
| Draw file | ±30 mm | 0.015 mm | 45 HRC | ground | 0.5 mm |
| Coarse stone | ±15 mm | 0.01 mm | — (abrasive) | ground | 0.3 mm |
| Fine stone | ±15 mm | 0.003 mm | — | polished | 0.15 mm |
| Strop | ±25 mm | 0.0005 mm | — | polished | 0.08 mm |
| Grindstone | ±12 mm | 0.12 mm/s × speed × pressure | slows ×0.5 above 45 HRC | ground | 0.3 mm |

- **Hardness factor** for files and saw: 1 below 30 HRC, falling linearly to 0 at the limit. The band's hardest station decides (the file skates on the hard spot). A skating stroke says so: "The file skates. This steel is hard." That is the file test.
- **Edge width.** A tool cannot make an edge finer than its limit: after a clip, if a station's edge width drops below the tool's limit and below what it was, that station keeps its old outline. The width is the narrowest chord 0.5 mm behind the sharpest point of the **edge being worked**: a tilted tool works the edge on the side it leans towards (`workedEdge(roll, tilt)`), and only directions within 60° of it count. An untilted stroke measures all 64 directions. So the second bevel of a double-edged blade is limited by its own edge, not by the narrowest chord elsewhere in the section. Files reach a coarse edge, stones a fine one, the strop a keen one. The vise HUD reads the edge at the work point: blunt above 0.6 mm, then coarse, fine and keen by width and by the finish of the faces that meet there.
- **Corner budget.** Each clip adds corners; `resampleCorners` keeps the outline within `R` corners by dropping, one at a time, the corner that spans the smallest area with its two neighbours (the flattest one), so every stroke still lands, however many have come before. It refuses only if fewer than three corners would remain, and the stroke is then limited at that station. M0's anvil cuts never exceed the budget, so `planCut`'s golden test stays byte-identical.
- **When a stroke applies.** Material comes off once per push stroke for the vise tools, as one `remove` effect with identity `source` and the `slots` from `resampleCorners`. At the wheel the rule tracks the span of bar the band has swept since the last removal and lands it every 0.5 s of contact, or sooner once the span reaches two band widths. The pending depth is spread over the whole swept span (scaled by band width ÷ span), so a steady sweep along the bar grinds it evenly, not only where the wheel happens to be at the flush. Each `remove` starts a new sim generation, so a few strokes a second never flood the worker.
- **Bench removal does not set `cutEdges`.** The facet's look comes from its finish, so a filed face rescales when it is reheated. `C` cuts keep M0's `cutEdges` look until they retire (after M4 and M6, whichever lands second).
- **Sawing.** A kerf cannot live in a convex outline, so the vise state keeps it: position along the bar and depth. The saw blade sinks into the bar to show it. When the depth reaches the section's extent along the saw direction, the piece is severed there: `sever(shape, atM, keep)` resamples the kept part over all N stations (generalising the trim in `cut.ts`, which stays as it is), and the part outside the jaws falls away. The part in the jaws is kept, whichever end that is. The sawn end cap shows fresh metal whichever end it is: cutting off the tang sets `BilletShape.trimmedTang`, and the mesh marks the tang cap fresh as it does the tip cap after a trim. A kept piece must be at least 6 cm long. A piece too short to leave working room outside the jaws is clamped as far out as it goes (`fitVise`), and a stroke whose band would reach into the jaws is refused with a remark ("No room to work outside the jaws. Slide it (A/D) to clamp it by one end."). `minKeptM` stays 6 cm, because a 6 cm piece clamped by one end still has room to work. A kerf is lost if the piece leaves the vise, turns or slides in the jaws (said in a remark). A cut inside a tapered tip (`endScale`, from older pieces) is refused, so the kept volume stays exact; filing a taper moves its `endBias` as `cut.ts` does.

The rules stay pure: the vise and grindstone rules decide when a stroke lands, with what bite, from the hardness and rhythm facts the controller gives them. The controllers call `forge/bench.ts` and turn its result into effects, as the anvil controller does with `planCut`.

### Rhythm models (`src/game/stroke.ts`, `src/game/treadle.ts`)

- **Stroke.** `travel01` rises at 1.6 strokes/s while LMB is held and falls at 2.5/s when released. Material is removed in proportion to the forward travel delivered, and only on the push. Holding at the end of the stroke delivers nothing.
- **Treadle.** Like `game/bellows.ts`: the pedal goes down while Space is held and up when released. Each down-stroke adds speed (`0.32` per full stroke). The wheel runs down with a 5 s time constant, and faster under load. A steady press-release about once a second keeps it near 0.8.

### Friction heat

Pressing at the wheel converts power `μ · N · v` into heat: μ = 0.5, N = 25 N (60 N bearing down), v = 3 m/s × wheel speed. 70 % goes into the steel, spread over the stations under the band by overlap. A wet wheel passes on 12 %. The grindstone rule accumulates it and the controller sends a `friction` effect every 0.1 s, which the applier forwards to the worker's `friction` command. The worker puts it in the surface shell (base commit), so a thin edge, with little mass per station, heats far faster than the spine.

## Finish: stored, remapped, rendered

- `SurfaceState.finish` (N × R, one level per station and outgoing outline edge) is already in the store and the save. `remove` remaps it through `source` and `slots`, and a new face starts at `forged` (M0's rule, kept).
- **New effect `surface`** (reserved name): `{ type: 'surface'; finish: Uint8Array }` replaces the per-edge finish. A bench stroke emits `remove` then `surface`, where the controller sets the tool's finish on every edge the stroke created (the `FRESH_FACET` slots) and leaves the rest as remapped. The store gains `setFinish(finish)` and a `'surface'` change.
- **Heat takes the finish back.** A station whose surface passes 900 K (about 630 °C, well above any temper) scales over: any edge above `forged` drops to `forged`. A pure rule (`game/finish.ts`) returns the new array only when something changes; the engine applies it as a `surface` effect after the snapshot. Tempering heats never reach it, so the polish M5 needs for temper colours survives tempering.
- **Rendering.** `BilletView.setFinish(finish)` (reserved) writes a per-vertex `aFinish` from the station and face of each side vertex. For that, `BilletMeshBuffers` gains `vertexEdge` (the outline edge each side vertex belongs to, 255 on the end caps), filled once by `createMeshBuffers` like `vertexStation`. The shader:
  - `scale`, `forged`: today's look, driven by the sim's `scale01`. Scale is dark and matte; forged is dark grey.
  - Filed, ground and polished come from one table, `FINISH_LOOK` in `render/finishLook.ts`. The shader is generated from it (`evLadder`), so the test and the shader cannot drift apart. The smithy is dim and warm, and steel that is mostly metallic reflects that dark room and reads black. So filed and ground keep a large diffuse part, and the room's reflected light is boosted on ground and polished faces only (`envBoost`, injected after three's `lights_fragment_maps`):

    | Finish | Albedo | Roughness | Metalness | Env boost | Marks |
    | --- | --- | --- | --- | --- | --- |
    | forged (cut satin) | 0.36 | 0.42 | 0.64 | 1 | — |
    | filed | 0.24 | 0.55 | 0.25 | 1 | coarse marks along the stroke |
    | ground | 0.50 | 0.30 | 0.40 | 2 | fine scratches across the bar |
    | polished | 0.85 | 0.06 | 0.95 | 4.5 | barely any |

  - At the vise's focus view (`vise-5-drilled.png`) the top faces measure about 20 (scale), 88 (filed), 125 (ground) and 128 (polished) in screen luminance, 0 to 255. Polished stands apart from ground by its clean, whiter reflection more than by brightness: a mirror in a dim room shows the dim room.
  - `tests/render.finish.test.ts` checks that every step of the ladder shades at least 25 % brighter than the one below under three light mixes, that roughness falls from filed to polished, and that the shader contains the table's values. The vise e2e screenshots each finish side by side.
  - End caps keep `aFresh` (a trimmed end shows bare metal).
  - It exposes a `vFinish` varying, so the track that merges second can show temper colours only on filed, ground or polished metal (docs/11).
  - `billetRig` calls `setFinish` on `'shape'`, `'surface'` and `'replaced'` changes.

## Holes (approved by the lead, with amendments)

Convex outlines cannot hold a hole, so a hole has its own representation beside the shape on the `Workpiece` contract (`contracts/workpiece.ts`):

```ts
export const MAX_HOLES = 8;

/** M6: a hole drilled across the piece. Convex outlines cannot hold one, so it lives beside the shape. */
export interface Hole {
  /** The station holding the hole's centre, and where in that slab: 0 at its tang side, 1 at its tip side. */
  station: number;
  along01: number;
  /** Drilling direction in the section plane (u, v), from the entry face inward, in [0, 2π). */
  axisRad: number;
  /** Offset of the axis from the station's centre, perpendicular to the axis in the section plane (m). */
  acrossM: number;
  diameterM: number;
  /** Depth drilled so far (m). Through once it reaches the section's extent along the axis. */
  depthM: number;
}

export interface Workpiece {
  // ...
  /** Holes, tang first. Optional so version 1 saves still load. */
  holes?: Hole[];
}
```

The rules live in `game/holes.ts`:

- **Following the material.** A blow changes `ds` and never the station count, so station plus fraction follows strikes for free. `remove` remaps holes by material position (`remapHoles`), next to `remapFinish` in the store:
  - A trim or a saw cut maps each hole's position through `source` into the new slabs, so a hole in the tang stays within 0.1 mm of where it was when the tip is cut off.
  - A slab cut short loses metal on the tang side when it is the first of several kept slabs, otherwise on the tip side; the hole keeps its distance into the metal that remains.
  - A hole is dropped when the metal at its centre is gone, when a cut or a ground face passes through it (its circle no longer lies inside the bar), or when grinding leaves it with no depth. Grinding the entry face makes a blind hole shallower by the same amount.
  - **Depth follows the chord.** The hole's size stays as drilled, but its depth and whether it is through follow the metal along its axis. A through hole stays through and takes the new chord, whether the bar was filed on the exit face, thinned by a hot blow or upset by an edge blow. A blind hole keeps its depth, clamped to the chord. `remapHoles` does this after a removal, and `store.strike` does it after a blow: it records which holes were through before `applyStrike`, then calls `holesAfterStrike`. `holeView` clamps again, so a view never draws a bore longer than the metal.
  - Holes stay sorted tang first (by station, then `along01`) after a drill, a remap or `setHoles`.
  - Bench removal recentres each section (`preservePosition`). The store compensates: `acrossM −= Δoffset · n̂`, so filing one face never moves a hole (within 1e-6 m).
- **Drilling** (`planDrill`). The brace advances `DRILL_M_PER_TURN` = 0.4 mm per full push, scaled by the stroke rhythm, and bites only below 45 HRC, like a file. The drill direction is the turned piece's up face, inward.
  - A hole needs a wall of `HOLE_WALL_M` = 1.5 mm to the outline and to either bar end, checked on every station it spans.
  - At most `MAX_HOLES` holes. The drill, `parseHoles` and the shader share that constant.
  - Drilling where a hole already is, along its axis, deepens it until it is through; from the opposite face it is refused. A new hole must keep `HOLE_WALL_M` from every other hole along the bar, whatever their axes.
  - The depth to come through, and the entry the shader draws, use the chord of the outline along the hole's own axis line, so a hole in a bevel or a wedge comes through where the metal does.
- **Heat and mass.** A 5 mm hole removes under 1 % of a station's mass, so the sim ignores it. A hot blow leaves the hole round: it keeps its station and fraction, and its diameter does not change. M2's die squeeze can ovalise it later.
- **Rendering.** `BilletView.setHoles(HoleView[])` (billet-local mesh space, computed by `holeView` from the shape). The billet shader discards fragments inside up to `MAX_HOLES` hole cylinders, and a back-faced tube per hole draws the bore. `HoleView.through` picks the bore: a through hole gets an open tube, and a blind hole gets a tube with a floor at its depth, so it does not look see-through. The brace bit is drawn at the bottom of the hole it is drilling (`holeTip`), or at the planned entry before the first turn.
- **Saves.** `holes` rides in the piece with no version bump. `parseHoles` in `game/holes.ts` validates it and normalises `axisRad`; `parseSave` calls it once. Each hole needs finite fields, `station` in range, `along01` in [0, 1], and `diameterM` above 0 and at most 5 cm. A list longer than `MAX_HOLES` is rejected. M5 owns `save.ts` and is moving to v2; whichever track merges second keeps `holes` and `LOCATIONS` through the migration.
- **M7** reads `holes` to check pin and tang-hole positions against the handle scales.

## Contract changes (all additive)

| File | Change | Area |
| --- | --- | --- |
| `contracts/station.ts` | `StationId` += `vise`, `grindstone`. `StationEffect` += `surface` (reserved), `friction` (`{ heatJ: Float32Array }`, forwarded to the sim) and `holes` (`{ holes: Hole[] }`, to the store) | reserved names; `friction` and `holes` effects are M6's |
| `contracts/workpiece.ts` | `PieceLocation` += `vise`, `grindstone` | reserved |
| `contracts/presentation.ts` | `BenchSound` | tool audio (M6) |
| `contracts/world.ts` | `InteractableId` += `vise`, `grindstone`. `BilletAnchorId` += `vise`, `grindstone`. `BilletView.setFinish`, `BilletView.setHoles(HoleView[])` and `HoleView`. `BenchTool`, `BenchProps` and `SmithyWorld.bench` (vise jaws, tools, grindstone wheel and trough, focus cameras) | reserved names; `SmithyWorld.bench` is M6's props |
| `contracts/billet.ts` | `BilletMeshBuffers.vertexEdge` | finish rendering (M6) |
| `contracts/presentation.ts` | `AudioApi.setBench(...)`, a continuous tool sound per frame | tool audio (M6) |
| `contracts/workpiece.ts` | `MAX_HOLES`, `Hole`, `Workpiece.holes?` | approved by the lead (Holes, above) |
| `contracts/world.ts` | `HoleView.through` (open or floored bore) | review fix (M6) |
| `contracts/billet.ts` | `BilletShape.trimmedTang?` (the tang end was sawn: its cap shows fresh metal) | review fix (M6) |

Track-internal interfaces that changed with the review fixes (not in `contracts/`): `Abrasion.edgeDir?` and `workedEdge` in `forge/bench.ts`; `GrindState.spanFromM`/`spanToM` in `game/stations/grindstone.ts`; `GrindstoneController` (`StationController` plus `idle(dtS)`) in `core/stations/grindstone.ts`. `core/stations/station.ts` is unchanged.

`InteractableId` `bench` stays reserved and unused in M6; M7's handle work is the natural owner.

### Shared files (small additive edits)

- `game/session.ts`: place prompts for the vise and grindstone, and "in station focus, `E` takes the piece" for both. A `FOCUS_STATION` map from location to station, which the roam rule uses instead of `location === 'anvil'`.
- `game/save.ts`: `LOCATIONS` lists `vise` and `grindstone` (forced by the type), and `validPiece` calls `parseHoles` once. The save version does not change.
- `core/engine.ts`: register the two stations; start in the station of a saved location; pass the active station's focus camera to the camera rig; apply the heat-scaling rule; wire `setBench` audio.
- `core/cameraRig.ts`: `update` takes the focus pose. It adopts a new one only while focused, so gliding out starts from the right place.
- `core/stations/effects.ts`: apply `surface`, `friction` and `holes`.
- `core/billetRig.ts`: a new `mount(position, quaternion, rollRad)` that places the bar at a pose the bench controllers compute; `setFinish` and `setHoles` on store changes. `place` is untouched (M1 owns the bar pose).
- `core/workpiece.ts`: `setFinish`, `setHoles`, and `remove` remaps holes.
- `core/readouts.ts`: new keys only (`station`, the vise and grindstone debug state, finish counts, per-station surface temperatures).
- `world/index.ts`: register the bench props, colliders, proxies and anchors. `world/props.ts`: remove the decorative leg-vise post that the real vise replaces.

## Props and placement (`src/world/bench.ts`)

From the `STATIONS` table in docs/09's HTML companion:

- **Workbench and leg vise:** the bench already stands at x ∈ [2.5, 3.0], z ∈ [−1.05, 0.55]. The vise goes at its front edge, at the end nearest the anvil (z ≈ −0.8): a leg to the floor, a wooden rear jaw and an iron-faced front jaw, a screw with a tommy bar, and jaws at 0.95 m. The bar is clamped parallel to the bench edge. Tools lie on the bench beside it: hacksaw, two files, brace drill, a coarse and a fine stone, and a leather strop. When held, each tool is posed at the work point by the controller.
- **Treadle grindstone:** under the window, x ∈ [−2.9, −2.3], z ∈ [0.4, 1.15]. A 0.6 m sandstone wheel, 6 cm wide, on an axle along z at 0.75 m, in an oak frame, with a treadle, a crank and pitman, and a trough under the wheel whose water level shows. The wheel spins with the treadle speed. The smith stands on the room side and presses the piece to the top front of the rim.
- Each prop publishes a billet anchor, an interactable proxy, a focus camera and a collider. Only the colliders around these props change. The vise sits inside the existing workbench collider; the grindstone adds one. Static parts are batched by material: the vise, the grindstone frame, axle and hub, and the tool rack, where the six resting tools are merged per material and a held tool's range is collapsed while it is in the hands. Only the held tool, the wheel, the crank, the treadle, the pitman and the trough water move. Only the wheel and the vise's oak jaw and leg cast shadows. At rest the props are 11 visible meshes with 2 shadow casters. The loop e2e frame counts 76 draw calls against base's 72, so the props add 4.

## Tests

- `tests/bench.test.ts` (forge): file and wheel strokes converge to the predicted plane, and the facet lies on it; the removed volume matches; hardness stops the file at 45 and the saw at 50; the edge-width limit holds per tool; `sever` keeps either end with exact volume bookkeeping and a correct `source`; slots mark the new facet as `FRESH_FACET` and leave `cutEdges` alone.
- `tests/bench-stations.test.ts` (rules): the vise rule's tool choice, sliding, turning and tilting; a stroke only applies on the push; the work point stays out of the jaws; skating gives a remark and no removal; the saw severs once the kerf is through and keeps the clamped part; the grindstone's treadle rhythm, pressure, wet and dry heat, and trough. `stroke.ts` and `treadle.ts` directly.
- `tests/bench-store.test.ts`: `setFinish` and `setHoles` in the store; `surface`, `holes` and `friction` effects reach the store and the sim; `passEffects`; `heatPerStation`; the save accepts the new locations. The heat-scaling rule leaving tempering heats alone is in `bench-stations.test.ts`.
- `tests/grind-heat.test.ts`: the grindstone rule's heat, through `heatPerStation` into the sim, warms only the band under the wheel; a wet wheel much less.
- `tests/holes.test.ts`: drilling, walls, `MAX_HOLES`, remapping through trims, saw cuts and bench removal (a filed face leaves the hole within 1e-6 m), `holeView`, and `parseHoles`.
- `tests/render.world.test.ts` additions: the bench props register anchors, proxies and colliders; `setFinish` maps finish to vertices through `vertexEdge`.
- `e2e/m6-bench.spec.ts` on port 5206, from a fresh page (no `R` or RMB at the anvil): take stock to the vise; file a bevel and see volume fall and filed faces appear; saw through and see the bar get shorter; stone it; then take it to the grindstone, pedal, grind dry and see the band heat while the tang stays cool, and fill the trough and see the heating slow.

## Delegation

| Work | Who |
| --- | --- |
| Stroke and removal model (`forge/bench.ts`), store and finish integration, station rules and controllers, effects, contracts, engine wiring | Lead of this track (me) |
| Props: vise, tools, grindstone, trough (`world/bench.ts`) | Sonnet agent, against `SmithyWorld.bench` |
| Tool audio (`audio/bench.ts`, `setBench`) | Sonnet agent |
| Finish shader (`render/billetView.ts`, `setFinish`) | Sonnet agent, against `vertexEdge` |
| Test matrices beyond the core ones | Sonnet agent, after the rules land |

Agents work in this worktree on disjoint files and do not commit. I review their diffs and run the gate.
