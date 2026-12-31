# 05 · The workshop: restoring it, and making things in it

**Status** — Rewritten on 2026-12-28 for the base game, and built. Where play asked for something else than first planned, the section says what the game does. Requirements: `WKS` in [01](./01_prd.md).

**The fire is simulated. Building is simple.** A build uses the right materials in the right order, by hand, in a few steps. It does not grade each cut. What a build changes, it changes for a physical reason.

For play, see the [first day in Journey](players-guide.md#your-first-day-on-a-journey). For exact materials and dependencies, use the [build definitions](../src/game/building/builds.ts).

## 1. The ruin

The same room as today, 6.0 × 4.8 m, as it was found. Today's room is the target for the hearth, bench, grindstone, pot and plate, so **most builds move the ruin one step toward something that already exists**. Today's room still has a gap in its roof and a broken gable, and no shutter or pegs. Those finished parts are new, for the Journey. Free forge keeps its gap.

| Part | As found | Effect |
| --- | --- | --- |
| Hearth | A pit in rubble under a 0.9 m stump of chimney. The hood has come down on it | No fire until the stones are lifted off ([06](./06_gameplay_loop_progression_and_originality.md) section 2). Then orange heat at best: forging works, welding does not |
| Bellows | Patched, working | As today |
| Anvil, stump, tub, tongs, hammer | Usable | As today |
| Roof | A hole over the bench corner | Draught: bars in the air cool about a fifth faster. Light comes in. Drips are for later |
| Bench | Two legs and a split top. The vise screw is good | No vise work |
| Grindstone | The wheel is sound, the frame is rotten | No grinding |
| Oil pot, temper plate, magnet | Magnet on its chain. Pot and plate buried | Water quench only. Tempering over the coals by eye |
| Door and shutter | Gone | Part of the draught |
| Yard | Overgrown. Stream, a woodpile, a gate with a letter box | Work happens on the ground |

### 1.1 What is there at the start

[Starting items](../src/core/journey/start.ts) include loose tools and the salvage recovered by clearing the hearth.

| Where | What |
| --- | --- |
| On the floor | A worn pick with an ash handle, hammer, sledge, hardy, eye punch, drift, nail plate and basket |
| In the rack | Two old bars, 300 and 260 mm long, both 24 mm square |
| On the wall | Pry bar, wood saw, axe, wood chisel, drawknife, water flask and lamp |
| In the yard | 300 kg cordwood, 30 kg charcoal, 200 kg slate, a brick mould, 80 kg old brick, 400 kg fieldstone, 30 kg clay and 15 kg sand |
| Under the fallen hood | Temper plate, oil pot and compass |

Oil and the bench tools come with the working stations. The tuyere and small bellows are part of the bloomery. None of these needs a separate search.

## 2. Materials

| Material | From | Notes |
| --- | --- | --- |
| Fieldstone | The yard and stream | As found |
| Building stone | Limestone blocks from the old drift, wedged out and broken down with the sledge ([03](./03_mining_and_geology_system.md)) | About 17 kg each, eight from a block. A ragged split gives rubble |
| Clay, sand | Stream bank | Clay with sand and crushed old brick from the yard stands fire |
| Firebrick | Clay pressed in a mould, dried a night, fired in the roast pit | Needed wherever the fire touches. Limestone there crumbles |
| Lime mortar | Limestone burned overnight in the roast pit, slaked, mixed with sand | Sets overnight |
| Larch, oak, ash | Logs from the edge of the wood | Section 4 |
| Nails, brackets, hinges, hoops | The anvil | Section 6 |

Everything is carried: in the hands, in the basket, or in the barrow.

## 3. Hearth and chimney

### 3.1 The rule

A hot column of gas in a chimney pulls air through the fire. The pull grows with the height of the chimney:

$$\Delta P = \rho_{out}\,g\,h\left(1-\frac{T_{out}}{T_{flue}}\right)$$

More pull means the bellows' air burns more fuel, deeper in the bed. The hearth model already turns air into bed temperature. The build sets the top of that curve:

| Hearth | Chimney | Firepot | Bed at a steady rhythm | Bed blown hard | What it allows |
| --- | --- | --- | --- | --- | --- |
| **The ruin** | 0.9 m | Open pit, 8 cm | 1250 K | 1350 K | Forging, hardening |
| **Rebuilt** | 3.0 m | Firebrick, 14 cm | 1420 K | 1575 K | Reworking blooms, steeling. A weld only while blown hard, and hard to hold |
| **Finished** | 4.5 m | Firebrick, 18 cm | 1530 K | 1720 K | Welding and folding at a steady rhythm |

- The finished hearth has **exactly** the numbers of today's hearth.
- Between the rows it is continuous: each half-metre of chimney adds about 50 K at the top, if the pot is deep enough to use it. A tall chimney over a shallow pot stops at 1400 K.
- A shallow pot also lets raw air reach the steel, so it scales faster.
- The chimney can be stopped at any course and used.

*Simplified:* in life a deep pot and good bellows do more of this than the chimney, and a smith can weld under a plain hood. Here the chimney carries more of it, because it is what the player raises stone by stone.

### 3.2 Building it

1. **Clear** the rubble to uncover the temper plate, oil pot and compass.
2. **Firepot.** Set firebricks in clay round the tuyere. Dry it with a small fire before a big one, or it cracks and must be patched.
3. **Hood and flue.** Lift a stone, spread mortar, set it, tap it down. One course of 0.3 m at a time. The player sets the building stones at the corners, two or three to a course, and the fieldstone between them follows.
4. **Wait a night.** A full fire on wet mortar blows the joints. They can be repointed.

## 4. Timber

| Wood | Good for | Character |
| --- | --- | --- |
| **Larch** | Roof, shelves, bins, mine props | Light, easy to saw, creaks before it breaks |
| **Oak** | Bench, frames, posts that must last | Heavy, strong, breaks without warning |
| **Ash** | Handles | Springy. Splits straight |

- **Fell and buck** at the wood's edge: a few axe strokes, then the saw. A tree gives about 300 kg. After the first, felling another costs a stretch of the day and not every stroke.
- **Saw** on trestles to length or into planks. The stroke is the bench saw's: push, release.
- **Season.** Green wood dries under cover in about four nights, two beside the chimney. It lightens, and rings when knocked.
- **Green wood is fine** for props, clamps, trestles and firewood. In joints it shrinks and works loose. A green handle lets go of its head.
- A drying rack holds more and keeps it straight.

**Joining** is three moves: cut the joint (a few strokes of the saw), fit it, and fix it with a peg or nails. Pieces that need iron need iron the player forged.

## 5. What can be built

Check Plans in the ledger for the materials and work still needed. Some jobs need earlier repairs. Clear the hearth before starting the 14 cm firepot, 3 m chimney or steeling box. Fit the 14 cm firepot before the 18 cm upgrade or temper plate. Raise the 3 m chimney before extending it to 4.5 m.

| Build | Made of | What it changes |
| --- | --- | --- |
| **Yard** | | |
| Charcoal clamp | 300 kg cordwood, covered with earth | Charcoal ([04](./04_metallurgy_and_smithing_system.md)) |
| Roast pit | 120 kg fieldstone | Roasting ore, burning lime, firing brick |
| Bloomery | 60 kg fieldstone, 120 kg clay, 60 kg sand. Dry the shaft with a small fire | Iron |
| Barrow | Larch, an oak wheel, two iron pins | 80 kg a trip |
| Drying rack | Larch | Straight, dry timber |
| **Hearth** | | |
| Firepot, 14 cm | 24 firebricks, clay | Section 3 |
| Firepot, 18 cm | 12 more firebricks, clay | Section 3 |
| Hood and chimney to 3.0 m | 20 building stones, fieldstone, mortar, two iron straps | Section 3 |
| Chimney to 4.5 m | 12 building stones, fieldstone, mortar | Section 3 |
| **Bench corner** | | |
| Roof | Larch purlins, three planks for the gable, the stacked slates, 20 nails | Ends half the draught |
| Workbench | Two oak posts, four oak planks and one oak beam | Saw, file, drill, stones |
| Grindstone frame | Oak, a forged crank with a bend and an eye | Grinding |
| Door and shutter | Larch, two strap hinges with eyes, nails | Ends the draught |
| **Steel corner** | | |
| Oil pot | Recovered pot and one oak plank for its stand | Gentle quench |
| Temper plate | The plate from under the hood, on the rebuilt hearth's shoulder | Even tempering |
| Steeling box | 20 kg clay and 10 kg sand | [Carbon uptake depends on heat](04_metallurgy_and_smithing_system.md#6-steel) |
| **Storage** | | |
| Bar rack | Two oak posts and two brackets | Bars and blades |
| Tool rack | One oak plank | Tools on the wall |
| Shelf | A larch plank, two brackets | Small things, up to 15 kg |
| Ore bin, charcoal bunker | Larch, nails | Loose stuff off the floor, and dry |
| Pegs over the hearth | There from the start, empty | The end of the Journey ([06](./06_gameplay_loop_progression_and_originality.md)) |
| **Mine** | | |
| Timber set, single prop | Larch or oak, wedges | Holds the roof ([03](./03_mining_and_geology_system.md)) |

### 5.1 Placing

- **Fixed work** includes the hearth, chimney, roof, door and stations. The yard has marked construction spots for the bloomery, roast pit, clamps and barrow. The finished barrow rolls.
- **Racks, shelves, bins** go where the player wants. The piece is shown in the hands' reach in its own material, faint, and settles where it would rest. If it cannot go there, it says why: "It would block the door."
- Hang tool racks and shelves on walls. Stand the bar rack against a wall. Drying racks, bins and bunkers need floor space. Keep access to the door and stations clear.
- With empty hands, use `Shift + E` to take down movable furniture and recover its materials. You can cancel a marked or partly built piece. Empty a completed holder first. Fixed structures stay put.

### 5.2 Steps, not a bar

A build is a short list of physical acts on parts that are visibly there: lift this post, set it, peg it. It can be left half done and stays half done. The ledger's drawing shows what is still missing.

## 6. Making things at the forge

### 6.1 Parts and sets

| Part | Forged as | Set |
| --- | --- | --- |
| Nails | A point drawn on the bar's end, parted, then headed in the nail plate, which is one step | 20 from one bar |
| Bracket | A flat bar bent square, two holes | 2 |
| Strap hinge | A flat bar, punched eye, holes, with a bent hook | 2 |
| Wedges and feathers | A taper, and a half-round | 3 and 6 |
| Pins, straps, crank | As their shape | 1 |

**Forge the first one for real.** If more are wanted, the smith makes the rest to match it: it costs the iron and [two hours](../src/core/journey/sets.ts), and they come out **as good or as bad as the first**. A set of soft wedges is a set of soft wedges.

### 6.2 Tools

| Tool | Shape | Wants | Goes wrong as |
| --- | --- | --- | --- |
| **Drill** | Bar, flared chisel edge | Hard point, tempered straw to bronze. Soft head | Blunts, or loses a corner |
| **Wedge** | Even taper | Tough, not hard. Low phosphorus | Snaps, or bends |
| **Gad and chisel** | Point or edge | As the drill | As the drill |
| **Pick** | Two tapers and a drifted eye. From one bar, a light one of 1.2 kg | Hard points, soft eye | Eye splits, points roll over |
| **Pry bar** | Long, a bent foot | Tempered blue | Takes a bend |
| **Knife and other blades** | As today, straight | Hard all through, tempered bronze, and an edge ground on the wheel | Bends under the hammer, and is struck straight again. Bent like a hook, it is one |

Each comes with a guide at the anvil and a page in the ledger. Guides only advise, as today. **Any piece can be used as a tool.** What it does depends on what it is, so a badly shaped drill is still a drill, only a bad one.

The player starts with the salvage in section 1.1. Hammers and sledges need more iron than one bar holds, so the found ones serve.

### 6.3 Handles

**For an eye** (the pick, and a found hammer that works loose):

1. Split an ash billet along the grain.
2. Shave it: strokes with the drawknife until it fills the eye. The prompt says tight, loose or right.
3. Drive the head on and set a wedge.

**For a tang** (knife and other blades):

1. Drill a block of ash or oak.
2. Warm the tang and burn it in, with the blade wrapped wet so it keeps its temper.
3. Pin it, or peen the end.

A green or badly fitted handle works loose with use: first a rattle, then the head turns, then it comes off. It can be wedged again. This is a simple form of milestone M7 in [09](./09_end_to_end_smithing_plan.md), and replaces the decorative grip in a Journey.

### 6.4 Wear and dressing

- An edge rounds with use, and a struck head spreads. Both show.
- **Dress it** at the grindstone while there is hard metal left. After that, back to the fire: forge the edge out, harden and temper it again. Grinding shortens the tool. Forging it out thins the body instead and loses only scale, so **the salvaged pick can always be made sharp again**.
- Nothing breaks from a counter reaching zero. It breaks when a blow is more than that piece can take.

## 7. Storage

There is no inventory screen. Things are where they were put.

- **Hands** hold one thing, up to a green post of 50 kg. **Belt**: three small tools. **Back**: a basket of 25 kg.
- Racks have places that fit what they are for. A shelf holds what fits on it.
- Ore, charcoal, sand and nails are **heaps**: a mass and a make-up, seen as the level in a bin or basket.
- A hot bar can be laid down but not racked. It keeps cooling where it lies.
- Looking at a thing says what it is in a few words: "Bar, second smelt, folded twice". The rest is in the ledger.

## 8. The working day

Slow things need nights, not waiting. The player starts several and then goes mining.

| Job | Time |
| --- | --- |
| Charcoal clamp | 2 nights |
| Mortar, new clay, bricks to dry | 1 night each |
| Lime burning, brick firing, steeling | 1 night each |
| Seasoning timber | 4 nights, 2 by the chimney |
| Roasting ore, fire-setting | About an hour of the day, six real minutes |

Resting is on the cot in the smithy, at any time. See [06](./06_gameplay_loop_progression_and_originality.md).

## 9. What proves it

1. The hearth built to 4.5 m with an 18 cm pot gives the same bed temperature as today's hearth at every air flow, exactly.
2. More chimney never makes a cooler fire. A shallow pot caps it.
3. The ruin cannot reach 1450 K whatever the rhythm.
4. Every build can be completed from materials obtainable before it. A test walks the whole graph from the starting salvage.
5. Materials add up: what a build used is what taking it down returns, less mortar and pegs.
6. A set matches its first piece in hardness, chemistry and shape.
7. A placed thing never blocks the door, a station or the player.
8. Anything half built, stored or worn is the same after a reload.
