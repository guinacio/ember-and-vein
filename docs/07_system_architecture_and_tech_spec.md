# 07 · Architecture

**Status** — Rewritten on 2026-12-28 for the base game. The walking skeleton of section 3 stands: every track fills in a part of it. `src/contracts` and `src/core/areas/area.ts` are frozen. **They are the truth**, and this doc explains them.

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
| `rock` | The hill. In its own worker | contracts |
| `smelt` | Clamp, furnace, bloom, steeling. In its own worker | contracts |
| `core` | The frame loop and all wiring | everything |

`tests/boundaries.test.ts` enforces the table.

Four rules have carried the code this far, and the new systems keep them:

1. **One owner for each piece of state.** The worker owns heat and damage. The main thread owns shape. Others get snapshots.
2. **Rules are pure, wiring is thin.** A station has a rule in `game` that a unit test can run, and a controller in `core` that reads input and applies effects.
3. **Every change to a piece goes through one place**, the piece store.
4. **Fixed steps.** Simulation runs at 20 Hz whatever the frame rate.

## 2. What the base game adds

`rock` and `smelt` are new layers. They have no `three`, no DOM and no knowledge of the player. Everything else goes into subfolders of the layers above, one for each track ([19](./19_base_game_plan.md)).

```
src/
  contracts/   + item, stuff, rock, mining, building, tool, place, site, journey
  rock/        blocks, bonds, cut, split, roof, air, hill data, rockCore, rock.worker
  smelt/       clamp, roast, shaft, bloom, steeling, smeltCore, smelt.worker
  game/        + mining/  smelting/  building/  tools/  journey/
  core/        + areas/   mine/      smelting/  building/  journey/
  world/       + mine/    smelting/  workshop/  yard/  journey/
  render/      + rock/
  audio/       + mine/    smelting/  workshop/
  ui/          + ledger/
```

## 3. Places and areas

**A place** (`core/place.ts`) is a scene the player can be in, with everything that happens there. There are two: the smithy with its yard, and the mine. The engine is the loop around whichever is current: time, input, the HUD, sound and drawing.

- The yard is part of the smithy's scene, and is seen through the door and window as the valley backdrop is today.
- Both scenes use the same coordinates. `contracts/site.ts` says where the door, the yard, the bog cut, the adit and the hill are.
- Walking round the bend in the adit changes the place. Both sides build the same few metres of adit (`world/adit.ts`), so nothing jumps. Tongs with a bar in them stay on the smithy's side.
- Only the current place is drawn and stepped. The rock worker is awake **wherever the player can reach rock**: in the mine, and at the bog cut in the yard. The rest of the time it sleeps, and catches up on air and fires when it wakes: the save keeps the hour it has lived up to (`rockAtH`). The fire in the hearth burns on while the player is in the mine.
- The rock's view is a part that moves into whichever scene the player is in.

In the mine the player steps up to 0.3 m, crouches under 1.75 m and fits through gaps 0.7 m wide and 1.2 m high. A `WalkSpace` (`contracts/place.ts`) answers for the floor and for what is in the way.

**An area** (`core/areas/area.ts`) is one track's part of a Journey on the main thread: the mine, smelting, building, the Journey itself. It is how a track plugs in, and the first file to read. An area:

| Gives | Which is |
| --- | --- |
| `fixtures()` | Things that can be used where they stand: an object for the reticle, a prompt, and what `E` does |
| `inHand(item, place)` | What it does with the thing in the hands while the player walks: a pick at rock |
| An `Activity` | Work that takes the hands, and the eyes if it has a view of its own. Begun with `host.begin`, over with `host.end` |
| `elsewhere(place)` | What `E` does on nothing: set down what is held |
| `colliders()`, `ground()` | What is in the way, and floor that is not level |
| `solid(place)` | What the reticle cannot reach through: walls, solid rock |
| `look(item)` | How its items are drawn, in the hands, on a rack and on the ground |
| `update`, `advance(hours)`, `save()` | What goes on by itself, what a rest does to it, and its part of the save. `save()` gives null while a worker of its own is behind, and the whole save waits |

It gets everything else from its `AreaHost`: the scenes, the item store, the clock, the forge with its fire, the rock, the tools, what the workshop provides and plans, words and captions, and sound. Areas never see each other. `core/areas/journey.ts` is the only code that knows all of them.

**One press of `E` does one thing.** Of a station and a fixture under the reticle, the nearer one is used, and a station that has nothing to do now hides nothing behind it. A bar in the hands counts as one in the tongs, unless another bar is in the forge.

**The smithy's own stations** (roam, anvil, bench, grindstone, inspect) keep their pattern and stay the forge's. A Journey only tells them which stations work, what is in the way, and that a bar comes from the item store.

