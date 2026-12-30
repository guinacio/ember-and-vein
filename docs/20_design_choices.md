# 20 · Design choices the user did not make

**Status** — A running list, started on 2026-12-28 at the user's request: every taste or design decision met while building the base game that was not in the user's own words, with the other options that were considered. The user's own decisions are in [docs/19](./19_base_game_plan.md).

Numbers follow the order in which things were decided. Anything here can be reversed by the user. **Cost to change** says how hard that is once code exists: *low* is data or text, *medium* is one track's work, *high* reaches several tracks or old saves.

**Start with these** — they shape how the game feels, and are the likeliest to be a matter of taste: 3, 4, 12, 24, 26, 33, 36, 38, 39, 40, 41, 43, 50, 110, 129, 202, 212, 216, 276, 279, 283, 298.

**To read it with a search and filters**, open [20_design_choices.html](./20_design_choices.html). It is made from this file by `node docs/20_design_choices.mjs`.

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

## Settled while building the skeleton

| # | Chosen | Other options considered | Why this one | Cost to change |
| --- | --- | --- | --- | --- |
| 64 | The title offers both games, and opens on the Journey until the player has chosen, then on whichever was played last. Changing over loads the page again | Start in Free forge, as until 2026-12-29; ask every time; swap games without a reload | The user put the Journey's first minutes first. A reload cannot leave half of one game behind | Low |
| 65 | The yard lies south of the smithy, the hill rises at its east edge, and the way in is about 9 m from the door. The stream runs along the far edge | The hill behind the smithy; a longer walk through the wood | The mouth is in sight from the door, and carrying ore home takes well under a minute | Medium |
| 66 | Hands hold one thing. Loose stuff goes by the armful of 25 kg, a single thing up to 50 kg | A list of things carried without weight; a real limit for each arm | The mass of what you dug is felt, and the basket and barrow become worth making | Low |
| 67 | The basket is worn on the back and hands stay free | Carried in the hands | A hand is needed for the lamp or a tool | Low |
| 68 | `E` on nothing sets down what is held, right there on the ground | A key of its own for dropping; a menu | One key for taking and putting | Low |
| 69 | A bar cooler than about 57 °C is carried by hand, and goes into the tongs when you bring it to a station. A hotter one needs the tongs and cannot be racked | Tongs always; or gloves | It is what a smith does, and a hot bar on a wooden rack would burn it | Low |
| 70 | The tongs stop at the bend of the adit: lay the bar down first | Let a live bar go into the mine | Nothing in the mine works hot iron, and it keeps one place in charge of the bar | Low |
| 71 | The hearth burns on while you are in the mine, and a bar left in it can burn | Pause the smithy when you leave | One world, one cause. It is also the first lesson about leaving iron in a fire | Low |
| 72 | A bar on the ground or a rack cools to about a third of its heat in ten minutes of the day, one minute of play | Full simulation of every bar; or no cooling at all | Close to the real rate for a bar this thick, for no work at all | Low |
| 73 | In a Journey no key scraps a bar for fresh stock, and damage is real unless the player turns it off in the settings | Keep both as in Free forge | A bar is iron you dug, and the commissions rest on tools that break | Low |
| 74 | The old adit is lined to a little past the bend, and cannot be dug there | Let it be dug from the mouth on | The change of scene stays hidden, and nobody digs through it | Low |
| 75 | Two heaps mix into one with averaged chemistry. A mixed heap counts as washed only if both were | Keep every lot apart; or refuse to mix | Bad ore can be diluted with good, as in life, and nothing is cleaned by mixing | Low |
| 76 | Sets of small parts join only when they are equally good | Average their quality | Nails do not change by lying in one box | Low |
| 77 | Water and gas that leave wood and ore are counted as going "to the air" | Let the mass simply fall | The ledger then accounts for every kilogram, and a test can prove it | Low |
| 78 | A part of a save that cannot be read starts afresh, you are told, and that session is not saved | Refuse to open it; or save over it | You can still look around, and the old save waits for a fixed version | Low |
| 79 | Closing the page keeps the last complete save, at most about ten seconds old | Block closing until a new one is written | Browsers do not wait. The rock answers from another thread | Low |
| 80 | Captions are one small brass line at the foot of the picture | Speech-bubble style at the source; a log | It is read without looking away | Low |
| 81 | Things on the ground can be picked up from 4 cm beside them | Exact aim | A bar on the floor is two fingers thick | Low |
| 82 | The cot stands by the west wall | Outside; or in a room to be built | It is out of the way of the stations | Low |
| 83 | Work begun at a thing (`E`) and a tool in the hands are two kinds of activity, above the forge's stations | Make every new activity a station like the anvil | The forge's stations all assume a bar. This way they stay as they are | High |
| 84 | The browser tests on a machine without a GPU draw a small picture once a second while the game keeps real time | Skip them there; or slow the game's clock | They then test the same game that is played | Low |
| 85 | Things cannot be reached through a wall or solid rock | Leave the reach as it is, 2 m through anything | What lies under a fall has to be dug out, as you decided | Low |
| 86 | Of two things under the reticle, `E` uses the nearer. A station with nothing to do lets you reach past it | The station always first; the item always first; ask which | One press does one thing, and it is the thing you see in front | Low |
| 87 | While one bar is in the fire, a second bar or a pick in your hand gets no use of the stations or the bellows | Let the second bar take the first one's place | A smith has two hands. The words at the foot offer to set it down | Low |
| 88 | Nothing can be set down inside a heap | Let it be buried and found by carrying the heap away; or pour the heap aside | The only pick could be lost under the woodpile on the first morning | Low |
| 89 | A bar laid down at the bend of the adit falls at your feet, not a step ahead | Draw the strip round the bend in both scenes | Past the bend is another scene, where it would vanish before your eyes | Low |
| 90 | A new handle weighs 0.6 kg, whatever the tool, and counts as building material | Weigh each handle by its wood and length; or give it no weight | The ledger still accounts for every kilogram, and nobody can feel the difference | Low |
| 91 | If the hill breaks in play, the game says so, goes on, and saves nothing more | Stop the game; reload by itself; or save everything but the hill | The last save is whole. A save of half a world is worse than a little lost time | Low |
| 92 | If a save is damaged and nobody can tell which bar was in the forge, the fire starts cold and that bar lies by the door | Put it back in the fire, cold; or lose it | It can be picked up again, and nothing is lost | Low |
| 93 | A finished clamp, pit, furnace, steeling box, stump or dressing stone is drawn by the smelting side, and by the workshop only while it is being built or mended | The workshop draws them always, with moving parts added on top | They glow, crack, open and empty as they are worked, so the look and the work belong together. Two agents had each drawn all of them | Medium |
| 94 | Each heap of raw brick has its own drying hour, and a mixed heap dries with its last brick | One hour for all bricks in the world; or drying as a slow number like timber's | One new brick must not wet the ones that dried for two nights | Low |
| 95 | Mortar is mixed in one trough, the one in the yard | A second one at the dressing stone, by the quicklime | One place for one job. Two had come out of two agents, with different yields | Low |
| 96 | At the anvil, the advice line promises only blows it has tried on a copy of your bar exactly as it lies, and sends you to a spot only once until you strike | Reason from the numbers at the aim; or allow small detours | A line that sends you round in circles while the bar cools is worse than no line | Low |
| 97 | The numbers of the advice line follow the aim at once. What to do comes when the aim has rested for a tenth of a second | Search again in every frame | Nobody reads a line while the bar slides, and the picture stays smooth | Low |
| 98 | When the hammer can do no more, the line says whether what is left stands over, for the bench, or is missing, for good | "The rest is cut or ground at the bench", always | Mostly metal was missing, and no bench puts it back | Low |
| 99 | In the water, `Q` speaks of the tip, not of the edge | Keep "edge"; or add a dip along the edge | The bar goes in point first, so the edge of a knife would stay soft. `Shift+E` lays it in whole | Low |
| 100 | The yard has one gate, in the north wall. Parcels and trials move there | A second gate at the west edge | Two gates in one small yard. The clamps stood on the second one | Low |
| 101 | The drawings board leaves the wall once the ledger is there: `Tab`, then Plans | Keep both | It hung where the letter hangs, and one book is enough | Low |
| 102 | Wet joints steam and hiss for some seconds before they blow | Blow at once; or never blow | You can stop pumping in time, so it is a warning and not a trap | Low |
| 103 | A whole log can be cut into firewood at the trestles | Only slabs from sawing are firewood | A clamp takes 300 kg, which was ten trees sawn for planks nobody needs | Low |
| 104 | A post longer than the roof is high is sawn first, and the end stays as wood | It shrinks to fit; or measure, saw and notch each one | One stroke more, and nothing vanishes | Low |
| 105 | Bins and doors take as many planks as they show | Fewer planks than drawn; or smaller bins | What you see is what you sawed | Low |
| 106 | Before Alden takes a wedge he strikes it once himself, a full blow of his own | Count only the blows you struck near full force; or a harder rule for the steel | A wedge that was only tapped has proved nothing, and a smith would try it | Low |
| 107 | In the hill as at a trial, tough iron bends and brittle iron breaks, with everything between them and no hard line | A limit above which iron snaps | Phosphorus and slag come in any amount, and a line would make two nearly equal bars behave as two metals | Low |
| 108 | Two irons welded into one set of parts count as a mixture by weight | Refuse the second bar; or take the first bar's make-up | A small forge welds what it has | Low |
| 109 | A flat edge that goes blunt gets thicker across its thin side only | The whole tip grows; or the edge only loses sharpness | That is where the metal goes when an edge is struck back | Low |
| 110 | The first lens of ore cannot be reached without the drill and wedges, and takes fewer than about 1,200 blows in all | Let the pick do it slowly; or no limit on the blows | Wedges are the first commission's proof of use, and the first day's digging must end | Medium |
| 111 | A block that breaks with drilled holes in it loses them, and the game says so | Move the holes to the pieces; or drop them silently | Half a hole holds no wedge. Lost work must be seen to be lost | Low |
| 112 | Peat is a stuff of its own | Count it as clay | It would have mended a furnace | Low |
| 113 | Broken rock lies at a slope of one in two | The slope of each stuff; or steeper | One number for the rubble you see and the rubble you walk on | Low |
| 114 | About ten kilograms of rock are heated for each kilogram of wood in fire setting | More, as a kiln would do; or a fixed time for a fire | Old accounts of fire setting speak of whole trees for a hand's depth | Low |
| 115 | A lamp left hanging keeps its last flame unless you stand within a metre and a half | It burns out wherever it hangs; or never goes out | Going back for a lamp in the dark is a trap with no warning | Low |
| 116 | The mine draws rock as it was dug and the tools found there; the yard draws ore once it is broken | One track draws every heap | Each looks right where it is worked | Low |
| 117 | Long tools hang with the head up | Head down, as on nails | They hang on two pegs under the head | Low |
| 118 | A key pressed while the fire's core is still busy counts for half a second, and only if the prompt still says the same | Drop it; or do it whenever the core is ready | A dropped press feels broken. A late one could close the vents you meant to light | Low |
| 119 | Raw bricks are poured only on bricks as dry as they are; others get their own pile | One pile, as damp as its dampest | See 94: new bricks must not wet the ones that dried | Low |
| 120 | Bricks are pressed at the right end of the dressing stone, with the mould in the hands, on the belt or lying near | A bench of its own; or the mould must be in the hands | One stone for all the small work. The hands are often full of clay | Low |
| 121 | Too much limestone makes slag stiff, from three parts to one of silica on | No upper limit | Lime helps until it does not, and the slag's colour tells you which | Low |
| 122 | A furnace opened cold gives its charcoal and limestone back whole | They are lost, as in a hot one | Nothing has burnt | Low |
| 123 | Bars come out of the steeling box side by side at your feet | On the box; or into the hands | The box may stand on a hearth with a wall behind it, and four bars do not fit in two hands | Low |
| 124 | Ore lifted out of the stream before the water runs clear keeps all its clay | It is cleaned by as much as you washed | The clay is in the water of the basket, and settles again | Low |
| 125 | Iron that is no longer red does not close under the hammer, it only cracks | It closes slowly | Cold blows had made sound blooms in the first version | Low |
| 126 | A wet joint of a new hood stands about four seconds of full fire before it blows | One second; or ten | Long enough to hear the hiss and stop pumping | Low |
| 127 | The barrow turns aside when it is let go against a wall, and will not tip its load into one | It stops dead; or passes through | You could not get out from behind it in the narrow adit | Low |
| 128 | The ground before the gate cannot be built on | Build anywhere | Parcels are laid down there, and trials are held there | Low |
| 129 | Being knocked out in the mine costs one night, whatever knocked you out | More for a worse fall; or lost goods | The user chose "knocked out, tunnel lost". The night is only how it is told | Low |
| 130 | While the ruin has no roof or door, a bar loses its heat to the air a fifth faster, glow and all | A fifth more of what the moving air carries off, which is the truer rule | At a forging heat nearly all the heat leaves as glow, so the truer rule made 2 to 3 %, and nobody would notice that a roof helps | Low |
| 131 | A temper is what the last 3 cm of a tool's working end got: the middle value there, and only when that end was warmed by 25 K or more after the quench | The hottest spot anywhere; or the average of the whole bar | A chisel is judged by its edge. The old rule called a tool tempered because its handle was warm | Low |
| 132 | "Go elsewhere" is only said when a blow there would gain at least twice as much as one here | A quarter more; or any gain | Fewer errands along the bar, and an even surface | Low |
| 133 | The advice keeps the hammer face and the power you hold while they give three quarters of the best gain | Always name the best blow; or nine tenths | Changing tools for a little gain is not how a smith works | Low |
| 134 | The words for the way out stay until the bar lies on the anvil | Drop them at the first movement | A slide takes a second or two, and the line would blink | Low |
| 135 | Hard only at the struck end, a wedge loses a piece of its head; hard all through, it snaps in the body | It always snaps; or the head always goes first | Both happen in life, and each says where the hardening went wrong | Low |
| 136 | What a stroke of a trial does to a piece stays on it, and leaving in the middle does not count as a try | Nothing happens until the trial is over; or leaving is a failed try | The piece is real, and changing your mind is not a failure | Low |
| 137 | A piece keeps its guide's name once it is nearly half way to the guide's shape (a fit of 45 %) | Only near the finished shape; or by its shape alone | A pin and a crank look like a drawn bar, and yours would be called "Bar" | Low |
| 138 | A hinge that opens under the gate opens to half its bend | Straight; or it falls off unbent | You can see what happened to it, and mend it | Low |
| 139 | A tool's bend is spoken of twice: when it shows, and when it is bad | Once; or a number in the ledger | Many small bends add up unseen, and the second word says that it needs the anvil | Low |
| 140 | A first wedge that is thinner than a set's own makes a weaker set | Count only whether it drives | A first that bends should make a set that bends | Low |
| 141 | Two bars are "not the same iron" when carbon, sulphur, phosphorus or slag differ by what a smith would notice | Any difference; or never said | No two blooms are quite alike | Low |

