# 04 · Smelting and smithing

**Status** — Rewritten on 2026-12-28 for the base game, and built. Where play asked for something else than first planned, the section says what the game does. The detail of the older forge lives in the docs that section 8 names. Requirements: `SMT` in [01](./01_prd.md).

The path is ore → dressed ore → bloom → bar → steel. Four numbers travel along it and never reset: **slag, carbon, sulphur, phosphorus.** What the player does wrong at one step is felt at a later one, and can be traced back.

If the smelting track runs late, it ships in this order: charcoal, bloomery and bloom; roasting and washing; folding; steel.

## 1. What travels with the iron

```
Composition = { c, s, p, slag }   mass percent, the rest is iron
```

- Every lump of ore, bloom, bar and tool has one, plus its **origin**: which ore, from where, which smelt, how many folds.
- Mixing two lots gives the average by mass.
- The record is open: a later ore may add copper or manganese as an optional number, and a missing one means none.
- Free forge bars are clean: `{ c: 0.2 or 0.8, s: 0, p: 0, slag: 0 }`, so nothing there changes.

## 2. Charcoal

The only fuel for the bloomery, for welding and for steel. Made in the yard in an earth-covered clamp. The hearth can also burn split cordwood: smoky, 1150 K at most, enough to draw a pick sharp and no more.

1. Stack cordwood round a central post. Cover it with bracken and earth. Leave vents at the foot.
2. Drop embers down the middle.
3. It burns for **two nights**. The smoke tells the state:

| Smoke | Inside | Do |
| --- | --- | --- |
| Thick white | Water leaving | Wait |
| Yellow-grey | Wood turning | Wait, and patch cracks in the cover |
| Thin blue | Done | Close every vent |
| None, and the cover glows | Burning away | Close it now. Each hour costs charcoal |

300 kg of wood, about one tree, gives 60 kg of charcoal when closed at blue smoke. There is room for two clamps. Opened at yellow, a third is half-burnt brands that smoke in the hearth. A crack left open burns a hole in the yield.

| What uses it | How much |
| --- | --- |
| One smelt | About 28 kg with the ore, 19 kg to fill the shaft, and 7 kg to dry and heat it |
| The hearth, blown | About 2 kg for each hour of the day, six real minutes |
| The hearth, banked overnight | About 3 kg |

Journey starts with 30 kg of charcoal in the yard and 6 kg in the hearth. You can forge before the first clamp is ready.

## 3. Dressing the ore

| Step | By hand | What it does |
| --- | --- | --- |
| **Sort** | Break lumps on a flat stone, throw out pale waste | Cuts waste rock by a quarter. Pyrite can be thrown out where its pieces are big enough to see, which is in magnetite: up to two fifths of the sulphur |
| **Break** | Hammer to walnut size | Big lumps come out of the furnace raw in the middle. Dust chokes it |
| **Wash** | Swirl in a basket in the stream | Clay and light waste leave. Swirl too hard and ore goes too |
| **Roast** | On a wood fire in the roast pit, about an hour of the day | Drives off water and 60 to 85 % of the sulphur. Makes the ore porous, so it reduces faster |

Roasting shows itself: white steam (none from magnetite, which holds no water), then a sharp yellow-blue haze while sulphur burns off, then clear shimmer. Stopped in the haze, sulphur stays. Too hot, above about 1150 K, the ore fuses and locks the rest in.

Before it is lit, the pit says what its wood is good for: too little to heat the load through, as much as it needs, or so much that the ore would run together. For ore broken to walnut size that is about 20 to 30 kg, whatever the load. Lumps as they were dug take just about 30, a little short of what would fuse them. For lime and brick it is about the weight of what is burnt.

Waste rock matters because it leaves the furnace as slag, and **each kilogram of silica takes nearly two of iron with it.** Crushed limestone, a scoop for every seven of ore, takes the iron's place. Too much stiffens the slag.

