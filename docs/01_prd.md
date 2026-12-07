# 01 — Product Requirements Document (PRD): *Ember & Vein*

**Version:** 1.0  
**Status:** Pre-Production Master Plan  
**Parent Index:** [00_master_index.md](file:///C:/Users/guina/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/ce39f39c-f3d1-4f4f-90ce-4ed387d237fb/00_master_index.md)

---

## 1. Product Vision & Opportunity

### 1.1 Problem Statement
Modern crafting and smithing games generally fall into two extremes:
1. **Menu/Timer Crafting** (*Skyrim*, *Runescape*, idle blacksmith games): Gather abstract "Iron Ore ×3", click "Smelt", click "Craft Sword". Zero physical engagement, zero material personality, zero spatial workshop meaning.
2. **Hyper-Punishing Janky Physics Sandboxes**: Unreadable controls, sterile Unity/Unreal asset-store visuals, cluttered numeric HUDs, and tedious repetition without artistic restraint.

Meanwhile, browser gaming has matured (WebGL2 ubiquitous, WebGPU emerging, Web Workers + WASM physics fast), yet few high-taste, deeply systemic 3D craft simulators exist natively in the browser with zero install friction.

### 1.2 Product Vision
**Ember & Vein** delivers a **tactile, painterly, mechanically authentic mining, metallurgy, and workshop-building simulator** running natively in modern desktop web browsers via **Three.js**. Players feel the weight of iron, the warmth of charcoal light against hand-laid limestone, the acoustic ring of an anvil, and the pride of hanging a self-forged pair of wolf-jaw tongs on a shelf they mortised themselves.

### 1.3 Target Audience & Player Personas

| Persona | Profile | Motivation | What Hooks Them in *Ember & Vein* |
| :--- | :--- | :--- | :--- |
| **The Tactile Artisan ("Clara")** | Plays *Potion Craft*, *My Summer Car*, *Dorfromantik*, *Factorio*. Loves cozy-yet-deep process games. | Mastery through rhythm, aesthetic satisfaction, organizing a bespoke workspace. | Hanging every forged tool on custom pegboards; reading temper colors; tuning forge layout. |
| **The Systems & Realism Buff ("Tomas")** | Watches *Forged in Fire*, *Primitive Technology*, *Alec Steele* on YouTube; plays *Vintage Story* & *Kerbal Space Program*. | Cause-and-effect authenticity without spreadsheet tedium. | Bloomery slag consolidation, sulfur hot-shortness, clay *hamon* quenching, geological cleavage planes. |
| **The Browser Explorer ("Mina")** | Plays itch.io / indie web experiences during breaks or on laptops without Steam installs. | Instant URL launch, strong visual identity, rich 15-minute or 3-hour sessions. | Painterly folk-industrial look, tactile first-5-minutes hearth lighting, OPFS instant local saves. |

---

## 2. Core & Meta Gameplay Loops

```mermaid
flowchart TD
    A["1. Survey & Prospect<br/>(Read strata, sound rock walls, timber shoring)"] --> B["2. Extract & Dress Ore<br/>(Feather-and-wedge split, crush, wash, roast)"]
    B --> C["3. Smelt & Consolidate<br/>(Charcoal kiln, bloomery/crucible, slag beating)"]
    C --> D["4. Forge & Heat-Treat<br/>(3D billet shaping, clay coat, quench, temper)"]
    D --> E["5. Grind, Hilt & Test<br/>(Treadle stone, ash/oak hafting, acoustic/flex check)"]
    E --> F{"Destination?"}
    F -->|"Upgrade Workshop"| G["6a. Build & Organize<br/>(Masonry chimney, shelves, racks, tongs, waterwheel)"]
    F -->|"Fulfill Commission"| H["6b. Deliver & Earn<br/>(Diagnostic orders, reputation, rare blueprints/ores)"]
    G -->|"Higher Heat / Faster Transfer / Better Grip"| C
    H -->|"New Vein Access & Specialized Alloys"| A
```

### 2.1 Session Arcs
- **5-Minute Micro-Loop:** Heat billet in forge while pumping bellows -> transfer to anvil -> draw out taper before glow fades to dark cherry -> return to coals or quench.
- **30-Minute Meso-Loop:** Venture into Drift Adit 2 -> sound seam & wedge out magnetite -> roast ore in yard -> smelt a consolidated bloom -> forge a chisel and mount a new wall rack.
- **Multi-Hour Macro-Loop:** Rehabilitate the ruined stone smithy -> raise chimney height for crucible steel temperatures -> tap the mountain stream via flume & waterwheel -> take on Master Guild diagnostic commissions (springs, bells, precision bearings, pattern-welded tools).

---

## 3. Scope Definition: MVP vs. Post-MVP

### 3.1 MVP Scope ("Vertical Slice -> Early Access Browser Release")
The MVP must be a complete, replayable, deeply satisfying sandbox + commission loop centered on the **Homestead Valley (Smithy + Drift Mine Tiers 1–3)**:
- **Mining:** 3 geological strata (Limestone/Sandstone overburden, Bog/Hematite shallow seams, Magnetite/Pyrite/Coal deeper drift), acoustic hammer sounding, pick + feather-and-wedge splitting, basic timber post-and-cap shoring, oil miner's lamp, ore cart on wooden rails.
- **Ore Prep:** Hand jaw-crushing mortar, stream sluice trough (separating gangue), outdoor roasting pit (burning off sulfur).
- **Metallurgy & Smithing:** Charcoal mound kiln; clay-brick bloomery furnace & stone hearth with hand-pumped leather bellows; 3D billet deformation (draw out, upset, flatten, bend, punch eye, fuller); 20+ hammer/anvil zone behaviors; water & oil quench; straw-to-blue oxide tempering; treadle grindstone & hand file; wooden handle carving/wedging.
- **Workshop Building:** Restorable masonry hearth & modular chimney (height dynamically controls draft), timber shelves, wall pegboards, hammer/tong racks, coal bunker, quench tub placement, floor-sweep slag cleanup.
- **Tools Craftable by Player:** Geology hammer, flat-jaw tongs, wolf-jaw tongs, rounding hammer, cross-peen hammer, hot-cut hardy, round punch/drift, wood chisel, masonry trowel, stone wedges.
- **Progression & UI:** Workshop Ledger (diegetic book UI), 12 bespoke diagnostic commissions + procedural villager repair/tool orders, IndexedDB/OPFS local auto-save + JSON/binary export.

### 3.2 Post-MVP Expansion Roadmap
- **Milestone 2 ("Crucible & Copper"):** Tin/copper veins -> Bronze & Brass casting (lost-wax/sand-casting bells, bearings, hilts); Crucible steel (*wootz*/blister steel); acid etching & pattern-welding (Damascus).
- **Milestone 3 ("Water & Iron"):** Outdoor stream diversion flume, overshot waterwheel, camshaft-driven trip hammer, mechanized double-bellows, rotary lathe, mine water-pump (Archimedes screw) to unlock flooded Level 4–5 veins.
- **Milestone 4 ("The Ironreach Guild"):** Multi-day regional weather expeditions, masterwork provenance gallery export (shareable `.glTF` / WebCard of your forged pieces!), moddable commission & ore packs.

---

## 4. Functional Requirements

### 4.1 Mining & Geology (`FR-MIN`)
| ID | Requirement | Priority | Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| `FR-MIN-01` | Deformable/excavatable 3D drift-mine rock face | P0 | Player can chip, wedge, and carve voxel/SDF rock chunks seamlessly at 60 FPS without stutter. |
| `FR-MIN-02` | Acoustic rock sounding | P0 | Tapping any rock face produces synthesized pitch/decay reflecting hidden vein density, water pockets, or fracture instability within 1.5m. |
| `FR-MIN-03` | Directional cleavage & feather-and-wedge splitting | P0 | Driving wedges along visible bedding/joint planes splits large clean blocks with 3x yield vs. brute-force picking. |
| `FR-MIN-04` | Structural load & shoring stability | P0 | Unsupported spans > critical width shed dust warnings, creak audibly, and collapse unless shored with notched timber sets. |
| `FR-MIN-05` | Mine atmosphere & lamp diegesis | P1 | Poor ventilation dims the oil lamp flame and shifts audio/vignette before suffocation; digging an air-raise restores draft. |
| `FR-MIN-06` | Ore dressing pipeline (Crush, Wash, Roast) | P0 | Raw ore carries gangue & sulfur tags; crushing + washing boosts iron yield; roasting reduces sulfur below hot-shortness threshold. |

### 4.2 Metallurgy & Smithing (`FR-SMT`)
| ID | Requirement | Priority | Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| `FR-SMT-01` | Real-time 1D/2D thermal node simulation | P0 | Every billet node tracks Kelvin temperature, cooling via radiation/convection/conduction; renders accurately via blackbody shader. |
| `FR-SMT-02` | Hearth airflow & fuel thermodynamics | P0 | Bellows stroke cadence + chimney height + fuel type (charcoal vs. coal vs. coke) govern oxidizing/neutral/reducing zones and max K. |
| `FR-SMT-03` | Bloomery smelting & slag consolidation | P0 | Smelting ore + charcoal yields a spongy bloom with entrapped slag; player must hammer at welding heat to expel slag sparks into wrought iron. |
| `FR-SMT-04` | Real-time 3D billet forging on anvil zones | P0 | Anvil face (flatten/draw), rounded horn (bend/curve), step (shoulder), fuller, and hardy/pritchel holes deform the actual 3D billet mesh. |
| `FR-SMT-05` | Temperature-gated plasticity & failure modes | P0 | Hammering < 850 K work-hardens and causes micro-cracks; > 1580 K burns steel (spark showers, grain ruins); sulfur > 0.08% causes edge tearing. |
| `FR-SMT-06` | Heat treatment (Quench + Temper + Differential Clay) | P0 | Quenching austenite above critical temp forms martensite (hardness vs. brittleness); reheating reveals live temper colors; clay paste creates *hamon* transition. |
| `FR-SMT-07` | Grinding, polishing, hafting & provenance | P0 | Grindstone removes scale & sharpens bevels (sparks vary by carbon %); handles mount via tang burn-in or wedged eye; item stores full creation history. |

### 4.3 Workshop Building & Toolcrafting (`FR-WKS`)
| ID | Requirement | Priority | Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| `FR-WKS-01` | Masonry hearth & modular chimney building | P0 | Player lays stone/firebrick courses with mortar; chimney height directly scales natural draft formula in thermal solver. |
| `FR-WKS-02` | Carpentry & storage furniture crafting | P0 | Player saws planks, builds shelves, pegboards, hammer racks, tong bars, coal bins, and workbenches, placing them freely or snapped to wall studs. |
| `FR-WKS-03` | Physical 3D inventory & tool mounting | P0 | Zero abstract grid backpack for tools/billets; every tool/ingot rests physically on shelves, hooks, floor, or in a handcart and persists across saves. |
| `FR-WKS-04` | Functional toolsmithing | P0 | Player-forged tongs grip matching cross-sections securely (mismatched tongs wobble/drop); hammer weight & face geometry alter deformation radius/profile. |
| `FR-WKS-05` | Spatial thermodynamic coupling | P0 | Carrying hot stock from forge to anvil ticks real cooling; tight ergonomic layout measurably preserves working heat seconds. |

### 4.4 UI, Audio & Persistence (`FR-SYS`)
| ID | Requirement | Priority | Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| `FR-SYS-01` | Diegetic-first interface & Workshop Ledger | P0 | Default viewport has < 5% screen UI coverage (subtle reticle + optional contextual control hints); commissions/recipes/provenance live in an illustrated leather ledger (`Tab`). |
| `FR-SYS-02` | Procedural acoustic feedback | P0 | Web Audio engine synthesizes anvil ring pitch (function of mass, temp, hardness), bellows breath, quench steam hiss, and rock crack resonance. |
| `FR-SYS-03` | Instant local browser persistence | P0 | Auto-save every 60s + manual save at ledger/bed to OPFS/IndexedDB with < 150ms hitch, plus export/import `.evsave` file backup. |
| `FR-SYS-04` | Accessibility & Assist Modes | P1 | "Color-Assist" subtle thermal glint/label toggle for colorblind players (blackbody/temper colors), remappable controls, camera bob/FOV sliders, "Cozy Forgiveness" difficulty preset. |

---

## 5. Non-Functional Requirements & Browser Budgets

| Category | Target Metric | Verification Method |
| :--- | :--- | :--- |
| **Frame Rate** | Steady `60 FPS` (16.6 ms frame budget) at `1080p` on mid-range laptop GPU (M1 / Iris Xe / GTX 1650). | Three.js `WebGLRenderer.info` + Chrome DevTools Performance trace. |
| **Draw Calls** | `<= 220` draw calls in active workshop; `<= 160` in mine shaft. | Static batching + `InstancedMesh` for debris, fasteners, coal, embers, timber. |
| **Memory Ceiling** | `<= 450 MB` total browser tab memory (JS heap + WebGL textures/buffers + WASM). | Heap snapshot & `renderer.info.memory` leak tests over 2-hour soak. |
| **Initial Load** | `<= 20 MB` compressed initial download; Time-to-Interactive `< 4.0s` on 50 Mbps connection. | Procedural textures + compact GLTF/Draco + lazy-loaded audio/ambient chunks. |
| **Simulation Determinism** | Fixed `20 Hz` thermal/metallurgy step independent of display refresh (`60/120/144 Hz`). | Unit tests comparing 60Hz vs. 144Hz cooling & deformation outcomes. |
| **Browser Support** | Chrome 118+, Edge 118+, Firefox 120+, Safari 17+ (WebGL2 mandatory; Pointer Lock + Web Workers + IndexedDB/OPFS). | Cross-browser smoke suite via Playwright. |

---

## 6. Controls & Interaction Philosophy

* **Movement & Camera:** First-person `WASD` + mouse look (Pointer Lock), with smooth **Station Focus Mode** (`E` or click at Anvil/Hearth/Workbench/Grindstone) that locks player feet comfortably and frees the cursor/mouse-gesture axis for precision hammering, tongs rotation (`Q`/`E` or Scroll), and tool manipulation!
* **Dual-Handed Tactile Feel:**
  * **Left Hand** holds Tongs/Workpiece (or Lamp in the mine) — move/flip/rotate stock across anvil zones with `WASD`/mouse-drag/scroll.
  * **Right Hand** wields Hammer/Chisel/Bellows/Pick — click-hold-release (or rhythmic downward mouse flick option!) controls strike force and exact landing spot on the billet.
* **Physical Carrying:** Heavy blooms, timber beams, and ore carts require two hands or a rail cart; small tools slip onto belt loops (3 quick-draw slots) or hang cleanly on racks.

---

## 7. Key Performance Indicators (KPIs) & Playtest Benchmarks

1. **First-10-Minute Comprehension ("The Glow Test"):** >= 85% of first-time playtesters successfully light the hearth, heat iron to yellow-orange, draw a taper, and quench without opening an external wiki.
2. **Craft Pride Metric:** Average player places >= 8 custom-built shelves/racks/fixtures within first 2 hours and arranges tools deliberately.
3. **Diagnostic Mastery:** Players intentionally adjust ore roasting, bellows cadence, or temper color after observing a crack or soft edge ("Ah, I quenched too cold / left sulfur in!").
4. **Technical Stability:** Zero WebGL context loss crashes across 60-minute continuous sessions; < 0.5% frames > 33ms during normal hammering/mining.

---

## 8. Risk Register & Mitigations

| Risk | Severity | Likelihood | Mitigation |
| :--- | :---: | :---: | :--- |
| **Real-time 3D billet deformation causes WebGL buffer stalls or ugly self-intersecting meshes.** | High | Medium | Use a constrained **Half-Edge / Segmented Cross-Section Loft + FFD Control Lattice** updated in-place on pre-allocated `Float32Array` vertex buffers (see [07_system_architecture_and_tech_spec.md](file:///C:/Users/guina/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/ce39f39c-f3d1-4f4f-90ce-4ed387d237fb/07_system_architecture_and_tech_spec.md)). |
| **Zero-HUD realism feels opaque or frustrating to casual players.** | High | Medium | Layer **diegetic cues** (sound pitch, spark color/shape, scale pop, lamp flicker) + a richly illustrated **Workshop Ledger** with charcoal sketches + optional "Apprentice Observations" subtle tooltip mode. |
| **Dynamic point-light shadows (forge + lamp + torches) tank laptop GPU frame rate.** | High | High | Allow max **2 shadow-casting lights** (sun/moon directional OR hearth shadow + held lamp); simulate secondary ember/torch bounce via custom vertex/fragment light-probe & emissive bounce shader. |
| **Pointer-lock + precision station interaction feels clumsy in browser.** | Medium | Medium | Clean split between **Locomotion Mode** (Pointer Lock) and **Station Focus Mode** (cursor unlocked or direct 3D raycast manipulation with orbital micro-pan via RMB). |
| **Scope creep across mining + smithing + carpentry.** | High | High | Enforce strict Milestone gating: ship MVP with Bloomery + Wrought/Carbon Steel + Masonry/Timber basics before Bronze Casting & Waterwheel mechanization. |
