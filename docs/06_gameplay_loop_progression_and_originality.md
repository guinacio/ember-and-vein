# 06 · The Journey

**Status** — Rewritten on 2026-12-28 for the base game, and built. Where play asked for something else than first planned, the section says what the game does. Requirements: `JRN` in [01](./01_prd.md).

The Journey ties the mine, the furnace, the forge and the workshop into one story the player makes. It has a beginning, four problems to solve and an end. It never says "now do this". There is always a reason to do the next thing.

If the track runs late, it ships in this order: modes and saves, tools as items, the ledger, the first two commissions, the ending, the other two.

## 1. How it goes

| One possible route | The player | Why go further |
| --- | --- | --- |
| **1 · Cold ash** | Clears the fallen hood off the hearth, lights it, draws the old pick out again, finds the bog | It is what is there |
| **2 · First iron** | Digs bog iron, burns charcoal, builds the bloomery, makes a slaggy bar | The two old bars run out |
| **3 · Into the hill** | Forges a drill and wedges, sets timber, splits out hematite and building stone | The bog's iron keeps breaking, and the first parcel holds a tool that broke the same way |
| **4 · A real hearth** | Raises the chimney, folds and welds, repairs bench and grindstone | Clean iron still has slag in it |
| **5 · The hard ground** | Sets fires, clears the old shaft, brings out magnetite, roasts it | The best ore, and stone the old tools bounce off |
| **6 · Steel** | Steels bars in the box, hardens, tempers | Everything so far makes it possible |
| **The blade** | Forges a blade from ore they dug and steel they made, and hangs it on the empty pegs. The pegs want it straight, whole, hard and ground to an edge, and say which it is not | It is what the pegs are for |

