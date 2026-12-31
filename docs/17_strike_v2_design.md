# Strike v2 and material failure: design

Status: written on 2026-12-13 against `main` at `4411a7d` and approved with the plan that schedules it, [16 · Replay fixes, strike v2 and material failure](./16_replay_fixes_and_strike_v2_plan.md), which records the decisions. Phases A (fluidity), B (widening) and C (damage and parting) are implemented; D to F describe proposed work. The measurements and prototypes below are from `4411a7d`, before any phase, except where marked as built (§4.3).

> The later [Journey forge](04_metallurgy_and_smithing_system.md#8-the-forge) includes bends and straight cuts on the hardy. Those features alone do not implement all the die and contact mechanics proposed here.

How to read the evidence:

- **Measured** means a throwaway vitest run against the code at `4411a7d`. The numbers are quoted here; the scripts were not kept.
- **Prototype** means the proposed laws applied on top of today's linear strike map in a throwaway test (exact for rectangular sections under a level die). Every prototype constant is listed in this document, so the runs can be rebuilt.
- **Source** means a web page found in this session, listed under [Sources](#sources). Textbook facts I could not re-check online are marked "from memory".

## 1. Summary of the recommendation

1. **One strike model.** A blow is a squeeze between an upper die (the hammer, with a shape, a yaw, a tilt and an aim across the bar) and a lower die (what the bar rests on). Each station under the dies is clipped by two planes, and the displaced area goes into width and length. The split follows one rule: metal flows toward the nearest free surface, so the contact patch's aspect ratio sets it. That single rule gives the face, the cross-peen across the bar (draws), the cross-peen along the bar (widens), the horn along the bar (spreads, as built) and the horn across it (draws).
2. **Fluidity.** Keep the temperature curve, which already has the right shape. Add strain-rate sensitivity, make carbon steepen the curve instead of stiffening the steel at every heat, add the friction hill so thin sections resist, and replace the 0.25 strain cap that today throws away the benefit of a hot heat.
3. **Failure.** One damage number per station, the existing `crack` field, accumulated by a normalised Cockcroft–Latham sum: strain × tension factor ÷ ductility. Ductility falls below a steel-dependent working floor. The bar parts when a web is driven through under a narrow die (always on) or when the damage reaches 1 (Real damage). The kept piece is the held side and the rest drops as an offcut, through the existing `remove` effect and `sever`.
4. **The 3 mm floor goes.** It is replaced by the friction hill, the parting rule and a 0.5 mm numerical floor.
5. **Six phases that ship separately.** A fluidity, B widening, C damage and parting, D the die squeeze (angled blows), E spine resampling (F8), F yaw (across the horn). A to C are small, run on today's strike, and answer the user's request and the widening complaint. D is the large M2 rewrite.
6. **Contracts.** Every change in A to F is additive. One versioned change is recommended: `SAVE_VERSION` 3, to rescale cracks saved under the old law.

## 2. Today's model, with measured numbers

### 2.1 What a blow does

`src/forge/strike.ts` runs on the **main thread** (`core/workpiece.ts` `store.strike` calls `forge.applyStrike`; `core/stations/effects.ts` then sends the worker only the strain array, the energy and a geometry summary). Measured: 13.8 µs per `applyStrike`, 181 µs per `writeMesh`. docs/07 §3.2 budgets a strike at under 0.4 ms.

For each station within three sigmas of the aim:

- weight `w = exp(−dx²/2σ²)`, with σ = 11 mm for the face and 4.5 mm for the peen (`HAMMERS` in `forge/tuning.ts`);
- strain `e = min(0.25, e0·w)`, where `e0 = 0.5·E / Σ(σ_flow·V·w)`;
- the section is mapped linearly: thickness × `exp(−e)`, width × `exp((1−a)e)`, length × `exp(a·e)`;
- `a` is 0.5 for the face and 0.8 for the peen; on the horn it is 0.2 and 0.4;
- a station at 25 mm long (`STRIKE.maxStationM`, four times its start) sends all further strain into width;
- no direction may go below 3 mm (`STRIKE.minThicknessM`).

The hammer's tilt and its aim across the bar exist in `game/hammering.ts` (`tiltRad`, `acrossM`) and are drawn in the HUD, but `game/stations/anvil.ts:354` builds the blow from `atM`, `rollRad`, `energyJ` and `hammer` only. Neither reaches the forge.

Measured, one 90 J face blow on fresh 24 mm stock (mild steel):

| Heat | Peak strain | Thickness | Width | Length gained |
| --- | --- | --- | --- | --- |
| 1000 K | 0.042 | 23.00 mm | 24.51 mm | 0.59 mm |
| 1200 K | 0.114 | 21.42 mm | 25.41 mm | 1.60 mm |
| 1300 K | 0.187 | 19.92 mm | 26.35 mm | 2.65 mm |
| 1400 K | 0.250 (capped) | 18.69 mm | 27.20 mm | 4.17 mm |
| 1500 K | 0.250 (capped) | 18.69 mm | 27.20 mm | 5.21 mm |

**Finding: the strain cap hides the heat.** A heavy face blow is capped from 1400 K and a heavy peen blow from 1200 K (peen at 1200, 1300, 1400 K: 0.250 each). Above that, a hotter bar moves no more under the aim. The playtesters pulled the bar at about 1232 K (docs/15), and the model gave them little reason to go hotter.

### 2.2 Flow stress

`flowStressPa` in `src/forge/flow.ts`: `320 MPa × (1 + 0.9·C) × (1 + 0.45·wh) × exp(−4.2·clamp((T−650)/850))`. There is no strain-rate term.

| Heat | Mild (0.2 % C) | High-carbon (0.8 % C) |
| --- | --- | --- |
| 850 K | 140.6 MPa | 204.9 MPa |
| 1000 K | 67.0 | 97.6 |
| 1200 K | 24.9 | 36.3 |
| 1400 K | 9.3 | 13.5 |
| 1473 K | 6.5 | 9.4 |

Against real steel:

- **The shape is right.** With a hot-working activation energy of about 300 kJ/mol (Source 1) and a stress exponent near 5 (from memory), the Arrhenius ratio between 1200 K and 1473 K is about 3.1 and between 1073 K and 1473 K about 6.2. The game gives 3.8 and 7.2.
- **The level is a game gain.** Real plain-carbon steel at hammer strain rates is in the order of 100 to 200 MPa at 900 to 1000 °C and 40 to 80 MPa at 1200 °C (from memory; I found no table to cite). The game is roughly six times softer, and its heaviest blow (90 J) is about 2.4 times a strong one-handed blow (1.5 kg at 7 m/s is 37 J; Source 9 gives the arithmetic). docs/15 already says the game moves several times more metal per joule. I recommend keeping that gain.
- **Carbon is wrong in direction at high heat.** High-carbon steel is 46 % stiffer at every temperature. Source 1 reports that carbon raises the activation energy (300 to 355 kJ/mol), which means a steeper curve, not a constant offset.

### 2.3 The user's test: the cross-peen at one spot

Measured at a constant 1300 K, 90 J blows on one station:

| Technique | Result |
| --- | --- |
| Peen, no turning | reaches 3.00 mm at blow 9; every blow after blow 15 does nothing. The section ends as a 3.00 × 48.00 mm fin, 25.00 mm long, area 25.0 % of stock |
| Face, no turning | reaches 3.00 mm at blow 9; ends 3.00 × 67.89 mm after 119 blows |
| Either, a quarter turn between blows | ends about 13 × 11 mm at the 25 mm cap, area 25.0 % of stock, after 400 blows |

So today the bar can never break and can never neck. The 25 mm cap fixes the smallest area at a quarter of the stock, and the 3 mm floor fixes the smallest thickness. Blows past that are silent no-ops.

### 2.4 Widening

Measured at 1300 K, 90 J, working stations 30 to 47 down to a mean 6.5 mm (the Spatula guide's tip is 63.6 × 6.47 mm):

| Technique | Blows | Mean width | Length | Spatula fit |
| --- | --- | --- | --- | --- |
| Face, bar flat on the face | 33 | 46.8 mm | 300 → 413 mm | 42.1 % |
| Peen, bar flat on the face | 67 | 31.2 mm | 300 → 512 mm | 20.9 % |
| Face, bar along the horn | 32 | 69.3 mm | 300 → 337 mm | 49.5 % |
| Peen, bar along the horn | 51 | 52.9 mm | 300 → 380 mm | 54.1 % |

This confirms the spatula player's dead end. On the face, both hammers lengthen at least as much as they widen. The horn's spread (F7) works, but no player found it.

### 2.5 Damage

`src/sim/damage.ts` `applyStrikeDamage`, in the worker:

- work hardening grows only on blows below 850 K (`TEMP_K.plasticFloor`), and hot blows relieve it;
- `crack += e × 4 × (hardened + veryCold)`, where `hardened` starts at work hardening 0.6 and `veryCold` is 1 below 750 K;
- carbon does not appear in the crack law.

Measured, 90 J face blows on one spot at a held temperature:

| Heat | Mild: blows to crack 1.0 | High-carbon: blows to crack 1.0 |
| --- | --- | --- |
| 600 K | 28 | 40 |
| 700 K | 23 | 33 |
| 800 K | 31 | 45 |
| 840 K | 27 | 39 |
| 900 K | never (forged to 3.00 mm, crack 0.000) | never |

**Finding: high-carbon steel cracks later than mild steel.** It is stiffer, so each blow strains it less, and nothing else in the law depends on carbon. That is backwards.

**Finding: cracks have no effect on forging.** The replay's knife player finished with `maxCrack` 0.89 and no penalty. Cracks grow at a quench only with Real damage on (`sim/phases.ts`), and burnt steel crumbles only with Real damage on (`forge/crumble.ts`, burn above 0.3, at most 40 % of the area per blow). The mesh already draws damage as dark fissures (`render/billetView.ts`, `aDamage` = max of crack and burn per station).

### 2.6 Thin sections chill

Measured in the worker, from 1400 K, whole bar on the anvil or in still air:

| Section | On the anvil to 1073 K | On the anvil to 850 K | In air to 1073 K |
| --- | --- | --- | --- |
| 24 × 24 mm | 41.4 s | 84.1 s | 91.6 s |
| 30 × 6 mm | 18.9 s | 37.8 s | 43.9 s |
| 48 × 3 mm | 11.2 s | 22.4 s | 27.8 s |
| 12 × 3 mm | 9.8 s | 19.7 s | 24.8 s |

The thermal model already makes a thin section lose its heat four times faster. Nothing has to be added for "thin sections chill fast"; the failure law only has to read the temperature.

### 2.7 Pace

Measured with the test suite's greedy smith (one-blow lookahead, 90 J, constant heat):

| Guide | Heat | To 25 % | To 50 % | Best reachable | Blows used |
| --- | --- | --- | --- | --- | --- |
| Knife | 1200 K | 12 | 29 | 66.3 % | 47 |
| Knife | 1400 K | 5 | 13 | 67.9 % | 24 |
| Spatula | 1200 K | 10 | 21 | 74.7 % | 43 |
| Spatula | 1400 K | 4 | 9 | 71.8 % | 20 |

The greedy smith gains 2.0 to 3.6 % per blow over its first 20 blows. The replay's knife player gained about 1 % per blow: 70 blows over 8 heats for 37 %, about 9 blows a heat. The sword player got 4 to 8 blows a heat.

### 2.8 Shape, cuts and saves

- `BilletShape` (`contracts/billet.ts`): 48 stations, 16 outline points each, `ds`, `section`, `offset`, optional taper and `cutEdges`. The mesh lofts rings at slab centres (`forge/mesh.ts`), so a taper between stations is drawn smoothly.
- `planCut` (`forge/cut.ts`) clips sections for Bevel and Slope, and `trim` keeps the tang side (at least 16 cm) and re-spreads the 48 stations by splitting the longest. The cut-off end vanishes.
- `sever(shape, atM, keep)` in `forge/bench.ts` (the M6 saw) cuts through anywhere and keeps either side, with exact volume. This is the operation a break needs.
- The `remove` effect replaces the shape and sends the worker `cut` with `source` (the old station each new station came from); finish, holes and the tong bite follow in `core/workpiece.ts`.
- A save holds the shape and `SimRestore.bar.crack` and `burn`. `SAVE_VERSION` is 2.

## 3. Question 1: fluidity

### Options

| Option | What | Verdict |
| --- | --- | --- |
| F-a. Retune the constants | Keep the law, change numbers | Does not add rate or fix carbon |
| **F-b. Extend the law** | Same exponential in temperature; carbon steepens it; a strain-rate factor; the friction hill applied in the strike | **Recommended** |
| F-c. Full Sellars–Tegart sinh law | `ε̇ = A·sinh(ασ)ⁿ·exp(−Q/RT)` with fitted constants | Same behaviour as F-b over the forging range, harder to tune, and the fitted constants have no physical basis beyond Q (Source 1) |

### Recommended law

```
σ(T, C, ε̇, wh) = σ0 · (1 + kC·C·carbonFade(T)) · (1 + kH·wh)
               · exp(−decay·(1 + dC·max(0, C − 0.2)) · t01(T))
               · (ε̇ / ε̇ref)^m(T)
```

- `t01`, `σ0`, `decay` and `kH` as today, so mild steel at the reference rate stays within 8 % of today (prototype: 24.5 against 24.9 MPa at 1200 K, 6.0 against 6.5 MPa at 1473 K).
- `dC = 0.3`: carbon steepens the curve (activation energy rising with carbon, Source 1).
- `carbonFade` runs from 1 at 1000 K to 0.25 at 1450 K: carbon strengthens cool steel and barely matters in hot austenite (from memory: Wray's 1982 measurements on plain carbon austenite).
- `m(T)` runs from 0.02 at 850 K to 0.17 at 1250 K. The hot value is about 1/n for dislocation climb (Source 1; n ≈ 5 from memory).
- `ε̇ = v / h`: hammer speed over the section's thickness under the die, with `v = √(2E/m_hammer)`. `ε̇ref` is a heavy blow on stock, so today's numbers stay the baseline.
- The rate argument is optional and defaults to the reference rate, so a caller that does not pass one gets no rate effect. `bend.ts` passes a low rate: bending is slow, so a set-down gets slightly easier.

Applied in the strike, not in the flow law:

- **Friction hill.** The average die pressure on a thin section is `σ·(1 + c/4h)`, with `c` the shorter side of the contact patch and `h` the thickness (sticking friction, Source 8). Stock under the face: 1.25. A 6 mm blade: 2.25. A 3 mm blade: 3.5. `STRIKE.efficiency` rises from 0.5 to 0.625 so a blow on stock is unchanged.
- **The strain cap.** Raise `maxStrain` from 0.25 to 0.35 in phase A. In phase D it becomes a cap on die closure.

### What changes in one blow (prototype, 90 J face blow)

| Steel | Section | Heat | Today | Proposed |
| --- | --- | --- | --- | --- |
| Mild | 24 × 24 | 1200 K | −2.58 mm | −2.07 mm |
| Mild | 24 × 24 | 1400 K | −5.31 mm (capped) | −5.38 mm |
| Mild | 30 × 6 | 1200 K | −1.33 mm (capped) | −0.73 mm |
| Mild | 30 × 6 | 1400 K | −1.33 mm (capped) | −1.77 mm |
| Mild | 30 × 3 | 1200 K | 0 (floor) | −0.42 mm |
| High-carbon | 24 × 24 | 1000 K | −0.69 mm | −0.74 mm |
| High-carbon | 24 × 24 | 1400 K | −4.54 mm | −7.09 mm |
| High-carbon | 30 × 6 | 1000 K | −0.53 mm | −0.29 mm |

In words:

- hot steel moves more than today, because the cap no longer hides it;
- a thin section resists, so the last millimetres are slow instead of ending at a wall;
- high-carbon steel is soft at a yellow heat and stiffens fast as it cools, and it burns 132 K sooner (`burnPointK`), so its window is narrow, as smiths describe it (Source 3).

Prototype flow stress, MPa (24 mm section, then 3 mm):

| Heat | Mild today | Mild proposed | High-carbon today | High-carbon proposed |
| --- | --- | --- | --- | --- |
| 1000 K | 67.0 | 68.1 / 79.8 | 97.6 | 72.7 / 85.2 |
| 1200 K | 24.9 | 24.5 / 33.5 | 36.3 | 19.8 / 27.2 |
| 1400 K | 9.3 | 8.7 / 12.3 | 13.5 | 5.2 / 7.4 |

The high-carbon numbers at high heat are softer than I would ship. `dC` and the fade need tuning against a target such as "equal at 1350 K".

## 4. Question 2: breaking and failure modes

### 4.1 What real steel does

| Mode | Real behaviour | Source |
| --- | --- | --- |
| Driven through | A hot cut or fuller thins a web until the piece is cut nearly through, then it is broken or twisted off. Smiths stop before the tool meets the hardy | 6 |
| Worked too cold | Below the forging range the steel is stronger and tears. 1095 is forged from about 1150 °C down to 815 °C. Mild steel "can be forged fairly cold"; higher carbon cracks more readily at low heat | 3, 4, 5 |
| Edge cracks | Friction makes the free sides of an upset bulge, and the bulge carries secondary tension. Kuhn's fracture line: surface tensile strain at fracture falls with a slope of −½ against the compressive strain | 7 |
| Thin sections | They cool faster, so the edge is below the range while the body still glows; forum reports tie blade cracks to working the thin edge too cold | 5 |
| Hot shortness, burning | Sulphide films melt at the grain boundaries at red heat; overheated steel burns. Both exist in the game as `burn` | 3 |

### 4.2 The criterion

| Option | What | Verdict |
| --- | --- | --- |
| B-a. Thickness limit only | The bar parts below a set thickness | No temperature, no carbon, no cracks |
| B-b. Strain to failure per blow | Compare each blow's strain with a limit | No memory: many light cold blows never break anything |
| **B-c. A damage sum** | Normalised Cockcroft–Latham: accumulate `strain × tension ÷ ductility`, fail at 1 | **Recommended.** It fits one number per station, and the number already exists |
| B-d. Section-resolved damage | Damage per outline point | Would localise edge cracks, but needs a new N × R field in the contract, the worker and the save |

Recommended, per station and per blow:

```
ΔD = e · τ / ε_f
```

**Tension factor τ**: the share of the blow's strain that appears as tension at a free surface. It stands in for the tensile stress in Cockcroft–Latham's integral (Source 2) and is computed from geometry the forge already has.

```
τ = τ0                                           well-supported compression (0.05)
  + (1 − a) · clamp((b/h − 4) / 12)              spreading a thin, wide section: edge cracks
  + a · clamp(1 − A_i / A_neighbour)             thinning a neck against its neighbours
  + bend term (phase C): hinge angle / 2 on the station a set-down bends
```

`a` is the elongation share, `b/h` the section's width over thickness, `A` the section area.

**Ductility ε_f**: the strain to failure under full tension.

```
ε_f = [ cold(C)·blue(T) + (hot(C) − cold(C)) · w(T, C)² ]
      · (1 − 0.6·wh) · (1 − burn)² / (1 + 0.25·(grain − 1)) · (1 − 0.95·martensite)

hot(C)  = 6 − 2.5·C          cold(C) = max(0.08, 1.2 − 1.1·C)
w       = clamp((T − (floor(C) − 150)) / 150)
floor(C) = forgeFloorK(C)                  mild 850 K, high-carbon 1000 K (727 °C, docs/16 Decisions 3)
blue(T) = 0.6 between 480 and 720 K, else 1
```

- The working floor rises with carbon. This is the steel-dependent floor that docs/15 R6 left out, and the knife player asked for ("High-carbon below about 750 C should read as cooling or too cold").
- Burn, coarse grain and martensite all exist in the worker already. A burnt section fails early (hot shortness). A hardened blade struck cold cracks.
- Strain rate is left out of ductility. It is in the flow stress, and one more factor here would not be visible.

Prototype ductility: mild 5.5 from 850 K up and 0.59 at 700 K; high-carbon 4.0 from 1073 K up, 2.0 at 1000 K, 0.32 at 850 K, 0.19 at 700 K.

**The state is the existing `crack` field.** It is already per station, in the snapshot, in the save and in the shader. Its meaning stays "crack damage, 0 to 1". Only the law that fills it changes:

- below 0.3 it is incubation: invisible, and it anneals out above the recrystallisation heat with the same time constant as work hardening (4 s);
- from 0.3 to 1 it is a visible crack, permanent;
- at 1 the station parts (with Real damage).

### 4.3 Parting

Two triggers:

1. **Driven through.** Under a die no longer than 12 mm on its short side (the peen, a hardy, a chisel, an anvil edge), a station whose thickness along the blow falls under 1.2 mm parts. This is geometry, not damage: the player cut the bar.
2. **Fracture.** `crack` reaches 1.

Prototype, the user's test with the real thermal model (90 J, one blow a second, the spot on the anvil):

| Steel | Start | Die | Result |
| --- | --- | --- | --- |
| Mild | 1450 K | Peen across | parts at blow 10, driven through at 1.08 mm, 1206 K, damage 0.32 |
| Mild | 1250 K | Peen across | parts at blow 17, driven through at 1.19 mm, 903 K, damage 0.31 |
| High-carbon | 1450 K | Peen across | parts at blow 9, driven through, damage 0.42 |
| High-carbon | 1250 K | Peen across | parts at blow 14, driven through, 933 K, damage 0.52 |
| Mild | 1250 K | Face | no break in 80 blows; 2.34 mm at 544 K, damage 0.64 |
| High-carbon | 1250 K | Face | fractures at blow 52, 2.55 mm thick, 672 K |
| High-carbon | 1450 K | Face | fractures at blow 57, 1.20 mm thick, 423 K |

That is the behaviour the user described. The peen driven into one spot goes through in 9 to 17 blows. A flat face flattens mild steel into a sheet that does not break. High-carbon steel hammered on after it has gone black breaks.

**Measured as built (phase C on the phase A and B law, high-carbon floor 1000 K).** These come from the real worker and the forge, at 90 J, one blow a second, aimed at 0.2 m. "Whole span" means the anvil carries the free span (coverage 0.2 to 1, a bar lying flat); "spot" means only the struck spot is on the anvil (coverage 0.6 to 0.75). Volume drift at the part is under 1e-8 in every row. The harness was a throwaway, like the measurements in §2.

| Steel | Start | Die | Whole span | Spot only |
| --- | --- | --- | --- | --- |
| Mild | 1450 K | Peen across | parts at blow 12, through at 1.06 mm, 1193 K, damage 0.18 | blow 11, through |
| Mild | 1250 K | Peen across | parts at blow 24, through at 1.19 mm, 838 K, damage 0.14 | blow 18, through at 1115 K |
| High-carbon | 1450 K | Peen across | parts at blow 11, through at 1.19 mm, 1232 K, damage 0.26 | blow 11, through |
| High-carbon | 1250 K | Peen across | fractures at blow 36, 1.26 mm, 670 K | blow 21, through at 1082 K |
| Mild | 1250 K | Face | no break in 80 blows (1.81 mm, 518 K, damage 0.78); fractures at blow 97, 474 K | no break in 80 |
| High-carbon | 1250 K | Face | fractures at blow 65, 2.42 mm, 640 K | blow 68 |
| High-carbon | 1450 K | Face | no break in 80 (damage 0.97, 601 K); fractures at blow 85, 1.19 mm, 405 K | no break in 80 |

The 1450 K rows and all the face rows behave as the prototype did. The 1250 K peen rows take longer than the 8 to 20 blows aimed for, for two reasons:
- The phase A friction hill slows the last millimetres.
- At 25 mm stations, the thinned station stalls near 2.4 mm by blow 9. As it lengthens, its centre walks off the peen's footprint, and the peen starts on the neighbour at 5.95 mm.

The second is station resolution, which phase E's resampling addresses. So `PART.throughM` stays at the physical 1.2 mm rather than being raised to hide it (1.5 mm would bring mild at 1250 K to about blow 19). Re-measure these rows after phase E.

As built, phase C departs from the text above in these places:
- **Bend term:** a hinge counts angle/2 as its own strain in full tension on the hinge station. It is not multiplied into τ, because a cantilever hinge sits off the blow, where the blow's strain is 0.
- **Through rule:** the station's slab must overlap the upper die's contact length. A lower die counts as narrow only over a hardy, since nothing yet labels the anvil face's end edge across the bar (phase F or M4).
- **Ductility heat:** ductility reads the surface heat, where cracks open. Flow stress keeps its surface and core blend.
- **Where the bar is cut:** at the held-side face of the parted station, so the failed station falls with the offcut. For a `through` part, the cut walks from the parted station toward the held end while the stations are still thinner than `PART.throughM` along the blow, and goes at the held face of that run. For a fracture, the run is the stations this blow takes to crack 1. No parted state stays on the kept end, so the next blow there does not part it again. The cut is always on a station face, where `sever` is exact. With the tang kept, a tapered end slab falls whole. A part at the held end's own station leaves nothing to keep and is refused ("nearly through").
- **Annealing:** incubation anneals out under 0.3 whichever law filled it.

### 4.4 What replaces the 3 mm floor

| Today | Proposed |
| --- | --- |
| No direction below 3 mm; blows there are no-ops | The friction hill makes each further blow do less: a 3 mm section under the face takes 3.5 times the pressure |
| | Under a narrow die the web parts at 1.2 mm |
| | A numerical floor of 0.5 mm keeps the geometry valid (the bench tools already allow 0.45 mm in `cut.ts`) |
| `reachableTarget` and `bend.ts` read `minThicknessM` | They keep reading 3 mm, renamed in the comment as "the thinnest a hammer finishes cleanly". Guides stay as they are |

### 4.5 What a break does to the workpiece

| Option | What | Verdict |
| --- | --- | --- |
| **K-a. Keep the held side; the rest is an offcut** | `sever(shape, atM, keep = grip.end)`, applied through the existing `remove` effect. The offcut is a prop that falls, glows and cools, and is not a workpiece. It drops nearly straight down: it lies on the anvil if any of its length is over it, or else falls to the floor beside it, where it bounces | **Recommended.** It is what trim and the saw do, and what M4's hot cut needs |
| K-b. Two workpieces | The offcut can be picked up and worked | There is one `Workpiece` in the store and in the save. Multiple pieces are M8 |
| K-c. A notch, never a break | The crack removes section but the bar holds | Does not answer the request |

Details for K-a:

- `sever` moves from `forge/bench.ts` to its own `forge/sever.ts`, since the anvil should not reach into the bench module.
- The worker's `cut` command already carries heat, damage and phases across by `source`.
- `core/workpiece.ts` `remove` already remaps finish and holes and slides the tong bite.
- A new effect, `offcut`, tells the world and the audio what fell (length, section, heat). It is cosmetic and not saved.
- If the kept side would be shorter than the tongs can hold, the break is refused the way `sever` refuses today (`Too little left to keep`): the blow leaves a deep crack and a remark instead. This is rare, since the aim cannot go within 3 cm of the jaws.
- The new end is drawn as bare metal through the existing `trimmed` flags.

### 4.6 How it shows

| Channel | What |
| --- | --- |
| Mesh | The fissures already drawn from `aDamage`. Phase C weights them toward the thin edge of the section (a per-vertex factor computed in `render/billetView.ts` from the outline), so an edge crack looks like one |
| Remarks | Below the forging heat (`StrikeResult.cold`), keyed `cold` every 8 s: *"A dead clink. Too cold: it moves little and may crack — back to the coals."* The blow is never refused; it moves less. At damage 0.3: *"Hairline cracks along the edge. It is too cold for this steel: back to the fire."* At 0.7: *"The crack is opening."* On a driven-through break: *"The tip parts and falls: you drove the peen through."* On a fracture: *"It snaps. Worked too cold."* With Real damage off, at 1: *"That would have broken it."* |
| Advice line | Below the floor: *"Too cold here: it moves little and may crack. Reheat"*. The anvil's stats label still reads "Too cold". The cooling band (`game/guidance.ts` `HeatTier`) reads the steel's floor, so high-carbon steel says *"Cooling: strike now, then reheat"* from 1075 K (its 1000 K floor plus 75 K) instead of 925 K. Under a narrow die, when the next blow at the power key in use could part the web: *"A hair from parting here."* It shows with a guide and in Freehand, where it is the only line. The threshold is the thinnest web under the die (the stations its contact length overlaps). It is compared with `PARTING_WEB_M` in `game/guidance.ts`, which holds, per key and peen yaw, the thickest web one full blow drives under 1.2 mm, hot. `tests/parting-web.test.ts` measures that through the forge, on a thin spot driven by any die (the face, either peen; on the face or with no rest given) and then struck by either peen at each key: 1.7 mm at keys 1 and 2 and 1.8 mm at key 3, either yaw (measured 1.700, 1.626 along at key 1, and 1.702 mm). It cannot go higher: one blow takes at most `STRIKE.maxStrain`, so it parts no more than 1.2 mm × e^0.35 ≈ 1.70 mm. A full 90 J blow cannot part a 3.5 mm web, so the threshold stays under the 3 mm a hammer finishes. That warning goes before the cooling words, because a hot web in the cooling band still parts. Only *"Too cold"* comes before it. Near the guide, when a trial blow at the key in use (through the forge, on a copy of the bar) would carry the station past it, the line says *"Press 2 for a lighter blow: a full 90 J one goes past the guide here"*, or *"Tap it, a short wind-up"* when every key would, before it names a die or a turn. When the tap's own trial goes past too and the line would hand over to the face, it names the face instead (round 4 review: the tap left Spatula station 30 thin, the face dresses it); elsewhere the tap stays, because falling through on every such tap left more stations thin. The anvil keeps those trials between frames (`createNextBlow`, `core/stations/nextBlow.ts`): it strikes afresh when the bar's shape, the aim station, the die, the roll, the rest, the key, the guide or the steel changes, and otherwise every `TRIAL_REFRESH_S` (0.25 s) for the metal's heat. The trials strike one bar kept for them. |
| Sound | A cracked bar rings dead: the impact's ring decay scales with `1 − crack` (`audio/impacts.ts`). A snap and a clatter on the break |
| Dev readout | `crack` and `burn` are already printed (`core/readouts.ts`) |

### 4.7 Gating

| Option | Verdict |
| --- | --- |
| Everything behind Real damage | The user's own test (the peen driven through) would do nothing by default |
| Everything always on | Reverses the 2026-12-07 decision for every player |
| **Split** | **Recommended** |

- **Always on:** the new damage law, the marks, the remarks, the sound, and parting when a web is driven through. Driving a tool through a bar is cutting, and M4 depends on it.
- **Real damage only:** fracture at damage 1, as crumbling and quench-crack growth are today. With it off, damage stops at 1 and is visual, which keeps the 2026-12-07 decision.

## 5. Question 3: M2 scope and one strike model

### 5.1 The model

```
upper die  = hammer shape (face or peen) + yaw + tilt across + aim along and across
lower die  = what each station rests on (StrikeRest: surface kind, clearance) + the bar's roll and tilt
for each station under both dies:
    clip the outline by the upper die's plane and by the lower die's plane
    displaced area ΔA → spread share S into width, 1 − S into length (volume exact, as today)
closure    = how far the dies close, solved so the plastic work equals the blow's usable energy
S          = f(contact length along the bar / contact width across it)
```

Rules that fall out of it:

| Technique | In the model |
| --- | --- |
| Flat blow | Both planes level: on a rectangular section this is exactly today's linear map |
| Bevel | The hammer plane is tilted (`hammer.tiltRad`, already an input): the struck edge thins, the far edge does not. Rolling the bar a little lets the anvil cut the lower bevel at the same blow, as smiths do (Source 10) |
| Wedge or taper | The tongs are raised (`pose.tiltRad`, already an input) and the hammer mirrors the angle, so the gap between the dies widens along the bar. Stations nearer the tip are squeezed more |
| Half-face blow | The die covers part of the footprint, along (over the heel or step edge, as built) or across (the aim across the bar, `hammer.acrossM`) |
| High spots first | A rigid die meets the tallest station first. Dressing with the face flattens bumps instead of thinning everything in proportion |
| Cross-peen across the bar | Short contact along, long across: S ≈ 0.28, it draws |
| Cross-peen along the bar | Long contact along, narrow across: S ≈ 0.74, it widens |
| Horn along the bar | The lower die is narrow across: it spreads (replaces the two `hornElongation` constants) |
| Horn or anvil edge across the bar | The lower die is short along: it draws. Needs yaw (phase F) |
| Hot cut (M4) | A lower or upper die that is a sharp wedge, with cut faces flagged fresh. Parting is the rule in 4.3 |
| Failure | τ reads the same `a`, `b/h` and area ratio the squeeze computes |

**The spread rule.** `S = clamp(0.14 + 0.36·r − 0.054·r², 0.1, 0.9)` with `r = min(contact along / contact across, 3.3)`. This is the form of Tomlinson and Stringer's spread coefficient for flat-tool forging, quoted from memory. Sources 7 and 11 confirm the concept (spread rises with the bite ratio; metal flows toward the nearest free surface) but not the coefficients, so treat them as tuning. Prototype values:

| Die | 12 mm bar | 24 mm bar | 48 mm bar |
| --- | --- | --- | --- |
| Face (30 × 38 mm contact) | 0.70 | 0.51 | 0.39 |
| Peen across (10 × 32 mm) | 0.40 | 0.28 | 0.25 |
| Peen along (32 × 10 mm) | 0.74 | 0.74 | 0.74 |

On 24 mm stock the face and the peen land on today's 0.5 and close to today's 0.2 spread. The new behaviour is that a wide bar spreads less under the face, which is why a spatula cannot be finished with flat blows.

**Closure split between the dies.** Both dies press with the same force, so the one with the smaller bearing area sinks in. A bar lying flat has its whole underside bearing, so only the hammer's side moves until its contact is as wide. A bar standing on a corner is flattened from below as well.

### 5.2 How to widen

1. **Turn the peen along the bar.** In the game the bar lies along the anvil and the smith stands at its side, so a cross-peen's edge naturally runs along the bar. Source 12 says exactly this: holding the tang in tongs, "a cross pein will widen the blade and the straight pein will lengthen it". Today's `peen` behaves as the drawing orientation only. Proposal: `R` cycles face → peen across (draws) → peen along (widens).
2. **The horn along the bar**, as built.
3. **The advice line names both.** *"34 mm too narrow here: R, the peen along the bar, spreads it."* The dead-end line *"no blow gives both back"* gains a way out: *"cut it back or start a new bar"*.

Prototype, same test as 2.4:

| Technique | Blows | Mean width | Length | Spatula fit |
| --- | --- | --- | --- | --- |
| Face | 45 | 42.8 mm | 300 → 433 mm | 37.0 % |
| Peen across | 33 | 34.1 mm | 300 → 494 mm | 24.5 % |
| **Peen along** | 34 | **64.2 mm** | 300 → 350 mm | **54.6 %** |

The peen along the bar reaches the Spatula's 63.6 mm width at 6.4 mm thick.

### 5.3 Pace

Real smithing, by hand: a knife takes 10 to 15 heats and 20 to 30 minutes, and the bevels alone take six heats or more (Source 13). At a blow a second for 20 to 30 seconds a heat, that is several hundred blows, from stock already near the blade's section.

The game: the greedy smith reaches the Knife's best fit in 24 to 47 blows from 24 mm square stock, and the players took 70 blows over 8 heats to reach 37 %. A rough check on the work agrees: the game's steel is about six times softer and its blows are up to 2.4 times stronger than real ones (2.2), so the game forges in the order of ten times faster per blow than a real smith.

So metal per blow is not too low, which is also what docs/15 concluded. The drag has three causes, all measured:

| Cause | Evidence | Change |
| --- | --- | --- |
| Blows that undo each other | The players gained about 1 % a blow; the greedy smith gains 2.0 to 3.6 %. Fit fell from 37 % to 28 % for the knife player | Directional dies (5.1, 5.2): the player chooses width or length instead of getting half of each |
| The guides stop short | Best reachable fit 66 % (Knife) and 75 % (Spatula) today | Prototype with the three dies and today's 25 mm cap: 80.6 % and 85.9 %. Spine resampling (phase E) removes the cap |
| Heat buys nothing above 1300 K | The strain cap (2.1) | The cap is lifted (3). A blow at 1400 K then moves about 2.5 times what a blow at 1200 K does on stock, so a good heat is rewarded |

Prototype greedy pace with the proposed laws (25 mm cap kept, 90 J):

| Guide | Heat | To 50 % | To 75 % | Best | Blows |
| --- | --- | --- | --- | --- | --- |
| Knife | 1200 K | 24 (today 29) | 40 | 80.6 % | 53 |
| Knife | 1400 K | 8 (today 13) | 14 | 82.8 % | 23 |
| Spatula | 1200 K | 20 (today 21) | 33 | 85.9 % | 46 |
| Spatula | 1400 K | 7 (today 9) | 11 | 86.4 % | 17 |

Proposed pace target: **a blade blank in about 100 blows and 5 to 6 heats** for a player who follows the advice line. That is two to three times fewer heats than a real smith and several times fewer blows, and it is what the prototype's greedy numbers allow with a human's waste on top.

Not recommended: raising `STRIKE.efficiency` beyond the hill's compensation. The plateaus are geometric.

One limit on this evidence: the players were agents driving a headless browser. Their 4 to 9 blows a heat may be partly the harness's latency. The cooling model allows about 19 s above cherry for a 6 mm blade on the anvil (2.6), which is about 19 blows at the hammer's 0.97 s full swing (`HAMMERING` in `game/hammering.ts`). A human run should confirm blows per heat before any change to the swing timing.

## 6. Question 4: interactions

| Topic | Finding and proposal |
| --- | --- |
| **25 mm station cap** | Phases A to D keep it. With it, a necked station still ends as a wide fin, but the parting rule reads thickness, so the break works. Removing the cap needs resampling (below) |
| **F8, spine resampling** | Re-cut the 48 stations by length after a blow stretches them. No new field is needed: strikes conserve each station's volume, so a guide can be sampled by cumulative volume fraction instead of by station index, and that is identical for any piece that has only been struck. The worker needs a new `resample` command, because `cut`'s integer `source` cannot merge two stations and conserve heat. Holes, finish and `cutEdges` remap by the same weights. I recommend taking it out of M3 and shipping it as phase E: it does not need the curved centreline, and M3 is simpler if it arrives first |
| **M4 hot cuts** | M4 reduces to: a tool rack, two die shapes (hardy from below, chisel from above), the fresh-face flag on their clip, and the cold-cut rule. The squeeze (phase D), the parting rule and the offcut (phase C) are shared |
| **M3 bending** | The set-down already returns each hinge's angle (`bend.ts`). Phase C feeds `angle / 2` into τ, so setting down a cracked cold tip can snap it. M3's true bends use the same term |
| **Save format** | No new saved field in A to F. `crack` is already saved. A break goes through `remove`, which a save already handles. See 7.3 for the one recommended version bump |
| **Guide band, `reachableTarget`** | Unchanged in A to D (the 3 mm practical limit stays). In E the area floor (`volume / maxStationM`) goes, the Knife's tip becomes reachable, and the fit of existing pieces shifts because `STOCK_FLOOR_M2` changes. The `cut` mark and its advice then apply only below the 3 mm limit |
| **`game/guidance.ts`** | The header comment promises "half of that strain into the other axis… the peen four fifths into length". It must be rewritten with the dies. New advice for widening (5.2), for parting and for the steel's floor (4.6). `HeatTier` takes the floor from a new `workableFloorK(carbonPct)` beside `burnPointK` |
| **Holes** | `holesAfterStrike` keeps a hole round. A break or a resample goes through `remapHoles`, which exists |
| **Surface finish** | Today a strike keeps edge `j` as edge `j`. A clipped outline is re-slotted, so phase D's `StrikeResult` carries `slots` and the store calls the existing `remapFinish`. `resampleCorners` flags a clipped edge as a fresh cut face (prototype: 6 of 16 edges flagged after a bevel); a hammer blow must not, so it gains a flag |
| **Performance** | Blows run on the main thread at 13.8 µs. The squeeze costs more: the prototype measured 37 µs for one `clipOutline` plus `resampleCorners`, which allocate. With about 11 stations and two dies, a blow that resamples once per station and die is about 0.8 ms, over the 0.4 ms in docs/07 §3.2. Proposal: an allocation-free `clippedArea` for the closure solve, one resample per touched station at the end, and either an allocation-free `resampleCorners` or a budget of 1 ms per blow (a blow lands at most about once in 0.3 s) |
| **Outline resolution** | The prototype's two-sided bevel used 6 corners, stayed convex and kept volume to 1.3e-6 %. docs/09 asks to measure 24 points in M2. Changing `BILLET.radial` changes every saved array length, so it is a versioned change; do it only if a measurement fails |
| **Tests pinned to the linear map** | `tests/forge.test.ts` (22 cases), `handling.test.ts` (43) and `bend.test.ts` (28) pin today's numbers. A to C keep the map and change constants, so only number pins move. D must hold "a level blow on a rectangular section equals the old map" as a test |

## 7. Contracts

### 7.1 Additive changes

| Contract | Change | Phase |
| --- | --- | --- |
| `contracts/constants.ts` | `workableFloorK(carbonPct)`, beside `burnPointK` | A |
| `contracts/billet.ts` | Optional `StrikeInput.die { yawRad; tiltRad; acrossM; pitchRad }`. Absent: today's blow for that `hammer`. `HammerKind` is unchanged: a turned peen is the same head | B (yaw), D (tilt, across, pitch) |
| `contracts/billet.ts` | Optional `BilletMaterialState.crack`, `burn`, `grain`, `martensite` (the forge reads them for ductility; absent means sound steel) | C |
| `contracts/billet.ts` | Optional `StrikeResult.damage` (ΔD per station), `partAt` (station) and `partCause: 'through' \| 'fracture'` | C |
| `contracts/billet.ts` | Optional `StrikeResult.slots` (N × R, as in `remove.slots`) | D |
| `contracts/sim.ts` | Optional `crackDelta: Float32Array` on the `strike` command. Present: the worker adds it and skips its own cold-crack law. Absent: today's law, so old callers and tests behave as before | C |
| `contracts/sim.ts` | New command `{ type: 'resample'; geometry; edges: Float32Array }` (new station boundaries in old station units); the worker mass-weights every per-station field. Starts a new generation, like `cut` | E |
| `contracts/station.ts` | New effect `{ type: 'offcut'; lengthM; areaM2; tempK }` | C |
| `contracts/handling.ts` | Optional `BarPose.yawRad` | F |
| `contracts/presentation.ts` | None expected; remarks and `AnvilReadout.advice` exist | |

### 7.2 Semantic change (no type change)

`BilletShape`: "a station is a fixed slice of material" becomes "stations are re-cut along the bar" in phase E. Types, lengths and the save shape are unchanged. A version 2 save loads as it is and is resampled at the next blow.

### 7.3 Versioned change (recommended)

`SAVE_VERSION` 3 in phase C. The crack law changes meaning in practice: under the old law a bar reaches crack 1.0 in 23 to 45 cold blows with no consequence, and the replay's knife ended at 0.89. Loaded under the new law with Real damage on, such a bar would part at the next blow. Migration, in the pattern of `migrateV1` in `game/save.ts`: `crack ← 0.3 × crack`. An old fully cracked bar loads as just visibly cracked. About 30 lines and a test.

## 8. Module placement

| Layer | Module | What |
| --- | --- | --- |
| contracts | as in 7 | |
| forge | `flow.ts` | The extended flow law (A) |
| forge | `tuning.ts` | `DIES` (contact lengths, crown), `FRACTURE`, `PART`; `HAMMERS` shrinks to what the dies do not cover (A to D) |
| forge | new `fracture.ts` | `ductility`, `tension`, `damageOf(blow)`; pure, next to `flow.ts` (C) |
| forge | new `sever.ts` | `sever` moved out of `bench.ts`; `bench.ts` imports it (C) |
| forge | new `dies.ts` | Die planes per station from the pose, the contact patch, `spreadShare` (B, D) |
| forge | `section.ts` | `clippedArea` without allocation; a no-fresh flag on `resampleCorners` (D) |
| forge | `strike.ts` | B and C add to today's loop. D replaces the map with the squeeze |
| forge | new `resample.ts` | Spine resampling and the weights every consumer uses (E) |
| forge | `patterns.ts` | Guides by volume fraction; `reachableTarget` without the area floor (E) |
| sim | `damage.ts` | Takes `crackDelta`; anneals damage under 0.3; the old cold-crack law stays only for a command without it (C) |
| sim | `simCore.ts` | The `resample` command (E) |
| game | `hammering.ts` | The peen's yaw in `HammerState`; `R` cycles three (B) |
| game | `stations/anvil.ts` | Builds `die`; decides a break into `remove` + `offcut` + remark, reading Real damage through the existing port (B, C, D) |
| game | `guidance.ts` | Advice and the steel's heat tier (A, B, C) |
| game | `save.ts` | The version 3 migration (C) |
| core | `stations/effects.ts`, `workpiece.ts` | Pass `crack`, `burn`, `grain`, `martensite` from the snapshot into the blow; apply `offcut`; `remapFinish` after a strike with `slots` (C, D) |
| render | `billetView.ts` | Edge-weighted fissures (C) |
| world | new offcut prop in `effects.ts` or `props.ts` | Falls, glows, cools, fades (C) |
| audio | `impacts.ts` | Dead ring with damage; snap and clatter (C) |
| ui | `anvilDraw.ts` | The footprint of the turned peen and of the tilted face in the section view (B, D) |

Two things do not fit cleanly today, and both are named so they can be decided:

1. **The damage law is split between layers.** Flow stress lives in the forge and damage in the worker. The new law needs geometry the worker never sees, so the forge computes each blow's increment and the worker keeps the total. This follows the crumble precedent (the main thread reads `snapshot.burn` and changes the shape). The cost is one stale frame at most: the blow reads the latest snapshot, as it already does for temperature.
2. **There is nowhere for a second piece.** The offcut is cosmetic until M8.

## 9. Phases, sizes and sequence

| Phase | Ships | Size | Depends on |
| --- | --- | --- | --- |
| **A. Fluidity** | Extended flow law, the strain cap lifted, the friction hill, the steel-dependent cooling band in the HUD | S, about 250 lines with tests | — |
| **B. Widening** | `StrikeInput.die.yawRad`, the patch-aspect spread on today's map, `R` cycles three, HUD footprint, advice that names the technique | S to M, about 400 lines | A (the hill uses the patch) |
| **C. Damage and parting** | `fracture.ts`, `crackDelta`, annealing, marks, remarks, sound, `sever.ts`, `offcut`, the 3 mm floor replaced, bend damage, save version 3 | M, about 700 lines | A, B |
| **D. Die squeeze** | Two-plane clip, closure solve, tilt and across aim wired, the taper by tong tilt, half-face across, `slots`, performance work, the 24-point measurement | L, about 1,200 lines and most of `forge.test.ts` rewritten | B, C |
| **E. Spine resampling (F8)** | The cap removed, guides by volume fraction, the `resample` command, hole and finish remap | L, about 800 lines | D |
| **F. Yaw** | `BarPose.yawRad`, the contact solver across the anvil, drawing across the horn and the edges | M to L, about 600 lines in `game/contact.ts` and `pose.ts` | D |

Recommended order: A, B, C, D, E, F. A to C are about 1,350 lines, need no rewrite, and deliver the user's request (the bar breaks), fluidity, and the fix for the widening dead end. D delivers the wedge and the bevel, the free-chisel player's complaint. The laws written in A to C (`flow`, `fracture`, `dies.spreadShare`) are separate modules that D calls unchanged; about 150 lines of glue in `strike.ts` are rewritten in D.

The alternative is D first, so nothing in `strike.ts` is written twice. It delays the break and the widening behind the largest and riskiest piece.

Delegation, following the project's working rules: the lead freezes the contract additions in 7.1 before each phase. A and B suit one agent (well specified). C touches forge, sim, game, core, render, world and audio: the forge and sim law for one strong agent, the presentation (marks, sound, prop) for another, and the lead keeps the save migration and the Real damage gate. D is one strong agent, with an adversarial review before merge, as docs/09 requires for the forge rewrite.

## 10. Test plan

**A. Fluidity**
- Without a rate argument the rate factor is exactly 1, and mild steel stays within 8 % of today's flow stress at every heat from 850 to 1500 K. The existing strike tests that pin numbers are re-pinned once, in this phase.
- Carbon: high-carbon and mild steel cross at the tuned heat; high-carbon is stiffer below it and softer above.
- A 90 J blow at 1400 K moves more than at 1300 K on stock (today both are capped for the peen).
- Friction hill: the strain of equal blows falls monotonically as a section thins from 12 to 1 mm; no section goes below 0.5 mm in 1,000 seeded blows.
- The anvil label's cooling band starts at the steel's floor plus 75 K for both grades.

**B. Widening**
- Peen along the bar: width strain over length strain above 2 on 24 mm stock; peen across: under 0.5.
- The 2.4 test as a regression: the peen along the bar reaches 60 mm at 6.5 mm thick within 40 blows.
- `die` absent: every existing strike test passes unchanged.
- The spread share is continuous in the bar's width (no step when the bar passes the die's width).
- Volume drift under 0.1 % over 1,000 seeded blows with mixed dies (docs/09's exit check).

**C. Damage and parting**
- Ductility table: monotone in temperature above the blue range, lower for high-carbon at every heat below 1100 K.
- The 2.5 test reversed: at 800 K high-carbon steel reaches damage 1 in fewer blows than mild steel.
- At 900 K mild steel forged to 3 mm stays under damage 0.3 (hot work does not crack).
- The user's test (4.3) with the real thermal model: the peen parts the bar in 8 to 20 blows; the kept piece plus the offcut equal the volume before the blow.
- Real damage off: damage stops at 1, no fracture, the driven-through break still happens.
- Damage under 0.3 anneals above 1000 K; above 0.3 it never falls.
- A break keeps the held side for both grips, remaps holes and finish, slides the tong bite, and the worker's heat follows `source`.
- A break that would leave too little to hold is refused with a remark.
- Save: a version 2 save with crack 0.89 loads with 0.267; a version 3 save round-trips; a break followed by save and reload gives the same piece.
- `crackDelta` absent: the worker's old law, so `tests/sim.test.ts` holds.
- e2e: at the anvil, drive the peen through a hot bar and check the bar is shorter, an offcut exists and the remark shows.

**D. Die squeeze**
- A level blow on a rectangular section equals the old map to float precision.
- Equal-energy centre and edge blows give distinct outlines (docs/09).
- A tilted sequence produces a wedge: 12 blows a side at 15° give a symmetric six-corner section, convex, volume exact.
- Raised tongs and a level aim give a taper: thickness falls monotonically toward the tip over the footprint.
- A rigid die: a bump two stations wide is flattened before its neighbours thin.
- Finish follows `slots`: a ground face stays ground on the edges the blow did not touch, and no hammered edge is flagged as a fresh cut.
- Normals stay finite and no outline inverts over 1,000 seeded blows with random tilt, roll and aim.
- Time per blow under the agreed budget, measured in the test.

**E. Spine resampling**
- Volume, heat energy and damage are conserved by a resample to 1e-6.
- A struck-only piece reads the same guide marks before and after a resample.
- A taper drawn to a point: no station longer than twice the mean; the Knife's tip is marked reachable.
- Holes stay at the same place in the material.

**F. Yaw**
- The M1 exit check (same gestures at 30, 60 and 144 Hz give the same pose) with yaw.
- A bar across the horn draws: length strain over width strain above 2.

**Every phase:** typecheck, the unit suite, the production build, the Chromium e2e suite, and a replay of the five playtesters, compared on blows per heat, fit per blow and the widening dead end.

## 11. Open questions for the user

1. **Should a break be gated by Real damage?** Recommendation: split it. Driving a tool through the bar always parts it. Fracture from damage needs Real damage. Marks, warnings and sound are always on.
2. **Should Real damage default to on?** Recommendation: leave it off for now. The warnings ship first, and the default can change after a playtest shows players read them.
3. **What happens to the offcut?** Recommendation: it falls as a prop and cannot be picked up until M8 brings more than one piece.
4. **Which side is kept?** Recommendation: the side in the tongs, always.
5. **Order: A, B, C first, or the die squeeze first?** Recommendation: A, B, C first.
6. **Take spine resampling (F8) out of M3 and ship it as phase E?** Recommendation: yes.
7. **Pace target.** Recommendation: a blade blank in about 100 blows and 5 to 6 heats, keeping the roughly tenfold speed-up over real forging. Thinner stock for blades (a flat bar) would cut it further and is closer to what smiths start from, but the guides are drawn against the 24 mm bar, so I would leave it for later.
8. **Bump the save to version 3 to rescale old cracks?** Recommendation: yes, in phase C.
9. **How is the peen turned?** Recommendation: `R` cycles face, peen across, peen along. The alternative is a separate key that turns the hammer.
10. **Hammer angle for tapers.** Recommendation: the hammer mirrors the tongs' tilt automatically, so raising the tongs forges a taper. A manual control can come later.
11. **Outline points, 16 or 24.** Recommendation: stay at 16 unless phase D's measurement shows a crisp edge cannot be held. Going to 24 is a save migration and should ride with version 3 if it is wanted.
12. **Strike time budget.** Recommendation: 1 ms per blow in docs/07 §3.2 for the squeeze, with the allocation-free clip.

## Sources

Found in this session:

1. Hot-working activation energy of plain C-Mn steels rising with carbon from 300 to 355 kJ/mol; flow controlled by dislocation climb; the hyperbolic-sine model and its limits. Search results from [core.ac.uk 41779981](https://core.ac.uk/download/41779981.pdf), [Schindler, AMM 2021](https://journals.pan.pl/Content/117808/PDF/AMM-2021-1-28-Schindler.pdf), [USQ, low-carbon steel flow curves](https://research.usq.edu.au/item/yw63z/hot-deformation-studies-on-a-low-carbon-steel-part-1-flow-curves-and-the-constitutive-relationship), [De Gruyter htmp-2014-0108](https://www.degruyterbrill.com/document/doi/10.1515/htmp-2014-0108/html). I read the search summaries, not the full papers (the first returned HTTP 403).
2. Cockcroft–Latham and its critical value depending on temperature and strain rate: [Lin et al., 42CrMo](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC3925567/), [rotary compression calibration, 2020](https://link.springer.com/10.1007/s00170-020-04943-5), [PMC8037589](https://pmc.ncbi.nlm.nih.gov/articles/PMC8037589).
3. Forging ranges and red shortness: [1095 working sequence](https://noonsknives.blogspot.com/p/aisi-1095.html), [Forging temperature, Wikipedia](https://en.wikipedia.org/wiki/Forging_temperature), [Red-short carbon steel, Wikipedia](https://en.wikipedia.org/wiki/Red-short_carbon_steel).
4. Working below the range risks cracking and tearing: [Carpenter Technology, forging difficult alloys](https://www.carpentertechnology.com/blog/forging-difficult-alloys).
5. Smiths on cold work and thin edges: [iforgeiron, cracking](https://www.iforgeiron.com/topic/54716-cracking/), [iforgeiron, forging heat for high carbon](https://www.iforgeiron.com/topic/125-what-colortemp-do-you-forge-high-carbon-steel/), [bladeforums, surface fractures](https://www.bladeforums.com/threads/surface-fractures-and-cracks-on-blades.1873671).
6. Hot cutting, stopping short and breaking off: [iforgeiron blueprint BP1007](https://www.iforgeiron.com/index2.html/blueprints/uri-hofi-series/bp1007-how-to-use-the-hot-cut-r188/), [iforgeiron, hot cut hardy](https://www.iforgeiron.com/topic/25962-hot-cut-hardy-what-it-is-and-how-its-used/).
7. Barrelling, flow toward the nearest free surface, and Kuhn's fracture line of slope −½: [forging chapter notes](https://www.scribd.com/document/338869582/Ch06-pdf), [ASTM STP, 1978](https://store.astm.org/stp30054s.html), [upsetting surface cracks](https://hrcak.srce.hr/en/221124).
8. Friction hill and the average pressure `Y′(1 + a/2h)` for plane-strain upsetting: [NPTEL module 3, lecture 3](https://archive.nptel.ac.in/content/storage2/courses/112106153/Module%203/Lecture%203/MF_Module_3_Lecture_3_Quiz_Key.pdf).
9. Hammer energy arithmetic and the anvil's efficiency: [alt.crafts.blacksmithing thread](https://groups.google.com/g/alt.crafts.blacksmithing/c/T4tfz2AsPc4), [The physics of anvils](https://cba47.wildapricot.org/resources/Documents/Technical_Documents_Page_Files/techdocs_thephysicsofanvils.pdf). No measured hand-blow energies were found.
10. Bevel forging on the anvil's edge, equal blows a side: [ABS, Introduction to Bladesmithing](https://www.americanbladesmith.org/wp-content/uploads/2020/11/Saviano-Intro-to-Bladesmithing.pdf), [Storm the Castle, forging a knife](https://stormthecastle.com/blacksmithing/blacksmithing-a-knife/forging-a-knife-part-2.htm).
11. Spread coefficient and bite ratio: [mechanical forging notes](https://www.scribd.com/document/121922813/Mechanical-Forging), [McMaster thesis](https://macsphere.mcmaster.ca/bitstream/11375/6276/1/fulltext.pdf). The polynomial's coefficients were not confirmed.
12. The peen's direction: [bladeforums, cross pein vs straight pein](https://www.bladeforums.com/threads/cross-pein-vs-straight-pein.1826626), [MIT OCW 3.A04, hammers](https://ocw.mit.edu/courses/3-a04-modern-blacksmithing-and-physical-metallurgy-fall-2008/pages/forging/hammer2/) ("to lengthen the metal in one dimension only").
13. Time to forge a knife: [knifedogs, how long to forge a blade](https://www.knifedogs.com/threads/how-long-to-forge-a-blade.16521) (10 to 15 heats and 20 to 30 minutes by hand; six heats or more for bevels).

From memory, not re-checked: Cockcroft and Latham (1968), *Ductility and the workability of metals*; Sellars and Tegart on the hyperbolic-sine law; Tomlinson and Stringer (1959) on spread in flat-tool forging; Wray (1982) on carbon and the flow of austenite; Dieter, *Mechanical Metallurgy*, for the stress exponent and the friction hill; and the real flow-stress levels quoted in 2.2.
