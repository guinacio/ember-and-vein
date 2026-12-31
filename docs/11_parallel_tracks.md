# Parallel tracks · M1, M5 and M6

Status: done. Started on 2026-12-13 after M0 (#5) merged; the shared base (#6), M5 (#7), M1 (#8) and M6 (#9) merged on 2026-12-13, followed by the integration fixes in #10. The branch, port and file assignments below applied to that integration only. See [development](development.md#development) for running the suite now.
Parent plan: [End-to-end smithing plan](./09_end_to_end_smithing_plan.md). Visual companion: [09 · HTML](./09_end_to_end_smithing_plan.html).

M0 gave every station the same shape: a pure rule, a controller and shared effects. Three milestones now run at the same time, one agent each, on separate branches and worktrees. This document covers what they share and how they avoid stepping on each other. Each track writes its own detailed plan first.

| Track | Milestone | Branch | Plan doc | e2e port |
| --- | --- | --- | --- | --- |
| A · anvil | M1 Free handling at the anvil | `m1/handling` | `docs/12_m1_handling_plan.md` | 5201 |
| B · metallurgy | M5 Steel and heat treatment | `m5/heat-treatment` | `docs/13_m5_heat_treatment_plan.md` | 5205 |
| C · bench | M6 Vise, files, saw and grindstone | `m6/bench-tools` | `docs/14_m6_bench_tools_plan.md` | 5206 |

Scope and exit checks are the ones in docs/09. Run e2e with `EV_E2E_PORT=<port> npx playwright test`, so the three suites can run at once.

## The shared base (`tracks/base`)

All three branches start from `tracks/base`, which adds:

- `EV_E2E_PORT` in `playwright.config.ts`.
- `SimCommand` `{ type: 'friction'; heatJ }`: surface-shell heat per station, for the grindstone (M6). M6 sends it. It never edits the worker.
- `SimSnapshot.hardnessHRC`: hardness per station. It holds the annealed value until M5 computes it from the phases. M6's file test reads it, so the file bites below about 45 HRC.

## Who owns what

Owning an area means making the design calls there and changing it freely, contracts included. The changes must be additive, and each one is listed in the final report. Anything outside a track's areas goes to the lead first.

| Area | Owner | Notes |
| --- | --- | --- |
| Anvil station rule and controller, `game/hands.ts`, `core/stations/hands.ts`, bar pose in `core/billetRig.ts`, contact solver, `AnvilReadout` and the anvil HUD, hearth depth | M1 | Uses `AnvilGeometry` read-only |
| Everything in `src/sim/`, `SimSnapshot` and `SimRestore` fields, `Medium` oil and plate, `SAVE_VERSION` and `parseSave` | M5 | **Only M5 changes the save shape.** It bumps `SAVE_VERSION` to 2 |
| Stock choice at the rack (`freshStock` gains `steel?: SteelGrade`), magnet, oil pot, temper plate, game settings | M5 | |
| Vise and grindstone stations, the workbench, files, saw, drill, whetstones, surface finish in the store and the shader | M6 | Sends `friction`; reads `hardnessHRC` |
| `core/engine.ts`, `core/stations/effects.ts`, `game/session.ts`, `core/readouts.ts`, `world/index.ts`, `world/layout.ts`, the billet shader, `e2e/fixtures.ts` | shared | Small additive edits only. The track that merges second resolves the conflicts |
| Global keys (F2, F3, fresh stock), `contracts/anvil.ts`, `contracts/workpiece.ts` other than the reserved names, the layer rules | lead | Ask first |

### Reserved names

These are reserved now, so the tracks can add them to the shared unions without colliding. Two tracks adding to the same line is a plain textual conflict, and the second to merge keeps both.

| Union | M1 | M5 | M6 |
| --- | --- | --- | --- |
| `StationId` | `hearth` (if the tongs-at-the-hearth work needs a focus station) | — | `vise`, `grindstone` |
| `PieceLocation` and `BilletAnchorId` | — | `oil`, `plate` | `vise`, `grindstone` |
| `InteractableId` | — | `oil`, `plate`, `magnet` | `vise`, `grindstone`, `bench` |
| `StationEffect` | as needed, prefixed in its doc comment with "M1:" | `freshStock.steel` | `surface` (replaces per-edge finish), others as needed |
| `BilletView` | — | `setTemper(...)` | `setFinish(finish: Uint8Array)` |

## Rules that keep the tracks apart

- **New code goes in new files.** Examples: `world/quench.ts` (M5 props), `world/bench.ts` (M6 props), `game/stations/vise.ts`, `game/contact.ts`. Shared files get only the registration lines.
- **Floor plan.** Place props where the `STATIONS` table in `docs/09_end_to_end_smithing_plan.html` puts them. M5 places the temper plate, magnet and oil pot; M6 places the workbench with the vise and the grindstone. Each updates `colliders` and `walkBounds` only around its own props.
- **Keys.**
  - M1 changes the anvil controls as docs/09 proposes: `R` becomes the hammer face, `Backspace` becomes discard with a confirmation, and RMB-drag tilts the bar.
  - `C` stays the cut key until the magic cuts retire (after M4 and M6). M1 picks a hammer-tilt binding that doesn't use it.
  - Keys inside the vise and grindstone stations are M6's. They can't clash with the anvil, because only one station has the input at a time.
- **e2e.** Each track adds its own spec (`e2e/m1-*.spec.ts`, `e2e/m5-*.spec.ts`, `e2e/m6-*.spec.ts`). Only M1 edits `e2e/loop.spec.ts`, because it changes keys that spec uses. M5 and M6 specs avoid `R` and RMB at the anvil; they start from a fresh page instead.
- **Temper colours need bright metal (M5 and M6).** Until both have merged, M5 shows oxide colours on any surface. The track that merges second makes them show only on filed, ground or polished metal.
- **Grinding burns the temper (M5 and M6).** M6's friction heat goes into the worker. M5's tempering model responds to the temperature, so the drop in hardness follows without extra code. M6's exit check for that part runs once M5 has merged.
- **Browser runs.** Never take the real mouse: specs take `test` from `e2e/fixtures.ts`, and any probe script loads `e2e/fake-pointer-lock.js` with `addInitScript`. Never run headed. With three suites running at once, a time-based e2e test can run slow. Rerun a timeout once before investigating it.

## Merging

1. Each track opens its PR against `main` once its exit check passes. If `tracks/base` hasn't merged yet, the PR goes against `tracks/base` instead.
2. The lead reads the diff, runs the gate and runs an adversarial multi-agent review, then fixes only confirmed findings, each with a regression test. The user merges.
3. A track that merges later rebases onto `main`, resolves the shared-file conflicts and reruns the full gate before review.

**Gate for every PR:** `npm run typecheck`, `npx vitest run`, `npx vite build`, and `npx playwright test` on the track's port. Every bug fix gets a regression test, and every station gets an e2e scenario. The performance budget in docs/09 still holds.
