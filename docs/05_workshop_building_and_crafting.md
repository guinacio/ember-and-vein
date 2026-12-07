# 05 — Workshop Building, Carpentry & Toolcrafting: *Ember & Vein*

**Version:** 1.0  
**Status:** Pre-Production Design Specification  
**Parent Index:** [00_master_index.md](file:///C:/Users/guina/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/ce39f39c-f3d1-4f4f-90ce-4ed387d237fb/00_master_index.md)  
**Related PRD:** [01_prd.md](file:///C:/Users/guina/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/ce39f39c-f3d1-4f4f-90ce-4ed387d237fb/01_prd.md)

---

## 1. Design Philosophy: The Workshop as a Living Machine

In **Ember & Vein**, the workshop is not a static crafting backdrop or an abstract base-building menu. It is a **coupled physical, structural, and thermodynamic instrument** built stone by stone and board by board by the player's own hands:

1. **Self-Bootstrapped Materiality:** You carve wooden wedges to split limestone, burn limestone into mortar, lay a masonry forge to smelt bog iron, forge tongs and hammers to build better carpentry joinery, and eventually mill oak timbers to harness the mountain stream.
2. **Zero Magic Inventory:** There is no "50-slot tool chest menu." Every hammer, pair of tongs, billet, coal scuttle, and ore basket exists as a **persistent 3D physical object** resting on a shelf, hanging from a pegboard, hooked on a rail, or sitting on the workbench.
3. **Geometry Is Physics:** Chimney height governs natural air draft (`ΔP`); anvil-to-hearth distance governs Kelvin heat lost in transit; shelf span and bracket count govern structural sag and collapse; tong jaw geometry governs stock slip under hammer impact.

---

## 2. Workshop Restoration & Spatial Architecture

### 2.1 Starting State: The Ruined Highland Smithy
When the player arrives at the Homestead Valley, the smithy (`6.0 m × 4.8 m` interior footprint, `3.2 m` wall eaves, `4.6 m` gable ridge) is an abandoned shell left behind by a previous generation of miners:

| Zone / Feature | Initial Ruined Condition | Mechanical Impact at Start | Restoration Milestone |
| :--- | :--- | :--- | :--- |
| **Limestone Shell Walls** | Intact lower `2.1 m` courses; collapsed south-east gable mortar; missing window shutters. | Cross-drafts chill billets faster (`+18%` convective cooling); rain blows onto interior tools. | Repoint mortar, rebuild gable course, hang shuttered timber frames. |
| **Chimney & Hearth** | Collapsed chimney breast (`0.9 m` stub); rubble-choked hearth pit; cracked clay tuyere port. | Open pit tops out at `~1250 K`; thick smoke hangs inside unless roof gap vents it. | Clear rubble, lay firebrick pot, rebuild stone hood & modular chimney stack. |
| **Flooring** | Damp, compacted earthen dirt with moss patches & puddles near the leaky doorway. | Uncured iron left on damp earth rusts `3x` faster; uneven anvil stump wobbles under heavy blows. | Drain threshold, tamp gravel sub-base, lay dressed sandstone flagstones. |
| **Roof Trusses** | Two sound oak tie-beams (`2.85 m` Z-height); rotten pine purlins and missing slate shingles on east slope. | Rain drips onto workbench/anvil zone; overhead line-shaft cannot yet be hung on east bay. | Pit-saw new purlins, peg rafters, nail salvaged/quarried highland slate. |
| **Anvil & Stump** | Half-buried corroded `55 kg` wrought-iron anvil on a split, punky oak stump in the corner. | Sub-optimal placement (`3.9 m` from hearth); loose stump absorbs `~15%` of hammer blow energy. | Grub out stump, season/hewing new white oak block, bury `0.45 m` deep, set `0.78 m` face height. |
| **Outdoor Stream & Yard** | Wild highland stream `4.5 m` west of smithy wall (`1.4 m` natural drop across `8.5 m` slope); overgrown coppice ash & pine. | Manual ore washing only; no rotary power for bellows, trip hammer, or wet grindstone. | Build stone weir, timber flume on bents, overshot waterwheel, and gable line-shaft. |

### 2.2 Restoration & Progression Phases

```mermaid
flowchart TD
    P0["Phase 0: Salvage and Clearing (Day 1) - Clear rubble, sweep ash, light pit fire"] --> P1["Phase 1: Enclosure and Hearth Core (MVP Early) - Patch roof slates, fireclay pot, 2.5m chimney"]
    P1 --> P2["Phase 2: Interior Carpentry and Layout (MVP Mid) - Flagstones, oak stump, benches, shelves, racks, tubs"]
    P2 --> P3["Phase 3: High-Draft Masonry and Crucible Bay (MVP Late) - 6.0m chimney, twin bellows, crucible lining"]
    P3 --> P4["Phase 4: Stream Diversion and Line-Shaft (Milestone 3) - Weir, flume, 2.6m wheel, overhead shaft, trip hammer"]
```

### 2.3 Hybrid Placement System
To give players both **structural authenticity** (chimneys must vent through roof bays, waterwheels must align with the stream raceway) and **total creative freedom** in how they organize their workspace, *Ember & Vein* uses a **Two-Tier Hybrid Placement System**:

#### Tier A — Structural Snap Anchors (Fixed Architectural Sockets)
Large civil, load-bearing, and fluid/thermal-coupled assemblies snap to engineered structural sockets:
- **`hearth_pad_anchor`**: Reinforced stone foundation pad along the north gable (`1.8 m × 1.4 m`) capable of bearing `> 1,800 kg` of masonry without settling.
- **`flue_stack_socket`**: Vertical chimney column alignment passing through the roof ridge opening; accepts modular `0.5 m` stone/firebrick stack courses up to `6.5 m` total height.
- **`beam_hang_rail` & `line_shaft_pillow_anchor`**: Heavy mortised pockets on the `2.85 m` oak tie-beams for overhead hoist pulleys, lamp hooks, and Milestone 3 line-shaft pillow blocks.
- **`wall_masonry_course`**: Snap planes on interior stone wall faces for embedding iron wall anchors, ledger cleats, and recessed stone niches.
- **`raceway_flume_anchor` & `wheel_pit_bearing`**: Exterior stone piers descending from the upper stream weir into the sunken west-wall wheel pit.

#### Tier B — Free-Form Precision Placement & Wall Mounting
Every piece of workshop equipment, furniture, and tool storage places freely in continuous 3D space (with optional `5 cm` / `5°` micro-snap toggle via `Shift`):
- **Floor Placement Rules:**
  - Ghost preview turns **sage-green** when level (`slope <= 3°`), supported over `>= 85%` of its footprint, and maintaining at least a `0.75 m` player walking corridor and `0.90 m` hammer-swing clearance around the anvil.
  - Ghost turns **ochre-amber** if placed on unflagged uneven earth (warns that wooden shims are needed to stop bench/anvil wobble).
  - Ghost turns **crimson** if intersecting colliders, blocking the doorway swing, or encroaching within `0.40 m` of open hearth coals (fire hazard for unshielded wood!).
- **Wall & Beam Mounting Rules:**
  - Raycasts against wall masonry, timber posts, or workbench aprons; aligns automatically to surface normal.
  - Requires matching **physical fasteners** in hand/pouch when committing placement (e.g., `2× Forged L-Brackets + 4× Lead/Oak Masonry Plugs + 4× Forged Spikes` for a heavy wall shelf).
- **Relocation & Re-tuning:** Any freestanding anvil stump, slack tub, bench, or mounted rack can be unbolted/pried loose with a crowbar/claw hammer and repositioned as the player optimizes their workflow.

---

## 3. Masonry, Refractories & Hearth Thermodynamics

### 3.1 Stone Sourcing, Lime Mortar & Fireclay Production
Building a forge that survives `1500–1700 K` requires understanding the difference between **structural stone**, **calcareous binder**, and **refractory ceramic**:

1. **Dressing Building Stone (Limestone & Sandstone):**
   - Raw irregular boulders extracted from the drift-mine overburden or quarry face ([03_mining_and_geology_system.md](file:///C:/Users/guina/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/ce39f39c-f3d1-4f4f-90ce-4ed387d237fb/03_mining_and_geology_system.md)) are split along bedding planes with **feathers & wedges**, then squared using a **pitching chisel** and **stone-dresser's hammer** into standardized `40 × 22 × 18 cm` ashlar blocks.
   - *Material Truth:* Limestone is abundant and dresses cleanly for walls and outer chimney stacks, **but calcines and crumbles if exposed directly to `> 1100 K` hearth flames**!
2. **Burning Quicklime & Slaking Mortar:**
   - Crushed limestone cobbles (`CaCO3`) are stacked in an outdoor dome-shaped **Lime Kiln** over hardwood fuel and fired at `>= 1173 K` for 1 full day cycle, driving off `CO2` to yield caustic **Quicklime (`CaO`)**.
   - In a stone slaking trough, quicklime is cautiously mixed with stream water (exothermic steam eruption!) to produce **Slaked Lime Putty (`Ca(OH)2`)**, then tempered `1:3` with sharp washed river sand into **Lime Mortar**.
   - Freshly laid masonry enters a `120 s` (accelerated game-time) **set window** before reaching full compressive strength; lighting a raging fire against wet mortar steams and blows out joints.
3. **Fireclay Harvesting & Refractory Bricks:**
   - **Alluvial Fireclay** is dug from gray plastic clay seams along the stream bend or under-clay strata beneath mine coal seams.
   - Raw clay shrinks and cracks at high heat unless tempered with **`25%` Grog** (crushed pre-fired clay shards or crushed quartz gangue) in a wooden pugging box.
   - Pressed into oiled oak **brick molds**, wire-cut flat, air-dried on sheltered racks (`MC < 8%`), and fired in a clamp kiln at `~1300 K` into dense pale-buff **Firebricks** rated to `1780 K`.

### 3.2 Modular Hearth & Chimney Physics
The forge is assembled from discrete functional modules, each feeding real geometric parameters directly into the `20 Hz` fixed-step thermodynamic & airflow solver (`07_system_architecture_and_tech_spec.md`):

```mermaid
flowchart LR
    B["Bellows / Waterwheel Rocker (V_bellows, f)"] -->|"Forced dP_bellows"| T["Tuyere Nozzle (Bore d_tuyere, Angle)"]
    T -->|"Mass Airflow m_air (kg/s)"| FB["Firepot and Fuel Bed (Depth D_pot, Refractory k)"]
    FB -->|"Hot Gas Temp T_flue (K)"| HD["Forge Hood (Capture Area, Skirt z_skirt)"]
    HD -->|"Buoyancy Column"| CH["Modular Chimney Stack (Height h, Flue Area A_flue)"]
    CH -->|"Natural Stack Draft dP_draft"| FB
    CH -->|"Exhaust and Spark Plume"| ATM["Exterior Ambient Air (T_ext, Wind Gusts)"]
```

#### Core Draft & Airflow Equations
The chimney creates natural buoyancy-driven suction proportional to stack height `h` and the temperature differential between hot flue gas (`T_flue`) and outside air (`T_ext`):

$$\Delta P_{\text{draft}} = g \cdot h \cdot \rho_{\text{ext}} \cdot \left(1 - \frac{T_{\text{ext}}}{T_{\text{flue}}}\right)$$

Total driving pressure across the fuel bed combines natural chimney draft and active bellows pressure, minus aerodynamic losses through the tuyere orifice (`d_tuyere`), fuel bed resistance (`R_bed`, which increases if **clinker** clogs the firepot!), and flue wall friction:

$$\Delta P_{\text{net}} = \Delta P_{\text{draft}} + \Delta P_{\text{bellows}} - \Delta P_{\text{loss}}(d_{\text{tuyere}}, R_{\text{bed}}, A_{\text{flue}})$$

$$\dot{m}_{\text{air}} = C_d \cdot A_{\text{tuyere}} \cdot \sqrt{2 \, \rho_{\text{air}} \, \max(0, \Delta P_{\text{net}})}$$

- **Tuyere Bore Trade-off (`d_tuyere`):** Too narrow (`< 16 mm`) chokes volume flow and creates a tiny needle hotspot that burns billet tips; too wide (`> 40 mm`) drops jet velocity so oxygen fails to penetrate the charcoal core, leaving a lukewarm, oxidizing mush. Optimal forged iron/fireclay tuyere bore is `24–30 mm`.
- **Hearth Bowl Depth (`D_pot`):** Shallow bowls (`8 cm`) starve the **neutral/reducing zone**, bathing steel in raw oxygen and causing heavy decarburization + mill scale. Deep refractory firepots (`16–20 cm`) build a thick glowing bed of CO-rich charcoal above the tuyere blast, heating steel cleanly with minimal scale.
- **Hood Skirt Clearance (`z_skirt`):** Lowering the hood skirt within `0.45 m` of the firepot boosts smoke capture efficiency to `96%` (keeping shop air clean and maximizing `T_flue`), while raising it allows longer curved scrollwork to pass over the coals at the cost of lower stack temperature.

#### Hearth Configuration Tiers & Achievable Peak Temperatures

| Hearth Tier | Masonry & Flue Geometry | Air Supply & Fuel | Max Hearth Temp | Metallurgical Capabilities Unlocked |
| :--- | :--- | :--- | :---: | :--- |
| **Tier 0: Ruined Open Pit** | Unlined fieldstone ring, `0.9 m` collapsed chimney stub, no hood. | Single hand bellows, raw wood/light charcoal. | **~1250 K** (Bright Orange) | Light wrought-iron bending, nail making, emergency tool repair, lime/ore roasting. Heavy scale loss. |
| **Tier 1: Enclosed Clay-Brick Forge** | Firebrick firepot (`14 cm` deep), clay tuyere (`22 mm`), iron-sheeted stone hood, `3.0 m` limestone chimney. | Full-size single-action leather bellows (`35 L`), hardwood charcoal. | **~1420 K** (Bright Yellow) | Full forging range for iron & medium-carbon steel, bloomery slag consolidation, tool drawing & hardening. |
| **Tier 2: Tuned Masonry Forge** | Deep refractory firepot (`18 cm`), cast/forged `28 mm` side-blast tuyere, tapered masonry hood, `4.5 m` insulated flue. | Large great-bellows (`60 L`) + good cadence, dense oak charcoal or washed smithing coal. | **~1530 K** (White-Yellow) | Reliable **forge-welding** (`1450–1520 K`), laminated steel edge welding, pattern-welded billets, bloom smelting. |
| **Tier 3: High-Draft Crucible & Twin-Blast Forge** | `6.0 m` double-wythe insulated firebrick chimney, pre-heated tuyere air box, removable crucible plinth. | **Twin-chamber double bellows** (hand-rocked or waterwheel-driven) + dense coke/charcoal. | **~1680–1720 K** (Incandescent White) | **Crucible steel melting** (*wootz*/cast steel ingots), bronze/brass sand-casting, rapid multi-billet heats. |

---

## 4. Carpentry, Shelving & Physical Storage Crafting

### 4.1 Timber Species, Harvesting & Seasoning
Wood in *Ember & Vein* has realistic mechanical grain, density, moisture content (`MC%`), and rot resistance. The player harvests three distinct species from the valley's managed coppice and highland slopes:

| Species | Density (`kg/m³`) | Mechanical Character | Primary Workshop & Tool Uses |
| :--- | :---: | :--- | :--- |
| **Coppice Ash** | `680` | High shock elasticity, long straight fibers, absorbs hammer vibration without snapping. | Hammer handles, sledge hafts, axe/pick handles, drawbored pegs (`trunnels`), pegboard pegs. |
| **White Oak** | `760` | Extreme compressive hardness, high tannin rot-resistance, water-tight grain expansion. | Anvil stumps, heavy workbench tops, coopered slack-tub staves, waterwheel buckets & shaft, leg vise jaws. |
| **Highland Pine / Larch** | `520` | Light, straight-grained, easy to pit-saw into long boards, resinous pitch repels light dampness. | Floating wall shelves, coal/charcoal bunkers, roof purlins, ore-cart beds, seasoning racks, waterwheel flumes. |

#### The Seasoning Mechanic (Green Wood vs. Seasoned Timber)
Felled timber starts **Green (`45–65% MC`)**:
- **Why Green Wood Fails:** Crafting a hammer handle, shelf board, or mortise joint from green wood causes progressive **drying shrinkage & warp** over the next 2–3 in-game days:
  - *Green hammer handles* shrink inside the eye (`~6%` tangential shrinkage), causing the iron hammer head to rattle loose and fly off mid-swing!
  - *Green shelves* cup and twist, rolling round bars and small chisels onto the floor.
  - *Green tenons* loosen and creak under load.
- **Seasoning Racks:** Players build covered **stickered drying racks** under the smithy eaves (spaced slats allowing airflow between boards). Air-seasoning drops `MC` from `55%` to `15%` over ~3–4 days; stacking split handle billets on a high drying rack **near the warm chimney breast** accelerates seasoning to ~1.5 days (`10–12% MC`—ideal bone-dry handle stock!).
- *Diegetic Reading:* Green wood looks paler, damp at end-grain, sounds dull/thudding when tapped, and curls wet ribbons off a drawknife; seasoned ash rings crisply when tapped and smells sweet/dry.

### 4.2 Lumber Processing & Joinery Workflow
1. **Felling & Bucking:** Axe/crosscut saw trees -> buck into `2.2 m` sawlogs or `1.0 m` handle bolts.
2. **Splitting vs. Pit-Sawing:**
   - *Handle bolts* are split radially along the medullary rays with an iron **froe & club** (preserving continuous unbroken fibers for maximum impact strength!).
   - *Planks & beams* are dogged onto elevated **sawhorses / pit-frame** and ripped lengthwise with a **two-handed pit saw** or **frame saw** into `25 mm`, `40 mm`, or `80 mm` boards.
3. **Dressing & Joinery:** Smooth rough sawn faces with a **jack plane** or **drawknife**, lay out joints with a square & marking gauge, chop square **mortises** with a socketed **wood chisel**, cut **tenons** with a backsaw, and lock joints either with **oak drawbore pins** (zero iron required!) or **forged iron fasteners** (rosehead nails, clenched spikes, L-brackets, strap hinges).

### 4.3 Buildable Furniture & Physical Storage Catalog

| Furniture Piece | Materials & Joinery Recipe | Physical Capacity & Geometry Rules | Special Mechanics |
| :--- | :--- | :--- | :--- |
| **Wall Floating Shelf** | `1× Seasoned Pine/Oak Plank (1.2×0.28×0.04m)` + `2× Forged Iron L-Brackets` + `4× Masonry Plugs & Spikes` | Supports objects within `1.20 × 0.28 m` surface footprint. **Load limit:** `28 kg` (pine) / `55 kg` (oak); `3rd` center bracket raises limit `+45%`. | **Overload Physics:** Exceeding rated kg visibly bows the shelf mesh (`-4 mm` to `-18 mm`), triggers wood-fiber creak audio, and snaps brackets if exceeded by `> 35%`! |
| **Multi-Tier Ingot & Bar Rack** | `2× Mortised Oak Uprights` + `6× Forged Cantilever Iron Arms` + `4× Brace Struts` | Holds `3 tiers` of long stock (`<= 1.4 m` bars) and stacked blooms/ingots up to `320 kg` total. | Separates raw bloom, wrought bar, and high-carbon steel visually by tier; quick-pick raycast highlights individual bars. |
| **Wall Pegboard & Cleat** | `1× Seasoned Oak Backboard (1.0×0.6m)` + `12–18× Turned/Carved Ash Pegs` + `4× Spikes` | Grid of drilled `18 mm` angled holes (`10°` upward tilt so tools never slide off). Small tools occupy 1 peg; wide frames occupy 2. | Ideal for calipers, squares, files, wood chisels, drawknives, oil rags, and leather aprons. |
| **Slotted Hammer Rack** | `1× Thick Oak Rail (0.9×0.14×0.05m)` + `6–8× Tapered Chisel-Cut Slots` + `2× Forged Wall Brackets` | `6–8` hammers/mallets suspended head-up by shoulder taper (slot widths `26 mm` to `38 mm`). | Quick-draw ergonomics: grabbing a hammer from a waist-height rack takes `0.25 s` vs. `1.1 s` crouching to rummage a crate. |
| **Horizontal Tong Rail** | `1× Forged Square/Round Iron Bar (1.1 m)` with `2× Flattened Standoff Feet` + `4× Masonry Spikes` | Linear `1.0 m` bar spaced `7 cm` off the wall. Fits `7–10` pairs of tongs depending on rein spread. | Tongs hang naturally by open jaws or looped reins; player sees jaw profiles in silhouette at a glance! |
| **Coal / Charcoal Bunker** | `10× Pine Slats` + `4× Corner Posts` + `16× Rosehead Nails` + `1× Hinged Sloped Lid` | Volumetric bin (`0.85 × 0.70 × 0.80 m`) holding up to `180 kg` charcoal or `340 kg` coal with gravity-fed bottom scoop lip. | Keeps fuel dry during rain (wet charcoal hisses and drops hearth temp by `~120 K` while boiling off water!). |
| **Coopered Slack / Quench Tub** | `16× Chamfered White Oak Staves` + `1× Grooved Oak Bottom` + `3× Riveted Forged Iron Hoops` | Holds `95 L` of quenching medium (**Water**, **Brine**, or **Oil**). Optional fitted pine lid for oil tub. | Must fill with water for `24h` first to swell dry oak staves watertight—otherwise leaks puddles! Oil tub lid smothers flare-ups if steel ignites oil! |
| **Master Workbench + Leg Vise** | `3× 80mm Seasoned Oak Slab Planks` + `4× Mortised 100mm Oak Legs` + `1× Forged Leg Vise (Screw & Box)` | `1.8 × 0.75 m` heavy work surface (`0.86 m` high) + `120 mm` jaw leg vise anchored straight to floor/apron. | Required for hot twisting, filing bevels, frame-sawing tool blanks, riveting, and peening tangs without workpiece movement. |
| **Masterwork Display Stand** | `1× Oiled Oak Plinth / Wall Plaque` + `2× Forged Brass/Iron Scroll Hooks` | Holds 1–2 finished signature tools/blades at eye level. | Inspecting a mounted piece opens its **Metallurgical Biography** plaque cleanly in-world. |

### 4.4 Physical 3D Persistence & Spatial Rules
- **No Abstract Slots:** An item placed on a shelf retains its exact local transform `(x, y, z, yaw)`, resting collider, and thermal/surface state.
- **Snap-Assisted Ergonomics:** When holding a tool near a valid rack, hook, or shelf plane, a subtle warm chalk-outline ghost shows the natural resting orientation (e.g., hammer vertical in slot, tongs straddling rail) so placement feels crisp and satisfying rather than fumbly.
- **Pile & Basket Physics:** Small raw items (lump charcoal, roasted ore nodules, forged nails) can be poured loose into wooden ore baskets, buckets, or coal bunkers—rendered via batched `InstancedMesh` fill height + top-layer physics props to stay strictly under the `<= 220` draw call budget ([01_prd.md](file:///C:/Users/guina/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/ce39f39c-f3d1-4f4f-90ce-4ed387d237fb/01_prd.md)).

---

## 5. Toolsmithing — Crafting Your Own Arsenal

In *Ember & Vein*, tools never give fake RPG stats like `"+15% Smithing Speed"`. Every tool physically alters **contact mechanics, torque stability, deformation geometry, chip removal, or thermal handling**.

### 5.1 Self-Bootstrapping Tool Dependency Tree

```mermaid
flowchart TD
    S0["Starting Salvage: Corroded 55kg Anvil, Broken Pick, Cobble"] --> T0["Wooden Wedges and Stone Mauls: Split limestone and ash"]
    T0 --> T1["Starter Forged Tools: Flat-Jaw Tongs, Cold Chisel, Stone Wedges, Trowel"]
    T1 --> T2["Carpentry Core: Wood Chisel, Drawknife, Rosehead Nails, L-Brackets"]
    T2 --> T3["Shop Buildout: Seasoning Racks, Shelves, Tong Rail, Workbench, Slack Tub"]
    T1 --> T4["Smithing Precision Set: Rounding and Cross-Peen Hammers, Wolf/Box Tongs, Hot-Cut Hardy"]
    T4 --> T5["Die and Eye Tools: Oval Eye Punch and Drift, Fullering Swage, Nail Header, Flatter, Sledge"]
    T5 --> T6["Edge, Mine and Precision Tools: Cross-Cut Files, Frame Saw, Geology Hammer, Star-Drills, Leg Vise"]
```

### 5.2 Tongs Family (Grip Kinematics & Slip Physics)
At the anvil, each hammer blow delivers a high-impulse force vector `F_blow`. If the tongs' jaw geometry does not match the billet's cross-section (`flat`, `square`, `round`, `ring`), contact friction `μ_grip` drops dramatically:
- **Grip Mismatch Consequence:** Off-center hammer hits exert torque `τ` that **twists the stock inside the jaws**, misaligns your bevel, or—at high sledge forces—**flings the incandescent billet skittering across the floor** (dropping temperature rapidly and embedding grit/dust into hot scale!).

| Tong Type | Jaw Geometry | Optimal Stock Profile | Mechanical Advantage & Failure Modes |
| :--- | :--- | :--- | :--- |
| **Flat-Jaw Tongs** | Parallel flat steel lips (`22 mm` wide), forged for `4–14 mm` gap. | Flat bars, knife blades, brackets, wedges. | Maximum flat clamping area. **Fails on round/square bar** (rolls sideways under heavy edge blows). |
| **Wolf-Jaw Tongs** | Undulating sinusoidal/V-notched multipurpose jaws (`2-position` bite). | Mixed tapers, flat-to-square transitions, general utility. | Versatile mid-grip across sizes without swapping tongs mid-heat; slightly lower lateral rigidity than Box-Jaw. |
| **Box-Jaw (V-Bit / Bolt) Tongs** | Enclosed 4-point V-pocket jaws locking stock coaxially along reins. | Square billets (`12–30 mm`), round rods, hammer blanks, bolt heads. | **Zero-roll axial lock**—mandatory for heavy drawing out, upsetting, and eye-punching thick stock! |
| **Scroll / Pickup Tongs** | Long, slender tapered round-nose tips (`160 mm` reach). | Rings, chain links, hinges, tiny nails, fishing dropped stock from deep coals. | Delicate precision control; low clamping torque (bends if forced onto heavy bars). |
| **Tong Ring / Rein Clip** | Forged oval iron ring slipped over tong reins. | Any heavy long-heat work. | Mechanically locks reins closed so left hand can steady a flatter/punch or guide stock effortlessly. |

### 5.3 Hammers Family (Deformation Footprint & Impulse Physics)
Every hammer interacts with the billet's 3D deformation lattice (`04_metallurgy_and_smithing_system.md` & `07_system_architecture_and_tech_spec.md`) via its **head mass**, **face curvature radius**, and **striking orientation**:

| Hammer Type | Typical Mass | Face / Peen Profile | Mechanical Effect on 3D Billet Mesh |
| :--- | :---: | :--- | :--- |
| **Rounding Hammer** | `1.1–1.5 kg` | One flat/gently crowned face + one strongly domed spherical face (`R = 55 mm`). | Domed face acts as a point-fuller, spreading metal **radially** (thinning & widening blades fast); flat face trues surfaces smoothly. |
| **Cross-Peen Hammer** | `0.9–1.3 kg` | Flat face + blunt wedge peen **perpendicular** to handle (`R_peen = 8 mm`). | Concentrates pressure into a line perpendicular to the bar, **drawing length forward** (`~70%` longitudinal flow, `30%` lateral). |
| **Straight-Peen Hammer** | `1.0–1.4 kg` | Flat face + wedge peen **parallel** to handle. | Displaces metal **sideways** without awkward body contortions—ideal for flaring axe bits, trowels, and wide tang shoulders. |
| **Planishing Hammer** | `0.6–0.8 kg` | Broad, mirror-lapped low-crown circular face (`50 mm` dia). | Lowers peak indentation depth while erasing coarse peen ripples and knocking off brittle scale cleanly. |
| **Set Hammer** *(Struck)* | `1.2 kg` die | Crisp `90°` square edges on handled block; struck on poll by sledge/heavy hammer. | Presses razor-sharp stepped **shoulders** and crisp tenon reductions impossible freehand. |
| **Two-Handed Sledge** | `3.5–5.0 kg` | Broad slightly crowned octagonal faces, `80 cm` ash haft. | High kinetic energy (`E_k`) required to expel entrapped silicate slag during **bloomery consolidation** and drive star-drills/wedges in mine rock. |

### 5.4 Anvil Hardy & Hand Tools

| Tool | Socket / Mounting | Alloy & Heat Treat Target | Functional Role in Workshop |
| :--- | :--- | :--- | :--- |
| **Hot-Cut Hardy** | `25 mm` square shank in Anvil Hardy Hole | `0.65% C` steel edge welded to wrought shank; tempered blue-purple (`~560 K`). | Drops billet onto acute `35°` upward wedge to shear glowing (`> 1000 K`) bars cleanly without cold-cracking. |
| **Cold Chisel** | Hand-held octagonal shank | `0.85% C` high-carbon steel; edge quenched & tempered pale straw (`~490 K`). | Nicks cold wire/rod for snapping, cuts sheet iron, trims cold burrs; **poll must remain soft** (unquenched) so hammer strikes don't shatter it! |
| **Fullering Swage** | `25 mm` hardy shank (or spring-fuller U-loop) | Medium-carbon steel (`0.55% C`), rounded `12 mm` radius dies. | Pinches symmetrical opposing grooves simultaneously (blood grooves, tong bosses, tang shoulders). |
| **Oval Eye Punch & Drift** | Hand-held (`tapered punch` + `teardrop drift`) | Tough `0.60% C` steel; cooled frequently in slack tub during punching! | Pierces a slit through thick glowing billets over the **pritchel/hardy hole**, then drives the tapered **oval drift** to form a true hourglass handle eye for hammers & axes. |
| **Nail Header** | Pierced domed plate over Hardy Hole | `0.50% C` wrought-backed steel die. | Drops sheared hot shank through tapered square hole and upsets protruding stub into a domed **rosehead nail**. |
| **Flatter** | Handled `65 mm` square anvil-face die | Mild/medium steel face, tough soft poll. | Held flat atop hot bars and struck with heavy hammer to erase all hammer marks into architectural flat stock. |

### 5.5 Bench, Carpentry & Mine Tools (Handcrafted Precision)

| Tool | Craft Process & Critical Mechanical Detail | Functional Gameplay Unlock |
| :--- | :--- | :--- |
| **Cross-Cut Files** | Forge `1.2% C` flat/half-round blank -> normalize & anneal soft -> clamp in vise and **chisel-cut overlapping angled tooth rows** by hand (`~45` strikes per side!) -> coat in charcoal paste & brine-quench glass-hard (`63+ HRC`, untempered!). | Unlocks precision bevel truing, saw-tooth sharpening, and **diegetic File-Test** (sliding file across quenched blade: skates silently = hardened martensite; bites = soft pearlite!). |
| **Frame Saw** | Mortised beech/ash H-frame + tensioned cord & toggle stick + `0.75% C` thin rolled/hammered blade with filed & set teeth. | Required to rip seasoned timber into smooth planks/shelves and cut clean tenon shoulders `3x` faster than rough axe hewing. |
| **Wood Chisels** | Forge tapered socket or tang -> weld high-carbon `0.9% C` steel bit -> grind `25°` single bevel -> fit turned/carved ash handle with iron ferrule hoop. | Cuts tight **mortise-and-tenon joints** for workbenches, racks, waterwheel buckets, and mine shoring. |
| **Drawknife** | Curved `0.8% C` blade with twin forged tangs bent `90°` into turned ash handles. | Shaves split seasoned ash billets along the grain into ergonomic oval **hammer/axe handles** and coopered **slack tub staves**. |
| **Star-Drills & Feathers/Wedges** | Forged `0.75% C` cruciform (`+`) bit on octagonal shaft + matched curved iron *feathers* and tapered *wedges*. | Bores cylindrical blast/split holes in mine granite & quarry limestone; driving wedges splits clean ashlar masonry blocks ([03_mining_and_geology_system.md](file:///C:/Users/guina/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/ce39f39c-f3d1-4f4f-90ce-4ed387d237fb/03_mining_and_geology_system.md)). |
| **Geology Hammer** | One square flat sounding poll + one sharp tempered square pick; solid ash haft. | Acoustic rock-face tapping in the drift mine; pitch & decay reveal hidden ore pockets vs. hollow collapse voids. |
| **Mason's Trowel** | Thin, spring-tempered (`0.65% C`, peacock-blue `570 K`) leaf blade with swan-neck tang & ash grip. | Scoops slaked-lime mortar cleanly and butters stone/firebrick courses without snapping under wrist flex. |

---

## 6. Workshop Ergonomics & Thermodynamic Choreography

### 6.1 Hearth-to-Anvil Transit Cost
In *Ember & Vein*, the `20 Hz` thermal solver (`07_system_architecture_and_tech_spec.md`) runs continuously—**there is no pause while you walk across the room**. When a hot billet leaves the `1400 K` charcoal bed, three physical heat sinks immediately attack its working plasticity window (`> 950 K` for iron/steel):

1. **Radiative Cooling** (dominant at bright yellow/white `1250–1550 K`):

$$\dot{Q}_{\text{rad}} = \varepsilon \, \sigma \, A_{\text{surface}} \, \left(T^4 - T_{\text{amb}}^4\right)$$

2. **Forced Convective Cooling During Carry** (scales with player carry velocity `v_carry` and open-door drafts):

$$\dot{Q}_{\text{conv}} = h_{\text{conv}}(v_{\text{carry}}) \, A_{\text{surface}} \, \left(T - T_{\text{amb}}\right)$$

3. **Anvil Conductive Sink** (upon touching the cold `~293 K` iron anvil face—warming the anvil by a few Kelvin while chilling the billet's contact underside!).

#### Worked Example: Poor Layout vs. "The Smith's Triangle"
Consider forging a **`12 mm × 25 mm × 200 mm` carbon-steel knife blade** pulled from the forge at **`1380 K`** (bright yellow, `~430 K` of working margin above the `950 K` dull-red stop-forging threshold):

| Workshop Layout | Hearth -> Anvil Distance | Transit Time (`s`) | Temp Drop in Transit (`ΔK`) | Arrival Temp at Anvil (`K`) | Productive Blows Before Reheat |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **Starting Ruined Corner Layout** *(cluttered detour around pillar)* | `4.20 m` | `3.8 s` | **-132 K** | `1248 K` *(Orange)* | **~7–9 blows** *(~35% of heat wasted walking!)* |
| **Mid-Tier Straight Run** *(clear aisle, fair distance)* | `2.40 m` | `1.9 s` | **-68 K** | `1312 K` *(Yellow-Orange)* | **~13–15 blows** |
| **Optimized "Smith's Triangle"** *(1-step pivot, sheltered hearth)* | `1.35 m` | `0.85 s` | **-31 K** | `1349 K` *(Bright Yellow)* | **~18–22 blows** *(+130% output per fuel charge!)* |

> **Pro Tip (Diegetic Pre-Warming):** Experienced players lay a scrap sacrificial iron block on the hearth edge and set it onto the anvil face for 15 seconds while the first billet heats—bringing the anvil face from `293 K` up to `~350 K`, cutting conductive contact loss on thin blades in half!

### 6.2 "The Smith's Triangle" Spatial Blueprint
An ideal smithy layout places the **Smith at the pivot vertex** between **Hearth (North)**, **Anvil (1.35 m South-East, horn pointing left/right to preference)**, and **Slack Tub / Leg-Vise Workbench (1.25 m South-West)**, with tool racks framing the reach arc:

```
+-------------------------------------------------------------------+
|  [Window/Shutter]      [MODULAR HEARTH & CHIMNEY]   [Coal Bunker] |
|  [Tong Rail]             (Tuyere + Bellows Rocker)    (180 kg)    |
|  [Shelf: Flux/Clay]            |  1.35 m                          |
|                                v  (1-step pivot)                  |
|  [Oil Tub] (lidded)       [SMITH PIVOT] -------> [ANVIL ON STUMP] |
|  [Water Slack Tub]          /  1.25 m              (0.78m height) |
|                            v                     [Hammer Rack]    |
|  [MASTER WORKBENCH + LEG VISE]                   [Swage / Hardy]  |
|  [Wall Pegboard: Files, Chisels, Squares]                         |
|                                                                   |
|  [Wet Grindstone]    [Ingot & Bar Rack (3-Tier)]    [Seasoning]   |
|  (Line-shaft zone)   [Finished Display Plaque]      [Racks Ext.]  |
+-------------------------------------------------------------------+
```

### 6.3 Shop Hygiene & Preventative Maintenance
A working smithy naturally accumulates physical byproducts and wear. Ignoring them degrades safety, accuracy, and material quality:

| Maintenance Task | Trigger / Accumulation | Gameplay & Physical Consequence if Ignored | Required Tool & Action |
| :--- | :--- | :--- | :--- |
| **Sweeping Mill Scale** | Iron oxide flakes shatter off hot steel around the anvil face & floor (`InstancedMesh` debris layer). | Scale grit sitting on the anvil face gets **hammered into glowing steel**, leaving ugly pits and weak inclusions; floor scale creates slip/spark clutter. | **Wire Brush** (quick sweep of anvil face between heats) + **Broom & Dustpan** (sweeps floor scale back into bloomery/flux salvage bin!). |
| **Clearing Hearth Clinker** | Silicate ash + coal impurities fuse into glassy **clinker cakes** at the firepot bottom after 15–20 minutes of firing. | Progressively chokes `R_bed` in the airflow equation, starving `ṁ_air` and capping hearth temp `~150 K` lower! | **Clinker Hook / Poker** (lever out cooled glassy slag lump between heats). |
| **Dressing Mushroomed Heads** | Repeated hammer strikes on cold chisels, eye punches, and wedges splay their struck polls into curled steel petals. | **Safety & Work Hazard:** Struck mushroomed petals **spall razor-sharp steel splinters** at high velocity—dealing player injury flash, ringing ears, and risking tool fracture! | **Grindstone** (grind chamfered `45°` crown around struck polls every ~60 strikes). |
| **Truing Dished Grindstones** | Narrow blades wear a concave groove/dish into the sandstone wheel face over time. | Uneven wheel profile causes chatter, ruins flat chisel/knife bevels, and wobbles bearings. | **Star-Wheel / Hardened Dressing Bar** pressed across resting tool bar while turning wheel. |
| **Oiling Iron Against Damp Rust** | Exposed steel/iron tools, anvil horn, leg-vise screw, and files absorb ambient humidity (especially before roof/floor restoration!). | Surface patina progresses from benign **red bloom** (`cosmetic`) -> **pitting rust** (`increases file tooth clogging, seizes vise screw threads, slows hammer/anvil slip`). | **Tallow / Linseed Oil Rag** (wipe down bench tools, vise screw, and anvil face at dusk). |

---

## 7. Waterwheel & Mechanization (Tier 3 / Milestone 3)

Unlocking Milestone 3 ("Water & Iron" from [01_prd.md](file:///C:/Users/guina/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/ce39f39c-f3d1-4f4f-90ce-4ed387d237fb/01_prd.md)) transforms the smithy from solo manual labor into an early-industrial water-powered workshop—still completely tactile, hand-built, and mechanically transparent.

### 7.1 Hydraulic Chain: Stream Weir -> Flume -> Overshot Wheel -> Line-Shaft

```mermaid
flowchart LR
    W["1. Stone Weir and Sluice Gate (Diverts stream)"] -->|"Flow Rate Q (L/s)"| F["2. Elevated Pine Flume (Mortised bents, 1.4m head)"]
    F -->|"Spillway Trough"| OW["3. 2.6m Overshot Oak Waterwheel (24 Buckets, Iron Gudgeons)"]
    OW -->|"Torque and RPM"| LS["4. Overhead Oak Line-Shaft (2.85m tie-beams, pillow blocks)"]
    LS -->|"Cam Ring Clutch"| TH["5a. Cam-Driven Trip Hammer (4x Bloom Consolidation)"]
    LS -->|"Eccentric Crank"| TB["5b. Twin-Chamber Bellows Rocker (Continuous 1680K+ Blast)"]
    LS -->|"Flat Leather Belt"| WG["5c. Mechanized Wet Grindstone (Water-cooled bevels)"]
    LS -->|"Stepped Cone Pulley"| LT["5d. Rotary Wood/Bronze Lathe (Handles, Pegs, Bushings)"]
```

#### Hydraulic Power & Torque Physics
An **overshot wheel** captures potential energy from water weight filling its descending buckets (`D_wheel = 2.6 m`, `H_eff = 2.4 m` including weir drop, efficiency `η ≈ 0.72`):

$$P_{\text{shaft}} = \eta \cdot \rho_{\text{water}} \cdot g \cdot Q_{\text{sluice}} \cdot H_{\text{eff}}$$

- At full sluice gate (`Q = 85 L/s`), the wheel produces **`~1,440 W` (`~1.9 HP`)** of steady shaft power at `12–16 RPM` (stepped up `4:1` via a wooden mortise cog-wheel & iron lantern pinion inside the gable wall to spin the overhead line-shaft at **`~55 RPM`**).
- **Load Coupling:** Engaging too many heavy machines simultaneously (e.g., Trip Hammer + Twin Bellows + Lathe at half-sluice) noticeably **lugs down shaft RPM**, drops waterwheel splash cadence audibly, and requires opening the sluice gate wider or clutching off idle belts!

### 7.2 Mechanized Stations & Player Interaction

1. **Cam-Driven Helve Trip Hammer:**
   - **Construction:** Heavy white-oak helve beam (`2.4 m` long) pivoted on forged trunnions over a massive buried `450 kg` anvil block; a `4-lobe` iron-strapped cam collar on a secondary drive shaft depresses the tail, snapping a `32 kg` iron hammer head down at `~2.2 Hz` (`132 BPM`).
   - **Mechanical Impact:** Consolidates spongy bloomery iron into bar stock **`4x` faster** than hand sledging and draws heavy `40 mm` axles/billets effortlessly while the player feeds and rotates the glowing steel with long-rein box tongs and sets blow force via a foot-operated **belt tensioner / slack-idler pedal**!
2. **Twin-Chamber Bellows Rocker:**
   - **Construction:** Eccentric iron crank pin + vertical ash pitman rod driving a seesaw rocker beam connected to dual opposed leather bellows feeding a common stone tuyere manifold.
   - **Mechanical Impact:** Replaces single-handed pumping with a continuous, steady, non-pulsing `1680 K+` air column—freeing both hands to tend crucible melts, hold long bars, or prepare flux while the hearth climbs cleanly to white welding/melting heat.
3. **Mechanized Wet Grindstone:**
   - **Construction:** `0.9 m` quarried sandstone wheel mounted on a forged iron arbor, dipping `4 cm` into an oak water trough, driven by a twisted rawhide/leather flat belt off the overhead line-shaft with a wooden **shifter fork** (engage/disengage clutch).
   - **Mechanical Impact:** Continuous water-film cooling eliminates frictional **temper-blue burning** on delicate high-carbon knife edges while providing steady, high-torque grinding speed—leaving both hands free to guide bevel angles accurately across the tool rest!
4. **Rotary Wood & Bronze Lathe:**
   - **Construction:** Mortised oak bed (`1.6 m`), forged iron headstock spindle with stepped wooden belt pulleys, adjustable tailstock dead-center, and tool rest.
   - **Mechanical Impact:** Turns precision **ash tool handles**, uniform pegboard pegs, **bronze bushings** for the waterwheel/ore cart, and cylindrical stone/wood patterns in seconds using gouges and skew chisels.

### 7.3 Line-Shaft Maintenance
Mechanization adds authentic industrial upkeep:
- **Pillow-Block Lubrication:** Un-greased iron gudgeon journals squeal loudly, heat up, and waste `~25%` of shaft torque in friction—periodically scoop **tallow/lard grease** onto the oak/bronze bearing caps.
- **Belt Dressing & Tension:** Wet workshop air stretches flat leather drive belts, causing slip under heavy trip-hammer loads; apply **pine rosin** or adjust the idler tension peg.
- **Winter Ice / Spring Flood Events:** Extreme frost freezes the flume spillway unless drained overnight via the waste gate; spring melt swells `Q` so players must partial-close the sluice to prevent overspeeding the trip hammer!

---

## 8. Integration & Cross-System Reference

- **Thermodynamics & Billet Deformation:** Chimney draft (`ΔP`), tuyere airflow (`ṁ_air`), transit Kelvin loss (`ΔT`), and hammer/tong deformation footprints couple directly to the `20 Hz` solver and half-edge billet engine defined in [04_metallurgy_and_smithing_system.md](file:///C:/Users/guina/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/ce39f39c-f3d1-4f4f-90ce-4ed387d237fb/04_metallurgy_and_smithing_system.md) and [07_system_architecture_and_tech_spec.md](file:///C:/Users/guina/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/ce39f39c-f3d1-4f4f-90ce-4ed387d237fb/07_system_architecture_and_tech_spec.md).
- **Quarry & Fireclay Extraction:** Limestone/sandstone cleavage splitting, under-clay seams, and quartz grog derive from strata mechanics in [03_mining_and_geology_system.md](file:///C:/Users/guina/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/ce39f39c-f3d1-4f4f-90ce-4ed387d237fb/03_mining_and_geology_system.md).
- **Audio & Shader Cues:** Shelf sag creaks, mushroomed-chisel spall pings, tuyere roar pitch, waterwheel splash cadence, and lime-mortar wetness shaders align with [02_art_and_audio_direction.md](file:///C:/Users/guina/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/ce39f39c-f3d1-4f4f-90ce-4ed387d237fb/02_art_and_audio_direction.md).
- **Performance & Serialization:** All placed furniture, individual shelf-mounted tools, nail instances (`InstancedMesh`), and modular chimney stacks serialize cleanly as compact transform + provenance records into OPFS/IndexedDB every `60 s` with `< 150 ms` frame impact ([01_prd.md](file:///C:/Users/guina/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/ce39f39c-f3d1-4f4f-90ce-4ed387d237fb/01_prd.md)).
