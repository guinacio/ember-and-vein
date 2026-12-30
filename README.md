# Ember & Vein

*A tactile study in stone, iron, and ash*

Ember & Vein is a first-person game about mining and blacksmithing, built with TypeScript and Three.js. You split ore out of a hill along the joints of its rock, smelt it in a clay furnace, and shape the iron one blow at a time. Turn the bar over and the marks you made are still there. Its make-up is still there too: iron from ore that was never roasted tears under the hammer, however well you strike.

The title card offers two games. Each keeps its own save.

- **The Journey** starts in a ruined smithy with a worn pick, two old bars and a letter. Dig bog iron, burn charcoal, build a furnace and beat its bloom into bars. Forge the drill and wedges that open the hill, prop the roof as you go in, and rebuild the workshop. Neighbours send broken tools to the gate, and the break tells you what was wrong with the iron. It ends when a blade of your own ore and steel hangs over the hearth.
- **Free forge** is the finished smithy at dusk, with mild and high-carbon steel on the rack. Forge one piece at a time, freehand or against a guide, harden it in water or oil, temper it by colour, then saw, file, drill, grind and hone it at the bench.

This is a desktop WebGL2 prototype. What was decided for the Journey, and why, is in the [base game plan](./docs/19_base_game_plan.md).

## Run locally

Use Node.js 24, npm and a desktop browser with WebGL2. A mouse and keyboard are recommended.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. Click the game to capture the mouse and enable audio. Press `Esc` to pause and release the pointer. Click again to resume. The game saves itself in the browser a second after each change, every 10 seconds while you play (every second while the piece is in a quench, on the temper plate or still hot), and at once when you pause, switch to another window or leave the page, so a reload brings back the piece, its heat, where it lies (in the tub or the oil pot, as deep as you held it) and where you stand.

## Your first day on a Journey

The game never tells you what to do next. This is one way to begin:

1. Read the letter on the hearth with `E`. It opens the ledger, the old smith's book. `Tab` opens it again whenever you like, and the world stands still while you read. It holds your letters, what you have seen so far, the plans of everything that can be built, a page for each piece you make, and the hill.
2. The hood has come down on the fire. Lift the stones off with `E` and a few strokes, then strike the flint. The old pick's point has rolled over: lay it in the coals, blow the fire, and draw the point out again at the anvil. Heat it once more and dip only its tip in the tub (`Q`, then `E`). Take it out while the rest still glows, and put it back in when its end shows bronze: hard, and no longer brittle. Once it is cool, drive it back on its handle at the chopping block.
3. Follow the stream to where it runs rusty: that is bog iron. With the pick in your hands, hold the left mouse button and let go to swing. `E` takes up what comes loose. Put the basket on first, it holds far more than your hands.
4. Iron needs charcoal. Choose the clamp among the plans, set it out in the yard, stack it with cordwood, cover it and light it. Watch the smoke, stop the cracks, and close the vents when it runs thin and blue.
5. Build the bloomery the same way. Break and sort your ore at the dressing stone, dry the furnace with a small fire, then charge charcoal and ore in turns and keep the bellows going. Tap the slag when it gurgles. When no ore is left in the shaft, break it open and carry the bloom to the stump while it is hot.
6. Beat it solid with light blows first, draw it out, fold it if there is still much slag in it, and cut it into bars.
7. Those bars become your drill, your wedges and a better pick, and with them the hill opens. Tap the rock and listen before you strike it, and tap the roof before you walk under it. Take a lamp. When its flame sinks, the air is going: turn round.

Rest on the cot to sleep until morning. Fires, clamps and drying timber go on meanwhile. There is no deadline, and no mistake ends a Journey: a broken bar goes back into the furnace, a fallen drift can be cleared, and the old pick can always be drawn out again.

## Your first session in Free forge

