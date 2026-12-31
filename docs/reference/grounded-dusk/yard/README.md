# Grounded Dusk in the yard

These are captures from the Journey renderer, with the HUD hidden. Left is the base game at `899cba7`. Right is the exterior and construction pass merged in [PR #26](https://github.com/guinacio/ember-and-vein/pull/26). Both use 1600 × 900, Balanced, Chromium on Intel UHD Graphics via Direct3D 11 and a fresh browser profile with matching construction states prepared for 09:00. The clock runs while each camera settles. The second clamp has five of its six log sectors in place. The closer clamp, bloomery, roasting pit, chimney, rack and bin are complete.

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

## Trees

These views compare `862affe` with the tree pass. Each pair uses the same prepared 09:00 Journey save setup and camera position, with the clock running. The same three stands still cover the hillside, far bank and valley. The trees by the stream carry their foliage on individual branches so the entire crown goes with the trunk when the player fells it.

| View | Before | After |
| --- | --- | --- |
| Wood across the stream | ![Wood across the stream before](before/grove.jpg) | ![Wood across the stream after](after/grove.jpg) |
| Ridge above the adit | ![Ridge above the adit before](before/crest.jpg) | ![Ridge above the adit after](after/crest.jpg) |
| Larch boughs | ![Larch boughs before](before/larch.jpg) | ![Larch boughs after](after/larch.jpg) |
| Ash forks | ![Ash forks before](before/ash.jpg) | ![Ash forks after](after/ash.jpg) |
| Bark and roots | ![Bark and roots before](before/bark.jpg) | ![Bark and roots after](after/bark.jpg) |

### Felling in the browser

A separate run placed an axe and saw near each species and used the test harness to position the player. Pressing E and using the mouse felled one larch, one ash and one oak. The timber count rose from zero to six, twelve and eighteen. These two views show the prompt and the result of cutting the first larch, with the HUD on. The second camera steps back to show the stump.

| Ready to fell | After cutting |
| --- | --- |
| ![Larch prompt](larch-ready.jpg) | ![Larch stump and log message](larch-cut.jpg) |

## Interaction checks

The comparisons use prepared construction states. The browser tests exercise the work itself with keyboard and mouse input after setting up tools and stock. They use the project’s pointer-lock substitute.

* `e2e/mine-dig.spec.ts` follows the route in both directions with a lamp, drilling and freeing rock at the face.
* `e2e/workshop-day.spec.ts` uses the barrow, sets the first course of the hood and checks daylight after rest.
* `e2e/smelting-ore-to-bar.spec.ts` starts with the works in place, lights the clamp, operates the furnace and takes the resulting iron to the anvil.

The furnace below was tapped during the ore-to-bar test. The HUD is visible here so the working side and interaction prompt can be checked.

![Tapping the bloomery in the browser test](tap.png)

The workshop test carries a bar and an armful of charcoal through the door. The pile fits between the boards, leaving the bar visible along its side.

![Pushing the loaded barrow in the workshop test](barrow.png)