## Settled while the reviews were being fixed

| # | Chosen | Other options considered | Why this one | Cost to change |
| --- | --- | --- | --- | --- |
| 142 | The charcoal bunker takes 10 planks, so one larch gives the boards for both bins | More planks from a log; more logs from a tree; fewer planks than are drawn | A larch gives what a larch gives, and the first day stays short | Low |
| 143 | The barrow is built behind the furnace and rolls out between the stone and the stump | In front of the trestles; beside the smithy | The first crowds the furnace, the second is too far from the planks | Low |
| 144 | Each cut of timber has its own pile, new planks go on top, and all firewood goes to one woodpile | Everything beside the trestles | You find what you sawed, and the way to the furnace stays free | Low |
| 145 | The hiss of a wet joint and its caption come again every second and a half, only while you are in the smithy | One long hiss; or once for each fire | It is a warning, and must still be there when you look up | Low |
| 146 | While you are in the yard, the shadows the fire throws stay as they were when you left the room | Draw them always, or near the door only; or simpler stone in the room, which would change Free forge too | They were a quarter of the picture's cost, and from the yard nobody can see them move | Low |
| 147 | A Journey's picture may cost about as much as Free forge's in the yard, and a third more in the finished room | Hold it to the 380,000 triangles first written down | That number had never been measured. Free forge alone draws 600,000 | Low |
| 148 | Looking at the steeling box counts as half a metre nearer than looking at the hearth it stands on | A larger target for the box | The larger target took the hearth away from most spots | Low |
| 149 | Only heaps wider than 80 cm throw a shadow | All of them; or none | Small ones cost as much to draw as large ones, and nobody misses their shadow | Low |
| 150 | Any dip that is not whole is spoken of as "at the tip" | Only the 3 cm one; or a share of the length | One word for one idea | Low |
| 151 | On a bent bar the advice line looks first where the bar is furthest off the guide | Try only the spot you aim at | It would say "done" while there is work elsewhere | Low |
| 152 | A bar counts as bent, for the advice line, from about 6 degrees on | Any bend at all | A blow beside the middle always curls a bar a little | Low |
| 153 | While a bar is bent, the line's last word is to strike it straight to go on, or to cut and grind at the bench | Keep "as near the guide as the hammer gets it" | That was untrue: straight again, the hammer could do more | Low |
| 154 | The line may ask for a blow that takes out a little of a bend the guide wants | Never | The guides teach the outline first and the bend after | Low |
| 155 | A bar lies as bent as its largest bend | The sum of its bends | The two bends of a crank cancelled each other | Low |
| 156 | `B` also gets you out when nothing lies under the bar across the horn, and the line says so | Say only that nothing is there | No dead ends | Low |
| 157 | You are told what a temper came to a second and a half after the bar has stopped getting warmer out of the heat | At once, when it is lifted | Heat still runs from the thick part to the edge in your hand | Low |
| 158 | A bar lifted early out of the water counts as quenched once a fifth of it has turned hard | Wait until it is nearly cold | The screen already says that it goes on hardening in the air | Low |
| 159 | A tool heated to red again has no temper any more | Keep the old figure in the ledger | The old temper is gone | Low |
| 160 | A reload while a bar is in the bath does not count a second quench | Count it | One quench would be told twice. A true second quench, reloaded within those seconds, is missed | Low |
| 161 | A blow that turns a bend can crack the iron there only with the part of its energy that went into the bend. The blow that parts a bar on the hardy cracks nothing | The whole blow, every time | The rest of the energy goes elsewhere, and iron on the hardy is being cut | Low |
| 162 | Iron worked too far keeps today's words and bright, torn end | New words and a look of its own | The ledger called it by a wrong name, the picture was right | Low |
| 163 | A cut within a millimetre behind a wedge, nail, pin or feather counts as behind it | Exactly behind it | Nobody aims better than that with a chisel | Low |
| 164 | A cut begun on the hardy is lost when you take up another bar | Keep it with each bar | Rare, and a few blows make it again | Low |
| 165 | A found hammer throws two shadows, other tools one | One each | One shadow showed a hammer without its head | Low |
| 166 | When a fall shuts you in, rock you have never touched counts as a possible way out | Limit the search to what is known | You are never told that you are shut in while you are not | Low |
| 167 | When you are shut in, `Space` lets you sit down and wait | It still tries to climb | No false hope of a climb that leads nowhere | Low |
| 168 | If a fall and bad air both knock you out, only the fall is told | Tell both | One night, one reason | Low |
| 169 | A pick swung beside a wedge strikes the rock | It drives the wedge | A pick is no hammer | Low |
| 170 | A lamp hung in the mine can light a fire within two metres | Only the lamp in your hand | You need both hands for the wood | Low |
| 171 | A lamp you drop keeps burning, and nothing is said | It goes out | No punishment out of sight | Low |
| 172 | How far a drill has gone is written into its history when it leaves your hand, and a hole does not remember its drill | Save both at every turn | Only the drill's own record can lose by it | Medium |
| 173 | A pick can start no crack in sound beds, however sharp it is kept, so the way to the first iron needs the drill and wedges | A little stronger, between clay and sound rock | At that strength a pick from the grindstone still did it without the drill | Low |
| 174 | A crack that is already open all through is no line for a wedge | Let it part again | It parted for ever, and the hole was wasted | Low |
| 175 | A prop or set you knock out is whole timber again and lies where it stood. The first miners' sets too. One that breaks gives nothing | Firewood; or nothing at all | Timber is a day's work, and moving a set is what miners did | Low |
| 176 | A wedge of clean iron bends a little with every blow that is too hard for it | It never bends | Clean iron gives, it does not break | Low |
| 177 | A wedge whose rock broke away lies in the heap, or on the block that fell, wherever that is | Always where you struck | You find it where it went | Low |
| 178 | What comes down together is one fall, and one that hits you lands as rubble | A fall for each block, as whole blocks | One accident, one word for it, and hands can clear rubble | Low |
| 179 | Earth that slides, and ledges with less than 1.2 m under them, are no roof: they fall without warning and hit nobody | Every ledge is a roof | Nobody stands there, and warnings must mean something | Low |
| 180 | A failing roof speaks at most once a second. Grit that only trickles is heard when nothing worse is | All of them at once | You must be able to tell them apart | Low |
| 181 | A tap on earth knocks if there is ore within 40 cm. Otherwise soft ground swallows it | Soft ground always swallows it | Sounding the bog is how its ore is found | Low |
| 182 | A quick tap on a prop does nothing, only a real blow knocks it out | It knocks it out | Nobody should bring a roof down by listening | Low |
| 183 | A hill saved by an earlier version of the mine is started afresh, and you are told | Convert it | The hill is cut into other blocks now | Medium |
| 184 | The world stands still while the ledger is open, as it does behind the title card | Only the clock stops, and the fire burns on | Nobody should burn a bar by reading | Low |
| 185 | The miller brings sixty kilos of firebrick | A cloth that makes the bellows hold air better | Nothing in the game could use the cloth, and firebrick is what a furnace eats | Low |
| 186 | The oil, the files and the saw blades of the old iron box are not things you carry | A thing for each | They would only lie about. They are there once the pot and the bench are mended | Low |
| 187 | The miller's gate pulls on its hinge with 800 N, and half as much again when it is slammed | A thicker hinge on the guide | A hinge drawn to the guide carries it, a thin one opens | Low |
| 188 | A piece has its page in the ledger from the moment it is more than a bar. It gets a new name only after it was struck or ground again | Look at its shape anew each time it leaves the fire | Heating a wedge does not make another thing of it | Low |
| 189 | Every plan that is not finished says "set about it", and if you cannot yet, you are told why | Other words for each state | One thing to learn, and the reason comes when it matters | Low |
| 190 | The old smith's tools hang from pairs of nails, head up. Once taken they cannot be hung back there | A rack on that wall from the start | The tool rack you build is for that | Low |
| 191 | The blade on the pegs over the hearth lies on its back, its side to the room | Flat on the pegs | It is the closing picture of the Journey, and flat it was seen as a line | Low |
| 192 | What the villagers bring is laid down in two rows inside the gate, and their box is on the gate's west post | One long row; by the door | It fits the ground that is kept free | Low |
| 193 | Thirty kilos of clay and fifteen of sand lie in the yard at the start, west of the door | You dig the first of both | The first mortar should not wait for a walk to the bank | Low |
| 194 | Small things throw no shadow: parts, pieces under 20 cm, heaps less than 80 cm across, the box on the gate | Fewer things in the picture | Nobody misses them, and the yard stays within what a frame may cost | Low |
| 195 | Wood for a handle is also taken from a rack within three and a half metres of the block | Only from the floor | The bins you build should serve you | Low |
| 196 | The angle of an edge is read over half the length of the piece too, and the larger one counts | Over the last 25 mm alone | A good wedge with an even point was called blunt | Low |
| 197 | A wedge that came free lies up to 35 cm from its lost hole, or a metre from a split, on your side of the rock | Exactly where it came out | Rubble would hide it | Low |
| 198 | From the yard no rock and no timber of the mine is drawn, except the bog's | Move the dark wall round the bend nearer | That would cut through the last timber set | Low |
| 199 | The stones of a heap are sunk to the cone you walk on | They stand out of it | What you see is what you walk on | Low |
| 200 | All that can be seen in a Journey is drawn once, unseen, while it loads | Each thing when it is first seen | No hitch at the first wedge or the first fire | Low |
| 201 | The old adit is lined with the smithy's fieldstone, with timber sets and boards over them | Bare rock from the mouth on; boards all round | The old miners held up the loose ground near the mouth, and where their lining ends the hill begins | Low |