These stages overlap. The [scripted Journey](../tests/journey-whole.test.ts) uses the old bars to make a drill and wedges before the first smelt. Builds have [physical prerequisites](05_workshop_building_and_crafting.md#5-what-can-be-built) and letters arrive in order.

**What ends the Journey.** The [pegs](../src/game/journey/ending.ts) accept a Knife or Short sword with a smelt in its record, at least 0.3% carbon, at most 0.35 radians of turn, every crack below 0.3, peak hardness of at least 392 HV and an edge along at least 10% of the blade. The check requires neither a particular steeling method nor completed commissions. The ledger opens and play can continue.

## 2. The first ten minutes

They give a reason to look round, one thing to mend, and something to see for it. Everything needed is in view, and one thing leads to the next.

1. **The first look.** The hearth is the only thing in the middle of the picture. Its hood has come down on the fire bed, and a letter is nailed to the post beside it. The worn pick lies on the floor below. After fifteen seconds without the letter the player is told once that it is there.
2. **The letter** is from the smith who left. It says what to do with the hearth, and names what else there is: the pick with its rolled point, the stream that runs rusty, his drift into the hill, the split bench, a sound grindstone without a frame, the empty pegs. Each is a reason to go and look.
3. **The repair.** Six strokes lift the stones off. It wants no material and no tool, and nobody can do it wrong. Until then the hearth cannot be lit. The dry kindling comes to light, and with it what went down under the hood: the temper plate, the oil pot and the compass.
4. **The payoff.** The flint, and tall flames that light the whole room. They burn down in a minute and a half, and by then the player has found the bellows.
5. **The pick.** Its point is as thick as a finger, and in the bog about one blow in three brings nothing up. The fire points to it: "That is fire enough for the pick." Drawn out at the anvil it wins about half as much again. This is the first forging, and it matters at once. To the forge it is an ordinary tapered bar, held by the eye, so it needs no new rule. Who goes digging first hears from the pick what it wants.
   - Its outline is there when it comes to the anvil, and the pick lies along it but for its end. So there is one thing to do, and it takes one heat. What it is to come to is said when it is laid down: "Its end is 13 mm thick. Drawn out to 7, it is a point again."
   - The game says when the end is thin enough: "That is a point again." Nobody can tell from an outline how thin that is. Taken off the anvil too soon, the pick says so as well: "Not a point yet: its end is 14 mm thick. At 7 it bites."
   - At the tub it is said before the dip if the steel is too cool to turn hard, while there is still time to go back to the fire.
   - Only its tip goes into the water (`Q` at the tub). It is told what a file would tell: hard, harder than it was, or as soft as it went in, and then what it wanted.
   - Out of the water while the rest still glows, the end is bright, and that glow draws the temper: pale straw after some eight seconds, bronze after about fifteen. The colour is named as it comes, and the right one is called: "Bronze. Into the water with it." The pick no longer chips. Too soon it is as brittle as it was, and too late it is soft. Both are said, and both can be put right in one more heat.
   - Once the glow behind it is out, the rest of the piece goes in by itself, so that it comes out cool enough to hold. A pick that is plunged whole is hard all through, and chips until it is tempered. It says so when it does.
   - Its handle waits on the chopping block under the window. Whoever carries the bare head about hears so, once the head has been worked, and the block takes the head straight out of the tongs. It may still be warm, up to about 200 °C, where wood begins to char.
6. **The stream runs rusty** where the bog is, and the mended pick points to it. The pick goes in.

The letter opens the ledger. `Tab` brings it back, and hanging a qualifying blade opens it at the ending.

### 2.1 Help at the station

Nobody is asked to learn keys before they start. The title card keeps its list folded behind `Every key`.

- **One key at a time, where it is needed.** A station names the key that a first piece needs next. Once the player has used it, a few times for a stroke and once for a switch, it is gone and the next one comes.
- **Never stuck on one.** A hint nobody follows gives way after 25 seconds, and comes round again after the others.
- **Always there.** `K` shows every key of the place the player is at, and hides them again.
- **By its name.** What the forge says of "the bar" it says of the pick or the hinge.
- **With where it is.** A thing that is missed is said with its place: "That wants an axe. One hangs in the smithy, on the wall by the door." What a build wants and nobody has yet is said with how it is made.
- **When it is due.** Nothing is said about a later step before the one in hand is done. A stroke that is known already comes back only when it is needed and is not being made: "The fire wants air."
- **Nothing that cannot be done.** A key that would only be refused is not offered. Whoever presses it anyway hears why: "There is no room to lay it down here."
- **Kept with the game.** What has been learnt is remembered, for Free forge and for the Journey apart. A fresh game begins at the beginning.

What a station can do is listed in one place, `src/game/lessons.ts`, in the order it is taught. A new station adds its hints there.

## 3. The four commissions

Each comes as a parcel at the gate in the morning: a broken tool and a letter. Each turns on one of the four numbers in the iron. The player examines the break, works out the cause, and makes one that will not fail the same way.

| | Who and what | What broke | The cause | What the player must get right |
| --- | --- | --- | --- | --- |
| **1** | **Alden**, quarryman: a splitting wedge | Snapped on a cold morning, flat and bright | **Phosphorus.** It is bog iron | Iron from hematite. A taper that drives. A soft head |
| **2** | **Mara**, herb grower: a pruning hook | The edge rolled over and will not hold | **Carbon.** Plain iron, never hardened | Steel, a real bend for the hook, hardened, tempered, sharp |
| **3** | **The miller**: a sluice-gate hinge | Torn at the bend while it was being made, ragged and dark | **Sulphur.** Ore that was never roasted | Clean iron, an eye, a hook bent without a crack |
| **4** | **Corin**, clockmaker: a flat spring | Split along its length, then stayed bent | **Slag**, and too soft a temper | Iron folded clean, steeled, drawn even, tempered blue |

[Deliveries](../src/game/journey/commissions.ts) come in order on mornings at least two days apart. Alden writes after a smelt, Mara after a split, the miller after a fold or four builds, and Corin after steeling. After Alden, finishing the previous job also satisfies the next milestone. Letters can wait.

### 3.1 Judged by use

The finished piece is tried on a stand inside the gate, and its trial is **shown**, not reported. The owner's answer comes at once. Each is a short scene with the player's real piece and the same rules as the rest of the game:

| | The trial | It passes if |
| --- | --- | --- |
| Wedge | Driven into a limestone block in the cold of the morning, by the player | The block splits and the wedge is whole |
| Hook | Draws through green ash, stroke after stroke | It cuts, and still cuts at the end |
| Hinge | Hung, loaded with the gate and swung | It holds and does not open at the bend |
| Spring | Clamped, bent to 30° and let go | It returns straight |

No score. The piece holds, or it fails in the way its flaws predict. A failed one comes back with a line from its owner about what happened, and the player can try again. A piece that passes with something wrong gets an honest word: "It works. The head is spreading."

### 3.2 What they bring

Not money. Each owner sends something useful from their trade, and a page for the ledger:

| | |
| --- | --- |
| Alden | A set of good old feathers, and where he would drive the drift |
| Mara | Ash billets, seasoned three years |
| The miller | 60 kg of firebrick, out of an old bread oven |
| Corin | A graver and touchmark blank. Stamping is still planned |

## 4. The ledger

`Tab` raises the old smith's book. It is written in his hand at first, and in the player's after that. It says what a person would note down, and never what the player has had no way to know.

| Part | Holds |
| --- | --- |
| **Letters** | Open and finished commissions, the broken tools and what the player saw in them |
| **What I have seen** | Notes that appear after the thing happens: "Red heat, and it tore at the edge. The haze was still on that ore." Each has a small drawing |
| **Plans** | A drawing for each build and tool, with what it needs and what is still missing |
| **Pieces** | The record of each finished piece |
| **The hill** | A sketch of the old drift with the last 60 soundings |

Notes start with what the player observed. Some repeated mistakes have a further hint.

### 4.1 The record of a piece

An illustrative record, drawn from the history of the piece.

> **Drill, the second.** Red ore from the first lens, second smelt. Folded twice, a little slag left. Steeled one night. 212 blows in nine heats, hottest a bright yellow. Water, tempered to bronze. Dressed once. Split eleven blocks.

The numbers behind it, such as carbon and hardness, sit on the back of the page for those who want them.

### 4.2 The touchmark (later)

Corin's blank and graver arrive. The Touchmark guide can help shape a punch. Even if the prompt suggests cutting a mark, engraving and stamping are still design proposals.

**Proposed interaction.** A small steel punch, Corin's blank or one the player forges. At the bench they cut a simple mark into its face with a few strokes on a coarse grid, then harden it. One blow at a dull red heat stamps a piece, and the mark stays in the metal and in the ledger.

## 5. Time

- **The day.** Ten minutes pass for each real one. Morning at six, dark by about seven in the evening. The player may work through the night by lamp and hearth.
- **Light** follows it: cool morning, plain noon, the long dusk the game already has, night. Colours of hot iron are easiest to read in the evening and at night, as they are for a real smith.
- **Rest** on the cot, at any hour, moves to the next morning. Slow jobs move on. The fire is banked. What was hot is cold.
- **The clock does not run while the game is paused or in the ledger.**
- There is no deadline anywhere.

Free forge has no clock. It is always dusk.

## 6. When things go wrong

Recovery should cost materials and time. These are the known ways back from common setbacks.

| | Then |
| --- | --- |
| A bar parts or breaks | Ordinary offcuts of at least 10 cm are reusable. Shorter scrap cannot be charged into the [bloomery](../src/core/smelting/furnace.ts) |
| A fall catches the smith | [Mine mishaps](../src/core/mine/mishaps.ts) protect a pick in hand or nearby and the lamp. A worn pick can be drawn out again |
| Out of charcoal | The wood is there. The hearth burns it badly, but hot enough to sharpen the pick |
| The drift falls in | It can be cleared, or a new one started beside it |
| A commission fails | It comes back. Try again |
| Buried or out of air | Wake at the adit the next morning ([03](./03_mining_and_geology_system.md)) |

**Design goal.** A Journey should always be recoverable. Completing one route does not establish that every possible loss of tools or materials leaves a way back.

## 7. Help and settings

| Setting | |
| --- | --- |
| **Pace** | Workshop (default) or Realistic: heating and drilling rates |
| **Tools really break** (Journey) / **Real damage** (Free forge) | On by default in Journey, off by default in Free forge. With damage off, the game announces a break and keeps the piece intact |
| **Captions** | On. Words for the sounds that matter: "Hollow behind" |
| **Steady view** | Off. Turned on, the view does not jolt with blows at the rock or the anvil, landings and falling rock |

The title card shows each game the settings that do something in it. Captions and Steady view belong to the Journey.

Prompts say what a key does and what the player could notice. They do not give the answer. Section 2.1 says how they teach.

## 8. Sounding like itself

The words in the game are plain and a little dry. A working person wrote them. They name what is there, avoid praise, and never joke about failure.

- "Yellow haze. The sulphur is still coming off."
- "It drives, but it is bending."
- Not: "Great job! Perfect smelt!"

## 9. What proves it

1. A scripted player can finish a Journey from the starting salvage, using only what the rules allow.
2. From any reachable stock of materials and tools, the next bar can still be made.
3. Each trial passes for a piece made the right way and fails for one with the old flaw, **by the same rules as the mine and the anvil**. No trial checks a list.
4. Notes never mention something the player has not met.
5. Each line in a piece's record can be traced to an event in its history.
6. A save made at any moment, in any place, comes back the same: the mine, the fires, the jobs, the clock and the piece in hand.
7. Free forge's save is unchanged, and its play differs only by the round 6 fixes.
