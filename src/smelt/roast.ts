/**
 * The roast pit (docs/04 §3): ore on a wood fire for about an hour of the day, or lime and brick overnight.
 *
 * Ore: water leaves first, as steam, then sulphur, as a haze. Above 1150 K the lumps run together and close, and no more
 * sulphur gets out. What a roast leaves is a function of `roasted01` alone, so ore roasted twice is not cleaned twice.
 */
import type { OreMake } from '../contracts/item';
import { AMBIENT_K, clamp01, ramp, TICK_H, type Pit } from './types';

export const ROAST = {
  /** Most of the sulphur a roast can drive off. */
  sulphur: 0.85,
  /** From here on the haze is gone: 60 % and more has left. */
  clear01: 0.72,
  fuseK: 1150,
  /** Hours a fire's wood lasts, under ore and packed among lime or brick. */
  woodH: 0.9,
  kilnH: 7,
  /** Oxygen bound to a kilogram of iron in ore (kg). */
  oxygen: 0.43,
  /** Limestone keeps this much of its weight. */
  lime: 0.56,
  brick: 0.92,
  /** Pressed bricks dry for a night (hours). Damp inside, most of them burst as the steam finds no way out. */
  brickDriesH: 10,
  burst: 0.7,
  maxKg: 60,
  maxWoodKg: 80,
} as const;

/** What goes in, and what each comes out as. */
const BURNS: Readonly<Record<string, { into: string; keeps: number; needsK: number; hours: number; size: number }>> = {
  limestone: { into: 'quicklime', keeps: ROAST.lime, needsK: 1150, hours: 4, size: 1 },
  // As wedged out, 17 kg each: the heat does not reach the middle in a night.
  buildingStone: { into: 'quicklime', keeps: ROAST.lime, needsK: 1150, hours: 4, size: 0.35 },
  rawBrick: { into: 'firebrick', keeps: ROAST.brick, needsK: 1080, hours: 4, size: 1 },
};
export const pitTakes = (stuff: string, isOre: boolean): boolean => isOre || stuff in BURNS;

export const newPit = (): Pit => ({
  load: null, woodKg: 0, woodLaidKg: 0, lit: false, tempK: AMBIENT_K, waterKg: 0, roast01: 0, fused01: 0, haze01: 0, steam01: 0, burnt01: 0, burst01: 0,
});

/** Water in an ore (share of its mass): what is neither iron, its oxygen nor waste. */
export const waterShare = (ore: OreMake): number => Math.max(0, 100 - ore.fe * (1 + ROAST.oxygen) - ore.silica - ore.s - ore.p - 2) / 100;

/** Nothing raw is laid on what the fire has been at: part of its wood has burnt. */
export const takesLoad = ({ load, lit, woodKg, woodLaidKg }: Pit): boolean => !lit && (!load || woodKg === woodLaidKg);

/** Spreads a load on a cold pit, or more of the same stuff on what lies there raw. */
export function loadPit(pit: Pit, load: NonNullable<Pit['load']>): void {
  const { woodKg, woodLaidKg, tempK, load: there } = pit;
  const joined = there ? { ...there, massKg: there.massKg + load.massKg } : { ...load };
  const dryInH = Math.max(there?.dryInH ?? 0, load.dryInH ?? 0);
  if (dryInH > 0) joined.dryInH = dryInH;
  if (there?.ore && load.ore) {
    const share = load.massKg / joined.massKg, ore = { ...there.ore };
    for (const key of ['fe', 'silica', 's', 'p', 'size01', 'roasted01'] as const) ore[key] += (load.ore[key] - ore[key]) * share;
    joined.ore = { ...ore, washed: ore.washed && load.ore.washed };
  }
  Object.assign(pit, newPit(), { woodKg, woodLaidKg, tempK, load: joined });
  if (joined.ore) Object.assign(pit, { waterKg: joined.massKg * waterShare(joined.ore), roast01: joined.ore.roasted01 });
}

/**
 * How hot its fire would get with the wood on it now (K). A kiln's heat goes by the wood packed in with the stone; an open
 * fire's by what is burning.
 */
const fireK = ({ load, woodKg, woodLaidKg }: Pit): number => AMBIENT_K
  + (load && !load.ore ? 1100 * (1 - Math.exp((-1.9 * woodLaidKg) / load.massKg)) : 1000 * (1 - Math.exp(-(woodKg / ROAST.woodH) / 14)));

type Verdict = 'little' | 'enough' | 'fierce';
/** What this much wood would do to the load, before it is lit. Null: no load, or no wood. */
export function woodFor(pit: Pit): Verdict | null {
  if (!pit.load || pit.woodKg <= 0) return null;
  return pit.load.ore ? oreWood(pit) : fireK(pit) < BURNS[pit.load.stuff]!.needsK + 40 ? 'little' : 'enough';
}