## The first ten minutes, after the user asked for them

The user asked for a reason to explore the workshop, one attainable repair, a visible payoff, and instructions at each station. How that looks was mine to choose.

| # | Chosen | Other options considered | Why this one | Cost to change |
| --- | --- | --- | --- | --- |
| 202 | The one repair is lifting the fallen hood off the hearth: six strokes, no material, no tool | The bench; the roof over the bench; the chimney's first course | It stands in the first look, nobody can fail it, and a fire is the best thing to get for it | Low |
| 203 | Nothing can be lit until the stones are off | The rubble lies beside the fire bed, and clearing it is a favour | Otherwise the repair has no point | Low |
| 204 | The temper plate, the oil pot and the compass lie under the stones, and you are told so | Empty rubble; something new and precious | They were already said to be buried there, and a find is a second reason to dig | Low |
| 205 | The letter is nailed to the hearth's post, in the first look | By the door, behind the player's back; on the anvil | It was missed at the door. Now it hangs beside what it speaks of | Low |
| 206 | The letter names the pick, the rusty stream, the hill, the split bench, the grindstone and the pegs | Only the hearth; a list of tasks in the ledger | Each is a reason to look round, in a person's voice | Low |
| 207 | Who has not read the letter is told of it once, after 15 seconds, and only in the smithy | A marker over it; 25 seconds; never | Time enough to look first | Low |
| 208 | The pick lies on the floor beside the anvil, in the first look | Leaning on the anvil's far side | You see it on the way to the letter | Low |
| 209 | Fresh kindling burns with tall flames that light the room, and is down in 90 seconds. In both games, for the eye only | A lit bed that only smoulders, as before; flames until the bellows are used | Lighting the fire hardly changed the picture. It heats no bar, so the forge plays as before | Low |
| 210 | Six seconds after a fire is lit you are told that it is enough for the pick, until the pick has been struck | Say it once; an arrow; nothing | It links the fire to the first forging | Low |
| 211 | A pick too round to bite says that it wants the fire | Leave the player to guess; show a number | Who digs first learns why the forge comes first. Drawn out, it wins about half as much again | Low |
| 212 | One key at a time at each station, in the order a first piece needs them, gone once used | All keys of a station in one line; a tutorial; a list on the title card | It is what the user asked for, and one line can be read while working | Low |
| 213 | A stroke counts as learnt after two or three times, a switch after one | One for all; never gone | The first stroke is often a mistake | Low |
| 214 | A hint nobody follows gives way after 25 seconds and comes round again | It stays until it is followed; it goes for good | Nobody gets stuck on one, and nothing is lost | Low |
| 215 | What is learnt is kept in the browser for each game apart, and a fresh game forgets it | In the save; for both games together | It is about the player, not the smithy. A fresh game may be another player | Low |
| 216 | Free forge gets the same lessons and the same folded title card | Leave Free forge's prompts as they were | The complaint fits it just as well. Its forging is untouched | Low |
| 217 | `K` shows every key of the place you are at, and `Every key` on the title card shows them all | `H`, which is taken; `F1`, which browsers use; only on the title card | Help has to be one press away | Low |
| 218 | The tub and the oil pot keep their full prompts | Lessons there too | Their lines say how deep the piece will go, which matters each time | Low |
| 219 | The fieldstone is a little darker | As bright as before | The kindling's light made the wall look like plaster | Low |
| 220 | In the ledger the drawing floats beside the text, and a long page is written smaller until it fits | A page to turn; scrolling | A book page has no scroll bar, and the letter ran off the paper | Low |
| 221 | Rock more than seven metres away throws no shadow, in the yard as in the mine, and small heaps throw none | All of it; the bog's edge only | It was the dearest part of the yard's picture | Low |
| 222 | Thin iron, such as nails and hooks, throws no shadow | Every piece does | Under a hanging lamp the shadow is thinner than a dot of the picture | Low |
| 223 | A test holds the yard to 165 things drawn at once | No limit in the tests; the 220 of the finished room | It costs less than the room, and should stay so | Low |
| 224 | The rock's tests dig with the pick as it really lies in the ruin, and with one kept sharp | Only a sharp one | The ruin's pick is what a player has | Low |
| 225 | Each game's title card shows only the settings that do something in it | All of them, with the game's name beside each | Half of the rows did nothing in the game you were in | Low |
| 226 | No setting for colour words | Write it: "cherry" and "straw" beside the temperature | The furnace, the stump and the temper plate name their colours already, and the forge gives degrees | Low |
| 227 | Prompts say "left mouse" and "right mouse" in full | `LMB` and `RMB`; "hold and let go" | Not everyone knows the letters, and "hold" did not say what | Low |
| 228 | The pick's handle waits on the chopping block, wherever its head came off | On the floor by the block, as before; it stays on the head; in the tool rack | Two of three players never saw a stick on a dark floor. On the block it lies where it is wanted, in the light of the window | Low |
| 229 | Whoever carries the bare head about hears where its handle is, after four seconds and then every 45 | Once; an arrow; nothing | It is the one step where the first morning stopped, and it is quiet at the block itself | Low |
| 230 | The block takes the head straight out of the tongs (how warm it may be: 246) | Lay it down and pick it up by hand first | Nobody thought of that second step | Low |
| 231 | Nothing is "finished" in a Journey: `F` and the wooden grip (`H`) are Free forge's | Keep both; a finish that gives something | One player put the wooden grip on the pick's head and took it for the handle, and another was sent to `H` for it | Low |
| 232 | In a Journey the quench ends in what a file tells: hard, harder than it was, or soft, and what it wanted | The hardness in HRC, as in Free forge; both | A number nobody can judge does not say what to do next. It stands on the back of the piece's page | Low |
| 233 | The game says when the pick's end is a point again, at 7 mm thick | 5 mm; show the thickness; say nothing | A hammer that stays where it was aimed never gets it under 6.6 mm, because the end grows past it. Six good blows do it | Low |
| 234 | Six seconds after the pick is whole again you are pointed to the rusty ground | Leave it to the letter; a mark on the ground | The reason for the repair is said when it is ready to be used | Low |
| 235 | The tub and the oil pot teach their keys one at a time as well (instead of 218) | The full line, as before | Their line had grown to five parts, and players read the first | Low |
| 236 | The line about `K` is not shown by itself | Always show it | Whoever walks about and knows how is left with the view | Low |
| 237 | What the forge says of "the bar" it says of the piece by its name | "The bar" everywhere; "the piece" | "Put the bar down" is odd with a pick in the tongs | Low |
| 238 | In a Journey the reach is measured over the floor, 2 m, with a stoop down to 2.65 m from the eye | 2 m from the eye, as in Free forge | What lay on the floor could be reached from 1.2 m only, and the prompt came and went | Low |
| 239 | A small thing on the ground is found from 7 cm beside it | 4 cm, as for a long one; a mark over it | A compass is a hand wide. On a rack nothing changes, because the next bar is nearer than that | Low |
| 240 | What is laid down goes beside what lies there, a step ahead if it can | On top of it; refuse | Things lay through each other and could not be told apart | Low |
| 241 | The prompt says that there is no room to lay a thing down, before `E` is pressed (changed by 266) | Say it after | A key that is offered should work | Low |
| 242 | The ledger can be read with a bar in the tongs | Put it down first | The letter was refused at the moment it was wanted | Low |
| 243 | A thing that is missed is said with where it is: "One hangs in the smithy" | Only say that it is missing; mark it | A person who works there would know | Low |
| 244 | The box at the gate says what it is for while it is empty | No prompt until something comes | Players looked it over and could not tell | Low |
| 245 | After the last word in the tub the rest of the piece goes in by itself, and comes out cold enough for the hand | Do it by hand with `Shift + E`; let the block take it hot; wait | The end you held stayed at 590 °C, and nothing said that the wooden handle was waiting for that | Low |
| 246 | The block takes a head up to about 200 °C, where wood begins to char. Bare hands still want 57 °C | One limit for both | That is how a handle is fitted, and it saves a wait | Low |
| 247 | A quench that went in too cold to harden says so: "As soft as it went in: a file bites easily. It wanted more heat, up to a full orange." | Say only that it is soft; stop the player before the tub | You learn it from the piece, as a smith does, and you learn what to do about it | Low |
| 248 | "The fire wants air" comes back after three quiet seconds at the hearth, once the bellows are known | Say it at once; never again after the first lesson | Players who had learnt the stroke stood waiting for the pick to heat by itself | Low |
| 249 | Lighting the fire leaves the piece in your hand | The same key lights the fire and puts the piece in the tongs, as before | One key did two things, and the second was not asked for | Low |
| 250 | Nothing is said about the pick's handle or the rusty ground until the pick has been struck at the anvil | Say it as soon as the head is off | The head comes off before the forging, and the words sent people away from the fire | Low |
| 251 | "That is a point again" is said once, and again only after the end has been blunt in between | Every time it is under 7 mm; once in a game | It came back at each blow near the limit | Low |
| 252 | `P` at the anvil begins with the outline of the piece in the tongs, unless one is shown already (258) | Begin where Free forge does, at the knife | Whoever has a pick wants to see a pick | Low |
| 253 | A handle can be laid back on the chopping block, and the game says where it lies when it is somewhere else | It always goes back to the block by itself | Things stay where you put them, everywhere in the game | Low |
| 254 | The heap under the reticle says that free hands or a basket would take it, when your hands are full | No prompt; put down what you hold by itself | A heap that is silent looks like part of the ground | Low |
| 255 | *Steady view* also stills the blows at the anvil in a Journey | The mine only, as before | The setting promises blows. Free forge does not show the setting, and does not change | Low |
| 256 | The word at the tub begins with what to do: "Leave it in: …", in both games | Begin with what the steel does | It is read while the seconds run | Low |
| 257 | Nothing is laid down behind a wall or a closed door | Any free spot in reach | A pick could end up out in the yard, on the other side of the logs | Low |
| 258 | The old pick lies along its outline from the start, and only its end is out of it. The outline is shown when it comes to the anvil | A bar with the wrong shape all along, as before; no outline until `P` is pressed | A player who followed the line forged the whole bar and still had a stub. Now following it gives a point in seven to ten blows, in one heat | Low |
| 259 | The pick's outline ends 6 mm thick | 8 mm, as before | The pick bites at 7 mm. An outline that stops short of that sends people away too soon | Low |
| 260 | The anvil names the next step only when the end itself is near the outline, and the fit is 78 % | The fit alone | The fit was good while the end was still blunt, and the next step was named too soon | Low |
| 261 | The pick's outline no longer asks for a slight curve | Keep the line; judge the curve in the mine | Nothing in the game used the curve. A step that changes nothing is a false lesson | Low |
| 262 | Whoever takes the pick off the anvil blunt hears how thick its end is, and what bites: "Not a point yet: its end is 14 mm thick. At 7 it bites." | Say nothing; say it at the tub; keep it on the anvil | It is said while there is still heat to go back to | Low |
| 263 | In a Journey the tub says before the dip that the steel is too cool to turn hard | Say it only after; refuse the dip | The lesson costs a walk to the fire and not a whole heat. The dip is still yours to make. Free forge is as it was | Low |
| 264 | The word after a soft quench names the reason: it had cooled on the way, or it was never hot enough | One line for both | The two want different things done: walk faster, or heat longer | Low |
| 265 | "Leave it in" is said once for each dip | At every change of the sound, as before | Three lines came one over the other in four seconds | Low |
| 266 | Where a thing cannot be laid down, the prompt offers nothing, and `E` says why (instead of 241) | Say all the time that there is no room | The line stood on the screen through half of the walk, and nobody had asked | Low |
| 267 | Nothing is laid down on loose rock or ore | Let it lie there; push the rock aside | A pick laid on its own spoil could not be told from it, and `E` took up a stone | Low |
| 268 | The lamp hangs on a nail beside the door from the start | On the floor; on the bench; only by the adit | It is passed on the way out, and hangs where a smith would hang it | Low |
| 269 | How deep the piece lies in the coals is said only once some of it is drawn back | Always | A number that means nothing yet was the first thing people read at the fire | Low |
| 270 | The panel says "outline" and "hammer" before what is chosen, and names the power as a blow in joules | Names and numbers alone, as before | Players took "Face" for a part of the pick, and the power for heat. Free forge has the same panel, so it changes there too | Low |
| 271 | A plan with a place in the yard is staked out there, with four pegs and a cord | A glow; a mark on a map; words only | People walked past the place of the roast pit twice. Pegs and a cord are how it is really done | Low |
| 272 | The swing, the tap, setting down, the belt and the basket are lessons too, and go once they are known | Their full lines, always | The mine had the longest line of all, over the darkest picture | Low |
| 273 | What the tool in the hand does is said before where the hand could put it | The other way round, as before | At the rock face the first words were about the floor | Low |
| 274 | A part that lies by the tongs, outside the coals, is not sent to the fire again: "To reheat this part, take the other end in the tongs (tap G)". In both games | "Reheat", as before; heat the whole bar alike | "Reheat" sent the smith back and forth for a part the fire never reached, and there was no way on | Low |
| 275 | The lamp and the basket can be taken along with full hands: "E — take the lamp in the other hand" | Put down what you hold first, as before; take the lamp by itself on the way out | The lamp has always gone to the other hand. With the mended pick in the hand nothing was offered at its nail, just when a player walks out | Low |
| 276 | A tool is hardened at its tip alone and tempered by the heat left behind it: out of the water while the rest still glows, the colours run to the edge, and back in when the right one comes. In a Journey only | A second heating over the coals, as before; the temper plate from the start; no tempering for the first pick | It is how a smith without a plate does it, it can be watched, and the old way gave a pick that chipped in its first hour | Medium |
| 277 | Out of the water the hard end is rubbed bright by itself | A key to rub it with a stone; let the colours show through scale | Without it there is no colour to see, and a key for it would be one more thing to learn | Low |
| 278 | The colour is named as it comes, and the one to stop at is called: "Bronze. Into the water with it." | Show the colours only; a mark on a scale | Colours a few seconds apart are hard to tell on a screen, and a first try should not hang on that. Whoever wants another colour can still wait or go in sooner | Low |
| 279 | Each tool has the colour it is taken to: straw for a drill, bronze for a pick and a gad, purple for a chisel, blue for a bar or a spring | One colour for all; let the player find out | They are the colours in the smiths' tables, and the old smith's pages already say so | Low |
| 280 | Once the tip is safe, the rest goes into the water by itself when its glow is out | Wait and press `E` | It is a minute of waiting with nothing to decide | Low |
| 281 | A piece's record keeps the colour that really stood on its edge, and not only how hot it was | Work the colour out from the temperature | Across the last three centimetres the heat falls steeply, and the book called a bronze edge "grey" | Low |
| 282 | A dip that only cools a glowing body behind a hard tip is not written down as a second quench | Count every dip | The book said "water, water", which reads as a mistake the player did not make | Low |
| 283 | In a Journey the tongs go up and down after the hammer, so the bar lies flat under every blow. Tilt it yourself and it stays so until `X` or until it is laid down again | Leave it to the player, as before; one lie for the whole bar; ask for it in the advice line | The thick eye of a pick holds its point 6 to 11 mm over the face. A point struck as the line says came out bent like a hook, 20 mm and more; now it is within 6 mm. Free forge is as it was | Medium |
| 284 | A point is judged by its thinner side, in the words and in the outline alike | Both sides within the outline | "That is a point again" stood beside "3 mm too thick", and the line went back and forth with every turn | Low |
| 285 | What the pick is to come to is said when it is laid down: "Its end is 13 mm thick. Drawn out to 7, it is a point again." | Say it only once it is there, or taken off too soon | There was no goal in sight before the first blow | Low |
| 286 | The line that sends the aim elsewhere begins with what to do: "Aim 5 cm toward the free end: the most to do is there". In both games | "Leave it here: the most to do is …", as before | "Leave it here" was read as "you are done" | Low |
| 287 | An edge that was hardened and never tempered says so once it chips | Leave it to the ledger; say it at the quench only | The cause lies an hour back by then, and "too hard" alone does not say what to do | Low |
| 288 | What is held draws back before rock that is near | Let it go through, as before; hide it | The lamp has done so from the start. A pick head inside the wall looked broken | Low |
| 289 | The sounds of the rock say what they mean: "It rings clear: sound rock" | The sound alone, as before; a table in the ledger | Nobody knew whether clear was good or bad. With captions off the sound still speaks for itself | Low |
| 290 | The old smith's letter says where his drift goes in: across the yard, on the left as you come out of the door | A mark; a path on the ground; nothing | The hill was named and nobody knew which way it lay | Low |
| 291 | What a build wants and nobody has yet is said with how it is made, there and in its plan: "Firebrick is clay, sand and old brick, pressed in the mould …" | Only the amount, as before; a book of recipes | "72 kg of firebrick" was a dead end | Low |
| 292 | What hangs on the wall by the door is said to hang there | "In the smithy", as before; a name for every nail | It hung behind the player, and "in the smithy" was no help inside it | Low |
| 293 | The front of the hearth counts as its fire for whoever looks at it. In both games | Only the fire bed and what is over it, as before | With a pick in the tongs, the stones in front answered "There is no room to lay it down here" | Low |
| 294 | A fold in the coals says when it is ready to weld, and when it never will be: "Blow at a quicker beat until it looks wet and slick", or that this hearth is too short for it | Only "it was not hot enough to weld" afterwards, as before; a heat gauge | The slow stroke the bellows ask for tops out at yellow under a 3 m chimney, and nobody said so | Low |
| 295 | A blade in a Journey has a last step too: harden it all, temper it to bronze, grind its edge | None, as in Free forge | Every tool had one, and the piece that ends the game did not | Low |
| 296 | Any piece that should be straight and has bent is said to be bent, with how it is struck straight | Said only once nothing else is left to do, as before | A blade bent by 38° got no word, and then was called a pruning hook | Low |
| 297 | A flat piece is a hook only when it is bent like one, by 46° or more | From 29°, as before | A bent knife is a knife that wants straightening | Low |
| 298 | The pegs also want the blade straight and ground to an edge along a tenth of it. It hangs either way, and they say what is missing | Take any hardened steel of that shape, as before | A square-edged bar of steel ended the game. A fifth was asked at first; grinding that much of a knife 10 mm thick took five minutes at the wheel | Medium |
| 299 | A drill whose end is rounder than 2 mm says at its first blows that the wheel would thin it | Nothing, as before; let the forge draw it finer | 100 blows a hole against 15 when ground, and nothing told them apart | Low |
| 300 | The roast pit says before it is lit whether its wood is too little, enough, or so much that the ore would run together | Find out after a night, as before; kilograms on the prompt | Limestone came out grey and ore as clinker with no reason given | Low |
| 301 | "Cut it into bars" is not offered while a fold is open. `G` still does it | Offer it, as before; refuse it | It stood beside the weld and undid it. A fold that will not close can still be cut up | Low |
| 302 | With the bright strip at the end in the tongs, the temper plate says to take the bar by its other end. In both games | Say to grind another strip, as before | Turning it is one key, and always works since the plate takes the free end of any bar | Low |
| 303 | A push of the bar that the rock refuses gives its reason again after eight seconds | After three, as before | Heard 182 times in one Journey | Low |
| 304 | The wheel tells of a high spot once, where the bar has rested on it for half a second. In both games | With every pass, as before; only on the stats line | Its numbers change as the bar moves, so along a sweep it was a new remark several times a second | Low |
| 305 | The advice line counts how straight a blow leaves the bar, and so has it turned over from time to time. In both games | Only fit to the guide, as before; let it stop a blow too, and then the line gave up early now and then | Struck on the same edge every time, a narrow tip walked sideways: 31 mm on the blade that ends a Journey. Sections alone never show it. A tenth more blows, and over a hundred runs every guide was finished | Low |

