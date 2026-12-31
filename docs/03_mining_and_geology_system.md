# 03 · Mining and geology

**Status** — Rewritten on 2026-12-28 for the base game, and built. Where play asked for something else than first planned, the section says what the game does. Requirements: `MIN` in [01](./01_prd.md). Code structure: [07](./07_system_architecture_and_tech_spec.md).

The mine is the most simulated part of the new work. The rock is a mass of separate blocks held together by its own weight, by its shape and by weak bonds along the cracks. Mining is finding which bond to break.

What must be right, in order: **reading the rock, freeing blocks, holding the roof, breathing.** If a track runs late, it ships in that order.

## 1. The hill

One designed hill, described as data. Three depths, each needing something made from the one before.

| Depth | Ground | Ore | How it is won | What the player needs |
| --- | --- | --- | --- | --- |
| **1 · The bog and the cut** | Peat, clay and thin weak shale, in the open beside the stream | **Bog iron**, nodules and a crust under the peat | Dug and picked | The worn pick they start with |
| **2 · The old drift** | Limestone in good beds, with a shale band above | **Hematite**, red bands in beds of ironstone | Undercut, drilled, wedged | A drill and wedges forged from bog iron, and timber where the shale is |
| **3 · The hard ground** | Quartz-veined rock with few joints | **Magnetite** in black pods, with pyrite in it | Fire-setting, then the pick, or a good drill | A second opening to clear the smoke, and a sharp pick. A steel drill makes it quicker |

- The **bog cut** is part of the same hill data and the same rock core. It lies in the open yard, so the player meets the digging rules there first.
- An **old adit** runs 12 m into depth 2, timbered long ago and ending at a bare face. The first hematite lens is about 3 m past it, up the dip. Rust stains on the wall point there.
- Depth 3 lies another 6 to 8 m in and lower, past a fault the player can see and hear.
- An **old air shaft**, choked at its foot, stands above the way to depth 3. Clearing it is one way to bring air.
- The hill is about 40 × 24 × 14 m. The player will move a small part of it. The rest must still be there if they choose another way.
- Clay, sand and fieldstone are dug at the stream. Limestone blocks are the building stone of [05](./05_workshop_building_and_crafting.md).

**Adding an ore, a layer or a hill later is adding data.** No rule may name an ore.

## 2. Blocks and joints

### 2.1 Where blocks come from

Three families of planes cut the rock:

- **Bedding**, dipping 12° to the south-east. Layers of rock begin and end on bedding planes.
- **Two joint sets**, steep and roughly square to each other and to the bedding. The first runs through a layer. The second stops at the first, as cross-joints do.

Each layer has its own spacing for each family, and each plane is moved a little from its regular place by a fixed pseudo-random amount, so the rock looks natural but is always the same. A **cell** is the space between two neighbouring planes of each family. It is the natural block.

| Layer | Bed thickness | Joint spacing | Bond on bedding | Bond on joints | Strength of the rock itself |
| --- | --- | --- | --- | --- | --- |
| Shale | 0.08–0.15 m | 0.25–0.4 m | very weak | weak | 1.5 MPa in tension |
| Limestone | 0.25–0.4 m | 0.35–0.5 m | weak | weak to fair, some clay-filled | 4 MPa |
| Ironstone (hematite) | 0.2–0.35 m | 0.3–0.45 m | weak | fair | 5 MPa |
| Hard rock | 0.4–0.6 m | 0.6–0.9 m | strong | strong, few | 10 MPa |

A limestone block is about 0.3 × 0.4 × 0.45 m and weighs 140 kg. An ironstone block weighs about 120 kg, and **a third of its volume or a little less is ore**, in bands along the bed. The rest is limestone.

Cells are worked out from the plane numbers when they are needed and never stored. Only a block the player has touched becomes an object of its own.

### 2.2 What a touched block is

- a **convex solid**, made of its planes. Chipping adds a plane; it never makes a hollow
- its layer, its ore share and how wet it is
- the **bonds** it still has with each neighbour: area, kind of plane, and how much is broken
- holes drilled in it, and heat damage near a face

Splitting a block gives two blocks. A block below about 4 kg becomes rubble.

### 2.3 Why a block stays, and when it comes

A block is held by what it rests on, by friction where it is squeezed between others, and by its unbroken bonds. After every change near it, the block is tested: if gravity and whatever the player applies can overcome all three in some direction that is free, it moves that way.

So these come out of one rule, and none is a special case:

