# 07 — System Architecture & Technical Specification: *Ember & Vein*

**Version:** 1.0  
**Status:** Technical Architecture Baseline  
**Parent Index:** [00_master_index.md](file:///C:/Users/guina/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/ce39f39c-f3d1-4f4f-90ce-4ed387d237fb/00_master_index.md)  
**Requirements Baseline:** [01_prd.md](file:///C:/Users/guina/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/ce39f39c-f3d1-4f4f-90ce-4ed387d237fb/01_prd.md)

---

## 1. Engineering Principles & Canonical Constraints

This specification translates the product goals of [01_prd.md](file:///C:/Users/guina/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/ce39f39c-f3d1-4f4f-90ce-4ed387d237fb/01_prd.md) into a deterministic, zero-stutter browser engine designed to sustain **60 FPS (`16.67 ms` frame budget) at `1920×1080`** on mid-tier laptop GPUs (Apple M1 / Intel Iris Xe / NVIDIA GTX 1650).

### 1.1 Canonical Shared Constants
All modules adhere to the shared constants established in [00_master_index.md](file:///C:/Users/guina/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/ce39f39c-f3d1-4f4f-90ce-4ed387d237fb/00_master_index.md):
- **World Scale:** `1.0 Three.js unit = 1.0 meter`. Player eye height = `1.68 m`. Standard anvil face height = `0.78 m`.
- **Thermal Scale:** Internal Kelvin (`K`). Diegetic blackbody ramp: `750 K` (faint dull red) → `1073 K` (cherry red) → `1273 K` (bright orange) → `1473 K` (lemon yellow) → `1623 K` (sparkling white / burn threshold).
- **Simulation Rates:**
  - **Render & Input Loop:** Display refresh (`requestAnimationFrame`), decoupled via fixed-step accumulators.
  - **Physics & Interaction (`Rapier3D`):** Fixed `60 Hz` (`dt = 16.667 ms`, max 2 sub-steps per frame to prevent spiral-of-death).
  - **Thermal, Airflow & Metallurgy Solver:** Fixed `20 Hz` (`dt = 50.0 ms`, with adaptive internal sub-stepping for violent quench transients).
  - **Mine Stability & Chunk Meshing:** Event-driven on excavation/shoring changes, asynchronous inside Worker.
- **Hard Browser Budgets:**
  - **Draw Calls:** `<= 220` in active workshop; `<= 160` in drift mine.
  - **Memory Ceiling:** `<= 450 MB` total browser tab footprint (JS Heap + WASM + WebGL buffers/textures).
  - **Initial Bundle:** `<= 20 MB` compressed download (`< 4.0 s` TTI @ 50 Mbps).

---

## 2. Technology Stack & Module Topology

### 2.1 Core Stack Selection

| Layer | Technology Choice | Engineering Rationale |
| :--- | :--- | :--- |
| **Language & Build** | **TypeScript 5.6+ (`strict: true`) + Vite 6** | Zero-runtime-cost static typing for typed-array offsets, worker message contracts, and tree-shaking; native ES module workers (`new Worker(..., { type: 'module' })`). |
| **3D Renderer** | **Three.js (r170+) — WebGL2 Primary, WebGPU-Ready Abstraction** | Ubiquitous across Chrome 118+, Firefox 120+, Safari 17+. Engine isolates material/pass hooks behind a `RenderBackend` interface so `WebGPURenderer` + TSL nodes can be enabled cleanly post-MVP. |
| **Rigid-Body Physics** | **`@dimforge/rapier3d-compat` (WASM) in Physics Worker** | Deterministic Rust/WASM collision & rigid-body solver (tongs, dropped ingots, falling mine slabs, player capsule, ore cart rails) offloaded from the main render thread. |
| **Thermodynamics & Meshing** | **Dedicated Simulation Web Worker** | Runs the `20 Hz` 1D/2D thermal/metallurgy/airflow solver, SDF mine Dual Contouring mesher, and roof stability graph without touching main-thread frame pacing. |
| **State Architecture** | **Sparse-Set ECS + Structure-of-Arrays (SoA) Typed Buffers** | Cache-friendly `Float32Array` / `Uint16Array` pools avoid JS object churn and GC pauses during 60 FPS hammering and particle bursts. |
| **DOM UI Overlay** | **Preact + `@preact/signals` (~4 KB gzipped)** | Strictly isolated to the diegetic Workshop Ledger (`Tab`), Settings/Accessibility modal, and `F3` telemetry HUD. Zero DOM mutations during active gameplay. |
| **Procedural Audio** | **Web Audio API + `AudioWorkletNode` Modal/Granular DSP** | Sample-accurate metallic ring synthesis (biquad modal filter banks driven by billet mass/temp/hardness), bellows breath noise, quench steam hiss, and rock acoustic resonance. |
| **Persistence** | **OPFS (`FileSystemSyncAccessHandle`) + IndexedDB Fallback** | Dedicated Storage Worker writes binary `.evsave` snapshots asynchronously (`< 150 ms` perceived impact, zero main-thread I/O). |

### 2.2 Multi-Thread System Topology

```mermaid
flowchart TB
    subgraph MainThread["Main Thread (60+ FPS Render & Tactile Input)"]
        Input["Input / PointerLock / Station Raycaster"]
        ECS["Lightweight ECS & Scene Sync"]
        BilletEngine["Deformable Billet Mesh Engine (< 0.4ms/hit)"]
        ThreeRender["Three.js WebGL2 Pipeline (2 Shadows + Bloom + Ink + AgX)"]
        PreactUI["Preact Overlay (Ledger / Settings / F3 HUD)"]
    end

    subgraph PhysicsWorker["Physics Worker (60 Hz Rapier3D WASM)"]
        RapierWorld["Rapier3D World (Player, Tools, Carts, Falling Rock)"]
        ColliderSync["Dynamic Trimesh / Convex Hull Registry"]
    end

    subgraph SimWorker["Simulation Worker (20 Hz Thermal + Async Mine Mesher)"]
        ThermoSolver["20 Hz Thermal / Airflow / Microstructure Solver"]
        MineSDF["Chunked 3D SDF + Cleavage Field"]
        DCMesher["Dual Contouring / Surface Nets Mesher"]
        StabilityGraph["Roof Stability Flood-Fill Solver"]
    end

    subgraph AudioThread["Web Audio Thread (128-sample Quantum)"]
        ModalWorklet["Modal Ring & Rock Resonance AudioWorklet"]
        GranularDSP["Bellows / Quench Steam / Grindstone Spark DSP"]
    end

    subgraph StorageWorker["Storage Worker (Async Persistence)"]
        OPFS["OPFS SyncAccessHandle / IndexedDB Fallback"]
        BinaryCodec[".evsave Binary Codec + Delta Compression"]
    end

    Input -->|"Strike Impulse / Movement Intent"| PhysicsWorker
    Input -->|"Hammer Blow / Quench / Bellows Event"| BilletEngine
    BilletEngine -->|"Updated Billet Geometry + Node Work Heat"| SimWorker
    SimWorker -->|"20Hz Node Temps / Scale / Phase Buffer"| BilletEngine
    SimWorker -->|"Transferable Chunk Mesh Buffers"| ThreeRender
    SimWorker -->|"Transferable Chunk Collider Buffers"| PhysicsWorker
    PhysicsWorker -->|"Compact Transform Float32Array"| ECS
    ECS -->|"Updated World Matrices"| ThreeRender
    BilletEngine -->|"Modal Freqs / Damping / Energy"| AudioThread
    MineSDF -->|"Acoustic Probe Result"| AudioThread
    ECS -->|"60s Snapshot Clone"| StorageWorker
```

### 2.3 Thread Synchronization & Frame Sequence

```mermaid
sequenceDiagram
    participant RAF as Main Thread (rAF 60Hz)
    participant Phys as Physics Worker (60Hz)
    participant Sim as Sim Worker (20Hz)
    participant Audio as AudioWorklet

    loop Every Display Frame (16.67 ms)
        RAF->>RAF: Sample PointerLock / Station Gesture
        RAF->>Phys: Post InputSnapshot (cmdSeq, moveVec, grabTool)
        Phys-->>RAF: Latest RigidBody Transform Buffer (interpolated)
        Note over RAF: If Hammer Impact Detected:
        RAF->>RAF: Deform Billet Vertices In-Place (< 0.4ms)
        RAF->>Audio: Trigger Modal Ring (mass, tempK, martensite01)
        RAF->>Sim: Post BilletStrikeEvent (stationIdx, workJ, scaleLoss)
        RAF->>RAF: Update Shader Uniforms & Render Scene (<= 11ms GPU)
    end

    loop Every 50 ms (20 Hz Fixed Step)
        Sim->>Sim: Step Hearth Airflow Graph (chimney + bellows)
        Sim->>Sim: Step Billet 1D/2D Thermal PDE + Phase Kinetics
        Sim-->>RAF: Swap Double-Buffered Float32Array (tempK, scale, oxide, cracks)
    end
```

> **Cross-Origin Isolation Note:** SharedArrayBuffer (`COOP`/`COEP` headers) enables lock-free ring buffers when hosted on controlled origins, but **all worker channels must work seamlessly via `Transferable` double-buffered `ArrayBuffer` pings** so itch.io iframes or static hosts without `COEP` headers run identically at 60 FPS.

### 2.4 Repository Directory Structure

```text
src/
├── core/
│   ├── engine.ts               # Main rAF loop, fixed-step accumulators, Worker orchestrator
│   ├── ecs.ts                  # Sparse-set ECS, SoA component pools, handle allocator
│   ├── math.ts                 # Zero-alloc vec3/quat scratch pools, oct-encoding, QEF helpers
│   └── ringBuffer.ts           # Lock-free / frame-telemetry ring buffers for F3 HUD
├── render/
│   ├── backend.ts              # RenderBackend abstraction (WebGL2 primary, WebGPU-ready)
│   ├── pipeline.ts             # HDR FBO, shadow budgeter, half-res bloom, ink pass, AgX
│   ├── materials/
│   │   ├── billetMaterial.ts   # Custom onBeforeCompile blackbody, temper oxide, scale shader
│   │   ├── painterlyRock.ts    # Triplanar rock strata + cleavage streak shader
│   │   └── emberGlow.ts        # Instanced coal/ember/spark shaders
│   └── proceduralTextures.ts   # Worker/OffscreenCanvas DataTexture generator (< 250ms boot)
├── forge/
│   ├── billetEngine.ts         # In-place lofted cross-section billet deformation (< 0.4ms)
│   ├── billetTopology.ts       # Pre-allocated buffer pools & dual-strip eyelet split indices
│   ├── anvilZones.ts           # Analytical SDF/zone mapping (face, horn, step, hardy, fuller)
│   └── provenance.ts           # Metallurgical Biography builder & diagnostic scorer
├── sim/
│   ├── sim.worker.ts           # 20 Hz Simulation Worker entry point
│   ├── thermalSolver.ts        # 1D/2D billet PDE (conduction, T^4 rad, convection, quench)
│   ├── airflowGraph.ts         # Hearth chimney draft, tuyere orifice flow, redox zones
│   ├── metallurgy.ts           # Phase kinetics (FP <-> A -> M -> TM), grain, burn, cracks
│   └── oreDressing.ts          # Crushing, sluice separation, sulfur roasting kinetics
├── mine/
│   ├── sdfChunk.ts             # 16^3 (+apron) SoA voxel chunks: SDF, matId, cleavage, moisture
│   ├── dualContouring.ts       # QEF-snapped Surface Nets / Dual Contouring mesher
│   ├── acousticProbe.ts        # 1.5m bounded BFS/DDA cavity & vein resonance probe
│   └── stabilityGraph.ts       # Flood-fill roof span vs. timber shoring load solver
├── workshop/
│   ├── spatialGraph.ts         # Placement raycaster, stud/floor snap, support DAG
│   ├── mountSockets.ts         # Pegboard/rack/belt socket transforms & tool fit checks
│   └── instancedPools.ts       # Pooled InstancedMesh managers (ingots, coal, nails, sparks)
├── physics/
│   ├── physics.worker.ts       # Rapier3D WASM world, character controller, rail carts
│   └── colliderRegistry.ts     # Chunk trimesh lifecycle & dynamic tool compound shapes
├── audio/
│   ├── audioEngine.ts          # Web Audio context, spatial panner pool, master bus
│   └── worklets/
│       ├── modalForge.dsp.ts   # AudioWorkletProcessor: 8-mode damped metal & stone ring
│       └── fluidNoise.dsp.ts   # AudioWorkletProcessor: bellows, quench steam, grind hiss
├── storage/
│   ├── storage.worker.ts       # OPFS SyncAccessHandle / IndexedDB fallback
│   └── evsaveCodec.ts          # Binary .evsave serializer, mine SDF delta RLE/LZ4, CRC32
└── ui/
    ├── ledgerApp.tsx           # Preact Workshop Ledger (Tab), Commissions, Provenance
    └── debugHud.tsx            # F3 frame-time graph, memory & draw-call profiler
```

---

## 3. Real-Time Deformable 3D Billet Engine (Three.js)

Deforming incandescent steel in real time requires **zero GPU buffer reallocations**, **strict manifold geometry without self-intersection**, and **sub-millisecond execution** per hammer blow.

### 3.1 Geometry Topology: Segmented Cross-Section Loft + Local Lattice

Every active billet is represented as a parametric lofted tube along a 3D spine curve $\mathbf{p}_i \in \mathbb{R}^3$ (`N = 48` longitudinal stations) with `M = 16` radial profile vertices per station:

- **Base Grid:** $N \times M = 48 \times 16 = 768$ body vertices $+ 2$ endcap pole vertices $= \mathbf{770\text{ active vertices}}$.
- **Pre-allocated Capacity (for Punching/Splitting Eyes):** Each pooled `BilletGeometry` pre-allocates **$V_{\max} = 1152$ vertices** and **$I_{\max} = 6144$ indices** (`~112 KB` per billet across all GPU attributes) with `THREE.DynamicDrawUsage`.
- **Vertex Attribute Layout (Zero-Allocation Updates):**

| Attribute Name | Type | Stride (`Float32`) | Channel Packing |
| :--- | :--- | :---: | :--- |
| `position` | `vec3` | 3 | World/local-space deformed vertex $(x, y, z)$ |
| `normal` | `vec3` | 3 | Area-weighted smooth + crease-split normal |
| `uv` | `vec2` | 2 | $(u = \theta / 2\pi,\ v = s / L)$ for grain/Damascus flow |
| `aThermoState` | `vec4` | 4 | `.x`: `tempK`, `.y`: `scaleThicknessUm`, `.z`: `workHardening01`, `.w`: `temperOxideK` |
| `aMicroState` | `vec4` | 4 | `.x`: `martensite01`, `.y`: `carbon01`, `.z`: `crackDamage01`, `.w`: `slagFraction01` |

```typescript
export enum AnvilZone {
  FaceFlat = 0,
  HornRound = 1,
  StepShoulder = 2,
  HardyCut = 3,
  FullerGroove = 4,
  PritchelPunch = 5,
}

export enum HammerProfile {
  FlatRounding = 0,
  CrossPeen = 1,
  StraightPeen = 2,
  BallPeen = 3,
  ChiselDrift = 4,
}

export interface BilletStation {
  /** Spine centerline in billet-local space (meters) */
  spinePos: Float32Array;   // length 3
  /** Orthonormal Frenet-Bishop frame: tangent (T), width axis (U), thickness axis (V) */
  frameT: Float32Array;     // length 3
  frameU: Float32Array;     // length 3
  frameV: Float32Array;     // length 3
  /** Polar radial offsets r[0..15] from spinePos in (U, V) plane */
  radii: Float32Array;      // length 16
  /** Current cross-sectional area (m^2), maintained for volume conservation */
  areaM2: number;
  /** Longitudinal spacing to next station (m) */
  ds: number;
  /** Topological flag: 0 = intact, 1 = split upper/lower eyelet branch */
  eyeBranchMask: number;
}

export interface BilletMeshInstance {
  readonly id: number;
  readonly stationCount: number; // N = 48
  readonly radialCount: number;  // M = 16
  readonly geometry: THREE.BufferGeometry;
  readonly posAttr: THREE.BufferAttribute;
  readonly normAttr: THREE.BufferAttribute;
  readonly thermoAttr: THREE.BufferAttribute; // vec4
  readonly microAttr: THREE.BufferAttribute;  // vec4
  readonly indexAttr: THREE.BufferAttribute;
  /** Raw typed views backing BufferAttributes for zero-copy CPU math */
  stationsSpine: Float32Array;   // 48 * 3
  stationsRadii: Float32Array;   // 48 * 16
  stationsArea: Float32Array;    // 48
  stationsDs: Float32Array;      // 48
  stationFlags: Uint8Array;      // 48 (bit 0: eyelet split)
  totalVolumeM3: number;
}

export interface HammerStrikeInput {
  /** Normalized longitudinal hit coordinate s in [0, 1] along spine */
  hitS: number;
  /** Radial angle theta in [0, 2*PI) relative to billet U-axis */
  hitTheta: number;
  /** Strike energy in Joules (typically 15 J light tap .. 110 J heavy blow) */
  energyJ: number;
  /** Hammer face effective radius (m) and profile */
  hammerRadiusM: number;
  hammerProfile: HammerProfile;
  /** Hammer orientation angle on anvil face (rad) */
  peenAngleRad: number;
  /** Active anvil contact zone beneath the hit */
  anvilZone: AnvilZone;
  anvilRadiusM: number;
}
```

### 3.2 In-Place Strike Deformation & Volume Conservation (`< 0.4 ms`)

When a hammer blow lands at normalized station coordinate $s_0 \in [0, 1]$ and radial angle $\theta_0$:

1. **Temperature-Gated Flow Stress:**
   At each station $i$ within the influence radius ($|s_i - s_0| \le 3 \cdot r_{\text{eff}}$), sample surface temperature $T_i$, carbon $C_i$, and work hardening $w_{h,i}$:
   $$\sigma_y(T_i, C_i, w_{h,i}) = \sigma_0(C_i) \cdot \left(1 + 0.45\, w_{h,i}\right) \cdot \exp\!\left(-4.2 \cdot \operatorname{clamp}\!\left(\frac{T_i - 650}{850},\ 0,\ 1.15\right)\right)$$
   - If $T_i < 850\text{ K}$: $\sigma_y$ stays high; plastic strain $\varepsilon_p$ increments $w_{h,i} \leftarrow \min(1, w_{h,i} + 0.18\,\varepsilon_p)$ and raises `crackDamage` if $w_{h,i} > 0.85$.
   - If $S_i > 0.08\%$ (unroasted pyrite sulfur) and $T_i > 1100\text{ K}$: **hot-shortness** injects edge radial notches and increments `crackDamage`.

2. **Anisotropic Kernel & Compression:**
   Compute local compression depth $\delta_i(\theta)$ along the strike normal $\hat{\mathbf{n}}_{\text{hit}} = (\cos\theta_0, \sin\theta_0)$:
   $$\delta_i(\theta) = \delta_{\max} \cdot \exp\!\left(-\frac{(x_i - x_0)^2}{2\sigma_x^2} - \frac{(y_{\perp} )^2}{2\sigma_y^2}\right) \cdot \max(0,\ \cos(\theta - \theta_0))$$
   - **Flat Face:** Circular Gaussian ($\sigma_x = \sigma_y = r_{\text{hammer}}$); compresses height on both top (hammer) and bottom (anvil face reaction).
   - **Cross-Peen / Fuller:** Narrow axial $\sigma_x = 0.35\, r_{\text{hammer}}$, wide lateral $\sigma_y = 1.4\, r_{\text{hammer}}$; channels **75% of displaced volume into longitudinal elongation ($\Delta ds$)** instead of lateral width!
   - **Anvil Horn:** Instead of flattening both faces, displaces spine centerline $\mathbf{p}_i$ downward around the horn cylinder radius $R_{\text{horn}}$, creating smooth curved hooks, rings, and tang scrolls without pinching cross-sections.
   - **Step Shoulder:** Clamps compression abruptly at $s_{\text{edge}}$ via a smoothstep wall to forge crisp tang shoulders.

3. **Exact Local Volume Conservation:**
   Before modifying station $i$, its pre-hit cross-sectional area is $A_i^{\text{old}} = \frac{1}{2} \sum_{j=0}^{M-1} r_{i,j} r_{i,j+1} \sin\!\left(\frac{2\pi}{M}\right)$.
   After applying radial compression along $\hat{\mathbf{n}}_{\text{hit}}$, the compressed area drops to $A_i^{\text{comp}} < A_i^{\text{old}}$, yielding displaced volume $\Delta V_i = (A_i^{\text{old}} - A_i^{\text{comp}}) \cdot ds_i$.
   We partition $\Delta V_i$ using the tool's axial-vs-lateral anisotropy ratio $\alpha_{\text{elong}} \in [0.25, 0.80]$:
   - **Lateral Spread:** Expand radial vertices orthogonal to $\hat{\mathbf{n}}_{\text{hit}}$ (weighted by $|\sin(\theta - \theta_0)|$) by scale factor $k_\perp$ so $A_i^{\text{new}} = A_i^{\text{comp}} + (1 - \alpha_{\text{elong}})\frac{\Delta V_i}{ds_i}$.
   - **Longitudinal Draw-Out:** Elongate $ds_i^{\text{new}} = ds_i \cdot \frac{A_i^{\text{old}}}{A_i^{\text{new}}}$.
   - **Spine Re-integration & Uniform Resampling (every 4th hit or >8% stretch):** Accumulate $\sum ds_i$ along the spine tangent; if local station spacing $ds_i > 1.8 \cdot ds_{\text{avg}}$, slide interior stations along the cubic Catmull-Rom spine to keep triangle aspect ratios healthy without changing vertex count.

4. **In-Place Normal Recomputation (`< 0.12 ms`):**
   Zero temporary `THREE.Vector3` allocations: compute `posAttr` directly from `(spinePos + frameU * r*cos + frameV * r*sin)` into the typed array, zero `normAttr`, accumulate cross-product face normals over the active index buffer, normalize in-place, and flag `posAttr.needsUpdate = true; normAttr.needsUpdate = true;`.

### 3.3 CSG-Free Punching & Eye Creation (Dual-Strip Eyelet Morph)

Forging hammer heads, axes, or split-ring tongs requires punching a clean **eye** through hot steel without runtime CSG (which causes unpredictable non-manifold meshes and GC spikes).

```mermaid
flowchart LR
    A["Intact Lofted Spine<br/>Stations s_a..s_b (1 ring of 16 verts)"] -->|"Hot Punch Driven<br/>thickness < 2.5 mm"| B["Activate Pre-Allocated Split Topology<br/>Station rings divide into +U / -U Half-Rings"]
    B -->|"Drift / Mandrel Driven"| C["Expand Inner Wall Vertices<br/>Radial outward push forms clean oval/round eye"]
```

- **How it works without allocation:** Every `BilletMeshInstance` reserves vertex slots `[770 .. 1151]` for up to `2` split eye zones (`6` stations max per eye × `16` inner-wall + seam-saddle vertices).
- When `anvilZone === PritchelPunch` and `hammerProfile === ChiselDrift` drives the top/bottom center thickness at `[s_a .. s_b]` below `0.0025 m`:
  1. `stationFlags[s] |= 1` for $s \in [s_a, s_b]$.
  2. The `indexAttr` swaps triangles in `[s_a - 1 .. s_b + 1]` from the single-tube strip to the **pre-computed Dual-Strip Eyelet Index Template** (stored once globally as a `Uint16Array`), branching the single `16`-vertex oval into two `10`-vertex D-shaped limbs separated by a clean inner-wall bore!
  3. Subsequent strikes with a round drift expand the inner-bore radius radially while conserving cross-sectional area in the two side cheeks.
  4. `geometry.setDrawRange(0, activeIndexCount)` updates the GPU draw range in $O(1)$ time.

---

## 4. Thermodynamic, Airflow & Metallurgy Solver (`20 Hz` Fixed Step)

The Simulation Worker ticks every `50.0 ms` (`dt = 0.05 s`) using deterministic `Float64Array` / `Float32Array` math so cooling, phase transitions, and fuel burn are identical on `60 Hz`, `120 Hz`, and `144 Hz` displays.

### 4.1 Spatial Discretization & Thermal PDE

Each billet uses **$N = 48$ longitudinal segments × $2$ concentric radial shells (Surface `S` and Core `C`) = $96$ thermal nodes** (`3.8 KB` per billet). Having a Surface + Core shell captures two essential blacksmithing truths:
- Thick blooms look cherry-red on the outside while remaining cold inside (requiring soaking time).
- **Differential Clay Quenching (*Hamon*):** Clay paste masks Surface nodes along the spine while leaving the thin edge exposed.

At each node $(i, \text{shell})$, temperature evolves via explicit sub-stepped RK2 (with `M_sub = 4` internal `12.5 ms` sub-steps during quench/hearth contact for numerical stability):

$$C_{i,\text{th}} \frac{dT_{i,S}}{dt} = Q_{\text{cond,axial}} + Q_{\text{cond,core}} + Q_{\text{hearth}} - Q_{\text{rad}} - Q_{\text{conv}} - Q_{\text{anvil}} - Q_{\text{quench}} + Q_{\text{work}}$$

1. **Axial & Core-Surface Conduction:**
   $$Q_{\text{cond,axial}} = k(T, C) A_{\text{cross}} \frac{T_{i-1,S} - 2T_{i,S} + T_{i+1,S}}{\Delta s^2}, \qquad Q_{\text{cond,core}} = k(T, C) A_{\text{interface}} \frac{T_{i,C} - T_{i,S}}{r_{\text{eff}}/2}$$
   where thermal conductivity $k(T, C) \approx 48 - 0.021\,(T - 300) - 8.5\,C_{\%}\ \text{W/(m}\cdot\text{K)}$ (clipped $\ge 22$).

2. **Stefan-Boltzmann Radiation ($T^4$):**
   $$Q_{\text{rad}} = \varepsilon(d_{\text{scale}})\,\sigma\,A_s\,\left(T_{i,S}^4 - T_{\text{env}}^4\right)$$
   with $\sigma = 5.670374 \times 10^{-8}\ \text{W/(m}^2\cdot\text{K}^4)$ and emissivity $\varepsilon \in [0.28\text{ (ground bright steel)},\ 0.85\text{ (oxidized mill scale)}]$.

3. **Convective Air Cooling (Ergonomic Layout Coupling):**
   $$Q_{\text{conv}} = h_{\text{air}}(v_{\text{carry}})\,A_s\,\left(T_{i,S} - T_{\text{env}}\right), \qquad h_{\text{air}} = 12.0 + 14.5\,\sqrt{v_{\text{carry}} + v_{\text{draft}}}$$
   Carrying hot steel across a poorly organized workshop (larger distance between hearth and anvil, faster walking speed $v_{\text{carry}}$) measurably drains heat before the first blow.

4. **Anvil Contact Conduction Sink:**
   When resting on the anvil face ($T_{\text{anvil}} \approx 300\text{–}360\text{ K}$), contact nodes experience $h_{\text{contact}} = 1400\ \text{W/(m}^2\cdot\text{K)}$ across the flattened underside contact area—rewarding players who pre-warm a massive anvil or lift stock slightly between passes.

5. **Quench Boiling Curve (Leidenfrost + Nucleate + Clay Mask):**
   When submerged in Water ($T_{\text{boil}} = 373\text{ K}$), Brine (suppresses vapor blanket), or Oil (gentle transition), the heat-transfer coefficient $h_{\text{quench}}(T_{i,S}, \text{medium})$ follows a 3-regime piecewise curve multiplied by the clay insulation factor $(1 - 0.85\,\mu_{\text{clay},i})$:
   - **Film Boiling ($T > T_{\text{Leidenfrost}}$):** Vapor jacket limits $h_{\text{water}} \approx 1800\ \text{W/(m}^2\cdot\text{K)}$ (brine breaks vapor earlier: $3600$).
   - **Nucleate Boiling ($T_{\text{boil}} < T \le T_{\text{Leidenfrost}}$):** Violent steam bubbles spike $h_{\text{water}} \approx 14\,500\ \text{W/(m}^2\cdot\text{K)}$ vs. $h_{\text{oil}} \approx 4200\ \text{W/(m}^2\cdot\text{K)}$ (high-carbon steels crack in water's nucleate shock, requiring oil!).
   - **Liquid Convection ($T \le T_{\text{boil}}$):** $h \approx 650\ \text{W/(m}^2\cdot\text{K)}$.

6. **Adiabatic Hammer Work Heating:**
   $$Q_{\text{work}} = \eta_{\text{plastic}} \frac{E_{\text{strike,local}}}{\Delta t}, \qquad \eta_{\text{plastic}} \approx 0.85$$
   Rapid rhythmic planishing visibly keeps thin tips glowing slightly longer.

### 4.2 Hearth Airflow Graph & Combustion Zone Map

A player-built masonry hearth is solved as a **coupled 1D fluid-resistance network**:

```mermaid
flowchart LR
    Bellows["Bellows Pump<br/>(Stroke RPM & Volume)"] -->|"Orifice Flow m_bellows"| Tuyere["Tuyere Nozzle<br/>(Diameter d_tuyere, Angle)"]
    Ambient["Room Air (T_amb)"] -->|"Natural Chimney Draft dP_draft"| Firepot["Charcoal / Coal Bed<br/>(Fuel Depth & Porosity)"]
    Tuyere -->|"Forced O2 Mass Flow"| Firepot
    Firepot -->|"Flue Gas Temp T_flue"| Chimney["Masonry Chimney<br/>(Built Height H_chimney)"]
    Chimney -->|"Exhaust Buoyancy"| Ambient
```

- **Natural Chimney Draft:**
  $$\Delta P_{\text{draft}} = g\,H_{\text{chimney}}\,\rho_0\,T_0\left(\frac{1}{T_{\text{amb}}} - \frac{1}{T_{\text{flue}}}\right) - K_{\text{friction}} \frac{H_{\text{chimney}}}{D_{\text{flue}}} \dot{m}_{\text{total}}^2$$
- **Bellows Forced Air Mass Flow:**
  $$\dot{m}_{\text{bellows}}(t) = C_d\,A_{\text{tuyere}}\,\sqrt{2\,\rho_{\text{air}}\,\max(0,\ \Delta P_{\text{bellows}}(t) - \Delta P_{\text{bed}})}$$
  where $A_{\text{tuyere}} = \pi (d_{\text{tuyere}}/2)^2$. A smooth, steady bellows cadence maintains continuous oxygen pressure; frantic irregular pumping stalls leather flap valves or blows cold air through an empty coal bed.
- **3D Combustion & Redox Zone Map:**
  From total oxygen flux $\dot{m}_{\text{O}_2} = 0.232\,(\dot{m}_{\text{bellows}} + \dot{m}_{\text{draft}})$ and fuel reactivity $R_{\text{fuel}}$ (charcoal vs. bituminous coal vs. coke), the hearth computes a compact radial/height field $(T_{\text{bed}}(r,z),\ \phi_{\text{redox}}(r,z))$:
  - **Zone 1 (Tuyere Blast, $r < 0.08\text{ m}$):** Excess $\text{O}_2$ ($\phi_{\text{redox}} > 0$) — rapid scale formation, sparks, decarburization risk!
  - **Zone 2 (Neutral Peak Heat, $0.08\text{–}0.16\text{ m}$):** Peak $T_{\text{bed}}$ (up to `1680 K` with tall chimney + charcoal/coke) and balanced $\phi_{\text{redox}} \approx 0$ — ideal for forge welding.
  - **Zone 3 (Upper Reducing Mound, $> 0.16\text{ m}$):** Rich $\text{CO}$ atmosphere ($\phi_{\text{redox}} < 0$) — reduces iron oxide in bloomery smelting and shields high-carbon edges from scale loss.

### 4.3 Microstructure & Damage State Machine

```mermaid
stateDiagram-v2
    [*] --> FerritePearlite : "As-Smelted / Annealed"
    FerritePearlite --> Austenite : "T > Ac1 (1000 K) -> Ac3(C)"
    Austenite --> FerritePearlite : "Slow Air Cool (dT/dt < V_crit)"
    Austenite --> Martensite : "Rapid Quench past Ms(C) without crossing pearlite nose"
    Martensite --> TemperedMartensite : "Reheat 450 K..620 K (Hollomon-Jaffe oxide colors)"
    TemperedMartensite --> Austenite : "Re-austenitize > 1000 K"
    Austenite --> BurnedSteel : "T > T_burn(C) (~1580..1630 K) -> Grain boundary oxidation"
```

```typescript
export interface AlloyComposition {
  Fe: number;   // Remainder (0..1)
  C: number;    // Carbon mass fraction (0.0002 wrought .. 0.021 cast)
  Cu: number;   // Copper
  Sn: number;   // Tin
  Zn: number;   // Zinc
  Mn: number;   // Manganese (hardenability booster)
  P: number;    // Phosphorus (> 0.0015 causes cold-shortness)
  S: number;    // Sulfur (> 0.0008 causes hot-shortness)
  Slag: number; // Entrapped silicate % (bloomery start ~0.18, consolidated < 0.02)
}

export interface BilletThermalSimBuffer {
  readonly billetId: number;
  readonly nodeCount: number;        // 96 (48 axial x 2 radial shells)
  tempK: Float32Array;               // [0..95] Kelvin
  scaleUm: Float32Array;             // [0..47] Surface oxide thickness (microns)
  clayMask: Float32Array;            // [0..47] 0..1 differential clay insulation
  /** Phase fractions sum to 1.0 per node */
  fFerritePearlite: Float32Array;    // [0..95]
  fAustenite: Float32Array;          // [0..95]
  fMartensite: Float32Array;         // [0..95]
  fTempered: Float32Array;           // [0..95]
  /** ASTM Grain Size (1 coarse/brittle .. 12 fine/tough) & Damage */
  grainSizeASTM: Float32Array;       // [0..95]
  temperParamHJ: Float32Array;       // [0..47] Hollomon-Jaffe drives oxide color (470..620K)
  workHardening: Float32Array;       // [0..47]
  crackDamage: Float32Array;         // [0..47] 0..1 (fractures at >= 1.0)
  burnDamage: Float32Array;          // [0..47] 0..1 irreversible grain boundary burn
}

export interface HearthAirflowState {
  chimneyHeightM: number;
  flueDiameterM: number;
  tuyereDiameterM: number;
  bellowsRpm: number;
  bellowsStrokePressurePa: number;
  fuelType: 'charcoal' | 'bituminous_coal' | 'coke';
  fuelMassKg: number;
  peakZoneTempK: number;
  redoxPotential: number; // -1.0 reducing .. +1.0 oxidizing
}
```

- **Key Metallurgical Rules Evaluated at `20 Hz`:**
  - **Austenitization:** Above $A_{c1} = 1000\text{ K}$, $f_A$ approaches $1$ exponentially with time constant $\tau_A \approx 6\text{ s}$ above $A_{c3}(C) = 1185 - 230 \cdot \min(C_{\%}, 0.8)\text{ K}$.
  - **Grain Growth & Burn:** Holding above $1220\text{ K}$ coarsens grain size ($G$ drops from $8 \to 3$), lowering toughness unless refined by normalizing or forging. Exceeding $T_{\text{burn}}(C) = 1640 - 110 \cdot C_{\%}\ \text{K}$ increments `burnDamage` and triggers spark-shower VFX.
  - **Quench Hardening:** Cooling through the pearlite nose ($950\text{–}720\text{ K}$) faster than $V_{\text{crit}}(C, \text{Mn})$ preserves austenite down to $M_s(C) = 812 - 423\,C_{\%}\ \text{K}$, converting $f_A \to f_M$ (Koistinen-Marburger). Excessive thermal gradient $|T_S - T_C| > 380\text{ K}$ in water quench spikes quench-crack probability!
  - **Tempering Oxide Colors:** Reheating Martensite between `470 K` and `620 K` increments the Hollomon-Jaffe parameter $P = T_S(\ln(\Delta t_{\text{eq}}) + 16)$, shifting `temperOxideK` continuously through **Pale Straw (`493 K`) → Golden Brown (`528 K`) → Purple (`553 K`) → Peacock Blue (`583 K`) → Grey (`620 K+`)** while converting brittle `fMartensite` into tough `fTempered`.

---

## 5. Deformable Drift-Mine Terrain & Stability Engine

To fulfill `FR-MIN-01` through `FR-MIN-04` without blobby Marching Cubes spheres, the mine runs on a **Chunked 3D Scalar & Cleavage Field** meshed via **QEF-guided Surface Nets / Dual Contouring** inside the Simulation Worker.

### 5.1 Chunked 3D Field Layout

- **Voxel Pitch:** `0.25 m` per voxel.
- **Chunk Dimensions:** `16 × 16 × 16` core voxels (`4.0 m × 4.0 m × 4.0 m`) with a `1`-voxel overlap apron (`18³ = 5,832` voxels/chunk) for seamless cross-chunk normal/edge evaluation.
- **Memory per Active Chunk:** `~35 KB` (only loaded within `32 m` radius of player/cart, max `~180` chunks = `~6.3 MB`).

```typescript
export enum RockMaterialId : number {
  Air = 0,
  Limestone = 1,
  Sandstone = 2,
  ShaleSlate = 3,
  HematiteOre = 4,
  MagnetiteOre = 5,
  PyriteCoal = 6,
  GraniteCap = 7,
  TimberProp = 8,
}

export interface MineChunkSoA {
  readonly cx: number;
  readonly cy: number;
  readonly cz: number;
  /** Fixed-point signed distance: -32767 (-1.0m solid) .. +32767 (+1.0m air) */
  sdf: Int16Array;             // 5,832 * 2B = 11,664 B
  /** Dominant geological material ID */
  matId: Uint8Array;           // 5,832 B
  /** Octahedral-encoded 2x8-bit natural cleavage/bedding plane normal */
  cleavageOct: Uint16Array;    // 5,832 * 2B = 11,664 B
  /** High 4 bits: roof tensile stress (0..15); Low 4 bits: water seepage (0..15) */
  stressMoisture: Uint8Array;  // 5,832 B
  dirtyMesh: boolean;
  dirtyStability: boolean;
}
```

### 5.2 QEF-Guided Dual Contouring Mesher (Sharp Rock Facets)

Standard Marching Cubes rounds off sharp rock ledges and struggles with flat bedding planes. Our worker mesher uses **Dual Contouring with Hermite Edge Gradients + Cleavage-Plane Snapping**:
1. **Zero-Crossing Edge Scan:** For every cell `(x, y, z)` in `0..15` with a sign change across its 12 edges, interpolate the surface crossing point $\mathbf{p}_e$ and sample the gradient normal $\mathbf{n}_e = \nabla\text{SDF}(\mathbf{p}_e)$ blended (`35%`) toward the chunk's local `cleavageOct` bedding plane normal so excavated rock fractures along realistic flat geological faces.
2. **Bounded 3×3 QEF Vertex Placement:** Solve the Quadratic Error Function $\min_{\mathbf{v}} \sum_e (\mathbf{n}_e \cdot (\mathbf{v} - \mathbf{p}_e))^2$ using fast Jacobi/SVD or iterative projection clamped inside the cell bounds `[x, x+1]³` (`< 40` FLOPs per surface cell).
3. **Quad-to-Triangle Emission & Vertex Splitting:** Emit two triangles per sign-changing grid edge connecting the 4 adjacent cell vertices. Split vertices where adjacent face normals diverge by `> 38°` (preserving crisp chisel & wedge edges), packing vertex attributes: `position (vec3)`, `normal (vec3)`, `aRockMeta (uvec2: matId, stress, moisture, ambientOcclusion)`.
4. **Zero-Copy Transfer:** Both render buffers (`Float32Array` + `Uint16Array`) and simplified collider buffers (quantized `Int16` vertex soup for Rapier `ColliderDesc.trimesh`) are transferred back to Main and Physics Workers (`~0.9–1.6 ms` per edited `16³` chunk).

### 5.3 Acoustic Ray / Voxel Probe (`< 0.15 ms`)

When the player taps a rock face with the geology hammer at $\mathbf{p}_{\text{hit}}$ along inward normal $-\hat{\mathbf{n}}$:
1. Run a **bounded 3D BFS / multi-ray probe** (`maxRadius = 1.5 m` = `6` voxels, capped at `256` voxel visits) inside `MineChunkSoA`.
2. Accumulate:
   - `wallThicknessM`: distance to first `Air` voxel behind the rock face (detects hollow voids / adjacent caverns).
   - `oreMassFraction`: weighted ratio of `MagnetiteOre`/`HematiteOre` (high acoustic impedance → bright, sustained metallic ring).
   - `fractureDensity`: mean cleavage alignment & `stressMoisture >> 4` (high stress → low-pitched hollow rattle + loose dust VFX).
   - `seepageRatio`: mean `stressMoisture & 0x0F` (water pockets → heavily damped, deadened thud).
3. Map `AcousticProbeResult` directly to the `AudioWorklet` modal bank frequencies and decay times (`tau_decay`).

### 5.4 Roof Stability Graph & Shoring Mechanics

```mermaid
flowchart TD
    Exc["Excavation / Wedge Split Event"] --> Dirty["Mark 12m Local Bounding Volume Dirty"]
    Dirty --> BFS["Multi-Source Dijkstra from Solid Pillars & Placed Timber Sets"]
    BFS --> Span["Compute Unsupported Span Distance L_span & Overburden Load"]
    Span -->|"L_span <= L_safe"| Safe["Stable Drift"]
    Span -->|"L_safe < L_span < L_crit"| Warn["Set stress nibble > 10<br/>Emit dust particles + timber/rock creak audio"]
    Span -->|"L_span >= L_crit"| Collapse["Carve Ceiling SDF Dome<br/>Spawn Rapier Dynamic Falling Rock Slabs"]
```

- **Support Nodes:** Any vertical rock column anchored continuously to bedrock below, plus player-placed **Timber Post-and-Cap Shoring Sets** (`SupportNode` registering `loadCapacityKN` at grid anchors).
- **Local Evaluation:** Evaluated asynchronously in Sim Worker whenever `>= 1` solid voxel becomes `Air` (`< 1.2 ms` for a `12 m` neighborhood).

---

## 6. Workshop Spatial Graph & Physical Item System

In **Ember & Vein**, there is no abstract inventory menu: tools, tongs, ingots, coal piles, shelves, and masonry courses exist physically in 3D space.

### 6.1 Scene Graph & Placement Architecture

```text
WorldRoot
├── TerrainStatic (Valley ground, stream bed, exterior rock cliffs)
├── DriftMineChunks (Pooled Meshes keyed by "cx,cy,cz")
├── WorkshopStructures (Masonry hearth courses, modular chimney, timber framing)
├── Stations (Anvil, Bellows Rig, Quench Trough, Grindstone, Roasting Pit, Sluice)
├── FurnitureDAG (Placed shelves, wall pegboards, tong bars, coal bins)
│   └── MountSockets (Attached hammers, tongs, files, oil lamp, hardy tools)
├── DynamicItems (Rapier-driven billets, blooms, ore lumps, wedges, carts)
├── InstancedPools (Stacked ingots, coal lumps, nails, embers, sparks, dust)
└── PlayerRig (Capsule + Left Hand Tongs/Lamp + Right Hand Hammer/Pick)
```

### 6.2 Spatial Snap, Surface Raycast & Support DAG

```typescript
export type PlacementMode = 'wall_stud_snap' | 'floor_grid' | 'free_surface' | 'masonry_course';

export interface MountSocket {
  readonly socketId: string;
  readonly acceptedProfiles: ReadonlyArray<'hammer' | 'tongs' | 'chisel' | 'hardy' | 'ingot' | 'lamp'>;
  readonly localOffset: [number, number, number];
  readonly localEuler: [number, number, number];
  occupiedEntityId: number | null;
}

export interface SpatialNode {
  readonly entityId: number;
  parentEntityId: number | null;       // e.g., Wall -> Pegboard -> Wolf-Jaw Tongs
  readonly children: number[];
  readonly supportMode: PlacementMode;
  readonly sockets: MountSocket[];
  worldMatrix: Float32Array;           // 16 floats
}
```

- **Raycast Placement:** Aiming a crafted shelf or rack casts a ray against `WorkshopStructures` and `FurnitureDAG`. Valid placement checks:
  1. Surface normal dot product (`dot(n, up) > 0.9` for floor items; `|dot(n, up)| < 0.2` for wall mounts).
  2. Half-extents OBB overlap check in Rapier (`world.intersectionsWithShape`) so shelves never clip through the anvil or chimney.
  3. **Snap Assist:** Default `0.125 m` grid / wall-stud snap (`Alt` held = continuous millimeter free-placement).
- **Support Dependency DAG:** Removing or breaking a parent shelf traverses `children` and converts every resting/hung item cleanly into an active Rapier rigid body with gravity instead of leaving floating tools.

### 6.3 Instanced Rendering Pools (Draw-Call Discipline)

To guarantee `<= 220` draw calls in a richly cluttered player workshop:
- **Pooled `THREE.InstancedMesh` Managers:**
  - `CoalLumpPool` (cap `1024`, custom `aEmberHeat` per instance for glowing hearth bed)
  - `StandardIngotPool` (cap `256`, custom `aAlloyTint` + `aTempK` per instance for stacked cooled or hot ingots)
  - `FastenerDebrisPool` (cap `1024`, nails, rivets, crushed ore chunks, slag scales)
  - `SparkAndSlagVFXPool` (cap `2048` billboarded GPU-animated streak quads updated in single ring-buffer upload)
- Every `InstancedMesh` uses `frustumCulled = false` with tight bounding spheres or spatial chunk grouping so `WebGLRenderer` issues **1 draw call per material class**.

---

## 7. Rendering Pipeline & Performance Budgets

### 7.1 Painterly Folk-Industrial WebGL2 Pipeline

To deliver the handcrafted painterly aesthetic at `60 FPS` on mid-range laptops without heavy deferred G-Buffers:

```mermaid
flowchart LR
    Shadow["1. Shadow Pass (Max 2 Lights)<br/>Sun/Moon (1024²) + Hearth/Lamp (512² @ 30Hz)"] --> MainHDR["2. Main Forward HDR Pass (HalfFloat FBO)<br/>PBR + onBeforeCompile (Blackbody, Temper Oxide, Brushwork)"]
    MainHDR --> InkPass["3. Lightweight Screen-Space Ink/Crease Pass<br/>Depth + View-Normal Edge Weighting"]
    MainHDR --> Bloom["4. Half-Res Selective Bloom (Mip Chain)<br/>Threshold > 1.0 (Embers, Incandescent Steel, Sparks)"]
    InkPass --> Composite["5. Final Composite + AgX Tone Mapping<br/>+ Optional Color-Assist Diegetic Glint"]
    Bloom --> Composite
```

1. **Strict Dynamic Light & Shadow Budget:**
   - **Maximum 2 shadow-casting lights active simultaneously** (1 Directional Sun/Moon or Mine Skylight `1024×1024` PCFSoft + 1 Point/Spot for Hearth/Held Lamp `512×512` updated at `30 Hz` or on movement).
   - Secondary forge embers, torches, and glowing billets on the anvil inject **analytical inverse-square diffuse bounce** via a `4`-slot uniform probe array (`uForgeLightPos[4]`, `uForgeLightColor[4]`) inside `onBeforeCompile`—zero extra shadow maps!
2. **Custom Material Injection (`onBeforeCompile`):**
   - **Blackbody Radiation:** Evaluates physically grounded Planck-fit RGB curve from `aThermoState.x` (`tempK`) directly in fragment shader, modulated by `aThermoState.y` (`scaleThicknessUm` darkens cooled flakes while glowing seams crackle bright orange underneath!).
   - **Temper Oxide Thin-Film Ramp:** Evaluates thin-film interference color from `aThermoState.w` (`470 K – 620 K`) when `scaleThicknessUm < 2.0` (ground bright steel).
   - **Painterly Brushwork & Ink Creases:** Modulates roughness & micro-normal breakup with procedural directional brush strokes (`DataTexture` atlas) and applies subtle warm-umber crease lines along high-curvature depth/normal edges without crushing dark mine shadows.
3. **Selective Half-Res Bloom & AgX Tone Mapping:**
   - `THREE.AgXToneMapping` prevents bright `1500 K` lemon-white steel from hue-shifting into flat neon yellow or magenta.
   - Bloom runs at `1/2 → 1/4 → 1/8` resolution strictly on HDR pixels `> 1.05` luminance.
4. **Procedural Textures & `< 20 MB` Initial Load:**
   - Core PBR textures (limestone, sandstone, slate, ash/oak timber, forged hammer-scale, leather, brickwork, painterly brush stroke kernel) are synthesized deterministically at startup in `< 250 ms` via a small procedural noise/Worley/FBM `DataTexture` generator (`~8 MB` compressed GLTF hero props + `~1.5 MB` WASM + `~1.2 MB` JS + `~5 MB` lazy-streamed ambient stems = **`~15.7 MB` total initial footprint**).

### 7.2 Frame-Time Budget (`16.67 ms` @ `1920×1080`, Mid-Range GPU)

| Stage | Thread / Hardware | Budget (`ms`) | Notes |
| :--- | :--- | :---: | :--- |
| Input, Raycast & Station Gesture | Main CPU | `0.40` | Single raycast + damped camera spring |
| Billet Deformation (on strike frames) | Main CPU | `0.40` | Worst-case hammer blow + normal update |
| ECS Sync & Instanced Matrix Packing | Main CPU | `0.90` | Direct `Float32Array` copy |
| Three.js Scene Draw Prep & Uniforms | Main CPU | `1.40` | `<= 220` draw calls |
| **Total Main-Thread CPU** | **Main CPU** | **`3.10 ms`** | **> 13 ms headroom for OS/browser** |
| Shadow Passes (2 lights, staggered) | GPU | `1.60` | Static workshop cached when idle |
| Main Forward HDR Pass | GPU | `5.80` | Dynamic resolution scale `0.85–1.0` fallback |
| Ink Crease + Half-Res Bloom + AgX | GPU | `2.10` | Combined fullscreen passes |
| **Total GPU Render Time** | **GPU** | **`9.50 ms`** | **60 FPS safe on Iris Xe / M1 / GTX 1650** |
| `20 Hz` Sim Step (async) | Sim Worker | `1.80` (amortized) | Never blocks Main Thread |
| `60 Hz` Rapier Step (async) | Physics Worker | `1.50` | Never blocks Main Thread |

### 7.3 Memory Ceiling Budget (`<= 450 MB`)

| Subsystem | Allocated Budget | Management Strategy |
| :--- | :---: | :--- |
| Three.js WebGL Textures & FBOs | `140 MB` | `512–1024px` procedural atlases (BC7/RGBA8), 1 HDR + 3 bloom mip FBOs |
| Mine Chunk Geometries & SDF Cache | `85 MB` | LRU chunk eviction beyond `36 m`; pooled geometry buffers |
| Workshop Static/Instanced Meshes | `45 MB` | Draco GLTF + shared instanced pools |
| Rapier3D WASM Heap & Colliders | `35 MB` | Quantized chunk trimeshes freed immediately on chunk unload |
| Web Audio Decoded Stems & DSP | `35 MB` | Procedural foley eliminates 90% of WAV banks; stream music/ambience |
| JS Heap (ECS, Preact, Sim Buffers) | `45 MB` | Pre-allocated typed pools; zero per-frame object allocation |
| **Total Peak Footprint** | **`385 MB`** | **`65 MB` safety margin under `450 MB` ceiling** |

---

## 8. Persistence & Save Architecture

Players expect instant browser persistence with zero noticeable hitch (`< 150 ms` pause) and portable `.evsave` backups.

### 8.1 Storage Backend Priority

1. **Primary: Origin Private File System (OPFS)** inside the Storage Worker using `FileSystemFileHandle.createSyncAccessHandle()`, delivering near-native sequential binary write throughput (`2–5 MB` in `< 20 ms`) with zero main-thread blocking.
2. **Fallback: IndexedDB (`IDBObjectStore`)** automatically selected if OPFS `SyncAccessHandle` is unavailable (e.g., older Safari/private browsing contexts).

### 8.2 `.evsave` Binary Container Specification

To avoid multi-megabyte JSON bloat for `180+` SDF mine chunks and `96`-node billet histories:

```text
+------------------------------------------------------------------+
| Header (32 bytes)                                                |
|   Magic: "EVS1" (4B) | SchemaVersion: uint16 (2B) | Flags (2B)   |
|   WorldSeed: uint64 (8B) | TimestampMs: uint64 (8B)              |
|   PayloadBytes: uint32 (4B) | CRC32: uint32 (4B)                 |
+------------------------------------------------------------------+
| Section 1: Metadata & Ledger JSON (UTF-8, Deflate/LZ4 compressed)|
|   Day, Season, Reputation, Active Commissions, Accessibility     |
+------------------------------------------------------------------+
| Section 2: Mine SDF Delta Table (Sparse Chunk Diffs)             |
|   Only chunks modified from deterministic WorldSeed!             |
|   Per chunk: (cx, cy, cz) + RLE(sdfDelta XOR baseline, matId)    |
+------------------------------------------------------------------+
| Section 3: Billets & Forged Provenance Table                     |
|   Binary spine/radii/thermal/micro buffers + Provenance JSON     |
+------------------------------------------------------------------+
| Section 4: Workshop Spatial Graph & Hearth State                 |
|   Entity IDs, parent links, transforms, chimney height, fuel kg  |
+------------------------------------------------------------------+
```

- **Delta Compression:** Unmodified mine terrain is regenerated deterministically from `WorldSeed`. Only excavated/shored chunks are serialized using XOR-against-baseline + RLE + `CompressionStream('deflate')` (built natively into modern browsers), keeping a 10-hour save file under **`1.5–3.0 MB`**.
- **Atomic Double-Buffered Auto-Save (`60 s`):** Storage Worker alternates writing `autosave_a.evsave` and `autosave_b.evsave`, updating a tiny `manifest.json` pointer only after `flush()` + CRC32 verification—guaranteeing crash-safe recovery even if the player closes the browser tab mid-save.
- **Portable Export/Import:** A single click in the Workshop Ledger exports the active OPFS file as a downloadable `homestead_<day>.evsave` blob or validates & imports one via `<input type="file">`.

---

## 9. Testing, Telemetry & Profiling Plan

### 9.1 Automated Deterministic & Regression Suites

| Suite | Tooling | Verification Targets |
| :--- | :--- | :--- |
| **Metallurgy & Thermal Invariance** | `Vitest` (Headless Node/Worker) | Assert `20 Hz` solver produces `< 0.5%` temperature delta vs `1000 Hz` reference Euler integration; verify `60 Hz` vs `144 Hz` render loops produce **bit-identical** billet thermal & phase outputs. |
| **Billet Volume & Topology** | `Vitest` | Fuzz `1,000` random hammer/anvil strikes across all zones; assert total billet volume conservation within `±1.5%`, zero `NaN` normals, and clean dual-strip eyelet manifold edges (`Euler characteristic` check). |
| **Mine SDF & Stability** | `Vitest` | Verify Dual Contouring chunks produce watertight boundaries across chunk seams and Roof Stability Flood-Fill triggers collapse deterministically at critical span $L_{\text{crit}}$. |
| **Persistence Round-Trip** | `Vitest` (`fake-indexeddb` + OPFS mock) | Serialize → corrupt-byte CRC32 rejection test → deserialize → byte-exact state restoration. |
| **WebGL2 Memory & Draw-Call Gate** | `Playwright` (Chromium SwiftShader + Hardware GPU) | Automated 60-minute accelerated smithing & mining soak test: assert `renderer.info.memory.geometries` and `.textures` remain flat (zero leaks), workshop draw calls `<= 220`, mine `<= 160`, and initial Vite bundle `<= 20 MB`. |

### 9.2 Built-In `F3` Developer Telemetry HUD

Toggling `F3` mounts a lightweight Preact canvas/SVG sparkline fed by a `120`-frame typed ring buffer:
- **Timing Breakdown:** Total Frame (`ms`), Main CPU (`ms`), Sim Worker step (`ms`), Physics step (`ms`), Billet last-strike (`ms`), Mine last-chunk-mesh (`ms`).
- **GPU & Memory Counters:** `renderer.info.render.calls` (budget bar vs `220`), active triangles, `geometries`, `textures`, `performance.memory.usedJSHeapSize` (when supported), active thermal nodes, and dirty SDF chunk queue length.
- **Thermal/Audio Inspection Mode (Dev-Only):** Optional toggle displaying exact Kelvin & phase fractions under cursor to validate diegetic blackbody accuracy against underlying PDE math without shipping debug numbers to players.

---

## 10. Cross-Reference Alignment

- **Product & Non-Functional Requirements:** [01_prd.md](file:///C:/Users/guina/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/ce39f39c-f3d1-4f4f-90ce-4ed387d237fb/01_prd.md) (`FR-MIN-*`, `FR-SMT-*`, `FR-WKS-*`, `FR-SYS-*`, Section 5 Budgets).
- **Canonical Constants & System Map:** [00_master_index.md](file:///C:/Users/guina/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/ce39f39c-f3d1-4f4f-90ce-4ed387d237fb/00_master_index.md).
