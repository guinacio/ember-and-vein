# M0 · Foundation

Status: shipped in #5 on 2026-12-13, after an adversarial review whose confirmed findings are fixed. The save format here is historical. See [current save handling](07_system_architecture_and_tech_spec.md#10-saves) for both modes.
Parent plan: [End-to-end smithing plan](./09_end_to_end_smithing_plan.md), milestone M0.

M0 changes how the game is built, not how it plays. A player should not be able to tell the difference except for one feature: the game remembers the piece across a reload. Everything else is groundwork for the anvil, metallurgy and bench tracks that follow.

## Exit check

- `npm run typecheck`, `npx vitest run`, `npx vite build` and `npx playwright test` pass. The existing unit and e2e tests pass **without edits**, with two exceptions. Imports may follow code moved by items 2 and 3. Call sites may follow the shape API that item 2 moves from `billetRig` to the workpiece store. In both cases every assertion stays as it was.
- `__ev.state()` returns the same keys with the same meanings. New keys may be added; none are renamed or removed.
- Controls, prompts, remarks, HUD text and timing are unchanged. Frame order is unchanged (see the comment in `src/core/stations/station.ts`).
- A save made mid-heat reloads with the same shape, temperatures, damage, location, hearth state and player pose. An e2e test proves it with a page reload.
- `src/core/engine.ts` only routes: no station's rules are left in it. Target size is under 250 lines.

## Frozen contracts

These were written by the lead session and are on the branch. The M0 agent does not edit them. If one is wrong, the agent stops and reports it.

| File | What it fixes |
| --- | --- |
| `src/contracts/workpiece.ts` | `Workpiece` (shape, steel grade, grip, surface finish, status, guide) and `PieceLocation` |
| `src/contracts/station.ts` | `StationId` and the shared `StationEffect` union, whose `remove.slots` maps each new outline edge to the old edge it came from (`FRESH_FACET` for a new cut face) |
| `src/contracts/save.ts` | `SaveGame` (version 1) and the `SaveStore` interface |
| `src/contracts/sim.ts` | `restore` command and `SimRestore`, `SimSnapshot.lit` and `SimSnapshot.handled`, and `Medium` gains `oil` and `plate` |
| `src/contracts/anvil.ts` | `AnvilGeometry`, the anvil's working surfaces in its own frame |
| `src/contracts/world.ts` | `SmithyWorld.anvil` publishes that geometry |
| `src/contracts/constants.ts` | `STEELS`, and `IMMERSION_FROM` for oil and plate |

The worker side of `restore` and the world side of `AnvilGeometry` are already done, with tests (`tests/sim-restore.test.ts`, `tests/anvil-geometry.test.ts`).

`src/core/stations/station.ts` is the lead's **draft** of the controller interface. The agent may refine it while moving today's code in and reports every change with the reason. It is frozen when M0 merges, before the M1, M5 and M6 tracks start.

## Work

### 1. Station controllers

Today `engine.ts` holds every station's rules in one frame loop. M0 splits it into three stations, each in two halves:

```
src/game/stations/roam.ts      pure rule: walking, E on the rack/hearth/tub/anvil, bellows, I to inspect
src/game/stations/anvil.ts     pure rule: aim, turn, face, power limit, wind-up, guide, finish, grip, cut editing
src/game/stations/inspect.ts   pure rule: rotate, return
src/core/stations/roam.ts      controller: input → intents, movement against colliders, targeting
src/core/stations/anvil.ts     controller: input → intents, cut plans from forge, hammer and readout drawing
src/core/stations/inspect.ts   controller: input → intents, inspect pose
src/core/stations/effects.ts   the one place every StationEffect is applied
src/core/engine.ts             routes the frame: global keys, active controller, effects, sim, camera, HUD
```

- A rule is `(state, intents, facts) → { state, effects }`, with no imports outside `contracts`. Intent and state types live beside the rule. `game/hammering.ts`, `game/session.ts`, `game/bellows.ts` and `game/movement.ts` stay as they are or move under `game/stations/` if that reads better. Their tests keep passing.
- A controller may emit effects of its own when they need another layer. For example, the anvil controller turns an accepted cut into a `remove` effect, because only `forge` can plan a cut.
- **Global keys stay global:** F2 quality, F3 debug, R fresh stock, focus loss (the presence handler), the burning remark and the "worked, then quenched" finish. They emit the same effects through the same applier.
- **The bar's roll belongs to the hand, not the anvil.** Today `hammer.quarterTurns` and the smoothed `rollRad` outlive the anvil: a piece carried away keeps its roll. Keep that state where every station can read it (a small `hands` module in `core/stations/`, or the store in item 2). Do not make it anvil-private.
- On the frame E lifts the bar off the anvil, today's code also feeds that frame's mouse movement to walking. One frame of look delta may move to the anvil instead. That is the only allowed difference, and the agent reports whether it happened.
- Keep `promptFor`'s output strings byte-for-byte. The e2e suite reads them.

### 2. The workpiece store and grip-aware rules