- **Undercutting.** Remove what is below a block and its weight hangs on side bonds. A thin bond lets go.
- **Prying.** A bar in a crack adds a turning force. It needs a crack to enter and a free side to push toward.
- **Keying.** A block wider at the back than at the front will not come out until its neighbour has.
- **Roof falls**, section 5.

A freed block drops or slides, comes to rest, and lies there. The player breaks big ones with the sledge, by swinging where a plane shows. With no plane to help, a freed block breaks in half across its longest side after a few blows. Three halvings turn a limestone block into **eight building stones of about 17 kg**. Pieces under 25 kg can be carried. Rubble gathers in heaps, each a mass with a composition.

## 3. Reading the rock

The player should be able to plan a cut by looking and listening. There are no outlines, markers or percentages.

**By eye, with the lamp held at an angle:**

- bedding shows as fine bands, joints as dark lines with a slight step
- a clay-filled joint is pale and damp, and the pick goes into it
- **rust stains** run down and along the bedding for about a metre from hidden iron
- pyrite glints brassy, magnetite blue-black
- wet rock is dark and shines

**By compass.** A pocket compass swings within about 4 m of magnetite. Clearing the fallen hood recovers it with the oil pot and temper plate.

**By ear.** A light tap with the hammer sounds the rock behind the point, out to 1.5 m:

| Sound | Meaning | Pitch | Lasts | Caption |
| --- | --- | --- | --- | --- |
| Clear ring | Solid rock | 620–920 Hz | 0.2 s | "It rings clear: sound rock" |
| Dull heavy knock | Ore, or anything much denser | 175–310 Hz | 0.1 s | "A dull, heavy knock: ore, or something as heavy" |
| Drum | A void or an old working behind | 90–165 Hz | 0.45 s | "Hollow behind" |
| Rattle | This slab is loose from what is behind it | 120–210 Hz with 1.5–4 kHz grit | 0.08 s | "It rattles: this piece is loose" |

The sound is worked out from the blocks that are really there: density, distance to the nearest open space, and the broken bonds of the block that was struck. The same probe serves the roof, so a careful miner taps the ceiling.

## 4. Breaking it

### 4.1 The tool in the hand

Every mining tool is a piece with an edge, described by the same few numbers whether the player forged it or found it:

| Property | From |
| --- | --- |
| Hardness at the edge | the piece's own heat treatment, station by station |
| Toughness at the edge | temper, grain, phosphorus, cracks |
| Edge radius | how sharp it was made, and wear since |
| Edge angle and width | its shape |
| Mass | its volume, and its handle |

How it meets rock:

- **Bite.** Each blow removes a volume equal to the energy that reaches the edge divided by the energy the rock needs per volume. A blunt edge spreads the blow and wastes most of it.
- **Wear.** The edge rounds with each blow, slowly while it is harder than the grains in the rock, and quickly when it is not. Limestone hardly wears tempered steel. Quartz wears everything.
- **Chipping.** An edge above about 60 HRC, coarse-grained or high in phosphorus can lose a flake on a hard blow. The colder and harder the rock, the sooner.
- **Bending.** An edge below about 30 HRC turns over on hard rock.
- **The struck end.** Left soft, it mushrooms slowly. Hardened, it can throw chips and crack. A smith leaves it soft.

A flake, a turned edge and a mushroomed head are visible on the piece and stay until it is dressed.

### 4.2 Picking

Hold and release to swing, as at the anvil. The pick bites where it lands:

- in clay, peat and shale it removes ground quickly
- in jointed rock it chips edges and opens joints, and is best used to clear the soft band **under** or **beside** a block. In limestone that takes a point from the wheel: one that was only drawn out at the anvil bounces off, and says so
- into a clean face of good rock it bounces, sparks on quartz, and dulls

Smashing ore straight on turns much of it to dust, which chokes the bloomery. A block that comes out whole is worth about three times as much ore as one that was beaten apart.

### 4.3 Drilling

1. Set the drill's edge on the rock. The prompt says what plane it lies near, in words a miner would use: "along the bed", "across the grain".
2. Strike the head. Hold and release sets the force.
3. **Turn the drill a little between blows** with the wheel. A chisel bit that is not turned cuts a slot and jams. An eighth of a turn is right.
4. Dust packs the hole and slows it. Drawing the drill out clears it. Water from the flask helps.

The hole's depth follows from bite. At Workshop pace a sound drill goes about 4 mm a blow in limestone and under 2 mm in hard rock, so a 90 mm hole takes twenty-odd blows or more than fifty. The sound rises as the hole deepens, and goes dull if the edge has.

