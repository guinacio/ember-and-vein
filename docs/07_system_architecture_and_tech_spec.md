# 07 · Architecture

**Status** — Rewritten on 2026-12-28 for the base game. Section 1 describes the code as it is at `17f22bd`. The rest is the design for the new systems. Once `src/contracts` is frozen for the base game, **the contracts are the truth** and the sketches here are only their explanation.

The first version of this doc planned Rapier, an ECS, Preact and a voxel mine. None of them exists and none is needed.

## 1. What stands today

TypeScript, Three.js, Vite, Vitest, Playwright. One runtime dependency: `three`.

| Layer | What it is | May import |
| --- | --- | --- |
| `contracts` | Types and shared constants | nothing (types of `three`) |
| `sim` | Heat, hearth, steel phases, damage. In a worker | contracts |
| `forge` | The bar's shape: strikes, cuts, mesh buffers | contracts |
| `game` | Rules: pure functions from state and intent to new state and effects | contracts |
| `render` | Pipeline, materials, the bar's look | contracts |
| `world` | Scenes, props, lights, particles | contracts, render |
| `audio` | Web Audio | contracts |
| `ui` | HUD and title, in DOM | contracts |
| `core` | The frame loop and all wiring | everything |

`tests/boundaries.test.ts` enforces the table.

Four rules have carried the code this far, and the new systems keep them:

1. **One owner for each piece of state.** The worker owns heat and damage. The main thread owns shape. Others get snapshots.
2. **Rules are pure, wiring is thin.** A station has a rule in `game` that a unit test can run, and a controller in `core` that reads input and applies effects.
3. **Every change to a piece goes through one place**, the piece store.
4. **Fixed steps.** Simulation runs at 20 Hz whatever the frame rate.

## 2. What the base game adds

| New layer | What it is | May import | Runs in |
| --- | --- | --- | --- |
| `rock` | The hill: blocks, bonds, extraction, roof, air | contracts | its own worker |
| `smelt` | Clamp, roast, bloomery, bloom, steeling | contracts | its own worker |

Both have no `three`, no DOM and no knowledge of the player. Everything else goes into subfolders of the layers above, one for each track ([19](./19_base_game_plan.md)).

```
src/
  contracts/   + item, rock, smelt, building, tool, place, journey
  rock/        blocks, bonds, cut, split, roof, air, hill data, rockCore, rock.worker
  smelt/       clamp, roast, shaft, bloom, steeling, smeltCore, smelt.worker
  game/        + mining/  smelting/  building/  tools/  journey/
  core/        + mine/    smelting/  building/  journey/
  world/       + mine/    smelting/  workshop/  yard/  journey/
  render/      + rock/
  audio/       + mine/    smelting/  workshop/
  ui/          + ledger/
```

### 2.1 What does not fit today, and the refactor it needs

The lead does this before any agent starts. It moves code without changing how Free forge plays, and its tests prove that.

| Today | Needed | Size |
| --- | --- | --- |
| `core/engine.ts` builds one world, one worker and five stations, and runs them all in one function | Split it: **the loop** (time, input, presence, HUD, audio, render) and **the smithy** (bar, sim, hearth, forge stations), which plugs into the loop as a place | Medium: about 250 of its 349 lines move |
| `StationId`, `StationFrame` and `StationEffect` assume a bar and the sim | The frame keeps what every station needs. Bar facts move to a smithy frame. New stations get theirs from their own area | Small to medium |
| Walking uses floor boxes at one height | A `WalkSpace` that gives floor height and blocking. The smithy wraps its boxes in one | Small |
| `STEELS[piece.steel]` is the only source of carbon | `Workpiece.composition`, optional. Absent means the grade's carbon and nothing else | Small |
| One save under one key | A second key for the Journey. The first is not touched | Small |
| `Pattern` is a fixed list of four names | Guides are named by a key into data, so new tool shapes are rows | Small |

If a refactor turns out larger than this, the lead stops and asks.

## 3. Places

```ts
type PlaceId = 'smithy' | 'mine';

interface Place {
  id: PlaceId;
  scene: THREE.Scene;
  walk: WalkSpace;
  interactables(): readonly Interactable[];
  update(dtS: number): void;
}

interface WalkSpace {
  /** Height of the floor a person at (x, z) coming from height y would stand on; null: no floor. */
  floorAt(x: number, z: number, y: number): number | null;
  /** A standing or crouching body does not fit here. */
  blocked(x: number, z: number, y: number, heightM: number): boolean;
}
```