## After the last review

| # | Chosen | Other options considered | Why this one | Cost to change |
| --- | --- | --- | --- | --- |
| 306 | A tool that has not left the tongs yet is drawn to the colour its guide wants | Give it its name at the anvil, at once; bronze for whatever has no name | A piece is named when it is put down, so a new drill was called at bronze right after the anvil had asked for golden straw | Low |
| 307 | The close view (`I`) names the colours of a hardened end and calls the one that is wanted | Nothing there, as before; leave the close view when the colour comes | That is where one looks at colours | Low |
| 308 | A colour that comes unseen is called by what the end shows by then: "Purple already, past bronze" | Call the wanted one anyway, as before; say nothing | "Bronze" over a blue end sent the smith to a wrong temper. Past blue nothing is called: such an end is mostly on its way to be forged | Low |
| 309 | Steel of 0.3 % carbon is drawn by its colours like any other, and is then "tough, though a file still bites it" | Leave it out of tempering; send it back to the fire, as before | The anvil had asked for it, and the tub then called it as soft as it went in | Low |
| 310 | Only in water does the rest of a tool go in by itself. In the oil it stays out, and nothing is promised | Let it go in there too | Oil is slow: with the end alone under, the glow behind lasts for minutes | Low |
| 311 | The roast pit judges its wood by burning it in thought, on the ore that lies there | Fixed weights, as before; weights by the size of the lumps | Broken ore wants 20 to 30 kg, unbroken only just 30, and ore that has been on the fire before something else again. One rule cannot come to differ from the other | Low |
| 312 | At the stump a cold fold is told of the hearth when the hearth is to blame | Always "blow at a quicker beat", as before | In the ruin no beat brings a welding heat | Low |
| 313 | What the pick's end wants is said five seconds after where its handle went | Both at once, as before; the end's line first | The second line wiped out the first, and the handle is what three players never found | Low |
| 314 | In a Journey a blocked step looks for a way round, up to 40 cm to either side, the nearer side first, and never over an edge. Free forge walks as before | Stand still, as before; turn the step by fixed angles | Against a prop, or a wall that ran askew to the map, the player stood still. Fixed angles did not get round a post hit squarely | Low |
| 315 | In the old adit only its boards are in a body's way, on both sides of the bend | A narrower adit; move whoever stands in the rock | The rock behind the boards is up to 5 cm nearer on the slanting leg, and whoever followed them round the bend came out inside it. Narrower, it let no barrow through | Low |