### 3.1 Lime and brick

The roast pit also makes the two things the chimney needs. Both take a night and cordwood.

| | In | Burned | Right | Wrong |
| --- | --- | --- | --- | --- |
| **Lime** | Fist-sized limestone, layered with wood | Overnight, above about 1150 K | White and light. Hisses and swells in water, then mixes with three parts of sand | Too cold or too big: a grey stone heart that will not slake |
| **Firebrick** | Clay with sand and a third of crushed old brick, pressed in the mould and dried a night | Overnight, slowly | Rings when tapped | Put in damp, it bursts |

Limestone loses 44 % of its weight in the fire, as gas.

## 4. The bloomery

A clay shaft 1.2 m tall and 0.3 m across inside, with a tuyere, a slag hole and a breast wall that is broken open at the end. It never melts the iron. Hot gas takes the oxygen out of the ore, liquid slag runs down, and grains of iron stick together into a **bloom**.

### 4.1 The burn

Add ore by the scoop as the stack sinks. The [furnace](../src/core/smelting/furnace.ts) takes charcoal (right mouse, 2 kg), ore (`R`, 1.5 kg) and limestone (`T`, 1.5 kg). It has no scrap charge. Light a small fire first to dry fresh clay before blowing hard.

1. **Dry it.** A small fire until the clay turns from dark to pale. A wet shaft cracks under blast.
2. **Bring it up.** Fill with charcoal and blow until the coals at the top glow.
3. **Charge.** Ore and charcoal in turns, in scoops, as the stack sinks. The player sets the ratio.
4. **Hold the heat.** The yard has its own small bellows, found with the ruin. They work as at the forge: a steady rhythm.
5. **Tap the slag** when it gurgles at the tuyere. It runs out bright. Left in, it drowns the bloom and cools the blast.
6. **Burn down and break in.** Pull the breast wall and drag the bloom out with tongs.

### 4.2 What decides the result

| Cause | Effect |
| --- | --- |
| Shaft below about 1350 K | Slag stays stiff and the bloom is ragged and half ore |
| 1400–1500 K | Good iron |
| Above about 1550 K for long | Iron takes up too much carbon and runs as brittle cast lumps, which are lost |
| More charcoal for the ore: 1.2 to 1.6 parts | Carbon from about 0.05 % up to 0.5 % |
| Long, even blowing | A bigger, denser bloom |
| Charging too fast | Ore reaches the hearth unreduced and leaves as slag |

**Signs to steer by:** flame colour at the top (yellow is working, blue-violet is rich, dull is cold), the sound at the tuyere, the colour seen through it, the colour and flow of tapped slag.

### 4.3 The bloom

Iron recovered is what is left after the slag has taken its share:

$$m_{Fe} \approx \eta\, m_{ore}\,(Fe - k\,SiO_2)$$

with *k* 1.9 without limestone and 1.2 with the right amount, and *η* from 0.3 for a poor burn to 0.55 for a good one. The bloom weighs about a third more than its iron, because of the slag in it.

| From 20 kg dressed | Good burn | Sulphur in the iron | Phosphorus |
| --- | --- | --- | --- |
| Bog iron | 5 kg bloom, one to two bars | 0.02 % | **0.15–0.25 %** |
| Hematite | 7 kg, two to three bars | 0.015 % roasted, 0.05 % raw | 0.03 % |
| Magnetite | 8 kg, three bars | 0.03 % roasted, **0.15–0.25 %** raw | 0.02 % |

About 8 % of the ore's phosphorus ends up in the iron, and the rest leaves with the slag. Charcoal ash adds a little. A fresh bloom is a sponge: about a quarter of it is slag.

## 5. From bloom to bar

### 5.1 Consolidating

On the oak stump, with the sledge or the forge hammer, at a yellow heat.