**Free forge** is the same smithy place without a Journey behind it. It has its own save, and none of the areas is built.

## 4. Items

The one thing that passes between systems. `contracts/item.ts` has the types and `game/items/store.ts` the rules.

- What an item is made of or called is a **key into a data table** (`contracts/stuff.ts`), not a union that rules switch on. A new ore is a new row.
- The **item store** is the only thing that creates, moves, merges or destroys items. It checks mass on every change, and keeps a ledger of where every kilogram came from and went.
- **One bar at a time is live.** The piece in the hands, the fire or a station is in the sim worker, as today. A piece put on a rack becomes an item with its heat and structure stored (`PieceAtRest`), and is cooled by the clock when it is next picked up. `ForgePort` in `area.ts` is the way in and out.

## 5. The rock core

`contracts/rock.ts` has the types. A core handles commands, advances one tick, and gives its events, what changed near the player, and a save. `src/rock/rockCore.ts` is that core. `tests/helpers/rockRules.ts` holds what every core promises, alone and behind its worker.

- **Commands** say what was done to the rock, in physical terms: a blow at a point, with a direction, an energy and an edge; a turn of the drill; a tap on a wedge; a push with the bar; a prop set; a fire lit; a tap to listen.
- **Events** say what happened: chipped, jammed, sparked, split, came free, landed, warned, fell, and what the tap sounded like.
- **Nothing that belongs to the player vanishes without a word.** Every hole that goes is named once: in `split` if its wedge did the work, else in `holesLost`, whose `at` is where a wedge that stood in it lies now. `split.beside` is true when the block parted next to a crack and not along it. A prop that is knocked out comes in `propOut`, as it was set, so that whoever stood it there can give its timber back; one that breaks comes in `propBroke`.
- **A roof speaks to a player who could walk under it.** `roof` comes for each stretch of bad roof within 10 m, in the space that is joined to the player's, and `at` is where that stretch hangs nearest to them. What comes down together is one `fell`. Earth that slides from a bank is no roof and has no word of its own.
- **The rock knows nothing of tools, only of edges.** `game/tools` turns a piece into a `ToolEdge`, and turns the `ToolWear` in the event back into changes to the piece.

**Blocks** ([03](./03_mining_and_geology_system.md) section 2). Untouched cells are computed from three plane numbers and a hash. Touched blocks are kept in a map with their planes. Block solids come from clipping a convex solid by planes, at most 24 faces.

**Neighbours** are found by asking which cells meet a face, not by a stored graph, because beds with different joint spacing do not line up.

**Meshes** are made in the worker for 4 m chunks: every block face that touches open space, with edges slightly broken and the layer, ore, damp and heat of the block in the vertices. Buffers are transferred, not copied. A chunk is sent whole in `chunks` only when it looks another way. When only its open space changed, because a heap grew or a prop was set, that alone comes in `opens`. A heap is walked on and drawn as a cone with the slope `ROCK.heapSlope`.

**Relief** (`src/rock/relief.ts`) is how a flat-sided block is drawn as rock. It is a picture and nothing else: blocks, cracks, weights, falls and walking all use the flat sides.

- Drawn rock stands out of its true face by at most `ROCK.reliefM`, mostly far less, and side walls run back behind that face. An edge of a block crumbles only where no other block touches it. So there is no gap between two blocks but for a hairline here and there where somebody has dug (one look in 50,000 finds one), and behind it lies `DARK`: it looks like an open crack.
- Every drawn corner carries its true place (`RockChunk.rest`). `truly()` in `render/rock` takes what the eye rests on back to the true face, and that is what the core is told. The other way, `drawnAt()` finds where a true place is drawn, for the holes, and the tools and wedges in them. **Never send the core a drawn point.**
- How far a crack gapes comes from the core, in three steps, so a chunk is sent again only when the eye would see a difference.
- Shadows are thrown by coarser triangles in the same buffers: `seen` and `castsFrom` say which are for the eye and which for the shadow maps.
- Relief begins 20 cm past the end of the lining (`LINING_ENDS_X`), because `render/rock/shapes.ts` cuts the rock off there. Rock nearer to the yard, and earth, keep the plain shell.
- It costs 1 to 2 ms of a frame on an Intel UHD at 1600 × 900, about a tenth, where the player stands and digs. That is shading, not triangles: with sides twice as long before they are halved (`SIDE_M`) it took as long.
- What is finer than a hand is not shape but surface: chips, furrows and hairline joints are in the material (`render/rock/material.ts`).

