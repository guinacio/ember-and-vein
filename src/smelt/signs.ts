/**
 * What a person standing there sees, hears and could say of a fire (docs/04 §2 to §4). Pictures, sound and words all read
 * these, so they never disagree, and none of them gives a number.
 */
import { RUINED_HEARTH } from '../contracts/building';
import { LUMP } from './bloom';
import { CLAMP } from './clamp';
import { ROAST, takesLoad, woodFor } from './roast';
import { drowned01, SHAFT, stack01 } from './shaft';
import { ramp, type Clamp, type Pit, type Shaft } from './types';

/** `none`: nothing rises. */
export type Smoke = 'white' | 'yellow' | 'blue' | 'none';

export function clampSmoke(clamp: Clamp): { smoke: Smoke; thick01: number; glow01: number; words: string } {
  if (clamp.phase === 'shut') return { smoke: 'none', thick01: 0, glow01: 0, words: 'Shut tight' };
  if (clamp.phase === 'laid') return { smoke: 'none', thick01: 0, glow01: 0, words: 'Stacked and covered' };
  if (clamp.waterKg > 0) return { smoke: 'white', thick01: 1, glow01: 0, words: 'Thick white smoke' };
  // The yellow thins toward the end, so the change does not come out of nowhere.
  if (clamp.woodKg > 0) return { smoke: 'yellow', thick01: 0.45 + 0.45 * ramp(clamp.woodKg, 0, 120), glow01: 0, words: 'Yellow-grey smoke' };
  if (clamp.doneH < CLAMP.blueH) return { smoke: 'blue', thick01: 0.3, glow01: 0, words: 'Thin blue smoke' };
  return { smoke: 'none', thick01: 0, glow01: 0.4 + 0.6 * ramp(clamp.doneH, CLAMP.blueH, CLAMP.blueH + 6), words: 'No smoke, and the cover glows' };
}

/** The colour of something hot, as a smith says it. */
export function heatWord(k: number): string {
  return k < 750 ? 'black' : k < 950 ? 'dull red' : k < 1150 ? 'cherry red' : k < 1340 ? 'orange' : k < 1540 ? 'yellow' : 'white';
}

/** So hot in the coals, a fold is still at welding heat after the way to the stump and the first blows (K). */
const WELD_READY_K = LUMP.weldK + 50;
/** A lump this near to a bed that is blown gets no hotter by waiting (K). */
const AS_HOT_AS_K = 40, BLOWN_K = 1300;

/** Even the ruin's masonry gives more than this. A hearth that does not has no charcoal on it. */
const wantsCoal = (peakK: number) => peakK < RUINED_HEARTH.peakK;
/**
 * What a weld still wants of a hearth that brings a bar to `peakK` at most, as it burns now. A bar's slow stroke brings the
 * coals to yellow and no further, and in a hearth that is too small no stroke does.
 */
export const weldHeat = (peakK: number): string => (wantsCoal(peakK)
  ? 'The hearth has no charcoal left, and nothing else burns hot enough.'
  : peakK < WELD_READY_K
    ? 'This hearth gives no more than yellow, and yellow does not weld. It wants a taller chimney and a deeper firepot.'
    : 'Blow at a quicker beat until it looks wet and slick.');

/**
 * A folded lump in the coals: that it is ready, or what is wrong when waiting will not make it so. That the charcoal has
 * run out is told by the hearth itself.
 */
export function weldWords(tempK: number, bedK: number, peakK: number): string | null {
  if (tempK >= WELD_READY_K) return 'The fold looks wet and slick: it will weld now.';
  if (bedK < BLOWN_K || wantsCoal(peakK) || tempK < bedK - AS_HOT_AS_K) return null;
  return `It is as hot as these coals are, and that is not enough to weld. ${weldHeat(peakK)}`;
}

/** What the wood on a cold pit is good for, to one who has burnt a few. */
const WOOD_WORDS = {
  little: 'Wood laid on, too little yet to heat it through', enough: 'Wood laid on, as much as it needs', fierce: 'So much wood would run the lumps together',
} as const;

export function pitSigns(pit: Pit): { steam01: number; haze01: number; words: string } {
  const { steam01, haze01, load, lit, tempK, fused01, roast01 } = pit;
  const laid = lit ? null : woodFor(pit), wood = laid ? WOOD_WORDS[laid] : pit.woodKg > 0 ? 'Wood laid on' : null;
  const sees = !lit ? (load?.dryInH && takesLoad(pit) ? `${wood ?? 'No wood yet'}, and the bricks are dark with damp: they would burst` : wood)
    : load && !load.ore ? (steam01 > 0.5 ? 'Steam, and a crack like a shot' : `Coals ${heatWord(tempK)}`)
      : steam01 > 0.05 ? 'White steam'
        : haze01 > 0.08 ? 'A sharp yellow-blue haze'
          : roast01 >= ROAST.clear01 ? 'Clear shimmer over it' : 'It has hardly begun';
  const heat = lit && load?.ore ? fused01 > 0.1 ? 'the lumps shine and run together' : `coals ${heatWord(tempK)}` : null;
  return { steam01, haze01, words: [sees, heat].filter(Boolean).join(', ') };
}

export interface ShaftSigns {
  flame: 'none' | 'dull' | 'yellow' | 'blue' | 'white';
  /** Height of the flame at the throat, 0..1. */
  flame01: number;
  /** Slag boils up at the tuyere. */
  gurgle01: number;
  /** The clay is still dark with water. */
  wet01: number;
  stack01: number;
  /** What is seen through the tuyere (K). */
  eyeK: number;
  words: string;
}
export function shaftSigns(shaft: Shaft): ShaftSigns {
  const { lit, wet01, tempK, cells, slag, blow01, breast } = shaft;
  const eyeK = tempK[0]!, full = stack01(shaft);
  let ore = 0, mate = 0;
  for (let i = 5; i < SHAFT.cells; i++) {
    ore += cells.ore[i]!;
    mate += cells.mate[i]!;
  }
  const flame = !lit || eyeK < 900 ? 'none' : eyeK > 1545 ? 'white' : eyeK < 1360 ? 'dull' : ore > 0.5 && mate / ore > 1.5 ? 'blue' : 'yellow';
  const gurgle01 = lit ? ramp(slag.kg, SHAFT.gurgleKg, SHAFT.drownKg) : 0;
  const words = [
    breast === 'open' ? 'The breast is open'
      : !lit ? (cells.coal[0]! > 0.5 ? 'Charcoal lies at the tuyere' : shaft.ore ? 'Burnt out, with something in the hearth' : full > 0.01 ? 'No charcoal lies at the tuyere' : 'Empty and cold')
        : flame === 'none' ? 'Smoke, and no flame yet'
          : flame === 'dull' ? 'A short dull flame'
            : flame === 'white' ? 'A white roaring flame'
              : flame === 'blue' ? 'A blue-violet flame' : 'A steady yellow flame',
    wet01 > 0.25 ? 'the clay is dark and damp' : null,
    gurgle01 > 0 ? (drowned01(shaft) > 0.3 ? 'slag boils in the tuyere' : 'slag gurgles') : null,
    lit && full < 0.35 ? 'the stack has sunk low' : lit && full < 1 ? 'room at the top' : null,
  ];
  return {
    flame, flame01: flame === 'none' ? 0 : Math.min(1, 0.25 + 0.7 * blow01) * ramp(eyeK, 900, 1450), gurgle01, wet01, stack01: full,
    eyeK, words: words.filter(Boolean).join(', '),
  };
}