1. Walk with `W A S D` and look with the mouse. Face the hearth and press `E` to light it.
2. Take a bar from the rack with `E`. Return to the hearth and press `E` to put it in the coals.
3. Face the bellows or keep looking at the bar in the hearth. Hold `Shift` at the hearth for a closer view. Click the left mouse button in a slow, steady rhythm, about once a second. Each click is a full downward stroke and delivers a puff of air; holding the button down leaves the handle at the bottom. Clicking faster than the handle moves does not help. Too much wind cools the fire.
4. When the bar glows orange (the heat line at the hearth adds "forging heat"), take it with `E` and set it on the anvil with `E`. The camera moves closer and the mouse now aims the hammer.
5. Try a light hit, then a stronger one nearby. Watch the outline against the dashed centreline. Press `Q` twice to flip the work. If the bar cools, take it back to the hearth. Reheating preserves the shape.
6. Press `P` to pick a guide. The row of colour under the strip shows what each part of the bar still needs, and the line under it says how to strike where you aim ([Reading the work](#reading-the-work), [Drawing a taper](#drawing-a-taper)).
7. Press `F` at the anvil when you like the result. You can also let a worked piece finish, as bare metal, by quenching it in the tub or the oil pot: it finishes when the quench says how hard it came out, in the bath or in hand if you lift it out before then (or, for a piece the quench does not harden, once it is below about 220 °C); `H` at the anvil adds the grip. Take it with `E`, inspect with `I`, and display it on the rack or keep shaping it.

To take a blade further, harden, temper and sharpen it: see [Hardening and tempering](#hardening-and-tempering).

## Controls

Nobody has to learn these before they start. The game names a key where you first need it, one at a time, and stops once you have used it. `K` shows every key of the place you are at, and `Every key` on the title card shows them all.

| Input | In the workshop |
| --- | --- |
| W A S D / mouse | Walk / look around |
| E | Use the targeted station, take the bar or set it down |
| Left mouse at the bellows or with the bar in the hearth | Click to pump: each click is a full stroke |
| Hold Shift while looking at the bar in the hearth | Zoom in to watch the metal heat up |
| Wheel with the bar in the hearth | Scrolling down draws it back, scrolling up pushes it deeper again, a centimetre a notch. It never goes deeper than where it rests, and each time it goes into the coals it starts at full depth. The tongs keep about 10 cm of an ordinary bar out of the fire, and half the free length of a short one (never less than their jaws); held well up the bar, slide the tongs toward its end at the anvil (`G`) to put more in |
| Backspace twice within 3 s | Free forge only: discard the current piece and put fresh stock of the same steel on the rack. The guide you chose stays |
| Q at the rack, before the piece there is worked | Free forge only: swap it for the other steel: mild or high-carbon |
| E at the magnet with the bar in hand | Touch the magnet to the steel; aiming the bar at it swings it over too. It clicks on while the steel is magnetic and stops pulling once it turns non-magnetic, the sign that it is ready to quench. Mild steel lets go near 770 °C; high-carbon lets go when it turns to austenite, about 730–750 °C, and grabs again as it cools |
| E at the oil pot / temper plate | Quench the piece in oil / lay it on the plate to temper |
| Shift + E at the tub or the oil pot | Lay the piece in flat instead of tip-first. It goes under whole |
| Q at the tub or the oil pot | Dip only the tip (3 cm), or all of it again |
| Wheel at the tub or the oil pot | Scrolling down lifts the tip, scrolling up dips it deeper, a centimetre a notch, before the bar goes in as well; the prompt says how much is under. The next dip starts where you left it, also after a reload. A piece laid in flat goes in whole |
| E at the vise / grindstone | Clamp the piece in the vise / take it to the grindstone |
| I | Inspect any piece in hand. Move the mouse to rotate and press I or E to return |
| K | Show every key of the place you are at, or hide them |
| F2 | Cycle Balanced, High and Performance graphics |
| F3 | Toggle simulation and rendering diagnostics |
| Esc | Pause and release the mouse |

| Input | At the anvil |
| --- | --- |
| Mouse / Shift + mouse | Aim along and across the bar / fine aim |
| Hold left mouse, then release | Build power and strike. A quick tap delivers 15 J in game |
| 1 / 2 / 3 | Set the power limit to 30 / 60 / 90 J |
| W / S | Push the bar away from you / draw it toward you across the face |
| A / D | Slide the bar along the face: A to the left, toward the horn, D to the right, toward the heel |
| Wheel | Roll the bar in the tongs, 10° a notch |
| Q | Square the bar, then turn it a quarter at a time. Pressed as the hammer falls, Q or X waits until the blow lands |
| Hold right mouse + move up or down | Tilt the bar |
| Hold Z + move left or right | Angle the hammer, up to 30° either way |
| Shift | Slows the aim, the slides, the tilt and the hammer angle to a quarter |
| X | Level: bar flat, hammer square, roll squared |
| G | Tap to take the other end in the tongs. The aim stays on the same metal; if that leaves it hanging over the step, the bar slides toward the heel just far enough to lie on the face. Hold and move left or right to slide the tongs up the bar |
| Hold V | Sight down the bar in the cross-section view |
| R | Cycle the hammer: face, cross-peen across the bar (draws), cross-peen along the bar (spreads) |
| P | Cycle through Spatula, Paddle, Knife, Short sword and Freehand. The remark names the guide now drawn and the next one. With the bar anywhere but on the anvil, `P` says how to get it there. On a Journey the guides are for tools and parts, and Shift + P goes back one |
| F | Free forge only: mark any shape finished or reopen it while the hammer is idle. On a Journey nothing is ever finished: a tool is worked on for as long as it is used |
| H | Free forge only: show or hide the decorative grip on a finished piece |
| C | Enter or cancel the cut preview (Free forge only) |
| T | On a Journey: take the hardy, the eye punch or the drift, or the hammer alone. The hardy cuts a bar in two, the punch opens an eye from both sides, the drift widens it |
| B | On a Journey: lay the bar across the horn, to bend it round, or along the face again |
| E | Lift the bar and leave the anvil view |

| Input | At the vise |
| --- | --- |
| Mouse left or right | Move the tool along the bar. It stays out of the jaws. Shift slows it |
| A / D | Loosen the jaws and slide the piece through them |
| Q / X | Turn the piece a quarter turn / over in the jaws |
| Wheel / Shift + wheel | Tilt the file or stone about the bar, 5° / 1° a notch (the saw and the drill always work square). Tilted, the readout gives the width of the bevel under the tool and the thickness left at that edge; with a blade on edge it says to lay it flat (Q) instead. Untilted, it says to tilt until an edge is worked. Turning a bevelled piece over brings the other edge under the tool, and the readout says so |
| 1 | Hacksaw. The readout gives the cut against the metal it has to go through, and the strip marks the kerf |
| 2 | File. Press again to switch between cross-filing and draw-filing |
| 3 | Brace drill. Press again to change the bit (5 mm or 3 mm). The readout gives the hole's depth against the metal it has to go through, and counts the holes through apart from those only started. Too near another hole, it says how far to move. The strip shows each hole as a ring, dark as deep as it goes |
| 4 | Whetstones. Press again for coarse, fine and the strop. They take about a hundredth of a millimetre a stroke, a little more bearing down: cut a bevel with the file or at the wheel first |
| Hold left mouse, then release | One stroke: the tool cuts on the push and returns on release. Files, saw and drill skate on hardened steel, and on steel hotter than about 300 °C under them (it would draw their temper: let it cool, or cool it in the tub). Stones and the strop cut either |
| Shift + left mouse | Bear down for more bite |
| E | Loosen the vise and take the piece |

| Input | At the grindstone |
| --- | --- |
| Space, pressed and released in a rhythm, about as long down as up | Tread the pedal. The wheel runs down by itself and under load |
| Hold left mouse / Shift + left mouse | Press the piece to the wheel / bear down. Sparks stream off the rim where it bites, only a few from a wet wheel. The wheel rides the highest metal under it: on a bent or wavy bar the readout names the high spot it is grinding and how far below it the aim lies, until the wheel reaches the aim |
| Mouse left or right | Move the piece across the wheel. Shift slows it. The strip is drawn as you see the bar, tip on the left, and its marker follows the mouse; the readout says where the wheel touches |
| Wheel / Shift + wheel | Tilt the piece against the wheel, 5° / 1° a notch. Tilted, the readout gives the bevel's width and the thickness left at the edge; with a blade on edge it says to lay it flat (Q) instead. Untilted, it says to tilt until an edge is worked. Turning a bevelled piece over brings the other edge to the wheel, and the readout says so |
| Q / X | Turn the piece a quarter turn / over in the hands |
| T | Fill the trough. A wet wheel carries away most of the heat; dry grinding can draw a hardened blade's temper |
| E | Take the piece away from the wheel |

The rest belongs to the Journey. The prompt names the keys for whatever you are looking at.

| Input | On your back and in your hands |
| --- | --- |
| Tab | Open or close the ledger. In it, A / D turn to another part of the book and W / S or the wheel to another page. F turns a page over, E does what the page offers, and T changes the handwriting to plain type |
| B | Hang what you hold on your belt, or take the last thing from it. It has room for a few small tools |
| V / Shift + V | Put what you hold in the basket on your back, or take something out / set the whole basket down |
| Hold left mouse, then release | One stroke with whatever the work needs: axe, saw, trowel, spade, drawknife |
| Wheel | Turn what you are placing, or choose another cut at the trestles |
| Right mouse | Leave off placing it |
| Shift + E at something marked out or half built | Take it down again and get its materials back |

| Input | In the hill |
| --- | --- |
| 1 / 2 / 3 / 4 / 5 | Pick or sledge / hammer / drill / wedges / pry bar, from your belt or from the ground beside you |
| Left mouse, a quick tap | Listen to the rock. It rings, knocks, drums or rattles for what is really behind it |
| Hold left mouse, then release | Swing. With the drill or a wedge you strike it with the hammer on your belt. With the hammer or the sledge you can knock out a prop |
| Wheel | Turn the drill between blows, or it jams |
| Hold right mouse | Lean on the pry bar at a crack or under a loose block. With the drill: draw it out, and its dust with it |
| Shift | A lighter blow and a lighter push |
| L / hold L | Hang the lamp on a prop or a wall, or take it back / hold it out before you. Near laid firewood, `L` lights it |
| Space | Climb a ledge, or out of a hole |

| Input | At the furnace, the stone and the stump |
| --- | --- |
| Left mouse | Pump the furnace's bellows / break a lump on the dressing stone / strike the bloom on the stump |
| Right mouse | Throw in charcoal / throw a bad piece out / turn the bloom |
| R | Ore into the furnace / sand on a folded seam before you weld it |
| T | Limestone into the furnace |
| F | Light the furnace, and tap its slag once it burns / sweep up and lay out more ore / cut a long bloom half through and fold it |
| Hold G / G | Break the furnace open / cut the bloom into bars |
| A / D | Go along the seam as you weld it |
| E | Step back, or lift the bloom |

Settings are on the title (pause) screen, and each game shows its own:

- **Pace**, in both: Workshop, the default, heats the coals 3.5× faster and in a Journey also drills 8× faster. Realistic uses true times.
- **Real damage**, in Free forge, off by default: burnt steel crumbles, cracks grow in the quench, and a crack worked to its end snaps the bar.
- **Tools really break**, in a Journey, on by default: the same rule for all your iron. Off, a break is only announced.
- **Captions**, in a Journey, on by default: words for the sounds that matter, such as the knock of hollow rock.
- **Steady view**, in a Journey, off by default: the view does not jolt with blows, landings and falling rock.

### Editing the shape

Press `C` at the anvil while the hammer is idle. The red overlay shows material that would come off. The small end view shows the retained cross-section in grey. The number keys temporarily select an edit instead of a power limit.

| Key | Edit | Preview |
| --- | --- | --- |
| 1 | Bevel | Clips one corner of the cross-section from the cursor toward the end |
| 2 | Slope | Removes a progressively deeper wedge from one side |
| 3 | Trim | Shortens the piece at a section boundary, keeping at least 16 cm in the game |

Move the mouse horizontally to set the start and vertically to change depth. Hold `Shift` for finer control. `Q` or the wheel rotates the view and the piece together. With a guide active, the preview compares current and projected fit. Left-click to apply, or right-click to cancel. Applying a cut is permanent for this piece. The game discards the offcut and preserves the retained material's heat and damage.

These edits are a game abstraction available at any temperature. They affect the actual mesh and simulated volume. Hammering still conserves volume. The small end face stays finite so the mesh remains closed.

### Reading the work

The coloured strip is a side view of the bar. The end by the tongs is always on the left, and the words over its two ends say which is which: **tang** on the left and **tip** on the right, the other way round once `G` takes the tip. Once the bar at your aim is plainly wider than it is thick, or thicker than wide, its title says which way it lies: **bar flat** or **bar on edge**. Once you turn it over (`Q` twice), the title says so: **bar flat, turned over** or **bar on its other edge**, or just **turned over** while the section is still near square. Its outline follows the displaced metal and its colour tracks local heat. The white line marks your aim; along the underside, green marks where the bar rests on the anvil and dashed brown where there is a gap. The inset labelled **AT AIM** shows the rotated cross-section there over the anvil's top, with the contact patch in green and the hammer's face in white, and the line below the strip says what is under the aim. The numbers show the current or last blow, selected power limit and surface temperature at the aim point. The word after them is the heat at the aim: **Too hot** within 30 K of the steel's burn point, and **Burnt** once the coals have burnt it there, ahead of anything the guide says (with Real damage on, a burnt part crumbles under the hammer; off, it is only brittle).

**Freehand** starts with plain stock. The selected hammer face changes how broadly a hit spreads and how much the bar lengthens. A hit on one face can move a section away from the dashed line, which marks the original axis of the bar.

**Optional guides** draw two brass lines around the original axis. Press `P` to cycle through the outlines and back to Freehand. A guide never changes a hit, moves your aim or removes material. The same inputs under the same conditions give you the same metal with any guide.

**Fit** compares local width and thickness with the reference. With a guide active the percentage has one decimal and, in brackets, how far the last blow moved it. “Matched here” means both spans are within 3 % of the guide (never less than half a millimetre) at your cursor; “Outside pattern” marks the unscored end. The percentage has no effect on completion and says nothing about the quality of your work.

**The guide band** is a row of colour under the strip, one block per part of the bar, and a line of advice sits under it for the part at your aim. Green is on the guide. Orange is too thick, blue too wide, violet both. A part that is too thick reads orange even where it is also too narrow, since striking it flat thins it and widens it at once; the same holds for too wide and too thin. Red means the work has gone past the guide: too thin or too narrow, with nothing left too thick or too wide. A blow can give some of it back only by costing the other dimension. Hatched grey is the part a hammer cannot draw that fine (a bar keeps its volume and a part can only be drawn out to 25 mm of length, so its area cannot fall below a quarter of the stock's, and no side below 3 mm). There the band aims at the guide's thickness, made as wide as the metal that stays requires: hammer it to that, then cut or grind the rest at the bench. Fit counts only what a hammer can reach, so a bar worked to the reachable section reads 100 %. The advice yields to the heat: in the cooling band or below it the line tells you to strike now or reheat, and nothing else. Where a blow would move nothing, because the bar is held up off the anvil at the aim or there is nothing under it, the line names no blow: it says what holds the bar up and the way out, in the same words a blow there would get.

### Drawing a taper

A blow squeezes the side you strike, and the metal leaves by the short way out of what touches it. On the stock the flat face sends about half of the squeeze into the other side and half into length; on a narrow bar more goes sideways, on a wide one more into length. The cross-peen across the bar sends three fifths to three quarters into length; turned along the bar it sends about three quarters into width. That is why a flat bar struck only on its flat face grows into a spatula. In the advice, as in the strip's title, flat means the broad face is up and the edge means the narrow one: a bar struck on edge until it is thicker than wide is told to strike the edge to thin it. This is the method:

1. Work from the tip back, so each blow draws metal along toward a part you have not worked yet.
2. Strike, `Q`, strike: a few blows on the flat, a quarter turn, then blows on the edge. The flat blows thin the bar and widen it; the edge blows bring the width back and thicken it a little. Alternating draws a taper without spreading it.
3. Knock the width back on the edge when it spreads. A part that is too wide is struck on the edge; a part that is too thick is struck flat.
4. Press `R` for the cross-peen across the bar to draw faster while the part is far from the guide. `R` again turns it along the bar to spread a part that is too narrow, though only by thinning it; `R` once more returns to the face to dress it.
5. Go lighter near the guide, with `2`, with `1`, and at the end with a tap.

Hold still for a moment and the advice line tries the blows for you on a copy of the bar: each face, each power, as the bar lies and turned with `Q`. It names the one that brings the whole bar nearest the guide: “13 mm too thick, 22 mm too narrow here: Q, then strike flat”. When there is much more to do somewhere else it sends you there, once, and names `A` or `D` if that part hangs past the anvil. While you move, it shows only the numbers under your aim. When no blow helps any more it says “As near the guide as the hammer gets it”, and what is left: metal that stands over is cut or ground at the bench, and metal that is missing does not come back.

### Cracks and breaks

Part of each blow's strain pulls a free surface apart. Spreading a thin, wide section under the face pulls at its edges, and thinning a neck between fatter parts pulls it along the bar.

- **Heat.** Hot steel takes a great deal of this; steel worked below its forging heat takes little. That heat is about 850 K (577 °C) for mild steel and 1000 K (727 °C) for high-carbon. Below it a blow still lands and moves the metal, only less, and it is where cracks grow fastest. The game says so: “A dead clink. Too cold: it moves little and may crack — back to the coals.” The advice line reads “Too cold here: it moves little and may crack. Reheat”.
- **Condition.** Blue heat, work hardening, burning, coarse grain and martensite all take more away.
- **Healing.** A little of the damage heals in the fire. Past that, a crack shows on the bar, starting at its thin edges, and a remark says so. A cracked bar rings dead under the hammer.

The bar parts in two ways:

- **Driven through.** Under the cross-peen, either way round, a spot hammered thinner than 1.2 mm parts: you cut it. This happens whatever the Real damage setting. The advice line warns “A hair from parting here” when the next blow could part the web under the peen, with a guide or in Freehand. It warns from 1.7 mm at keys `1` and `2` and from 1.8 mm at `3`, the peen either way: a hot thin web takes the most a blow can do even at `1`. Near the end a blow thins a web less and less, so a full 90 J blow cannot drive even a 3.5 mm web through; that is why the warning comes so late. It reads the thinnest web the peen reaches, not only the spot under the aim.
- **Snapped.** With **Real damage** on, a crack that reaches its end breaks the bar. With it off, the remark says “That would have broken it” and the bar holds.

Either way the tongs keep their side, and the rest drops nearly straight down: it lies on the anvil if any of it parted over it, or else falls to the floor beside it, where it bounces once or twice. It cools where it lands, glowing. A break so near the tongs that nothing would be left to hold is refused.

**Finished work** keeps every dent, offset, cut and surface mark. The only addition is an optional wood and brass grip. Finishing never reshapes or polishes the metal. `F` works at any temperature, even with no guide. A piece changed by striking or cutting also finishes automatically, as bare metal, in the tub or the oil pot: with the quench's word on how hard it came out, or below about 220 °C if the quench does not harden it. The result line under a finished piece in hand or in a quench keeps its hardness, once it has settled (not while it is still hot from the fire or still hardening); `H` at the anvil adds the grip. You can change guides, reheat, cut or hammer without losing the finish. `H` toggles the grip independently. The grip is hidden while the piece is in the hearth or tub. `Backspace`, pressed twice, discards the piece for fresh stock and resets its settings; the guide you chose stays. There is no undo: the save holds only the current piece, so a discarded piece is gone.

### Hardening and tempering

Work in the order a smith would, because hardened steel refuses the soft-steel tools:

1. **Shape it, then saw, file and drill while it is soft.** The saw, the files and the drill skate on hardened steel.
2. **Harden.** Heat the working end until the magnet lets go at its tip (it reads the outer 3 cm; if only the tip lets go and further up still snaps, heat the rest with the bar deeper in the coals). Mild steel lets go near 770 °C. High-carbon steel lets go when it turns to austenite, at about 730–750 °C, and grabs again as it cools, so quench before it does: straight from the fire, not after waiting for a thick end. Water hardens hardest; oil is gentler and less likely to crack. To harden only the tip, as on a chisel, press `Q` at the tub: 3 cm go under, and the body cools in the air and stays soft. A knife's edge runs along its side, so a blade goes in whole. Only high-carbon steel gets truly hard (60–65 HRC); mild steel hardens only partly, to about 30–45 HRC in water and 10–25 in oil. The quench says when to leave the piece in (still too hot to be hard, then still hardening until less than about 1 HRC is still to come), how hard it came out, or why it stayed soft, and finishes a worked piece with that last word. Lift it out before then and it says what that means (still hot enough to go soft in the air, or finishing its hardening in the air), then watches it in hand and says how hard it will be once cold. Back in the fire, the watch ends.
3. **Brighten a strip.** Temper colours show only on bright metal, never through scale or forge black. Stone or grind a strip bright before tempering.
4. **Temper** on the plate and watch the strip. The smith leans over the plate while you face it; look away to stand up. The prompt names the colour, the one it is turning to, and the plate's heat (a scaled-over bar shows none, so stone or grind a strip bright first, on the part that lies on the plate): straw for a hard edge, purple to blue for a tougher one. On a plate heated by a working fire the colours run in seconds; a banked fire runs them slower. The plate touches 30 cm of the bar from 6 cm past the tongs; a bar longer than 36 cm slides back so its last 30 cm, the free end, lie on it, and the plate says when hardened metal by the tongs hangs off it. Once finished, the result line gives the hardness as a range (about 57–63 HRC) when the temper or a dry-ground patch has left it uneven. Lift the piece off when the colour you want reaches the edge, and dip it in the tub: hot off the plate, the colours keep running.
5. **Grind and stone the edge.** Rough the bevels on the grindstone, wet so the edge stays cool; dry grinding heats it and can draw the temper. The stones and the strop are for the last fraction of a millimetre, not for cutting a bevel.

## Design direction

The goal is a workshop the player can learn by watching, listening and experimenting. A few principles guide development.

- **Let the material remember.** Heat fades, scale builds up and a dent stays on the face that took the blow. Each action should leave evidence the next action can build on.
- **Connect the workshop.** Airflow changes the fire. Cold stock draws heat from the coals. Hot iron casts light on nearby objects. The same simulation state should drive the mechanics, sound and image.
- **Make cause and effect visible.** The ring of a hit, the colour of the bar and the response of the metal should help players judge their work. The side view and optional diagnostics make those relationships easier to learn.
- **Let the player define success.** Every shape can be finished, including deliberately asymmetric work. Guides help players compare shapes and explore alternatives. The longer-term goal is to let grip, contact, temperature and impact determine what players can make.
- **Keep the workshop readable.** Cool dusk light, warm coals, worn materials and procedural sound give the room character. The player should still be able to see the edge of the work against the anvil.

### Grounded Dusk

The [visual reference guide](./docs/reference/grounded-dusk/README.md) pairs the four target views with practical checks for lighting, materials and effects. The game uses local textures, procedural surface detail, a distant valley backdrop and simulation-driven fire and water.

Press `F2` during play to cycle quality. Balanced starts with a 1600 × 900 pixel budget. High allows up to 2560 × 1440. Performance caps the budget at 1152 × 648 and disables bloom and screen-space contact shading. These limits preserve the window aspect ratio. A smaller display may look the same on High and Balanced. Use `F3` to check the current setting and frame rate.

### What the simulation models

A 20 Hz worker tracks surface and core heat, conduction between sections, cooling, scale, work hardening and damage. The bar has 48 sections with 16 outline points each. Blows redistribute metal while conserving section volume. Each section can move away from the original axis, so compressing one face leaves the lower face at its previous height.

The model uses accelerated heating and simplified support. The bar moves, tilts and rolls freely and rests on whatever part of the anvil is under it; the cross-section view shows the support, the contact patch and the hammer's footprint. A blow moves metal where the bar rests on the anvil, and also where a dented section hovers up to a centimetre over a hollow with the bar resting within about 4 cm of the blow, since a hot bar is driven down there. Where the bar stands proud of the anvil or spans a gap, a blow first sets it down: a hot bar bends onto the anvil and the rest of the blow forges it there, while cold, stout stock only springs. Along the horn the bar spreads more than it lengthens, and a blow half over the heel end or the step's edge sets a shoulder. Where the tongs or the tilt hold the bar off the anvil, or nothing is under it, a blow moves no metal. The anvil draws heat only from the part of the bar that touches it. Cuts work from the tang end: tap `G` to take it if you hold the tip. Quenching cools the work with steam in water and flame in oil.

The steel is plain carbon steel in two grades: mild (0.2 % carbon) and high-carbon (0.8 %). The carbon sets the temperatures at which the steel transforms and burns, how fast a quench has to be, and how hard it gets. The worker tracks the steel's structure along the bar: heating past the transformation turns it to austenite, a quench fast enough to beat pearlite turns that to hard martensite, tempering draws the hardness back over time, and overheating coarsens the grain until a normalizing cycle refines it ([M5 plan](./docs/13_m5_heat_treatment_plan.md)). The bench tools cut the same mesh the hammer shapes, and the grindstone heats the edge by friction.

**Roadmap** — Built so far, from [End-to-end smithing](./docs/09_end_to_end_smithing_plan.md) ([visual companion](./docs/09_end_to_end_smithing_plan.html)) and the [base game](./docs/19_base_game_plan.md) ([visual companion](./docs/19_base_game_plan.html)):

- M0, the foundation: station controllers, the workpiece and saves
- M1, free handling at the anvil
- M5, steel and heat treatment
- M6, the vise, files, saw, drill and grindstone
- the [playtest fixes](./docs/15_playtest_fixes_plan.md), which carry the first slice of M2: the set-down, the horn's spread, the shoulder and cooling only where the bar touches
- the base game: the hill and its mine, smelting from ore to steel, the workshop to restore, and the Journey that ties them together. From the smithing roadmap it took M3, bending, together with punched eyes, a simple form of M7's handles, and M8's record of each piece

Later come:

- the rest of M2: the angled blow, which forges a bevel or a wedge, and drawing across the horn
- M4, hot cuts at the anvil
- the rest of M7: guards and full assembly
- more ores, coal, casting, pumps and weather: [docs/00](./docs/00_master_index.md) keeps the list

## Development

| Command | Purpose |
| --- | --- |
| `npm run typecheck` | Check TypeScript without emitting files |
| `npm test` | Run the Vitest suite |
| `npm run journey` | Play a whole Journey without a browser, from the letter to the blade over the hearth. It takes minutes, so `npm test` leaves it out |
| `npm run build` | Typecheck and produce the production build in `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm run e2e` | Run the browser suite in Chromium: the forge from cold hearth to finished piece, heat treatment, the bench, bends and eyes, the rock face and the mine, ore to bar, a day in the workshop, and saves |
| `npm run film` | Cut a film of the Journey, played by the script. How: [tools/film](./tools/film/README.md) |

Install Chromium once with `npx playwright install chromium`. Stop the local Vite dev server before running the default browser suite. Playwright starts its own server on port 5199; set `EV_E2E_PORT` to run a second suite from another checkout at the same time. On Windows the suite runs full Chromium on the GPU through Direct3D 11. Elsewhere, or with `EV_E2E_GL=software`, it draws on the CPU, which is much slower ([playwright.config.ts](./playwright.config.ts)). It plays in real time, so a busy machine can make its timing-sensitive checks fail. Import `test` from [the browser fixtures](./e2e/fixtures.ts) to fake pointer lock and keep automated tests from capturing the desktop cursor.

The pure simulation and geometry code lives in [sim](./src/sim/) and [forge](./src/forge/). [Game rules](./src/game/) and [core](./src/core/) connect input to the [world](./src/world/), [renderer](./src/render/), [audio](./src/audio/) and [HUD](./src/ui/). Shared types and constants live in [contracts](./src/contracts/).

## Design documents

The [original prototype plan](./PLAN.md) records the first milestone. The roadmap and milestone plans record what was decided and built:

- [09 · End-to-end smithing roadmap](./docs/09_end_to_end_smithing_plan.md) ([visual companion](./docs/09_end_to_end_smithing_plan.html)), which supersedes [08 · Freehand forging](./docs/08_freehand_forging_plan.md)
- [10 · M0 foundation](./docs/10_m0_foundation_plan.md) and [11 · Parallel tracks](./docs/11_parallel_tracks.md)
- [12 · M1 handling](./docs/12_m1_handling_plan.md), [13 · M5 heat treatment](./docs/13_m5_heat_treatment_plan.md) and [14 · M6 bench tools](./docs/14_m6_bench_tools_plan.md)
- [15 · Playtest fixes](./docs/15_playtest_fixes_plan.md) ([visual companion](./docs/15_playtest_fixes_plan.html)), [16 · Replay fixes and strike v2](./docs/16_replay_fixes_and_strike_v2_plan.md), [17 · Strike v2 design](./docs/17_strike_v2_design.md) and [18 · Bench and heat follow-ups](./docs/18_bench_and_heat_followups_plan.md)
- [19 · The base game](./docs/19_base_game_plan.md) ([visual companion](./docs/19_base_game_plan.html)), [20 · Design choices](./docs/20_design_choices.md) ([with a search](./docs/20_design_choices.html)) and [21 · The six briefs](./docs/21_track_briefs.md)

The design documents below describe the base game as it is built. Each says what was left for later.

| The game | How it works |
| --- | --- |
| [00 · Vision and index](./docs/00_master_index.md) | [03 · Mining and geology](./docs/03_mining_and_geology_system.md) |
| [01 · Product requirements](./docs/01_prd.md) | [04 · Smelting and smithing](./docs/04_metallurgy_and_smithing_system.md) |
| [02 · Art and audio](./docs/02_art_and_audio_direction.md) | [05 · Workshop and crafting](./docs/05_workshop_building_and_crafting.md) |
| [06 · The Journey](./docs/06_gameplay_loop_progression_and_originality.md) | [07 · Architecture](./docs/07_system_architecture_and_tech_spec.md) |

## License

Released under the [MIT License](./LICENSE).
