<h1 align="center">Ember &amp; Vein</h1>

<p align="center">A first-person blacksmithing game for desktop browsers.<br>
Dig the ore, smelt the iron and forge the tools that take you deeper into the hill.</p>

<p align="center"><a href="#quick-start"><strong>Quick start</strong></a> · <a href="docs/players-guide.md">Player’s guide</a> · <a href="docs/development.md">Development</a></p>

![An orange-hot bar held in tongs above the anvil in the firelit smithy](docs/screenshots/smithy.jpg)

> The pick has rolled its point. Heat it, draw it out thin again, and dig where the stream runs rusty.
>
> — The old smith’s letter

**Journey** starts with a collapsed hearth, two bars and that pick. Clear the stones, mend the point and follow the stream to your first bog iron. Burn charcoal, build a clay furnace and hammer the spongy iron it gives you into bars. Forge a drill and wedges to split the rock underground. Tap the roof and listen before you step under it. The pegs above the hearth are waiting for a blade made from your own steel.

**Free forge** opens at dusk with a working smithy and steel on the rack. Try one blow near the tip, turn the bar over and look for the dent. Reheat it and the dent stays. When the shape feels right, quench the steel, temper it by colour and hone it at the bench.

| | |
|:---:|:---:|
| ![Rust-coloured ground beside the stream and trees along the far bank](docs/screenshots/stream.jpg)<br>The first ore | ![Lamplight on the timber supports inside the mine](docs/screenshots/mine.jpg)<br>Into the hill |
| ![Hearth, bellows and workbench in the finished smithy](docs/screenshots/hearth.jpg)<br>A fire at dusk | ![Sparks fly as the hammer strikes a hot bar on the anvil](docs/screenshots/hammer.jpg)<br>Drawing out the point |

## Quick start

This is a playable prototype. You’ll need Node.js 24, npm, a desktop browser with WebGL2, a mouse and a keyboard.

```sh
git clone https://github.com/guinacio/ember-and-vein.git
cd ember-and-vein
npm ci
npm run dev
```

Open the local URL Vite prints. Choose **Journey** or **Free forge**, then click into the game. Each mode saves separately in your browser.

Walk with **W A S D** and look with the mouse. Press **E** to read the letter, pick something up or use a station. At the anvil, hold the **left mouse button** and release to strike. **Tab** opens the Journey ledger, **K** shows controls for your current station and **Esc** pauses.

<details>
<summary>Key reference by station</summary>

| Input | In the workshop |
| --- | --- |
| W A S D / mouse | Walk / look |
| E / I | Use, take or set down / inspect |
| Left mouse / Shift | Pump the bellows / look closer at the hearth |
| Wheel / Q | Adjust depth / switch between dipping the tip and the whole bar |
| Shift + E | Quench flat |
| Q at the rack / Backspace twice | Free forge only. Change steel before working it / scrap the piece |
| K / Esc | Show keys / pause |
| F2 / F3 | Graphics quality / diagnostics |

| Input | At the anvil |
| --- | --- |
| Mouse / Shift + mouse | Aim / fine aim |
| Left mouse / 1 2 3 | Hold and release to strike / set the power limit |
| W S / A D | Push or pull / slide along the face |
| Wheel / Q / right mouse | Roll / square and turn / hold to tilt |
| Z / X / G | Angle the hammer / level / change grip |
| R / V / P | Change hammer face / sight along the bar / cycle guides |
| F / H / C | Free forge only. Finish or reopen / toggle grip / preview cuts |
| T / B | Journey only. Change tool / lay across the horn |
| E | Lift the bar |

| Input | At the vise |
| --- | --- |
| 1 2 3 4 | Saw, file, drill or whetstone |
| Mouse / left mouse | Position / stroke |
| Wheel / Shift | Tilt / finer tilt or firmer stroke |
| A D / Q / X / E | Slide / turn / flip / release |

| Input | At the grindstone |
| --- | --- |
| Space / T | Tread the pedal / fill the trough |
| Mouse / left mouse | Move the piece / press it to the wheel |
| Wheel / Shift | Tilt / finer tilt or more pressure |
| Q / X / E | Turn / flip / take away |

| Input | On your back and in your hands |
| --- | --- |
| Tab / B / V | Ledger / belt / basket |
| Shift + V / Shift + E | Set down the basket / take down unfinished or empty movable furniture |
| Left mouse / wheel / right mouse | Work / rotate placement / cancel |

| Input | In the hill |
| --- | --- |
| 1 2 3 4 5 | Pick or sledge, hammer, drill, wedges, pry bar |
| Left mouse / Shift | Tap to listen, hold and release to strike / lighter blows |
| Wheel / right mouse | Turn the drill / withdraw it or lean on the bar |
| L / Space | Hang or carry the lamp, hold to reach out / climb |

| Input | At the furnace, the stone and the stump |
| --- | --- |
| Left mouse | Pump, break ore or strike the bloom |
| Right mouse | Add charcoal, discard ore or turn the bloom |
| R / T | Add ore or sand / add limestone |
| F | Light, tap slag, sweep up or fold |
| G / A D / E | Open the furnace or cut bars / follow the seam / step back or lift |

</details>

[First day in the smithy](docs/players-guide.md#your-first-day-on-a-journey) · [How the simulation works](docs/development.md#what-the-simulation-models) · [Design plans](docs/development.md#design-documents) · [MIT License](LICENSE)
