# Grounded Dusk in the yard

These are captures from the Journey renderer, with the HUD hidden. Left is main at `899cba7`. Right is the exterior and construction pass. Both use 1600 × 900, Balanced, Chromium on Intel UHD Graphics via Direct3D 11 and a fresh browser profile with matching construction states prepared for 09:00. The clock runs while each camera settles. The second clamp has five of its six log sectors in place. The closer clamp, bloomery, roasting pit, chimney, rack and bin are complete.

| View | Before | After |
| --- | --- | --- |
| Approach | ![Approach before](before/approach.jpg) | ![Approach after](after/approach.jpg) |
| Portal | ![Portal before](before/mouth.jpg) | ![Portal after](after/mouth.jpg) |
| Charcoal clamp | ![Charcoal clamp before](before/clamp.jpg) | ![Charcoal clamp after](after/clamp.jpg) |
| Bloomery | ![Bloomery before](before/furnace.jpg) | ![Bloomery after](after/furnace.jpg) |
| Hood and chimney | ![Hood and chimney before](before/chimney.jpg) | ![Hood and chimney after](after/chimney.jpg) |
| Drying rack and ore bin | ![Drying rack and ore bin before](before/rack.jpg) | ![Drying rack and ore bin after](after/rack.jpg) |
| Partially stacked clamp | ![Partially stacked clamp before](before/stack.jpg) | ![Partially stacked clamp after](after/stack.jpg) |

## Ground and stream

These matched views compare the first exterior pass at `55dfd6f` with the follow-up. Both use the prepared Journey scene above, starting at 09:00. The water keeps moving while the camera settles.

| View | First pass | Follow-up |
| --- | --- | --- |
| Worn path and grass | ![Worn path before](before/yard.jpg) | ![Worn path after](after/yard.jpg) |
| Fieldstone ford | ![Ford before](before/ford.jpg) | ![Ford after](after/ford.jpg) |
| Stream and rushes | ![Stream before](before/bank.jpg) | ![Stream after](after/bank.jpg) |
| Bog edge | ![Bog before](before/bog.jpg) | ![Bog after](after/bog.jpg) |

## Interaction checks

The comparisons use prepared construction states. The browser tests exercise the work itself with keyboard and mouse input after setting up tools and stock. They use the project’s pointer-lock substitute.

* `e2e/mine-dig.spec.ts` follows the route in both directions with a lamp, drilling and freeing rock at the face.
* `e2e/workshop-day.spec.ts` uses the barrow, sets the first course of the hood and checks daylight after rest.
* `e2e/smelting-ore-to-bar.spec.ts` starts with the works in place, lights the clamp, operates the furnace and takes the resulting iron to the anvil.

The furnace below was tapped during the ore-to-bar test. The HUD is visible here so the working side and interaction prompt can be checked.

![Tapping the bloomery in the browser test](tap.png)

The workshop test carries a bar and an armful of charcoal through the door. The pile fits between the boards, leaving the bar visible along its side.

![Pushing the loaded barrow in the workshop test](barrow.png)
