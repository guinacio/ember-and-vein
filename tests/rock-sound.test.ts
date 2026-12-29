/** Claim 9 of docs/03 §11: the four sounds are true, and told apart by their numbers. */
import { describe, expect, it } from 'vitest';
import type { SoundKind, Vec3 } from '../src/contracts/rock';
import { SITE } from '../src/contracts/site';
import { THE_HILL } from '../src/rock/hill';
import { massOf } from '../src/rock/mass';
import { middleOf } from '../src/rock/solid';
import { HEARS_M, sound, type Sounded } from '../src/rock/sound';
import { add, scale } from '../src/rock/vec';
import { openBench } from './helpers/rockBench';

/** From docs/03 §3: pitch and length. A rattle and a knock share pitches, so length tells them apart. */
const TABLE: Readonly<Record<SoundKind, { pitch: [number, number]; lasts: number }>> = {
  ring: { pitch: [620, 920], lasts: 0.2 }, knock: { pitch: [175, 310], lasts: 0.1 }, drum: { pitch: [90, 165], lasts: 0.45 }, rattle: { pitch: [120, 210], lasts: 0.08 },
};
const byNumbers = ({ pitchHz, lastsS }: Sounded): SoundKind[] => (Object.keys(TABLE) as SoundKind[]).filter((kind) => {
  const { pitch, lasts } = TABLE[kind];
  return pitchHz >= pitch[0] && pitchHz <= pitch[1] && Math.abs(lastsS - lasts) < 0.005;
});

describe('claim 9: sounding', () => {
  it('tells solid rock, ore, a void and a loose slab apart, by the numbers alone, at fifty places each', () => {
    // Rooms along the ore and beside each other, so that there is something of everything to tap.
    const bench = openBench({ ...THE_HILL, openings: [...THE_HILL.openings, { min: [21, 0, 2.2], max: [24, 1.8, 3.4] }, { min: [16, 0, 6.6], max: [20, 1.8, 7.8] }, { min: [16, 0, 11], max: [22, 1.8, 13] }, { min: [21.6, 0, 6.6], max: [25, 1.8, 7.4] }] });
    const { mass } = bench;
    const places: Record<SoundKind, number> = { ring: 0, knock: 0, drum: 0, rattle: 0 };
    for (const [min, max] of [[[15, 0, 2], [25, 2, 8]], [[15.8, 0, 10.8], [22.2, 2, 13.2]]] as [Vec3, Vec3][]) for (const block of mass.near(min, max)) {
      const { bare } = mass.touch(block);
      block.solid.faces.forEach((face, i) => {
        if (bare[i]! < 0.01 || Math.abs(face.n[1]) > 0.5) return;
        const at = middleOf(face.loop), dir = scale(face.n, -1);
        if (!mass.isOpen(add(at, face.n, 0.08))) return;
        const heard = sound(mass, block, at, dir)!;
        expect(byNumbers(heard), JSON.stringify(heard)).toEqual([heard.kind]);
        places[heard.kind]++;
        // And it is the truth.
        const along = Array.from({ length: Math.round((HEARS_M - 0.18) / 0.02) }, (_, n) => add(at, dir, 0.19 + n * 0.02));
        const hollow = along.some((p) => mass.isOpen(p)), ore = block.cell.ore01 > 0 || along.some((p) => (mass.blockAt(p)?.cell.ore01 ?? 0) > 0);
        // The tap hears in steps of a hand's width, so a corner that just reaches in may be missed.
        if (heard.kind === 'ring') expect(along.filter((p) => mass.isOpen(p)).length).toBeLessThan(5);
        if (heard.kind === 'drum') expect(hollow).toBe(true);
        if (heard.kind === 'knock') expect(ore).toBe(true);
      });
    }
    for (const kind of Object.keys(places) as SoundKind[]) expect(places[kind], kind).toBeGreaterThanOrEqual(50);
  });

  it('earth does not ring: in the bog a tap finds the crust of ore, or nothing', () => {
    const { mass } = openBench(), heard = new Map<string, Set<string>>(), { bog } = SITE;
    for (const block of mass.near([bog.minX + 0.3, bog.floorY, bog.minZ + 0.3], [bog.maxX - 0.3, 0, bog.maxZ - 0.3])) {
      const { layer } = block.cell, { centre, max } = block.solid;
      for (const [at, dir] of [[[centre[0], max[1], centre[2]], [0, -1, 0]], [centre, [1, 0, 0]]] as [Vec3, Vec3][]) {
        const kinds = heard.get(`${layer.id} ${dir[1] ? 'down' : 'along'}`) ?? new Set();
        kinds.add(sound(mass, block, at, dir)?.kind ?? 'nothing');
        heard.set(`${layer.id} ${dir[1] ? 'down' : 'along'}`, kinds);
      }
    }
    const said = Object.fromEntries([...heard].map(([where, kinds]) => [where, [...kinds].sort()]));
    // The crust lies a hand under the turf, and the clay is under the crust.
    expect(said).toMatchObject({ 'bogCrust down': ['knock'], 'bogCrust along': ['knock'], 'bog down': ['knock'], 'bog along': ['nothing'], 'clay down': ['nothing'], 'clay along': ['nothing'] });
  });

  it('a slab that rang before it was worked loose rattles after', () => {
    const bench = openBench();
    const solid = bench.mass.near([20.2, 0.4, 4.6], [20.3, 1.5, 5.8]).find((block) => massOf(block) > 50 && sound(bench.mass, block, [20.2, block.solid.centre[1], block.solid.centre[2]], [1, 0, 0])!.kind !== 'rattle')!;
    const at: Vec3 = [20.2, solid.solid.centre[1], solid.solid.centre[2]];
    for (const one of bench.mass.touch(solid).contacts) if (one.other) bench.mass.open(solid, one.face.plane, 1);
    expect(sound(bench.mass, solid, at, [1, 0, 0])!.kind).toBe('rattle');
  });
});