- **First, tap it all round.** Light blows close the sponge, and slag runs out in bright drops. A hard blow now breaks it into pieces, which can be saved but cost iron.
- **Then hit harder.** As it closes it rings less like gravel and more like metal.
- **It must be hot.** Slag is liquid only above about 1420 K. Below that, blows trap it, and the bloom cracks.
- Turn it after every few blows and work it toward a block.

The bloom reheats in the hearth. A hearth that cannot reach welding heat gives one good working, straight from the furnace, and iron with about 7 % slag. That is what the first bars are like.

### 5.2 Folding and welding

Needs **1480 to 1580 K** in the metal, which needs the chimney ([05](./05_workshop_building_and_crafting.md)).

1. Draw the block out, cut it half through, fold it.
2. Sand on the faces at orange heat. It melts and carries the scale out.
3. Back to the fire until the surface looks wet and slick. Sparks mean it is already burning. Under a chimney of 3 m the slow stroke that serves a bar stops at yellow, so a weld is blown at a quicker beat. The game says so when the lump is as hot as such a fire makes it, and again when it is ready.
4. Quick firm blows from the middle outward.

A good weld is silent and seamless. A cold or dirty one leaves a dark line that opens later. Each fold cuts the slag by about half, and evens out the carbon:

| Folds | Slag | Use |
| --- | --- | --- |
| 0 | 7 % | Nails, brackets, a rough pick |
| 1 | 3.5 % | Wedges, straps |
| 2 | 1.8 % | Drills, tools |
| 4 | 0.5 % | Springs, blades |

Each fold loses about a tenth of the iron as scale. The fold itself is done in steps with real heat and real blows. The bar's full shape simulation starts when it leaves the stump as stock.

### 5.3 What comes out

Bars of the size the anvil already uses, 300 × 24 × 24 mm, with their composition and origin. From there a bar is a `Workpiece` like any other, and everything the forge does applies.

## 6. Steel

Plain bloomery iron will not harden. Two ways to get iron that does:

- **A rich burn.** More charcoal, longer. Gives 0.3 to 0.5 %, uneven, good for drills and wedges once it has been folded.
- **The steeling box.** Pack bars in charcoal dust, seal the clay box and leave it in a full charge of charcoal overnight. The temperature rises with chimney height from about 950 K at 0.9 m to 1200 K at 3 m. [Carbon uptake](../src/smelt/steeling.ts) starts above 1000 K and reaches full rate at 1200 K. A poor seal and phosphorus reduce it. Carbon enters at the surface, so thickness matters.

| Section | One night | Two nights |
| --- | --- | --- |
| 6 mm | 0.8 % | 1.1 %, too much |
| 12 mm | 0.5 % | 0.75 % |
| 24 mm | 0.2 % | 0.35 % |

So the player draws a bar thin before steeling it, and can fold it back afterwards. A leaking seal burns the bars. Phosphorus slows the carbon and makes the result brittle, which is why bog iron never makes a good blade.

*Shortened:* the real process took days. *Simplified:* the carbon is even through the bar.

## 7. What chemistry does at the anvil

New effects in the existing forge and heat model. With a clean bar they are zero.

Phosphorus also hardens plain iron, by about 40 HV for each 0.1 %. That is why a drill of bog iron, which no quench can harden, still cuts limestone.

Bog iron must stay **usable**: at 0.15 to 0.25 % phosphorus it takes light and medium blows cold, and breaks under full ones. Test 11 in [03](./03_mining_and_geology_system.md) section 11 holds this.

| | When | What happens | What the player sees |
| --- | --- | --- | --- |
| **Sulphur** | Worked between about 1150 and 1350 K | Ductility falls. At 0.05 % edges tear on hard spreading; at 0.10 % the bar tears wherever it is worked | Ragged dark tears across the edges |
| **Phosphorus** | Cold, below about 350 K, under a blow or a load | Toughness falls. At 0.12 % a hard blow can crack it; at 0.30 % it snaps | A flat, bright, coarse break |
| **Slag** | Bending, splitting, punching near an end | Strength across the bar falls | A crack that runs along the bar, dark inside |
| **Carbon** | Quenching | As today | As today |

