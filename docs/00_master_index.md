# EMBER & VEIN — Master Vision & Documentation Index

> **Working Title:** *Ember & Vein: A Tactile Study in Stone, Iron, and Ash*  
> **Platform:** Desktop & Laptop Web Browsers (WebGL2 / Three.js, WebGPU-ready)  
> **Genre:** First-Person Tactile Smithing, Geological Mining & Workshop-Building Simulator  
> **Aesthetic:** *Painterly Folk-Industrial* — handcrafted, tactile, atmospheric, zero HUD clutter  

---

## 1. Executive Pitch

**Ember & Vein** is a deep, atmospheric browser-based 3D simulator built in **Three.js** where you restore an abandoned highland drift-mine and stone smithy from bare earth and cold ash into a masterwork metalworking workshop.

Unlike arcade crafting games where you click a button and watch a progress bar turn rock into a sword, **Ember & Vein** treats stone, fire, wood, and iron as living physical materials:
- **In the mine**, you read geological strata, sound rock walls with a geology hammer to hear hollow seams, drive iron wedges along natural cleavage planes, timber-shore unstable ceilings, and roast/wash impure ore before it ever touches a furnace.
- **At the hearth**, you build your own masonry forge and chimney flue (whose physical height and tuyere angle govern your airflow and peak temperature), pump handmade leather bellows, consolidate spongy bloomery iron by hammering out glowing slag, and read steel temperature purely by its **blackbody incandescence**.
- **At the anvil**, you deform real 3D metal billets across the face, horn, and hardy hole—drawing out, upsetting, punching, forge-welding patterned layers, quenching in water, brine, or oil (even clay-coating blades for differential hardening), and reading temper oxide colors from pale straw to peacock blue.
- **In the workshop**, every shelf, pegboard, coal bin, bellows frame, grindstone stand, and tool rack is **physically carpentered and placed in 3D space**. Where you put your anvil relative to your hearth dictates how many degrees of heat your billet loses in transit. Every pair of tongs, hammer, chisel, and hardy tool you forge hangs on the wall you built and changes how you physically manipulate hot steel.

---

## 2. Core Design Pillars (The Shared Canon)