- The yard is part of the smithy's scene, and is seen through the door and window as the valley backdrop is today.
- Walking round the bend in the adit changes the place. Both sides build the same few metres of adit, so nothing jumps.
- Only the current place is drawn and stepped. The rock worker is awake **wherever the player can reach rock**: in the mine, and at the bog cut in the yard. The rest of the time it sleeps, and catches up on air and fires when it wakes.
- The rock's view is a part that can be mounted in either scene. The mine mounts the hill. The yard mounts the bog cut, and the small block of the wedge trial.

In the mine the player steps up to 0.3 m, crouches under 1.75 m and fits through gaps 0.7 m wide and 1.2 m high.

## 4. Items

The one thing that passes between systems.

```ts
/** Mass percent; iron is the rest. A later element joins as an optional field, and missing means zero. */
interface Composition { c: number; s: number; p: number; slag: number }

interface Origin { ore?: string; from?: string; smelt?: number; folds?: number; steeled?: number }

type Item =
  | { kind: 'heap'; id: number; stuff: StuffId; massKg: number; make?: OreMake; origin?: Origin }
  | { kind: 'bloom'; id: number; bloom: BloomState }
  | { kind: 'piece'; id: number; piece: Workpiece; rest: PieceAtRest; tool?: ToolState }
  | { kind: 'timber'; id: number; wood: WoodId; shape: TimberShape; dry01: number }
  | { kind: 'part'; id: number; part: PartId; count: number; like?: PartQuality }
  | { kind: 'thing'; id: number; thing: ThingId };

type Where =
  | { at: 'hands' } | { at: 'belt'; slot: number } | { at: 'basket' } | { at: 'barrow' }
  | { at: 'holder'; holder: number; slot: number }   // rack, shelf, bin, furnace, wall
  | { at: 'floor'; place: PlaceId; pose: RestPose };
```

- `StuffId`, `WoodId`, `PartId` and the rest are **keys into data tables**, not unions that rules switch on. A new ore is a new row.
- The **item store** is the only thing that creates, moves, merges or destroys items. It checks mass on every change.
- **One bar at a time is live.** The piece in the hands, the fire or a station is in the sim worker, as today. A piece put on a rack becomes an item with its heat and structure stored (`PieceAtRest`), and is cooled by the clock when it is next picked up. So the sim worker does not change.

## 5. The rock core

```ts
interface RockCore {
  handle(command: RockCommand): RockEvent[];
  step(dtS: number): RockEvent[];      // air, fires, warnings, falls
  snapshot(): RockSnapshot;            // near the player only
  save(): RockSave;
}
```

- **Commands** say what was done to the rock, in physical terms: a blow at a point, with a direction, an energy and an edge; a turn of the drill; a tap on a wedge; a push with the bar; a prop set; a fire lit; a tap to listen.
- **Events** say what happened: chipped, jammed, sparked, split, came free, landed, warned, fell, and what the tap sounded like.
- **The rock knows nothing of tools, only of edges.** `game/tools` turns a piece into an `Edge { hardnessHV, toughness, radiusM, angleRad, widthM, massKg }`, and turns the wear in the event back into changes to the piece.

**Blocks** ([03](./03_mining_and_geology_system.md) section 2). Untouched cells are computed from three plane numbers and a hash. Touched blocks are kept in a map with their planes. Block solids come from clipping a convex solid by planes, at most 24 faces.

**Neighbours** are found by asking which cells meet a face, not by a stored graph, because beds with different joint spacing do not line up.

**Meshes** are made in the worker for 4 m chunks: every block face that touches open space, with edges slightly broken and the layer, ore, damp and heat of the block in the vertices. Only changed chunks are rebuilt, and buffers are transferred, not copied.

**Loose blocks** use a small rigid drop of our own, in the manner of `world/offcutBody.ts`: fall, tip, slide, settle, then stand still for good. No physics library.

| Work | Budget |
| --- | --- |
| One blow, tap or push, to its event | 5 ms in the worker |
| Rebuilding one chunk | 4 ms in the worker |
| Roof check around a change | 5 ms in the worker |
| Uploading a changed chunk | 1 ms on the main thread |
| Collision for walking | 0.2 ms a frame |

## 6. The smelting core

The same shape: `handle`, `step`, `snapshot`, `save`, at 20 Hz.

- **The shaft** is a column of about twelve cells from tuyere to throat. Each has temperature, charcoal, ore, reduced iron, slag and gas. Air burns charcoal at the bottom, gas rises and gives up heat and carbon monoxide, and solids sink.
- **The bloom** is a lump with mass, temperature, porosity, slag and composition, and a rough shape for the eye. It is not a bar. It becomes one when it leaves the stump.
- **Slow jobs** are functions of the day's clock. `advance(hours)` must give the same result in one call as in many. This core has the clamp, roast, lime, brick and steeling. Seasoning and mortar follow the same rule in `game/building`.
- The hearth's bed temperature is passed in when a bloom or a folded block is reheated there. The core does not simulate the hearth.