A smith's answers must work: sulphurous iron forges safely at a bright yellow heat above the band or a dull red below it. Slag stays harmless when it runs with the load: a bar drawn out is pulled along its strings, however deep the neck. Phosphorus is only a problem for things that are struck, and a full blow finds it on the face, over an edge, across the horn or on the hardy.

The crack, the break and the ledger name one cause, the thing that took most of the iron's toughness away. Burning counts among them. Sound iron that cracks through was worked too cold or too far.

A broken piece shows its cause: a cold break is bright and a hot tear dark, and the words name it. A ragged edge and a crack along the bar are not modelled in the shape yet. The commissions in [06](./06_gameplay_loop_progression_and_originality.md) depend on that.

## 8. The forge

### 8.1 The working forge

Heat, hearth, shape, blows, cracks, breaking, quench, temper, bench and grindstone work as the [player’s guide](players-guide.md) describes. The design is in docs 09 to 18: handling in [12](./12_m1_handling_plan.md), heat treatment in [13](./13_m5_heat_treatment_plan.md), bench tools in [14](./14_m6_bench_tools_plan.md), the strike in [17](./17_strike_v2_design.md).

### 8.2 Round 6 playtest record

The following list preserves the original problems and acceptance targets for the fixes integrated through [PR #22](https://github.com/guinacio/ember-and-vein/pull/22) and [PR #25](https://github.com/guinacio/ember-and-vein/pull/25). For current inputs see the [controls](players-guide.md#controls).

| | Problem | Wanted |
| --- | --- | --- |
| F1 | Every dip starts at full depth, so quenching only an edge takes 22 notches of the wheel | The dip starts where it was last set, and a quick way to go to shallow |
| F2 | The tempering countdown climbs while the player waits | A time that only falls at a steady heat, or no seconds |
| F3 | The camera at the temper plate hides the colours | The colours are readable from where the player stands |
| F4 | A bar laid flat in the tub leaves about 9 cm out of the water | It goes in whole |
| F5 | A short piece hardly reaches the water or oil | Depth is measured from the piece |
| F6 | Clicking the bellows wildly gives the hottest fire | It overblows and cools, as the README says |
| F7 | "Hardening point" was misread by two players | Words that say what will happen |
| F8 | Guides cannot be reached from the bar in the time players have | A knife can be finished: 80 % fit within one sitting. Change the guide, the stock, the advice or the hammer's effect, and say which and why |
| F9 | "Cooling, strike now" flickers at one temperature | A steady word |
| F10 | A tempered bar dipped again reads as still hardening at 64 HRC | Check the cause: kept austenite should break down in tempering |

### 8.3 Bends

A bar can be curved, and straightened again.

Today `forge/bend.ts` lets a blow set a bar **down** onto the anvil by moving its stations sideways. The bends here also turn them, and build on that rule.

**Bends and eyes are on in a Journey and off in Free forge**, by one flag passed with the blow. Without it, every blow gives today's result.

- Every station can turn a little against the one before, in two directions. A bar with no turns is **exactly** today's bar.
- **Over an edge:** part of the bar on the anvil, the rest past it. A blow on the overhang bends it at the edge when the metal there is hot enough to give. Cold stock springs back.
- **Round the horn:** the bend takes the horn's curve.
- **Straightening:** hump up on the face, and strike the hump.
- Bending stretches the outside and squeezes the inside. Cold or bad iron cracks on the outside, and slag shows here.
- Bevelling one edge lengthens it, so the blade curls away from the edge. Smiths expect it.
- Heat stays with the metal. A bent bar in the fire, the tub or the tongs lies as its shape allows.

### 8.4 Eyes

A hole for a handle, made hot without losing metal.

1. **Punch** over the pritchel hole from one side until it feels solid, turn the bar, and punch the dark spot from the other. A small slug falls out. It is about 5 g and is not weighed. Taking the punch in hand puts the spot over the hole.
2. **Drift** with a tapered oval pin. The eye opens and the cheeks swell.
3. Dress the cheeks with the hammer, as anywhere else on the bar.

An eye off the centre has one thin cheek, and that is where it will break. Punching too cold cracks it. An eye is oval, runs through the bar, and has at least 4 mm of metal on each side.

### 8.5 Parting

Wedges, nails and hinges are made from the end of a bar, so a bar has to come apart, and in the ruin there is no bench yet.

- **At the anvil, hot.** Lay the bar over the hardy, a chisel that stands in the anvil's square hole, and strike until it parts. It is one straight cut across, with the same result as the saw's.
- **At the bench, cold.** Saw across the bar.
- **What falls.** In Free forge the fallen end is scenery. In Journey an ordinary offcut of at least 10 cm becomes stock and a shorter one becomes scrap. [Named parts](../src/core/stations/partedNames.ts) have their own rule.
- **A part made on the end of a bar gets its name when it is cut off.** Wedge, Feather, Nail and Pin are the guides whose last step is parting. The piece that holds the whole shape is the part, whatever its length, when the bar was cut and did not break, the cut lies at or behind where the shape begins, and the bar was at least half way to its guide. Usually that is the piece that falls. Held by the tip, it is the one that stays in the tongs. The other piece is a bar again.
- **A cut through an eye leaves two open forks**, and no eye on either. The line at the hardy says so before the blow. No iron is lost by it.

### 8.6 Hard at the end, in one heat

In a Journey a tool can be hardened and tempered from one heat, as a smith does it who has no plate.

1. Heat it to cherry and put **only its tip** in the water until a file skates off it. The body still glows.
2. Take it out. The hard end is rubbed bright, and the heat of the body runs back into it. The film on the steel is the one the temper plate shows, worked out from the real heat of the edge at each moment, so a hotter body gives less time.
3. Pale straw comes after 7 to 10 s, bronze after 13 to 17 s from a cherry heat. Water stops it there. The body is left to lose its glow in the air, about a minute, and is then cooled whole.

Taken to bronze, a pick is under 640 HV and over 0.35 in toughness, and no blow takes a flake off it. Water before any colour leaves it brittle, and after blue it is soft. Hardening all of it and heating it again over the coals or on the plate works as before.

**The tongs follow the hammer** in a Journey: they go up and down so that the bar lies flat under the next blow. A thick part, such as the eye of a pick, would otherwise hold the end off the face, and each blow would bend it down before forging it.

### 8.7 Not in the base game

The angled hammer die, slitting and shaping with the hardy, the shoulder and fuller dies, and drawing across the horn stay in [09](./09_end_to_end_smithing_plan.md) and [17](./17_strike_v2_design.md) for later.

## 9. What proves it

1. Iron, slag and every element add up at each step: what goes in comes out as bar, slag, scale or gas.
2. Washing raises yield. Roasting lowers sulphur by 60 to 85 % and never raises it.
3. The three ores give iron inside the table in 4.3 for a scripted good burn.
4. A bloom struck hard at once breaks. The same bloom tapped first does not.
5. Each good fold cuts slag by 40 to 60 %. A fold below 1420 K leaves cracks in the bar, which a hard blow or a bend opens.
6. Below welding heat no fold holds, whatever the player does.
7. A clean, straight bar without the bend flag gives identical results in every existing test. The baseline is today's code plus the fixes in 8.2, frozen when they merge.
8. A bar with 0.10 % sulphur tears at 1250 K and not at 1420 K. One with 0.30 % phosphorus breaks cold and forges well hot.
9. Bending and straightening returns the bar to within 1 mm, and volume changes by less than 0.1 %.
10. A scripted knife reaches 80 % fit.
