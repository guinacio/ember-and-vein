# M5 · Steel and heat treatment

Status: shipped in #7 on 2026-12-13 (Track B, branch `m5/heat-treatment`). The two stock grades describe Free forge. For Journey’s variable composition see [smelting and smithing](04_metallurgy_and_smithing_system.md).
Parent plan: [End-to-end smithing plan](./09_end_to_end_smithing_plan.md), milestone M5. Track rules: [Parallel tracks](./11_parallel_tracks.md).

Steel that hardens, tempers and fails the way plain carbon steel does. The worker gains a phase model per station; the smithy gains a second stock, a magnet, an oil pot and a temper plate; two settings (time scale, real damage) appear on the title screen; saves move to version 2.

## 1. Metallurgy model

### 1.1 Where it runs and what it tracks

The model runs in the worker (`src/sim/phases.ts`, called from `SimEngine.step()` after the thermal and damage steps). It follows the **surface shell** of each station: that is what a file bites, what shows temper colour, and what a quench cools fastest. The core shell keeps only its temperature. A 24 mm bar quenched in oil therefore stays soft at the surface (~39 HRC: fine pearlite), as real plain carbon steel does, while a 4 mm blade hardens (~61 HRC).

Per station:

| Field | Range | Meaning |
| --- | --- | --- |
| `austenite` | 0..1 | Austenite fraction (hot, or retained after a quench) |
| `martensite` | 0..1 | Martensite fraction, tempered or not |
| `softHV` | HV | Hardness of the rest (ferrite, pearlite, bainite), a running fraction-weighted mean |
| `temperP` | K | Hollomon–Jaffe tempering parameter of the martensite, reached since it formed (it stays 0 until martensite is present) |
| `filmP` | K | The same parameter for the oxide film, which grows only out of the quench |
| `incubation` | ≥ 0 | Scheil sum of `dt / t_start(T)` since the station last left the austenite field |
| `msLowK` | K | Lowest temperature reached below Ms since austenitizing (Koistinen–Marburger is athermal) |
| `peakAustenite` | 0..1 | Highest austenite fraction since the last transformation cycle ended |
| `grain` | 0.8..4.5 | Prior austenite grain size index, 1 = as supplied (docs/04 §7.1) |
| `normalized` | count | Full austenite → pearlite cycles completed |
| `warp` | 0..1 | Warp tendency from flat plunges; 1 ≈ 12° of bend (docs/04 §7.3). M3 turns it into a bend |

The soft fraction is `1 − austenite − martensite`, so it is not stored.

### 1.2 Critical temperatures (K)

| Quantity | Formula | 0.2 % C | 0.8 % C | Source |
| --- | --- | --- | --- | --- |
| Ac1 | 1000 | 1000 | 1000 | Eutectoid 727 °C, rounded as in docs/04 §7.2 |
| Ac3 | `max(Ac1, 1183 − 203·√C)` | 1092 | 1001 | Andrews (1965), carbon term; Mn, Si terms dropped |
| Curie | 1043 | 1043 | 1043 | Ferrite loses ferromagnetism at 770 °C |
| Ms | `800 − 380·C` | 724 | 496 | Two-point fit to published Ms of 1020 (~450 °C) and 1080 (~220 °C) |

### 1.3 Heating: austenite forms

Above Ac1 the equilibrium austenite fraction is `A_eq = clamp((T − Ac1) / (Ac3 − Ac1))` (1 when Ac3 ≈ Ac1). Austenite approaches it first-order with `τ_γ = 2 s · exp(−(T − Ac1) / 60 K)`, so a station soaks for a couple of seconds just above Ac1 and transforms in well under a second far above it. New austenite is taken from martensite and the soft phase in proportion. If the station sits in the intercritical range with more austenite than `A_eq` (it cooled back into it), ferrite reforms toward `A_eq` with `τ = 8 s`.

Austenitizing resets the history the new austenite does not inherit: `incubation = 0`, `temperP = 0`, `msLowK = Ms`.

