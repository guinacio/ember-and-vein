# 20 · Design choices the user did not make

**Status** — A running list, started on 2026-12-28 at the user's request: every taste or design decision met while building the base game that was not in the user's own words, with the other options that were considered. The user's own decisions are in [docs/19](./19_base_game_plan.md).

Numbers follow the order in which things were decided. Anything here can be reversed by the user. **Cost to change** says how hard that is once code exists: *low* is data or text, *medium* is one track's work, *high* reaches several tracks or old saves.

## Shape of the game

| # | Chosen | Other options considered | Why this one | Cost to change |
| --- | --- | --- | --- | --- |
| 1 | The hearth, anvil, tub, bench and grindstone stay where they are; only furniture is placed freely | Move everything, as the old docs/05 wanted; or fixed places for furniture too | Moving the anvil reworks cameras, reach, bar poses and every browser test | High |
| 2 | The yard is in the smithy's scene, the mine is a separate one, swapped at a bend in the adit | One continuous world; or a fade between all three | The yard shows through the door already. The mine needs its own light and draw budget | High |
| 3 | A Journey is six to ten hours | Two to three hours; or twenty and more | Long enough for four commissions and three depths, short enough to finish and to test | Medium |
| 4 | The ending is hanging your own blade over the hearth, on pegs the old smith left empty | A last commission; a sale; no ending | It closes on the player's own work and needs no new system | Low |
| 5 | Free forge keeps its own save, untouched | One save for both; or turn old saves into Journeys | An old save cannot be harmed | Medium |
| 6 | Later things (copper, coal, waterwheel, weather and so on) are a closed list | Leave the list open for agents to pick from | docs/01 named scope creep as the main risk | Low |
| 23 | The ruin is today's room, broken: every build moves it toward the finished smithy | A new, larger site; or a ruin that can be rebuilt in any shape | The finished room, its art and its tests exist. The hearth ends at exactly today's numbers | High |
| 24 | Nothing is locked: a player lacks a thing or knows too little, never a level | Unlock builds or tools in order; or chapters | It follows "tools make tools" | Medium |
| 25 | There is no state from which the Journey cannot be finished, and a test proves it for materials and tools | Allow a lost game; or a reset button | A long game with one save must not dead-end | Medium |
| 26 | Real damage is on in a Journey and stays off in Free forge | Off in both; or ask at the start | The commissions rest on things breaking for a reason | Low |
| 50 | Free forge gets the round 6 fixes, but not bends, eyes or chemistry | Turn everything on in both; or freeze Free forge completely | The user asked for Free forge as it is today, and for the fixes. One flag can turn the rest on | Low |
| 51 | Today's room is still partly a ruin, with a hole in its roof. The whole roof, gable, shutter and pegs are new and only in the Journey | Repair Free forge's room too; or leave the Journey's roof open | Free forge's look was approved as it is | Low |

## The mine

| # | Chosen | Other options considered | Why this one | Cost to change |
| --- | --- | --- | --- | --- |
| 7 | Three depths: bog and shale, limestone with hematite, hard rock with magnetite | Two depths; or the five strata of the old docs/03 | Each depth teaches one method and needs the tool from the one before | Medium |
| 8 | Drills have a single chisel bit | A cross-shaped star bit, as the old docs said; or a drill that is not really forged | The forge can only make convex outlines, and chisel-bit hand drills are historically real | High |
| 9 | The roof follows a beam rule: thickness and strength against span | A stability score per stratum, as the old docs; or full forces on every block | Real proportions from one formula that can be tested | Medium |
| 10 | The game never drops a roof without 20 s of warnings, unless the player knocks out the prop | No promise; or a longer one | Failure has to be readable | Low |
| 11 | Fire-setting is done by resting overnight or in about six real minutes | Real time only; or instantly | Miners did leave fires overnight | Low |
| 12 | No stamina | Stamina that limits swings, as the old docs | Weight and wear already limit the player, and a stamina bar is not something a person can see | Low |
| 13 | Haul by basket and barrow | An ore cart on rails; or ore that goes straight to a store | Old, simple and enough for these amounts | Medium |
| 14 | One ore block feeds about two smelts | Less ore for each block, so more digging; or more | Every block matters, without repetition | Low |
| 15 | The compass is found, not made | Buy it; or leave it out | It rewards looking around, and no one could forge one here | Low |
| 27 | Loose blocks and rubble stay where they fall and must be hauled | Rubble that vanishes; or heaps that shrink by themselves | Mass has to add up, and hauling is why the barrow matters | Medium |
| 28 | Smashing ore wastes about two thirds of it; a whole block keeps it all | Same yield either way | It gives careful work its reward | Low |
| 29 | Running out of air also wakes the player at the adit, after 25 s in the dark | A blackout with no grace; or only discomfort | The same gentle rule as a roof fall | Low |
| 52 | After a roof fall the player still holds the salvaged pick | Bury everything; or lose nothing | With everything buried there would be nothing to dig with | Low |
| 53 | One opening keeps the air good for about 20 m | 10 m, as first written | At 10 m the first ore would already be in bad air | Low |
| 54 | A freed block is broken into stones of about 17 kg for building | Carry whole blocks of 140 kg with a hoist; or shrink the blocks | One person can lift them, and the hill keeps its real proportions | Low |

## Fire and iron