## 7. Changes to the bar

All optional, and absent data must give **bit-identical** results. The baseline is today's code plus the round 6 fixes, which merge first as their own PR. The existing tests check it.

```ts
interface BilletShape {
  // ...today's fields
  /** Turn of each station against the one before: about u, about v (rad), length stations * 2. Absent: straight. */
  bend?: Float32Array;
}

interface Workpiece {
  // ...today's fields
  composition?: Composition;
  /** Oval holes through the bar, punched hot. */
  eyes?: Eye[];
}
```

- The mesh, contact, pose, heat coverage and grip read the bar's **centre line** from one function. With no `bend` it returns today's straight line.
- The hearth's curve becomes data: `{ embersK, peakK }` and how much raw air reaches the steel. Free forge sends today's numbers. The Journey sends what the masonry gives ([05](./05_workshop_building_and_crafting.md) section 3).
- Sulphur, phosphorus and slag enter the existing damage law as factors on ductility, each exactly 1 for a clean bar.

## 8. Building

- A **build** is data: parts with poses, materials, steps, where it may stand, and what it changes. The rule walks the steps. The world draws whichever parts are done.
- Finished builds publish **what they give**, such as a hearth curve, a holder with slots, a station that now works or a draught factor. Other systems read that, never the name of the build.
- `world/layout.ts` stays the place where fixed things have their positions.

## 9. The Journey

- `game/journey` holds the clock, the commissions, what has been noted and the ending. It learns of things through one stream of **happenings** that every track emits: `{ type: 'tore', piece, tempK }`, `{ type: 'split', plane }`. It never looks inside another system.
- The ledger is a DOM view, in `ui/ledger`, over a plain data model.
- A trial is played by the same cores with the player's real piece: the wedge trial is a rock core of its own with one block, the spring trial is the bend rule.

## 10. Saves

| Save | Key | Version |
| --- | --- | --- |
| Free forge | `current`, as today | 3, unchanged |
| Journey | `journey` | its own, from 1 |

A Journey save is a header and **one part for each owner**: `items`, `smithy`, `rock`, `smelt`, `building`, `journey`. Each part has its own version and its own parser, so a track can change its part without touching another's.

- The rock saves only what was changed. A hill with 500 worked blocks takes under 200 KB.
- All parts come from the same moment. The save waits until every worker has handled every command sent, as the sim already does.
- A part that cannot be read stops the save from being overwritten. The player is told, and the save is kept. Today `checked()` in `core/save.ts` **deletes** a save it cannot read. The Journey must not do that, and Free forge should stop doing it: the bad save is set aside under another key.
- Autosave as today, and at every rest.

## 11. Performance

At 1080p on a laptop with integrated graphics, in Balanced:

| | Smithy and yard | Mine |
| --- | --- | --- |
| Frame rate | 60 | 60 |
| Draw calls | 220 | 160 |
| Triangles | 380 k | 300 k |
| Lights casting shadows | 2 | 2: the lamp and one hung light |

- Whole tab under 450 MB. First load under 20 MB.
- The number of lights in a scene is fixed when it is built. Switching one on or off recompiles shaders.
- Repeated props are instanced: timbers, wedges, rubble, bricks, charcoal.
- No allocation in the frame loop.

The browser tests check draw calls and triangles, because those are the same on every machine. Frame rate is checked by the lead on a real GPU.

## 12. Testing

| Level | What | Where |
| --- | --- | --- |
| Rules and cores | The physical claims at the end of docs 03 to 06, conservation, determinism, golden results for Free forge | Vitest, no browser |
| Contracts | Each fake used by one track is run through the same tests as the real thing | Vitest |
| Browser | One scenario for each track with real input, and the existing suite | Playwright |
| Journey | A scripted run from ruin to hung blade | Vitest on the rules, then once in the browser |
| People | Playtests between waves | The lead |

- Browser tests take `test` from `e2e/fixtures.ts`. It replaces pointer lock with a fake, so a run never takes the real mouse. Never run headed.
- The suite must run on Windows with a GPU and on Linux without one. The graphics flags in `playwright.config.ts` follow the platform.
- In development, `window.__ev` gives tests a way to read state and stand somewhere. Each area adds its own part to it. It never changes the game's state in a way a player could not.
