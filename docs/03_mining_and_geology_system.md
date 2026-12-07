# 03 — Mining & Geological Simulation: *Ember & Vein*

**Version:** 1.0  
**Status:** System Design Specification  
**Parent Index:** [00_master_index.md](file:///C:/Users/guina/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/ce39f39c-f3d1-4f4f-90ce-4ed387d237fb/00_master_index.md)  
**Product Requirements:** [01_prd.md](file:///C:/Users/guina/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/ce39f39c-f3d1-4f4f-90ce-4ed387d237fb/01_prd.md)

---

## 0. Design Philosophy: *Reading the Mountain*

In *Ember & Vein*, the Highland Drift Mine is not a randomized voxel piñata where holding left-click fills a backpack with abstract "Iron Ore ×12." It is an **anisotropic geological body** governed by sedimentary bedding, hydrothermal fault lines, gravity drainage, rock mechanics, and mineral chemistry.

Every mining system answers directly to the project's five pillars from [00_master_index.md](file:///C:/Users/guina/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/ce39f39c-f3d1-4f4f-90ce-4ed387d237fb/00_master_index.md):
1. **Material Truth:** Rock breaks along natural cleavage planes; quartz dulls soft iron picks; unroasted pyrite makes forged blades tear at red heat (`S > 0.08%`).
2. **Diegetic Reading:** No floating ore outlines, no block health bars, and no oxygen percentage HUD. You read veins with a geology hammer's ring, a pocket compass needle, rust stains on limestone, and the height of your oil lamp's flame.
3. **Spatial Ergonomics:** Every drift you drive is a permanent physical tunnel—you lay wooden rails for ore carts, grade ditches so water runs out the portal, and cut air raises so smoke and blackdamp clear.
4. **Self-Bootstrapped Craft:** Wooden wedges and stone mauls split shallow limestone; dressed limestone builds your forge and burns into quicklime; bloomery iron makes star-drills and steel feathers to split deep magnetite.
5. **Wabi-Sabi Provenance:** Every mined lump retains its **Geological Origin Tag** (Stratum, Vein ID, Raw Composition Vector), which stays legible inside the final sword or tool's Metallurgical Biography.

### Requirement & Milestone Mapping

| Requirement ID (from [01_prd.md](file:///C:/Users/guina/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/ce39f39c-f3d1-4f4f-90ce-4ed387d237fb/01_prd.md)) | System Covered in This Doc | Release Scope |
| :--- | :--- | :--- |
| `FR-MIN-01` | Chunked 3D SDF rock deformation & rigid block calving | **MVP (Tiers 1–3)** |
| `FR-MIN-02` | Modal acoustic hammer sounding & compass/stream prospecting | **MVP** |
| `FR-MIN-03` | Bedding/joint plane visualization, undercutting & feather-and-wedge splitting | **MVP** (Fire-setting & Quicklime in **MVP / M2**) |
| `FR-MIN-04` | Real-time roof-span stability solver & notched timber shoring sets | **MVP** |
| `FR-MIN-05` | 20 Hz airflow network, blackdamp & diegetic oil-lamp flame response | **MVP** (Mechanical fan/ducting in **M2**) |
| `FR-MIN-06` | Jaw-crushing, stream sluicing/jigging & open-yard ore roasting | **MVP** |
| Post-MVP Deep Seams | Copper/Tin hydrothermal veins & Flooded Level 4–5 Archimedes dewatering | **Milestone 2 & 3** |

---

## 1. Geological World Model & Stratigraphy

The playable basin uses the canonical world scale (`1.0 Three.js unit = 1.0 meter`, player eye height `1.68 m`) centered around the **Homestead Creek (`y = 0.0 m`)** and rising northeast into **Blackridge Escarpment (`y = +4 m` to `+45 m` ridge crest)**, which the Highland Drift Mine penetrates laterally via hillside adit portals and downward via inclined winzes.

### 1.1 Vertical & Lateral Stratigraphic Column

Unlike flat Minecraft-style depth layers, the Highland Drift Mine sits on a **folded and faulted sedimentary sequence** tilted at an average regional dip of `12°–18°` toward the southeast, cut by a steep mineralized **Quartz-Magnetite Fault Zone (`72°` dip)** and overlain by alluvial creek deposits.

```mermaid
flowchart TB
    S1["Stratum I: Stream Bog & Alluvial Surface (y = +4m to -2m)\nPeat, Bog Iron (Limonite), Fireclay Beds, Float Pebbles"]
    S2["Stratum II: Caprock Limestone & Sandstone (y = -2m to -14m)\nKarstic Limestone (Flux & Mortar), Cross-Bedded Sandstone, Clay Seams"]
    S3["Stratum III: Hematite & Coal Measures (y = -14m to -32m)\nRed Hematite Lenses, Bituminous/Anthracite Coal, Laminated Shale Roof"]
    S4["Stratum IV: Magnetite, Pyrite & Quartz Fault Zone (y = -32m to -54m)\nDense Magnetite Pods, High-S Pyrite Bands, Hard Quartz Gangue (Mohs 7)"]
    WT["Regional Water Table (y = -52m baseline, +2m storm surge)"]
    S5["Stratum V: Deep Copper, Tin & Chalybite Seams (y = -54m to -80m, Flooded)\nChalcopyrite/Malachite, Cassiterite, Low-S/P Chalybite (Siderite)"]

    S1 -->|"Unconformity / Peat Contact"| S2
    S2 -->|"Adit 1 & Quarry Bluff"| S3
    S3 -->|"Adit 2 & Inclined Winze"| S4
    S4 --- WT
    WT -->|"Requires Archimedes Pump & Drainage"| S5
```

#### Stratum Breakdown & Gameplay Role

1. **Stratum I — Stream Bog & Alluvial Surface (`y = +4 m` to `-2 m`)**
   - **Lithology:** Waterlogged peat, sandy creek gravel, grey-white **plastic Fireclay**, and nodular **Bog Iron (Limonite / Goethite)** precipitated along iron-rich spring margins.
   - **Gameplay Role:** Zero-tool-tier entry point. Diggable with a wooden spade or simple iron mattock. Bog iron melts easily at low bloomery temperatures because entrapped phosphorus lowers the liquidus, teaching players early smelting—while its high `P` (`0.35–0.70%`) produces cold-brittle iron unsuitable for thin springs or fine blades. Fireclay dug from creek cutbanks builds the first bloomery walls, tuyeres, and crucibles.

2. **Stratum II — Limestone & Cross-Bedded Sandstone Overburden (`y = -2 m` to `-14 m`)**
   - **Lithology:** Thick-bedded fossiliferous grey **Limestone**, yellow-buff **Sandstone**, and thin marl partings. Contains small karst dissolution pockets (air cavities and clay-filled vugs).
   - **Gameplay Role:** Accessed right behind the ruined smithy via the **Quarry Face** and **Adit Portal 1**. Limestone split cleanly along its horizontal bedding yields **Dressed Ashlar Blocks** for masonry hearths/chimneys (`05_workshop_building_and_crafting.md`), raw **Smelting Flux**, and kiln-burned **Quicklime ($\text{CaO}$)** for mortar and rock-expansion splitting. Sandstone yields sharp quartz grit and early **Grindstone Blanks**.

3. **Stratum III — Hematite & Coal Measures (`y = -14 m` to `-32 m`)**
   - **Lithology:** Cyclic beds of dark friable **Shale**, shiny **Bituminous & Anthracite Coal** seams (`0.6–1.4 m` thick), and lenticular **Red / Specular Hematite** ore bodies bounded by iron-stained sandstone.
   - **Gameplay Role:** Accessed via **Adit Portal 2** and timbered cross-cuts. Coal supplies high-calorific forge fuel (requiring coking to drive off sulfur before direct steel forging!). Hematite delivers clean `Fe2O3` ore (`P <= 0.08%`) capable of forging reliable wrought iron and blister steel. **Primary Hazard:** Laminated shale ceilings delaminate rapidly when spans exceed `2.4 m`, making timber shoring mandatory.

4. **Stratum IV — Magnetite, Pyrite & Quartz Fault Zone (`y = -32 m` to `-54 m`)**
   - **Lithology:** Steep hydrothermal fracture zone cutting across the sedimentary strata. Dense black crystalline **Magnetite** pods intergrown with brassy **Pyrite ($\text{FeS}_2$)** and massive milky **Quartz** vein walls (`Mohs 7.0`).
   - **Gameplay Role:** High-grade iron territory (`65–72% Fe` after dressing) needed for heavy tool steel and crucible melts. Cannot be brute-forced with hand picks: quartz veins bounce iron tools harmlessly, forcing players to read fault gouge soft-seams, split magnetite along octahedral parting with steel feathers & wedges, or apply **fire-setting / quicklime splitting**. Pyrite contamination punishes careless sorting with severe **hot-shortness** unless carefully cobbed and open-yard roasted.

5. **Stratum V — Deep Copper, Tin & Chalybite Seams (`y = -54 m` to `-80 m`, Post-MVP Milestones 2–3)**
   - **Lithology:** Deep vein network beneath the `-52 m` regional water table. Hosted in dense greywacke/slate: green-stained **Malachite & Chalcopyrite ($\text{CuFeS}_2$)**, heavy brown **Cassiterite ($\text{SnO}_2$)** veinlets, and cream-buff **Chalybite / Siderite ($\text{FeCO}_3$)** carbonate iron seams enriched with trace **Manganese (`Mn`)**.
   - **Gameplay Role:** Unlocks **Bronze & Brass casting** (`Cu + Sn / Zn`) and **Masterwork Steel**—chalybite carries near-zero sulfur and phosphorus plus natural `Mn`, making it the finest steelmaking iron in the valley once roasted and smelted, gated behind **water pumping** and **forced ventilation**.

---

### 1.2 Bedding Planes, Dip Angles & Natural Joint/Cleavage Geometry

Every rock volume in the SDF terrain grid samples a continuous **Geological Orientation Field** $\mathbf{G}(\mathbf{x})$ evaluated at `0.5 m` spatial resolution:

$$\mathbf{G}(\mathbf{x}) = \big\{ \text{stratumId},\ \vec{n}_b(\mathbf{x}),\ \vec{n}_{j1}(\mathbf{x}),\ \vec{n}_{j2}(\mathbf{x}),\ \lambda_j(\mathbf{x}),\ \rho_{\text{frac}}(\mathbf{x}) \big\}$$

Where:
- **Bedding Normal $\vec{n}_b$:** Determined by local **Strike** ($\phi$) and **Dip** ($\delta \in [0^\circ, 45^\circ]$ in sedimentary strata; $[65^\circ, 85^\circ]$ in the Fault Zone):
  $$\vec{n}_b = \big(\sin\delta \cos\phi,\ \cos\delta,\ \sin\delta \sin\phi\big)$$
- **Primary & Secondary Joint Normals ($\vec{n}_{j1}, \vec{n}_{j2}$):** Orthogonal or conjugate fracture planes spaced at $\lambda_j \in [0.25\text{ m}, 1.4\text{ m}]$.
- **Fracture Density $\rho_{\text{frac}} \in [0, 1]$:** Increases near faults and blasts/fire-setting; governs both ease of picking and roof collapse risk.

#### Visual & Tactile Legibility (Zero-HUD Geology)
Players must be able to *see* rock structure without a scanner overlay:
1. **Shader Triplanar Bedding Striations:** Custom world-space rock GLSL shader projects sedimentary bands along $\mathbf{x} \cdot \vec{n}_b$, visibly tilting strata down-dip across tunnel walls.
2. **Ink-Crease Joint & Cleavage Lines:** Active joint planes ($\mathbf{x} \cdot \vec{n}_{j1} \equiv 0 \pmod{\lambda_j}$) render with subtle dark ambient-occlusion creases and micro-stepped normal offsets—showing players *exactly* where to line up star-drill holes and wedges.
3. **Gossan & Mineral Halos:** Iron-bearing ore pods bleed downward-sloping rust/ochre staining along $\vec{n}_b$ and vertical drip joints for `0.8–1.5 m` around concealed pockets, rewarding observant miners who notice rusty seepage in a pale limestone wall.
4. **Directional Resistance Tensor $R(\hat{d})$:** When a pick or wedge applies force along direction $\hat{d}$, effective rock resistance is:
   $$R(\hat{d}) = R_{\text{matrix}} \cdot \left(1 - 0.55 \max\big(|\hat{d} \cdot \vec{n}_b|^2,\ |\hat{d} \cdot \vec{n}_{j1}|^2,\ |\hat{d} \cdot \vec{n}_{j2}|^2\big)\right)$$
   Wedging or prying *across* a joint plane splits effortlessly; bashing *straight into* an unjointed face perpendicular to thick beds rebounds with sparks and heavy tool wear.

---

## 2. Acoustic Rock Sounding & Surface Prospecting

Before spending sweat or timber driving a drift, the player prospects both the valley surface and underground headings using physical observation and sound.

### 2.1 Surface Prospecting Tools & Cues

| Prospecting Method | Physical Mechanism | Observable Player Cue | Gameplay Payoff |
| :--- | :--- | :--- | :--- |
| **Stream Float Tracing** | Eroded ore boulders ("float") wash downstream from outcropping veins; tumbling rounds sharp corners over distance. | Angularity & rust streak density of creek pebbles increases as you walk upstream; disappears abruptly above the mother vein! | Pinpoints where Stratum III hematite or Stratum IV/V veins cross the creek valley. |
| **Bog-Iron Ochre & Clay Probing** | Anoxic groundwater rich in dissolved $\text{Fe}^{2+}$ oxidizes on contact with air at bog seeps. | Bright orange-ochre flocculent mounds along slow marsh eddies; steel probe rod crunches against hardpan bog-iron pans `0.3–0.6 m` under peat. | Locates rich limonite beds and clean grey fireclay banks without digging blind trenches. |
| **Brass Compass Deflection** | High magnetic susceptibility ($\chi_m$) of magnetite distorts the local geomagnetic horizontal vector $\vec{B}_0$. | Pocket compass needle swings sluggishly, dips downward, or spins off North when held near a concealed magnetite lens (`< 4.5 m`). | Lets players trace hidden Stratum IV magnetite pods behind barren fault wall rock! |

#### Magnetic Anomaly Formula
The needle heading $\theta_{\text{compass}}$ blends Earth's horizontal field $\vec{B}_0$ (`48 µT` North) with nearby magnetite SDF cells $i$:

$$\vec{B}_{\text{total}}(\mathbf{p}) = \vec{B}_0 + \sum_{i} \frac{\mu_0 \, M_{\text{mag}, i} \, V_i}{4\pi \, r_i^3} \left( 3(\hat{m}_i \cdot \hat{r}_i)\hat{r}_i - \hat{m}_i \right) + \vec{\eta}_{\text{hand}}(t)$$

Within `1.5–4.0 m` of a major magnetite pod (`> 200 kg` equivalent), deflection reaches `15°–75°`, visually shivering as the player sweeps the compass across the rock face.

---

### 2.2 Acoustic Sounding with the Geology Hammer

Tapping any stone face with the **Geology Hammer** (quick tap `LMB`, distinct from a full breaking swing) fires a forward acoustic probe hemisphere ($R_{\text{probe}} = 1.8\text{ m}$, weighted by cone cosine $\cos^2\theta$) into the SDF geology grid.

The solver inspects three hidden physical properties behind the impact point:
1. **Average Acoustic Impedance** $Z_{\text{eff}} = \sum w_i (\rho_i c_i)$ (detects ultra-dense ore vs. normal limestone vs. air/water voids).
2. **Void / Cavity Fraction** $V_{\text{cavity}}$ within `0.2–1.8 m` behind the skin.
3. **Detached Slab Thickness & Air Gap** $d_{\text{gap}}$ (`2–35 mm` open bed separation immediately behind a roof or rib slab).

These parameters drive **Web Audio procedural modal + noise synthesis** (`02_art_and_audio_direction.md`), producing four unmistakable physical signatures:

| Acoustic Signature | Underlying Geological State | Fundamental Pitch $f_0$ | Decay $\tau_{60}$ | Secondary Audio & Visual Cue | Recommended Action |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **1. Crisp Barren Ring** | Tight, intact country rock (limestone/sandstone/quartz) | `620 – 920 Hz` | `0.16 – 0.24 s` | Clean tonal chime; sharp small spark on quartz. | No hidden ore nearby; safe solid roof/rib. |
| **2. Dense Ore Thud** | High-density ore pocket within `0.15–1.5 m` (Magnetite, Hematite, Cassiterite) | `175 – 310 Hz` | `0.07 – 0.11 s` | Heavy, deadened, low woody-iron "chunk"; hammer rebounds firmly. | **Drill & wedge here!** Vein lies directly behind the skin. |
| **3. Hollow Drum Boom** | Open karst cavity, old drift, or water-filled pocket behind wall (`0.2–1.5 m`) | `90 – 165 Hz` | `0.35 – 0.55 s` | Resonant barrel-like boom; water pockets add a low `300 Hz` wet cutoff & dampen overtones. | **Caution!** Drill a tiny pilot weep-hole first before breaching (prevents sudden flood!). |
| **4. "Drummy" Loose Rattle** | **Detached ceiling/wall slab** separated along a bedding crack (`FS <= 1.25`) | `120 – 210 Hz` (dull flat thump) | `0.06 – 0.10 s` | **Broadband gravel rattle (`1.5–4.0 kHz`)** + falling dust puff + dull dead rebound. | **HAZARD!** Immediately either pry the loose slab down safely with a scaling bar OR install a timber prop! |

#### Acoustic Decay & Pitch Model
For a local rock cell cluster, modal frequency and damping scale cleanly with effective stiffness $E_{\text{eff}}$, mass density $\rho_{\text{eff}}$, and detachment gap $d_{\text{gap}}$:

$$f_0 = f_{\text{base}} \sqrt{\frac{E_{\text{eff}}}{\rho_{\text{eff}}}} \cdot \left(1 - 0.52 \, V_{\text{cavity}}\right) \cdot \left(1 - 0.65 \cdot \mathbb{1}_{d_{\text{gap}} > 0}\right)$$

$$\zeta_{\text{damp}} = \zeta_0 + 0.35 \cdot \rho_{\text{frac}} + 0.45 \cdot \mathbb{1}_{\text{ore}} - 0.18 \cdot V_{\text{air}}$$

Because `Magnetite` (`5,150 kg/m³`) is nearly double the density of `Limestone` (`2,600 kg/m³`), $f_0$ drops naturally by ~30% and $\zeta_{\text{damp}}$ rises—meaning players learn real mineral acoustics intuitively within 5 minutes.

---

## 3. Extraction Mechanics (No Click-Bar Mining)

*Ember & Vein* replaces generic "hold button until block disappears" mining with **three historically grounded physical extraction methods**. Choosing the wrong method wastes stamina, ruins tool edges, and crushes ore into unusable gangue dust.

```mermaid
flowchart TD
    Face["Inspect & Sound Rock Face"] --> Q1{"What is the host rock & jointing?"}
    Q1 -->|"Soft matrix, coal, clay, or fault gouge around nodules"| M1["1. Manual Picking & Undercutting\nPick soft gouge until support ratio < 25%\nClean intact ore nodules pop free"]
    Q1 -->|"Jointed / bedded rock (Limestone, Hematite, Magnetite)\nMohs 3 to 6.5"| M2["2. Feather-and-Wedge Splitting\nStar-drill pilot holes along joint line\nInsert steel feathers + wedges -> tap sequentially"]
    Q1 -->|"Massive unjointed hard rock (Quartz, Granite)\nMohs >= 6.5"| M3{"Ventilation draft available?"}
    M3 -->|"Yes (Good Airway)"| M3a["3a. Thermal Fire-Setting\nStack cordwood against face -> heat > 750 K\nOptional cold water douse -> spall & pry"]
    M3 -->|"No (Blind Heading / Smoke Hazard)"| M3b["3b. Quicklime Expansion Splitting\nDrill wet holes -> pack CaO + water + wood plug\nSilent 35 MPa expansion cracks face in ~75s"]
```

---

### 3.1 Manual Picking & Undercutting (Holing)

Designed for **Stratum I** bog/clay, **Stratum III** coal seams & friable shale, and **Stratum IV** soft clay fault gouge enveloping hard ore pods.

- **Tool Behavior & Mohs Gate:** Every digging tool has an effective cutting edge hardness $H_{\text{tool}}$ (Wrought Iron $\approx 4.5$, Case-Hardened Iron $\approx 5.5$, Tempered Carbon Steel $\approx 6.5$).
  $$\Delta V_{\text{chip}} = \begin{cases} k_p \cdot E_{\text{swing}} \cdot (1 / R(\hat{d})) \cdot (H_{\text{tool}} - H_{\text{rock}} + 1.2) & \text{if } H_{\text{tool}} \ge H_{\text{rock}} - 0.8 \\ 0 \text{ (Rebound + Spark + Edge Blunting)} & \text{otherwise} \end{cases}$$
  Striking `Mohs 7.0` quartz with a `Mohs 5.0` iron pick produces zero excavation, bright orange sparks, sharp wrist-jarring camera kick, and rapid edge rounding.
- **Undercutting ("Holing") Physics:** Rather than smashing brittle coal or hard hematite nodules straight-on (which shatters `40%` into low-yield dust fines), the player picks out the soft clay/shale seam *underneath or around* the ore body.
  - Each ore pod or coal block tracks its connected SDF contact surface ratio $S_{\text{conn}} = A_{\text{attached}} / A_{\text{total}}$.
  - Once $S_{\text{conn}} < 0.25$ (or gravity torque exceeds shear strength of remaining neck), the entire intact block **calves off** into a physical Rapier3D chunk with **100% intact yield**!

---

### 3.2 Feather-and-Wedge Splitting

The signature artisanal mining loop for **Limestone Ashlar Blocks**, **Sandstone**, **Hematite lenses**, and **Magnetite pods**.

#### Step-by-Step Tactile Sequence
1. **Read & Mark the Cleavage Line:** Align along a visible natural bedding plane or joint crease ($\vec{n}_b$ or $\vec{n}_{j1}$). Splitting *on-plane* yields clean flat blocks; splitting *off-plane* increases required wedge force by `2.2x` and fractures the block jaggedly.
2. **Drill Pilot Holes (Star-Drill + Sledgehammer):**
   - Equip **Star-Drill** in off-hand and **4 lb Single-Jack Sledge** in main hand (or swap hands).
   - Strike the drill butt while twisting the drill `30°–45°` (`Q`/`E` or automatic rhythm prompt on release) between blows to clear triangular flutes.
   - *Rhythm depth:* Failing to rotate causes the bit to bind ("rifling"), requiring a wrench twist to free; pouring a splash from a water flask flushes rock dust into slurry and boosts drill speed `+35%` while keeping the bit cool.
   - Drill `2 to 4` holes (`120–180 mm` deep, spaced `0.25–0.40 m` apart) along the cleavage seam.
3. **Set Feathers & Wedges:**
   - Insert two half-round steel **Feathers** (concave outer shims that grip the hole walls) and one tapered steel **Wedge** into each hole. (Early MVP before iron wedges can use **seasoned dry Oak/Ash wedges** soaked in water to swell, at lower splitting force!)
4. **Sequential Tensioning ("Singing the Line"):**
   - Tap each wedge down the row in sequence (`W1 -> W2 -> W3 -> W1 -> W2 -> W3`), driving tensile stress $\sigma_{\text{line}}$ uniformly along the plane.
   - **Diegetic Audio Pitch Rise:** As tension builds toward rock tensile strength ($\sigma_t \approx 3\text{–}12\text{ MPa}$), each hammer tap on the wedge rises perceptibly in pitch—from a dull *tink* to a tight, crystalline *ping!*
   - Striking one wedge exclusively without balancing the line jams/bends the wedge and splits only a corner ear off the stone.
   - When $\sum F_{\text{wedge}} \cdot \eta_{\text{plane}} \ge \sigma_t \cdot A_{\text{split}}$, a resonant subterranean *CRACK* echoes through the drift, a glowing dust puff traces the seam, and a massive clean polygonal slab (`40–180 kg`) slides free!

#### Feather-and-Wedge Yield & Workshop Synergy
- **Ore Yield:** `2.5x–3.0x` recoverable ore mass per unit volume compared to blind smashing, with minimal gangue contamination.
- **Masonry Bonus:** Splitting Stratum II Limestone along bedding planes produces **Dressed Limestone Blocks** (`0.40 × 0.25 × 0.20 m`) ready to carry out in the ore cart and lay directly into your workshop forge base, chimney flue, and quenching cistern!

---

### 3.3 Thermal Fire-Setting & Quicklime Expansion (Hard Rock Breakthrough)

When players hit **Stratum IV massive quartz veins** (`Mohs 7.0`) or dense unjointed granite dykes where steel star-drills dull in 3 hits:

#### Method A: Thermal Fire-Setting
1. **Stack Cordwood:** Pile `8–12` dry hardwood/split-pine logs flush against the rock face (`~1.2 m` wide × `1.0 m` high).
2. **Ignite & Soak Heat:** Light with tinder/lamp. Radiative & convective heat drives rock skin temperature $\Delta T$ upward over `45–90 seconds` of real time.
3. **Thermal Spalling Formula:** Differential thermal expansion stresses the outer `0.15–0.28 m` quartz rind:
   $$\sigma_{\text{thermal}} = \frac{E_{\text{rock}} \cdot \alpha_{\text{thermal}} \cdot \Delta T}{1 - \nu}$$
   When $\Delta T > 450\text{ K}$ (Quartz has high $\alpha_{\text{thermal}} \approx 1.2 \times 10^{-5}\text{ K}^{-1}$ and undergoes an $\alpha\text{-}\beta$ crystal inversion spike at `846 K`!), internal tension exceeds quartz tensile strength ($\sim 8\text{ MPa}$).
4. **Water Quench (Optional Accelerator) & Scaling:** Throwing buckets of cold water onto the glowing-hot face induces rapid brittle crazing (*pop-pop-crack!*), dropping rock hardness locally from `Mohs 7.0` to friable fractured rubble (`R_effective = 0.22 * R_matrix`) easily cleared with a crowbar/pick.
5. **Atmospheric Trade-Off:** Fire-setting consumes oxygen aggressively (`-0.8 mol O2/s`) and fills blind headings with thick woodsmoke and $\text{CO}_2$. Players **must** establish return ventilation or retreat to the portal while the fire burns!

#### Method B: Quicklime ($\text{CaO}$) Expansion Splitting
1. Burn Stratum II Limestone in the workshop lime-kiln (`> 1173 K`) to produce caustic **Quicklime ($\text{CaO}$)**.
2. Drill shallow starter holes (`80–120 mm`), pack tightly with crushed quicklime, pour in water, and hammer tapered wooden plugs into the mouths of the holes.
3. Exothermic hydration ($\text{CaO} + \text{H}_2\text{O} \rightarrow \text{Ca(OH)}_2 + 63.7\text{ kJ/mol}$) expands solid molar volume by `+98%`, steadily generating `30–40 MPa` internal pressure over `60–90 seconds`.
4. **Result:** Clean, **smoke-free, spark-free** cracking in dead-end headings where fire-setting would suffocate the miner.

---

## 4. Structural Stability, Shoring & Mine Hazards

Mining deeper is governed by real engineering limits. The mountain resists unsupported voids.

### 4.1 Roof-Span Load Mechanics & Collapse Cascade

Whenever an excavation event updates the SDF chunk (picking, calving a block, or fire-setting spall), the **Structural Solver** (running asynchronously in a Web Worker) evaluates the local roof mesh around the edit:

1. **Effective Span $W_{\text{eff}}$:** Maximum inscribed unsupported span diameter across the tunnel ceiling between intact rock pillars or active timber caps.
2. **Stability Factor $FS$:**
   $$FS = \frac{Q_{\text{stratum}} \cdot t_{\text{roof}}^2}{\gamma_{\text{depth}} \cdot W_{\text{eff}}^2 \cdot \big(1 + 1.4 \, \rho_{\text{frac}}\big) \cdot \big(1 + 0.35 \, w_{\text{wet}}\big)} + S_{\text{timber}}$$
   Where:
   - $Q_{\text{stratum}}$: Beam strength factor (`1.0` Sandstone, `0.85` Limestone, `0.38` Laminated Shale, `0.30` Fault Breccia).
   - $\gamma_{\text{depth}}$: Overburden stress multiplier (`1.0 + 0.025 * depth_meters`).
   - $w_{\text{wet}} \in [0, 1]$: Water saturation factor (wet clay/shale loses cohesion).
   - $S_{\text{timber}}$: Normalized upward reaction force transferred by nearby notched timber sets within `1.5 m` load-cone radius.

#### Diegetic Collapse Warning Cascade (Never Arbitrary Instant Death)

| Stability Factor $FS$ | Structural State | Visual & Acoustic Cues (Diegetic) | Gameplay Consequence |
| :--- | :--- | :--- | :--- |
| **$FS > 1.50$** | **Sound Roof** | Crisp ring on geology hammer; clean dry ceiling. | Safe to work and widen chamber. |
| **$1.20 < FS \le 1.50$** | **Working Roof (Early Stress)** | Faint grit/pebble trickle every `15–30s`; acoustic tap turns dull/drummy; hairline crack decal appears. | Warning to narrow heading or set timber within the next few meters. |
| **$1.00 < FS \le 1.20$** | **Critical Imminent Failure** | Steady dust streams; nearby props groan and pop like pistol shots; timber wedges visibly bite deeper into caps. | **Immediate action required:** Drive an emergency prop or evacuate span! |
| **$FS \le 1.00$** | **Localized Roof Fall** | `1.5s` loud tearing *CRACK* prelude (gives alert player time to dive back!) -> `0.5–3.0 m³` fractured Rapier3D slabs collapse onto drift floor. | Blocks tunnel & crushes unshielded ore carts; requires setting forepole timbers and mucking out rubble. Direct hit deals severe injury/blackout (never cheap wipe unless trapped under full collapse without recovery). |

---

### 4.2 Timber Shoring (Notched Post-and-Cap Sets)

Players fell highland trees, buck logs to length (`1.8–2.6 m`), and construct **Three-Piece or Four-Piece Timber Sets** directly inside the drift:

1. **Measure & Cut:** Measure drift clearance; saw **2 Posts (Legs)**, **1 Cap Beam**, and optional **Sill Beam** (required on soft clay/bog floors so posts don't sink into mud!).
2. **Cut Joggle / Birdsmouth Notches:** Using saw & wood chisel, cut stepped shoulder notches (`25–40 mm` deep) into the ends of the cap beam. Why? Lateral hillside/shale squeeze pushes posts *inward*; a flat un-notched cap simply lets the posts kick out and collapse, whereas a joggle notch locks the post against inward shear!
3. **Erect & Wedge Taut:** Place footblocks -> stand posts -> lift cap beam onto shoulders -> lay overhead **lagging poles/planks** above the cap to catch loose shale -> drive **opposing hardwood wedges** between cap/lagging and the rock ceiling until the wood rings taut.

#### Timber Species Engineering Specs

| Timber Species | Bending/Compressive Strength | Wet Drift Rot Half-Life | Acoustic Warning Character (*Miners' Lore*) | Optimal Use |
| :--- | :---: | :---: | :--- | :--- |
| **Highland Spruce / Pine** | `1.0x` (Baseline, supports up to `3.2 m` span in Shale) | `~6` in-game days in wet seepage | **Best "Talking Timber"** — bends visibly, sheds bark, and groans/creaks loudly `30–60s` before failure. | Dry Stratum II–III production drifts; ideal early-warning shoring! |
| **Sweet Chestnut** | `1.35x` | `~18` in-game days (high natural tannins) | Moderate warning pops; splits lengthwise before buckling. | Damp cross-cuts, drainage adits, and ore-chute framing. |
| **White Oak** | `1.85x` | `~30+` in-game days (near-permanent in wet sumps) | **Silent / Sudden Failure** — stiff until extreme overload, then snaps sharply with minimal warning! | Deep Stratum IV–V main haulageways, heavy shaft stations, and folding **shoring wedges**. |

---

### 4.3 Ventilation & Mine Atmosphere (Blackdamp & Smoke)

Running at the `20 Hz` fixed deterministic step alongside thermal physics, the mine's tunnel graph acts as a **1D Resistance-Network Airflow Solver** (analogous to real mine ventilation networks):

$$\Delta P_{\text{node}} = R_{\text{segment}} \cdot Q_{\text{air}} \cdot |Q_{\text{air}}| \qquad \text{with } R_{\text{segment}} \propto \frac{L}{A^{2.5}}$$

- **Natural Draft Driving Head:** Driven by elevation difference $\Delta h$ between portals/raises and geothermal/fire temperature delta $\Delta T$:
  $$\Delta P_{\text{stack}} = \rho_{\text{air}} \, g \, \Delta h \, \frac{T_{\text{mine}} - T_{\text{outside}}}{T_{\text{outside}}}$$
- **Dead-End Stagnation:** Any blind heading extending `> 10–12 m` past the last open airflow loop receives near-zero convective exchange ($Q_{\text{air}} \approx 0$), relying solely on slow molecular diffusion.
- **Oxygen Depletion & Contaminant Sources:** Player breathing (`-0.015%/min` local), oil lamp combustion, coal seam outgassing (**Blackdamp / Chokedamp** $\text{CO}_2/\text{N}_2$ pooling along the floor!), rotting spruce timber, and **Fire-Setting** (`-O2` + dense $\text{CO}$/smoke).

#### Diegetic Oil Miner's Lamp Cue (`FR-MIN-05`)

| Local $O_2$ / Gas State | Oil Lamp Flame Behavior (Visual + Audio) | Player Physiological & Camera Cues |
| :--- | :--- | :--- |
| **$O_2 \ge 19.5\%$ (Fresh)** | Tall, steady golden-amber teardrop flame; warm `4.5 m` light radius. | Normal breathing; crisp footsteps and echoes. |
| **$17.5\% \le O_2 < 19.5\%$ (Stale)** | Flame shrinks `25%`, flickers nervously, orange-sooty tip. | Subtle deeper breathing cadence; faint ear pressure muffling. |
| **$15.5\% \le O_2 < 17.5\%$ (Blackdamp)** | Flame pulls away from wick into a tiny trembling blue-orange bead; `1.8 m` dim radius. | Labored panting; vignette subtly desaturates edges; slow stamina drain. |
| **$O_2 < 14.8\%$ (Suffocation)** | **Lamp gutters out completely!** Pitch darkness except distant ember/glow or flint spark. | `25-second` hypoxia grace window to crawl/follow rails toward fresh air before passing out at portal. |
| **Firedamp ($\text{CH}_4$) Pocket (Coal)** | Tall pale-blue *"fire-cap"* halo dances *above* the flame tip! | **Critical Warning:** Do NOT fire-set or strike iron sparks until vented! |

#### Engineering Solutions to Clear Bad Air
1. **Cut a Ventilation Raise / Parallel Air-Drift:** Drive a small `1.2 × 1.2 m` raise up to a hillside surface shaft or connect two drifts in a loop; instant natural stack draft sweeps the face clean!
2. **Canvas Brattice Cloth Partition:** Hang tarred linen/canvas curtains down the middle of a single wide drift to divide it into an **intake lane** (fresh air in) and **return lane** (foul air out).
3. **Wooden Air Ducting + Hand-Crank Centrifugal Fan (M2):** Carpenter square wooden box-pipes (`0.25 × 0.25 m`) along the upper rib corner connected to a forged-blade wooden blower fan at the portal or cross-cut.

---

### 4.4 Water Seepage & Drainage Engineering

Below `y = -25 m`, perched fault aquifers weep into drifts; below **`y = -52 m`**, the entire Stratum V sits beneath the regional water table (and seasonal rainstorms surge the table by `+1.5 to +2.5 m`).

- **Flooded Drift Consequences:**
  - Knee-deep water slows walking speed (`0.65x`), blocks ore-cart wheels above `0.25 m` depth, rusts dropped iron tools, extinguishes low fires/lamps if dropped, and turns floor clay into treacherous mud that destabilizes un-silled timber posts.
- **Gravity Drainage Ditches:** Adit portals are graded subtly upward (`1:100`, i.e., `1 cm` rise per `1 m` inward) — players cut a `0.25 m` trench along one wall to let upper seepage flow cleanly out to Homestead Creek by gravity.
- **Sump & Archimedes Screw Pump (Milestone 3):** At deep winzes below portal grade, players excavate a rock **Sump Basin**, craft a wooden-helix **Archimedes Screw Pump** (sealed with pine pitch and iron gudgeon bearings forged at the anvil), and drive it either manually via crank or via **waterwheel rod-engine / flat-belt linkage** to lift deep water up to the main drainage adit—unlocking Stratum V Copper, Tin, and Chalybite!

---

## 5. Ore Dressing & Pre-Smelt Chemistry Pipeline

Mining raw ore is only half the extraction job. Throwing unwashed, unroasted mine-run rock straight into a bloomery produces **cold slag soup, choked tuyeres, and brittle tearing iron**.

### 5.1 Why Raw Ore Fails in the Furnace
Every mineral chunk carries its live composition vector `{ Fe, C, Cu, Sn, Zn, Mn, P, S, Slag }` plus **Physical State Tags** (`moisturePct`, `particleSizeMm`, `clayCoating`, `porosity`).
- **Silicate Gangue (`SiO2` / Quartz):** Excess gangue above the iron-silicate fayalite balance ($\text{2FeO}\cdot\text{SiO}_2$) consumes valuable `FeO` just to liquefy slag, slashing bloom yield!
- **Clay & Moisture:** Wet clay blankets charcoal, steals latent heat (`2,260 kJ/kg` to boil water), and sinters into impermeable clinker crusts.
- **Sulfur (`S`):** In iron/steel, `S > 0.08%` forms low-melting iron sulfide ($\text{FeS}$) films at grain boundaries -> **Hot-Shortness** (splits open when hammered at orange-yellow heat!).
- **Phosphorus (`P`):** Cannot be removed by roasting (must be managed via ore selection or basic limestone fluxing during fining); `P > 0.25%` causes **Cold-Shortness** (snaps brittlely at room temperature).

### 5.2 Three-Stage Ore Dressing Pipeline

```mermaid
flowchart LR
    Raw["Raw Mine-Run Ore\nLarge chunks + Gangue + Clay\nHigh Moisture & Sulfur (S)"] -->|"1. Cobbing & Jaw-Crushing\nSort waste rock, crush to 8-20 mm"| Crushed["Crushed Ore & Fines\nLiberated mineral grains\nUniform surface area"]
    Crushed -->|"2. Stream Sluicing / Jigging\nWash clay, gravity-separate\nby density (rho_ore vs rho_gangue)"| Conc["Washed Ore Concentrate\nSlag/Gangue -50% to -75%\nClay & Dust removed"]
    Conc -->|"3. Open-Yard Ore Roasting\nWood-stacked stall at 750-1050 K\nOxidizing roast (SO2 + H2O + CO2 off)"| Dressed["Dressed Charge Ready for Smelt\nS reduced 60-85%\nPorous Oxide, Zero Moisture"]
```

#### Stage 1: Hand Sorting (Cobbing) & Jaw-Crushing
- **Cobbing:** On the yard sorting table, strike large vein blocks with a flat-faced **Cobbing Hammer** to knock away barren white quartz or limestone rind before crushing.
- **Hand Jaw-Crusher / Mortar Stamp:** Feed cobbed ore into a levered iron-jaw crusher (or heavy iron-shod wooden stamp mortar) to size lumps down to **`8–20 mm`** ("walnut-to-pea grade").
  - *Too coarse (`> 35 mm`):* Reduction gas penetrates slowly; center stays unreduced core.
  - *Too fine (`< 2 mm` dust):* Suffocates bloomery bellows airflow unless sintered/briquetted with clay!

#### Stage 2: Stream Sluicing & Hydraulic Jigging
- Dump crushed ore into the **Riffled Creek Sluice Trough** or a hand-bobbed **Mesh Jigging Sieve** submerged in a water barrel.
- Gravity separation follows the **Concentration Criterion ($CC$)** in water ($\rho_w = 1.0\text{ g/cm}^3$):
  $$CC = \frac{\rho_{\text{ore}} - \rho_w}{\rho_{\text{gangue}} - \rho_w}$$
  Since Quartz/Limestone gangue has $\rho_{\text{gangue}} \approx 2.65\text{ g/cm}^3$ while Magnetite/Hematite sit at `5.15–5.26` ($CC \approx 2.52$) and Cassiterite sits at `6.95` ($CC \approx 3.61$):
  - Washing away clay & mud drops `Slag` proxy by **`50%–75%`**.
  - Over-aggressive creek sluice flow washes away fine ore particles too (reducing total mass recovery); steady rhythmic jigging recovers `90%+` heavy concentrate cleanly!

#### Stage 3: Open-Yard Ore Roasting (Calcining)
- Build a three-sided stone **Roasting Stall** outdoors (downwind of the workshop!).
- Layer split cordwood/brush on the bottom, spread crushed washed ore (`100–250 kg` batch) `0.25 m` deep on top, add a thin cap of charcoal breeze, and ignite.
- **Thermal Roast Window (`750 K – 1050 K`):**
  1. **Dehydration (`373–650 K`):** Bog iron limonite loses chemically bound water, transforming from yellow-brown ochre into brick-red porous hematite:
     $$2\,\text{FeO(OH)} \xrightarrow{\Delta} \text{Fe}_2\text{O}_3 + \text{H}_2\text{O}\uparrow$$
  2. **Calcination (`720–880 K`):** Chalybite/Siderite drives off $\text{CO}_2$, leaving a sponge-textured iron oxide that reduces `3x` faster in the bloomery:
     $$\text{FeCO}_3 \xrightarrow{\Delta} \text{FeO} + \text{CO}_2\uparrow$$
  3. **Desulfurization (`780–1020 K`):** Pyrite traces and chalcopyrite oxidize in open air, venting sharp blue-yellow **$\text{SO}_2$ plumes**:
     $$4\,\text{FeS}_2 + 11\,\text{O}_2 \xrightarrow{\Delta} 2\,\text{Fe}_2\text{O}_3 + 8\,\text{SO}_2\uparrow$$
     **Chemical Outcome:** Reduces sulfur `S` by **`60%–85%`**! (Overheating `> 1150 K` sinters the pile into fused glassy clinker, locking remaining sulfur inside—players watch smoke color shift from white steam -> pungent blue-yellow sulfur haze -> clean pale shimmer when roasting finishes!).

---

## 6. Canonical Ore, Fuel & Industrial Mineral Reference Table

All composition percentages align with the canonical alloy & chemistry vector `{ Fe, C, Cu, Sn, Zn, Mn, P, S, Slag }` defined in [00_master_index.md](file:///C:/Users/guina/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/ce39f39c-f3d1-4f4f-90ce-4ed387d237fb/00_master_index.md) (normalized to dry mineral/smeltable equivalent mass; non-metallic oxygen/water/carbonate volatiles release during roasting/reduction and are omitted from the post-roast metallic-slag accounting, with `Slag` representing entrapped gangue silicates).

### 6.1 Metallic Ores (Raw -> Dressed Composition Vectors)

| Ore / Mineral | Stratum | Mohs / Density | Raw Vector `{Fe, C, Cu, Sn, P, S, Slag}` *(+Mn/Zn)* | Dressed Vector (Post Wash + Roast) | Smelting & Forging Behavior |
| :--- | :---: | :---: | :--- | :--- | :--- |
| **Bog Iron (Limonite)** | **I** | `4.0` / `3.6` | `Fe: 44, C: 0, Cu: 0, Sn: 0, P: 0.55, S: 0.06, Slag: 55.39` | `Fe: 68, C: 0, Cu: 0, Sn: 0, P: 0.48, S: 0.02, Slag: 31.50` | Smelts easily at low bloomery temp (`1320 K`). High `P` yields tough, rust-resistant, silvery wrought iron—but **cold-short** if drawn into thin knives/springs. |
| **Red Hematite** | **III** | `5.5` / `5.26` | `Fe: 58, C: 0, Cu: 0, Sn: 0, P: 0.07, S: 0.05, Slag: 41.88` | `Fe: 84, C: 0, Cu: 0, Sn: 0, P: 0.06, S: 0.015, Slag: 15.925` | Benchmark clean iron ore. Easy to consolidate; predictable carburization in hearth or crucible; low `P`/`S` makes reliable tools and blades. |
| **Magnetite (Lodestone)** | **IV** | `6.0` / `5.15` | `Fe: 64, C: 0, Cu: 0, Sn: 0, P: 0.03, S: 0.14, Slag: 35.83` *(Mn: 0.1)* | `Fe: 90, C: 0, Cu: 0, Sn: 0, P: 0.025, S: 0.035, Slag: 9.94` *(Mn: 0.15)* | Very dense; requires roasting to crack crystal skin + burn off fault pyrite `S`. Highest iron yield per bloom; ideal crucible steel feedstock! |
| **Chalybite (Siderite)** | **V** | `4.0` / `3.9` | `Fe: 48, C: 0, Cu: 0, Sn: 0, P: 0.015, S: 0.02, Slag: 51.965` *(Mn: 1.4)* | `Fe: 86, C: 0, Cu: 0, Sn: 0, P: 0.012, S: 0.006, Slag: 13.982` *(Mn: 2.1)* | **Premier Steel Ore (Milestone 3).** Roasting calcines carbonate into ultra-porous oxide; trace `Mn` ties up stray `S` and deepens steel hardenability! |
| **Iron Pyrite** *("Fool's Gold")* | **III–IV** | `6.5` / `5.0` | `Fe: 46, C: 0, Cu: 0.2, Sn: 0, P: 0.01, S: 52.0, Slag: 1.79` | *(Never smelt raw! Must roast thoroughly or discard)* | **Contaminant Trap:** Even `1–2%` pyrite in an iron charge spikes `S > 0.15%`, causing catastrophic **hot-short tearing** at the anvil. Can be roasted to harvest sulfur/vitriol in M2+. |
| **Malachite & Chalcopyrite** | **V** | `3.8` / `4.1` | `Fe: 18, C: 0, Cu: 38, Sn: 0, P: 0.01, S: 22.0, Slag: 21.99` | `Fe: 6, C: 0, Cu: 82, Sn: 0, P: 0.005, S: 0.8, Slag: 11.195` | **Milestone 2 Copper Source.** Roasting drives off chalcopyrite `S`; matte smelting + poling refines pure `Cu` (`1358 K` melt) for bronze casting & brazing. |
| **Cassiterite (Tin Stone)** | **I (trace) / V** | `6.5` / `6.95` | `Fe: 1.5, C: 0, Cu: 0, Sn: 62, P: 0.01, S: 0.04, Slag: 36.45` | `Fe: 0.8, C: 0, Cu: 0, Sn: 91, P: 0.005, S: 0.01, Slag: 8.185` | Ultra-dense (`6.95 g/cm³`)—concentrates cleanly in creek sluices! Smelts at low temp (`1100 K`) with charcoal; alloy `8–12% Sn` with `Cu` for Bell/Tool Bronze. |

> [!NOTE]
> **Smelting Carbon Pickup:** `C` starts at `0%` in oxide/carbonate ores and is absorbed inside the bloomery or crucible (`0.05%–0.4% C` in wrought iron/steely blooms; `0.8%–1.5% C` in crucible steel) as a function of hearth temperature, tuyere reducing ratio, and charcoal contact time—detailed in `04_metallurgy_and_smithing_system.md`.

---

### 6.2 Fuels, Fluxes & Industrial Minerals

| Material | Stratum | Mohs / Density | Key Chemistry & Contamination | Workshop, Furnace & Construction Uses |
| :--- | :---: | :---: | :--- | :--- |
| **Hardwood Charcoal** *(Surface Coppice)* | **Surface** | `—` / `0.35` | `C: 88%, P: 0.03%, S: 0.01%, Ash/Slag: 3%` | **Cleanest Metallurgical Fuel.** Virtually zero sulfur; mandatory for bloomery smelting, forge welding, and blade heat-treating. |
| **Bituminous / Anthracite Coal** | **III** | `2.2` / `1.35` | `C: 72–86%, S: 0.8–2.4%, Ash/Slag: 10%` | High heat density for heavy forging & boiler/kiln firing—but raw coal's `S` contaminates welds! Must be mound-baked into **Coke** (`S` dropped to `0.25%`) for clean hearth work. |
| **Limestone ($\text{CaCO}_3$)** | **II** | `3.0` / `2.65` | `CaO: 56% (after calcine), MgO: 2%, Slag/SiO2: 4%` | **1. Smelting Flux:** Lowers bloomery/blast slag viscosity and binds `S` & `P` into fluid slag.<br>**2. Quicklime ($\text{CaO}$):** Kiln-burned for **masonry lime mortar**, **whitewash**, and **quicklime rock-expansion splitting**.<br>**3. Dressed Ashlar:** Split along bedding for forge hearths & chimneys! |
| **Fireclay (Kaolinite)** | **I–II** | `2.0` / `2.1` | `Al2O3·2SiO2, Refractory up to 1750 K` | **Refractory Backbone:** Hand-molded into bloomery shafts, hearth fire-pots, air **tuyere nozzles**, **crucible pots** (tempered with crushed quartz/graphite grog), and **differential clay-quenching paste** (*yakiba-tsuchi*)! |
| **Sandstone** | **II** | `5.0` / `2.35` | `SiO2 grains + iron/clay binder` | Shaped into **Treadle Grindstone Wheels**, sharpening whetstones, and hearth foundation blocks. |
| **Milky Quartz / Flint** | **IV** | `7.0` / `2.65` | `SiO2: 99%, Slag: 100%` | **Mining Obstacle & Abrasive:** Resists iron picks (`fire-setting` target); crushed quartz serves as **forge-welding flux sand** (for wrought iron), crucible grog temper, and coarse grinding grit! |

---

## 7. Performance & Simulation Integration Notes

To preserve the `<= 160` draw calls and `60 FPS` @ `1080p` browser budget defined in [01_prd.md](file:///C:/Users/guina/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/ce39f39c-f3d1-4f4f-90ce-4ed387d237fb/01_prd.md), the mining engine partitions into strict deterministic layers (detailed fully in `07_system_architecture_and_tech_spec.md`):

- **Chunked SDF + Surface Nets / Dual Contouring (`4 × 4 × 4 m` chunks):** Only actively excavated chunks regenerate vertex buffers on a background Web Worker, keeping main-thread frame spikes `< 1.5 ms`.
- **Material & Orientation Packing:** Vertex attributes pack `stratumId`, `oreConcentration`, `fractureDensity`, and quantized `beddingNormal` into compact `Uint8Array` / `Float16` attributes—driving triplanar strata striations, joint creases, and gossan halos in a single batched draw call per chunk group.
- **Instanced Props:** Timber posts, cap beams, wedges, wooden rail ties, loose pebbles, and ore chunks render via `THREE.InstancedMesh` pools.
- **Event-Driven Stability + 20 Hz Atmosphere:** Roof-span stability $FS$ solves strictly on excavation/shoring events (`0 ms` idle cost); the 1D ventilation graph and water seepage plane tick smoothly at `20 Hz` alongside the metallurgical thermal solver.
