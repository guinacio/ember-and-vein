/** The day's light on a room that has its evening painted in (docs/02 §3). */
import { ShaderLib } from 'three';
import { describe, expect, it } from 'vitest';
import { createSmithy } from '../src/world';
import { DUSK_SKY } from '../src/world/architecture';
import { lightAt } from '../src/world/workshop/daylight';
import { PAINTED, PAINTED_ON, turnWithTheDay } from '../src/world/workshop/painted';
import { roomOf } from '../src/world/workshop/room';

describe('the light of the day', () => {
  it('turns the evening that is painted on the room\'s walls, and leaves Free forge\'s alone', () => {
    const room = createSmithy().scene;
    const mats = roomOf(room).mats;
    const compiled = () => PAINTED_ON.map((name) => {
      const shader = { uniforms: {}, vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader };
      mats[name].onBeforeCompile(shader as never, null as never);
      return shader.fragmentShader;
    }).join('\n');
    const evening = compiled();
    // Words that track A changes in its shader must be changed in `painted.ts` too.
    for (const [words] of PAINTED) expect(evening, words).toContain(words);
    expect(evening).not.toContain('uPainted');
    turnWithTheDay(mats);
    const day = compiled();
    for (const [words, by] of PAINTED) expect(day).toContain(`${words}${by} * `);
  });

  it('dusk is Free forge\'s light', () => {
    const { sunPower, fill, colours, shine } = lightAt(19);
    expect({ sunPower, fill, shine }).toEqual({ sunPower: 2, fill: 2.65, shine: 1 });
    expect(colours).toEqual(DUSK_SKY);
  });
});
