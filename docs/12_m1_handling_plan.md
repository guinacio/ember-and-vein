# M1 · Free handling at the anvil

Status: shipped in #8 on 2026-12-13 (Track A, branch `m1/handling`). For current handling, including the Journey tools added later, see [controls](players-guide.md#controls).
Parent plans: [End-to-end smithing plan](./09_end_to_end_smithing_plan.md) (M1), [Parallel tracks](./11_parallel_tracks.md), [Freehand forging](./08_freehand_forging_plan.md) steps 1–2. Visual companion: the M1 section of [09 · HTML](./09_end_to_end_smithing_plan.html), whose handling demo this milestone turns into game code.

The left hand holds the tongs and the right hand holds the hammer. The player slides, pushes, rolls and tilts the bar over the face, edges, step, horn and hardy, sees what is under the aim point, and strikes the bar exactly as it is shown. Quarter-turn rounding is gone.

## Controls

At the anvil (docs/09 table, with the changes marked ★ and the reason):

| Input | Behaviour |
| --- | --- |
| Mouse | Aim along and across the bar. Shift aims at a quarter of the speed |
| W / S | Push the bar away / draw it toward you (Shift: slow) |
| A / D | Slide the bar toward the horn / the heel (Shift: slow) |
| Wheel | Roll continuously, about 10° per notch; trackpad deltas accumulate |
| Q | Snap to the nearest quarter turn; when already square, turn a quarter |
| Hold RMB + mouse ↕ | Raise or lower the tong end: tilt the bar |
| ★ Hold Z + mouse ↔ | Angle the hammer face (±30°). docs/09 had Z / C as two keys; `C` stays the cut key, so one key plus the mouse, which mirrors RMB for the bar |
| X | Level: bar tilt and hammer angle to zero, roll to the nearest quarter (as in the HTML demo) |
| ★ G | Tap: take the other end. Hold G + mouse ↔: slide the tongs up or down the bar. One key covers both halves of docs/09's "G" |
| ★ Hold V | Sight down the bar: the HUD cross-section becomes an end-on view of every station from the tongs. Kept in the HUD so `station.ts` stays frozen; a camera sight needs an optional field on `StationStep.camera` and is worth it once M3 bends the bar |
| R | Flat face / cross-peen (was RMB) |
| 1–3, LMB, P, F, H, C, E | Unchanged: power limit, wind-up and strike, guide, finish, decorative grip, cut, take |

Global: **Backspace** discards the piece for fresh stock, behind a confirmation (a second Backspace within 3 s). `R` no longer discards anywhere.

At the hearth, with the bar in the coals and the reticle on the hearth: **wheel** pushes the bar deeper or draws it back, 1 cm per notch.

`X` no longer flips the bar: `Q Q` does. The guide remark changes from "Press X to flip the work" to say so.

## Model

### Frames

Everything is solved in the anvil-local frame of `contracts/anvil.ts` (metres, +x toward the heel, +y up, +z toward the smith, origin on the face). The tongs are always on the smith's left: the bar runs +x from its **held end**. With the tang grip the held end is station 0; with the tip grip it is the tip, and the material is reversed along the bar. Material positions stay "metres from the tang" everywhere, as today; `game/grip.ts` converts to and from "metres from the held end".

### Pose (`contracts/handling.ts`)

```ts
interface BarPose { x: number; z: number; tiltRad: number }   // the request the hands make
```

- `x`: held end along the anvil. `z`: bar centre line across it. `tiltRad`: pitch, positive raises the tong end (tip down).
- Roll is not in the pose: it is the hand's (`HandsState`), shared with every station as in M0. The hand now holds a continuous target roll and the shown roll eases toward it, frame-rate independently (`1 - e^{-18 dt}`).
- The height is not requested. The contact solver derives `heldY`, the height of the tong axis at the held end, from the pose, roll, grip and shape: the bar rests on whatever is highest under it, as in the HTML demo.
- Home pose: `x = -0.235, z = 0, tilt = 0`, which is exactly today's `BAR_POSES.anvil` (a test pins it). Laying the bar on the anvil starts at home; the roll carries over.

### Pose resolver (`game/pose.ts`)

Each frame the rule builds a request from the current pose plus this frame's deltas (keys × speed × dt, mouse px × gain). The resolver:

1. Clamps each axis to reach: `x ∈ [-0.80, -0.05]`, `z ∈ [-0.10, 0.10]`, `tilt ∈ [-0.25, 0.25]` rad.
2. Moves one axis at a time (x, z, tilt). If the result is valid it is taken; if not, it bisects the step (16 halvings) to the last valid fraction. The final pose therefore lands on the constraint boundary whatever the frame rate.
3. A pose is valid when the tong end can hold it: `heldY ∈ [-0.10, 0.10]` m. A steep tip-down tilt on a long bar is the usual way to hit this.

No penetration holds by construction: `heldY` is the lowest height at which no point of the bar is below a surface. Inputs that are sums (mouse, wheel) and holds (keys × dt) give the same totals at any frame rate, clamps commute with that, and bisection removes the step size from the boundary. The pose is locked during the downswing, as the aim is today.

### Contact solver (`game/contact.ts`)

Pure: `(shape, grip, pose, rollRad, AnvilGeometry) → BarContact`. No three.js, no forge import (the layer rules forbid it), so it reads the `BilletShape` arrays directly.

Surfaces, as profiles across the bar at an anvil x:

- **face**: flat at y = 0 out to `halfWidth − edgeRadius`, then the edge radius rolls down to the side. The square **hardy** hole and the round **pritchel** are face for now: the anvil mesh draws them as dark plates on a solid face, so a bar dropping into them would sink into what is drawn (review #15). They open with the mesh; their support kinds stay in the contract.
- **step**: flat at `step.topY`, square edges.
- **horn**: a circle of the interpolated radius about the interpolated axis.
- Where two overlap (step and horn base, step wall and face) the higher wins.

Per station: the outline is rolled (`vertical = v cos r − f·u sin r`, `lateral = v sin r + f·u cos r`, with `f = −1` for the tip grip). The slab is sampled at its two ends and middle, and also where it crosses the end of a surface (so a tilted underside cannot dip over a corner between samples). A crossing sample counts toward `contact01` in the nearest regular slot, so a bar resting only on a corner rests there rather than floating (review #1). At each sample, every outline vertex and every point where the outline crosses a surface breakpoint (flat to round, round to nothing) is checked. The lift needed is the maximum over all of them; `heldY` is that lift, or, when nothing is under any part of the bar, the height at which the bar would rest on the face plane (the tongs hold it there).

Output, per station (typed arrays, length `BILLET.stations`, so M2 can read it every blow without allocation):

| Field | Meaning |
| --- | --- |
| `clearanceM` | Gap between the underside and the surface under it; `Infinity` over nothing |
| `contact01` | Share of the underside touching (0.5 mm tolerance): across fraction, averaged over the three samples |
| `support` | `SupportKind` index: `face`, `nearEdge`, `farEdge`, `step`, `horn`, `hardy`, `pritchel`, `none`. The kind of the closest surface under the station (`hardy` and `pritchel` are not produced while the holes are covered) |
| `surfaceY` | Height of that surface (anvil y), `NaN` over nothing |
| `spanM` | Distance along the bar to the nearest touching station (0 when touching, `Infinity` when nothing touches): the lever arm M3 needs |

And for the bar: `heldY`, `floating` (nothing touches), `overhangM` (bar beyond the last contact toward the free end), the touching range across the aim station (for the HUD patch), and `bottomY` per station (the underside height, which is what the 3D probe checks).

M2 will clip the section between the hammer die and this support; `surfaceY`, `support` and the across patch are what it needs.

### Strikes in M1

The blow uses the shown roll exactly (`StrikeInput.rollRad`, already continuous). The simplest honest rule for what M2 does properly:

- **Aim station touching** (clearance ≤ 1 mm): today's whole-section blow, at the shown roll. On an edge, the step or the horn it compresses as if flat; tilt (≤ 14°) is ignored. M2 replaces this with the die squeeze.
- **Bridged** (clearance ≤ `BRIDGE_GAP_M` = 1 cm, resting within `BRIDGE_SPAN_M` = 4 cm on both sides of the blow): also today's blow. A section dented on one face and turned dent-down rests on its neighbours a few millimetres up; a hot bar is driven back down there and still forged, as the solver assumed before M1. The HUD says "Bridging N mm over the face".
- **Overhung** (clearance ≤ 1 cm, past the last rest toward the free end, that rest within 4 cm, and the tilt not what lifts it: `−span · sin(tilt) ≤ 1 mm`): also today's blow. After `Q Q` the dented free end hovers 2–8 mm over the face, resting on the tang side; without this, 6 of the loop spec's 14 hit-and-turn blows moved no metal (review #2). The HUD says "Hanging N mm over the face".
- **Why 4 cm.** About the hammer face's width (38 mm): within it, the face itself spans from rest to rest, so the blow drives the section down rather than bending the bar. Beyond it, a full blow over a centimetre of air bends a hot bar, which is M3's (review #11). Such a blow is **spanning**: it moves no metal and says "The bar rests too far from the blow there — it only springs."
- **Lifted or over nothing** (anything else: a gap with rests only toward the free end, as when tilted down with the tongs holding the aim up; tilted up past 1 mm over the span; deeper than 1 cm; nothing under the station): the blow lands with **no plastic strain** (`energyJ: 0` in the `strike` effect, so sound, sparks and the camera knock still happen and the worker sees no work). A remark says why: lifted, "it only knocks the bar down"; over nothing, "the bar just swings in the tongs". docs/08 step 2 asks exactly this: "flag unsupported hits and skip plastic deformation there". M2 shifts unsupported spans down; M3 bends them.
- The across aim moves the hammer and the HUD footprint. It does not change the deformation until M2.
- From release to impact the pose, the roll and the aim hold still, and so does the shown roll (it stops easing), so the blow lands at the roll the player released at (review #12).
- A finished piece with the decorative grip shown rests on the grip, drawn 6–9.5 mm above the solver's rest. The rig reports that lift (`anvilLiftM`), and the hammer and the dev probe add it. The HUD still shows the metal against the anvil (review #5).

### Grip

`G` sends a new M1 effect, `{ type: 'grip'; grip }`, applied by the workpiece store (`setGrip`). The save already stores `Workpiece.grip`. Swapping ends keeps the held end where it is and reverses the bar. Sliding the tongs up the bar moves `fromEndM` (0 to 40 % of the length, keeping 6 cm free). The rig draws the tongs at the bite.

Coverage follows the grip: the part behind the bite never counts as free. `placementFor` adds `fromEndM` to the held length.

The slide carries the mouse travel made before the gesture stops being a tap, so the same drag gives the same bite at any frame rate (review #9). G, Z and V are read with `Input.down`, held or pressed since the last frame, so a tap shorter than a frame still counts (review #10).

Cuts work from the tang end only: with the tip held, `C` says "Take the tang end in the tongs (tap G) to cut." (review #6; cutting from either end waits for the saw). A trim re-clamps the bite to the shorter bar with a `grip` effect after `remove`, and `parseSave` refuses a bite beyond `maxBiteM` (review #7).

### Hearth depth

The hand keeps `hearthDrawM`: how far the bar is drawn back from its deepest. Deepest is today's depth (the tongs a fixed 10.5 cm of stock from the rim), so the default placement is unchanged to the bit. `hearthDrawFor(draw, L, bite)` is the one depth both the heat (`placementFor`) and the rig use: covered span = from the free end, `L − 0.105 − fromEndM − draw`, never less than 3 cm (a short bar held far up goes deeper than its resting depth to keep it). The engine re-clamps the stored draw whenever the shape or the grip changes (review #8). No `hearth` focus station is needed.

## Data flow

```
input ──► anvil controller ──intents──► stepAnvil (game/stations/anvil.ts)
                                          ├─ resolvePose (game/pose.ts) ── solveContact (game/contact.ts)
                                          ├─ hands: rollBy / snapQuarter / level (game/hands.ts)
                                          └─ impact: solveContact at the aim → strike or knock
            ◄── state, effects (strike, grip, remark…) ──┘
engine: effects → store / sim ; hands.settle(dt)
pose(): solveContact(current roll) once ──► billetRig.place(anvil pose) and hammerRig at pointOnBar
hud():  same contact ──► AnvilReadout (support, under, contact, sight) ──► ui
```

The contact is solved once per frame in `pose()`, after the roll eased, and reused by the HUD, so the 3D view and the diagram come from the same numbers.

## Contract changes (additive, my areas)

- **New `src/contracts/handling.ts`**: `BarPose`, `SupportKind` and `SUPPORT_KINDS`, `BarContact`.
- **`AnvilReadout`** (presentation.ts) gains optional fields: `under` and `contact` per station for the side profile, `support` (surface outline, contact patch, clearance, label and hammer footprint at the aim) and `sight` (every station's outline, for V).
- **`StationEffect`** gains `{ type: 'grip'; grip: Grip }`, doc comment prefixed "M1:".
- Outside `contracts`, also additive: `Input.rightHeld()` and `Input.wheelDelta()`; `WorkpieceStore.setGrip` and the `grip` change; `placementFor(…, hearthDrawM = 0)`; `HandsState` becomes `{ rollTargetRad, rollRad, hearthDrawM }` (the `quarterTurns` key in `__ev.state()` keeps its meaning as the rounded target); new `__ev.state()` keys `bar`, `contact`, `hearthDrawM`; `__ev.probeBar()` for the e2e check.
- Shared files touched with small edits only: `core/engine.ts` (Backspace, the hearth draw in `placementFor`, the probe), `game/session.ts` (prompts, `placementFor`), `core/readouts.ts` (keys), `core/stations/effects.ts` (the `grip` case).
- **Not changed:** `station.ts`, `contracts/anvil.ts`, `contracts/workpiece.ts`, the save shape.

## Modules

| Module | Work | Who |
| --- | --- | --- |
| `contracts/handling.ts`, contract edits | Types above | me |
| `game/contact.ts` | Surfaces, roll, settle, per-station output | me |
| `game/pose.ts` | Reach, bisection, home pose, `pointOnBar` | me |
| `game/hands.ts`, `game/grip.ts`, `game/discard.ts` | Continuous roll, hearth draw, grip helpers, Backspace confirmation | me |
| `game/stations/anvil.ts`, `core/stations/anvil.ts` | Rule and controller | me |
| `core/billetRig.ts` | Held-end transform, grip flip, tongs at the bite, hearth draw | me |
| `ui/` | Side profile with the anvil under it, cross-section with surface, patch and footprint, V sight view, title card | Sonnet agent against the frozen `AnvilReadout`, reviewed by me |
| `tests/contact*.test.ts` matrix | Placements × rolls × grips × surfaces | Sonnet agent, reviewed |
| `e2e/m1-handling.spec.ts`, `e2e/loop.spec.ts` | New keys and the five placements | Sonnet agent once `__ev` keys exist, reviewed and run by me |

## Tests and exit check

- **Frame-rate replay** (unit): one gesture script (slides, push, wheel, Q, RMB tilt, Z hammer, G grip) replayed through `stepAnvil` + `settleRoll` at 30, 60 and 144 Hz gives the same final pose, roll, aim, hammer angle and grip within 1e-6 m / 1e-6 rad. Includes a push into the reach limit and a tilt into the lift limit.
- **Resolver**: clamps, the lift limit, last valid pose kept, never a penetrating pose over random requests.
- **Contact**: level on the face (full contact), corner-down (line contact at the centre), tilted both ways (contact at one end, `spanM` grows), over the near and far edge (edge kind, partial across), over the step, on the horn, over the (covered) hardy hole, resting only on a corner (horn tip, step, heel), fully unsupported (`floating`, all `Infinity`), and both grips.
- **3D agreement** (unit): the rig's transform chain, built with three.js in the test, puts every station's lowest vertex at the solver's `bottomY`.
- **Strike rule**: supported and bridged blows carry the exact shown roll; lifted and floating blows carry zero energy and say why.
- **Hearth**: default placement equals today's; drawing back shrinks coverage from the free end; the tip grip mirrors it.
- **e2e `m1-handling.spec.ts`**: drive level, corner-down, tilted, over-edge and fully unsupported by real keys and mouse; for each, `__ev.probeBar()` returns the solver, the mesh's real world vertices and the readout the HUD last drew, and the spec holds the drawing against both: the profile's underside where the mesh is, the contact strip where the solver rests the bar, the drawn gap equal to the clearance, the end view's kind, caption and patch; screenshots of each. Plus G tap and drag, R, Backspace confirmation and the hearth wheel.
- **Gate:** `npm run typecheck`, `npx vitest run`, `npx vite build`, `EV_E2E_PORT=5201 npx playwright test`.

## Deferred to M2 and later

Local and angled blows (the across aim and hammer angle reach the deformation), unsupported spans shifting down, contact patches feeding anvil cooling (the worker's anvil coverage stays the fixed 80 % from the free end), sound and sparks from the real patch, a camera sight for V (needs a `station.ts` field), a horizontal pivot (yaw), and saving the hearth draw (the save shape is M5's).