### 4.4 Feathers and wedges

1. Two to four holes in a line, 0.15–0.3 m apart.
2. Two half-round feathers and a wedge in each. A wedge brings its two feathers with it.
3. Tap the wedges **in turn**. Each blow adds load at that hole, less each time as the wedge tightens. The note of the tap rises with the load.
4. The rock splits when the load along the whole line beats the strength of the plane through it.

What decides the load needed is the area to be split and the kind of plane:

| The line runs | Load needed |
| --- | --- |
| Along an existing joint or bed | least: only the bond |
| Parallel to one, through the block | about half the rock's own strength |
| Across the grain | full strength, and the break wanders |

One wedge driven far ahead of the others binds or bends. **Wedges from bad iron fail here**, where the player can see why.

A split gives two clean faces, and the freed block drops or can be pried out.

### 4.5 Fire-setting

For hard rock, as it was done for thousands of years. Stack cordwood against the face, light it and leave.

- The outer 0.2–0.3 m of the face heats, swells and cracks. Its strength falls to about a fifth. Quartz suffers most.
- It takes about an hour of the day, six real minutes, or it is done by morning if the player rests.
- It uses up air and fills the drift with smoke. Lighting it in a dead end and staying is how the player gets into trouble.
- Afterwards the face sounds drummy everywhere, and the pick works on it.

## 5. The roof

### 5.1 The rule

Beds above an opening act as beams, lying from wall to wall or from wall to prop. A thick bed spans far, a thin one does not. For the lowest bed over the opening:

$$FS = \frac{2\,t\,\sigma}{\gamma\,W^2}$$

- *t* is the bed's thickness
- *W* is the widest gap between supports at that point
- *γ* is the rock's weight per volume, about 26 kN/m³
- *σ* is the strength of the jointed bed in bending, far below the strength of a solid sample: about 200 kPa for the limestone and 80 kPa for the shale. Soaked rock keeps about two thirds of it

So limestone 0.35 m thick stands to about 2.3 m, and shale 0.12 m thick to about 0.9 m. A timber set cuts *W*. These are the real proportions, and the player can learn them by eye.

It is worked out only when something changes: rock removed, a prop set or knocked, a face soaked.

### 5.2 Warnings

| FS | The player notices | |
| --- | --- | --- |
| above 1.5 | Nothing. The roof rings clear | Safe |
| 1.5 to 1.2 | A trickle of grit now and then. A tapped slab rattles | Time to set timber |
| 1.2 to 1.0 | Steady dust, cracking sounds, props groan | Set a prop now or leave |
| below 1.0 | The two rows above, until 20 s of warning have passed in all. Then a loud crack, and 1.5 s | It falls |

A fall takes the lowest bed over the gap. The next bed up spans a little less, because the walls corbel inward, so falls stop by themselves at a natural arch. The fallen blocks are real blocks: they fill the drift and have to be cleared.

**The game never drops a roof on fewer than 20 s of warning**, even when one blow takes FS from 2 to 0.8. The exception is a prop the player knocks out while it is holding the roof: then the crack comes at once.

### 5.3 If it falls on you

The screen goes dark. You wake at the adit mouth the next morning. The tunnel is blocked, and what you carried is under the rock, where it can be dug out. Tools may be bent.

This must never leave the player with nothing to dig with. **The salvaged pick is still in your hand when you wake.** The rock that buries the rest lands broken, in pieces that can be cleared by hand. The ledger notes what you had heard before it fell.

### 5.4 Timber sets

Two posts and a notched cap, tightened with wedges against the roof. Built with the same steps as other timber work ([05](./05_workshop_building_and_crafting.md)):

1. Measure the height by standing a pole.
2. Saw two posts and a cap. Notch the cap so the walls cannot push the posts in.
3. Stand them, lay the cap, drive the wedges until the timber rings tight.

| Wood | Strength | Before it fails |
| --- | --- | --- |
| Larch | 1.0 | **Talks**: bends and creaks for half a minute or more |
| Oak | 1.8 | Quiet, then breaks suddenly |

Green timber is fine for props. A single prop is quicker than a set and holds one spot. What the hammer or the sledge knocks out is timber again, and lies where it stood.

## 6. Air

The open space is treated as a chain of short lengths of drift joined at their ends. Each has oxygen, smoke and an exchange with its neighbours.