const STOPPED: Readonly<Record<ReturnType<typeof roastStopped>, Verdict>> = { haze: 'little', clear: 'enough', fused: 'fierce' };
/** The last pit that was tried. It is asked for on every frame, and changes only when something is laid on. */
let tried: { of: string; says: Verdict } | null = null;
/**
 * Ore is roasted in thought, to the end of its fire: how much wood it needs goes by the size of its lumps, by the water in it
 * and by what an earlier fire has done, and a rule beside `tickPit` for all of that would only come to differ from it.
 */
function oreWood({ load, ...pit }: Pit): Verdict {
  const of = JSON.stringify([load, pit]);
  if (tried?.of !== of) {
    const burnt: Pit = { ...pit, load: load && { ...load }, lit: true };
    while (burnt.lit) tickPit(burnt);
    tried = { of, says: STOPPED[roastStopped(burnt)] };
  }
  return tried.says;
}

export function tickPit(pit: Pit): void {
  const { load } = pit;
  pit.haze01 = pit.steam01 = 0;
  const kiln = load !== null && !load.ore;
  let toK = AMBIENT_K;
  if (pit.lit && pit.woodKg > 0) {
    const rate = kiln ? pit.woodLaidKg / ROAST.kilnH : pit.woodKg / ROAST.woodH;
    toK = fireK(pit);
    pit.woodKg = Math.max(0, pit.woodKg - rate * TICK_H);
    if (pit.woodKg < 0.3) pit.woodKg = 0;
  }
  if (pit.lit && pit.woodKg === 0 && pit.tempK < 500) pit.lit = false;
  pit.tempK += (toK - pit.tempK) * (1 - Math.exp(-TICK_H / (kiln ? 0.6 : 0.07)));
  if (!load) return;
  // Bricks laid on the pit dry there as they would beside it.
  if (load.dryInH && !pit.lit) load.dryInH = Math.max(0, load.dryInH - TICK_H);
  if (load.ore) {
    if (pit.waterKg > 0) {
      const all = load.massKg * waterShare(load.ore);
      const gone = Math.min(pit.waterKg, (all / 0.15) * ramp(pit.tempK, 420, 820) * TICK_H);
      pit.waterKg -= gone;
      pit.steam01 = clamp01(gone / ((all / 0.15) * TICK_H));
    }
    if (pit.waterKg <= load.massKg * 0.01 && pit.roast01 < 1) {
      const pace = 1.2 * ramp(pit.tempK, 750, 1050) * (load.ore.size01 > 0.6 ? 0.35 : 1) * (1 - pit.fused01);
      pit.roast01 = Math.min(1, pit.roast01 + (pace / 0.4) * TICK_H);
      if (pit.roast01 < ROAST.clear01) pit.haze01 = pace;
    }
    pit.fused01 = clamp01(pit.fused01 + (ramp(pit.tempK, ROAST.fuseK, ROAST.fuseK + 60) / 0.08) * TICK_H);
  } else {
    const burns = BURNS[load.stuff]!;
    pit.burnt01 = clamp01(pit.burnt01 + ((1.2 * ramp(pit.tempK, burns.needsK, burns.needsK + 60) * burns.size) / burns.hours) * TICK_H);
    if (load.dryInH && pit.tempK > 420) pit.burst01 = ROAST.burst;
    pit.steam01 = load.dryInH && pit.tempK > 350 && pit.tempK < 700 ? 1 : 0;
  }
}

/** What the pit holds now, as it would come out. */
export function pitOut({ load, waterKg, roast01, fused01, burnt01, burst01 }: Pit): NonNullable<Pit['load']>[] {
  if (!load) return [];
  if (!load.ore) {
    const { into, keeps } = BURNS[load.stuff]!;
    const whole = load.massKg * (1 - burst01), done = load.massKg * burnt01;
    const out = [
      { stuff: into, massKg: keeps * whole * burnt01 },
      { stuff: load.stuff === 'buildingStone' ? 'limestone' : load.stuff, massKg: whole * (1 - burnt01), ...(load.dryInH && !burst01 ? { dryInH: load.dryInH } : {}) },
      // Burst brick is good for crushing into the next clay.
      { stuff: 'oldBrick', massKg: burst01 * (keeps * done + load.massKg - done) },
    ];
    return out.filter((one) => one.massKg > 0.01);
  }
  const { ore, massKg } = load;
  const of = (pct: number) => (pct / 100) * massKg;
  const s = of(ore.s) * ((1 - ROAST.sulphur * roast01) / (1 - ROAST.sulphur * ore.roasted01));
  const left = massKg - (massKg * waterShare(ore) - waterKg) - (of(ore.s) - s);
  const pct = (kg: number) => (100 * kg) / left;
  return [{
    stuff: load.stuff, massKg: left,
    ore: {
      fe: pct(of(ore.fe)), silica: pct(of(ore.silica)), s: pct(s), p: pct(of(ore.p)),
      // Clinker is one lump again, and closed.
      size01: Math.max(ore.size01, fused01), roasted01: roast01, washed: ore.washed,
    },
  }];
}

export const roastStopped = ({ fused01, roast01 }: Pit): 'haze' | 'clear' | 'fused' =>
  (fused01 > 0.3 ? 'fused' : roast01 < ROAST.clear01 ? 'haze' : 'clear');
