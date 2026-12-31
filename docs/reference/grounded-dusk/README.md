# Grounded Dusk

The workshop should look used. Keep the materials legible under both cool daylight and warm firelight. Reserve the brightest colours for hot metal and the fire. Apply stylization through value, colour and composition. Avoid conspicuous brushwork, outlines and full-screen glow.

These four images are AI concept edits of the original gameplay views. They guide art direction. The runtime uses separate textures in [world/assets](../../../src/world/assets/) and renders the workshop in Three.js.

## Workshop

![Dusk through the window of the cold smithy](workshop.png)

Keep the room navigable before ignition. The window should reveal depth in the landscape and cast a soft cool pool across the slate. Check that the rack, bellows and anvil are readable in shadow. Use distinct scale and grain for stone courses, separate slabs and structural beams.

## Hearth

![The fire and the held workpiece](hearth.png)

Leave dark crusts on the coals. Concentrate the brightest glow between lumps and let the airflow lift the flame tips. Check the posts, soot above the bed and tongs for overexposed highlights. The metal should remain distinct against the rim.

## Anvil

![Hot iron against the worn anvil face](anvil.png)

Keep the work sharp and the tools easy to distinguish. Broad, dark iron faces should pick up small edge highlights and a local reflection of the bar. Temperature colour is gameplay information. Preserve the calibrated blackbody curve when grading the room.

## Quench

![Steam above the oak tub](quench.png)

Ripples start at the entry point. Keep the water dark enough to catch both cool and warm reflections. Steam should thin as the boil fades. Check that firelight picks out the wet rim and fades down the grain on the near side. The hoops should remain dark. Wet marks belong near the tub.

## Comparing a build

After [browser setup](../../development.md#development), run `npm run e2e -- loop.spec.ts -g "cold hearth to glowing taper"` with the default output directory. Compare captures 1, 4, 5 and 8 under `test-results/loop-cold-hearth-to-glowing-taper/` with the four views above. The numbered PNGs show gameplay with the HUD. Each matching `-clean.png` hides the HUD for one capture while the simulation keeps running. Fire and steam can move slightly between the two frames. Check the same camera positions, preset and viewport between builds. Record FPS and draw counts from the test output. Also review the cold-to-hot transition in motion, including changes in flame height and the decay of steam.

For the exterior, see the [yard comparisons](yard/README.md). Those use prepared construction states. The [README](../../../README.md) shows the game itself.

## Material workflow

Use image textures for the irregular marks that give a material its identity. Use code for where it wears, how it reacts and how it meets its neighbours. Keep the reference PNGs out of the shipped bundle.

- The fieldstone, smoked oak, basalt, iron, slate and valley artwork was generated for Ember & Vein. Treat the surface images as colour sources. The browser estimates relief and roughness from local contrast. These estimates can mistake colour changes for height, so tune each material under grazing light.
- [Smithy wall](../../../src/world/assets/smithy-wall.jpg) reconstructs the workshop concept’s irregular fieldstone and pale mortar. The blue channel of the fieldstone roughness map carries joint depth for view-dependent parallax. Check the recessed mortar from both sides of the room, especially beside the tub.
- The hearth has individual chipped blocks under a single worn front slab. Keep the front edge continuous across the full width. The darker side and rear stones meet the slab behind that edge.
- Iron uses a separate response for bright scuffs and darker pits. Worn bevels change reflected light. The hot workpiece keeps its temperature and oxide shader.
- The floor mixes fine slate detail with procedural joints, localized ash and damp spots. Keep those marks in workshop coordinates when the tile scale changes.
- Balanced and High add screen-space contact shading before bloom. Keep the radius small enough to avoid a dark outline around foreground objects and protect bright coals and hot steel. Performance skips this pass and bloom.
