# 02 · Art and audio

**Direction** — The smithy is the benchmark. [Grounded Dusk](./reference/grounded-dusk/README.md) collects the concept images. Compare them with the [yard studies](./reference/grounded-dusk/yard/README.md) and the [current game screenshots](../README.md). The checks below describe the intended result.

## 1. The look

A used place, seen in honest light. Cool daylight outside, warm fire inside, dark where nobody has a lamp.

1. **Light comes from things.** Sun, sky, hearth, lamp, hot iron. Nothing glows because it is important.
2. **The brightest thing is the hottest thing.** Only fire, sparks, flame and hot metal bloom.
3. **Materials keep their age.** Soot, worn edges, wet stone, split wood. No clean plastic, no chrome, no uniform noise.
4. **Shapes read first in dark and light**, before colour. A tool must be known by its outline on the wall.
5. **Repair shows.** New mortar is paler, new wood is yellower. The player can see what they built, and it ages into the rest.

Avoid: outlines, visible brush strokes, full-screen glow, glowing ore, coloured crystals, cube or low-poly terrain, green and red placement ghosts.

Everything is made for the game: procedural geometry, and textures generated or drawn for it. Nothing is downloaded.

## 2. Heat

Heat is information, so its colours are never graded for mood.

| K | Looks |
| --- | --- |
| 750 | Faint red, seen only in shade |
| 1073 | Cherry |
| 1273 | Orange |
| 1473 | Lemon |
| 1623 | White, with sparks |

The curve in `render/blackbody.ts` is calibrated against the ACES tone mapping in use, and everything hot uses it: bar, bloom, slag, coals, a heated rock face. Temper colours run from straw through bronze and purple to blue on bright metal only.

## 3. The day

A Journey needs four lights in the smithy and yard, blended by the clock. Free forge keeps dusk.

| | Sky | Sun | Mood |
| --- | --- | --- | --- |
| **Morning** | Pale, a little mist | Low, rose-gold, through the broken roof | Quiet. The hearth is grey |
| **Noon** | High and plain | Warm white, from high in the south | Work light. Hot iron looks darker than it is |
| **Dusk** | Indigo over peach | Low amber | The game's signature |
| **Night** | Slate blue | A weak moon | The hearth is the room |

Lights are the same objects all day with changing colour and strength. Their number never changes.

## 4. The ruin and the repair

Today's smithy is the target for everything in it, and each build moves the ruin toward it. Its roof gap and broken gable stay in Free forge. The whole roof, gable, door, shutter and the pegs over the hearth are new, in the same style, and belong to the Journey.

- The ruin is **sad, not dirty**: a hole of sky in the roof, rubble in the hearth, nettles at the door, dust in the light.
- A build shows as parts, not as a fade from ghost to solid. Loose stones by a half-built flue are a good picture.
- A part held in the hands before placing is drawn in its own material, faint, with a soft contact shadow where it will rest.

## 5. The yard

Small and close: a stream, a bank of clay, the edge of a wood, the adit in the hill, the gate with its box. Seen through the smithy door it must sit well behind the anvil in value.

The [yard](../src/world/yard/) now carries that treatment through the mine approach, damp banks, grass and trees. Keep the worn path legible through the scree. The [shared adit](../src/world/adit.ts) keeps the mouth and blind bend continuous as the scene changes. Preserve that geometry and the relief of the underground rock when revising the hillside.

- Work leaves traces: a black ring where a clamp burned, slag by the bloomery, chips by the trestles.
- Smoke is the yard's instrument, and its colour is information ([04](./04_metallurgy_and_smithing_system.md)): white and thick for water, yellow-grey for wood and sulphur, thin blue for done.

## 6. The mine

The hardest new picture, and the one that sells the game: **a lamp, a wall of real rock, and nothing else.**

### 6.1 Rock

- The shapes are the simulated blocks. A broken face shows beds, steps and corners because they are there.
- Edges are slightly broken and catch the lamp. No face is perfectly flat or perfectly smooth.
- **It must never look like a wall that somebody built.** The core's blocks have flat sides, and drawn as they are they read as tiles. So one block stands out of the wall and the next does not, each leans its own way, its outline wanders, and where wall meets roof the corner is filled and round. Floors are trodden, and much flatter.
- A crack is a thin, broken line while it is tight, and gapes as it opens. What gapes is what your blows have done.
- The smithy is the measure. If the rock looks plainer than its walls, the rock is not finished.
- Fresh breaks are paler and cleaner than old faces, which carry soot and tool marks.
- The material is drawn in the rock's own directions: bands along the bed, scratches where a pick has been, half a drill hole left in a split face.