## The look, after the first pictures of all of it

| # | Chosen | Other options considered | Why this one | Cost to change |
| --- | --- | --- | --- | --- |
| 316 | The lamp's light falls off softly near by, and it is held lower | A dimmer lamp near walls; the light apart from the lamp; the eye's exposure | A wall at arm's length was a white patch | Low |
| 317 | Rock in the mine has a baked pattern of chips on it | Noise worked out in the shader; a photograph | It looked like cloth. The pattern costs less than noise, and a photograph repeats | Medium |
| 318 | The cliff over the yard is one picture, its parts shifted and joined softly | A second picture; six-sided tiles; joins along the clefts | Its repeats showed from the gate. It has its own picture now: about 10 MB of texture in a Journey | Low |
| 319 | Rows of painted trees stand behind the real ones | Real ground out there; higher ground that hides it | The backdrop hung down in stripes | Low |
| 320 | The bog has an edge of turf that creeps in 0 to 40 cm, dull rust, dark wet hollows and yellowish sedge | Shining pools; a ring of mud | It was a brown rectangle on the grass | Low |
| 321 | The stream's banks wander by some 15 cm, and it runs on down the slope | Cut it off at the fence | It was a blue ribbon that ended | Low |
| 322 | The cot has an undyed brown wool blanket with red stripes over a striped tick | Woven cloth as a texture, two or three draws | It has to be seen as a bed from the door. This is one draw | Low |
| 323 | The label of what is under the reticle is bold, in mixed case, also in Free forge | Larger capitals; text outside the canvas | It could not be read on a bright floor | Low |
| 324 | The dressing stone is a boulder with a brown stain | A slab on a base; a red stain | It looked like a bird bath, and red read as blood | Low |
| 325 | At the bend one sees the real drift from the yard, by daylight that follows the hour and is half as strong there | A slanted board before it; a longer lining; darkness; the whole yard drawn again behind | There was a black hole with loose shapes in it | Medium |
| 326 | A heap is a mound with loose pieces on it, also in the hands | Smaller loads; hold them lower | Charcoal, peat and ore were one green lump that hid the view | Low |
| 327 | The grit of the rock fades in by how large it is on the screen | A finer texture, eight times the memory; a flatter surface everywhere | It shimmered from afar | Low |
| 328 | The old lining is dull | A damp shine | Shining boards read as plastic | Low |
| 329 | A chip in the south wall beside the lining is left | Fill it, which changes the rock | It is only seen when looked for, and the rock is the same in every Journey | Low |

