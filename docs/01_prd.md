# 01 · Product requirements

**Status** — Rewritten on 2026-12-28 for the base game. Parent: [00](./00_master_index.md). Plan: [19](./19_base_game_plan.md).

## The problem

Crafting games mostly do one of two things. Some turn ore into a sword with a click and a progress bar, so the material has no character. Others simulate a lot but explain little, so the player fails without learning why.

Ember & Vein sits between them. The simulation decides what happens, and the game's job is to let the player see and hear why.

## Who it is for

| Player | Wants | What we owe them |
| --- | --- | --- |
| **The realism player**: watches smiths, miners and primitive-technology makers | Cause and effect that holds up | Real methods in the right order. Failures with a real cause |
| **The craft player**: likes calm, tactile process games | Rhythm, a workshop that becomes theirs, things to be proud of | Work that is good to repeat, visible change, no punishment for trying |
| **The browser player**: opens a link in a break | To be doing something real within a minute | No install, quick load, saves that can be trusted, Free forge one click away |

## What a finished base game means

The intended playtest covers the whole loop. A player should be able to do all of this unaided. The list is one test route. In play the old bars can supply the first drill and wedges, and the [ending](06_gameplay_loop_progression_and_originality.md#1-how-it-goes) checks the blade independently of the four jobs.

1. Dig bog iron and smelt it into a bar.
2. Forge a drill and wedges from that bar and split hematite with them.
3. Rebuild the hearth until it can weld.
4. Satisfy four villagers, each by finding out why a tool failed and making one that does not.
5. Reach the magnetite, make steel, and hang their own blade over the hearth.

Target length is six to ten hours, playable in sittings of fifteen minutes or more.

## Requirements

P0 and P1 record the original priorities. “Today” refers to Free forge at the start of base-game work. These are acceptance targets. See [the index](00_master_index.md#what-to-read-now) for current scope.

### Mining (`MIN`) · design in [03](./03_mining_and_geology_system.md)

| ID | Requirement | P | Accepted when |
| --- | --- | --- | --- |
| MIN-1 | The hill is a mass of real blocks cut by bedding and joints | P0 | The player can dig anywhere in it. Removed rock leaves the shape of the blocks that left. The same blows give the same hole |
| MIN-2 | Rock can be read | P0 | Bedding, joints, ore stains and damp are visible by lamplight. Tapping gives four distinct sounds: sound rock, ore, a void, a loose slab |
| MIN-3 | Picking and undercutting | P0 | Chips come off soft or cracked rock. A block with its support cut away comes down whole |
| MIN-4 | Drilling and wedging | P0 | Two to four holes and wedges driven in turn split a block along the line, with less effort along a natural plane than across it |
| MIN-5 | The forged piece is the tool | P0 | The same drill shape bites deep when well tempered, blunts when soft and chips when too hard. The difference shows in the hole, the sound and the edge |
| MIN-6 | Roof and timber | P0 | A span too wide for its rock warns, then falls. A timber set placed in time prevents it. Shale needs timber sooner than limestone |
| MIN-7 | Air | P0 | The lamp flame shrinks in bad air before the player is in danger. A second opening clears it |
| MIN-8 | Fire-setting | P1 | A fire against hard rock, left overnight, makes it soft enough to pick, and fills a dead end with smoke |
| MIN-9 | Damp | P1 | Wet rock drips and shines, and its roof stands less |
| MIN-10 | Hauling | P0 | Broken rock and ore lie where they fell and must be moved by basket or barrow |

### Smelting and smithing (`SMT`) · design in [04](./04_metallurgy_and_smithing_system.md)

| ID | Requirement | P | Accepted when |
| --- | --- | --- | --- |
| SMT-1 | Charcoal burning | P0 | A clamp burns over two nights. Its smoke tells when to close it. Opened too early or too late, it gives less |
| SMT-2 | Ore dressing | P0 | Sorting and washing raise yield. Roasting drives off sulphur, and the smoke shows when it is done |
| SMT-3 | Bloomery | P0 | Air, charge and time decide yield and carbon. A good smelt takes about five minutes of tending and gives one to three bars, by the ore |
| SMT-4 | Consolidating and folding | P0 | Light blows first, then firm ones at welding heat, drive out slag. Struck too hard too early, the bloom breaks up. Each fold lowers the slag |
| SMT-5 | Steel from iron | P0 | Bars packed in charcoal overnight gain carbon, thin bars faster than thick ones |
| SMT-6 | Chemistry reaches the anvil | P0 | High sulphur tears a bar worked hot. High phosphorus snaps it cold. High slag splits it lengthwise |
| SMT-7 | Bends and eyes | P0 | A hot bar bends over an edge or round the horn, and can be straightened. An eye can be punched and drifted. A straight bar behaves exactly as today |
| SMT-8 | Forging, quench, temper, bench and grindstone | — | Today |
| SMT-9 | A blade can be finished by a guide | P0 | The round 6 findings are fixed, and a playtester takes a knife from stock to 80 % fit |

### Workshop and tools (`WKS`) · design in [05](./05_workshop_building_and_crafting.md)

| ID | Requirement | P | Accepted when |
| --- | --- | --- | --- |
| WKS-1 | The ruin can be restored | P0 | Every build in docs/05 can be made from materials the player gathered, in a few physical steps, and changes something the player can feel |
| WKS-2 | Chimney and firepot set the heat | P0 | A hearth with a stub chimney cannot reach welding heat. Each metre of chimney raises the fire. The finished hearth equals the one in Free forge |
| WKS-3 | Timber | P0 | Logs are sawn to length. Green wood suits mine props but not joints or handles. Wood seasons under cover |
| WKS-4 | Storage is physical | P0 | Tools and bars rest on racks, shelves, bins and the floor, and are there after a reload. There is no inventory grid |
| WKS-5 | Handles | P0 | A tool with an eye takes a shaped, wedged handle. A blade takes a handle on its tang. Green wood works loose |
| WKS-6 | Tools wear and can be dressed | P0 | A blunt drill cuts slower and can be made sharp again at the hearth or grindstone |
| WKS-7 | Sets | P1 | After forging one nail, wedge or feather, the player can make more like it for iron and time |

### Journey (`JRN`) · design in [06](./06_gameplay_loop_progression_and_originality.md)

| ID | Requirement | P | Accepted when |
| --- | --- | --- | --- |
| JRN-1 | Two modes | P0 | The title offers Journey and Free forge. Free forge plays and saves as it does today, plus the round 6 fixes |
| JRN-2 | Four commissions | P0 | Each starts from a broken tool that can be examined and ends with the player's tool in real use. The outcome follows from the piece, not from a checklist |
| JRN-3 | The ledger | P0 | `Tab` opens a book with open work, what the player has found out, plans for builds, and the record of each piece |
| JRN-4 | Record of each piece | P0 | A finished piece can say which ore, smelt, folds, heats and quench it came from |
| JRN-5 | Rest and time | P0 | Light follows the clock. Resting moves to morning and finishes slow jobs |
| JRN-6 | A first ten minutes that teaches by doing | P0 | A new player clears and lights the hearth, forges something and finds the bog without a pop-up tutorial. Each key is named where it is first needed, never in a list to learn beforehand |
| JRN-7 | The ending | P0 | Hanging a blade of your own steel over the hearth closes the Journey, and play can go on |
| JRN-8 | Touchmark (cutting and stamping deferred) | P1 | The player cuts a simple mark into a punch and stamps it on their work |

### Whole game (`SYS`)

| ID | Requirement | P | Accepted when |
| --- | --- | --- | --- |
| SYS-1 | Saves | P0 | Everything the player changed is there after a reload, including the mine. A save that cannot be read is never overwritten or deleted |
| SYS-2 | Sound carries information | P0 | Each sound the player must act on also has a visible sign or a caption |
| SYS-3 | Captions | P1 | Captions for working sounds are on by default. Heat and temper colours are always named in words where they matter |
| SYS-4 | Speed | P0 | The budgets in [docs/07](./07_system_architecture_and_tech_spec.md) hold in the smithy, the yard and the mine |
| SYS-5 | Moving a save between machines (deferred) | P1 | A Journey can be written to a file and read back |

## Out of scope

The later list in [docs/00](./00_master_index.md). It is closed for the base game: adding to scope needs the user's decision, recorded in docs/19.

## Controls

Use the [player’s guide](players-guide.md#controls) for bindings at each station. These are the conventions for designing new interactions.

| Input | Common uses |
| --- | --- |
| `W A S D`, mouse | Walk, look |
| `E` | Use what you look at, take, put down |
| Left mouse | Hold and release to swing. Click to pump the bellows or seat a wedge |
| Right mouse | Hold to lean or tilt. At the bloomery click to charge charcoal |
| Wheel | Fine adjustment of what you hold |
| Number keys | Select tools in the mine, blow strength at the anvil or cuts in the Free forge preview |
| `Shift` | Fine control, zoom or a second action with `E`, depending on the station |
| `Tab` | Journey ledger |
| `Esc` | Pause and free the mouse |

A new station uses these before it invents a key.

## How we will know it works

Targets for first-time players who have not seen the docs. [PR #25](https://github.com/guinacio/ember-and-vein/pull/25) used a scripted Journey for the full run. A human playthrough is still needed to assess pacing and whether players can find their way unaided.

| Measure | Target |
| --- | --- |
| Lights the fire and shapes hot iron within ten minutes | 8 of 10 |
| Makes a first bar from their own ore within ninety minutes | 7 of 10 |
| Can say why a tool or bar failed, in their own words | 7 of 10 failures |
| Finishes a blade by a guide | More than half of those who try. Round 6: none of five |
| Finishes a Journey | At least one full run before `main`, then most of those who pass the second depth |
| Rating | 4 of 5 or better. Round 6 averaged 2.8 |
| Lost progress | Never |

## Main risks

| Risk | What we do |
| --- | --- |
| **Scope.** Mining, smelting and building at once | Closed later list, simple building, P1 items that can move, one gate per track |
| **Opaque realism.** Players fail and cannot tell why | Every failure needs a sign before, during and after. The ledger writes down what was seen. Playtests count "can say why" |
| **Drudgery.** Real mining is mostly repetition | One ore block feeds about two smelts. Repeat work can be done as a set. No step is only waiting |
| **Speed.** Rock geometry and a yard in a browser | Budgets checked in every PR's browser test, and by the lead on real hardware |
| **The forge gets worse.** Bends touch the shape code | A straight bar must give identical results. Free forge's tests stay as they are |