| | Colour | Surface |
| --- | --- | --- |
| Shale | Blue-grey, near black when wet | Thin sheets, dull sheen |
| Limestone | Warm grey-buff | Chalky, fossils, pale fresh breaks |
| Hematite | Steel grey to liver red, with a red smear | Heavy, slightly metallic when fresh |
| Hard rock | Grey-green with white quartz | Glassy glints |
| Magnetite | Blue-black | Small bright faces that flash as the lamp moves |
| Pyrite | Pale brass | Sharp flecks |
| Rust stain | Ochre to brown | Runs down and along the bed |
| Damp | Darkens everything by a third | Shines |

### 6.2 Light

- The lamp is a small flame, warm, about 5 m of useful light. It casts shadows and swings a little when carried.
- Held low and to the side, it picks out joints and steps. Straight on, it flattens them. **Moving the lamp is how you read rock.**
- Beyond it is real darkness, but the nearest rock always keeps enough shape to walk by.
- Daylight fades over the first 12 m of the adit and stays as a pale spot behind you.
- The flame's height and colour show the air ([03](./03_mining_and_geology_system.md) section 6).

### 6.3 Movement in the air

Dust falls from a roof that is working. It hangs after a break and drifts with the draught. Smoke lies under the roof and thins toward an opening. These are signals first and effects second, so they start and stop with their cause.

## 7. Words on the screen

- A small dot, a line for prompts, a line for remarks, and captions for sounds. Nothing else while walking.
- At a station, a drawing if the work needs one, as the anvil has today. The mine's stations need none: the rock is the drawing.
- **The ledger** is a real book in the hand: rag paper, brown ink, small drawings made with the same few lines throughout. Two handwritings, the old smith's and the player's. Legible first: body text no smaller than 16 px, plain type for anyone who turns the handwriting off.
- Paper `#DFD3BA`, ink `#1E1815`, red earth `#8A3B28` for seals and marks.

## 8. Sound

Everything is synthesised, as today. **Sound is half of the simulation the player gets to see**, so a sound's pitch, length and noise come from the state and not from a list of samples.

### 8.1 Rules

1. Each sound the player must act on differs from the others in at least two ways: pitch, length, noise or rhythm.
2. It also has a visible sign or a caption ([06](./06_gameplay_loop_progression_and_originality.md) section 7).
3. Quiet places are quiet. No music under work. A few plain notes are allowed when a commission ends and when the blade is hung.
4. Sudden loud sounds go through the limiter that exists.

### 8.2 What is new

| | Sounds like | Follows |
| --- | --- | --- |
| **Tapping rock** | Four families: ring, knock, drum, rattle | The table in [03](./03_mining_and_geology_system.md) section 3 |
| **Drill** | A tick that rises as the hole deepens, dull when the edge is | Depth, edge, rock |
| **Wedge** | A note that climbs with each blow, then a crack that travels | Load on the line |
| **Block coming free** | A grind, a thump that shakes, grit after it | Mass and drop |
| **Roof** | Grit, then ticks, then a groan, then a tearing crack | The safety factor |
| **Larch prop** | Creaks long before it goes. Oak says nothing | Load and wood |
| **Mine air** | A long soft echo, drips, the lamp's small flutter | Space, damp, air |
| **Bloomery** | A breath that deepens as the shaft heats, a gurgle when slag is high | Air, slag |
| **Bloom under the hammer** | Gravel at first, then dough, then metal | Porosity |
| **Weld** | A wet slap, then a clean ring once it has taken | Heat, flux |
| **Bending** | Hot metal is silent. Cold metal pings | Heat |
| **Building** | Stone on mortar, a mallet on a peg | The step |

### 8.3 Space

Three echoes: the smithy as today, open air in the yard, and the mine, which gets stronger and darker with the size of the space around the player.

## 9. How it is judged

Pictures for each area, taken at the same places in each build, at 1600 × 900 in Balanced on a real GPU:

1. The ruin in the morning, from the door.
2. The yard at noon with a clamp burning.
3. The old drift's face, lamp held low to the left.
4. The same face after a block has come out.
5. The hard ground after a fire, with smoke under the roof.
6. The bloomery being broken open at dusk.
7. The finished smithy at night, with the blade on its pegs.
8. The ledger open at a commission.

Ask of each: can a person who has never played say what is happening, what is hot, and what is about to go wrong?
