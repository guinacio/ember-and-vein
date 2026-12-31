# Playtest fixes · readability, forging feel, straightening

Status: shipped in #10 on 2026-12-13, together with the integration fixes for M1, M5 and M6; the adversarial review's confirmed findings are fixed in #11 (see [Review notes](#review-notes)). Parent plan: [End-to-end smithing plan](./09_end_to_end_smithing_plan.md). Visual companion: [15_playtest_fixes_plan.html](./15_playtest_fixes_plan.html). The observations below belong to that playtest. For the current guide and hammer behaviour, see [Reading the work](players-guide.md#reading-the-work).

## What the playtest found

Five automated players (Sonnet agents driving the real game through a headless browser on the GPU) spent about 18 minutes each: a bladesmith on the Knife guide, a gamer on the Short sword guide, a first-timer on the Spatula guide without the manual, a hobbyist making a cold chisel freehand, and a QA prober. None finished a piece; every one rated it 3 of 5. They liked the smithy, the fire, the magnet, the oil flare and the steam, and saving survived a reload mid-heat.

Each claim below was checked against the code, a measurement or a screenshot before it was kept. Claims that turned out to be harness artefacts (fast travel then `E` acting on the old station, a faded remark read as text, "the bar is invisible in the vise") are not listed.

| Where players stalled | Players | Cause, verified |
| --- | --- | --- |
| Edge stays "1.00 mm blunt" while stoning or grinding | 3 | `edgeWidth` takes the narrowest chord over all directions; any square corner reads 1.000 mm until the bevels meet (measured: 400 strokes, a 12 mm facet, readout unchanged). |
| Grinding the middle of the bar instead of the tip | 1 | The grindstone strip is drawn tang-left while the camera shows the tip on the left, so the marker moves against the mouse. The strip also blinks off whenever a stroke removes metal, because every `remove` nulls the snapshot until the worker answers. |
| No temper colours | 3 | Colours show only on bright metal (realistic), the plate has no HUD at all, and the README's station order put every piece on the plate under scale (fixed in the README in `e15afa8`). |
| The magnet "snaps" on a blade whose tip is ready | 1 | `freeEndPull` averages the free 30 % of the bar: a 50 cm bar with a 5 cm hot tip reads 0.67. |
| "Workable" at 620-650 °C, then a dead clink | 2 | The label reads the nearest station of the last snapshot; the blow reads the interpolated surface after the wind-up. The metal also stops moving usefully long before 850 K: a blow at 1000 K moves 38 % of one at 1200 K, with no warning. |
| A drilled dimple counts as a hole | 1 | The vise HUD prints `N holes` with no depth. |
| Fit stuck at 17-20 %, no idea where to strike | 4 | The guide is two 2.5 px lines in one projection and the status never says too thick, too wide or turn it. Optimal play reaches 50 % in about 20 blows; the players reached 17-20 % in 30-100. |
| The Knife tip cannot be forged; the bladesmith cut it instead | 1 | No station may grow past 25 mm (4× its 6.25 mm start), so a section cannot lose more than 75 % of its area. The Knife guide's tip needs 4 % of the stock area. Best reachable fit: Spatula 79 %, Paddle 85 %, Knife 68 %, Short sword 95 %. |
| Flat blows made a spatula, not a wedge | 1 | Every face blow sends half the strain into width. A wedge needs strike, quarter turn, strike the edge, which nothing teaches (it works: a 24 mm chisel wedge in 47 blows). |
| A bar curled off the face could not be straightened | 2 | A blow on a lifted station does nothing ("only knocks it down" changes no state). Turning over a tip flattened on one face leaves it 18-21 mm up; no technique gets it down. Bending is M3. |
| Short heats, many pumps | 4 | The anvil takes 78 % of the heat loss (h = 1400 W/m²K over a fixed 80 % of the bar, whatever the pose), and Heating pace does not change it. Players also pulled at about 1232 K, some 200 K below a real working heat, and struck slowly. A reheat is 21-23 pumps in Workshop pace. |

Done already (`e15afa8`): the README teaches the order of heat treatment, the stale "hardening and tempering are outside the build" line is gone, and the anvil's W / S label no longer uses the hearth's "push or draw" wording.

## Part 1 · Readability (approved; no contract change)

