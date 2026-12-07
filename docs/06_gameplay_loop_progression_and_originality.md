# 06 — Gameplay Loops, Progression & Originality: *Ember & Vein*

**Version:** 1.0  
**Status:** Pre-Production Master Plan  
**Parent Index:** [00_master_index.md](file:///C:/Users/guina/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/ce39f39c-f3d1-4f4f-90ce-4ed387d237fb/00_master_index.md)  
**Product Vision & Scope:** [01_prd.md](file:///C:/Users/guina/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/ce39f39c-f3d1-4f4f-90ce-4ed387d237fb/01_prd.md)

---

## 1. What Makes *Ember & Vein* Truly Original

Most crafting and smithing games treat metalwork as an **abstraction layer over inventory arithmetic**: raw materials go into a box, a bar fills up, and an identical weapon pops out. Even physics-forward smithing games often isolate the anvil inside a sterile mini-game disconnected from the mine, the workshop's architecture, and the real-world engineering purpose of the object being made.

**Ember & Vein** is built around a different thesis: **every step from stone seam to finished edge is one continuous physical, thermal, and spatial story.**

### 1.1 Explicit Contrast Against the Genre

| Design Dimension | Standard RPG / Menu Crafting | Survival / Recipe-Tree Crafting | Physics-Gimmick Sandboxes | *Ember & Vein* |
| :--- | :--- | :--- | :--- | :--- |
| **Ore & Mining** | Click rock node -> `+3 Iron Ore` in backpack. | Dig voxel grid -> smelt identical ore blocks. | Skip mining entirely; spawn infinite billets from a menu. | Read strata, sound walls acoustically, split along cleavage planes, crush, wash, and roast sulfur out. |
| **Heat & Fire** | Instant furnace button or flat fuel timer. | Coal + Ore -> Ingot after N seconds. | Static glowing bar with fixed heat-up rate. | Chimney height, tuyere angle, fuel type, and bellows cadence drive a `20 Hz` thermodynamic solver read via blackbody color (`750 K`–`1623 K`). |
| **Workshop Layout** | Cosmetic props or disconnected crafting benches. | Grid snapping for aesthetics; benches work anywhere. | Fixed single-room arena; tools float in menus. | **3D Ergonomic Circuit:** Hearth-to-anvil stride costs Kelvin; wall racks hold physical tools; waterwheel raceways power bellows and trip-hammers. |
| **Forging & Heat-Treat** | Click "Craft Sword" -> `Iron Sword (+12 DMG)`. | Mini-game QTE rhythm bar. | Loose clay-like mesh poking with little metallurgical consequence. | Real `Fe/C/S/P/Slag` alloy behavior: work-hardening cracks below `850 K`, hot-short tearing from sulfur, clay *hamon* differential hardening, oxide temper colors. |
| **Purpose & Quests** | "Craft 5 Iron Swords for the Guard." | Tech-tree checklist to unlock next tier's stats. | Freeplay sandbox or arbitrary buyer scorecards. | **Diagnostic Engineering Commissions** & **Broken Tool Forensics**: real failure mysteries solved through metallurgy and geometry. |
| **Object Identity** | Stackable, fungible item ID (`item_sword_01`). | Durability bar + generic stat roll. | Temporary score object; discarded after sale. | **Wabi-Sabi Provenance:** Every piece carries an inspectable Metallurgical Biography, natural acoustic pitch, repair scars, and your chiseled Touchmark. |

---

### 1.2 The Five Signature Original Systems

```mermaid
flowchart TD
    S1["1. Thermodynamic Spatial Choreography\n(Hearth-Anvil-Quench Layout & Stride Rhythm)"]
    S2["2. Acoustic & Chromatic Diegesis\n(Blackbody Glow, Temper Hues, Sounding & File Bite)"]
    S3["3. Wabi-Sabi Metallurgical Provenance\n(Lineage, Repair Scars, Chiseled Touchmark)"]
    S4["4. Diagnostic Engineering Commissions\n(Failure Forensics & Functional Testing Rituals)"]
    S5["5. Living Season & Weather Coupling\n(Rain, Frost, Snowmelt Torque, Daylight Contrast)"]

    S5 -->|"Ambient temp, humidity, stream flow"| S1
    S1 -->|"Cooling curve & thermal gradient"| S2
    S2 -->|"Player sensory feedback & craft choices"| S3
    S3 -->|"Verified material fitness & identity"| S4
    S4 -->|"Guild rep, new veins, blueprints & fixtures"| S1
```

#### 1. Thermodynamic Spatial Choreography
Your workshop is not a backdrop—it is a **thermal engine you arrange with your own hands**.
- Carrying a glowing `1350 K` billet (`~0.8 m` eye-level tongs hold) across `4.5 meters` of drafty floor drops it below optimal plasticity before you land five good blows; rearranging your stone hearth, anvil block, quench barrel, and tool rack within a tight `1.8-meter` pivot arc recovers entire seconds of golden working heat.
- **Player Psychology:** Turns base-building from cosmetic busywork into *kinetic mastery*. You feel your own improvement not as a `+10% speed` perk, but as the moment you realize rotating your horn toward the hearth saves two steps per heat.

#### 2. Acoustic & Chromatic Diegesis
Every piece of critical simulation data speaks through **light, color, spark, and sound** rather than floating UI meters (matching `FR-SYS-01` and `FR-SYS-02` in [01_prd.md](file:///C:/Users/guina/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/ce39f39c-f3d1-4f4f-90ce-4ed387d237fb/01_prd.md)):
- **Light & Color:** Blackbody incandescence (`750 K` faint dull red -> `1073 K` cherry red -> `1273 K` bright orange -> `1473 K` lemon yellow -> `1623 K` sparkling white/burn threshold), scale flaking at forging heat, and thin-film oxide temper bands creeping up ground steel (`470 K` pale straw -> `520 K` bronze -> `570 K` violet -> `600 K` peacock blue).
- **Sound:** A hollow limestone seam rings lower and muddier under your geology hammer; a solid billet *thuds* dull when hot and *rings* crisp as it cools; a hardened edge skates a steel file with a glassy *skitter* instead of a gritty *bite*; a cracked blade buzzes dead instead of sustaining a clear bell tone.
- **Player Psychology:** Creates deep **embodied flow state**. You stop staring at numbers and start *listening* to iron and rock.

#### 3. Wabi-Sabi Metallurgical Provenance
Nothing in *Ember & Vein* is disposable or factory-clean.
- Hammer facets, minor scale pits, a forge-weld scarf you had to re-flux twice, or a brazed bronze collar repairing a winter crack remain visible on the 3D mesh and recorded inside the object's **Metallurgical Biography**.
- Rather than punishing minor aesthetic flaws, the world respects **honest craft**: an axe head with subtle hammer-planished cheeks and a sound heat-treat earns praise for character, while structural defects (entrapped slag, sulfur micro-tears, un-tempered brittleness) show up authentically during physical stress tests.

#### 4. Diagnostic Engineering Commissions
Instead of generic kill/fetch quotas, villagers and Guild masters present **physical engineering problems** grounded in mechanics, climate, and material failure.
- You do not craft "Tier 2 Pickaxe"; you diagnose *why* Alden's iron splitting wedge shattered in January frost, trace the fracture to cold-short high-phosphorus bog iron, mine cleaner magnetite, smelt/consolidate it cleanly, differentially temper the point vs. the struck poll, and verify it on the vise before delivery.
- **Player Psychology:** Elevates the player from laborer to **village metallurgist and detective**. Failure becomes educational rather than arbitrary.

#### 5. Living Season & Weather Workshop Coupling
Time and weather are not skybox wallpaper—they alter physics, logistics, and workshop rituals:
- Daylight makes faint `750 K`–`900 K` dull-red heat harder to judge unless you step into the smithy's shade; dusk lets temper colors and blackbody gradients sing.
- Rain threatens uncovered charcoal mounds and rusts un-oiled bright steel; freezing winter accelerates air cooling between hearth and anvil while giving crisp icy quenches; spring snowmelt turns the creek into high-torque waterwheel power while flooding lower mine drifts.

---

## 2. The Provenance & Metallurgical Biography System

Every finished tool, blade, spring, casting, or structural fitting carries an immutable, inspectable **Metallurgical Biography** generated directly from the `20 Hz` simulation log of its creation—never faked or randomized after the fact.

### 2.1 Anatomy of an Object's Lineage Record

| Field | Captured Simulation Source | Diegetic Representation (Ledger / Inspection) |
| :--- | :--- | :--- |
| **Ore Origin** | Exact mine stratum / adit vein IDs blended into the smelt | *"Adit 2 Seam B Magnetite (70%) + Fen Bog Iron (30%)"* |
| **Fuel & Atmosphere** | Primary fuel burnt in bloomery/hearth + oxidizing/reducing ratio | *"Seasoned Oak Charcoal; clean reducing heart"* |
| **Carbon & Impurity Profile** | Final alloy vector `{ Fe, C, Cu, Sn, Zn, Mn, P, S, Slag }` | *"Medium-High Carbon (~0.78% C), Low S/P, 1.4% residual silicate slag"* |
| **Peak Heat Reached** | Maximum Kelvin (`K`) experienced by any billet node | *"1455 K (Bright Lemon) — healthy welding heat, zero burn"* |
| **Strike Count & Tooling** | Total hammer blows landed, hammer types, tongs, and anvil zones used | *"142 strikes (Cross-peen & Rounding); drawn on horn & face"* |
| **Differential Temper Profile** | Hardness/temper gradient across spine, core, and working edge | *"Clay-masked spine (Spring Blue, ~590 K); Edge (Deep Straw, ~495 K)"* |
| **Natural Resonant Frequency** | Modal pitch (`Hz`) & sustain decay (`ms`) computed from mass, geometry, Young's modulus, and crack damping | *"Fundamental 684 Hz (F5+12c) — 2.4s clean decay"* |
| **Flaws & Repairs** | Logged micro-cracks welded, sulfur edge-tears ground out, brazed joints, or quench warps straightened | *"Minor scale inclusion scarfed & re-welded at Strike 88; straightened warm"* |
| **Stamped Maker's Mark** | Pixel/SDF impression from the player's physically chiseled **Touchmark Punch** | Embossed physical stamp on ricasso/cheek + wax/ink rubbing in Ledger |

### 2.2 The Touchmark Punch: Forging Your Signature

In *Ember & Vein*, your maker's mark is not picked from a dropdown icon menu:
1. **Forging the Blank:** You draw down a short stub of high-carbon crucible or tool steel (`C >= 0.85%`), square its shank, and file its striking face flat and smooth.
2. **Chiseling the Die:** Clamping the blank vertically in your **bench vise** under a bright lamp, you enter Precision Bench Focus and physically carve your emblem (a rune, initials, mountain ridge, oak leaf, or geometric sigil) into the soft annealed steel face using a fine cold graver and chasing hammer.
3. **Hardening & Tempering the Punch:** You heat the carved tip to bright cherry (`~1090 K`), quench cleanly, and draw its temper to purple-straw (`~540 K`) so the die stays crisp without chipping.
4. **Stamping Your Work:** Before final grinding and polishing, you reheat a finished blade's ricasso or tool's cheek to dull red (`~950 K`), align your Touchmark Punch, and land one decisive hammer blow—permanently embossing your personal geometry into the 3D normal/height map of the finished piece and logging your signature in its Biography.

> [!TIP]
> As your skill grows—or if a punch wears down after hundreds of hot stamps—you can forge a sharper, finer Tier III Touchmark Punch to replace your rough early iron stamp. Your earliest tools around the valley visibly preserve your older, chunkier mark!

---

### 2.3 Physical Testing Rituals (Pre-Delivery Quality Verification)

Before packing a finished piece in oiled canvas for a villager or Guild inspector, you can perform **four hands-on physical verification rituals** at your bench. Each test generates real physical stress and sensory feedback rather than a "100% Quality" popup:

```mermaid
flowchart LR
    F["Finished & Hilted Workpiece"] --> T1["1. Acoustic Ring Test\n(Suspend & tap lightly)"]
    T1 -->|"Clean 2s+ sustain"| T2["2. File-Skate Edge Test\n(Draw fine file across bevel)"]
    T1 -->|"Dead buzz / rapid damp"| R1["Hidden Quench Crack!\n(Inspect, anneal, or re-forge)"]
    T2 -->|"Glassy high skitter"| T3["3. Vise Flex & Spring Test\n(Clamp & deflect smoothly)"]
    T2 -->|"Gritty bite / soft smear"| R2["Missed Quench or Decarb!\n(Re-austenitize & re-quench)"]
    T3 -->|"True elastic return"| T4["4. Balance & Gauge Check\n(Finger poise & caliper check)"]
    T3 -->|"Takes permanent bend"| R3["Over-Tempered / Low Carbon!\n(Adjust temper or alloy)"]
    T4 -->|"Matches commission spec"| D["Stamp Touchmark & Wrap\n(Ready for Delivery)"]
```

1. **Acoustic Ring Test:** Suspend a blade by its tang or hang a cast bell from a leather cord and tap it gently with a wooden mallet or brass rod. Sound steel/bronze rings with a clear harmonic fundamental and long decay; an internal micro-crack caused by too harsh a quench absorbs vibration and produces a sickening *thwack-buzz*.
2. **File-Skate Edge Test:** Drag the tip of a hardened fine file lightly across the bevel at `~25°`. A properly quenched edge (`>= 58 HRC`) causes the file to **skate smoothly with a glassy, high-pitched hiss**; an under-heated quench or decarburized skin lets the teeth **bite and dig**, shaving grey filings.
3. **Vise Flex Test:** Clamp springs, prying bars, or thin blades in brass-lined vise jaws and apply controlled torque with a wooden lever. Watch the deflection curve: spring-tempered steel (`~565–590 K`) flexes `15°–25°` and snaps straight back to zero; overly soft wrought iron stays bent (`permanent set`); un-tempered glass-hard steel emits a sharp *ping* and fractures if pushed past yield.
4. **Balance & Geometry Check:** Poise a tool across your index finger to verify its center of percussion/balance (e.g., `4 cm` ahead of the guard on a woodsman's billhook) and check thickness taper or bell-lip symmetry with forged iron calipers.

---

### 2.4 Sample Metallurgical Biography Card (In-Ledger Inspection)

```text
========================================================================
METALLURGICAL BIOGRAPHY — "Alden's Frost-Proof Splitting Wedge"
========================================================================
Piece Type      : Heavy Splitting Wedge (1.92 kg, 210 mm length)
Touchmark       : [Stamped: Twin Peaks / Ironreach Mark #02]
Date & Season   : Year 1, Late Autumn (Ambient 276 K, Dry Gusts)
------------------------------------------------------------------------
LINEAGE & CHEMISTRY
  Ore Source    : Drift Adit 2, Magnetite Seam (Crushed, Sluiced, Roasted)
  Fuel          : Seasoned Oak & Hornbeam Charcoal
  Composition   : 98.4% Fe | 0.52% C | 0.18% Mn | 0.02% P | 0.01% S | 1.1% Slag
  Forge Notes   : Consolidated from 2 blooms; 3 fold-welds with silica flux
------------------------------------------------------------------------
THERMAL & MECHANICAL RECORD
  Peak Heat     : 1445 K (Bright Lemon) — zero grain burn
  Strike Count  : 186 blows (Cross-Peen draw, Heavy Rounding finish)
  Heat Treat    : Edge quenched 45 mm in warm oil (310 K)
                  Polished & drawn on residual core heat:
                  - Cutting Bit : Deep Straw (495 K) — hard splitting edge
                  - Struck Poll : Soft Annealed Spine (Normalized) — zero spall
------------------------------------------------------------------------
PHYSICAL TESTING & PROVENANCE
  Acoustic Ring : 1,140 Hz crisp ring (1.6s sustain, no internal flaws)
  File Test     : Glassy skate along bit; clean file bite on struck poll
  Repairs/Scars : Minor cheek fuller left unground (wabi-sabi hammer finish)
========================================================================
```

---

## 3. Diagnostic Engineering Commissions & World Storytelling

In *Ember & Vein*, the valley's inhabitants do not ask for generic gear tiers—they bring **real livelihoods, seasonal emergencies, and failed ironwork** to your door. Each commission is an engineering puzzle expressed in human prose, physical symptoms, and measurable mechanical tolerances.

### 3.1 Signature Narrative Commissions

#### 1. *The Quarryman's Frozen Wedge* (Alden — Limestone Quarry)
- **The Problem:** Alden arrives in early winter cradling two halves of a shattered splitting wedge. *"Every wedge the old factor sold us snaps like icicles come first hard frost. One splinter nearly took my shin yesterday."*
- **The Diagnosis:** Inspecting the broken wedge reveals coarse facets and high-phosphorus **bog iron** (`P ~ 0.28%`), which becomes dangerously **cold-short** below `273 K`, compounded by a fully hardened struck head that spalls chips under his sledgehammer.
- **Engineering Spec:**
  - Smelt clean, low-phosphorus magnetite (`P < 0.05%`) with moderate carbon (`0.45%–0.65% C`).
  - **Differential heat-treat:** Harden and temper only the leading `40–50 mm` splitting bit to Deep Straw/Bronze (`~495–515 K`), leaving the struck poll **normalized and soft** so it mushrooms safely rather than throwing steel splinters.
  - Pass a chilly oil/brine test without cracking.

#### 2. *The Clockmaker's Escapement Spring* (Master Corin — Valley Horologist)
- **The Problem:** The village steeple clock stopped after its mainspring took a permanent bend inside the barrel. Corin needs a replacement coil ribbon of flawless uniformity.
- **The Diagnosis:** The old spring shows dark slag streaks (laminated bloomery wrought iron) that caused localized kinking instead of even elastic flex.
- **Engineering Spec:**
  - Requires **Tier III Crucible Steel** (`C ~ 0.90%–1.05%`, `Slag < 0.2%`) for uniform grain without slag stringers.
  - Draw a remarkably even rectangular cross-section (`±0.4 mm` thickness tolerance along `320 mm` length) using a planishing hammer and spring swage.
  - Full oil quench followed by an exact **Peacock Blue / Spring Violet temper (`565–585 K`)**.
  - Verified by **Vise Flex Test**: bends cleanly past `25°` and returns to `0.0°` with zero permanent set.

#### 3. *The Botanist's Pruning Hook & Copper Still* (Mara — Apothecary & Distiller)
- **The Problem:** Mara's winter herbal salves are turning bitter and metallic, and her dull shears crush woody heather stems instead of slicing them clean.
- **The Diagnosis:** Her old iron condenser coil is corroding in acidic vapor, and her shears were made of soft low-carbon iron that rolls immediately.
- **Engineering Spec (Two-Part Craft):**
  1. **Pruning Hook:** Draw and curve a hooked bill on the anvil horn, forge-weld a high-carbon steel cutting bit onto a tough wrought-iron spine, quench in warm oil, draw to Pale Straw (`475 K`), and hone on the treadle grindstone until the bevel passes a razor-sharp file-skate & thin-slice check.
  2. **Copper Condenser Pipe / Neck:** Planish pure copper sheet (`Cu > 97%`) over a wooden stake, **tin-wipe** or braze the seam cleanly with zero lead contamination and zero pinhole leaks when water-tested.

#### 4. *The Bellfounder's Crack Repair & Chapel Bell* (Brother Anselm — Hilltop Chapel)
- **The Problem:** Lightning and winter contraction widened an old crack up the soundbow of the chapel's warning bell; its chime has degraded into an ugly metallic clatter.
- **The Diagnosis:** Tapping the old bell yields a split, dissonant rattle (`240 ms` damped decay) caused by a casting void and brittle, over-tin alloy (`Sn > 26%`).
- **Engineering Spec:**
  - *Early Option (Repair):* Stop-drill the crack tip, V-groove the fissure, preheat the entire bronze casting gently in a charcoal bed, and braze/burn-weld a matched bronze patch, accepting a slightly altered but honest harmonic voice.
  - *Master Option (Re-cast):* Melt **true bell bronze (`78% Cu / 22% Sn`)** in twin crucibles, pour smoothly into a baked loam-and-horsehair mold, break free, and **tune the inner soundbow** on your lathe/scraper until the Acoustic Ring Test hits the chapel's target fundamental (`D4` / `293.7 Hz`) and hum/tierce alignment!

#### 5. *Additional Valley & Guild Commission Arcs*

| Commission | Client | Core Engineering Challenge | Key Failure Trap |
| :--- | :--- | :--- | :--- |
| **The Thatcher's Drawknife** | Brynn (Roofer) | Long, straight double-tanged blade; zero edge warp during quench | Quenching edge-first unevenly twists the thin blade into a corkscrew |
| **The Miller's Gudgeon Bearing** | Old Henrik | Low-friction **phosphor/leaded bearing bronze** sleeve + case-hardened iron axle journal | Running bare un-hardened iron on iron galls and seizes within days |
| **The Timber-Feller's Felling Axe** | Soren (Woodsman) | Heavy swept bit (`~1.6 kg`), clean drifted eye, tough cheeks, crisp `500 K` temper | Over-thinning the eye cheeks causes the poll to split when wedging hickory |
| **The Surveyor's Brass Theodolite Ring** | Guild Cartographer | Non-magnetic `70/30` Cartridge Brass ring, hand-graduated chisel ticks, zero porosity | Casting too hot burns off zinc as white oxide smoke ("zinc chills"), leaving spongy voids |

---

### 3.2 Broken Tool Forensics: Learning Metallurgy Through Mystery-Solving

Alongside bespoke commissions, villagers regularly leave **broken, warped, or ruined tools** on your repair bench. Examining a fracture cross-section under your inspection lamp (zoomed Bench Focus + loupe tilt) lets you *read the story of how the previous smith failed*—and teaches you how to avoid the same fate yourself.

| Visual & Acoustic Fracture Clue | Metallurgical Root Cause | What It Teaches the Player |
| :--- | :--- | :--- |
| **Coarse, bright "sugar-crystal" facets** on a snapped tang | **Overheating / Grain Burn** (`> 1580 K`) or quenching way above critical temp | Never let tool steel sit sparkling white in the tuyere blast; normalize (`~1120 K`, air-cool) to refine grain before quenching. |
| **Flat, glassy grey fracture** with zero plastic bend | **Un-tempered Martensite** (forgot to draw temper) or **High-P Cold-Shortness** | Hardening alone creates brittle glass; always polish and heat gently to straw/bronze/blue. Avoid bog iron for winter impact tools. |
| **Ragged, dark-blackened tears** along hammered edges | **Sulfur Hot-Shortness** (`S > 0.08%`, unroasted pyrite ore worked hot) | Always crush, wash, and **roast** pyritic ore in an open pit to drive off sulfur fumes before smelting. |
| **Mushroomed, dull fibrous grey** rolled edge | **Missed Critical Quench Temp** (`< 1020 K`) or **Wrong Alloy** (low-C wrought iron) | Wrought iron won't harden in water; steel must reach glowing non-magnetic cherry (`~1073 K`) right before hitting the quench. |
| **Dark layered seam splitting down the middle** | **Incomplete Forge-Weld** (trapped scale or hammered below `1420 K` welding heat) | Sprinkle silica sand or borax **flux** at bright orange to melt scale, and strike briskly at lemon-white (`1450 K+`). |
| **Clean, sharp crescent crack curving from the edge** | **Thermal Shock / Harsh Quench** (high-C blade plunged straight into icy water) | Use warm oil for thin high-carbon blades, pre-warm quench bath in winter, and enter edge-first smoothly without sideways swishing. |

> [!NOTE]
> Every time you correctly diagnose a villager's broken tool (by inspecting the fracture and selecting or demonstrating the remedy in your **Workshop Ledger**), your character jots an empirical note and sketch into Section III of the Ledger—building your personal craft knowledge base organically.

---

## 4. Time, Seasons & Environmental Coupling

The Homestead Valley runs on a **living diurnal and seasonal clock** where time, light, weather, and water directly govern how your mine and workshop behave.

### 4.1 The Day/Night Rhythm

| Time of Day | Visual & Lighting Atmosphere | Practical Gameplay Impact |
| :--- | :--- | :--- |
| **Dawn (`05:30–08:00`)** | Cool blue-violet mountain mist; woodsmoke hangs low; birdsong. | Ideal for lighting the morning hearth, hauling timber, or mucking out the outdoor roasting pit before midday heat. |
| **Midday (`08:00–16:30`)** | Warm sun pours into the yard; sharp contrast against stone eaves. | **Outdoor Color Challenge:** Bright sunlight washes out faint `750 K–950 K` dull-red heat! Players naturally step inside the shaded smithy or build shutters to read steel glow accurately. |
| **Dusk & Night (`16:30–05:30`)** | Deep indigo valley; hearth embers and oil lamps cast warm painterly bounce light. | **Golden Hour for Precision Heat-Treat:** Blackbody reds and subtle straw-to-blue temper oxides pop with razor clarity against dark stone. Requires oil/tallow lamp fuel and fresh firewood/charcoal stock. |
| **Rest & Time Advance** | Sleep on the loft cot or bank the hearth embers for the night. | Advances time cleanly to dawn, cures mortar/clay slow-drying steps, advances charcoal kiln burns, and shifts weather fronts without tedious waiting. |

---

### 4.2 Weather & Seasonal Coupling Matrix

| Season / Weather | Atmospheric & Ambient State | Thermal & Metallurgical Impact | Workshop, Fuel & Mine Impact |
| :--- | :--- | :--- | :--- |
| **Spring (Snowmelt & Showers)** | Cool damp air (`280–286 K`); swollen roaring stream; frequent rain squalls. | Moderate cooling; humid air increases surface rust risk on bare bright steel. | **High Waterwheel Torque:** Overshot wheel drives trip-hammer and double-bellows at peak cadence! **Mine Flooding:** Groundwater seeps into Drift Adits 3+, demanding wooden drainage launders or an Archimedes screw pump. |
| **Summer (Dry Heat)** | Warm dry air (`295–303 K`); low clear stream; long bright days. | Billet cools slower in transit (`~15%` longer working window). Warm quench tub (`~298 K`) gives gentler water quenches. | **Prime Charcoal & Roasting Weather:** Uncovered earthen charcoal mounds burn dry and yield high-grade fuel; lowest waterwheel flow (rely more on hand bellows / treadle). |
| **Autumn (Crisp Wind & Storms)** | Crisp air (`278–285 K`); falling oak/ash leaves; sudden gale-force rainstorms. | **Peak Chimney Draft:** Cold dense outside air vs. hot flue creates vigorous natural hearth draw. | **Urgent Covering & Seasoning:** Heavy timber coppicing for winter fuel; unroofed charcoal mounds or wet wood piles soak and hiss in the forge if you haven't built a timber shed roof! |
| **Winter (Frost & Snow)** | Sub-zero air (`260–272 K`); snowdrifts outside; frost crystals on outdoor iron. | **Rapid Air Cooling:** Carrying stock from hearth to anvil drops Kelvin noticeably faster—closing smithy doors and tight layouts shine! **Ice-Cold Quench (`~274 K`)** risks cracking high-C steel unless warmed with a hot scrap bar first. | **Frozen Ground & Cold-Short Stress:** Surface bog-iron margins freeze solid (harder to dig) while mine seepage freezes cleanly at the portal; cold weather exposes any high-phosphorus tool errors immediately. |

### 4.3 Tactile Weather Habits You Naturally Develop
- **Warming the Quench Slack Tub:** On a frosty winter morning, experienced smiths plunge a glowing scrap iron bar ("the heater slug") into the water/oil tub for 10 seconds before quenching a prized blade—taking the lethal thermal shock off freezing water.
- **Oiling Finished Steel:** Leaving an un-oiled ground chisel on a damp outdoor bench during rain leaves orange bloom rust by morning; wiping hot/warm steel with **beeswax or linseed oil** creates a protective folk-industrial blackened finish.
- **Covering Fuel & Banking Embers:** Stacking split oak beneath an eaves shed and capping charcoal sacks keeps your hearth dry so your fire never wastes energy boiling off steam.

---

## 5. Diegetic UI & The Workshop Ledger

### 5.1 Zero HUD Philosophy (Viewport Budget `< 5%`)
Consistent with `FR-SYS-01` in [01_prd.md](file:///C:/Users/guina/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/ce39f39c-f3d1-4f4f-90ce-4ed387d237fb/01_prd.md):
- **Normal Play:** Only a faint `3 px` center dot (which shifts subtly to an open-hand, hammer, or tongs glyph within `1.8 m` reach) and quiet, context-sensitive hand-grip cues (`LMB` / `RMB` / `Scroll`) that fade away completely after 4 seconds of uninterrupted flow.
- **No Health/Stamina/Temperature Bars:**
  - *Exhaustion / Heavy Breathing:* Subtle vignette pulse, lowered camera sway, and audible heavy exhale after swinging a `4 kg` sledgehammer relentlessly—cured by pausing 3 seconds at the anvil or resting.
  - *Mine Bad Air (Chokedamp / Firedamp):* Your held **oil miner's lamp flame shrinks, turns sickly blue-haloed, or gutters**, and audio dampens before any danger (matching `FR-MIN-05`).
  - *Thermal State:* Strictly read via blackbody color, oxide hues, scale pop, and steam boil rate.

### 5.2 The Leather-Bound Workshop Ledger (`Tab`)

Pressing `Tab` (or clicking the physical leather tome resting on your bench) raises your **Workshop Ledger** into first-person view—bound in worn cowhide with brass corner rivets, stitched rag-paper folios, and charcoal/iron-gall ink illustrations.

| Ledger Tab / Ribbon | Physical Contents | How It Updates Gameplay |
| :--- | :--- | :--- |
| **I. Commissions & Seals** *(Red Ribbon)* | Handwritten villager letters, pinned broken-tool forensic cards, wax seals (`Unbroken`, `At Forge`, `Tested`, `Delivered`). | Track client engineering specs, balance tolerances, and promised seasonal deadlines without quest-log clutter. |
| **II. Anatomical Tool & Blade Sketches** *(Charcoal Ribbon)* | Hand-drawn side/top/cross-section charcoal plates of tongs, hammers, axes, hinges, bells, and springs with caliper ratios. | Serves as an open-ended geometric reference at your anvil—never forcing you onto rigid rail tracks, while guiding proportions. |
| **III. Ash & Error Marginalia** *(Amber Ribbon)* | Initially sparse apprentice pages that **fill dynamically as you discover truths** (e.g., *"Pyrite-stained stone sparks rotten-egg yellow and splits red—roast it first!"*). | Rewards experimentation and broken-tool forensics with lasting, diegetic metallurgical wisdom written in your smith's own voice. |
| **IV. Hearth, Draft & Yard Plan** *(Slate Ribbon)* | Bird's-eye ink diagram of your smithy: current chimney flue height, estimated peak hearth heat band, waterwheel torque gauge, and mine drift adit map. | Lets you plan masonry chimney extensions, shelf clusters, and mine shoring routes thoughtfully. |
| **V. Touchmark & Provenance Archive** *(Wax-Gold Ribbon)* | Inked rubbings of your chiseled Touchmark Punch alongside recorded Biographies of your delivered masterworks. | Preserves your proudest creations and lets you review which alloys/tempers performed best for future orders. |

---

## 6. Progression Pacing, Onboarding & Difficulty Modes

### 6.1 "The Cold Hearth": First 15 Minutes (Tutorial-Without-Popups)

To pass our **"Glow Test" KPI** (`>= 85%` of first-time players lighting the hearth, drawing a taper, and quenching within 10 minutes without an external wiki), the opening sequence uses **environmental storytelling and spatial framing** instead of blocking tutorial modals:

```mermaid
sequenceDiagram
    participant P as Player
    participant W as Ruined Smithy & Yard
    participant H as Cold Hearth & Bellows
    participant A as Anvil & Slack Tub

    Note over P,W: Min 0-2: Wake beside cold hearth; sunbeam hits dry kindling & flint-steel on stone lip
    P->>H: Pick up kindling, charcoal chunk & strike sparks with flint
    H-->>P: Warm light spills across stone; weathered parchment pinned to bellows post catches eye
    Note over P,H: Min 2-5: Pump leather bellows; hear roar rise & coals shift red -> bright orange
    P->>A: Grab half-forged iron bar with rusty tongs; place in heart of coals
    H-->>P: Iron passes 750 K -> 1273 K bright orange; scale crackles audibly
    Note over P,A: Min 5-10: Enter Station Focus at Anvil; draw wedge taper with rounding hammer
    P->>A: Plunge cherry-red tip into water barrel -> steam plume & crisp hiss!
    Note over P,A: Min 10-15: File test & inspect first taper; open Ledger (Tab) to read Alden's first commission
```

1. **Minutes 0–2 (The Spark):** You enter a sunlit, quiet ruined smithy. A single shaft of morning light illuminates a pile of split dry pine, a sack of charcoal, and a striker flint on the hearth apron. Picking them up and striking sparks ignites your first fire—immediately transforming the room's mood and shadows.
2. **Minutes 2–5 (Breath & Glow):** On the wooden bellows beam hangs an old iron-gall note from the previous smith (*"Keep the tuyere clear, pump slow and steady till the heart turns white-gold"*). Pumping the bellows reveals the audible breath-to-temperature link; sticking the salvaged iron poker in the coals demonstrates blackbody heating (`750 K -> 1300 K`).
3. **Minutes 5–10 (The First Ring):** Stepping two paces to the weathered anvil triggers a subtle prompt to tap `E` for **Station Focus**. Hammering the glowing tip draws an unmistakable 3D taper on the billet while the anvil rings out cleanly; dipping it into the wooden slack tub triggers a visceral steam hiss and quench chime.
4. **Minutes 10–15 (The First Mystery):** A knock or bell at the yard gate introduces Alden's first small repair—a snapped iron latch—inviting you to open the **Workshop Ledger (`Tab`)**, mend or re-forge it, and claim your first basket of dressed ore and tools. **Zero modal tutorials, zero artificial lockouts.**

---

### 6.2 Progression Tiers I–IV

Progression in *Ember & Vein* follows the **Self-Bootstrapped Craft** pillar ([00_master_index.md](file:///C:/Users/guina/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/ce39f39c-f3d1-4f4f-90ce-4ed387d237fb/00_master_index.md)): every new capability is physically built by your own hands out of materials you mined, smelted, or carpentered.

| Tier | Milestone Name | Geological & Fuel Base | Hearth & Machinery | Tooling & Metallurgical Unlocks | Signature Craft & Commissions |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Tier I** | **Mud, Timber & Bog Iron** *(Hours 0–2)* | Surface limestone, alder-fen bog iron, shallow hematite, coppiced hardwood -> earthen **Charcoal Mound**. | Clay-and-fieldstone **Bloomery Stack** + low hearth (`max ~1350 K`), single hand bellows. | Wooden wedges, stone maul, salvaged/first **flat-jaw tongs**, rough rounding hammer, slack tub. | Consolidating spongy blooms into wrought iron; splitting hearth stones; hinges, latches, nails, first pegboards & shelves. |
| **Tier II** | **Stone Forge, Magnetite & Dressed Steel** *(Hours 2–7)* | **Drift Mine Adits 1–2:** Magnetite, pyritic iron, bituminous coal; acoustic rock sounding & timber shoring sets. | Restored **Masonry Forge & Modular Chimney** (`+1.5 m` flue = `~1500 K` welding heat); jaw crusher, stream sluice & **Roasting Pit**. | **Wolf-jaw tongs**, cross-peen hammer, hot-cut hardy, drift punches, steel files, **Oil Quench**, chiseled **Touchmark Punch**, treadle grindstone. | Case-hardened tools, forge-welded steel-edged axes, Quarryman's Frozen Wedge, Broken Tool Forensics. |
| **Tier III** | **Crucible Steel, Copper & Bronze** *(Hours 7–15)* | **Drift Adit 3:** Deep clean magnetite, **Copper (chalcopyrite)** & **Tin (cassiterite)** veins; refractory fireclay & graphite. | Tall **High-Draft Chimney** + **Double-Acting Box/Leather Bellows** (`~1620 K+`); **Crucible Furnace** & loam/sand casting floor. | Crucible lifting tongs, casting flasks, brass-lined bench vise, chasing gravers, clay-paste differential hardening (*hamon*), **Pattern-Welding**. | Crucible (*wootz*/blister) high-C steel, Escapement Springs, Botanist's Copper Still, Bell Bronze casting & harmonic tuning. |
| **Tier IV** | **Waterpower & Masterworks** *(Hours 15+, Post-MVP Expansion)* | **Flooded Adits 4–5:** High-purity specular hematite, zinc/nickel trace ores, pure quartz sand. | **Stream Flume & Overshot Waterwheel**, camshaft **Trip Hammer**, mechanized bellows, rotary lathe, **Archimedes Screw** mine pump. | Heavy fuller dies, precision lapping plates, compound swages, acid-etch Damascus reveal, masterwork polishing stones. | Heavy wrought mill axles, Chapel Carillon Bells, Guild Theodolites, pattern-welded heirloom blades with full exportable Provenance Cards. |

---

### 6.3 Difficulty & Accessibility Presets

To honor both hardcore metallurgy buffs ("Tomas") and cozy tactile crafters ("Clara" and "Mina" from [01_prd.md](file:///C:/Users/guina/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/ce39f39c-f3d1-4f4f-90ce-4ed387d237fb/01_prd.md)), *Ember & Vein* separates **simulation authenticity** from **punishment severity** via clean presets and granular accessibility toggles:

| Setting / Aspect | **Purist Master** | **Artisan Standard** *(Recommended)* | **Cozy Journeyman** |
| :--- | :--- | :--- | :--- |
| **Thermal Cooling Rate** | `1.0x` physical radiation/convection loss | `0.85x` balanced working window | `0.60x` generous working heat window |
| **Cold Blow & Quench Crack Risk** | Strict: cold hits (`< 850 K`) or harsh quenches crack/shatter rapidly | Authentic: audible dull thud & scale warning before micro-crack forms | Forgiving: cold blows warp/dent instead of shattering; wide safe quench curve |
| **Impurity Tolerance (`S` & `P`)** | Real thresholds (`S > 0.06%` tears; `P > 0.08%` snaps in frost) | Standard thresholds (`S > 0.08%`; `P > 0.12%`) with clear roasting visual cues | Mild penalties (reduces peak edge hold rather than catastrophic ruin) |
| **Mine Stability & Air** | Unshored spans collapse swiftly; lamp dims fast in blind headings | Generous creak & pebble-dust warnings (`15s+`) before structural slip | Decorative/slow ceiling dust warnings; gentle lamp oxygen buffer |
| **Diegetic Marginalia** | Zero world-space hints; pure sensory & Ledger deduction | Subtle Ledger auto-notes after observing phenomena | Optional **"Apprentice Marginalia"** subtle inspection hints when hovering fractures or glowing coals |

#### Mandatory Accessibility Features (`FR-SYS-04`)
- **Color-Assist Mode (Deuteranopia / Protanopia / Tritanopia Safe):** Adds subtle procedural surface micro-shimmer bands for blackbody thermal zones (`750 K–1623 K`) and crisp optical-tint labels when inspecting temper oxides or glowing stock closely—ensuring colorblind players never guess heat blindly.
- **Audio Caption & Acoustic Visualizer:** Optional unobtrusive corner text/glyph cues for key diegetic sounds (e.g., `[Hollow Seam Ring]`, `[Glassy File Skate]`, `[Timber Creak Overhead]`).
- **Motor & Input Comfort:** Toggleable **Rhythmic Click-Hold Strike** (replaces rapid downward mouse flicks), toggleable **Auto-Cadence Bellows**, fully remappable keys, FOV slider (`65°–105°`), and **Disable Camera Bob / Motion Sway** toggle.

---

## 7. Cross-Document Verification Checklist

- [x] **Canonical Constants Respected:** World scale (`1 unit = 1.0 m`), eye height (`1.68 m`), anvil height (`0.78 m`), Kelvin temperature milestones (`750 K`–`1623 K`), `{ Fe, C, Cu, Sn, Zn, Mn, P, S, Slag }` alloy vector, and `20 Hz` fixed thermal/metallurgical tick aligned with [00_master_index.md](file:///C:/Users/guina/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/ce39f39c-f3d1-4f4f-90ce-4ed387d237fb/00_master_index.md).
- [x] **PRD Requirements Addressed:** `FR-SYS-01` (Zero HUD `< 5%` & Leather Ledger), `FR-SYS-02` (Acoustic feedback), `FR-SYS-04` (Color-Assist & Cozy presets), `FR-WKS-05` (Spatial cooling ergonomics), and the `10-Minute Glow Test` KPI aligned with [01_prd.md](file:///C:/Users/guina/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/ce39f39c-f3d1-4f4f-90ce-4ed387d237fb/01_prd.md).
- [x] **Scope Alignment:** Tier I–III fit cleanly inside MVP + Milestone 2, while Tier IV waterwheel mechanization & flooded Adits 4–5 align cleanly with Milestone 3–4 Expansion Roadmap.
