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

## Settled while building the skeleton

| # | Chosen | Other options considered | Why this one | Cost to change |
| --- | --- | --- | --- | --- |
| 64 | The title offers both games, opens in Free forge the first time, then in whichever was played last. Changing over loads the page again | Start in the Journey; ask every time; swap games without a reload | Free forge is finished and the Journey is not yet. A reload cannot leave half of one game behind | Low |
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
| 107 | Tough iron bends and brittle iron breaks, with everything between them and no hard line | A limit above which iron snaps | Phosphorus and slag come in any amount, and a line would make two nearly equal bars behave as two metals | Low |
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
| 134 | When the hammer can do no more, the last line says what is left: metal that stands over is for the bench, and metal that is missing does not come back | One line for both; or silence | It is the only place the player learns that a thin spot is final | Low |
| 135 | The words for the way out stay until the bar lies on the anvil | Drop them at the first movement | A slide takes a second or two, and the line would blink | Low |
| 136 | Tough iron bends and never snaps, in the hill as at Alden's trial. Only iron made brittle by phosphorus, by hardening or by a crack breaks | Any iron breaks at a hard enough blow, as in the first version | A clean wedge that snapped would tell the player the wrong thing about their iron | Low |
| 137 | Hard only at the struck end, a wedge loses a piece of its head; hard all through, it snaps in the body | It always snaps; or the head always goes first | Both happen in life, and each says where the hardening went wrong | Low |
| 138 | What a stroke of a trial does to a piece stays on it, and leaving in the middle does not count as a try | Nothing happens until the trial is over; or leaving is a failed try | The piece is real, and changing your mind is not a failure | Low |
| 139 | A set forged from two irons is a mix of both, by weight | It takes after the first one only | Iron is counted to the gram everywhere else | Low |