- **Two openings at different heights** make a draught that keeps everything between them fresh. One opening does not reach far: past about 20 m the air goes stale. So the first lens can be worked with one opening, and the hard ground cannot.
- Breathing and the lamp use a little, though far more than in life: a shift is minutes here, not hours. A fire uses a lot.
- Smoke rises and leaves by the higher opening, or stays.

The lamp tells the player:

| Oxygen | Flame | Player |
| --- | --- | --- |
| above 19.5 % | Tall and steady, light to 5 m | Nothing |
| 19.5–17.5 % | A quarter shorter, sooty, unsteady | Slower breath, sounds a little muffled |
| 17.5–15.5 % | A small bead, light to 2 m | Hard breathing, view darkens at the edges |
| below 15.5 % | **Goes out** | 25 s to reach better air, then the same waking at the adit as section 5.3, without a fall |

To clear bad air: open the old shaft, break through between two drifts, or drive a small raise. A cloth door to steer the air is later.

## 7. Damp

Some beds and joints are wet from the start. They drip, shine and darken, and they weaken the roof by the factor in 5.1. Water runs out along the floor. It does not rise, and there is nothing to pump.

## 8. Hauling and dressing

- **Basket**: 25 kg, on the back, hands free. **Barrow**: 80 kg, both hands, needs a cleared floor.
- The player can load ore and waste apart. Waste can be left in worked-out space.
- In the yard, ore is sorted, broken to walnut size, washed and roasted. That is chemistry, so it is in [04](./04_metallurgy_and_smithing_system.md).

One ironstone block of the second depth holds 40 to 60 kg of raw ore, enough for about two smelts. Breaking it up and throwing out the limestone is the first step of dressing.

## 9. Ores

Percent of dry ore by mass. The rest of an iron ore is oxygen, water and carbonate, which leave in the fire.

| | Bog iron | Hematite | Magnetite |
| --- | --- | --- | --- |
| Iron, as dug | 42 | 55 | 60 |
| Waste rock (silica), as dug | 16 | 14 | 12 |
| Waste rock, sorted and washed | 9 | 7 | 5 |
| Sulphur, as dug | 0.06 | 0.10 | 0.60, in pyrite |
| Phosphorus | 0.40 | 0.04 | 0.02 |
| Density, t/m³ | 3.4 | 4.6 | 4.9 |
| Looks | Yellow-brown, knobbly | Red streak, heavy | Black, heavy, pulls a magnet |
| What it teaches | Easy iron that is brittle in the cold | Good iron from careful splitting | The best iron, if it is roasted |

## 10. Controls in the mine

| Input | |
| --- | --- |
| Left mouse, hold and release | Swing, strike or tap: a quick tap sounds the rock, a full swing works it |
| Left mouse with wedges (`4`) | Aim at a drilled hole and tap to seat a wedge, then strike to drive it. Carry the hammer on your belt |
| Right mouse, hold | Lean in close, draw the drill to clear dust, or push with the bar in a crack |
| Wheel | Turn the drill |
| `1` to `5` | Pick or sledge, hammer, drill, wedges, bar: those you brought |
| `Shift` | Fine control |
| `E` | Take, load, set down |
| `L` | Hang or retrieve the lamp, or light prepared wood for fire-setting. Hold to offer the lamp out |
| `Space` | Climb a ledge or out of a hole |

What you bring matters: one long tool in the hands, three small ones on the belt, a basket on the back.

## 11. What proves it

Tests of the rock core state these claims and must hold without a browser:

1. The same blows on the same hill give the same result, block for block.
2. No rock appears or vanishes: hill, loose blocks, rubble and what was hauled add up to the start.
3. A block with its support removed comes down, and the same block with support does not.
4. Splitting along a bed needs less than splitting parallel to it, which needs less than splitting across it.
5. A well-tempered drill goes deeper in 50 blows than a soft one or a brittle one.
6. Limestone stands wider than shale, dry wider than wet, a timbered span wider than a bare one.
7. A roof fall stops at an arch.
8. Two openings clear smoke; one does not.
9. The four sounds are told apart by their numbers for at least 50 sampled places each.
10. The first lens can be reached with salvaged and bog-iron tools. The magnetite cannot be reached without fire or a steel drill.
11. **A drill and three wedges of bog iron at 0.25 % phosphorus survive one whole split along a bed of ironstone**, with light and medium blows. With full blows a wedge can break. The way forward depends on this.
12. After any roof fall the player can dig out what was buried, starting with the salvaged pick alone.