Done: merged into `playtest/fixes` as `0218065` (heat: R4, R5, R6) and `1226bc5` (bench: R1, R2, R3, R7, R8).

All of these read state that already exists. Pure rules stay in `src/forge` and `src/game`, controllers in `src/core/stations`, text through the existing `AnvilReadout.stats` and remark effects.

**R1. Bevel readout.** Add to `src/forge/bench.ts`: `flatWidth(section, i, nu, nv)` (the length of outline lying on the tool plane, the bevel facet) and `edgeThickness(section, i, dir)` (the 0.5 mm chord along the single worked direction `workedEdge(roll, tilt)`). The vise and grindstone stats read `bevel 4.0 mm @15° · edge 4.20 mm`, falling continuously from the edge-face thickness to the apex; untilted tools keep today's text. A remark marks the moment the bevels meet. `edgeWidth`, `edgeGrade` and the tools' `minEdgeM` limit stay as they are, so the limit tests hold. The stones' prompt points to the file and the wheel for cutting a bevel.

**R2. Grindstone strip that matches the view.** `benchReadout` gains a `mirror` option for the grindstone: edges, profile, heat and aim reversed, so the marker moves with the mouse and the tip is on the side the camera shows. The stats add the contact position in words: `contact 133 mm from tang · 167 mm to tip`. Confirm the mirror with one screenshot at the wheel.

**R3. Keep the strip up.** The vise and grindstone controllers keep the last snapshot for the readout only (never for the `hasSnapshot` gate that holds strokes), for up to 0.5 s, and drop it on a reset or a sever. The strip stops blinking off on every stroke.

**R4. Temper cue and colour name.** New pure `src/game/temper.ts`: the bright share of the plate window (finish above forged, or fresh cut faces: the inputs `ev_temperGate` uses) and `colourName(oxide01)` from a table pinned by a test to `render`'s `TEMPER_BANDS`. At a warm plate the roam rule says, once per interval, *"The working end is scaled over: no colour will show. Stone or grind a strip bright first."* When bright, the prompt line ends with the colour and the plate heat: `golden straw · plate 240 °C`.

**R5. Magnet at the spot it touches.** The magnet reads the outer 3 cm of the free end (at least three stations). If the tip has let go but the body behind it still pulls, it says *"The tip lets go; further up the magnet still snaps. Heat the rest."* The prop's visual pull follows the tip reading.

**R6. Cooling band.** Export `surfaceAtM` from `src/forge/strike.ts` and use it for the anvil label, so the label and the blow read the same temperature. Between 850 K and 925 K the label reads *"Cooling, strike now"* (composed with the guide status); `Too cold` keeps its text for the e2e. The band is advice: a long pause still ends in a dead clink. A steel-dependent floor would need `sim/damage.ts` and is left out.

**R7. Drill depth.** At the vise with the drill: `5 mm hole · 0.7 / 6.0 mm deep`, the blocked reason when blocked, and `2 holes (1 through)`. A pure `drillReadout` in `src/game/holes.ts`.

**R8. A lamp at the bench.** A warm, always-on point light by the vise and one by the grindstone, in the bench group (a light that switches on and off would recompile shaders). Check frame time and the docs/09 budget, and a screenshot of a scaled bar in the jaws.

Tests: new cases in `tests/bench.test.ts` (facet grows and edge thickness falls stroke by stroke; existing limit tests untouched), the grindstone controller (mirror, contact text, readout kept through a null snapshot, strokes still gated), `tests/m5-game.test.ts` (magnet tip and body readings, temper cue once per interval, colour table pinned to render), the anvil label bands, `drillReadout`, and the bench light count staying constant.

Delegation: two agents in separate worktrees, file scopes disjoint. **Bench** (R1, R2, R3, R7, R8: `forge/bench.ts`, `core/stations/bench.ts`, `vise.ts`, `grindstone.ts`, `game/holes.ts`, `world/bench.ts`). **Heat** (R4, R5, R6: `game/temper.ts`, `game/stations/roam.ts`, `core/stations/roam.ts`, `core/engine.ts`, `core/readouts.ts`, `forge/strike.ts`, `core/stations/anvil.ts`). The lead reviews both diffs, runs the gate and merges them into `playtest/fixes`.

## Part 2 · Forging feel (options; the lead's and Gui's decision)