| # | Chosen | Other options considered | Why this one | Cost to change |
| --- | --- | --- | --- | --- |
| 16 | One carbon value for the whole bar | Carbon by depth, hard skin and soft core | The heat and hardness model already works with one value | High |
| 17 | Forge one nail, wedge or feather for real, then repeat it for iron and time | Forge every one; or make small parts from a menu | Keeps the skill and drops the drudgery | Medium |
| 18 | One pace setting for heat and drilling | A setting for each | One question the player can answer | Low |
| 30 | Consolidating and folding happen on a stump with their own simpler model; full shape simulation starts at the finished bar | Simulate the bloom with the bar's shape model | A sponge is not a bar, and the user asked for simpler crafting | High |
| 31 | Steel comes from a rich bloomery burn, or from a charcoal box overnight | Only the box; or crucible steel | Both are old and need nothing new. Thickness decides the box, which makes drawing thin worthwhile | Medium |
| 32 | A bloomery burn takes about five minutes of tending | Ten to fifteen; or one minute | Long enough to make mistakes and fix them | Low |
| 55 | Bog iron is weak in the cold but usable with light blows | Let it snap as often as the worst real bog iron | The first drill has to be made from it, or the hill never opens | Low |
| 56 | The chimney decides more of the fire's heat than it does in life | Let the bellows and firepot decide most of it, as in life | It is what the player builds stone by stone, so it should be what they feel. The doc says it is simplified | Medium |
| 57 | Charcoal is counted, and one clamp is about one smelt. Lamp oil is not counted | Free fuel; or count both | Charcoal is part of the craft. Running out of light in the mine would only annoy | Low |
| 58 | A bar can be parted hot on a hardy at the anvil | Only at the bench saw; or the full hot-cut milestone (M4) | Wedges are needed before there is a bench | Medium |
| 59 | Hammers, sledges and the temper plate are found, not forged | Forge them too | They need several bars' worth of iron in one piece, which the forge cannot make | Medium |
| 60 | The steeling box needs the 3 m chimney | It works in the ruin too | Banked embers are too cold for iron to take up carbon | Low |

## The Journey and its people

| # | Chosen | Other options considered | Why this one | Cost to change |
| --- | --- | --- | --- | --- |
| 33 | Each commission turns on one of the four numbers: phosphorus, carbon, sulphur, slag | Four jobs by theme or difficulty | The set teaches the whole chemistry | Medium |
| 34 | The jobs are a quarry wedge, a pruning hook, a gate hinge and a clock spring | The old docs' bell and copper still, which need other metals; an axe; a drawknife | They reuse the old characters and need eyes, bends, steel and clean iron between them | Medium |
| 35 | The player sees or does each trial | A letter that reports the result | "Judged by use" should be watched | Medium |
| 61 | The first broken tool arrives before the player can fix it | Send each one only when it can be solved | It gives a reason to go into the hill | Low |
| 36 | Villagers pay in useful things, not money | Coins and a shop; or reputation | Money needs prices, a trader and balance | Medium |
| 37 | The ledger notes what happened and gives the conclusion only after three repeats | Explain at once; or never | The player gets to work it out, and nobody stays stuck | Low |
| 38 | The game's words are plain and dry, with no praise and no jokes about failure | Warmer; or period speech | It suits a working place and is easy to read | Low |
| 39 | A day is 24 hours at ten minutes for each real one, and there are no deadlines | A shorter day; light that moves only on resting | One evening's session sees the light change | Low |

## Look and sound

| # | Chosen | Other options considered | Why this one | Cost to change |
| --- | --- | --- | --- | --- |
| 40 | Grounded Dusk is the standard for every new place; the old "painterly folk-industrial" manifesto is dropped | Keep the painterly shaders and ink lines of the old docs/02 | Grounded Dusk is what was built and approved in pictures | High |
| 41 | The mine is lit by one small lamp, with real darkness beyond | Brighter fill light; wall torches | Moving the lamp is how rock is read | Medium |
| 42 | Captions for working sounds are on by default | Off by default | Sound carries information, and not everyone hears it | Low |
| 43 | No music, except a few notes when a job ends | Quiet background music | Sound is a signal here | Low |
| 44 | The ledger looks handwritten, with a plain-type option | A normal interface panel | It is an object in the world, and has to stay legible | Low |

## How it is built

| # | Chosen | Other options considered | Why this one | Cost to change |
| --- | --- | --- | --- | --- |
| 19 | The lead builds stubs for every part before the agents start | Agents start from the contracts alone; or run one after another | Six agents then replace stubs, not edit the same files | Low |
| 20 | One small cloud probe runs before the six | Launch all six and see | If the cloud machine cannot run the tests, six agents would waste the usage | Low |
| 21 | No new library, such as a physics engine | Rapier, as the old docs/07 | Falling blocks and carried tools need little, and the game has one dependency today | Medium |
| 22 | The base docs are much shorter and say what is real, what is simplified and what is later | Edit the old text in place | Agents build from these. Old and new rules mixed would be followed by accident | Low |
| 45 | `engine.ts` is split into a loop and a smithy place before the agents start | Add the mine and yard inside it; or a new engine beside it | It holds one room, one bar and five stations in one function | Medium |
| 46 | Rock and smelting each get their own folder and worker | Put them in the bar's worker; or run them on the main thread | A slow rock step must not delay the heat of a bar | Medium |
| 47 | Only one bar is simulated live. A racked bar stores its state and is cooled by the clock when picked up | Simulate every bar | The worker stays as it is | Medium |
| 48 | A Journey save is one part for each owner, each with its own version | One shape for everything | Tracks can change their part alone | Medium |
| 49 | Docs 08 to 18 stay as records | Rewrite or delete them | They say what shipped and why | Low |
| 62 | Every file that exists has one owner among the seven of us | Let agents edit shared files and resolve conflicts | Six PRs at once would collide | Low |
| 63 | A save that cannot be read is set aside. Today the game deletes it | Keep deleting it | A ten-hour Journey must not vanish because of one bad part | Low |