- `src/core/workpiece.ts` owns the one `Workpiece` and its `PieceLocation`. Every change goes through it: strike, remove, status, guide, move and fresh stock. `billetRig` stops owning the shape. It reads the shape from the store and only renders it (mesh, heat, pose, tongs, glow).
- The `worked`, `finished` and `grip` variables in `engine.ts` become `Workpiece.status` (`decorativeGrip` replaces `grip`). The pattern variable becomes `Workpiece.guide`. `SessionState.location` becomes the store's location. `lit` remains game state and is restored from the save.
- New pieces: `steel: 'mild'`, `grip: { end: 'tang', fromEndM: 0 }`, `surface.finish` filled with `FINISH.scale`, `guide: null`. Carbon comes from `STEELS[steel]`, which gives today's 0.2 %.
- `placementFor` and the anvil aim limit take the piece's `Grip` and measure coverage from the free end. With the tang grip, the numbers must equal today's exactly, including the hearth's "fixed distance from the rim" scaling. Unit tests cover both ends. Nothing in M0 can set the tip grip; `G` arrives in M1.
- `surface.finish` is stored and saved but not used yet. It must follow the shape's station count and outline slots; cuts and trims remap it the same way they remap `cutEdges`.

### 3. `forge/section.ts`

Move the section operations out of `forge/cut.ts` into `forge/section.ts` so M2's die-squeeze strike, M4's hot cuts and M6's files and grindstone can share them:

- `clipOutline`: clip one station's convex outline by a half-plane, keeping fractional source indices.
- `resampleCorners`: keep real corners, spread the outline slots over straight spans in the unit box, carry the exposed-edge flags.
- Anything else `cut.ts` and `strike.ts` both need.

The extraction is **behaviour-preserving to the bit**. `planCut` returns identical arrays before and after. Prove it with a golden test: record the outputs of a fixed list of `planCut` calls before the move and compare them with `toEqual` afterwards. `tests/cuts.test.ts` keeps passing, and new direct tests cover `section.ts`.

### 4. Save and load

- `src/core/save.ts`: an IndexedDB `SaveStore` (database `ember-and-vein`, store `saves`, key `current`) and an in-memory store for tests. Structured clone keeps the typed arrays as they are.
- Pure rules in `src/game/save.ts`:
  - `toSave(piece, location, player, snapshot, lit)` builds a `SaveGame` from the latest snapshot.
  - `parseSave(raw: unknown): SaveGame | null` rejects anything that is not exactly version 1 with the right array lengths and finite numbers.
  - The shape is checked against `BILLET.stations` and `BILLET.radial`: `ds` is positive and `section` and `offset` are finite.
  - A rejected save is ignored and cleared, and the game starts fresh. It never throws into the frame loop.
- **When it saves:** shortly after an effect changes the piece (debounced to about 1 s), every 10 s while the window is active, and when focus is lost or the page is hidden. A save waits for a snapshot that has seen every command sent (`SimSnapshot.handled`, `SimClient.settled()`), so it never pairs a struck or cut shape with heat from before the blow. The store copies the game the moment `save` is called.
- **When it loads:** `main.ts` waits for `store.load()` before the first frame, giving up after about 1 s so a broken IndexedDB never blocks the game. A valid save restores the piece, location and player pose, and sends `{ type: 'restore' }` instead of the first `reset`. Each station's `reset(piece)` is called.
- **A save it could not read is never overwritten.** If the load fails or gives up, saving stays off for the session. After a timeout it turns on only if the late load finds the store empty (`LoadResult.writable`).
- `R` (fresh stock) keeps today's meaning. It does not clear the hearth. `__ev` gains `clearSave()` for tooling; `state()` does not change.

### 5. AnvilGeometry

The data contract, `world/layout.ts` and `world/props.ts` are done. M0 adds no consumers, because the pose resolver and contact solver that read it are M1's.

## Tests to add

- Rules: each station rule, driven by intents, with no DOM and no three.js. Cover the anvil's wind-up and release, finish and grip toggles, guide cycling and cut-editing states.
- The effects applier against fakes: order, `enter` after `exit`, `freshStock` returning to `roam`, and `strike` dropped without a snapshot.
- Workpiece store: every change path, plus grip-aware placement for both ends.
- `parseSave`: round trip, plus every rejection (wrong version, short arrays, NaN, wrong types, `null`).
- `section.ts`: the golden `planCut` test and direct clip tests.
- e2e: heat the bar, strike it, wait for the autosave, reload the page, and check that location, length, volume and temperatures are restored within tolerance. It uses `e2e/fixtures.ts`, which installs the fake pointer lock.

## Out of scope

New controls, grips other than the tang, any rendering of `surface.finish`, using `AnvilGeometry` for contact, oil and plate behaviour, and save slots or a save menu. Any visible change other than the remembered piece is a bug.

## Review

The lead reads the diff and runs the full gate. An adversarial multi-agent review then looks at the refactor through three lenses: behavioural equivalence with `main`, save robustness against malformed or stale data, and layer boundaries. Only findings that a skeptic pass confirms are fixed, each with a regression test, before the pull request opens.
