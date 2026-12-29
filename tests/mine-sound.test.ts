/** The mine's sounds told apart by their numbers (docs/02 §8.1, docs/03 §3). */
import { describe, expect, it } from 'vitest';
import type { SoundKind } from '../src/contracts/rock';
import * as v from '../src/audio/mine/params';

const TAPS: Record<SoundKind, { hz: [number, number]; lastsS: number }> = {
  ring: { hz: [620, 920], lastsS: 0.2 }, knock: { hz: [175, 310], lastsS: 0.1 }, drum: { hz: [90, 165], lastsS: 0.45 }, rattle: { hz: [120, 210], lastsS: 0.08 },
};
const loudness = ({ notes, noises }: v.Voice) => notes.reduce((a, n) => a + n.gain, 0) + noises.reduce((a, n) => a + n.gain, 0);

describe('a tap on the rock', () => {
  it('differs between any two families in at least two of pitch, length, grit and hollowness, over their whole range', () => {
    const kinds = Object.keys(TAPS) as SoundKind[];
    for (const a of kinds) for (const b of kinds) {
      if (a >= b) continue;
      for (const ia of [0, 1]) for (const ib of [0, 1]) {
        const [x, y] = ([[a, ia], [b, ib]] as const).map(([kind, i]) => v.character(v.tapVoice({ kind, pitchHz: TAPS[kind].hz[i as 0 | 1], lastsS: TAPS[kind].lastsS, gain: 0.7 })));
        const ways = [
          Math.max(x!.pitchHz, y!.pitchHz) / Math.min(x!.pitchHz, y!.pitchHz) > 1.5,
          Math.max(x!.lastsS, y!.lastsS) / Math.min(x!.lastsS, y!.lastsS) > 1.6,
          x!.grit !== y!.grit,
          x!.hollow !== y!.hollow,
        ].filter(Boolean).length;
        expect(ways, `${a} and ${b}`).toBeGreaterThanOrEqual(2);
      }
    }
  });
});

describe('a blow', () => {
  const at = { hard01: 0.5, power01: 0.8, chippedKg: 0 };
  it('that bounces rings high in the tool; one that bites is low and short', () => {
    const bit = v.blowVoice({ ...at, bounced: false }), off = v.blowVoice({ ...at, bounced: true });
    const high = (voice: v.Voice) => Math.max(0, ...voice.notes.filter((n) => n.freqHz > 1900).map((n) => n.gain * n.decayS));
    expect(high(off)).toBeGreaterThan(10 * high(bit));
    expect(v.character(bit).pitchHz).toBeLessThan(200);
  });
  it('is louder the harder it is, and what comes off is heard to fall', () => {
    expect(loudness(v.blowVoice({ ...at, power01: 1, bounced: false }))).toBeGreaterThan(1.5 * loudness(v.blowVoice({ ...at, power01: 0.2, bounced: false })));
    expect(v.blowVoice({ ...at, bounced: false, chippedKg: 3 }).noises.length).toBeGreaterThan(v.blowVoice({ ...at, bounced: false }).noises.length);
  });
  it('on a drill sings when the edge is keen, and only knocks when it is dull or jammed', () => {
    const ring = (voice: v.Voice, hz: number) => voice.notes.find((n) => n.freqHz === hz)?.decayS ?? 0;
    expect(ring(v.drillVoice(700, 0.8, 0, false, 0), 700)).toBeGreaterThan(3 * ring(v.drillVoice(700, 0.8, 1, false, 0), 700));
    expect(v.character(v.drillVoice(700, 0.8, 0, true, 0)).lastsS).toBeLessThan(0.1);
  });
  it('on a wedge climbs with the load, and near the end the rock answers', () => {
    const [slack, tight] = [v.wedgeVoice(500, 0.1, false), v.wedgeVoice(1100, 0.95, false)];
    expect(v.character(tight).pitchHz).toBeGreaterThan(v.character(slack).pitchHz);
    expect(slack.noises).toHaveLength(0);
    expect(tight.noises.length).toBeGreaterThan(1);
  });
});

describe('the roof and what falls', () => {
  it('says each warning louder and lower than the one before, and only the last is a crack', () => {
    const loud = ([1, 2, 3] as const).map((level) => loudness(v.roofVoice(level)));
    expect(loud[1]).toBeGreaterThan(loud[0]!);
    expect(loud[2]).toBeGreaterThan(loud[1]!);
    const start = (level: 1 | 2 | 3) => Math.max(0, ...v.roofVoice(level).noises.filter((n) => n.atS === 0).map((n) => n.gain));
    expect(start(3)).toBeGreaterThan(1.8 * start(2));
  });
  it('lands lower, longer and louder the heavier it is', () => {
    const [stone, block] = [v.landedVoice(10, 3), v.landedVoice(140, 3)];
    expect(v.character(block).pitchHz).toBeLessThan(v.character(stone).pitchHz);
    expect(loudness(block)).toBeGreaterThan(loudness(stone));
    expect(v.character(block).lastsS).toBeGreaterThan(v.character(stone).lastsS);
  });
  it('echoes longer and darker the larger the space', () => {
    expect(v.echoFor(8).wet).toBeGreaterThan(v.echoFor(1.6).wet);
    expect(v.echoFor(8).cutoffHz).toBeLessThan(v.echoFor(1.6).cutoffHz);
  });
});
