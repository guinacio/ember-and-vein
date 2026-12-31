# Bench, heat and anvil follow-ups

Status: planned on 2026-12-14 against `main` at `9362f95`, after strike v2 phases A to C (#12, #13, #14). Its six decisions were taken the same day; see [Decisions](#decisions). Implemented the same day in Parts A, B and C, then fixed after an adversarial review: four confirmed defects. The review added one contract field, `SaveGame.hold`, so a reload keeps the dip depth. Parent plan: [16 · Replay fixes, strike v2 and material failure](./16_replay_fixes_and_strike_v2_plan.md) ("left for later"). Visual companion: [18_bench_and_heat_followups_plan.html](./18_bench_and_heat_followups_plan.html). For current inputs see [the player’s guide](players-guide.md#controls).

## Where it comes from

- docs/16 left four bench and temper items for later.
- The round 4 agent playtest (six players, on the phase C branch) added about twenty more outside cracks and breaking.

Four investigators checked every claim against `main` with probes through the real modules, and a checker per group re-ran each probe. The verdicts:

| Verdict | Items |
| --- | --- |
| Real bug | G3, D2, T2, Q2, H1, U4 |
| Design gap: it works as coded, but the player is left without what they need | G1, G2, G4, G5, S1b, D1b, D1c, H2, U2, U3, U6, U10, U12, U13, U14 |
| Needs a decision | V2, T1, Q1, Q3, H4, U1 |
| Harness artefact or as intended | S1a (saw pace), D1a (drill pace), M1 (real tool times), V1 (vise reads hotter), Q4 (quench words at 260 °C), H3 (no overheat penalty at 920 °C), U5, U7, U8, U9, U11 |

## Why the grindstone "does nothing" (G1, G2)

The wheel is about 24 mm wide across the bar (`GRIND.halfBandM`). It rides the highest point under it: `forge/bench.ts` sets the cutting plane at the band's highest support, which is physically right for a flat wheel. The readout reports only the station under the aim (`core/stations/grindstone.ts` `hud`).

A forged bar is never flat. With a 1 mm bend or wave beside the aim, the wheel grinds the neighbour for 20 to 40 s while the HUD reads "bevel 0.0 mm · scale". The round 4 logs show friction heat and ground facets rising while the aim read 0.0. The quarter-turn mattered only because it changes which station is highest. On a flat blade, light grinding on hardened steel gives a 4 mm bevel in 30 s, so the removal rate is not the problem.

## Part A · Bench (one agent)

| | Change | Size |
| --- | --- | --- |
| G1, G2 | **Name the high spot.** A `biteOf` helper in `core/stations/bench.ts` finds the station the tool rides. The stats line adds "wheel on a high spot 9 mm toward the tip · aim 0.6 mm below" when the last pass missed the aim or the gap is over about 0.1 mm. A keyed remark says so when a pass lands without touching the aim; with a large gap it adds "Shift bears down". The vise reuses the helper. | M |
| G3 | **Wheel notches are swallowed.** The grindstone and vise read the tilt from `input.wheel()`, which gives one step per gesture (160 ms quiet window). They take a per-notch accumulator over `wheelDelta()` instead, as the anvil roll and the hearth do. | S |
| G4 | **Show the contact.** Sparks stream off the rim at the bite while grinding, more when dry, through `burstSparks` with its new direction. The trough gets its own rough water, so it no longer glints like sparks. | M |
| G5 | **Say which edge.** Tilted: "bevel 8.1 mm @15° · 2.64 mm left at the edge". Untilted and still square: "tilt to work an edge". On the narrow edge of a blade on edge: "lay the blade flat (Q) to bevel it". Turning a bevelled piece over says the wheel now meets the other edge. | M |
| S1b | **Saw progress.** The stats line says "cut 6.0 / 24.0 mm", and the strip shows the kerf (`AnvilReadout.kerf`). | M |
| D1b | **A dimple is not a hole.** The count says "1 through · 3 started". The spacing refusal says how far to move. | S |
| D1c | **Holes on the strip** (`AnvilReadout.holes`), filled when through. | M |
| D2 | **"The bit breaks through" is never said** when whole strokes reach the depth exactly (a float32 tolerance), and the saw needs one stroke more than its readout shows. Use one tolerance. | S |

## Part B · Heat, hearth and saves (one agent)

| | Change | Size |
| --- | --- | --- |
| T2 | **"Scaled over" when the bright strip lies off the plate.** It says so instead, and how to turn the bar: "The bright strip is by the tongs, off the plate: no colour will show there." | S |
| Q2 | **Reload mid-quench.** A quench watch rebuilt on the first frame after a load flags no station as late. Autosave runs every second while the piece is in the tub, the oil, on the plate, or above about 400 K, and also flushes on `pagehide`. | M |
| H2 | **A short bar goes only 3 cm into the fire.** For short bars the tongs' jaws, not a fixed 10.5 cm, set how far the bar goes in; ordinary bars keep today's depth. The at-limit remark names the tongs. | S |
| U13 | **The bellows note reads as the bar's target.** It becomes "Pump slow and steady till the coals' heart glows white-gold; the bar is ready at orange to yellow". The hearth label adds "· forging heat" from orange up. | S |

## Part C · The anvil's words (one agent)

| | Change | Size |
| --- | --- | --- |
| H1 | **A burnt bar reads "Workable".** The anvil label reads "Burnt" where the burn shows, and "Too hot" near the burn point. | S |
| U2, U3 | **"Face" means two things.** The anvil surfaces read "anvil face" and "anvil's near edge"; the die is "Face", not "Flat face". "Flat" then only means how the bar lies. | S |
| U4 | **P at the anvil without the bar there.** It says to lay the bar on the anvil (E), worded by where the piece is. | S |
| U6 | **The dead-end line names its keys:** cut it back (C) or start a new bar (Backspace twice). | S |
| U10 | **After Q Q the title says "turned over".** | S |
| U12 | **The anvil prompt starts with "Mouse aim".** | S |
| U14 | **A dead aim gets no blow advice.** Where a blow would move nothing (lifted, hung), the advice line gives the way out instead, in the same words as the remark. | M |

## Decisions

Decided by the user on 2026-12-14: the recommended option everywhere except V2.

| | Question | Decided |
| --- | --- | --- |
| Q1 | No partial-dip quench: a chisel cannot be hardened at the edge only. The sim already supports any depth. | The wheel sets the dip depth at the tub and the oil pot, as at the hearth (Part B, M) |
| Q3 | The plate touches only 6 to 36 cm from the tongs, so a sword's tip can never be tempered, and the result line keeps the untempered tip's hardness. | A long bar lies with its last 30 cm on the plate, as the oil pot already slides it back; the result line shows a range (Part B, M) |
| T1 | Temper colours run fast: after a working heat the plate sits at 270 to 480 °C and straw holds about 3 s; lifting does not stop the colours. | A lead cue ("golden straw · bronze in 3 s") and "dip it in the tub to stop the colours" on lifting a hot piece; the physics stay (Part B, S) |
| H4 | Heating took the agents about 200 bellows clicks: the handle strokes only while the button is held (0.36 s for a full stroke), and nothing says so. | One press commits a full stroke; fast clicking still meets the cold blast (Part B, S) |
| V2 | Filing, sawing and drilling a bar at 420 to 580 °C bite at the full rate, with no word that heat draws the tool's temper. | **The tools skate** above 300 °C under the band, as they do on steel past their hardness, and say why. The stones and the grindstone still cut. Recommended was a remark only (Part A, S) |
| U1 | After G the aim lands by the jaws, often 35 mm over the step, and the strip's ends are unlabelled. | G slides the bar toward the heel just enough to put the aim on the anvil; the strip's ends are labelled "tang" and "tip" (Part C, M) |

## Contract changes

Additive, frozen by the lead before the agents start:
- `AnvilReadout.kerf?: { at; depth01 }` (S1b);
- `AnvilReadout.holes?: { at; through; depth01 }[]` (D1c);
- `SmithyWorld.burstSparks(at, count, tempK, direction?)` (G4).

No save change. Q2's faster autosave writes the same version 3 save.

## Delegation

Three agents in their own worktrees, on branches off `fix/bench-heat`. Their files do not overlap:
- **A, bench (Opus):** `core/stations/{grindstone,vise,bench}.ts`, `game/stations/{grindstone,vise}.ts`, `game/holes.ts`, the HUD strip in `ui/`, and the grindstone's world props.
- **B, heat (Opus):** `game/{temper,quench,hands,heat,session,bellows}.ts`, `core/stations/roam.ts`, `core/save.ts`, `core/engine.ts`, `core/billetRig.ts`.
- **C, anvil (Opus):** `core/stations/anvil.ts`, `game/stations/anvil.ts`, `game/guidance.ts`.

The decided items go to the agent whose part they are in. The lead merges the three branches and resolves any drift.

## QA gate

- Typecheck, the full unit suite and the build pass. Every bug fix gets a regression test, and every rewording has a test that reads it.
- The e2e suite runs on an idle machine.
- An adversarial review Workflow covers the merged branch, then a short agent replay at the grindstone, the tub and the plate.
- One PR, with docs/18 and its HTML companion.