Tempering needs martensite to act on: `temperP` grows only once the station holds martensite. Otherwise a hold before any forms (an intercritical soak of mild steel, a slack quench's stop in the pearlite range) would count as tempering for martensite made later (M5 review: mild steel water-quenched from 1045 K read 10 HRC softer than from 1050 K).

**The magnet test falls out of this.** A station attracts the magnet in proportion to its ferromagnetic fraction, `(1 − austenite) · smoothstep(Curie, Curie − 40, T)`. High-carbon steel stops pulling just as it becomes austenite (Ac3 ≈ 1001 K is below Curie, so the pull fades with the austenite). Mild steel stops pulling at Curie while it is still only half austenite (Ac3 = 1092 K), which is the real limitation of the magnet test on low-carbon steel and the lesson in the docs/09 demo.

### 1.4 Cooling: pearlite by additivity

Below Ac1, austenite decomposes diffusionally on a simplified C-curve (the same shape as the docs/09 demo):

```
t_start(T) = t_nose(C) · exp(((T − 820 K) / 90 K)²)        t_finish = 10 · t_start
t_nose(C)  = 0.15 s + 0.30 s · clamp((C − 0.2) / 0.6)        (0.15 s at 0.2 % C, 0.45 s at 0.8 % C)
```

The nose sits at ~820 K. Its time is set by the continuous-cooling result it has to give, not read off an isothermal diagram: as first planned (1.0 s, the 1080 TTT nose), constant-rate cooling of 0.8 % C reached 50 % martensite at 35 K/s, and the 24 mm stock hardened to 58 HRC in oil. At 0.45 s, eutectoid steel cooled at a constant rate gives ~1 % martensite at 35 K/s, ~40 % at 70 K/s, ~80 % at 140 K/s and ~89 % (all but the retained austenite) at 400 K/s. That matches the eutectoid CCT diagram, which is essentially all pearlite below ~35 °C/s, and docs/04 §7.4, where nodes cooling slower than 70 K/s go to pearlite or bainite (M5 review). Mild steel's ferrite nose is much shorter. Because `t_finish / t_start` is the same at every temperature, the curve is isokinetic and Scheil additivity is exact: the transformed fraction of the parent austenite is

```
X(q) = 1 − exp(−0.01005 · q^n),  n = ln(ln 0.01 / ln 0.99) / ln 10 = 2.66,   q = Σ dt / t_start(T)
```

which gives 1 % at `q = 1` (start) and 99 % at `q = 10` (finish) (JMAK with additivity, Cahn 1956). Each step converts the fraction `(X(q₁) − X(q₀)) / (1 − X(q₀))` of the austenite that remains, so martensite taking some austenite in the same quench does not break the bookkeeping.

The product's hardness depends on where it formed, which is what separates annealed from normalized steel:

```
s = clamp((1000 K − T) / 180 K)                    pearlite fineness, 0 coarse at Ac1 … 1 fine at the nose
HV_soft(C, T) = HV_coarse + (HV_fine − HV_coarse) · s                          for T ≥ 820 K
HV_soft(C, T) = HV_fine + (HV_bainite − HV_fine) · clamp((820 − T) / (820 − Ms))  below the nose (bainite)
HV_coarse = 103 + 109·C    HV_fine = 117 + 380·C    HV_bainite = 213 + 433·C
```

Fixed points (0.8 % C): coarse 190 HV (annealed 1080 is ~180–190), fine pearlite 421 HV (~43 HRC), lower bainite 559 HV (~53 HRC). With the faster nose, air cooling a forged section transforms hotter, so fine pearlite is a little harder than first planned (342 → 380 per % C) and the fineness is referenced to Ac1, to keep the normalized blade at ~27 HRC (published normalized 1080 is ~293 HB, ~30 HRC). New soft phase is mixed into `softHV` by fraction. Fresh stock is fully annealed: `softHV = HV_coarse`.

Decomposition runs at any temperature below Ac1, including below Ms, where the curve is so slow that retained austenite survives a short temper, as it does in a real shop temper.

### 1.5 Martensite: Koistinen–Marburger

Below Ms, when a station cools past its previous low `msLowK`, the austenite that remains transforms by the fraction `1 − exp(−0.011 · (msLowK − T))` (Koistinen and Marburger 1959), and `msLowK = T`. Done incrementally this equals the closed form for any cooling path, and reheating below Ms does not transform anything twice. With Ms = 496 K, a 0.8 % C quench to 293 K leaves ~10 % retained austenite.

To resolve a water quench (hundreds of K/s against a 0.05 s tick), the phase step subdivides a tick linearly in temperature whenever the surface moved more than 10 K, capped at 12 sub-steps.

### 1.6 Hardness

Hardness mixes linearly in Vickers (the usual rule of mixtures, e.g. Maynier et al.), then converts to Rockwell C with the ASTM E140 table. Below 238 HV (20 HRC) the scale extends linearly at 0.158 HRC/HV, as `SimSnapshot.hardnessHRC` already documents.

```
HV = austenite · 250 + martensite · HV_tm(C, P) + soft · softHV
HV_m(C)     = 220 + 1500·C − 780·C²   (C ≤ 0.83)       489 HV at 0.2 %, 921 HV at 0.8 % (after Krauss 1999)
HV_tm(C, P) = HV_coarse + (HV_m − HV_coarse) · g(P)
```

As built, the softening `1 − g(P)` is weighted by `√(C / 0.8)`: low-carbon martensite has little carbon to precipitate, so a mild-steel blade does not auto-temper to nothing in the water.

### 1.7 Tempering and oxide colour

Tempering uses the Hollomon–Jaffe parameter with `t` in seconds: `P = T · (16.44 + log10 t)` (Hollomon and Jaffe 1945, `C = 20` with hours). Varying temperature is handled with equivalent time: `t_eq = 10^(P/T − 16.44)`, then `P = max(P, T · (16.44 + log10(t_eq + dt)))`. It is skipped below 330 K.

`g(P)` is a table fitted (M5 review, and again in the review of Anvil round 6) so that **1 h tempers** of water-quenched 0.8 % C steel give the hardness of 1095-class steel. The ~11 % austenite the quench keeps breaks down between P 8200 and 9100 and tempers on with the martensite beside it, so the whole section follows the table and the next dip has nothing left to harden. The first plan instead fitted a 60 s plate temper at each colour's temperature to the docs/04 §7.5 colour table. That made a 1 h temper at 650 °C as soft as annealed stock, and put 300 °C for an hour at 45 HRC.

| 1 h temper | P | HRC target | As built | g(P) |
| --- | --- | --- | --- | --- |
| none | ≤ 8199 | — | 65.5 | 1.00 |
| 200 °C | 9458 | 62.5 | 62.5 | 0.779 |
| 300 °C | 11458 | 56 | 56.0 | 0.582 |
| 400 °C | 13457 | 50 | 50.0 | 0.442 |
| 500 °C | 15457 | 44 | 44.0 | 0.335 |
| 600 °C | 17456 | 36 | 36.0 | 0.225 |
| 650 °C | 18456 | — | 31.0 | 0.165 |
| 700 °C | 19456 | — | 29.8 | 0.151 |
| long subcritical soaks | 21000 → 23000 | annealed | → 12 | 0.07 → 0 |

**Source.** The 200–600 °C targets are the lead's review figures for 1095-class steel, water-quenched and tempered for 1 h. I could not find an authoritative 1 h table to cite beyond them. The one public table found, a 1095 double-temper recipe chart (heattreatbench.pages.dev/1095), gives 63 HRC at 204 °C, which agrees with the 200 °C point. The 650 and 700 °C points are chosen, not sourced: they keep any tempering heat short of a long spheroidizing soak above the normalized blade (~27 HRC). `tests/phases.test.ts` holds the five targets to ±0.5 HRC, checks that a longer or hotter temper is always softer from the first minute on, and checks that 10 s, 60 s and 600 s at 700–995 K never fall below normalized.

**Colour tempers are short, so they temper lightly.** The colour still comes from `filmP`, unchanged: a 60 s temper at each colour's temperature reaches that colour. By Hollomon–Jaffe a minute at the colour's heat equals far less than an hour at it, so the hardness of a colour temper now reads:

| Colour (docs/04) | T (K) | P at 60 s | docs/04 §7.5 | As built (60 s) |
| --- | --- | --- | --- | --- |
| pale straw | 473 | 8616 | 62 | 65.0 |
| golden straw | 493 | 8980 | 60 | 64.4 |
| bronze | 513 | 9344 | 58 | 63.0 |
| purple | 548 | 9982 | 55 | 61.0 |
| blue | 578 | 10528 | 50 | 59.3 |
| grey-blue | 613 | 11166 | 44 | 57.0 |

docs/04 §7.5's colour-to-hardness column cannot hold alongside the 1 h data: blue at 50 HRC would need far more than a minute at 305 °C. The colour remains the smith's thermometer, and a longer hold, or a second pass on the plate, draws the temper further.

Oxide film growth is thermally activated too, which is why colour tempering works at all. So the colour is read from the same kind of parameter: `oxide01 = clamp((filmP − 8000) / 4500)`, where the colour bands sit at fixed `oxide01` values and 1 means scaled over (no colour). As built, `filmP` is its own field: it grows like `temperP` but only while the station is out of the quench, because no film forms under water or oil while the steel still tempers there. Both reset while the station is more than half austenite from a new heat (austenite a quench kept resets neither), so the film is gone after a hardening heat; dipping in water drops `T` below where they can grow, so **the colour stops**, with no extra rule.

Grinding friction (M6's `friction` command) heats the surface shell, raising `P`, so a burnt edge loses hardness and shows the colour without any M6-specific code.

### 1.8 Grain growth and normalizing

Above 1220 K the grain index relaxes upward toward `1 + 3.5 · clamp((T − 1220) / 260)` with `τ = 20 s` (it never shrinks by heat alone): 2.75 at 1350 K, 4.5 at a welding heat. A **transformation cycle** ends when austenite falls below 2 % after having peaked above 90 %. If less than half of it became martensite, the cycle was a normalize (or anneal): `normalized += 1` and `grain = max(0.8, grain / 2)`, which gives docs/04's 4.5 → 2.2 → 1.1 → 0.8.

### 1.9 Quench cracks and warp

While martensite forms at a surface cooling rate `r` (K/s, measured over the tick):

```
d(crack) = ΔM · 0.45 · max(0, r − 80) / 400 · carbonF · grainF
carbonF  = clamp((C − 0.25) / 0.55)^1.5         0 for mild steel, 1 at 0.8 % C
grainF   = 1 + 0.8 · (grain − 1)                 1 fine, 3.8 at a welding-heat grain
```

Water reaches a few hundred K/s at Ms on a blade; oil, whose convective stage starts above Ms, reaches tens. So water on fine-grained high-carbon steel leaves visible hairline cracks (moderate risk), water on coarse-grained high-carbon steel cracks through, and oil and mild steel stay sound. These cracks are written into the existing `crack` field.

Warp: `d(warp) = ΔM · plungeF · flatnessF`. `plungeF` is 1 for a flat plunge and 0.08 for edge- or tip-first. `flatnessF = 0.25 + clamp(P²/(16·A) − 1, 0, 2) / 2`, which is 0.25 for a square bar and grows on a flat blade.

### 1.10 Real damage (setting, off by default)

The 2026-12-07 decision keeps damage visual. With **Real damage** on:

- **Burnt sections crumble.** A blow on a station with `burn > 0.3` knocks off `min(0.4, burn · strain · 3)` of its cross-section area: the outline shrinks about its centre (`src/forge/crumble.ts`), and the new geometry goes to the worker with the strike. Volume is lost, as burnt steel falls apart.
- **Cracks grow when quenched.** While martensite forms, existing cracks grow by `ΔM · crack · 2 · max(0, r − 80) / 400`.

With it off, quench cracks still form (they are part of the heat-treat model and the exit check), but cold-work cracks do not grow and nothing crumbles.

### 1.11 New media

| Medium | Model |
| --- | --- |
| `oil` | Three regimes like water, oil values: bath 333 K (warm oil), vapour blanket above 1000 K at h = 650, boiling 600–1000 K at h = 2300, convection below 600 K at h = 450 W/m²K (recalibrated in docs/16 O1 from 870 K, 2800 and 350, which behaved like a medium oil at the C-curve nose). Coverage as in the tub. Oil **flares**: power into oil from surface above its 600 K flash point drives `flare01` (same filter as `boil01`) |
| `plate` | Contact like the anvil (h = 1400 on a quarter of the side) toward the plate temperature, over only the metal lying on the plate: `PLATE_CONTACT_M`, 0.06–0.36 m from the held end, for either grip. The plate warms toward `293 + 0.38 · (bedK − 293)` with `τ = 90 s` and is worker state: ~540 K over embers, ~700 K over a working fire, and ~830 K over the hottest bed (~1720 K). That last is past where it starts to glow (760 K) and would run a blade through blue to grey in seconds. It is left that way on purpose (M5 review): an iron plate on a roaring fire does overshoot, and the smith tempers over a quieter fire |

### 1.12 Time scale (setting)

`HEARTH.transferGain` (3.5) becomes the setting **Heating pace**: *Workshop* (3.5×, default) or *Realistic* (1×). It scales only heat from the coals into the bar. Quench, tempering and transformation kinetics always run in real time, because they are the physics the player learns.

## 2. Contracts (all additive)

| File | Change |
| --- | --- |
| `contracts/sim.ts` | `SteelPhases` (the per-station arrays above, plus `filmP`). `SimSettings { heatGain, realDamage }`. `SimSnapshot` gains `phases`, `oxide01`, `magnetic01`, `plateK`, `flare01`. `SimRestore` gains optional `phases` and optional `hearth.plateK`. `Placement` gains optional `plunge: 'edge' \| 'flat'`. `SimCommand` gains `{ type: 'settings' } & SimSettings` |
| `contracts/save.ts` | `SAVE_VERSION = 2`. `SaveGame.sim` is a `SavedSim`: a `SimRestore` whose `hearth.plateK` is required. `phases` stays optional and is absent only on a migrated v1 save |
| `contracts/settings.ts` (new) | `GameSettings { heatingPace: 'workshop' \| 'realistic'; realDamage }`, `DEFAULT_SETTINGS`, `HEAT_GAIN` |
| `contracts/constants.ts` | `TEMP_K.curie = 1043`. `STEELS` unchanged. M5 review: `PLATE_CONTACT_M` (the plate touches 0.06–0.36 m from the held end) and `OIL_REACH_M` (0.4 m of bar at most under the oil), shared by the game's placement and the world's anchors |
| `contracts/workpiece.ts` | `PieceLocation` += `oil`, `plate` (reserved) |
| `contracts/world.ts` | `InteractableId` += `oil`, `plate`, `magnet`; `BilletAnchorId` += `oil`, `plate` (reserved). `WorldVisualState` gains `magnetPull01`, `flare01`, `plateK` for the new props. `BilletView.setTemper(oxide01)` (reserved) |
| `contracts/station.ts` | `freshStock` gains `steel?: SteelGrade`; omitted keeps the current grade. `move` gains `plunge?: 'edge' \| 'flat'` (lead's steer) |
| `contracts/presentation.ts` | `AudioApi` gains `setFlare(flare01)` and `magnet()`. `Hud` gains `setSettings(current, onChange)` |

## 3. Saves: version 2 and migration

`toSave` copies `snapshot.phases` and `snapshot.plateK`. `parseSave` accepts version 2 with every phase array the right length and finite.

**Migration v1 → v2 is clean**, so it ships: a v1 save has no phases because the steel had none, and every v1 piece is mild steel from the rack, so it is annealed. `parseSave` checks a v1 save exactly as before, then marks it version 2 with no `phases` and `plateK` at ambient; the worker's `restore` supplies fresh annealed phases when none are given. If the bar was hot, the first ticks austenitize it at the saved temperatures, which is what the real bar would have done. A v1 save made mid-heat therefore reloads with the same shape, heat and location (`tests/save-v2.test.ts` covers it). Anything else that is not exactly v2 is still refused and cleared.

## 4. Game

- **Stock choice.** At the rack, while the piece there is unworked, `Q` swaps it for the other grade (`freshStock { steel }`), and the prompt says which (`Q — high-carbon stock instead`). Fresh stock (Backspace twice, M1) keeps the current grade. The prompt and a remark name the grade, so no new HUD is needed.
- **Magnet.** Holding the bar and aiming at the magnet swings it toward the bar by the pull of the free end (the outer 30 %); `E` touches it and remarks on the pull in words ("snaps to the steel", "a weak pull", "hangs slack"). A click plays when it snaps on.
- **Oil pot and temper plate** are places like the tub: `E — quench it in the oil`, `E — lay it on the temper plate`. `Shift+E` at the tub or the oil pot lays the piece in **flat**: the roam rule emits `move { plunge: 'flat' }`, the store keeps the plunge beside the location until the next move, and `placementFor` sets `Placement.plunge = 'flat'`. The save writes a flat lay as a depth of the bar's whole length (`SaveGame.hold`), which no tip-first dip reaches, so a piece laid in flat is still flat after a reload. Plain `E` plunges tip-first; `Q` at the tub or the oil then changes between the tip alone (3 cm) and all of it, and the wheel sets any depth between. Leaving the plate or the pot works like leaving the tub.
- **Oxide colours** showed on any surface until M6 merged; since the M1/M5/M6 integration they show only on bright metal: filed, ground, polished or freshly cut (docs/11, `temperGate` in `render/billetView.ts`). The shader tints by `oxide01` through straw, bronze, purple and blue to grey, fading out at 1.
- **Settings** live on the title (pause) screen, saved in `localStorage` (`ev-settings`), and are sent to the worker on start and on change: **Heating pace** (Workshop 3.5× default, Realistic 1×) and **Real damage** (off by default). No new global keys.
- **Readouts.** `__ev.state()` gains `steel`, `surfaceHRC` (max over the free end), `austenite01`, `martensite01`, `grain`, `oxide01`, `magnetPull01`, `plateK`, `flare01`, `maxCrack`. Existing keys are unchanged.

## 5. Props and placement

New file `src/world/quench.ts`, registered in `world/index.ts`. Positions from the docs/09 `STATIONS` table (floor plan: x across, z toward the door):

| Prop | Where | Notes |
| --- | --- | --- |
| Temper plate | x −1.56..−1.34, z −1.86..−1.56, on the hearth capstone's left shoulder (y 0.78), beside the fire pot | Thick dark iron plate; glows from 760 K. The anchor lays the bar flat on it, seated on the plate top, with its held end `PLATE_CONTACT_M.fromM` past the near edge. It was planned for the right shoulder, but there the hood's front-right post hid it from every spot the anvil leaves the smith (M5 review). The hearth's raycast proxy starts at `PLATE.maxX + 0.04` so the plate can be targeted |
| Magnet | hangs at x −0.12, z −1.20 on a 0.3 m chain from an arm on a floor post at z −1.40 | Swings toward the smith by `magnetPull01`. Its target box stays at rest, deepened to cover the swung magnet, so the swing never takes it from under the reticle |
| Oil pot | centre x 0.92, z −1.60, radius 0.17, 0.5 m tall, oil at 0.45 m, inside floor at 0.04 m (nudged so its collider clears the tub's; deepened so `OIL_REACH_M` of bar fits at 65°). A longer bar slides back up its axis | Lidded iron pot, lid open; a flame sheet on the oil surface driven by `flare01`. Collider around it only |

## 6. Delegation

| Work | Who |
| --- | --- |
| Metallurgy model, worker state, protocol, save v2 and migration, game wiring (session, roam, effects, engine, readouts), crumble | Lead of this track (me) |
| Props in `world/quench.ts`, anchors, colliders, prop animation | Sonnet agent |
| Oil flare and magnet audio in `src/audio/` | Sonnet agent |
| Settings panel on the title screen (`src/ui/`) and `game/settings.ts` | Sonnet agent |
| Oxide tint in the billet shader (`BilletView.setTemper`) | Sonnet agent |
| Seeded-path test matrix | Me, because it is the calibration |

## 7. Tests and exit check

- **Phase model** (`tests/phases.test.ts`): critical temperatures; austenitization rate; KM closed form equals the incremental form; additivity gives the same fraction for one long isothermal step and many short ones; hardness conversion matches E140 points.
- **Seeded heat-treat paths** (`tests/heat-treat.test.ts`) drive `SimEngine` deterministically with real placements, on a 0.8 % C blade section (30 × 4 mm) and on stock:

  | Path | Expected HRC (0.8 % C) |
  | --- | --- |
  | As supplied (annealed) | 10–16 |
  | Anneal in the embers | ≤ 20 |
  | Normalized (heat to 1100 K, cool in air) | 24–33 |
  | Water-hardened blade | 62–66 |
  | Oil-hardened blade | 58–65 |
  | Hardened, tempered to straw on the plate, dipped | 62–65 (was 58–62; §1.7) |
  | Hardened, tempered to blue on the plate, dipped | 55–61, at least 3 below straw (was 47–53; §1.7) |
  | Oil quench of the 24 mm stock | < 45, and well below the blade (shallow hardening) |
  | Mild steel, water-hardened blade | 38–50 |

  Plus: the colour stops changing after a water dip; overheating to 1450 K raises `grain` above 3; water crack after overheating exceeds the fine-grain crack, which exceeds oil's; three normalizing cycles refine grain to ≤ 1.1; a flat plunge warps more than tip-first; the magnet pull is 1 cold and ~0 for high-carbon once austenitized; mild steel loses its pull at Curie while only about half austenite; `friction` heat lowers hardness.
- **Worker and saves:** snapshot and restore round-trip every new field; v1 → v2 migration; a v2 save with a short phase array is refused; `settings` changes heating time.
- **Performance:** the phase step alone costs ~54 µs per tick at worst. A whole tick with its snapshot measured 0.25–0.5 ms (blade in water 0.50, stock in water 0.32, in the hearth 0.39, in air 0.25); the thermal step, which predates M5, dominates. The test times 2,000 `step()` calls during a water quench and holds them under 1 ms per tick, leaving headroom for a loaded CI machine.
- **e2e** (`e2e/m5-heat-treatment.spec.ts`, port 5205): choose high-carbon at the rack, heat, test with the magnet, quench in oil, lay on the plate, and check `steel`, `martensite01`, `surfaceHRC` and `oxide01` through `__ev.state()`. It avoids `R` and RMB at the anvil and starts from a fresh page.
- **Gate:** `npm run typecheck`, `npx vitest run`, `npx vite build`, `EV_E2E_PORT=5205 npx playwright test`.

## 8. Calibrated results (high-carbon 30 × 4 mm blade unless noted; after the M5 review)

| Path | HRC | First calibration |
| --- | --- | --- |
| As supplied | 12.4 | 12.4 |
| Normalized | 27.3 (normalize count 1) | 27.7 |
| Annealed in the dying embers | 19.7 | — |
| Water-hardened | 64.8 | 64.8 |
| Oil-hardened | 61.1 | 63.2 |
| Oil-hardened 24 mm stock | 40.4 (fine pearlite: stays soft) | 57.8 |
| Straw (colour run, dipped) | 63.8 | 61.4 |
| Blue (colour run, dipped) | 58.1 | 49.6 |
| Mild steel, water-hardened | 42.3 | 39.4 |
| Mild steel, oil | 13.2 | 11.8 |

The e2e run slopes the stock's tip cold at the anvil (to ~14 mm²), hardens it in oil to 63.6 HRC with no crack, and tempers it on the plate to 60.3 HRC.

Overheating coarsens the grain past 3 and raises the water crack well above the fine-grained one, while oil leaves ~0. A flat plunge warps several times more than an edge-first plunge; `tests/heat-treat.test.ts` holds those orderings.

## 9. Open points for the lead

- Resolved: the flat plunge rides on the `move` effect (lead's steer).
- Real damage stops at crumbling and crack growth. Breaking a piece at a crack that reaches 1 would need a cut at a station; it is left for M8's tests unless the lead wants it now.
