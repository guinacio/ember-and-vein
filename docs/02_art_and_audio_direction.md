# 02 — Art, Shaders & Audio Direction: *Ember & Vein*

**Version:** 1.0  
**Status:** Pre-Production Visual & Acoustic Bible  
**Parent Index:** [00_master_index.md](file:///C:/Users/guina/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/ce39f39c-f3d1-4f4f-90ce-4ed387d237fb/00_master_index.md)  
**Upstream PRD:** [01_prd.md](file:///C:/Users/guina/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/ce39f39c-f3d1-4f4f-90ce-4ed387d237fb/01_prd.md)

---

## 1. Aesthetic Manifesto: *Painterly Folk-Industrial*

*Ember & Vein* is a study in heavy matter, quiet labor, and living fire. Its visual philosophy—**Painterly Folk-Industrial**—treats every stone course, ash-handled hammer, and glowing billet as an artifact shaped by human hands and mountain weather, rendered with disciplined restraint in **Three.js (WebGL2)**.

### 1.1 Artistic Lineage & Touchstones
| Influence | What We Adopt | How It Manifests in *Ember & Vein* |
| :--- | :--- | :--- |
| **Hasui Kawase & Shin-Hanga Woodblock** | Controlled tonal value compression, atmospheric twilight blues, and glowing hearth pockets. | Cool slate-indigo shadow gradients against warm vermilion-amber firelight; crisp architectural silhouettes against misty highland ridges. |
| **Moebius (Jean Giraud) Inkwork** | Confident, economical structural linework that clarifies overlapping geometry without visual noise. | Subtle, distance-attenuated **warm sepia-charcoal crease lines** tracing bevels, mortar joints, and tool edges—never thick comic borders. |
| **Disco Elysium Impasto Warmth** | Tactile brushwork, scuffed oil-paint roughness variation, and dignified decay in industrial spaces. | Procedural + hand-authored directional brushstroke normals and roughness maps on plaster, soot-stained stone, oiled oak, and oxidized iron. |
| **Studio Ghibli Craft Respect** | Rejoicing in mechanical honesty—bellows hinges, mortised joints, worn thresholds, and warm domestic order inside workspaces. | Every shelf peg, leather bellows pleat, chimney damper, and water-trough iron band looks buildable, repairable, and grounded at `1 unit = 1.0 m`. |

### 1.2 Explicit Anti-Patterns (What We Reject)
1. **No Sterile Asset-Store PBR:** We reject uniform `roughness: 0.45`, mirror-clean chrome, and plastic-looking procedural noise. Metal wears mill scale, soot, oil sheen, and directional grindstone scratches.
2. **No Generic Low-Poly / Voxel Clichés:** Faceted flat-shaded triangles and chunky Minecraft cubes destroy material truth. Even modular mine walls and workshop timbers use **tactile 1.5–3.0 cm bevels**, soft vertex-blended wear, and smooth Dual-Contouring cleavage planes.
3. **No Neon / Bioluminescent Fantasy Caves:** The drift mine has zero glowing blue crystals or radioactive mushrooms. Darkness is *real* darkness—cut only by an honest `1900 K` tallow/oil miner's lamp, wet iron-ochre streaks, and faint daylight receding down the adit mouth.
4. **No Noisy HUD Clutter:** No floating health bars, temperature gauges (`1243°C` popups), or glowing green placement holograms. All state is read from blackbody incandescence, temper oxide colors, acoustic pitch, and charcoal-sketched chalk guides.

### 1.3 Core Visual Craft Rules
* **Silhouette First:** Tools on wall racks and billets on the anvil must read instantly against stone and timber backdrops through **value separation** (dark wrought iron `#232021` against limewashed wall `#B8AD99`, bright straw-handled tools against soot-darkened hearth hood `#2A2523`).
* **Tactile Bevels & Edge Catchlights:** Sharp `90°` CG edges look weightless. All primary stone, timber, and anvil geometry uses chamfered edges (`0.015 m – 0.035 m`) baked into normal maps or modeled directly so hearth light catches a continuous warm rim along every tool and block.
* **Warm-vs-Cool Dichotomy:** Shadows are never desaturated grey (`#404040`). Outdoor and ambient fill leans cool highland slate-blue (`#3A4B5C` / `6500 K – 8500 K`), while active work zones glow warm charcoal-amber (`#FF6B1A` / `1800 K – 3000 K`).

---

## 2. Color Scripts & Lighting Composition

### 2.1 The Smithy: Time-of-Day & Hearth Mood Script
The homestead smithy is an open-gabled highland stone workshop overlooking a slate valley. Lighting tells the player the hour of the day and the readiness of their fire without a clock widget.

| Time / State | Ambient / Sky Fill | Key Light (Sun/Moon) | Hearth Bounce & Coal Bed | Shadow Color & Mood |
| :--- | :--- | :--- | :--- | :--- |
| **Dawn (05:30)** | Pale mist-blue `#7C92A6` (`7200 K`), hemisphere ground `#3C352E` | Low rose-gold rim `#E8A87C` (`3400 K`), intensity `1.1`, grazing across stone yard | Cold ash `#3B3836` or newly kindled ember core `#D94414` (`1600 K`) | Cool lavender-slate `#2B3342`; calm, crisp morning focus |
| **Midday (13:00)** | Crisp mountain overcast `#A9B8C4` (`6500 K`), ground `#544B40` | Warm-white highland sun `#FFF1DC` (`5400 K`), intensity `2.2` through open doorway | Hearth looks darker in daylight—player reads cherry/orange steel cleanly in hooded shadow | Neutral-cool umber-slate `#3D454E`; bright yard ore-washing clarity |
| **Dusk (18:45) *(Signature)*** | Deep mountain indigo `#384B66` (`8500 K`), horizon peach `#C97A57` | Low amber-violet rim `#D4805A` (`2900 K`), intensity `0.7` | Roaring tuyere core `#FF9E3D` (`2400 K`) + hearth bounce `#E05319` (`1850 K`) | Rich Prussian-charcoal `#1B2230`; classic warm-hearth sanctuary contrast |
| **Night (23:00)** | Moonlit slate `#1C2738` (`9000 K`), ground `#121010` | Cool silver-blue moon `#7C96B8` (`7500 K`), intensity `0.35` | Dominant orange-gold `1800 K – 2600 K` hearth point + bounce fills rafters | Deep ink-umber `#141214`; intimate nocturnal masterwork focus |

### 2.2 The Drift Mine: Subterranean Realism Script
Descending into the drift adit transitions the palette from misty green-grey limestone into damp iron-stained slate and pitch-black void.

* **Entrance Transition (`0 m – 12 m`):** Cool sky bounce (`#5B7083`) tapers off along damp moss-olive limestone (`#575D4C`), bridged by pine-shoring posts (`#7A5B3E`).
* **Deep Drift (`> 12 m`):** Ambient hemisphere drops to near-zero (`#0B0E14`, intensity `0.06`) so **unlit corners are genuinely dark** without crushing midtones near the player's oil lamp.
* **Geological Vein Readability (Without Bioluminescence):**
  * **Limestone / Sandstone Overburden:** Warm buff-grey `#8C8577`, matte chalky roughness (`0.88`).
  * **Hematite / Bog Ore Streak:** Deep rust-ochre `#6E2E22` with specular wet-clay micro-sheen (`roughness: 0.42`).
  * **Magnetite Seam:** Dense blue-black metallic grain `#252A34`, subtle anisotropic mineral glint (`metalness: 0.55`, `roughness: 0.35`) when the oil lamp sweeps across it!
  * **Pyrite / Sulfur Gangue:** Brassy pale-gold flecks `#9E8B4B` (`metalness: 0.72`) — warns the observant miner that roasting is required before smelting.
  * **Coal Seam:** Glossy conchoidal obsidian-slate `#17181C` (`roughness: 0.25`) catching sharp `1900 K` lamp highlights.
* **Lamp Atmosphere Feedback (`FR-MIN-05`):** In clean air, the miner's oil lamp burns steady warm amber (`#FFA94D`, `1950 K`, inner flame `#FFF0C2`). In stagnant/damp-air pockets (`O2 < 18%`), the flame shrinks, shifts toward smoky dull orange-red (`#C94A1E`, `1550 K`), flickers with low-frequency turbulence, and shrinks its effective cone radius from `7.5 m` to `3.2 m`.

### 2.3 Master Color Palette & Light Temperature Table

| Swatch Name | Hex (sRGB) | Linear RGB Approx. | Role / Material Anchor |
| :--- | :--- | :--- | :--- |
| **Sepia Ink Crease** | `#1E1815` | `(0.013, 0.009, 0.007)` | Stylized edge/crease ink, ledger calligraphy, wrought-iron deep crevices |
| **Forge Soot & Coal** | `#232021` | `(0.017, 0.014, 0.015)` | Chimney throat, anvil base, raw scale-covered wrought iron |
| **Weathered Ash Timber** | `#7E6449` | `(0.212, 0.127, 0.067)` | Hammer hafts, bellows frame, notched mine shoring |
| **Highland Limestone** | `#9C9486` | `(0.332, 0.296, 0.238)` | Smithy walls, hearth masonry, overburden rock |
| **Limewash Plaster** | `#C8BFA8` | `(0.578, 0.521, 0.392)` | Interior upper smithy wall backdrop (high silhouette contrast for dark tools) |
| **Mountain Dusk Indigo** | `#2F4159` | `(0.028, 0.053, 0.100)` | Cool shadow fill, valley mist, night ambient |
| **Hearth Ember Bounce** | `#E85D1A` | `(0.807, 0.109, 0.010)` | `1850 K` warm secondary bounce onto stone, rafters, and apron |
| **Oil Lamp Flame** | `#FFAE52` | `(1.000, 0.423, 0.084)` | `1950 K` portable mine key light & workshop lantern |
| **Ledger Rag Paper** | `#DFD3BA` | `(0.738, 0.651, 0.491)` | Diegetic Workshop Ledger pages, chalk/charcoal commission notes |
| **Vein Ochre Accent** | `#8A3B28` | `(0.254, 0.044, 0.021)` | Hematite streaks, terracotta crucible clay, brick mortar |

---

## 3. Three.js Custom Shader & Material Pipeline

All core surfaces extend Three.js `MeshStandardMaterial` via `onBeforeCompile` (preserving PBR energy conservation, shadow maps, and environment IBL while injecting painterly brushwork, thermal glow, and edge styling) or use dedicated `ShaderMaterial` passes for particles and post-processing.

```mermaid
flowchart TD
    SIM["20 Hz Thermal & Metallurgy Worker<br/>(Node Temps K, Scale Mask, Oxide nm, Etch C%)"] -->|"Upload Float32 / DataTexture"| VTX["Vertex & Material Uniforms<br/>(uTempLUT, uHearthBounce, uTime)"]
    VTX --> GBUF["Forward PBR + Painterly Pass<br/>1. Brushstroke Roughness & Normal<br/>2. Warm-Cool Wrapped Diffuse<br/>3. Blackbody Incandescence + Mill Scale<br/>4. Thin-Film Temper Interference<br/>5. Damascus / Hammered Dimple"]
    GBUF -->|"Color + Linear Depth + View Normals (MRT)"| INK["Screen-Space Ink Crease Pass<br/>(Sobel Depth + Normal Discontinuity -> #1E1815)"]
    INK -->|"HDR Linear Buffer (> 1.0 Emissive)"| BLOOM["Selective HDR Bloom<br/>(Threshold 1.05 -> Soft Mip Pyramid)"]
    BLOOM --> TONE["AgX / ACES Filmic Tone Mapping<br/>+ Subtle Paper-Grain Vignette"]
    TONE --> OUT["Canvas Output (60 FPS @ 1080p)"]
```

---

### 3.1 Blackbody Thermal, Mill-Scale & Temper Interference Shader

The thermal shader is the centerpiece of *Ember & Vein*'s diegetic truth (`FR-SMT-01`, `FR-SMT-06`). Every metallic billet tracks a 1D/2D array of Kelvin temperatures (`300 K – 1700 K`) packed into a compact `R32F` / `RGBA16F` `DataTexture` (or per-vertex attribute `aTempK` interpolated across the billet segments).

#### A. Physical Blackbody Calibration Anchors (Canonical Alignment)
| Kelvin (`K`) | Physical / Craft State | Linear HDR RGB (`[R, G, B] * Intensity`) | Selective Bloom? |
| :--- | :--- | :--- | :--- |
| `300 – 720 K` | Cold / Black heat | `(0.0, 0.0, 0.0)` (no emission) | No |
| `750 K` | Faint dull red (barely visible in dark) | `(0.18, 0.01, 0.002)` | No |
| `920 K` | Dark cherry | `(0.65, 0.04, 0.004)` | No |
| `1073 K` | **Cherry red** (hardening critical zone) | `(1.35, 0.14, 0.01)` | Subtle halo (`>1.05`) |
| `1273 K` | **Bright orange** (ideal forging heat) | `(2.80, 0.72, 0.06)` | Warm bloom |
| `1473 K` | **Lemon yellow** (forge-welding approach) | `(4.60, 2.55, 0.42)` | Crisp bright glow |
| `1623 K+` | **Sparkling white / Burn threshold** | `(7.20, 5.90, 3.80)` | Intense core + spark shower |

#### B. Temper Color Thin-Film Interference LUT (`473 K – 603 K`)
After quenching into hard martensite, gentle reheating grows an iron-oxide (`Fe3O4`) interference film (`~35 nm` to `75 nm`). Rather than baking static textures, the shader reads the node's `aOxideThicknessNm` (monotonically incremented during post-quench heating) and evaluates an analytical/LUT interference tint over polished bare metal:

| Reheat Temp (`K`) | Oxide Thickness | Temper Name | Target Hex Tint | Metallurgical Meaning |
| :--- | :--- | :--- | :--- | :--- |
| `< 460 K` | `< 35 nm` | Bright steel | `#C7CBD1` | Untempered, glass-hard & brittle |
| `473 K` | `~40 nm` | **Pale Straw** | `#E8D690` | Chisels, razors, fine plane irons |
| `503 K` | `~46 nm` | **Golden Brown / Bronze** | `#C88D48` | Axe bits, knives, punches |
| `533 K` | `~53 nm` | **Purple / Violet** | `#7E4C8C` | Hammers, hardy tools, drift pins |
| `563 K` | `~62 nm` | **Deep Cornflower Blue** | `#3A64A8` | Springs, sword backs, tongs |
| `603 K` | `~72 nm` | **Peacock Blue / Ash Grey** | `#5D7682` | Over-tempered / spring-soft tough |

#### C. Pseudo-GLSL Implementation (Injected via `onBeforeCompile`)
```glsl
// Vertex -> Fragment varyings from 20Hz Thermal Solver
attribute float aTempK;       // Current node Kelvin [300.0 .. 1700.0]
attribute float aScaleMask;   // Flaking mill scale thickness [0.0 .. 1.0]
attribute float aOxideNm;     // Post-quench temper film [0.0 .. 80.0]
attribute float aClayMask;    // Differential clay coat [0.0 .. 1.0]

uniform sampler2D uBlackbodyLUT; // 256x1 RGBA16F precomputed Planck + AgX curve
uniform sampler2D uTemperLUT;    // 128x1 RGBA8 thin-film interference LUT
uniform float uColorAssist;      // 0.0 = pure diegetic, 1.0 = subtle isotherm edge tick

vec3 evalBlackbodyHDR(float tempK, float scaleThickness, vec2 uv) {
    float tNorm = clamp((tempK - 720.0) / (1680.0 - 720.0), 0.0, 1.0);
    if (tNorm <= 0.001) return vec3(0.0);

    // Sample precomputed Planck radiance curve (HDR linear values up to ~7.5)
    vec3 coreGlow = texture2D(uBlackbodyLUT, vec2(tNorm, 0.5)).rgb;

    // Flaking mill-scale mask: cool matte crust cracks open along Voronoi plates
    // revealing hotter incandescent core underneath, especially after hammer strikes
    float crackPattern = voronoiCracks(uv * 28.0);
    float scaleAtten = mix(1.0, mix(0.28, 0.92, smoothstep(0.18, 0.45, crackPattern)), scaleThickness);

    // Optional Color-Assist (FR-SYS-04): subtle pulsing hairline contour at 1073K & 1473K
    float isoCue = uColorAssist * (
        smoothstep(0.02, 0.0, abs(tempK - 1073.0) / 1073.0) * 0.35 +
        smoothstep(0.02, 0.0, abs(tempK - 1473.0) / 1473.0) * 0.55
    );

    return coreGlow * scaleAtten + vec3(isoCue);
}

vec3 applyTemperFilm(vec3 baseMetalAlbedo, float oxideNm, float polishedMask) {
    float u = clamp((oxideNm - 35.0) / 45.0, 0.0, 1.0);
    vec3 filmTint = texture2D(uTemperLUT, vec2(u, 0.5)).rgb;
    // Temper colors only show vividly on ground/polished metal, obscured by dark mill scale
    return mix(baseMetalAlbedo, baseMetalAlbedo * filmTint * 1.25, polishedMask * smoothstep(34.0, 40.0, oxideNm));
}
```

---

### 3.2 Painterly Surface & Stylized Ink-Crease Pipeline

To capture *Disco Elysium*'s tactile brushstroke richness and *Moebius*'s crisp structural clarity without breaking PBR lighting, we combine three lightweight shader treatments:

1. **Procedural Brushstroke Roughness & Micro-Normal Perturbation:**
   * A tileable `512x512` `RG8` directional brush-dab map (painted with elongated bristle strokes) is triplanar-sampled on masonry, plaster, and timber.
   * It perturbs `roughness` by `±0.14` and tilts the surface normal slightly (`0.08` strength) along brush strokes so grazing `1800 K` hearth light breaks into painterly dabs instead of uniform plastic highlights.
2. **Warm-vs-Cool Dappled Shadow Terminator:**
   * In the fragment lighting hook, instead of harsh `max(dot(N, L), 0.0)` falling straight into dead black, the terminator uses a soft wrapped curve `smoothstep(-0.12, 0.38, NdotL)` tinted by a cool shadow chromaticity shift (`mix(shadowSlate, vec3(1.0), wrapNdotL)`).
3. **Variable-Thickness Warm Sepia-Charcoal Ink Crease Pass:**
   * Rather than `BackSide` inverted hulls (which bloat silhouettes and fail on smooth billets), we render a lightweight post-pass reading **linear depth + view-space normals** from a WebGL2 Multiple Render Target (`MRT`) pass.
   * **Important Taste Rule:** Ink lines are **never `#000000`**, never uniform thickness, and fade gracefully with distance (`0.5 m` to `14.0 m`) and inside deep mine darkness so dark spaces stay atmospheric rather than cartoonish.

```glsl
// Screen-space Sobel Ink-Crease Fragment Snippet
uniform sampler2D tColor;
uniform sampler2D tNormalDepth; // RGB = encoded view normal, A = linear depth (m)
uniform vec2 uTexelSize;
uniform vec3 uInkColor;         // Warm sepia-charcoal linear (~#1E1815)

vec4 compositeInkPass(vec2 uv) {
    vec4 base = texture2D(tColor, uv);
    float centerDepth = texture2D(tNormalDepth, uv).a;

    // Fade ink smoothly past 12m so distant mountain ridges stay painterly & soft
    float distFade = 1.0 - smoothstep(4.0, 14.0, centerDepth);
    if (distFade <= 0.01) return base;

    // 4-tap Roberts Cross on view-normals & log-depth (4x cheaper than 9-tap Sobel)
    vec4 n0 = texture2D(tNormalDepth, uv + vec2(-uTexelSize.x, -uTexelSize.y));
    vec4 n1 = texture2D(tNormalDepth, uv + vec2( uTexelSize.x,  uTexelSize.y));
    vec4 n2 = texture2D(tNormalDepth, uv + vec2( uTexelSize.x, -uTexelSize.y));
    vec4 n3 = texture2D(tNormalDepth, uv + vec2(-uTexelSize.x,  uTexelSize.y));

    float normEdge = length(n0.rgb - n1.rgb) + length(n2.rgb - n3.rgb);
    float depthEdge = abs(n0.a - n1.a) + abs(n2.a - n3.a);
    depthEdge /= max(centerDepth * 0.08, 0.02); // Perspective-invariant silhouette threshold

    float crease = smoothstep(0.35, 0.85, normEdge * 0.9 + depthEdge * 1.1);
    // Keep bright glowing emissive cores (>1.2 luminance) free of dark ink outlines
    float lum = dot(base.rgb, vec3(0.2126, 0.7152, 0.0722));
    float emissiveProtect = 1.0 - smoothstep(0.95, 1.45, lum);

    float inkStrength = clamp(crease * distFade * emissiveProtect * 0.62, 0.0, 0.62);
    return vec4(mix(base.rgb, uInkColor, inkStrength), base.a);
}
```

---

### 3.3 Damascus / Pattern-Weld, Hammered Dimples & Grindstone Shaders

A forged blade or tool carries visual history (`FR-SMT-07`, Pillar 5: *Wabi-Sabi Provenance*):

1. **Hammered Dimple Normal Perturbation (`aHammerRoughness` / Impact Buffer):**
   * Each anvil strike stamps a subtle spherical-peen or flat-die dent into a low-res cylindrical UV normal offset (`128x64` per active billet) or procedural Voronoi-dimple layer weighted by `1.0 - aGroundMask`. Un-ground flats retain authentic hand-forged dimples and dark mill-scale; ground bevels wipe them smooth.
2. **Anisotropic Brushed Grindstone Streaks (`aGroundMask`):**
   * Grinding on the sandstone wheel aligns micro-grooves perpendicular to the blade axis. We perturb tangent-space roughness (`roughnessU = 0.16`, `roughnessV = 0.48`) or evaluate a fast Kajiya-Kay / Ward anisotropic specular highlight along the grind axis so polished bevels catch long, silky sparks of workshop light.
3. **Pattern-Weld / Differential Etch Shader (Milestone 2 + High-Carbon *Hamon*):**
   * **Folded Layers:** Driven by `foldCount` and `layerContrast` (e.g., high-Mn/C dark steel vs. wrought/low-C bright iron), a 3D domain-warped sine field (`sin(dot(p + fbm(p) * twist, layerNormal) * foldFreq)`) slices through the actual 3D bevel geometry—so grinding a fuller or bevel realistically reveals curved topographic contour rings, just like real Damascus!
   * **Clay *Hamon* (`aClayMask`):** Where clay paste insulated the spine during quench, slow cooling yields soft pearlite (`albedo: #6D737C`, etched darker), while the exposed fast-quenched edge turns bright hard martensite (`albedo: #BFC5CC`) bordered by a delicate misty *nioi* crystalline transition band.

---

### 3.4 Atmospheric Particles & Post-Processing Stack

All atmospheric particles use pooled `InstancedMesh` buffers with zero per-frame garbage collection:

| Effect | Geometry / Technique | Motion & Shader Behavior | Budget Cap |
| :--- | :--- | :--- | :--- |
| **Rising Hearth Embers** | `InstancedMesh` stretched quads (`128` max) | Analytic 3D curl-noise upward drift + buoyancy tied to bellows draft; cools from `#FFD478` (`1600 K`) -> `#D93814` -> ash fade. | `1` draw call |
| **Grind & Slag Sparks** | Velocity-aligned streak quads (`256` max) | Ballistic gravity + floor bounce; **carbon-sensitive branching**: low-C wrought iron sheds long dull orange streaks; high-C steel bursts into white-gold multi-forked stars! | `1` draw call |
| **Quench Steam Plumes** | Soft radial-painted billboards (`64` max) | Buoyant turbulent rise + horizontal spread; soft-particle depth fade (`smoothstep` against `tNormalDepth.a`) so plumes never intersect tubs with hard polygons. | `1` draw call |
| **Sunbeam Dust Motes & Mine Spores** | Faint alpha-blended point sprites (`180` max) | Slow Brownian drift inside smithy light shafts and miner lamp cone; invisible in deep shadow. | `1` draw call |

#### Post-Processing & Tone Mapping Rules
* **Tone Mapper:** `THREE.AgXToneMapping` (preferred in modern Three.js `r162+` for hue-preserving bright fire highlights—yellow-orange hot steel desaturates gracefully toward white instead of clipping to neon yellow/magenta like naive Reinhard, with `THREE.ACESFilmicToneMapping` as fallback).
* **Selective HDR Bloom:** Uses a 5-step mip-pyramid `UnrealBloomPass` (or `pmndrs/postprocessing` `BloomEffect` with `mipmapBlur: true`, `luminanceThreshold: 1.05`, `intensity: 0.42`, `radius: 0.55`). Because diffuse albedo and sky fill stay strictly `< 1.0` linear luminance, **only glowing steel (`> 1050 K`), hearth coals, sparks, and the oil lamp wick ever bloom**. No washed-out limewash walls, no glowing white paper.

---

## 4. Lighting & Shadow Budget (Browser 60 FPS)

To hold a locked `60 FPS` (`16.6 ms` frame budget) on integrated laptop GPUs (Apple M1, Intel Iris Xe, GTX 1650) at `1920x1080`, real-time shadow casting is strictly rationed (`01_prd.md` Section 8).

### 4.1 Strict Max 2 Shadow-Casting Lights Rule

| Scene Context | Shadow Caster Slot 1 (`1024x1024` PCFSoft) | Shadow Caster Slot 2 (`1024x1024` PCFSoft) | Non-Shadow Fill & Bounce Strategy |
| :--- | :--- | :--- | :--- |
| **Smithy & Homestead Yard** | **Sun / Moon `DirectionalLight`** (tight `22 m × 22 m` frustum snapped to texel grid around smithy/yard to prevent shadow shimmer) | **Hearth Mouth `SpotLight`** (angled downward/outward across anvil & work floor—projects crisp dynamic tool & billet shadows) | Sky/ground `HemisphereLight` + **Custom Forge-Glow Bounce Probe** (analytical warm upward point/hemisphere term in shader) |
| **Drift Mine Interior** | **Player Held Oil Lamp `SpotLight`** (`55°` inner / `80°` outer penumbra, `1950 K`, crisp cast shadows from shoring posts & rock overhangs) | **Fixed Drift Lantern / Torch `SpotLight`** (only the single nearest active wall lantern within `12 m`, cross-faded smoothly as player walks) | Low-intensity slate `HemisphereLight` (`0.06`) + local emissive falloff on wet hematite/water puddles |

> [!IMPORTANT]
> **Shadow Frustum & Update Throttling:** In the Smithy, when the sun moves slowly across the day cycle, Slot 1 shadow maps only re-render on geometry change or every `4` frames if sun angle delta `< 0.05°`, saving ~`1.2 ms` GPU time per frame on Intel Iris Xe.

### 4.2 Custom Forge-Glow Bounce Probe & Dual-Layer AO
Real smithies glow from beneath—the coal bed illuminates the underside of rafters, the smith's forearms, and the face of the anvil without needing expensive raytraced GI:
1. **Analytical Forge Bounce Uniform (`uForgePos`, `uForgePower`, `uForgeColor`):** Injected into the custom `MeshStandardMaterial` fragment shader. Computes an unshadowed, soft inverse-square distance falloff attenuated by an upward-biased normal wrap `clamp(dot(N, dirToForge) * 0.5 + 0.5, 0.0, 1.0)` and simple vertical plane occlusion against the stone hearth apron. Costs ~`8` ALU instructions per pixel and makes the whole workshop breathe in sync with every bellows pump!
2. **Baked Static AO + Dynamic Proximity AO:**
   * Static masonry, rafters, and terrain bake clean `1-channel` vertex AO (zero extra texture fetch!) at build/placement time.
   * Movable objects (buckets, anvils, hammers, ore carts, player boots) project a cheap **analytic capsule/disk proximity shadow** (`1` quad decal or shader distance check against floor `y = 0`) so nothing ever looks like it is floating.

### 4.3 Rendering & Memory Budget Breakdown

| Metric | Workshop Active Budget | Drift Mine Active Budget | Enforcement Mechanism |
| :--- | :--- | :--- | :--- |
| **Total Draw Calls** | `<= 220` | `<= 160` | `InstancedMesh` for fasteners, coal lumps, ore chunks, timber pegs, debris; `BatchedMesh` for static modular masonry |
| **Active Shadow Maps** | Max `2` (`1024²` each) | Max `2` (`1024²` each) | Dynamic Light Manager selects top-2 priority casters by distance & visibility |
| **Triangle Budget** | `<= 380k` tris | `<= 300k` tris | LOD0 near-field tools (`< 3 m`), LOD1 medium workshop (`3–18 m`), distant valley impostor ridges |
| **GPU Texture + Geo Memory** | `<= 180 MB` VRAM | `<= 150 MB` VRAM | Procedural LUTs (`1D`), `512²`–`1024²` KTX2/BasisU compressed maps, reused material atlases (`<= 450 MB` total browser heap) |

---

## 5. Camera, Framing & Diegetic Presentation

### 5.1 Ergonomics, Scale & Station Focus Transitions
* **Canonical Scale:** Player eye height `1.68 m`, standard anvil face height `0.78 m` (`0.90 m` below eye level—giving an intimate, natural downward `32°` working angle over the anvil horn and hardy hole).
* **Locomotion Mode:** `FOV 70°`, Pointer Lock enabled, subtle organic head-bob (`±0.014 m` vertical, `0.008 rad` roll—adjustable `0%–100%` in Accessibility settings).
* **Station Focus Mode (`E` or Click at Anvil / Hearth / Grindstone / Ledger):**
  * Camera smoothly glides via critically damped spring (`~0.35 s`) to a curated ergonomic framing (`FOV 52°`, centered slightly below eye line so the billet, tongs, and hammer arc occupy the golden lower-center third).
  * Pointer Lock releases cleanly (or switches to direct 3D drag-strike gesture) while `RMB` allows a `±18°` micro-orbit inspect tilt around the workpiece so the player can read hammer bevels and *hamon* polish from grazing light angles.
* **Impact & Heat Feedback:**
  * Heavy hammer blows trigger a crisp, damped `1.5 mm` camera impulse + brief `30 ms` tool follow-through recoil (disableable via Screen Shake toggle).
  * Looking closely into a `> 1450 K` white-hot forge tuyere triggers a subtle radial heat-haze UV shimmer (`0.002` amplitude Perlin ripple restricted to the hearth mouth frustum).

### 5.2 Zero-Clutter HUD & The Workshop Ledger
* **Default Viewport (`< 5%` UI coverage):**
  * Only a `4 px` brass-chalk center dot (expands subtly to a soft ring when hovering an interactive node like tongs, bellows handle, or cleavage crack).
  * Contextual control hints appear *only* as faint sepia-chalk glyphs in the bottom corner for new tools until mastered (toggleable off).
* **The Workshop Ledger (`Tab` or physical desk book):**
  * Opening the Ledger physically tilts the camera down onto a leather-bound rag-paper book (or smoothly opens its high-res 3D/canvas spread in front of the player).
  * **Visual Style:** Deckle-edged warm paper `#DFD3BA`, sepia-charcoal ink `#1E1815` fountain-pen diagrams, hand-drawn metallurgical phase sketches, red-ochre `#8A3B28` wax seal stamps on fulfilled Guild commissions, and pressed provenance rubbings of every completed blade's maker's mark and acoustic pitch note.

---

## 6. Procedural Web Audio API & Foley Design

Static `.wav` sound packs fail the moment a player forges a `420 g` short knife versus a `2.8 kg` maul, heats it to `1150 K` instead of `400 K`, or taps a hollow magnetite vein versus solid limestone. *Ember & Vein* synthesizes its core acoustic truth in real time using the **Web Audio API** (`AudioWorklet` + `BiquadFilter` modal banks + procedural noise generators + `ConvolverNode` impulse responses), keeping initial audio asset download under `2.5 MB`!

```mermaid
flowchart LR
    PHYS["Physics / Metallurgy Events<br/>(Impact Velocity, Mass kg, Temp K, Hardness HRC, Void Dist)"] --> PARAMS["Acoustic Parameter Mapper<br/>(f0 Shift, Modal Damping, Noise Mix)"]
    PARAMS --> MODAL["Modal Synthesis Bank (AudioWorklet)<br/>(8 Tuned Resonant Modes + Transient Click)"]
    PARAMS --> NOISE["Granular & Formant Noise Engine<br/>(Bellows Air, Quench Boiling, Rock Grit)"]
    MODAL --> CONV["Space ConvolverNode<br/>(Stone Smithy IR vs. Damp Mine Tunnel IR)"]
    NOISE --> CONV
    CONV --> COMP["Master DynamicsCompressor + Limiter<br/>(Ear-Safe Transient Control)"]
```

---

### 6.1 Modal Synthesis: Anvil, Billet & Rock Resonance (`FR-MIN-02`, `FR-SMT-05`, `FR-SYS-02`)

Every rigid strike excites a bank of `6–8` parallel resonant bandpass modes (`y[n] = Σ A_k * e^(-d_k * t) * sin(2π * f_k * t)`), triggered by a `1.5 ms` contact transient burst (hard steel-on-steel click vs. muffled leather/wood thud).

#### A. Metal & Anvil Acoustic Physics
* **Temperature Softening (`K`):** As iron heats past `900 K` into glowing austenite, Young's modulus drops and internal damping climbs sharply.
  * *Cold (`300 K`):* High `Q`, crisp bell-like ring (`decay ~ 1.4 s`), clear metallic overtones (`f_k = f_0 * [1.0, 2.76, 5.40, 8.93]`).
  * *Forging Heat (`1250 K`):* Fundamental drops `~18%`, high modes damp rapidly (`decay ~ 0.09 s`)—producing the unmistakable **dead, buttery, clay-like "thuck"** of hot steel ready to move!
  * *Hardened Martensite vs. Annealed:* Quenched martensite rings noticeably brighter and longer (`+12%` decay, sharper `3.5 kHz–6 kHz` file-bite screech when tested with a hand file!).
* **Mass & Anvil Zone Coupling:** Striking over the **sweet spot (anvil waist)** excites the deep cast/wrought body fundamental (`~420 Hz – 620 Hz`); striking the **thin tip of the horn** boosts high clangorous partials (`1.8 kHz – 4.2 kHz`).

#### B. Geological Rock Sounding (`FR-MIN-02`)
Tapping the mine wall with a geology hammer queries the SDF voxel neighborhood within `1.5 m`:
* **Solid Granite / Limestone:** Tight, dry, high-pitched `1.6 kHz` tick (`decay ~ 0.04 s`).
* **Hollow Seam / Fracture Void (`< 0.6 m` behind face):** Lower drum-like cavity resonance (`240 Hz – 480 Hz`, `decay ~ 0.18 s`)—signaling a clean cleavage plane ready for feather-and-wedge splitting!
* **Flooded Water Pocket (Tier 4+):** Wet, muffled low thud + subtle high-frequency fluid slosh tail.

### 6.2 Granular Bellows Airflow & Hearth Combustion
The hearth soundscape is a living **thermodynamic meter**:
1. **Leather Bellows Stroke:** Dual-layer filtered pink noise modulated by bellows handle velocity:
   * *Upstroke (Intake):* Soft low-passed leather creak (`180 Hz`) + gentle wooden flapper valve *clack* + airy suction sigh.
   * *Downstroke (Blast):* Pressurized rushing nozzle hiss (`900 Hz – 2.4 kHz` resonant bandpass) ramping linearly with nozzle airflow rate (`m³/s`).
2. **Charcoal Bed Combustion:** Crackle density (Poisson impulse stream of tiny micro-pops) and deep chimney draft rumble (`65 Hz – 140 Hz` brown noise) scale continuously with hearth Kelvin temperature (`800 K -> 1650 K`). High-sulfur unroasted ore emits an audible sharp, acrid sputtering hiss.

### 6.3 Multi-Stage Quench Acoustic Envelope
Plunging a hot billet into the quench tub triggers a real-time 3-phase synthesis curve driven by the billet's live surface node temperatures and the medium (`Water`, `Brine`, or `Quench Oil`):

| Phase | Surface Temp Range | Acoustic Synthesis Layer | Medium Differences |
| :--- | :--- | :--- | :--- |
| **1. Vapor Jacket (Leidenfrost)** | `> 1050 K` | Smooth, pressurized high-frequency whistle/hiss (`3.2 kHz – 6.5 kHz` bandpass noise) as steam blanket insulates steel. | **Water:** Loud hiss. **Brine:** Almost zero vapor phase (jumps straight to violent boil!). **Oil:** Deep muffled *whoomph* + brief surface flare-up crackle. |
| **2. Nucleate Boiling** | `600 K – 1050 K` | Aggressive chaotic broadband boil + random micro-implosion pops (`400 Hz – 2.8 kHz` granular bubble bursts). | **Brine:** Sharp, rapid metallic-sounding *shhh-CRACK* (fastest cooling, highest crack risk if overheated!). |
| **3. Convective Cooling** | `< 600 K` | Gentle decaying simmer (`250 Hz – 900 Hz`) with sparse slow bubbles fading into quiet tub water lap. | **Oil:** Warm, syrupy low-frequency gurgle (`180 Hz – 500 Hz`). |

### 6.4 Mine Soundscape & Environmental Reverb
* **Dual `ConvolverNode` Space Switching:**
  * *Smithy IR (`RT60 ~ 0.65 s`):* Stone walls + open timber rafters + yard air—warm low-mids, crisp early slapback off the anvil wall.
  * *Drift Mine IR (`RT60 ~ 1.35 s` scaling with tunnel depth):* Damp slate reflection, boosted `300 Hz – 1.2 kHz` tunnel resonance, attenuated ultra-highs (`> 6 kHz` absorbed by damp earth).
* **Timber Shoring Stress Warnings (`FR-MIN-04`):** When unsupported roof load approaches critical span (`> 75%` stress), physics emits **stick-slip wood-fiber creaks** (FM-modulated sawtooth micro-clicks pitched at `110 Hz – 380 Hz`) followed by tiny pebble trickle granules—giving the player an unmistakable `5–10 s` diegetic warning to drive a timber post before collapse.
* **Ambient Restraint:** Zero intrusive background orchestral loop. Soundscapes rely on highland wind over grass, distant stream trickle, crackling coals, and quiet nocturnal owls—reserving rare, sparse acoustic folk strings/hurdy-gurdy motifs strictly for Dawn arrival or completing a Master Guild commission.

---

## 7. Cross-Document Alignment Checklist
* **Scale & Ergonomics:** `1 unit = 1.0 m`, eye `1.68 m`, anvil `0.78 m` ([00_master_index.md](file:///C:/Users/guina/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/ce39f39c-f3d1-4f4f-90ce-4ed387d237fb/00_master_index.md)).
* **Thermal & Temper Ranges:** Blackbody `750 K – 1623 K+`, temper oxide `473 K – 603 K`, `20 Hz` fixed thermal step driving shader uniforms.
* **Browser Budgets:** `60 FPS @ 1080p`, max `2` shadow casters, `<= 220` workshop draw calls / `<= 160` mine draw calls, `<= 450 MB` heap, `< 20 MB` initial bundle ([01_prd.md](file:///C:/Users/guina/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/ce39f39c-f3d1-4f4f-90ce-4ed387d237fb/01_prd.md)).
* **Accessibility (`FR-SYS-04`):** Color-Assist thermal isotherm contour toggle, camera bob/shake sliders, clean audio limiter.