Not recommended: more metal per blow. At 1200 K the game already moves several times more metal per joule than a real hand hammer, and the stalls measured above are geometric, so a bigger blow does not lift them (efficiency 0.75: each blow +47 %, plateaus unchanged).

| Option | What | Size | Contract |
| --- | --- | --- | --- |
| **F1. Guidance** | A per-station comparison against the guide, shown as a band under the strip (too thick, too wide, done, needs cutting) and one line of advice at the aim: *"6 mm too thick here: strike flat"*, *"9 mm too wide: Q, strike the edge"*, *"the point is cut or ground, not forged"*. Fit with one decimal and the change from the last blow. | M | Additive optional field on `AnvilReadout` |
| **F2. Teach the taper** | First-use remarks and guide hints: work from the tip; strike, Q, strike; knock the width back; `R` for the cross-peen to draw. Delivered through F1's advice line. | S | None |
| **F3. Honest guides** | Score only what a hammer can reach and mark the rest *cut or grind* in the guide, or change the outlines so each is reachable. | S | None |
| **F4. Longer heats** | Anvil contact conductance 1400 → 700 W/m²K: about 1.8× the time above cherry (fresh stock 13.6 → 24.2 s; a 4 mm tip 4.6 → 8.1 s). Unit tests do not pin anvil cooling. | S | None |
| **F5. Fewer pumps** | A slow stroke blows longer and the bed holds its heat between heats (bellows smoothing, bed fall time). Needs measuring first; a hotter idle bed makes burning easier. | S | None |
| F6. Cool only where it touches | Feed the M1 contact span into the anvil placement, so lifting the bar off the face stops the anvil drawing heat. The M2 item, pulled forward. | M | None on the wire; shared engine files |
| F7. Draw over the horn or the heel | A blow over a narrow support becomes a fuller (short footprint, more length). The first slice of M2's dies. | M | `StrikeInput` support field |
| F8. Forge a point | Replace the 25 mm station cap with resampling the spine, so a taper can reach a point. Every per-station consumer (guides, finish, holes, heat) remaps. The M3 change. | L | `BilletShape` semantics |
| F9. Spread with the peen | The peen turned along the bar, to widen without lengthening (Spatula plateau 75 → 86 %). | S | `HammerKind` member |

Recommendation: **F1 + F2 + F3 + F4** now, **F5** after a measurement. Then take **M2 next** on the roadmap with F6 and F7 as its first slice, and F8 with M3; the bladesmith's and the chisel maker's core complaints (no point, no wedge from an angled blow, the horn and the edges do nothing) are the pre-M2 strike, and patching them now would be replaced by M2.

**Decided (Gui, 2026-12-13): F1, F2, F3, F4, F5, and F6 + F7 now as the first slice of M2.** F8 stays with M3. M2 is the next milestone after this PR.

**F7 as built: the support bounds the blow from below.** The M1 pose has no yaw, so the bar always lies along the anvil: it crosses the face's ends, but it lies *along* the horn, never across it. A bar along the horn is fullered lengthwise, so the horn **spreads** the bar (metal moves across a fuller, not along it), the way a straight peen does. That covers F9 without a new hammer. Drawing across the horn waits for a yaw pose. Three rules, all in the forge, all fed by the lower die (`StrikeInput.rest`, below):

- **Footprint clipped by the support.** A station under the hammer that hangs over air, deeper than the blow can reach, takes no strain. A half-face blow over the heel end or the step edge sets a shoulder, as docs/09 M2 asks.
- **Over the horn, spread.** When the aim station rests on the horn, the elongation share drops (face about 0.2, peen about 0.4; tuned by test) and the rest of the strain widens the bar.
- **A bar lying flat on the face strikes exactly as before**: with every station under the footprint touching, the result is bit-identical to a blow without `rest`.

## Part 3 · Straightening (options; needs a contract decision)

