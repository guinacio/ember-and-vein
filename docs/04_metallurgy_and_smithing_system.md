# 04 — Metallurgy & Smithing Mechanics: *Ember & Vein*

**Version:** 1.0  
**Status:** Pre-Production Master Specification  
**Parent Index:** [00_master_index.md](file:///C:/Users/guina/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/ce39f39c-f3d1-4f4f-90ce-4ed387d237fb/00_master_index.md)  
**Product Requirements:** [01_prd.md](file:///C:/Users/guina/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/ce39f39c-f3d1-4f4f-90ce-4ed387d237fb/01_prd.md)

---

## 1. Design Philosophy & Canonical Simulation Contract

In **Ember & Vein**, metal is never an abstract crafting token—it is a continuous thermal, chemical, and geometric body governed by deterministic physical laws. Every ingot, bloom, bar, and finished blade shares a unified data model running on a fixed **`20 Hz` (`dt = 0.05 s`) thermal-metallurgical solver** coupled with a **`60 Hz` Rapier3D / anvil-contact interaction loop**.

### 1.1 Canonical Alloy Composition & State Vector
Every metallic object (or weld-layered sub-region) carries the canonical composition vector defined in [00_master_index.md](file:///C:/Users/guina/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/ce39f39c-f3d1-4f4f-90ce-4ed387d237fb/00_master_index.md):

$$\mathbf{C}_{\text{alloy}} = \{ \text{Fe},\; \text{C},\; \text{Cu},\; \text{Sn},\; \text{Zn},\; \text{Mn},\; \text{P},\; \text{S},\; \text{Slag} \} \quad (\text{mass fraction, } \Sigma = 1.0)$$

| Component | Typical Range | Dominant Physical & Gameplay Effect |
| :--- | :--- | :--- |
| **`Fe` (Iron)** | `0.00 – 0.999` | Base ferrous matrix; BCC/FCC allotropy (`912–1394 °C`) enables quenching. |
| **`C` (Carbon)** | `0.00 – 0.021` (`0–2.1%`) | Controls hardenability, `Ac3` critical temp, spark branching, forge-weld window, and edge retention vs. brittleness. |
| **`Cu`, `Sn`, `Zn`** | `0.00 – 1.00` | Non-ferrous base & alloying (Milestone 2: Tin Bronze, Brass, copper/brass bolsters). |
| **`Mn` (Manganese)** | `0.00 – 0.015` | Scavenges `S` into benign `MnS` inclusions; boosts hardenability in crucible steel. |
| **`P` (Phosphorus)** | `0.00 – 0.006` | Increases fluidity and bright etch contrast, but `> 0.12%` (`0.0012`) causes **cold-shortness**. |
| **`S` (Sulfur)** | `0.00 – 0.005` | Picked up from unroasted pyrite or raw coal; `> 0.08%` uncompensated by `Mn` causes **hot-shortness**. |
| **`Slag` (Silicate)** | `0.00 – 0.25` | Entrapped fayalite (`Fe2SiO4`) in raw blooms (`15–25%`), squeezed down to `0.5–2.5%` fibrous stringers in wrought iron. |

### 1.2 End-to-End Material Pipeline

```mermaid
flowchart TD
    ORE["Dressed Ore, Charcoal & Flux\n(FeO/Fe3O4 + C + CaCO3)"] -->|"Bloomery Shaft\n(1350-1520 K)"| BLOOM["Spongy Bloom\n(Fe + 15-25% Liquid Slag)"]
    BLOOM -->|"Gentle Taps -> Welding Heat\nSlag Expulsion & Folding"| WROUGHT["Wrought / Steely Iron\n(0.03-0.5% C, 1-2% Slag Stringers)"]
    WROUGHT -->|"Sealed Crucible + Charcoal + Glass Flux\n(1650-1720 K Melt)"| CRUCIBLE["Crucible Steel Ingot\n(0.6-1.4% C, Zero Slag)"]
    WROUGHT -->|"Anvil + Forge Welding\nPattern Stack"| FORGE["3D Shaped Billet\n(Austenite / Coarse Grain)"]
    CRUCIBLE -->|"Careful Low-Yellow Forging\n(< 1420 K)"| FORGE
    FORGE -->|"3x Descending Normalizing\nGrain Refinement"| NORM["Normalized Blade / Tool\n(Fine Pearlite + Ferrite)"]
    NORM -->|"Optional Clay Spine Mask\nAustenitize > Ac3 (Magnet Test)"| QUENCH["Quench Medium\n(Water / Brine / Warm Oil)"]
    QUENCH -->|"Rapid Cooling > Critical Rate"| MART["As-Quenched Martensite\n(62-66 HRC, High Internal Stress)"]
    MART -->|"Polish Bright + Controlled Reheat\n(473-613 K Oxide Colors)"| TEMPER["Tempered Steel\n(Springy Spine + Keen Edge)"]
    TEMPER -->|"Wet Grindstone, Whetstone,\nHafting & Stress Tests"| FINISH["Finished Provenance Artifact"]
```

---

## 2. Thermodynamic & Blackbody Model

### 2.1 Segmented 1D/2D Billet Thermal Node Topology
A monolithic "bar temperature" breaks smithing realism: you cannot hold a tang in tongs (or bare-handed for long stock) while the tip is yellow-hot, nor can clay-coating create a differential *hamon* without skin-to-core and edge-to-spine thermal gradients.

Every deformable workpiece is discretized into a **2D Cylindrical/Cross-Sectional Thermal Lattice** synchronized directly to its 3D longitudinal deformation segments:

- **Longitudinal Stations ($i = 0 \dots N_L - 1$):** $N_L \in [16, 32]$ equally or adaptively spaced slices along the billet spine ($L \approx 0.10\text{ m}$ to $1.10\text{ m}$).
- **Cross-Sectional Nodes per Station ($j \in \{\text{core}, \text{edge}_A, \text{edge}_B, \text{spine}, \text{flat}_L, \text{flat}_R\}$):**
  - **MVP Fast Profile (`5 nodes/slice`):** `1` internal core node + `4` surface sector nodes (Top, Bottom, Left Edge, Right Edge) — only `80–160` thermal nodes per active billet!
  - **High-Detail Blade Profile (`9 nodes/slice`):** `1` core + `8` perimeter nodes (separating thin cutting edge from thick clay-coated spine).
  - Total solver cost for 4 active hot billets on the hearth/anvil is `< 0.15 ms` per `20 Hz` tick in a Web Worker.

```mermaid
flowchart LR
    subgraph Station["Cross-Section Thermal Nodes (Station i)"]
        TOP["Top Surface\n(Clay / Scale / Hearth Exposure)"]
        LEFT["Edge A (Cutting Edge)\nHigh Surface-to-Volume Ratio"]
        CORE["Core Node\nThermal Capacitance C_p"]
        RIGHT["Edge B (Spine)\nOptional Refractory Clay Mask"]
        BOT["Bottom Surface\n(Anvil Face / Coal Bed Contact)"]
        TOP --- CORE
        BOT --- CORE
        LEFT --- CORE
        RIGHT --- CORE
    end
    PREV["Station i-1\n(Conductive Link k_eff)"] <-->|"Fourier Longitudinal\nConduction"| CORE
    CORE <-->|"Fourier Longitudinal\nConduction"| NEXT["Station i+1\n(Conductive Link k_eff)"]
```

Each node $n_{i,j}$ tracks:
- `T` (Kelvin, clamped `[250, 2200]`)
- `mass` ($\text{kg}$, derived from local slice cross-sectional area $A_i$ and thickness $w_i, h_i$)
- `scaleThickness` ($\mu\text{m}$ of surface iron oxide $\text{FeO}/\text{Fe}_3\text{O}_4$, insulating thermal transfer slightly and flaking off on hammer impact)
- `clayThickness` ($\text{mm}$ of refractory clay slip applied to that surface node)
- `microstructure` (phase fractions: Ferrite, Pearlite, Austenite, Martensite, Tempered Martensite, Burnt Grain)
- `localCarbon` (allows surface carburization, decarburization, and pattern-welded layer variation)

### 2.2 Coupled Heat Transfer Physics
At every `20 Hz` step ($\Delta t = 0.05\text{ s}$), node energy update $\Delta Q_{i,j} = m_{i,j} c_p(T, \mathbf{C}) \Delta T_{i,j}$ integrates five physical fluxes:

$$\frac{dT_{i,j}}{dt} = \frac{1}{m_{i,j} c_p(T)} \left( \dot{Q}_{\text{hearth}} - \dot{Q}_{\text{conv}} - \dot{Q}_{\text{rad}} - \dot{Q}_{\text{anvil}} - \dot{Q}_{\text{quench}} + \dot{Q}_{\text{cond}} + \dot{Q}_{\text{deform}} \right)$$

1. **Internal Conduction ($\dot{Q}_{\text{cond}}$):**
   Fourier conduction between adjacent longitudinal stations $(i \leftrightarrow i\pm 1)$ and radial/perimeter neighbors $(j \leftrightarrow \text{core})$:
   $$\dot{Q}_{\text{cond}, a \leftrightarrow b} = k_{\text{alloy}}(T) \cdot \frac{A_{ab}}{d_{ab}} (T_b - T_a)$$
   *Thin edges ($h_i \to 1.5\text{ mm}$) have low thermal mass $m_{i,j}$ and heat/cool 4–6× faster than thick spine segments ($h_i = 10\text{ mm}$), naturally creating the iconic tip-first heating and rapid edge chill players must manage.*

2. **Hearth Heating ($\dot{Q}_{\text{hearth}}$):**
   Nodes submerged inside the forge voxel/field volume receive combined radiative and convective heat from the local coal bed temperature $T_{\text{bed}}(\mathbf{x})$:
   $$\dot{Q}_{\text{hearth}} = A_{\text{surf}} \left[ h_{\text{bed}}(Q_{\text{air}}) (T_{\text{bed}} - T) + \sigma \varepsilon_{\text{bed}} (T_{\text{bed}}^4 - T^4) \right] \cdot \eta_{\text{clay}}$$
   where bellows airflow $Q_{\text{air}}$ increases convective coefficient $h_{\text{bed}}$, and clay coating factor $\eta_{\text{clay}} = \frac{1}{1 + 0.45\, d_{\text{clay,mm}}}$ slows both heating and cooling.

3. **Air Convection & Stefan-Boltzmann Radiation ($\dot{Q}_{\text{conv}}, \dot{Q}_{\text{rad}}$):**
   When exposed to workshop air ($T_{\text{amb}} \approx 293\text{ K}$):
   $$\dot{Q}_{\text{conv}} = h_{\text{air}} A_{\text{surf}} (T - T_{\text{amb}}), \qquad \dot{Q}_{\text{rad}} = \sigma \varepsilon_{\text{surface}} A_{\text{surf}} (T^4 - T_{\text{amb}}^4)$$
   - Stefan-Boltzmann constant $\sigma = 5.67037 \times 10^{-8}\;\text{W}\cdot\text{m}^{-2}\cdot\text{K}^{-4}$.
   - Surface emissivity $\varepsilon$: bare polished steel $\approx 0.28$; oxidized black mill scale $\approx 0.82$ (scaled steel cools noticeably faster and heats faster in radiant coals!).
   - Because of the $T^4$ term, steel at `1473 K` loses heat **roughly 16× faster** than steel at `750 K`—creating genuine urgency during the first 8 seconds after leaving the forge!
   - Carrying a hot billet across a poorly arranged workshop ($4\text{ m}$ walk = `2.8 s` transit) drops thin `3 mm` edges by `~110–160 K`, directly enforcing **Spatial Ergonomics** (Pillar 3).

4. **Anvil Face Conductive Heat Sink ($\dot{Q}_{\text{anvil}}$):**
   Contacting the cold `293 K` cast/wrought anvil face creates massive conductive chill on the bottom nodes:
   $$\dot{Q}_{\text{anvil}} = h_{\text{contact}}(F_{\text{press}}, \text{scale}) \cdot A_{\text{contact}} \cdot (T_{\text{node}} - T_{\text{anvil\_face}})$$
   - **Anvil Thermal Mass & Pre-Heating:** The anvil face itself tracks a surface temperature $T_{\text{anvil\_face}}$ (ambient `293 K` up to `450 K` warm). Resting a heavy sacrificial hot iron block ("anvil warmer") on the face or working steadily raises $T_{\text{anvil\_face}}$ to `~350–390 K`, cutting chill loss by `~25%`!
   - **Tactile Tip:** Resting a thin blade flat on a cold anvil sucks heat out within 2 seconds; holding it slightly angled off the face until the hammer lands preserves heat.
   - **Plastic Work Heating ($\dot{Q}_{\text{deform}}$):** Each heavy hammer blow converts ~80% of plastic deformation energy into localized heat ($\Delta T \approx +8\text{ to }+25\text{ K}$ per hard blow). Repeated rapid strikes on a thin tang can actually keep it glowing a second longer—though cold-working $< 850\text{ K}$ risks fracture.

5. **Violent Quench Cooling Curves ($\dot{Q}_{\text{quench}}$):**
   When submerged in a quench tank, heat extraction follows a **three-regime boiling curve** modulated by medium and agitation velocity $v_{\text{agitate}}$:
   - **Regime A — Vapor Blanket (Leidenfrost Film, $T > T_{\text{Leid}}$):** Steam/oil vapor insulates metal; moderate heat flux (`~15–35%` of peak). Moving the blade forward-and-back (edge-first, never flat-slapping!) shears away vapor bubbles and avoids uneven soft spots.
   - **Regime B — Nucleate Boiling ($T_{\text{boil}} < T \le T_{\text{Leid}}$):** Vapor jacket collapses; violent bubble formation drives peak heat flux ($q''_{\text{max}}$).
   - **Regime C — Liquid Convection ($T \le T_{\text{boil}}$):** Smooth exponential cooling toward tank temperature $T_{\text{bath}}$.

| Quench Medium | Bath Temp $T_{\text{bath}}$ | Peak Cooling Rate (8 mm bar) | Vapor Collapse $T_{\text{Leid}}$ | Warp / Crack Risk | Best Metallurgical Use |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **8–10% Brine** | `293 K` | `~950 K/s` | `1020 K` (instant break) | High on high-C | Shallow-hardening low-Mn steels, *hamon* contrast |
| **Cold Water** | `288–295 K` | `~680 K/s` | `860 K` (unstable jacket) | **Highest** (uneven steam) | Mild/low-C tools, tongs, structural iron |
| **Warm Water** | `325 K` | `~420 K/s` | `780 K` | Moderate-High | Medium-C (`0.45–0.65% C`) thick axes/hammers |
| **Warm Canola/Linseed Oil** | `330 K` | `~210 K/s` | `720 K` (low shock in $M_s$!) | **Low** | High-C blades (`0.75–1.3% C`), springs, thin edges |
| **Interrupted (Water -> Oil)** | `293 -> 330 K` | `~680 -> 140 K/s` | Dual-stage | Low-Medium | Master smith trick: beat pearlite nose in water (2s), finish martensite in oil |

*Note on Clay Slip:* Nodes with $d_{\text{clay}} > 1.5\text{ mm}$ experience an effective thermal resistance $R_{\text{clay}} = d_{\text{clay}} / k_{\text{clay}}$ that delays cooling across the `820–620 K` pearlite nose, guaranteeing soft pearlite/bainite under the clay while bare edge nodes race into martensite.

### 2.3 Canonical Kelvin-to-Color & Forgeability Table
This table is the shared canon between the `20 Hz` thermal solver and the Three.js GLSL blackbody fragment shader (see `02_art_and_audio_direction.md`). No floating numbers appear over the metal—color, scale shimmer, and spark behavior communicate temperature.

| Kelvin (`K`) | Celsius (`°C`) | Visual Appearance (Workshop Lighting) | Linear Emissive Target (sRGB approx) | Scale Rate | Malleability & Metallurgical State |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **293 K** | `20 °C` | Cold grey/blue-black scale or bright silver | `#000000` (diffuse albedo only) | None | **Ambient.** Elastic/brittle depending on temper. Hammering cold iron work-hardens & cracks. |
| **473–613 K** | `200–340 °C` | **Temper Oxide Colors** (on bright steel only) | Thin-film interference (Straw -> Blue) | Nano-oxide | **Tempering Window.** Relieves martensite stress; no plastic forging. |
| **750 K** | `477 °C` | **Black Heat / Faintest Blood Red** (visible only in shadow) | `#1B0200` | Negligible | **Cold-Working Danger Zone.** Do NOT forge steel here; work-hardening causes micro-cracks. |
| **850 K** | `577 °C` | **Dark Blood Red** | `#4A0501` | Very Low | **Plasticity Floor.** Minimum safe temperature for gentle planishing; heavy blows risk splitting. |
| **1000–1043 K** | `727–770 °C` | **Dark Cherry Red** (Curie Point at `1043 K`) | `#9E1404` | Low | **`Ac1` Austenite Start.** Steel becomes **non-magnetic** (`1043 K`). Minimum heat for light bends. |
| **1073 K** | `800 °C` | **Medium Cherry Red** | `#D62808` | Moderate | **Critical Austenitizing Range (`Ac3` for `0.8% C`).** Ideal quench heat for eutectoid blades. |
| **1173 K** | `900 °C` | **Bright Red-Orange** | `#F25410` | Moderate-High | **Normalizing / Fine Forging.** Good for bevels, small scrolls, low-stress drawing. |
| **1273 K** | `1000 °C` | **Bright Orange** | `#FF841F` | High | **Prime Forging Zone** for high-C steel (`0.8–1.2% C`). Moves smoothly under cross-peen. |
| **1373 K** | `1100 °C` | **Yellow-Orange** | `#FFB847` | Rapid | **Prime Forging Zone** for mild/medium steel; **Flux Application Temp** (`~1350 K` borax melts). |
| **1473 K** | `1200 °C` | **Bright Lemon Yellow** | `#FFE68A` | Severe | **Forge Welding & Bloom Consolidation Zone (`1450–1500 K`).** Wet, glossy "butter-melting" surface. |
| **1580–1623 K** | `1307–1350 °C` | **Incandescent White + Branching Star Sparks** | `#FFF8D6` + HDR bloom `> 3.0` | Violent | **BURNING THRESHOLD.** Grain boundaries melt (`T_burn` drops as `C%` rises!). Ruinous irreversible embrittlement. |

> **Carbon-Dependent Burning Shift:** High-carbon steel melts at a lower solidus temperature! The solver lowers `T_burn` dynamically:  
> $T_{\text{burn}}(\text{C}) = 1660\text{ K} - 220\text{ K} \cdot (\text{C}_{\%})$  
> Thus, `0.05% C` wrought iron safely withstands `1649 K` for fiery forge-welding, whereas `1.2% C` crucible steel begins burning at **`1396 K`** (bright yellow-orange)—forcing master smiths to forge crucible steel delicately at orange heat!

---

## 3. Fuel, Hearth Zones & Bellows Craft

### 3.1 Fuel Chemistry & Hearth Behavior
Players harvest wood for charcoal mounds, mine seams of bituminous coal, and bake coal into clean coke in the yard. Each fuel occupies the hearth fuel grid with distinct burn rate, thermal ceiling, clinker output, and sulfur contamination risk:

| Property | Hardwood Charcoal | Bituminous Coal ("Green Coal") | Metallurgical Coke |
| :--- | :--- | :--- | :--- |
| **Source** | Coppice oak/beech in Charcoal Mound Kiln | Drift Mine Seam 2–3 | Slow-baked bituminous coal (tar/S driven off) |
| **Peak Bed Temp** | `1580–1680 K` (higher with tall chimney) | `1520–1620 K` (unstable until coked) | `1680–1780 K` (crucible-grade!) |
| **Sulfur Content (`S`)** | **`0.005%` (Ultra-clean)** | **`0.8% – 2.2%` (DANGEROUS)** | `0.15% – 0.35%` (Low-moderate) |
| **Clinker / Ash** | Light powdery white ash; zero clinker | Heavy sticky glassy clinker plugs tuyere | Moderate brittle clinker |
| **Smoke / Flame** | Minimal clean blue-amber CO flame | Thick yellow sulfurous coal smoke until coked | Clean bright white-orange glow, minimal smoke |
| **Gameplay Niche** | Gold standard for blades, forge welding, and bloomeries | Cheap bulk fuel; **must be coked around rim** before placing steel inside! | High-heat heavy stock & crucible steel melts |

**Sulfur Transfer Rule (Coal Trap):**  
If a player shoves hot austenite (`T > 1100 K`) directly into raw, uncoked green bituminous coal, gaseous $\text{SO}_2 / \text{H}_2\text{S}$ diffuses sulfur into the outer millimeter of surface nodes:
$$\Delta \text{S}_{\text{surface}} = k_S \cdot \text{S}_{\text{fuel}} \cdot \max(0,\; T_{\text{node}} - 1050\text{ K}) \cdot (1 - \eta_{\text{coked}}) \cdot \Delta t$$
Unless the smith keeps green coal piled *outside* the core to bake into coke before raking it inward, their forged steel absorbs sulfur and suffers **hot-short edge tearing** on the anvil.

### 3.2 Hearth Fire Geometry & Redox Zones
The masonry forge hearth simulates a `9 × 9 × 6` local thermo-chemical voxel grid (`0.06 m` resolution) centered over the tuyere nozzle. Air entering from the tuyere reacts progressively upward through the incandescent coal bed:

```mermaid
flowchart BT
    TUYERE["Tuyere Blast Nozzle\n(High Velocity O2 Stream)"] --> OX["Zone 1: Oxidizing Blast Zone\n(O2 Rich, High Scale & Decarburization\n1350-1650 K, Harsh Sparking)"]
    OX --> NEUT["Zone 2: Neutral Sweet-Spot\n(Balanced CO/CO2, Peak Clean Forging\n1450-1680 K, Minimal Scale)"]
    NEUT --> RED["Zone 3: Upper Reducing Bed\n(CO Rich, Zero Scale, Gentle Carburization\n1150-1420 K, Safe Soak & Crucible Dome)"]
    GREEN["Outer Rim Shelf\n(Green Coal Coking -> Coke)"] -.->|"Player Rakes Coked Fuel Inward"| NEUT
```

1. **Zone 1 — Oxidizing Blast Zone (`0.0 – 0.12 m` ahead of tuyere):** Excess unreacted $\text{O}_2$. Rapidly grows thick brittle iron oxide scale ($\text{FeO}$) and **decarburizes** high-carbon edges ($\text{C}_{\text{surface}} + \text{O}_2 \to \text{CO}_2$), ruining edge hardenability if left here too long.
2. **Zone 2 — Neutral Sweet-Spot (`0.12 – 0.24 m` horizontal-upward arc):** $\text{O}_2$ is consumed into peak exothermic $\text{CO}_2 \leftrightarrow \text{CO}$ equilibrium. Maximum forge-welding heat with controllable scaling.
3. **Zone 3 — Upper Reducing Bed (`> 0.24 m` deep under mounded charcoal/coke arch):** Rich in carbon monoxide ($\text{CO}$). Virtually eliminates scale formation, allows soaking long blades evenly for quenching, and slowly **carburizes** low-carbon wrought iron over long hot soaks.

> **Diegetic Cue:** Looking into the hearth, the player sees **flame color & ember hue**: sharp roaring blue-white jets indicate excess $\text{O}_2$ (oxidizing!); deep cherry-orange glowing cave with soft dancing amber-blue CO tongues above the coals signals a clean neutral/reducing sweet-spot.

### 3.3 Manual Bellows Rhythm & Chimney Draft
Airflow into the tuyere combines **natural chimney stack draft** (see `05_workshop_building_and_crafting.md`) and **active bellows volume flow**:

$$Q_{\text{air}}(t) = Q_{\text{chimney}}(H_{\text{flue}}, T_{\text{flue}}) + Q_{\text{bellows}}(t)$$

- **Single-Action Leather Bellows (Early MVP):** Delivers pulsating airflow only on the compression downstroke ($Q_{\text{bellows}} \propto |\dot{\theta}_{\text{arm}}|$); lifts draw ambient air back in. Fires pulse audibly ("whoosh... crackle... whoosh").
- **Double-Chamber Great Bellows (Mid-Game Upgrade):** Weighted upper reservoir chamber maintains smooth, continuous pressurized airflow between strokes, raising peak temperature by `+120 K` and cutting oxygen pulsing.
- **Cadence Sweet-Spot vs. Cold-Blast Penalty:**
  - **Optimal Rhythm (`~0.6–1.1 strokes/sec`):** Sustains stoichiometric combustion; fire breathes steadily and heats iron smoothly.
  - **Frantic Over-Pumping (`> 1.6 strokes/sec`):** Excess air velocity exceeds coal reactivity—literally **blowing cold air** across the lower billet, blasting unburnt embers/sparks out of the hearth, burning fuel 2.5× faster, and widening the oxidizing Zone 1!
  - **Ash / Clinker Choking:** Accumulated clinker over the tuyere orifice scales back effective cross-section $A_{\text{tuyere}}$, audible as a strained wheezing hiss from the bellows until the player hooks the clinker out with a poker.

---

## 4. Smelting: Bloomery Iron & Crucible Steel

### 4.1 The Clay Bloomery Furnace (Direct Reduction)
Before cast iron or crucible steel, the smith produces iron directly in the solid state via a traditional **shaft bloomery** (`1.1–1.4 m` tall hand-coiled refractory clay chimney with removable front bricked arch and lower slag-tap port).

1. **Construction & Green-Clay Drying:**
   - Player builds or patches the clay shaft and inserts a clay-tipped tuyere angled `12°–15°` downward.
   - **Pre-heat discipline:** Lighting a roaring blast inside wet clay causes steam spalling cracks! Player must burn a gentle twig/wood fire for `45–60 s` until the clay lightens from wet umber to warm terracotta.
2. **Charging & Smelt Cycle (`4–6 minute` ritual):**
   - Fill shaft with charcoal to the top; establish steady bellows draft until glowing coals reach the throat.
   - Charge alternating measured scoops of **1 part crushed roasted ore + 0.15 parts crushed limestone flux** per **1.2 parts charcoal**.
   - **Limestone (`CaCO3`) Function:** Lowers the melting point of iron-silicate fayalite slag ($\text{Fe}_2\text{SiO}_4$, melting `~1450 K -> 1360 K`), letting liquid slag drain downward *around* solid iron dendrites instead of wasting iron into sticky slag!
   - **Tapping Slag:** Halfway through the smelt, the player unplugs the clay tap hole with an iron bar—glowing orange liquid slag dribbles into a sand pit, freeing space for the growing iron bloom.
3. **Bloom Extraction:**
   - Once the final charge burns down, the player breaks down the soft brick/clay breast door with a pry bar and hauls out a ragged, white-hot **Raw Bloom** (`3–8 kg`, `T ≈ 1480 K`), dripping molten slag and shedding brilliant orange sparks.

**Smelt Yield & Carbon Tuning:**
- **High Air / Lean Charcoal (`1:1` ratio):** Produces soft, low-carbon **Wrought Bloom** (`0.04–0.12% C`), easy to consolidate.
- **Controlled Air / Rich Charcoal (`1.6:1` ratio) + Long Soak:** Produces patchy **Steely Iron Bloom** (`0.30–0.65% C`), prized for axe bits and tool edges!

### 4.2 Bloom Consolidation (Shingling)
A freshly pulled bloom is a fragile sponge (`75% Fe / 25% liquid slag`). Striking it blindly with a heavy sledge shatters it across the floor!
- **Phase 1 — Gentle Setting (`1450–1520 K`, light taps `< 35%` hammer energy):** Compress outer voids gently on a stout oak stump or warm anvil face; molten slag squirts out as bright orange droplets.
- **Phase 2 — Consolidation & Folding (`1400–1490 K`, firm blows):** Reheat and hammer firmly to weld metallic iron grains together, drawing the bloom into a rough bar, hot-cutting halfway, folding, fluxing, and forge-welding `2–4` times.
- **Result:** Each fold expels trapped slag pockets and stretches residual silicate (`Slag: 18% -> 1.5%`) into microscopic longitudinal fibers—creating genuine **Fibrous Wrought Iron** with high toughness and visible wood-grain patina when etched.

### 4.3 Carburization & Crucible Steel (Blister & Wootz)
To reach reliable homogeneous tool/blade steel (`0.7%–1.4% C`) without modern blast furnaces:

1. **Case-Carburization (Blister Steel / Hearth Packing):**
   - Pack wrought iron bars inside a clay-luted iron pipe or refractory box packed with **hardwood charcoal powder + crushed bone/ash** (nitrogen/alkali catalyst).
   - Hold in the upper reducing hearth (`1200–1300 K`) for several minutes; carbon diffuses inward via Fick's 2nd Law:
     $$\frac{\partial \text{C}}{\partial t} = D_{\text{C}}(T) \frac{\partial^2 \text{C}}{\partial x^2}, \qquad D_{\text{C}}(T) = D_0 \exp\!\left(-\frac{Q_D}{RT}\right)$$
   - Produces high-C outer skin ("blisters" from CO reaction with residual slag) that can be folded to average carbon (`~0.6–0.9% C`).
2. **True Crucible Steel (*Wootz* / Ingot Melt):**
   - Hand-throw a refractory **fireclay + graphite/rice-hull ash crucible**, dry, and load with chopped low-slag wrought iron + exact measured **charcoal fines (`1.0–1.5%` charge mass)** + **crushed green bottle glass** (forms an airtight liquid slag cap protecting melt from air) + optional **manganese ore pinch** (neutralizes trace sulfur).
   - Seal with a vented clay lid, bury inside a deep **coke-fired chimney furnace** (`> 1680 K`), and pump steadily until the melt achieves full liquidity (audible/tactile cue: gentle slosh/bubble tremor when tapped with crucible tongs!).
   - **Controlled Cooling:** Allowing the crucible to cool slowly inside dying coals grows dendritic austenite-cementite crystals (*wootz* watered-silk pattern!), yielding a dense, slag-free **`0.8%–1.4% C` Crucible Steel Ingot**.

### 4.4 Non-Ferrous & Trace Alloying (Milestone 2 Ready)
The composition vector natively supports non-ferrous smelting and casting (`FR-SMT` Milestone 2 expansion):
- **Tin Bronze (`88–90% Cu, 10–12% Sn`):** Melts at `~1280 K` in clay crucibles. Cast into sand/lost-wax molds for bells, heavy waterwheel bearings, sword pommels, and corrosion-proof fittings. Cold-hammering edges work-hardens bronze; annealing (`850 K` + quench!) softens it—opposite of steel!
- **Brass (`65–75% Cu, 25–35% Zn`):** Melts at `~1200 K`, but **Zinc boils at `1180 K`**! Overheating brass vents blinding white zinc-oxide smoke ("philosopher's wool") and drops `Zn%` dynamically, degrading color and strength.
- **Trace Impurity Tuning (`P` & `Mn`):** Low-S + trace `P` (`0.08%`) gives wrought iron silvery ornamental contrast in pattern welds; `Mn` (`0.4–0.8%`) binds free sulfur into inert `MnS` globules, rescuing marginal ores from hot-shortness.

---

## 5. 3D Anvil Deformation & Tool Techniques

### 5.1 Billet Representation & Real-Time Deformation Model
The 3D billet mesh is a **segmented swept cross-section loft** (`16–32` longitudinal stations, matching the thermal lattice) with per-station attributes:
- `centerline` $\mathbf{p}_i \in \mathbb{R}^3$ (supports curves, bends, twists, tang offsets)
- `width` $w_i$, `thickness` $h_i$, `edgeBevelLeft/Right`, `twistAngle` $\theta_i$, `fullerGroove` $g_i$
- **Volume Conservation Law:** Every hammer deformation preserves local volume ($V_i = A_i \cdot \Delta L_i = \text{const}$). Compressing thickness $h_i$ by $\Delta h$ automatically spreads width $w_i$ and elongates $\Delta L_i$ according to the **Hammer Peen Tensor** and **Anvil Support Kernel**!

### 5.2 Anatomy of the Anvil (Spatial Deformation Zones)
In Station Focus Mode, moving the tongs positions the heated billet station over one of **six functional anvil zones**, each modifying the deformation kernel:

```mermaid
flowchart LR
    HORN["Rounded Horn\n(Curved Bending, Ring Expanding,\nGentle Spreading)"] --- STEP["Step / Cutting Table\n(Clean Shoulder Offsets,\nSoft Zone for Chiseling)"]
    STEP --- FACE["Main Hardened Face\n(Flat Drawing Out, Upsetting,\nPlanishing, Forge Welding)"]
    FACE --- EDGE["Near & Far Edge Radii\n(Half-Faced Blows, Fullering,\nTang & Ricasso Isolation)"]
    FACE --- HARDY["Hardy Hole (Square)\n(Hot-Cut Hardy, Bottom Fuller,\nSwage Block, Bending Fork)"]
    FACE --- PRITCHEL["Pritchel Hole (Round)\n(Punching & Drifting\nHammer/Axe/Tong Eyes)"]
```

| Anvil Zone | Physical Action | Deformation Kernel Behavior |
| :--- | :--- | :--- |
| **1. Flat Face** | Drawing out, flattening, planishing, upsetting (vertical stock). | Symmetric top/bottom compression; spread ratio governed by hammer face geometry. |
| **2. Rounded Horn** | Bending curves, scrolls, hooks, expanding punched eyes. | Applies localized 3-point bending torque $\kappa(\mathbf{x})$ proportional to horn radius $R_{\text{horn}}(x)$ at contact point. |
| **3. Step (Drop Shoulder)** | Isolating tangs, blade heels, and tenon shoulders. | One-sided shear step; billet overhanging the step drops cleanly without mashing the adjacent stock. |
| **4. Rounded Edge Radius** | Half-faced blows (creating crisp blade bevel shoulders / ricassos). | Bottom edge acts as a single-sided fuller; prevents sharp notch stress-risers. |
| **5. Hardy Hole (`25×25 mm` sq)** | Locks stationary bottom tools: **Hot-Cut Hardy** (splits hot bar), **Bottom Fuller** (draws deep grooves), **Bending Fork** (twists/scrolls). | Switches bottom contact from flat plane to mounted hardy tool's profile (V-wedge, radiused bar, or twin pins). |
| **6. Pritchel Hole (`16 mm` rnd)** | Placed beneath billet when driving a **Punch** or **Drift** through hot iron. | Allows displaced slug plug to shear cleanly out the bottom without blunting the punch against the steel anvil face! |

### 5.3 Hammer Selection, Strike Physics & `90°` Rotation Discipline
Different hammers are not cosmetic skins—each projects a distinct directional strain ratio $(\alpha_L \text{ lengthways}, \alpha_W \text{ widthways})$ onto the compressed volume:

| Hammer Type | Mass Range | Strain Ratio ($\alpha_L : \alpha_W$) | Primary Craft Role |
| :--- | :--- | :--- | :--- |
| **Rounding Hammer** (domed + flat face) | `1.0 – 1.8 kg` | `55% : 45%` (domed) / `50% : 50%` (flat) | Fast radial material movement; domed face concentrates force into small footprint for deep drawing. |
| **Cross-Peen Hammer** (wedge perpendicular to handle) | `0.8 – 1.5 kg` | **`80% : 20%`** (along billet axis!) | Directional drawing out of blades, tangs, and fullers; spreads steel along the length without widening excessively. |
| **Straight-Peen Hammer** | `0.9 – 1.4 kg` | **`20% : 80%`** (widthways!) | Widening blade profiles, flaring axe bits, spreading flat plates laterally. |
| **Planishing / Finishing Hammer** | `0.6 – 1.0 kg` | `50% : 50%` (wide shallow radius) | Low-energy surface smoothing at `950–1100 K`; erases deep peen dimples before grinding. |
| **Ball-Peen Hammer** | `0.4 – 0.9 kg` | Radial isotropic cup | Peening tang rivets over pommels/washers, dishing copper/bronze guards, riveting tongs. |

**Strike Plasticity Formula:**  
At impact point $x_0$ on station $i$, effective deformation depth $\delta_{\text{comp}}$ depends on kinetic strike energy $E_{\text{strike}} = \frac{1}{2} m_{\text{hammer}} v^2$ (scaled by player hold-charge or flick velocity) and temperature-dependent yield stress $\sigma_y(T_i, \text{C}_i)$:

$$\delta_{\text{comp}} = \max\!\left(0,\; \frac{E_{\text{strike}} \cdot \cos\theta_{\text{tilt}}}{A_{\text{footprint}} \cdot \sigma_y(T_i, \text{C}_i)}\right)$$

- **Edge-Drawing Tilt & Taper:** Tilting the hammer + billet slightly (`10°–20°`) draws out wedge-shaped blade bevels naturally ("forging close to shape").
- **`90°` Quarter-Turn Discipline:** Drawing a square bar exclusively on two opposing faces spreads it into a parallelogram (**diamonding**) or traps edges into a folded **fish-mouth / cold shut** at the tip! Players rotate the tongs `90°` (`Q`/`E` or mouse wheel) every 3–5 blows to keep cross-sections true, and knock down square corners to octagon -> round before tapering tips.

### 5.4 Forge Welding (Joining Iron & Steel)
Forge welding fuses two solid pieces of iron/steel below their melting point via clean atomic diffusion under pressure:

1. **Scarfing:** Player upsets and tapers the mating ends into overlapping crowned ramps (`~25°` slope) so trapped flux/slag squeezes *outward* from the center of the joint rather than locking inside.
2. **Pre-Heat & Fluxing (`1320–1370 K`):** Brush off loose scale with a wire brush; sprinkle **borax** or fine **quartz sand** onto the joint. At `~1350 K`, flux melts into a shimmering liquid glassy film that seals out oxygen and dissolves refractory $\text{FeO}$ scale into low-melting slag.
3. **Welding Soak (`1450–1500 K`):** Return to the **Neutral Sweet-Spot** (Zone 2). Watch closely for the **"butter-melting" wet glassy shimmer** and 1–2 tiny lazy sparks. (Wait 3 seconds too long -> sparking white burn!).
4. **Setting Taps -> Welding Blows:**
   - **Step A:** Light, quick **setting taps (`25–40%` force)** within `2.5 seconds` of leaving the coals expels molten flux/slag and tacks the scarf without splashing the joint sideways.
   - **Step B:** Re-flux, return to `1470 K`, and deliver **firm welding blows (`70–90%` force)** to complete full grain-boundary coalescence.

$$\text{WeldIntegrity} = \min\!\left(1.0,\; \text{TempWindowScore} \cdot \text{FluxCoverage} \cdot (1 - \text{ScaleTrap}) \cdot \text{TapDiscipline}\right)$$

If `WeldIntegrity < 0.72`, the seam leaves a hidden **cold shut / delamination pocket** that may split open during quenching or stress testing.

### 5.5 Pattern Welding (Damascus Steel — Milestone 2 Ready)
- **Billet Stack:** Clamp/tack alternating bars (e.g., `5` layers of high-C `1.0% C` crucible steel + low-C `0.08% C` wrought iron or `P`-rich iron).
- **Fold & Forge-Weld:** Each fold multiplies layer count ($N_{\text{layers}} \times 2$, up to `120–320` simulated strata).
- **Carbon Averaging Simulation:** Every high-heat weld cycle at `1470 K` diffuses carbon across thin layer boundaries slightly (too many unnecessary welding heats blur contrast into uniform medium-C grey steel!).
- **Pattern Manipulation:**
  - **Twisting:** Clamp hot square bar in vise + twisting wrench -> helical barber-pole stripes.
  - **Ladder / Raindrop:** Press fuller grooves or shallow drill dimples across layers, then grind flat.
- **Acid Etching:** After final heat-treatment and fine polishing, immersing the blade in **ferric chloride or warm cider vinegar** attacks high-C martensite and low-C ferrite at different rates, rendering dark charcoal bands contrasted against bright silver ribbons in the custom Damascus shader!

---

## 6. Metallurgical Failure Modes & Microstructure

Every node tracks normalized microstructural phase fractions (`sum = 1.0`):  
`{ ferrite, pearlite, austenite, martensite, temperedMartensite, burntGrain, microCracks }`.

| Failure Mode | Physical Root Cause (Simulation Trigger) | Diegetic Warning Signs | Mechanical Consequence |
| :--- | :--- | :--- | :--- |
| **1. Cold-Working Cracks** | Hammering steel below `850 K` (`< 750 K` rapid accumulation) or bending hardened martensite cold. | Dead, flat "clink" sound instead of dull plastic thud; billet barely moves; tiny dark hairline cracks sprout on edges. | Accumulates `microCracks`; crack grows rapidly on next heat or snaps during quench. |
| **2. Burning / Sparking** | Exceeding $T_{\text{burn}}(\text{C})$ (`~1580 K` mild, `~1400 K` high-C) in hearth. | Blinding white-yellow glare + violent shower of **branching white star-sparks** rising from the coals! | Grain boundaries melt (`burntGrain = 1.0`); metal crumbles like wet sand ("cottage cheese") on first blow. **Irreversible** (must remelt or scrap). |
| **3. Hot-Shortness (`S`)** | Free sulfur `S > 0.08%` (unroasted pyrite ore or raw bituminous coal contamination) not bound by `Mn`. | Yellow sulfurous wisps in forge; glowing red/orange metal **tears open along edges** like dry clay when hammered! | Severe edge fissures; cannot draw clean bevels until refined/remelted with Mn/limestone flux. |
| **4. Cold-Shortness (`P`)** | High phosphorus `P > 0.12%` (bog ore without lime slagging). | Forges *beautifully* hot! Passes visual inspection, rings bright—until cooled to `293 K`. | Brittle room-temp cleavage; blade/axe snaps cleanly in half during **Edge Chop or Flex Test**. |
| **5. Weld Delamination** | Scale trapped in joint, forgotten flux, heavy first blow splashing joint, or welding `< 1420 K`. | Dark black seam line remains visible along edge; hollow "buzz" or dead thud in **Acoustic Ring Test**. | Seam peels apart during grinding, heat-treat thermal shock, or heavy impact. |
| **6. Decarburization** | Long hot soaks (`> 1250 K`) in Oxidizing Blast Zone 1 without reducing cover. | Heavy flaky black scale peeling off in sheets; **File-Bite Test** bites softly into edge despite proper quench! | Soft `0.1% C` outer skin (`~0.3 mm`) over hard core; edge rolls immediately until soft skin is ground away. |
| **7. Quench Crack / Warp** | Overly aggressive quench (cold water on `1.1% C` edge), uneven flat plunging, or un-normalized coarse grain. | Violent submerged metallic **"PING!"** inside the quench tank; visible lateral banana bow or jagged edge crack. | Total structural loss if cracked; mild warps can be corrected via **temper-clamping** in a vise. |

---

## 7. Heat Treatment (The Soul of Steel)

Forging shapes the outside; heat treatment transforms the crystalline lattice inside.

### 7.1 Grain Size & Normalizing (`3` Descending Heats)
Heavy forging at `1300–1480 K` grows coarse, weak austenite grains (`grainSize` metric increases from `1.0` to `4.5`). Quenching coarse-grained steel produces brittle, glassy martensite prone to snapping.
- **Normalizing Ritual:** Heat the finished forged blade evenly into the upper reducing bed (`~1150 K` bright red-orange), hold `10 s` to equalize, and lay on still warm brick/air to cool to black (`< 700 K`). Repeat twice more at slightly lower peak temperatures (`1100 K`, then `1055 K`).
- **Simulation Effect:** Each descending normalize step halves excess `grainSize` (`4.5 -> 2.2 -> 1.1 -> 0.8`), dramatically raising final impact toughness and preventing quench cracks!

### 7.2 Austenitizing & The Magnet Test (`Ac3` Curve)
To harden steel, ferrite + pearlite must transform into **Austenite** ($\gamma$-Fe) above the carbon-dependent upper critical temperature $A_{c3}(\text{C})$:
- At `0.83% C` (eutectoid): $A_{c3} \approx 1000\text{ K}$ (`727 °C`, cherry red).
- At `0.30% C` (hypoeutectoid): $A_{c3} \approx 1100\text{ K}$ (`827 °C`, bright cherry).
- **Diegetic Magnet Test:** Pure iron/ferrite loses ferromagnetism at the **Curie Point (`1043 K` / `770 °C`)**. Players can pick up a small suspended **lodestone/magnet wand** beside the hearth and touch the glowing blade: when the blade stops pulling the magnet, it has crossed `1043 K`—just one gentle soak away from full austenitization (`1065–1085 K`)!

### 7.3 Quenching & Martensite Formation
When austenite cools rapidly enough to bypass the **Pearlite Nose** (`~820 K` in `0.7–1.4 s` depending on `C%` + `Mn%`), carbon atoms trap in a sheared **BCT Martensite** lattice:

$$\text{Hardness}_{\text{HRC}} \approx 20 + 60 \sqrt{\text{C}_{\%}} \cdot f_{\text{martensite}} \qquad (\text{capped } \sim 66\text{ HRC at } 0.9\%\text{ C})$$

- **Plunge Technique:** Entering the quench tank **point-first or edge-first vertically** while slicing gently lengthwise yields symmetric cooling (`warp < 0.5°`). Slapping the blade flat onto the surface bends it sideways (`warp 3°–12°`).

### 7.4 Clay-Coating (Differential Hardening & *Hamon*)
Players can mix **Refractory Clay Slip** (`clay + fine charcoal powder + washed river sand`) in a wooden bowl and paint custom wave/straight patterns (*suguha*, *gunome*, *choji*) along the blade spine using a bamboo spatula:
- **Thickness Control (`1.5–4.0 mm`):** Thick clay on the spine (`R_clay` insulating factor), bare steel or feather-thin *ashi* streaks at the edge (`1.5–3.0 mm` exposed).
- **Drying:** Hold briefly above warm hearth coals until the wet grey slip turns chalky buff; plunging wet clay into `1100 K` coals pops it off!
- **Quench Result:**
  - **Edge nodes:** Cool at `> 450 K/s` -> **`95–100%` Martensite (`62–65 HRC`)**.
  - **Clay-coated spine nodes:** Cool at `< 70 K/s` -> **`100%` Tough Pearlite/Bainite (`38–44 HRC`)**.
  - **Natural *Sori* Curvature:** Because martensite occupies ~4% more volume than pearlite, the hardening edge expands slightly relative to the soft spine, imparting authentic katana/sabre upward curvature (*sori*)!
  - **Visible *Hamon*:** Grinding and polishing reveals a milky frost transition line (*habuchi*) tracing the exact brush pattern the player painted.

### 7.5 Tempering (Thin-Film Oxide Color Progression)
As-quenched martensite (`64 HRC`) is glass-brittle—dropping it on stone can shatter it. The smith must **polish a bright inspection window** on the scale-darkened blade with sandstone/file, then gently reheat it on a glowing **hot iron temper block**, hot ash bed, or high above dying embers while watching thin-film iron oxide interference colors sweep from spine to edge:

| Oxide Color | Temp (`K` / `°C`) | Resulting Hardness (`0.85% C`) | Toughness & Application |
| :--- | :--- | :--- | :--- |
| **Bright Silver (Untempered)** | `< 450 K` (`< 177 °C`) | `64–66 HRC` | Glass-brittle; unsafe for impact tools. |
| **Pale Straw** | `473 K` (`200 °C`) | `61–63 HRC` | **Razors, gravers, metal-cutting chisels, fine carving knives.** |
| **Golden / Dark Straw** | `493 K` (`220 °C`) | `59–61 HRC` | **Chef/belt knives, wood planes, cold chisels.** |
| **Brown / Bronze** | `513 K` (`240 °C`) | `57–59 HRC` | **Heavy hunting knives, axe bits, shears, drawknives.** |
| **Purple / Plum** | `543–553 K` (`270–280 °C`) | `54–56 HRC` | **Swords, machetes, hot-cuts, heavy punches, hammers (face).** |
| **Peacock / Cornflower Blue** | `573–583 K` (`300–310 °C`) | `48–52 HRC` | **Leaf springs, saw blades, sword spines, tweezers, screwdrivers.** |
| **Grey-Blue (Over-Tempered)** | `> 613 K` (`> 340 °C`) | `< 44 HRC` | Edge too soft for cutting; must re-austenitize & re-quench! |

> **Tempering Lock-In:** Once the cutting edge reaches the target hue (e.g., Golden Straw on a knife, Purple on an axe), the player immediately dips the blade in water to halt further oxide progression—then performs a slow heat on the tang/spine if needed for differential springiness.  
> *(Colorblind Support `FR-SYS-04`: Optional "Color-Assist" mode adds subtle surface shimmer/sheen transitions and clean diegetic ledger-etched thermal cues alongside the oxide hues.)*

---

## 8. Grinding, Polishing, Hafting & Testing

### 8.1 Treadle Wet Grindstone & The Spark Test
After heat treatment, rough hammer marks and black mill scale are ground away on a foot-treadled **wet sandstone wheel**:
- **Water Drip Trough:** Pumping the treadle spins the wheel through a water reservoir. If the trough runs dry, friction spikes local edge temperature above `520 K`—visibly turning the freshly ground bevel **blue** and **burning the temper** (`burntTemper` penalty: hardness drops locally)!
- **Diegetic Spark Test (Unknown Scrap / Ingot Identification):** Touching any ferrous piece to a fast-spinning dry edge emits procedural spark streams governed by `C%` and alloying:
  - **Wrought Iron (`< 0.08% C`):** Long, straight, smooth orange-yellow spear lines with almost zero branching.
  - **Medium Steel (`0.4–0.6% C`):** Shorter brighter yellow-white streams with occasional 2–3 prong forks near the tail.
  - **High-C / Crucible Steel (`0.9–1.3% C`):** Dense, short, blinding white bursts exploding into multi-tiered **carbon "firework" star sprigs** right off the wheel!

### 8.2 Draw-Filing & Natural Whetstones
- **Draw-Filing:** Sliding a self-forged bastard/smooth file perpendicular across the blade flats flattens high spots, establishes crisp bevel plunge lines, and strips any decarburized skin.
- **Natural Whetstones & Strop:** Progressing across coarse river sandstone -> medium Welsh slate (`~1000 grit`) -> oiled fine novaculite/Arkansas stone (`~4000 grit`) -> leather strop charged with fine charcoal/iron-oxide rouge. Sharpness parameter `edgeRadius` drops from `0.45 mm` (as-forged) down to `0.002 mm` (hair-whittling keen), with visible micro-bevel specular sheen!

### 8.3 Hafting, Bolsters & Peened Tangs
A blade or hammer head is incomplete until mounted to seasoned hardwood (ash, oak, hickory):
1. **Wedged Eye Mounting (Axes, Hammers, Mattocks):** Shape tapered ash haft with drawknife/rasp, seat into drifted eye, saw kerf slot in top end, and drive a forged **iron cross-wedge** + oak wedge so the head locks mechanically under centrifugal swing loads.
2. **Tang Burn-In (Knives, Chisels, Files):** Drill starter pilot hole in seasoned grip, wrap wet rag around blade body (protects temper!), heat only the *tang tip* to dull red (`~950 K`), and press firmly into the wood. Charred wood smoke curls upward as the tang carves an exact zero-rattle custom socket!
3. **Brass/Copper Bolsters & Peened Pommels:** Slide a filed brass/copper guard/bolster down to the ricasso shoulders, slip a pommel washer over the protruding tang stub, and tap rhythmically with a **ball-peen hammer** to mushroom the cold-soft tang tip into a permanent mechanical rivet.

### 8.4 Physical Stress Tests & Provenance Recording
Before delivering a Guild commission or hanging a masterwork tool on the wall, the player can physically verify its metallurgy using four zero-HUD diagnostic tests:

1. **File-Bite Test:** Drag the corner of a hardened test file across the cooled edge.
   - *Hard Martensite (`> 58 HRC`):* File skates smoothly with a glassy, high-pitched *"skritch-ring"*.
   - *Soft / Decarburized (`< 48 HRC`):* File grabs and peels shiny steel curls with a gritty *"crunch"*.
2. **Brass Rod Flex Test:** Roll the sharpened edge at `~25°` across a mounted brass rod:
   - *Proper Temper:* Edge deflects smoothly and snaps straight back cleanly.
   - *Too Soft:* Edge stays bent/rolled into a shiny flat crease.
   - *Too Brittle (Untempered / Burnt):* Micro-chips flake out audibly!
3. **Seasoned Oak Chop & Spine Flex:** Strike a dry oak test block or flex blade in a leather-lined bench vise (`15°–30°`). Exposes **cold-shortness (`P`)** or **deep delamination** immediately.
4. **Acoustic Ring Test:** Suspend the blade or bronze bell from a leather cord and tap lightly with a brass mallet.
   - Web Audio modal synthesizer computes fundamental frequency & harmonic decay time $T_{60}$ from geometry, Young's modulus, hardness, and flaw metrics:
   - *Clean, consolidated, crack-free:* Pure sustained ringing shimmer (`T60 > 1.8 s`).
   - *Internal crack or weld delamination:* Abrupt dead *"thud"* or dissonant rattle (`T60 < 0.25 s`).

Every completed piece seals its permanent **Metallurgical Biography** (`oreVein`, `fuelUsed`, `smeltCarbon`, `foldCount`, `peakGrainTemp`, `quenchMedium`, `temperPeakK`, `clayHamonPattern`, `fileScore`, `acousticPitchHz`, `makerMark`)—fulfilling Pillar 5 (*Wabi-Sabi Provenance*) and feeding directly into workshop progression and diagnostic commissions.

---

## 9. Cross-System Integration Summary

| Connected Document | Key Interfaces & Contracts |
| :--- | :--- |
| [00_master_index.md](file:///C:/Users/guina/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/ce39f39c-f3d1-4f4f-90ce-4ed387d237fb/00_master_index.md) | Canonical `20 Hz` solver tick, Kelvin scale, `C_alloy` vector, Wabi-Sabi Provenance contract. |
| [01_prd.md](file:///C:/Users/guina/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/ce39f39c-f3d1-4f4f-90ce-4ed387d237fb/01_prd.md) | `FR-SMT-01` through `FR-SMT-07`, Station Focus Mode, Color-Assist accessibility, Milestone 1 vs. 2 gating. |
| `02_art_and_audio_direction.md` | Blackbody GLSL LUT (`750–1623 K`), thin-film temper shader (`473–613 K`), Damascus etch shader, spark particles, modal anvil/quench audio. |
| `03_mining_and_geology_system.md` | Supplies iron ore grades, sulfur/phosphorus impurity profiles, coal/limestone/clay/quartz-sand feedstocks. |
| `05_workshop_building_and_crafting.md` | Masonry chimney height $H_{\text{flue}}$ -> $Q_{\text{chimney}}$ airflow; hearth-to-anvil distance -> transit cooling; self-forged tongs/hammers/hardies. |
| `07_system_architecture_and_tech_spec.md` | Web Worker `20 Hz` thermal/metallurgy solver, pre-allocated `Float32Array` billet loft buffers, `< 0.15 ms` billet solver budget. |
