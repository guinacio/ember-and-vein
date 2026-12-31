# Freehand forging — continuous handling and contact

**Status** — Folded into the [end-to-end smithing roadmap](./09_end_to_end_smithing_plan.md) as milestones M1–M3, which supersede the controls proposed below. The [original proof of concept](../PLAN.md) describes the starting point. The [player’s guide](players-guide.md#controls) covers the current controls.

## Player outcome

The player can roll, incline and slide a hot bar, predict where it will touch the anvil, and see why two equally strong blows have different effects. A useful demonstration is to shape a paddle, turn it over, reheat it and inspect the same surface again. The shape should tell the history of the work.

Prioritize control and readable feedback before adding more patterns. Keep the current single bar, workshop, thermal worker and procedural rendering. Save assembly, new stations and general rigid-body physics for later milestones.

## What exists and what breaks at arbitrary angles

- The engine aims along the length of the bar. It animates roll smoothly but resolves strikes using integer quarter turns. The hammer can therefore land against a different orientation from the one on screen.
- Each of 48 material stations has a length, a 16-point convex outline and a transverse offset. A hit scales the outline and shifts its centre to preserve its previous lower height. This works well on a flat, supported face. It assumes support even across a gap.
- The anvil rig raises the bar to clear the face. The thermal worker estimates contact from a fixed length interval. Neither currently knows the actual contact patch.
- Pattern dimensions rely on opposite stock corners. After oblique deformation these corners may no longer span the outline. The HUD shows a side profile but cannot show the shape across the bar.

## Proposed controls

| Input at the anvil | Behaviour |
| --- | --- |
| Mouse | Aim along and across the visible work |
| Shift + mouse | Fine aim, preserving today's shortcut |
| Wheel | Roll in small increments with trackpad deltas accumulated continuously |
| Q | Snap to the nearest quarter turn, advance one quarter when already aligned |
| Hold T + mouse | Tilt vertically and pivot horizontally around the grip |
| Hold G + mouse | Slide over the anvil face while holding orientation |
| X | Return to a level, supported pose without altering the mesh |
| Left button, 1–3, right button, P | Retain wind-up, power limit, hammer face and pattern selection |

These bindings are a playtest proposal. T and G keep precision aiming available and avoid browser Ctrl shortcuts. While a modifier is held, show its action beside the aim mark. Releasing it must leave the aim stable. Clear held gestures on blur, pause, reset and station changes.

## Implementation sequence

### 1. Make the visible pose authoritative

- Define a serializable pose in `src/contracts` with roll, tilt, horizontal pivot and translation in anvil coordinates. Keep units in radians and metres. Implement pure input transitions in `src/game` and normalize wheel deltas in `src/core`.
- Separate the requested pose from the pose resolved against the anvil. Rotate about the tong grip. Constrain motion to camera reach, keep the work visible and prevent penetration. Use the resolved transform for the mesh, tongs, aiming, hammer, readouts and spark origin.
- Lock the visible pose and material aim point on release through impact. During recoil, restore control without applying accumulated mouse motion. Keep aim by station and fractional position when a blow changes length.
- **Exit check** — Replay the same gestures at 30, 60 and 144 Hz. Verify equivalent final poses, smooth wraparound, quarter-turn snaps and no surprise strike after Escape.

### 2. Show contact before changing deformation

- Expose the flat anvil face bounds from `src/world` through a data-only contract. Transform each displaced ring into anvil space. Check segments crossing a face boundary as well as individual vertices. Exclude the horn and holes until they have explicit collision surfaces.
- Resolve the lowest supported point against the plane. Return per-station clearance, contact fraction, support position and overhang. Handle an empty support set explicitly. Reject an unreachable placement and preserve the last valid pose.
- Add a small cross-section at the aim point beside the longitudinal profile. Draw the actual rotated outline, anvil plane, contact region and projected hammer footprint. Use line styles as well as colour to distinguish gaps. Hide the diagram outside anvil focus.
- **Exit check** — Compare level, corner-down, inclined, partially supported and fully unsupported cases. Confirm the diagram and 3D contact match. Until bending exists, flag unsupported hits and skip plastic deformation there.

### 3. Localize the blow

- Extend `StrikeInput` with a contact point and direction in billet coordinates. Use a footprint across the section as well as along its length. Weight deformation by local heat, existing hardening, face shape and delivered energy. A miss must produce no strain, damage or metal sparks.
- Keep the supported boundary out of the anvil. Permit uneven lateral flow and preserve prior offsets. Limit the update if it would invert the outline, collapse an edge or violate the thickness floor. Recover station length from pre-hit volume and the new area. Reduce the update if the resulting length exceeds the station limit.
- Replace diagonal-corner measurements with projected extrema in material coordinates. Keep pattern scoring independent of camera and pose. Separate the assisted die from the freehand solver. If a pose has no valid die orientation, display a clear cue and keep freehand available.
- **Exit check** — Compare equal-energy centre and off-centre impacts, then turn the bar over. Verify distinct outlines, retained dents, stable caps, finite normals and volume drift below 0.1% over a seeded sequence of 1,000 hits.

### 4. Couple contact to heat and presentation

- Send bounded per-station contact fractions through the existing worker protocol when pose or geometry changes. Tag updates with the bar generation. Clear contact when the bar leaves the anvil. Avoid transferring buffers still used for rendering.
- Use the same contact estimate in cooling and impact feedback. Test identical hot bars resting flat and touching at a narrow patch. The smaller patch should transfer less total heat under otherwise identical conditions.
- Use actual impact position, temperature and absorbed energy for sound, recoil, sparks and scale loss. Check that the hot-metal light follows displaced sections. Reuse scratch buffers in per-frame geometry and HUD code.
- **Exit check** — Reheat, rotate, strike, quench and reset without stale contact, ghost lighting or discontinuous temperature jumps.

### 5. Add bending as a separate milestone

- Introduce a curved centreline with stable local frames. Track material length separately from projected length. Keep ring order, cap orientation and thermal station identity stable as the bar bends.
- Split available work between local compression and bending according to support and temperature. Limit curvature to avoid self-intersections. Begin with a single supported span and a free end. Defer multiple contacts and twisting until this case is reliable.
- **Exit check** — An overhang bends under load, a supported section compresses, and a cold section resists both. Rotation and reheating preserve the bend. Moving between stations keeps the grip attached.

## Verification and delivery

Ship steps 1 and 2 together as the first playable increment. Keep the current quarter-turn workflow available during testing. Deliver deformation, thermal coupling and bending in independently reviewed changes.

- Add pure geometry tests for projection, support, clipping, angle wrapping and material coordinate tracking. Extend mesh tests to check normals relative to the displaced local centre.
- Use `e2e/fixtures.ts` for Chromium tests. Exercise modifier release, repeated turns, pattern switching, repositioning, missed blows, pause and reset. Preserve the original cold-hearth-to-quench scenario.
- Run typecheck, unit tests, production build and browser tests. Record before/after frame times at the same resolution on the same hardware. Inspect screenshots at low and high heat for readable contours and an unobstructed work area.
- Playtest without F3. Ask the player to predict the contact point and identify which face changed. If either is unclear, improve the view and cues before adding more controls.