| Option | What | Size | Contract |
| --- | --- | --- | --- |
| **S1. Set-down bend** | A blow on a station off the anvil bends the bar down instead of doing nothing. A new `src/forge/bend.ts` finds the plastic hinge (cantilever when the bar rests only toward the tongs; three-point when it rests on both sides), with the plastic moment from the flow stress at that heat and section, and writes the drop to the station offsets along the blow (sections and lengths untouched, volume exact). Energy left once the station lands forges it. Plus the mirror of M1's `overhung` rule (a shallow gap resting toward the free end within 4 cm is carried), and remarks that say what happened: *"The blow sets the tip down onto the face"*, *"Too cold and too stout to bend"*. | M | Additive: optional `StrikeInput.rest`, optional `StrikeResult.setDownM` / `bendJ` |
| S2. Words only | Name the cause and the way out (lower the tongs with right mouse). | S | None |
| S3. Hang toward the tongs only | Only the shallow-gap rule; fixes the quarter-turn case, not the turned-over tip. | S | None |
| S4. Pull M3 forward | Station frames on a curved centreline, true bending. | L | `BilletShape`, save version |

Measured in a scratch prototype of S1 (tang grip, level, flat face): a turned-over 3 mm tip lifted 21 mm drops with the first blow, lies flat after the second, and every blow from the third forges. Hot thin metal drops with about 0.5 J, while 24 mm stock cold resists (plastic moment 1305 N m). M3 replaces only the last step (writing the hinge angle to a station frame instead of an offset ramp); the yield rule, the hinge choice and its tests carry over.

S1 changes three behaviours M1 pinned on purpose (`tests/handling.test.ts`: a deep hollow is lifted, a bar spanning a gap moves no metal, a bar resting only toward the free end is lifted). A single blow can kink a hot thin tip by 0.3-0.4 rad, drawn as a shear; a per-blow cap of about 0.15 rad would hide it at the cost of an extra blow.

Recommendation: **S1**, with the contract change recorded below. Fallback without a contract change: S3 + S2.

**Decided (Gui, 2026-12-13): S1.** The set-down bends only toward a finite gap (onto the anvil). A station over nothing (past an edge, off the horn's tip) stays lifted until M3 bends round an edge. No per-blow angle cap at first; add about 0.15 rad only if the kink looks wrong on screen. The one remaining true "lifted" case (rests only toward the free end, held up by the tongs or the tilt) keeps zero energy. Over the face it says how to lower the tongs (right mouse). Over the step or the horn, where no tilt in reach lays the bar down, it says to slide the bar toward the heel (`D`); the review after this PR found the first wording sent players back and forth there.

**S1 as built (approved by the lead, 2026-12-13).** Two things differ from the sketch above.

- **A carried station is set down only when that is cheap.** M1 already forged a station hovering up to 1 cm with every rest it has within 4 cm (bridged, overhung, and now its mirror, hung): the hammer's face carries it. Such a station is set down only when landing it costs 10 % of the blow or less (`SUPPORT.carriedShare` in `forge/tuning.ts`), all or nothing; otherwise the blow forges it where it hovers, exactly as in M1. A station that is not carried (deeper than 1 cm, or a rest further than 4 cm) is always set down first, as far as the blow's energy goes. The reason is the ordinary hit-and-turn draw, which leaves stout stock a few millimetres proud at every blow. Length gained over 14 heavy blows at 1200 K, a quarter turn between:

  | Rule | Face | Peen |
  | --- | --- | --- |
  | M1 (no set-down) | ×1.130 | ×1.125 |
  | Always set down (the literal rule) | ×1.075, 396 J bent | forges nothing with two quarter turns |
  | As built (10 % share) | ×1.125, 25 J bent | ×1.123 |

  A thin hot tip costs about a joule to land, so the playtest's turned-over tip is still set down by the first blow. `tests/bend.test.ts` pins both sides of the threshold.
- **Carrying ends where forging does.** A station is carried only while it hovers no deeper than twice the thickness it has left to forge (its thickness along the blow less the 3 mm minimum; `SUPPORT.carriedDepth`). Deeper than that the blow could do little to it where it hangs, so it is set down first, whatever that takes. The browser test found why this is needed: a drawn tip turned over came half down with the first blow, then sat arched 8.4 mm up, 5.6 mm thick, between rests 6 mm and 25 mm away. Landing it took about 40 % of a blow, so every blow after was refused and only thinned the tip in the air: the same dead end in another place. With the line at 2 that tip comes down with the second blow, and the quarter-turn draws in the table are unchanged to four figures at 1000, 1200 and 1300 K over 14 and 40 blows. Draws with a half turn between blows change little (face ×1.098 unchanged, peen ×1.120 to ×1.099 at 1200 K). One band is left as M1 had it: stout stock hovering 7 to 10 mm between near rests is still forged where it hangs, at the small share of the blow that reaches that deep.
- **Several hinges in one blow.** A blow keeps bending while energy is left and the aim is still off the anvil: a cantilever hinge until the bar first touches, then three-point hinges between the rests. `SUPPORT.maxHinges` (8) bounds it; 1 reproduces the prototype's one hinge per blow.

## Contract changes (frozen by the lead, all additive)

| Contract | Change | For |
| --- | --- | --- |
| `contracts/billet.ts` | `StrikeRest { held; clearanceM; contact01; support }` and optional `StrikeInput.rest`: the lower die, copied from `BarContact` for every blow at the anvil. Without it a blow is exactly today's | S1, F7 (M2's die) |
| `contracts/billet.ts` | Optional `StrikeResult.setDownM` (largest drop this blow) and `bendJ` (blow energy the set-down used) | S1 remarks and sound |
| `contracts/presentation.ts` | `GUIDE_MARKS`; optional `AnvilReadout.guideMarks` (per station) and `AnvilReadout.advice` (one line at the aim) | F1, F2 |