| Pillar | Definition | Gameplay Manifestation |
| :--- | :--- | :--- |
| **1. Material Truth** | Materials behave according to simplified, legible physical & metallurgical laws. | Ore impurities (S, P) cause cracking unless roasted/fined; cold hammering work-hardens and fractures; chimney height sets forge draft. |
| **2. Diegetic Reading** | Information lives in sight, sound, and touch—never noisy arcade bars. | Judge temperature by blackbody color & scale flaking; judge rock voids by hammer ring pitch; test hardness with a file bite sound. |
| **3. Spatial Ergonomics** | Your 3D workshop layout is a thermodynamic & mechanical circuit. | Distance from hearth to anvil = cooling loss; shelf proximity = reach speed; waterwheel raceway powers bellows & trip-hammers. |
| **4. Self-Bootstrapped Craft** | Tools make tools, which make better workshops, which make finer tools. | Carve wooden wedges -> split stone -> build bloomery -> smelt iron -> forge tongs & hammers -> build masonry forge & lathe/grindstone. |
| **5. Wabi-Sabi Provenance** | Imperfections, hammer marks, and repair stories give every object soul. | Every item carries a **Metallurgical Biography** (ore vein, fuel, strike count, temper curve, maker's mark, acoustic pitch). |

---

## 3. Documentation Suite Architecture

All design, product, and technical specifications live in the following interconnected documents:

| Document | Scope & Contents | Link |
| :--- | :--- | :--- |
| **01. Product Requirements Document (PRD)** | Vision, player personas, market positioning, core/meta loops, functional & non-functional requirements, browser performance budgets, MVP vs. Roadmap, KPIs, and risk register. | [01_prd.md](file:///C:/Users/guina/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/ce39f39c-f3d1-4f4f-90ce-4ed387d237fb/01_prd.md) |
| **02. Art, Shaders & Audio Direction** | "Painterly Folk-Industrial" visual manifesto, color scripts, Three.js custom GLSL shaders (blackbody glow, painterly brushwork, Damascus/scale, ink creases), lighting budgets, and procedural Web Audio foley. | [02_art_and_audio_direction.md](file:///C:/Users/guina/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/ce39f39c-f3d1-4f4f-90ce-4ed387d237fb/02_art_and_audio_direction.md) |
| **03. Mining & Geological Simulation** | Stratigraphy, acoustic rock sounding, fracture-plane wedging, shoring & cave-in mechanics, damp air/ventilation, water seepage, ore roasting/crushing/sluicing, and impurity chemistry. | [03_mining_and_geology_system.md](file:///C:/Users/guina/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/ce39f39c-f3d1-4f4f-90ce-4ed387d237fb/03_mining_and_geology_system.md) |
| **04. Metallurgy & Smithing Mechanics** | Thermodynamic node solver, hearth zones, bellows rhythm, bloomery consolidation, crucible steel, 3D billet deformation, anvil geometry zones, forge-welding, differential clay quenching, tempering, grinding & assembly. | [04_metallurgy_and_smithing_system.md](file:///C:/Users/guina/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/ce39f39c-f3d1-4f4f-90ce-4ed387d237fb/04_metallurgy_and_smithing_system.md) |
| **05. Workshop Building & Toolcrafting** | Spatial grid + free-mount building, masonry hearth/chimney physics, timber joinery (shelves, racks, bins), toolsmithing (tongs, hammers, hardies, files), and waterwheel/treadle mechanization. | [05_workshop_building_and_crafting.md](file:///C:/Users/guina/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/ce39f39c-f3d1-4f4f-90ce-4ed387d237fb/05_workshop_building_and_crafting.md) |
| **06. Gameplay Loops, Progression & Originality** | Micro/meso/macro loops, diagnostic commissions, metallurgical provenance, seasonal/weather dynamics, diegetic workshop ledger UI, accessibility modes, and progression pacing. | [06_gameplay_loop_progression_and_originality.md](file:///C:/Users/guina/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/ce39f39c-f3d1-4f4f-90ce-4ed387d237fb/06_gameplay_loop_progression_and_originality.md) |
| **07. System Architecture & Tech Spec (Three.js)** | TypeScript + Three.js + Web Worker + Rapier3D architecture, deformable billet mesh engine, SDF/Dual-Contouring mine engine, thermodynamic/metallurgy solver, save serialization (OPFS/IndexedDB), and strict browser performance budgets. | [07_system_architecture_and_tech_spec.md](file:///C:/Users/guina/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/ce39f39c-f3d1-4f4f-90ce-4ed387d237fb/07_system_architecture_and_tech_spec.md) |

---

## 4. High-Level World & System Topology

```mermaid
flowchart LR
    M["Drift Mine & Quarry<br/>(Strata, Sounding, Wedging, Shoring)"] -->|"Raw Ore, Coal, Clay, Stone"| P["Ore Yard & Prep<br/>(Crushing, Washing, Roasting)"]
    F["Highland Timber & Stream<br/>(Coppice Wood, Charcoal Kiln, Waterwheel)"] -->|"Charcoal, Timber, Water Flow"| P
    P -->|"Dressed Charge & Flux"| H["Hearth & Smelter<br/>(Bloomery, Crucible, Bellows Draft)"]
    H -->|"Incandescent Billet / Ingot"| A["Anvil & Tool Bench<br/>(3D Forging, Quench, Temper, Grind)"]
    A -->|"Hand Tools, Fasteners, Hinges"| W["Workshop Construction<br/>(Masonry, Shelves, Racks, Mechanization)"]
    A -->|"Bespoke Tools, Blades, Instruments"| C["Village & Expedition Commissions<br/>(Diagnostic Orders & Field Testing)"]
    W -->|"Higher Draft, Closer Ergonomics, Power"| H
    W -->|"Better Tongs, Hardies, Grindstones"| A
    C -->|"Coin, Rare Alloys, Blueprints, Reputation"| W
```

---

## 5. Canonical Shared Constants (Reference Across All Docs)

To keep all system designs mathematically aligned:
- **World Scale:** `1 Three.js unit = 1.0 meter`. Player eye height = `1.68 m`. Standard anvil face height = `0.78 m`.
- **Temperature Scale:** Internal simulation uses **Kelvin (`K`)**, displayed diegetically via blackbody curve (`750 K` faint dull red -> `1073 K` cherry red -> `1273 K` bright orange -> `1473 K` lemon yellow -> `1623 K` sparkling white/burn threshold).
- **Alloy System:** Composition vector `{ Fe, C, Cu, Sn, Zn, Mn, P, S, Slag }` where `C` (Carbon `0.0%–2.1%`), `S` (Sulfur, hot-shortness risk), `P` (Phosphorus, cold-shortness risk), and `Slag` (`%` entrapped silicate) drive every downstream behavior.
- **Simulation Tick:** Physics/Interaction @ `60 Hz` (main thread / Rapier worker), Thermal/Metallurgy/Airflow @ `20 Hz` deterministic fixed step, Mine structural stability evaluated on excavation events.
- **Browser Target:** `60 FPS` @ `1920x1080` on mid-tier integrated/entry discrete GPUs (e.g., Apple M1 / Intel Iris Xe / GTX 1650), `< 450 MB` total JS + GPU heap, `< 20 MB` initial bundle download.