**Loose blocks** use a small rigid drop of our own, in the manner of `world/offcutBody.ts`: fall, tip, slide, settle, then stand still for good. No physics library. After a rest (`advance`) everything has already come to rest.

| Work | Budget |
| --- | --- |
| One blow, tap or push, to its event | 5 ms in the worker |
| Rebuilding one chunk | 4 ms in the worker |
| Roof check around a change | 5 ms in the worker |
| Uploading a changed chunk | 1 ms on the main thread |
| Collision for walking | 0.2 ms a frame |

## 6. The smelting core

The same shape: `handle`, `step`, `snapshot`, `save`, at 20 Hz.

- **The shaft** is a column of about twelve cells from tuyere to throat. Each has temperature, charcoal, ore, reduced iron and slag. Air burns charcoal at the bottom, and solids sink. Gas is not simulated as such: its heat and its work on the ore follow from the blast.
- **The bloom** is a lump with mass, temperature, porosity, slag and composition, and a rough shape for the eye. It is not a bar. It becomes one when it leaves the stump. Its rules are in the core's folder, but they run on the main thread, on the item itself: a second copy in the worker would have to be kept in step across saves.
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

A Journey save is a header and **one part for each owner**: `items`, `smithy`, `rock`, `mine`, `smelting`, `building`, `journey`. Each part has its own version and its own parser, so a track can change its part without touching another's.

- The rock saves only what was changed. A hill with 500 worked blocks takes under 200 KB.
- All parts come from the same moment. The save waits until every worker has handled every command sent, as the sim already does.
- A part that cannot be read stops the save from being overwritten. The player is told, and the save is kept. The same holds when the store cannot be read at all, and when the rock or its worker breaks in play. Free forge still **deletes** a save it cannot read (`checked()` in `core/save.ts`). J changes that: the bad save is set aside under another key.
- Autosave as today, and at every rest.

## 11. Performance

At 1080p on a laptop with integrated graphics, in Balanced:

| | Smithy and yard | Mine |
| --- | --- | --- |
| Frame rate | 60 | 60 |
| Draw calls | 220 | 160 |
| Triangles, shadows included | 600 k in the yard, 800 k in the finished room | 300 k |
| Lights casting shadows | 2 | 2: the lamp and one hung light |

- Whole tab under 450 MB. First load under 20 MB.
- The number of lights in a scene is fixed when it is built. Switching one on or off recompiles shaders.
- Repeated props are instanced: timbers, wedges, rubble, bricks, charcoal.
- No allocation in the frame loop.

The browser tests check draw calls and triangles, because those are the same on every machine. Frame rate is checked by the lead on a real GPU.

**Measured on 2026-12-29**, the whole frame with both shadow maps:

| | Draw calls | Triangles |
| --- | --- | --- |
| Free forge | 81 to 93 | 552 to 598 k |
| Journey, everything built and in use: from the adit's mouth | 163 to 172 | up to 587 k |
| the same, from the anvil to the door | 212 to 217 | up to 796 k |
| the same, from the anvil to the hearth | 160 | 734 k |

The first budget said 380 k triangles for the smithy. Nobody had measured it, and Free forge alone was over it. Two thirds of the finished room is the room Free forge has too, so a smaller number would mean a plainer room in both games. What the budget rests on: what is not built is not drawn, what is behind the player is not drawn, and while the player is in the yard the fire's shadows stay as last drawn.

## 12. Testing

| Level | What | Where |
| --- | --- | --- |
| Rules and cores | The physical claims at the end of docs 03 to 06, conservation, determinism, golden results for Free forge | Vitest, no browser |
| Contracts | Each fake used by one track is run through the same tests as the real thing | Vitest |
| A Journey without a browser | `tests/helpers/journeyRig.ts` plays the real places, areas, item store, clock and both cores with a fake page: walk, use, swing, save, reload. Test an area with it first; it takes seconds. `npm run film` watches the same rig in a page, with the real picture, HUD and sound, and films it | Vitest |
| Browser | One scenario for each track with real input, and the existing suite | Playwright |
| Journey | A scripted run from ruin to hung blade | Vitest on the rules, then once in the browser |
| People | Playtests between waves | The lead |

- Browser tests take `test` from `e2e/fixtures.ts`. It replaces pointer lock with a fake, so a run never takes the real mouse. Never run headed.
- The suite runs on Windows with a GPU and on Linux without one. `playwright.config.ts` picks the graphics and uses the machine's own Chromium where it has one. Without a GPU the game draws a small picture once a second and the rest keeps real time, so wait for states, never for a number of milliseconds.
- In development, `window.__ev` gives tests a way to read state and stand somewhere. Each area adds its own part to it. It never changes the game's state in a way a player could not.