Not changed: `BilletShape`, `BarContact`, the save shape, `SimCommand`, the worker. F6 feeds the contact span into the anvil `Placement`'s existing `from01` / `to01`.

## Delegation (forging feel and straightening)

Three agents in their own worktrees off `playtest/fixes`, scopes disjoint except two small hunks in `core/stations/anvil.ts` (the lead merges them):

| Agent | Items | Files | Model |
| --- | --- | --- | --- |
| **Strike** | S1, F7, F6 | new `forge/bend.ts`; `forge/strike.ts`, `forge/tuning.ts`, `game/contact.ts`, `game/stations/anvil.ts`, `core/stations/effects.ts`, the support caption in `core/stations/anvil.ts`, `game/session.ts`, `core/engine.ts`; `tests/handling.test.ts`, `tests/forge.test.ts`, new `tests/bend.test.ts`; `e2e/m1-handling.spec.ts` | Fable |
| **Guidance** | F1, F2, F3 | new `game/guidance.ts`; `forge/patterns.ts`, the readout and stats in `core/stations/anvil.ts`, `ui/anvilDraw.ts`, `ui/styles.ts`, `ui/logic.ts`; tests | Sonnet |
| **Heat** | F4, F5 | `sim/tuning.ts`, `game/bellows.ts`, `world/bellows.ts`; tests; measurements before and after | Sonnet |

## QA gate

- `npm run typecheck`, `npx vitest run`, `npx vite build`, `npx playwright test`.
- Screenshots through the GPU playtest harness at the vise, the grindstone and the plate.
- An adversarial review workflow on the branch before the PR.
- Replay the five playtesters on the finished branch and compare their reports with this one.

## Review notes

The adversarial review of this branch measured two costs of F5 (the bed holds its heat, fall time 120 s). Both follow from the decided tuning and are kept. **Stopping the bellows no longer saves a bar left in the coals; pulling it out does.** Left in after the burning warning, a bar keeps burning while the bed cools: high-carbon 30 × 4 mm pumped at 0.9 strokes/s for 14.4 s more, to a burn of 0.326; mild 30 × 4 mm at 1.2 strokes/s for 17.2 s, to 0.811; mild 24 mm stock at 1.2 strokes/s for 11.0 s, to 0.135. Pulled out at the warning, none burns any further, and mild stock pumped at 0.9 strokes/s never burns (bed 1530 K, burn point 1616 K). Burn has a consequence only with Real damage on, and only past 0.3. **On an unpumped temper plate the colours run faster, and blue is now reachable.** The plate follows the hotter bed: a high-carbon blade put on it 120 s after the quench meets 646 K (577 K before) and shows straw at 21.6 s, purple at 38.4 s and blue at 61.4 s, a straw-to-purple window of 16.8 s; before, straw came at 32.5 s, purple at 91.2 s and blue never (window 58.7 s). After a 60 s wait the window is 14.9 s against 34.1 s, after 300 s 42.2 s against 112.3 s: 2.3 to 3.5 times shorter. Straw still holds for 15 s or more, the prompt names the colour and the plate's heat, and lifting the piece stops it; blue, which the README offers for a tougher temper, was out of reach before.
