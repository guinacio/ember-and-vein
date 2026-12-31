# 00 · Ember & Vein: vision and index

*A tactile study in stone, iron, and ash*

**Scope** — The base game described in [19](./19_base_game_plan.md). The original, larger designs for 00–07 are in Git at `17f22bd`. Use that revision for old section references that predate the 2026-12-28 rewrite.

Ember & Vein is a first-person mining and smithing simulator for desktop browsers. You take over a ruined smithy below an old mine. You read the rock, split ore out of the hill, smelt it, and hammer the bloom into bar. You forge that bar into the tools that take you deeper, and rebuild the smithy as you go. Nothing is made by pressing a button and waiting for a bar to fill.

## What to read now

- **Playing** — [Player’s guide](players-guide.md) for controls, saves and a route through each mode. [Development](development.md) for running and testing the game.
- **Design** — [01](01_prd.md) sets acceptance targets. [02](02_art_and_audio_direction.md) sets the visual and sound direction. 03–07 explain the systems. For exact rules, check the linked code and tests.
- **History** — [19](19_base_game_plan.md) records the approved scope and [20](20_design_choices.md) the choices made during implementation. [PR #25](https://github.com/guinacio/ember-and-vein/pull/25) brought Journey to main. [PR #26](https://github.com/guinacio/ember-and-vein/pull/26) followed with the exterior and construction art pass.

Two P1 targets remain outside the playable loop. Corin supplies a graver and blank, but you cannot cut and stamp a touchmark. Saves are local to the browser with no player-facing file transfer.

## Two ways to play

| Mode | What it is |
| --- | --- |
| **Journey** | Restore a ruined smithy with a worn pick and two old bars. Dig bog iron in the yard and work the seams in the hill. Hanging a blade of your own smelt over the hearth ends the story. You can keep working, including on any unfinished commissions |
| **Free forge** | A working smithy at dusk with an endless supply of mild and high-carbon bar |

Each mode has its own save.

## Pillars

When two ideas compete, the one that serves these better wins.

1. **Material truth.** Rock, iron, wood and fire behave by simplified real laws. If the game says a tool broke, there is a cause a smith would name.
2. **Read it, don't look it up.** The state of things shows in colour, sound, shape and smoke. Words say what a person standing there could notice. Numbers appear only where a tool would give them.
3. **One world, one cause.** Systems share the same objects. Sulphur left in the ore tears the bar on the anvil. A soft drill point blunts in the rock. The chimney you built sets the heat you can weld at.
4. **Tools make tools.** Every new ability comes from something you made. There are no levels, points or recipes to unlock.
5. **Marks stay.** Dents, cuts, repairs and choices remain on the piece and in its record.

## How real, and where it stops

The user's direction is authentic, simulated mining, and crafting that is simpler without being basic.

| Area | Depth |
| --- | --- |
| Mining | **Simulated.** Real blocks and joints, drilling, wedging, roof load, air |
| Fire, smelting and heat | **Simulated.** Air, fuel and chimney set the temperature; chemistry carries through to the bar |
| Forging and heat treatment | **Simulated**, as today, plus bends and eyes |
| Building, timber, joinery, handles | **Hands-on but simple.** A few physical steps for each piece, right material and right order, with no scoring of each cut |
| Time | **Shortened.** Slow jobs finish when you rest |

Where a real process is shortened or simplified, its design doc says so.

## What is in the base game, and what is later

| In the base game | Later |
| --- | --- |
| One designed hill: bog iron, hematite, magnetite | More ores: copper, tin, zinc, siderite. More hills |
| Charcoal | Coal and coke |
| Bloomery iron, folded bar, steel made in a charcoal box | Crucible steel, casting, bronze, brass, pattern welding |
| Picking, drilling and wedging, prying, fire-setting | Quicklime splitting, rails and carts, hoists |
| Roof load, timber sets, bad air, damp | Flooding, pumps, firedamp |
| Hearth, chimney, bloomery, bench, grindstone, storage, roof | Waterwheel, trip hammer, moving the heavy stations |
| Water and oil quench, tempering by colour | Clay-coated quench, brine, etching |
| Four commissions, a letter box, a ledger, Corin’s gift | Cutting and stamping a touchmark, more commissions, characters in person, trade and money |
| Day and night | Weather and seasons |

**Later things need no code now.** They need the base game not to stand in their way: ores, layers, builds and commissions are data, and composition is a record that can gain elements.

## Shared facts

Every doc uses these. Code constants win if they ever differ: `src/contracts/constants.ts`.

- **Scale.** One unit is one metre. Eye height 1.68 m. Anvil face 0.78 m.
- **Temperature.** Kelvin inside, shown by colour: 750 K faint red, 1073 K cherry, 1273 K orange, 1473 K lemon, 1623 K white. The HUD may give °C where a prompt already does.
- **A bar.** 300 × 24 × 24 mm, 1.36 kg. One good smelt makes one to three, by the ore.
- **Composition.** Mass percent of carbon, sulphur, phosphorus and slag; the rest is iron. Written `{ c, s, p, slag }`.
- **Thresholds in finished iron.**

  | | Harmless below | Clearly felt | Ruinous above |
  | --- | --- | --- | --- |
  | Sulphur: tears when hot | 0.03 % | 0.05 % | 0.10 % |
  | Phosphorus: snaps when cold | 0.08 % | 0.12 % | 0.30 % |
  | Slag: splits along the bar | 2 % | 4 % | 8 % |
  | Carbon: hardens in a quench | above 0.3 % partly | above 0.5 % well | above 0.9 % brittle |

- **Clock.** One real minute is ten minutes of the day in a Journey. Heat, blows and rock always run in real seconds. Free forge stays at dusk.
- **Pace.** *Workshop*, the default, speeds up heating (3.5×) and drilling (8×). *Realistic* uses the baseline rates.
- **Simulation.** Fixed 20 Hz steps in workers. Same input, same result, at any frame rate.
- **Browser target.** 60 frames a second at 1080p on a mid-range laptop. Budgets are in [docs/07](./07_system_architecture_and_tech_spec.md).

## The loop

```mermaid
flowchart LR
    Hill["The hill<br/>read, drill, split, timber"] -->|raw ore, stone, clay| Yard["The yard<br/>dress, wash, roast, burn charcoal"]
    Yard -->|dressed ore, charcoal| Smelt["Bloomery and stump<br/>smelt, consolidate, fold"]
    Smelt -->|bar and its chemistry| Forge["Hearth and anvil<br/>forge, harden, temper, grind"]
    Forge -->|drill, wedges, pick, bar| Hill
    Forge -->|brackets, nails, hinges| Shop["The smithy<br/>chimney, bench, racks, roof"]
    Shop -->|more heat, more tools| Smelt
    Forge -->|a tool that must work| Jobs["Four commissions"]
    Jobs -->|knowledge, salvage| Shop
```

## The documents

| Doc | Read it for |
| --- | --- |
| [01 · Product requirements](./01_prd.md) | Scope, requirements with acceptance checks, measures of success |
| [02 · Art and audio](./02_art_and_audio_direction.md) | How it looks and sounds, and how sound carries information |
| [03 · Mining and geology](./03_mining_and_geology_system.md) | The hill, blocks and joints, extraction, the roof, air |
| [04 · Smelting and smithing](./04_metallurgy_and_smithing_system.md) | Ore to bar to steel, and what chemistry does at the anvil |
| [05 · Workshop and crafting](./05_workshop_building_and_crafting.md) | The restoration, chimney draft, timber, storage, tools and handles |
| [06 · Journey](./06_gameplay_loop_progression_and_originality.md) | Progress, the first ten minutes, commissions, ledger, time |
| [07 · Architecture](./07_system_architecture_and_tech_spec.md) | Layers, workers, contracts, saves, budgets, tests |
| [19 · Base game plan](./19_base_game_plan.md) | Decisions, tracks, briefs, gate |
| [20 · Design choices](./20_design_choices.md) | Every choice made on the way that the user did not make, with the other options. [With a search and filters](./20_design_choices.html) |
| [21 · The six briefs](./21_track_briefs.md) | Archived assignments for the first wave of the base game |

Docs 08–18 record the forge milestones. [09](./09_end_to_end_smithing_plan.md) gives the original numbering. Work crossed milestone boundaries. The forge includes parts of M2 (set-down and shoulders) and M4 (straight cuts on the hardy), bending and eyes, simple handles and piece records. See [development](development.md#what-the-simulation-models) for what remains.
