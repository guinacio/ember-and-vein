# Replay fixes, strike v2 and material failure

Status: approved on 2026-12-13, against `main` at `4411a7d`; see [Decisions](#decisions). Part 1 implemented on 2026-12-14, with the [replay round 3](#replay-round-3-and-its-follow-ups) follow-ups; Part 2 phases A to C implemented, D to F were proposals. Parent plan: [End-to-end smithing plan](./09_end_to_end_smithing_plan.md). Follows the [playtest fixes](./15_playtest_fixes_plan.md). The full strike design is in [17 · Strike v2 design](./17_strike_v2_design.md). Visual companion: [16_replay_fixes_and_strike_v2_plan.html](./16_replay_fixes_and_strike_v2_plan.html).

> This is the replay record. See [the working forge](04_metallurgy_and_smithing_system.md#8-the-forge) for the later Journey implementation of bends, eyes and parting.

## What the replay found

The same five agent players replayed their goals on `main` after #10 and #11, with the same harness: headless Chromium on the GPU at about 60 fps, fake pointer lock, and real-time play.

| | Round 1 (before #10) | Round 2 (`4411a7d`) |
| --- | --- | --- |
| Goals reached | 0 of 5 | 0 of 5 |
| Best guide fit | Knife 20 %, Spatula 20 %, Short sword 17 % | Knife 37 %, Spatula 30 %, Short sword 7 % (only the tip was worked) |
| Fun | 3 of 5, all five players | 3 of 5, all five players |
| A full harden, temper and grind | none | the chisel: edge 63 HRC, tempered to purple (57 HRC), ground wet, temper kept |

**What worked.**
- The guide band and the advice line were praised by name ("genuinely instructive").
- The grindstone readout was called clear.
- Holes could be drilled through.
- The round-1 harness confusions were gone.

**What still stopped every piece.** Four investigations checked each claim against the code and reproduced it in scripted tests. The full reports stay outside the repo; the findings are below.

| Where players stalled | Players | Cause, verified |
| --- | --- | --- |
| The middle of the bar reads "lifted", and no tilt lays it down | 2 | A blow on edge spreads the end past both faces, and no blow moves the underside (`forge/strike.ts`). So the end ends below the bar's line. The rigid bar rests on that end, and every aim more than 4 cm away is `lifted`, which takes no energy. The hint says to lower the tongs, but the right mouse button only tilts. Lowering them pivots the bar on the face's corner and lifts the aim 22, 31, 40 and 49 mm, exactly as the player logged, and no tilt within reach lays the middle down. Turning the bar over (`Q Q`), sliding it with `D`, or taking the other end with `G` lays it down. |
| A chisel tip curls up while struck flat | 1 | Each blow on edge adds a bulb on both faces; flat blows thin the hung part from the top; `Q Q` turns the thinner side into hang (11.7, 14.6, 16.9, 18.8, 20.3 mm). Six blows that dress the end bring it back. |
| A hint stays up after a blow lands | 2 | Remarks only time out (up to 7.5 s); nothing clears the "unsupported" remark when a blow lands or the location changes. |
| Oil "barely hardens" high-carbon steel | 1 | Mostly the player: the unforged 24 mm end was read, and the thin blade had cooled below critical heat before the quench (replayed: 32–35 HRC, against 61–62 when quenched promptly). Also real: the oil's vapour blanket lasts down to 870 K, at the C-curve nose, so a 6 mm section reaches only 57.8 HRC. Nothing tells the player why a quench came out soft. |
| The middle of a long bar never heats | 1 | The wheel only draws the bar back from its deepest rest. The player scrolled the wrong way to the limit (3 cm left in the coals), and the draw carried over to every reheat. At full depth the sword's middle hardens in 22.6 s. Nothing shows the direction or how much bar is in the fire. |
| Burning: unreachable on mild steel, too easy on high-carbon | 2 | The steady bed (1530 K) sits below mild steel's burn point (1616 K) and above high-carbon's (1484 K). So a steady rhythm burns a high-carbon blade in 21 s, and nothing warns first; grain reaches its maximum silently. |
| "Workable" at 686 °C on high-carbon steel | 1 | The label and the cold-blow flag use 850 / 925 K for every steel. |
| Forging drags: about 1 % fit a blow | 5 | Metal per blow is not too low: the game forges about ten times faster per blow than a real smith. The drag has three causes: blows that undo each other, guides that stop short of their best fit (Knife 66 %, Spatula 75 %), and a strain cap that ignores heat above 1400 K. |
| A bar cannot be widened | 1 | On the face both hammers lengthen at least as much as they widen (Spatula best 42 %). The horn spreads (F7), but no one found it. |
| The peen at one spot never breaks the bar | (the user) | It reaches the 3 mm floor in 9 blows, and every blow after the 15th does nothing. High-carbon steel cracks later than mild, because carbon is not in the crack law, and cracks have no consequence. |
| Small things | 3 | <ul><li>A quench auto-finishes a chisel with a knife grip.</li><li>Keys pressed just after `G` are lost: the cut check runs before the regrip.</li><li>`Space` does not press the pause-menu buttons.</li><li>Scrapping a piece drops its guide.</li><li>"WASD slide" does not say which way.</li><li>The title card lists no vise, grindstone, oil, plate or magnet keys.</li><li>The hearth shows no heat.</li></ul> |

Harness artefacts, not game bugs:
- "the hearth wheel does nothing": the bar was too short and gripped too high to draw back;
- the stale "lay it on the anvil" prompt;
- an aim that "runs off the bar".

## Part 1 · Replay fixes (no forge change)

Small, independent fixes in three groups. They ship as one PR before any strike work.

### 1a. The bar off the anvil

| | Change | Size |
| --- | --- | --- |
| A1 | **Name the prop and a way out that works.** On a `lifted` blow, and on a `hung` blow hovering past `SUPPORT.reachFullM`, find the rest that holds the bar up. Then test the ways out with `solveContact`, in order of effort, and name the first that puts the aim on the anvil: level (only when the tong end is up), `Q Q`, `D` to full reach, `G`, and otherwise "dress the end: strike it flat, turn it over, strike it again". A pure helper beside `strikeSupport` in `game/contact.ts` costs at most four extra solves, and only on a dead blow. The caption reads "Lifted 4 mm: the end holds it up". | S–M |
| A2 | **Clear the stale remark.** `core/stations/effects.ts` remembers the key on screen. It clears the `unsupported` remark when a blow lands and says nothing of its own, and it clears any keyed remark on `move`. | S |

Left out:
- "The hand yields" bends the bar to the prop instead of removing it, and reverses an S1 decision.
- The structural fix is the lower die in phase D, where the anvil flattens a bump from below, together with the yaw in phase F.
- Stopping the set-down below the line at a tongs-down tilt (up to 1.2 mm) is small, but it moves an S1 threshold. It waits for phase D.

### 1b. Heat and heat treatment

| | Change | Size |
| --- | --- | --- |
| O1 | **Recalibrate the oil.** In `sim/tuning.ts` `OIL`, set `vapourK` 870 → 1000, `hBoiling` 2800 → 2300 and `hConvective` 350 → 450. A 3.6 mm blade reaches at least 62 HRC, a 6 mm one 59.1 (real 1084 at ¼" in a medium-fast oil: about 60–62), and 24 mm stock 44.2. The stock test is re-pinned to "< 47 HRC and at least 12 HRC below the blade". All 890 unit tests pass with these values. The e2e oil checks are part of the gate. | S |
| Q1 | **Say why a quench came out soft.** The core remembers the free span's austenite and the thinnest section's heat on entry to the tub or the oil pot. A pure `game/quench.ts` rule then says one of three things: "Part of the blade had cooled below critical heat before it went in"; "The thick end is still above the hardening point — leave it in"; or "Hard: about N HRC at the edge". The oil pot and tub prompts show the hottest station's heat. | M |
| H1 | **Make the hearth readable.** The prompt names the wheel's direction and the length in the fire ("21 cm in the fire"). The wheel says when it is at its limit, and the hint shows only when the bar can move. The draw resets on each bury. The magnet's "heat the rest" adds "push it deeper in the coals" when the bar is drawn back. A heat strip and a colour name at the hearth ("orange · tip 1010 °C · middle 640 °C") need no `Shift`, through a new `Hud.setHeat`. | M |
| B1 | **Warn before burning.** "Too hot to forge well — the grain is coarsening" past grain 2. "A few bright sparks fly — pull it out" within 30 K of the burn point. | S |
| B2 | **Burn point `1640 − 100·C`.** Mild steel goes from 1616 to 1620 K, and high-carbon from 1484 to 1560 K. A steady rhythm no longer burns either steel; hard pumping (1.3 strokes a second) burns both, high-carbon first. All 890 unit tests pass. | S |
| M1 | **README:** mild steel lets go of the magnet near 770 °C. High-carbon lets go when it turns to austenite (about 730–750 °C) and grabs again as it cools, so quench before it does. | S |

Not now: a finite hot zone over the tuyère (H2). `Placement` already supports it, but the bar can heat its middle today once the hearth is readable.

### 1c. Small game bugs and the controls

| | Change | Size |
| --- | --- | --- |
| U1 | Auto-finish after a quench finishes the piece **without** the grip; the remark says "H adds a grip". `F` keeps today's grip. | S |
| U2 | Resolve a pending `G` tap before the cut check in `stepAnvil`, so `G` then `C` works. | S |
| U3 | `core/input.ts` cancels `Space` and `Backspace` only while the game is active, so the pause-menu buttons work with the keyboard. | S |
| U4 | Scrapping a piece keeps its guide. | S |
| U5 | The anvil prompt says "A / D slide along · W / S push across". A keyed remark says when `A` or `D` has slid the aim off every support: "The bar is sliding off the face — D brings it back". | S |
| U6 | The title card gains the missing rows and two new groups, "At the vise" and "At the grindstone". A test ties its keys to the README's controls tables, so the two cannot drift. | S–M |

The harness gets two fixes, outside the repo: hide a faded prompt, and wait one frame between key taps.

### Replay round 3 and its follow-ups

Four Sonnet players replayed Part 1 on 2026-12-14; the sword player's report failed to parse. Each rated it 3/5, and none finished the piece they set out to make. They praised the heat strip, the magnet, the oil and water quench ("still hardening, leave it in"; a knife at 60 HRC in oil, a chisel at 65 HRC in water) and the guide's advice. Nobody raised the bar off the anvil or the heat treatment again. The follow-ups fixed what Part 1 left:

| | Found | Fix |
| --- | --- | --- |
| R1 | The quench's verdict was missed: the knife was lifted before it, and the chisel's was not kept. | A piece lifted before its verdict is watched in hand and says it when it settles. The result line under a finished piece gives its settled hardness. |
| R2 | "Still hardening" at 90 °C. | The verdict waits until less than 1 HRC of hardening is still to come, projected by the sim's own martensite law, not for the rise to slow. |
| R3 | Prompts stayed after a Backspace reset; P did nothing away from the anvil, and cycled blind. | A faded prompt empties itself; the scrap's ask replaces the station's hints; P answers away from the anvil and names the next guide. |
| R4 | After `Q Q` the advice said to slide the bar, not that it stood on its edge; a `Q` during the downswing was lost; which face was up was unclear. | A way out that lays an on-edge bar flat; `Q` and `X` wait for the blow to land; the strip's title says "bar flat" or "bar on edge", and the advice uses the same words. |
| R5 | The anvil strip kept the tip on the right after `G`. | The strip is drawn mirrored when the tip is held, with a notch at the tip. |

Checked and not a bug: Realistic pace heats 3–4× slower than Workshop (2.8× with the fire just lit, 4.1× from a settled one), and burning builds damage that crumbles under the hammer with Real damage on. The explorer read cracks, not burn. An adversarial review of the follow-ups confirmed nine more defects, all fixed with regression tests.

Left for later: the grindstone does nothing and says nothing in the wrong quarter-turn or at a slow treadle; the saw and drill are slow and their progress cannot be seen; temper colours run fast; the plate's "scaled over" can disagree with the bar.

## Part 2 · Strike v2: M2 with fluidity and breaking

[docs/17](./17_strike_v2_design.md) holds the design, its measurements and its sources. The shape is one strike model: a blow is a squeeze between an upper die (the hammer, with a shape, a yaw, a tilt and an aim across the bar) and a lower die (what the bar rests on). Each station is clipped by both. The displaced metal goes into width and length by one rule: it flows toward the nearest free surface, so the shape of the contact patch decides. Six phases ship separately.

| Phase | What the player gets | Size | Needs |
| --- | --- | --- | --- |
| **A. Fluidity** | Hot steel moves more than cool steel, and a good heat pays: the strain cap that ignored heat above 1400 K goes. A thin section resists (the friction hill), so the last millimetres are slow instead of ending at a wall. Carbon steepens the curve: high-carbon steel is soft at a yellow heat and stiffens fast. The anvil label, the cold-blow flag and the advice use a **steel-aware working floor**: high-carbon goes "Too cold" sooner than mild steel. | S, about 250 lines | — |
| **B. Widening** | `R` cycles face, peen across (draws) and peen along the bar (widens). The peen along reaches the Spatula's 64 mm width at 6.4 mm thick, against 43 mm on the face. The section view draws the footprint, and the advice names the technique: "34 mm too narrow here: R, the peen along the bar, spreads it". The dead end "no blow gives both back" gains a way out. | S–M, about 400 lines | A |
| **C. Damage and breaking** | The bar can break. One damage number per station (the existing `crack`) adds up strain × tension ÷ ductility, a Cockcroft–Latham sum. Ductility falls below the steel's working floor, after burning, with coarse grain and in hardened steel. Thin edges spread wide crack first. Under a narrow die (the peen, an edge) a web driven under 1.2 mm **parts**: the held side stays in the tongs, and the rest falls as a glowing offcut. Damage 0.3 shows hairline cracks; 0.7 says "the crack is opening". A cracked bar rings dead, and a break snaps and clatters. The 3 mm floor is replaced by the friction hill, the parting rule and a 0.5 mm numerical floor. | M, about 700 lines | A, B |
| **D. Die squeeze** | Angled blows forge a bevel or a wedge. Raising the tongs forges a taper. A half-face blow works across the bar. A rigid die meets the high spot first, and the anvil flattens a bump from below, which removes the cause of the stuck bar in 1a. | L, about 1,200 lines | B, C |
| **E. Spine resampling** (F8, moved out of M3) | The 25 mm station cap goes, so a taper can be drawn to a point. Stations are re-cut along the bar after a blow, and guides are read by volume fraction. | L, about 800 lines | D |
| **F. Yaw** | The bar swings across the anvil: drawing across the horn and over the edges. | M–L, about 600 lines | D |

How phase C behaves in the prototype, at 90 J and a blow a second, with the real thermal model:

| Steel | Start | Die | Result |
| --- | --- | --- | --- |
| Mild | 1450 K | Peen across | parts at blow 10, driven through at 1.08 mm |
| Mild | 1250 K | Peen across | parts at blow 17 |
| High-carbon | 1250 K | Peen across | parts at blow 14 |
| Mild | 1250 K | Face | no break in 80 blows: it flattens into a sheet |
| High-carbon | 1250 K | Face | fractures at blow 52, after it has gone black (672 K) |

**Pace target:** a blade blank in about 100 blows and 5 to 6 heats for a player who follows the advice. That keeps the game about ten times faster per blow than a real smith. The prototype's greedy smith, with the three dies, reaches 75 % Knife fit in 14 to 40 blows, and the best reachable fit rises to 81–86 %.

## Decisions

Decided by the user on 2026-12-13: **take all of it**, the replay fixes and M2, plus material flow and breaking. Then, on the four questions this plan raised:

1. **Breaking and Real damage: split.**
   - Always on: driving a tool through the bar parts it (that is cutting, and M4 builds on it), and the marks, warnings and sound.
   - With Real damage on: fracture when damage reaches 1. With it off, damage stops at 1 and only shows.
   - Rejected: breaking for everyone whatever the setting, and breaking only with Real damage.
2. **Order: Part 1, then A, B and C, then D, E and F**, each its own PR, with a replay after Part 1 and after C.
   - Rejected: breaking (A–C) before the replay fixes, and stopping after A–C to replan D–F.
3. **High-carbon working floor: Ac1, 1000 K (727 °C)**, with the cooling band up to 1075 K. A high-carbon blade then gets about 55 % of the forging time a mild one gets from the same heat: 12.7 s against 22.9 s.
   - Rejected: 1060 K (about 40 %) and the ABS rule for 1084 (no forging below 815 °C, 1088 K).
   - The damage law in phase C ramps ductility down over the 150 K below the same floor, so one function `forgeFloorK(C)` serves the label, the cold-blow flag and the damage. The design prototyped a 1048 K floor; phase C re-measures its breaking table on 1000 K.
4. **Auto-finish after a quench: finish without the grip.** The remark says "H adds a grip"; `F` keeps today's grip.

Defaults this plan takes (not asked; any can be revisited):

| Question | Default | Why |
| --- | --- | --- |
| Real damage on by default? | No | The warnings ship first; decide after a playtest |
| The offcut | Falls as a prop; cannot be picked up until M8 brings more than one piece | One workpiece in the store and the save |
| Which side is kept | The side in the tongs | What trim and the saw do |
| Turning the peen | `R` cycles face, peen across, peen along | One key, no new control |
| Hammer angle for a taper | Mirrors the tongs' tilt | A manual control can come later |
| F8 out of M3 | Yes, as phase E | It needs no curved centreline, and M3 gets simpler |
| Save version 3 in phase C | Yes: `crack ← 0.3 × crack` | Old cracks (up to 0.89) would part at the next blow under the new law |
| Outline points | Stay at 16 | 24 means a save migration; only if phase D's measurement fails |
| Strike time budget | 1 ms a blow, allocation-free clip | The prototype's squeeze, scaled to a full blow, comes to about 0.8 ms; a blow lands at most every 0.3 s |
| Hearth draw | Resets on each bury | One wrong scroll cost the sword player three heats |
| Fix C (no set-down below the line) | Waits for phase D | It moves an S1 threshold |

## Contract changes

All are additive unless marked. The lead freezes each phase's contracts before its agents start.

| Contract | Change | Phase |
| --- | --- | --- |
| `contracts/constants.ts` | `burnPointK` body becomes `1640 − 100·C` (same signature) | 1b |
| `contracts/presentation.ts` | `HeatReadout` (a strip in K per station and a label) and `Hud.setHeat(data \| null)` | 1b |
| `contracts/constants.ts` | `forgeFloorK(carbonPct)` and `coolingBandK(carbonPct)`, shared by the label, the cold-blow flag and the damage law; `TEMP_K.plasticFloor` stays as the mild value | A |
| `contracts/billet.ts` | Optional `StrikeInput.die { yawRad, tiltRad, acrossM, pitchRad }`; absent means today's blow | B (yaw), D |
| `contracts/billet.ts` | Optional `BilletMaterialState` crack, burn, grain and martensite; optional `StrikeResult.damage`, `partAt` and `partCause` | C |
| `contracts/sim.ts` | Optional `crackDelta` on the `strike` command; absent means today's worker law | C |
| `contracts/station.ts` | New effect `offcut { lengthM, areaM2, tempK }`, cosmetic and not saved | C |
| `game/save.ts` | **Versioned:** `SAVE_VERSION` 3, which rescales old cracks | C |
| `contracts/billet.ts` | Optional `StrikeResult.slots`, so the finish follows a clipped outline | D |
| `contracts/sim.ts` | New `resample` command | E |
| `contracts/handling.ts` | Optional `BarPose.yawRad` | F |

## Delegation

| Work | Who | Model |
| --- | --- | --- |
| Contracts for each phase, the save migration, the Real damage gate, and arbitration | Lead | Opus |
| 1a, the bar off the anvil | Agent, own worktree | Opus |
| 1b, heat and heat treatment | Agent, own worktree | Opus |
| 1c, small bugs and the controls | Agent, own worktree | Sonnet |
| A and B, fluidity and widening | One agent | Opus |
| C, the forge and sim law | Agent | Opus |
| C, presentation: marks, sound, offcut prop | Agent | Sonnet |
| D, die squeeze | Agent, with an adversarial review before merge | Opus |
| E and F | Planned after D lands | — |

File scopes in Part 1 do not overlap. Each owner also takes the items that live in its files:
- 1a owns `game/contact.ts`, `game/stations/anvil.ts` and `core/stations/effects.ts`. So it also takes U2 (the regrip order in `stepAnvil`) and U5's slide-off remark.
- 1b owns `sim/`, `game/narration.ts`, `game/quench.ts`, `game/heat.ts`, `core/stations/roam.ts`, the hearth's HUD and the README's magnet paragraph. So it also takes U1 (auto-finish lives in `narration.ts`).
- 1c owns `core/input.ts`, `core/workpiece.ts` (`fresh`), the anvil prompt in `game/session.ts`, `ui/logic.ts` and the README's controls tables, including the hearth row.

The lead merges the three branches and resolves the README.

## QA gate

Each PR must pass:
- typecheck;
- the unit suite;
- the production build;
- the Chromium e2e suite, run on an idle machine (timing checks fail under load);
- a regression test for every bug fixed.

Phases C and D also get a multi-agent adversarial review before merge. After Part 1 and after C, the five players replay their goals. They are compared on:
- goals reached;
- fit per blow and blows per heat;
- the widening dead end;
- whether the bar lies on the anvil.

Exit checks for this plan:
- the peen driven into one spot of a hot bar parts it in 8 to 20 blows;
- the peen along the bar widens a Spatula blank to the guide's width;
- a high-carbon blade quenched promptly in oil reaches at least 60 HRC;
- no player is stuck with the bar off the anvil;
- at least one replay player finishes their piece.