## After the last look

| # | Chosen | Other options considered | Why this one | Cost to change |
| --- | --- | --- | --- | --- |
| 330 | A handful of charcoal on the hearth is said to be too little, and a fold in the coals of a hearth without charcoal is not sent for a taller chimney | Say how many kilograms lie there; say nothing until it is ash | A scripted player fed the last crumbs of a heap, had no other warning, and was told to rebuild the chimney | Low |
| 331 | While the pick cools in the tub you are told to look about you | Shorten the wait of nearly a minute; let the rest go in while it glows | The steel would harden all through and snap. The minute is the best moment to see the workshop | Low |
| 332 | The daylight inside the door fades with the distance, not with its square, and stands 20 cm lower. In both games | Leave it; a wider, weaker lamp out in the yard | It burnt a white spot into the lintel and the jambs. The rest of the room keeps its light | Low |
| 338 | A pick that was drawn out and not ground says, when it bounces off the limestone, that the wheel would thin it | Nothing, as before; let the anvil alone make it fine enough | Its point has to be under 1.6 mm round to start a joint there. Drawn only, 140 blows opened nothing and nobody said why; ground, 24 blows and the bar brought out a 34 kg block | Low |

## Joining two looks of the mine's rock

A cloud agent gave the rock relief (M21 to M25, pull request #24) while the lead gave its surface chips (the chapter before). Both were good, and they met in the same files.

| # | Chosen | Other options considered | Why this one | Cost to change |
| --- | --- | --- | --- | --- |
| 333 | The shape is the cloud agent's: relief, wandering joints, cracks that gape as far as they are open. The surface is the lead's: chips baked into a texture, light that does not burn out near the flame, the bog's skin, heaps with a mound under them | Only the relief, with its simpler surface; only the chips, on flat blocks | Flat blocks still read as tiles from far off, and relief without chips looked like clay from close by | Medium |
| 334 | The drawn groove round every block is gone. A tight joint is a hair, lost here and there | Keep the groove beside the new cracks | Two marks for one thing, and the groove was the part that looked laid by hand | Low |
| 335 | Relief begins 20 cm past the end of the old lining | Right at the bend, where the simulation's rock starts | The rock is cut off at the lining's edge, and an edge that stood out there could be looked behind | Low |
| 336 | The sharp edge of a block crumbles only where no other block touches it | Let every edge crumble, and close what opens with more triangles | Through a few such corners one looked out of the hill | Low |
| 337 | The old pick marks are short, slightly bowed strokes that lie in the wall, in patches | The cloud agent's pattern in space, which a wall cuts aslant into rings and blobs; no marks | They tell at a glance that people cut this drift, and which way they swung | Low |

## Chosen by the track agents

Each track's agent kept its own list, copied here from its pull request. Where a review changed one later, the note under the table says so.

### Smelting (#17)

| # | Chosen | Other options considered | Why this one | Cost to change |
| --- | --- | --- | --- | --- |
| S1 | Works use whatever heaps lie within 2.4 m of them | A store in each furnace that is filled; a menu of amounts | Nothing is hidden: the pile is seen to shrink. It works with W's bins as well | Low |
| S2 | Charcoal, ore and limestone each have a scoop of fixed size, and the player's own order sets the ratio | A wheel for the ratio; an automatic helper | One to one is 1.3 parts and safe, one extra charcoal now and then makes it rich. It is learned by hand | Low |
| S3 | The line at the foot of the picture says what is seen ("A short dull flame, slag gurgles"), never a number | Only picture and sound; a temperature | It helps those who cannot see colours or hear, and says no more than a person there could | Low |
| S4 | Carbon follows the charcoal thrown in along with each ore, not the whole fill | The ratio of the whole burn | A player can correct a lean start | Low |
| S5 | Overblowing first makes good iron, then runs it to lumps, from about 1550 K | A cold blast, as at the hearth | docs/04 wants cast lumps as the price of too much heat | Low |
| S6 | Breaking open is a held key, 1.2 s | One press; a question on the screen | One slip would cost a whole burn | Low |
| S7 | Cast iron comes out inside the slag heap, as waste | A heap of its own to keep | Casting is on the later list | Low |
| S8 | About a fifth of the bloom's iron is lost as scale and crumbs while it is closed | Lose only slag | It is what turns the table's bloom weights into the table's one to three bars | Low |
| S9 | The lump hits a limit of its own: too hard a blow knocks off a tenth or more, which is kept as scrap | A random break; the whole bloom lost | Same blow, same result, and nothing is unrecoverable | Low |
| S10 | A bad weld is a crack in the finished bar, not a number on it | A field for flaws, which the contract lacks | The forge already knows cracks, so it opens by itself where a smith would expect | Low |
| S11 | The seam has five parts, aimed with `A`/`D` or the wheel | Free aim on the lump; no aim at all | "From the middle outward" needs a place to strike, and five can be kept in mind | Low |
| S12 | Blue smoke lasts 18 hours | 14 hours; one short moment | A clamp lit at any hour of a day is then right on the second morning | Low |
| S13 | Four cracks open in a clamp at fixed hours, two of them in the second night | Chance | It can be learned, and a save cannot be reloaded for better luck | Low |
| S14 | A closed clamp needs two hours to cool, and will not be opened before | Let it catch fire when opened hot | One more loss would teach nothing the smoke has not | Low |
| S15 | Building stones can be put in for lime, and come out with a stone heart | Refuse them | It is the mistake docs/04 §3.1 describes | Low |
| S16 | I made the mould and the mortar trough part of the dressing stone | Leave bricks and mortar to W | Neither doc says who does it; raw brick and mortar had no maker. Easy to drop if W has one | Low |
| S17 | Washing needs the basket on the back, though it is swirled in the water | Take the basket in the hands | The hands already hold the ore, and hold one thing | Low |
| S18 | Lumps are heated in the smithy's hearth beside its stations, one at a time and not beside a bar | A fire of their own | One hearth, one heat | Low |
| S19 | One firelight for the whole smelting yard, always there and dark when nothing burns | A light for each fire | The number of lights must not change, and each costs every surface | Low |
| S20 | A furnace that breaks in its worker stops the game from saving, and says so | Save the rest | As the lead chose for the hill | Low |

*Changed later:* S16, there is one mortar trough, and it is the workshop's. See also 117 to 125.

### The workshop (#20)

| # | Chosen | Other options considered | Why this one | Cost to change |
| --- | --- | --- | --- | --- |
| W1 | Materials are taken from anything within 3.2 m of the work: hands, basket, barrow, floor, racks | Carry each stone to its place by hand; a store that builds draw from anywhere | Hauling stays real and the barrow pays off, without twenty walks for twenty stones | Low |
| W2 | One stroke of the hand is one act: hold, let go. No act is judged | A bar that fills while a button is held; aim or timing for each act | docs/05 asks for physical steps without scoring, and docs/00 rules out waiting for a bar | Low |
| W3 | A course is one step: mortar, corner stones, fieldstone, tap level | Each stone its own step | Twelve courses are already some fifty strokes | Low |
| W4 | Heights and pots between the rows of the table: straight lines, and the lower of chimney and pot counts | The square root of real draught | It gives the doc's numbers exactly, and never a cooler fire for more stone | Low |
| W5 | The 14 cm pot can use at most 1600 K | 1575 K, as in the table; no limit | Two courses above 3 m still help a little, then the pot is what holds the fire back | Low |
| W6 | A full fire is a bed above 1200 K. The joints steam from 1050 K | Any fire at all; only at the peak | Banked coals must be safe, and there has to be a sign before the damage | Low |
| W7 | A small fire dries clay six times faster, and does nothing for lime | The same for both; no effect | It is why a potter fires slowly, and lime really does need its time | Low |
| W8 | A night is 8 hours of the clock, not a rest | Count rests | Two short rests do not make mortar set twice | Low |
| W9 | The hearth holds 12 kg of fuel and starts with 6 kg of old coals. Out of fuel it is warm ash, and new charcoal catches by itself | Start empty; light it again with flint | A new player can forge at once, and learns about fuel later | Low |
| W10 | Green wood in a bench, frame or door works loose after four nights and must be pegged once more | It fails; it wobbles for ever; no effect | The mistake is felt and can be mended in a minute | Low |
| W11 | Loose furniture goes on holding things | It drops them | Nothing the player stored should fall for a joint | Low |
| W12 | Logs are 2 m and 48 kg, so oak logs are thinner than larch | One size for all | One person can lift each of them | Low |
| W13 | A log gives one post, one beam, three planks or six billets. The rest is firewood | Free choice of sizes | Four choices on the wheel, and the mass adds up | Low |
| W14 | After the first tree, felling takes one stroke and two hours | Every stroke every time; one hour; half a day | docs/05 asks for it. Two hours is twelve minutes of play saved | Low |
| W15 | Nine trees stand at the edge. After three of a kind the player goes deeper into the wood | They run out; they grow again | Wood must never run out, and nothing should reappear | Low |
| W16 | B is the belt, V the basket, Shift + V sets the basket down | Digits, as the PRD says; a menu | docs/19 gives the digits to M. Both keys do nothing else while walking | Low |
| W17 | Digging fills a barrow that stands by, then the hands | Always the hands | It is what one brings a barrow for | Low |
| W18 | The barrow is a thing one walks with. E lets go, the left button tips it | Drive it as a vehicle; load it from a list | Fewest new rules | Medium |
| W19 | The barrow stops when its wheel meets something. The player turns | It bends round corners; it passes through | It has a size, and the adit's bend is felt | Low |
| W20 | The bend of the adit does not take the barrow out of the hands | Let go at the bend | The player cannot see that a scene ends there | Low |
| W21 | The old smith's drawings by the door start any build, by the wheel | Only J's ledger | Builds can be begun before the ledger lands. It can go when the ledger does | Low |
| W22 | Furniture that is only marked out can be walked through, waits for its materials, and is given up with Shift + E | It must be paid for at once | One plans a room before hauling for it | Low |
| W23 | Racks and shelves snap to the nearest wall, bins turn by quarters | Free angles | Tidy with no fiddling, and the way past is easy to check | Medium |
| W24 | In the room a real search checks that the door and every station can still be reached. In the yard, fixed ways are kept clear | The same search in both | The yard is ten times as large and mostly empty | Low |
| W25 | Fire things have marked spots in the yard, two of them for clamps. A stump and a flat stone are there from the start | Place them freely | Close together, clear of the ways, and S can rely on them | Medium |
| W26 | Mortar is mixed at a trough in the yard from burnt lime and sand | S makes it; the hearth takes lime and sand directly | docs/05 leaves it open, and it is a thing of its own in the tables | Low |
| W27 | The Journey's hood is stone, not today's plaster | Plaster over it at the end | It shows the courses the player laid | Low |
| W28 | The sun goes from east through south to west. Free forge's dusk sun stays in the south-east | Dusk from the same side as Free forge | Morning and evening then differ at a glance | Low |
| W29 | Nights are dark indoors without a fire, and just readable in the yard | Bright moonlight | docs/02: the hearth is the room | Low |
| W30 | The room's spare bars, hanging tongs and full coal box are gone in a Journey | Leave them as decoration | Iron and charcoal are counted, so the picture must not lie | Low |
| W31 | New wood is yellower and new stone paler than the old | Match the old | docs/02 §1: repair shows | Low |
| W32 | Ruin and repair share the room's meshes. Hidden parts are folded away | A mesh for each part | It costs no draw calls | Medium |
| W33 | A post needs four strokes in the mine: stand it, then three on the wedge. With another post and a beam lying by, it becomes a set | A separate plan for sets | The player who hauled the timber gets the set without a menu | Low |

*Changed later:* W21, the board leaves the wall once the ledger is there (101). W25, a finished unit is drawn by the smelting side (93). See also 102 to 105 and 126 to 128.

### Rock (#18)

| # | Chosen | Other options considered | Why this one | Cost to change |
| --- | --- | --- | --- | --- |
| R1 | Joints run through a layer in one direction and are staggered in the other | Both sets run through; or a random pattern | It reads as masonry laid by nature, and blocks key into each other | Medium |
| R2 | About a third of the joints in limestone are filled with clay and hold nothing | All joints equally strong | Finding them first is what saves the player work | Low |
| R3 | The pick opens a crack only as deep as it reaches, 12 cm. The bar or wedges do the rest | The pick frees any block in time | Each tool keeps its own use | Low |
| R4 | Every blow also jars all the cracks of a block a little | Only the crack that was hit | Small pieces come away quickly, and no limestone block is stuck for good | Low |
| R5 | A split uses the weakest plane through the wedges, whichever the player meant | Always the plane that was aimed at | It is what rock does, and it rewards reading it | Low |
| R6 | Steel wedges can part hard rock, slowly. Bog iron cannot, and neither can the salvaged pick | Fire as the only way | The doc says a steel drill makes it quicker | Low |
| R7 | Earth and weak bog iron fall apart into heaps. Rock comes as blocks | Blocks of clay to carry | Nobody lifts a cube of clay | Low |
| R8 | A fire splits the face into slabs 26 cm thick | Weaken the whole block; or crumble it to rubble | It is how rock spalls, and the slabs can be won like any other block | Low |
| R9 | Warnings count only while the player is within 10 m. An overloaded roof falls during a rest | Count always | Nobody is caught by a warning they could not hear | Low |
| R10 | A roof that falls on the player lands as rubble. Any other fall lands as blocks | Always blocks | The buried player has only a pick and bare hands | Low |
| R11 | Air reaches 19 m from an opening, then hardly mixes at all | A slow decline with distance | The first lens stays safe and the hard ground does not, as the doc asks | Low |
| R12 | Two old timber sets from the first miners still stand past the lining | An empty drift | They show what timber looks like before the player needs it | Low |
| R13 | What comes to rest never fills the space the player stands in | Push the player out; or let M solve it | Nobody gets stuck at their own feet | Low |
| R14 | A quick tap listens with the pick, hammer, sledge and bar | Only with the hammer | The roof can be sounded with whatever is in hand | Low |
| R15 | Earth shows no joints | Grooves round every lump, as in rock | With grooves the bog looked like brick paving | Low |

*Changed later:* R6, a tough iron wedge no longer snaps, it bends (107). See also 110 to 116.

### The mine (#21)

| # | Chosen | Other options considered | Why this one | Cost to change |
| --- | --- | --- | --- | --- |
| M1 | The lamp must be taken along, and light comes only from where it is | A light that is always with you | "What you bring matters", and hanging it means something | Low |
| M2 | The lamp goes to the other hand and takes no place on the belt | One of the three belt places | Hammer, drill and wedges already fill the belt | Low |
| M3 | `L` pressed hangs the lamp, `L` held holds it out | Hanging only | Moving the lamp is how rock is read, so it needs a hand movement of its own | Low |
| M4 | A lamp that went out is lit again with `L`, once there is air | It lights by itself; or needs a flint | You notice that the air is good again | Low |
| M5 | One light throws shadows in the mine: the lamp | A second for a hung lamp | There is one lamp. The budget keeps a place free | Low |
| M6 | A faint cool light shows the nearest rock without any lamp | Full darkness | Nobody should be stuck because the lamp is elsewhere | Low |
| M7 | Joints are drawn from the true outline of each block, some gaping and some a hairline | One line width everywhere; or none | Even lines looked like mortar in a wall | Low |
| M8 | Ore covers about as much of a face as its share of the block | An even tint | You can judge a block by looking at it | Low |
| M9 | The blow is seen to land when the rock answers, at most a tick or two after letting go | Land at once and let the sound follow | Eye, hand and ear agree, as the brief asks | Medium |
| M10 | A long tool swapped by a digit is laid at your feet | Refuse until it is put down; or carry two | One key does it, and nothing vanishes | Low |
| M11 | Digits never drop a load of ore | Drop it like a tool | 25 kg on the floor by accident is annoying | Low |
| M12 | Loose rock goes straight into a worn basket, even with the pick in hand | Free the hands first | Dig, load, dig is the rhythm of the work | Low |
| M13 | `Space` climbs a ledge of up to 1.35 m, with full hands too | Climb by walking on; or only steps cut by hand | Walking on would climb by accident at the face. The bog cut is 1.2 m deep | Low |
| M14 | Who is shut in without a digging tool can wait to be fetched, and wakes at the mouth | Leave them to reload | No state may be a dead end | Low |
| M15 | After a fall the pick you carried stays, or else the oldest one near you | Always the salvaged one, from wherever it lies | It never pulls a pick out of the smithy | Low |
| M16 | Fainting takes nothing from you | Drop what was carried | Nothing fell on it | Low |
| M17 | Wood is lit with the lamp's flame | A flint | You have a flame in your hand | Low |
| M18 | Wedges drop at the foot of the split as one set | Back into the hand | They really fall, and one press picks them up | Low |
| M19 | The hill's old sets and any props block the way | Walk through them | They are solid. Beside a prop there is still room to pass | Low |
| M20 | The view jolts with blows, landings and the roof. *Steady view* turns this off, but keeps the smooth rise over steps | No movement at all | Weight is felt, and steps without smoothing are harsher | Low |
| M21 | Relief is drawn on top of the flat blocks. The rock core does not know of it | Rough blocks in the core; or only a rougher texture | Fracture, weight and falls stay as they were tested. A texture alone cannot break an outline | Medium |
| M22 | Drawn rock stands out of its true face, up to 45 cm at the very most, and never behind it | Around the true face, in and out | There are no gaps between blocks. The price is that a drift looks a little narrower than it walks | Medium |
| M23 | A crack gapes only as far as the core says it is open | Some gape and some do not, for the look | You see what your blows have done | Low |
| M24 | The old lined adit, the bog and the earth keep their plain shapes | Relief everywhere | Fieldstone and boards hide the rock there, and earth has no blocks | Low |
| M25 | A lamp whose rock goes slides off what bulges below it as it falls | Straight down | It would end up inside the rock | Low |

*Changed later:* M7, a crack now gapes by how far it is open (M23). M3, `L` takes a hanging lamp back at once. M14, who is shut in is told so only when there is no way out (166, 167). M18, a wedge lies where its rock went (177, 197). See also 115, 116, 129, 165 to 172 and 197 to 200.

### The anvil, first part: the round 6 fixes (#22)

| # | Chosen | Other options considered | Why this one | Cost to change |
| --- | --- | --- | --- | --- |
| A1 | The dip keeps its depth between dips, until a new piece | Always start shallow; or one depth per bath | It is what the smith last wanted, and it says so in the prompt | Low |
| A2 | `Q` goes between 3 cm and full depth | A modifier with the wheel; a new key | `Q` turns the bar everywhere else, and turning does nothing in a bath | Low |
| A3 | Colour words with no seconds | A falling estimate | The heat is in the player's hands, so any number of seconds is a guess | Low |
| A4 | The smith leans over the plate by themselves while facing it | A key; a station with its own view | One less thing to learn, and looking away ends it | Low |
| A5 | A click during a stroke queues one more stroke | Ignore it; or speed the handle up | A real handle has a pace of its own | Low |
| A6 | Too much wind cools the bed | Cap the heat only | Cold air blown past the fire is why it cools in life | Low |
| A7 | Advice by trying blows on a copy | Move the guides; larger stock; a stronger hammer; better rules of thumb | It cannot contradict the forge, and it changes no result | Medium |
| A8 | "Leave it here" sends the smith to the spot with the most to gain | Only ever advise at the aim | Players worked one spot far too long | Low |
| A9 | Heat words hold through 25 K | A delay in seconds | It follows the metal and not the clock | Low |
| A10 | Kept austenite breaks down between a light straw and bronze, only on reheating | At one temperature; or over days at rest | Close to how steels behave, and it leaves the quench as it was | Low |
| A11 | 30 % of a short piece's free length stays out | A fixed 9 cm for every piece | A short piece reaches the water without the tongs going in | Low |

*Changed later:* A2, `Q` speaks of the tip (99). A7 and A8, the line promises only blows it has tried on the bar as it lies, and sends the smith to a spot once (96 to 98, 132 to 134). A10, what the quench kept is gone by full golden straw and softens with the rest.

### The anvil, second part: bends, eyes and chemistry (#23)

| # | Chosen | Other options considered | Why this one | Cost to change |
| --- | --- | --- | --- | --- |
| A12 | Tools are part of the anvil, on one key (`T`) | Items carried to it; a key each | Nothing more to fetch, and one key to learn | Low |
| A13 | The spot under the aim goes to the tool | The player finds the hardy and the hole | The aim is already the player's way of pointing | Low |
| A14 | `C`, the cut on a drawn line, is off in a Journey | Keep it; keep it at a cost | It would make iron vanish on a line | Low |
| A15 | Phosphorus counts how hard one blow is, and never adds up | One crack counter for all | Light blows on bog iron must stay safe | Low |
| A16 | Sulphur's band fades in from 1090 K and out by 1400 K | Hard edges at 1150 and 1350 K | A cliff of one degree cannot be seen | Low |
| A17 | Slag counts only where the bar is pulled open across it | Weaken the bar everywhere | It is harmless along the load, as docs/04 says | Low |
| A18 | The cause is said as the crack opens | Only when it breaks | The player can still save the bar | Low |
| A19 | A bend is a turn between slabs, and a slab stays straight | Curved slabs; a free centre line | Volume is exact, and a bar without turns is today's bar | High |
| A20 | A bent joint gives back its bend before a straight one takes one | Bend wherever the moment is largest | A smith can get the bar straight again | Low |
| A21 | A stout cold bar springs, because the tongs give | Bend a little with every blow | Nobody holds a cold square bar against a sledge | Low |
| A22 | A part that stands up takes 40 % of a blow | None | Otherwise a square bend could never be undone | Low |
| A23 | Curl only for flat bars struck in the outer half | Curl from any blow off the centre | Beginners would curl every bar | Low |
| A24 | An eye takes no metal from the shape; the outline drawn is pushed apart | Cut the hole out of the section | The mass stays right to the gram | Medium |
| A25 | A short offcut becomes its guide's part if the bar was half way to that shape | Always scrap; ask the player | A wedge is made on the end of a bar and then parted | Low |
| A26 | Offcuts lie beside the smith | Let them roll; put them on the rack | Always in reach, and never inside the stump | Low |
| A27 | Twenty guides on `P`, and `Shift` + `P` goes back | A menu; only what the ledger suggests | No new screen. The ledger can still choose one | Low |
| A28 | Only what hangs past an edge, or is already bent, bends | Turn the bar wherever it stands off the anvil | Hammering a guide out kinked thin tips | Low |
| A29 | The next step is said from 78 % fit | Only at 100 % | A part that near its outline works | Low |

*Changed later:* see 130 and 131.

### The Journey (#19)

| # | Chosen | Other options considered | Why this one | Cost to change |
| --- | --- | --- | --- | --- |
| J1 | Wear is written into the piece's shape; there is no wear number | A sharpness value per tool; wear only on the edge | It shows, and the forge undoes it by the rules it already has | Medium |
| J2 | The thinner end is the working end | The tip always; let the player choose | It is what a person would see | Low |
| J3 | A piece is named by its shape, then by its guide | Ask the player; the guide alone | No menu, and a bad drill is still a drill | Low |
| J4 | Tools and trials share one set of strength laws | Tuned pass marks for each trial | "By the same rules" is then true by construction | Medium |
| J5 | Trials are strokes by the player, with a close view | A film to watch; a letter with the result | It is judged by use, in their own hands | Medium |
| J6 | The trial sledge gives 50 to 90 J | The mine's 180 J; a fixed blow | Sound iron survives it and bog iron does not, with R's rock too | Low |
| J7 | Parcels wait for a sign the player has met the subject, at least two mornings apart; a finished one always brings the next | Fixed days; all at once | It fits any order of play and cannot get stuck | Low |
| J8 | A pick and a plain bar are never offered for a trial | Offer anything; ask first | Nobody gives away their pick by mistake | Low |
| J9 | The owner's answer is said at once and kept in the letter | A letter next morning | The cause is still fresh | Low |
| J10 | One block in the smithy for all handle work | At the anvil; anywhere | The anvil already uses `E` for the bar | Low |
| J11 | A pulled handle becomes a stick by the block and can be used again | It vanishes; it stays on in the fire | Nothing disappears, and the head really is off | Low |
| J12 | A stick of firewood makes a poor handle | Only ash | Nobody is stuck without a handle | Low |
| J13 | Seasoned ash lasts several hundred blows, green wood about a sixth of that | Handles never loosen; a fixed life | Long enough to forget, short enough to matter | Low |
| J14 | The ledger is a flat page over the picture | A 3D book in the hand | Legible, and it costs no draws | Medium |
| J15 | `A`/`D` change the part of the book, `W`/`S` the page | A mouse pointer | The mouse stays captured | Low |
| J16 | The handwriting uses fonts the machine has, and `T` gives plain type | A bundled font | No downloaded asset | Low |
| J17 | Notes give no chemistry, even the third time | Name the element | A person standing there could not know it | Low |
| J18 | A player who has not found the letter is told of it once, after 25 s | A marker; nothing | It is behind them when they start | Low |
| J19 | The ending needs own ore, at least 0.3 % carbon, about 40 HRC and no crack | Any blade; a fit score | "A blade of your own steel", and nothing more | Low |
| J20 | An unreadable Journey stays where it is and is not written over; only Free forge sets its save aside | Set both aside | docs/07 §10 says so, and a newer version may still read it | Low |
| J21 | The gate, box and stand are at the yard's west edge | By the door; by the stream | Away from the bog, the adit and the woodpile | Low |

*Changed later:* J6, Alden strikes the last blow himself, 150 J (106). J1, wear nobody can see yet is gathered and written every ten seconds. J18, the letter hangs on the hearth now, and the word comes after 15 s (205, 207). J21, the box is on the yard's own gate and the stand is just inside it (192). See also 107 to 109, 135 to 141 and 187 to 196.
