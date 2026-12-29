/**
 * The bloomery (docs/04 §4): a shaft of charcoal with ore sinking through it. Air burns the charcoal at the tuyere, hot gas
 * takes the oxygen out of the ore on its way down, slag runs together in the hearth, and the grains of iron stick there.
 *
 * Twelve cells, the tuyere's first. What is in them sinks as the charcoal under it burns; the heat in them stands still
 * and follows the blast. Every kilogram of iron, silica, sulphur and phosphorus is kept count of.
 *
 * Shortened: a burn of half a day passes in five minutes. Simplified: the gas is not followed, only what it does.
 */
import type { Composition, OreMake } from '../contracts/item';
import { AMBIENT_K, clamp01, ramp, SMELT, TICK_H, type Shaft, type ShaftCells, type Slag, type Stiff } from './types';

export const SHAFT = {
  cells: 12,
  /** One cell of a shaft 1.2 m tall and 0.3 m across (m³), and what a heap of charcoal in it weighs (kg/m³). */
  cellM3: 0.00707,
  coalKgM3: 220,
  oreKgM3: 2200,
  /** Charcoal burnt for each unit of blast (kg/s). */
  burnKgS: 0.215,
  /** What the shaft draws by itself once it is lit. */
  draught: 0.12,
  /** Slag at which the tuyere gurgles, and at which the bloom lies drowned (kg). */
  gurgleKg: 4,
  drownKg: 7.5,
  /** Shares of the ore's sulphur and phosphorus that stay in good iron, and phosphorus in charcoal. */
  sulphurToIron: 0.115,
  phosphorusToIron: 0.077,
  coalP: 0.00025,
  /** Slag held in a fresh bloom, of its mass. */
  bloomSlag: 0.25,
  /** Limestone to a part of silica: all the good it can do, and where the slag begins to go stiff with it. */
  limeEnough: 1.2,
  limeTooMuch: 3,
  mendClayKg: 6,
} as const;
const N = SHAFT.cells;
const SPECIES = ['coal', 'oxide', 'iron', 'silica', 'lime', 's', 'p', 'eager', 'ore', 'mate', 'dust'] as const satisfies readonly (keyof ShaftCells)[];

/** What is counted in the slag. */
const IN_SLAG = ['kg', 'fe', 'silica', 'lime', 's', 'p'] as const satisfies readonly (keyof Slag)[];

const none = () => new Array<number>(N).fill(0);
export const noSlag = (): Slag => ({ kg: 0, fe: 0, silica: 0, lime: 0, s: 0, p: 0 });
const noBloom = () => ({ fe: 0, c: 0, s: 0, p: 0, dense: 0, slag: noSlag() });
export const newShaft = (): Shaft => ({
  lit: false, breast: 'closed', wet01: 1, cracked01: 0, tempK: none().fill(AMBIENT_K),
  cells: Object.fromEntries(SPECIES.map((key) => [key, none()])) as unknown as ShaftCells,
  slag: noSlag(), bloom: noBloom(), castFe: 0, metFe: 0, goodFe: 0, blow01: 0, coalSinceOre: 0, ore: null, tapped: false,
});

const volume = (c: ShaftCells, i: number) => c.coal[i]! / SHAFT.coalKgM3 + (1.43 * (c.oxide[i]! + c.iron[i]!) + c.silica[i]! + c.lime[i]!) / SHAFT.oreKgM3;
/** How full it stands: 1 to the throat. */
export function stack01({ cells }: Shaft): number {
  let sum = 0;
  for (let i = 0; i < N; i++) sum += volume(cells, i);
  return sum / (N * SHAFT.cellM3);
}
/** Room for a scoop at the throat. */
export const takesScoop = (shaft: Shaft): boolean => shaft.breast === 'closed' && stack01(shaft) < 1;

/** How fast a lump gives up its oxygen: porous from the roast, walnut size, neither raw in the middle nor dust. */
const eagerness = (ore: OreMake) => (0.6 + 0.4 * ore.roasted01) * (ore.size01 > 0.5 ? 1 - 1.3 * (ore.size01 - 0.5) : 1);

function moveDown(cells: ShaftCells, from: number, to: number, share: number) {
  for (const key of SPECIES) {
    const moved = cells[key][from]! * share;
    cells[key][from]! -= moved;
    cells[key][to]! += moved;
  }
}
/** Everything rests on what is under it. */
function sink(cells: ShaftCells) {
  for (let to = 0; to < N - 1; to++) {
    for (let from = to + 1; from < N; from++) {
      const room = SHAFT.cellM3 - volume(cells, to);
      if (room <= SHAFT.cellM3 * 1e-6) break;
      const there = volume(cells, from);
      if (there > 0) moveDown(cells, from, to, Math.min(1, room / there));
    }
  }
}

export function charge(shaft: Shaft, stuff: string, massKg: number, ore?: OreMake): void {
  const { cells } = shaft, top = N - 1;
  if (ore) {
    const kg = (pct: number) => (pct / 100) * massKg;
    cells.oxide[top]! += kg(ore.fe);
    cells.silica[top]! += kg(ore.silica);
    cells.s[top]! += kg(ore.s);
    cells.p[top]! += kg(ore.p);
    cells.eager[top]! += kg(ore.fe) * eagerness(ore);
    cells.dust[top]! += massKg * ramp(ore.size01, 0.35, 0.05);
    cells.ore[top]! += massKg;
    // Charcoal from before the first ore only fills the shaft.
    cells.mate[top]! += Math.min(2.2 * massKg, shaft.ore ? shaft.coalSinceOre : 1.35 * massKg);
    shaft.coalSinceOre = 0;
    shaft.ore = { stuff: shaft.ore && shaft.ore.kg >= massKg ? shaft.ore.stuff : stuff, kg: (shaft.ore?.kg ?? 0) + massKg };
  } else if (stuff === 'limestone') cells.lime[top]! += massKg;
  else {
    cells.coal[top]! += massKg;
    cells.p[top]! += massKg * SHAFT.coalP;
    shaft.coalSinceOre += massKg;
  }
  sink(cells);
}

/** How the hearth stands for iron: 0 too cold for the slag to let go of it, 1 good. */
const welds01 = (hearthK: number) => 0.45 + 0.55 * ramp(hearthK, 1330, 1410);
/** Share of the slag that runs, and what stiffens it. */
export function slagRuns({ tempK, slag }: Shaft): { runs01: number; stiff: Stiff } {
  const hot = ramp(tempK[0]!, 1300, 1400);
  const thin = 1 - 0.5 * ramp(slag.lime / Math.max(slag.silica, 1e-6), SHAFT.limeTooMuch, 1.2 * SHAFT.limeTooMuch);
  return { runs01: hot * thin, stiff: hot * thin >= 0.6 ? null : hot < thin ? 'cold' : 'lime' };
}
/** The bloom lies under slag. */
export const drowned01 = ({ slag }: Shaft): number => ramp(slag.kg, SHAFT.gurgleKg + 1, SHAFT.drownKg);

/** Carbon taken up by iron that came down with this much charcoal to a part of ore, into a hearth this hot (%). */
export const carbonFor = (ratio: number, hearthK: number): number =>
  (0.05 + 0.45 * Math.max(0, Math.min(1.5, (ratio - 1.2) / 0.4))) * (0.5 + 0.5 * ramp(hearthK, 1330, 1430)) + 1.2 * ramp(hearthK, 1530, 1650);

/** What stands in the lowest cell melts or sticks: the ore's waste takes iron with it, and the rest joins the bloom. */
function settle(shaft: Shaft, dt: number) {
  const { cells, slag, bloom } = shaft, hearthK = shaft.tempK[0]!;
  const share = 1 - Math.exp((-dt / 5) * ramp(hearthK, 1150, 1350));
  if (share === 0) return;
  const take = (key: keyof ShaftCells) => {
    const kg = cells[key][0]! * share;
    cells[key][0]! -= kg;
    return kg;
  };
  const [oxide, iron, silica, lime, s, p, ore, mate] = (['oxide', 'iron', 'silica', 'lime', 's', 'p', 'ore', 'mate'] as const).map(take) as [number, number, number, number, number, number, number, number];
  take('eager');
  take('dust');
  // Silica takes nearly twice its weight of iron, or the lime that stands in for it. Raw ore gives its own first.
  const perSilica = 1.9 - 0.7 * clamp01(silica > 0 ? lime / silica / SHAFT.limeEnough : 0);
  const free = Math.max(0, iron - Math.max(0, perSilica * silica - oxide));
  const good = welds01(hearthK) * (1 - 0.6 * drowned01(shaft));
  const caught = 0.55 * good * free;
  const cast = caught * 0.9 * ramp(hearthK, 1550, 1610);
  const kept = caught - cast;
  // Iron that runs carries its share of both away with it.
  const stays = caught > 0 ? good * (kept / caught) : 0;
  const ironS = s * SHAFT.sulphurToIron * stays * (lime > silica ? 0.8 : 1), ironP = p * SHAFT.phosphorusToIron * stays;
  bloom.fe += kept;
  bloom.c += (kept * carbonFor(ore > 0 ? mate / ore : 1.35, hearthK)) / 100;
  bloom.s += ironS;
  bloom.p += ironP;
  bloom.dense += kept * good;
  shaft.castFe += cast;
  shaft.metFe += oxide + iron;
  shaft.goodFe += (oxide + iron) * (hearthK > 1340 ? 1 : 0);
  const fe = oxide + iron - caught;
  const made: Slag = { kg: 1.286 * fe + silica + 0.56 * lime, fe, silica, lime, s: s - ironS, p: p - ironP };
  // Some of it stays in the pores of the bloom. A cold hearth leaves a ragged lump, half of it cinder.
  const pores = SHAFT.bloomSlag + 0.35 * (1 - good);
  const held = made.kg > 0 ? Math.min(1, (kept * pores) / (1 - pores) / made.kg) : 0;
  for (const key of IN_SLAG) {
    bloom.slag[key] += made[key] * held;
    slag[key] += made[key] * (1 - held);
  }
}

/** The heat the hearth goes toward with this blast, and with this much ore for its charcoal (K). */
export const blastK = (blast: number, oreShare: number, cracked01: number): number =>
  AMBIENT_K + (1653 * blast) / (blast + 0.35 * (1 + 0.35 * cracked01)) - 120 * (Math.min(1.5, oreShare) - 0.7) * Math.min(1, blast);

/** One step of a lit shaft. `events` hears when the clay cracks. */
export function stepShaft(shaft: Shaft, cracked: () => void, dt: number = SMELT.dt): void {
  const { cells, tempK } = shaft;
  if (!shaft.lit) return coolShaft(shaft, dt / 40);
  let coal = 0, dust = 0, ore = 0;
  for (let i = 0; i < N; i++) {
    coal += cells.coal[i]!;
    dust += cells.dust[i]!;
    if (i < 3) ore += cells.ore[i]!;
  }
  // Dust fills the ways between the coals, and slag at the tuyere drowns the blast.
  const blast = (shaft.blow01 * (1 - 0.5 * ramp(dust, 0.3, 4)) + SHAFT.draught) * (1 - 0.6 * drowned01(shaft));
  const near = cells.coal[0]! + cells.coal[1]! + cells.coal[2]!;
  const burnt = Math.min(cells.coal[0]!, SHAFT.burnKgS * blast * dt);
  cells.coal[0]! -= burnt;
  const fed = ramp(cells.coal[0]! + cells.coal[1]!, 0, 1);
  const hearthK = AMBIENT_K + (blastK(blast, near > 0 ? ore / near : 0, shaft.cracked01) - AMBIENT_K) * fed;
  // The gas gives up its heat on the way: a stronger blast carries it higher.
  const reach = 9 + 6 * Math.min(1.2, blast);
  const follow = 1 - Math.exp(-dt / 16);
  for (let i = 0; i < N; i++) tempK[i]! += (AMBIENT_K + (hearthK - AMBIENT_K) * Math.exp(-i / reach) - tempK[i]!) * follow;
  for (let i = 0; i < N; i++) {
    const { oxide, eager, iron } = cells;
    if (!(oxide[i]! > 0)) continue;
    // Little happens under 900 K; carbon monoxide runs short where there is more ore than charcoal for it.
    const gas = Math.min(1, cells.ore[i]! > 0 ? Math.pow(cells.mate[i]! / cells.ore[i]! / 1.15, 1.5) : 1);
    const pace = 0.05 * (eager[i]! / (oxide[i]! + iron[i]!)) * ramp(tempK[i]!, 850, 1250) * gas;
    const freed = oxide[i]! * (1 - Math.exp(-pace * dt));
    oxide[i]! -= freed;
    iron[i]! += freed;
  }
  settle(shaft, dt);
  sink(cells);

  if (shaft.wet01 > 0) {
    // Steam in the clay splits it when it is heated faster than it dries.
    if (shaft.wet01 > 0.25 && tempK[0]! > 1150) {
      if (shaft.cracked01 === 0) cracked();
      shaft.cracked01 = clamp01(shaft.cracked01 + dt / 12);
    }
    shaft.wet01 = clamp01(shaft.wet01 - (dt / 40) * ramp(tempK[0]!, 380, 800));
  }
  if (coal < 0.05 || (tempK[0]! < 600 && shaft.blow01 === 0 && cells.coal[0]! < 0.05)) shaft.lit = false;
}

function coolShaft({ tempK }: Shaft, hours: number) {
  const left = Math.exp(-hours / 0.6);
  for (let i = 0; i < N; i++) tempK[i] = AMBIENT_K + (tempK[i]! - AMBIENT_K) * left;
}

/** Ten seconds of the day with nobody there: it smoulders on its own draught and goes cold. */
export function tickShaft(shaft: Shaft): void {
  shaft.blow01 = 0;
  coolShaft(shaft, TICK_H);
  if (!shaft.lit) return;
  const { cells } = shaft;
  // About 2 kg of charcoal an hour, from the bottom up.
  cells.coal[0]! -= Math.min(cells.coal[0]!, 2 * TICK_H);
  sink(cells);
  shaft.wet01 = clamp01(shaft.wet01 - TICK_H * ramp(shaft.tempK[0]!, 320, 600));
  if (cells.coal[0]! < 0.05 || shaft.tempK[0]! < 500) shaft.lit = false;
}

/** The slag hole is opened: what runs, runs out. */
export function tapShaft(shaft: Shaft): { massKg: number; tempK: number; stiff: Stiff } {
  const { slag, tempK } = shaft;
  const { runs01, stiff } = slagRuns(shaft);
  const share = 0.85 * runs01 * ramp(slag.kg, 0, 0.6);
  const massKg = slag.kg * share;
  for (const key of IN_SLAG) slag[key] -= slag[key] * share;
  const outK = tempK[0]!;
  // An open hole blows the heat out, most of all with no slag before it.
  tempK[0] = outK - (massKg > 0.8 ? 15 : 60);
  if (massKg > 0.3) shaft.tapped = true;
  return { massKg, tempK: outK, stiff };
}

export interface BrokenOpen {
  bloom: { massKg: number; iron: Composition; solid01: number; tempK: number } | null;
  burn: 'cold' | 'good' | 'castLumps';
  ore: string;
  tapped: boolean;
  slagKg: number;
  charcoalKg: number;
  limestoneKg: number;
}
/** There is something in it that only comes out by the breast: a bloom, or a cold stack that nothing will light. */
export const breaksOpen = (shaft: Shaft): boolean => shaft.ore !== null || (!shaft.lit && stack01(shaft) > 0.01);
/** The breast wall is pulled out and the hearth emptied. The shaft is then cold clay with a hole in it. */
export function breakOpen(shaft: Shaft): BrokenOpen {
  // What has come down to the tuyere is in the hearth.
  settle(shaft, 60);
  const { cells, bloom, slag, castFe, metFe, goodFe } = shaft;
  const sum = (key: keyof ShaftCells) => cells[key].reduce((a, b) => a + b, 0);
  const made = bloom.fe + castFe;
  const good = made > 0 ? bloom.dense / Math.max(1e-9, bloom.fe) : 0;
  // Below a dull red nothing in it burns away in the open air, and limestone is still limestone.
  const cold = shaft.tempK[0]! < 900;
  const rawKg = 1.43 * sum('oxide') + sum('iron') + sum('silica') + (cold ? 0 : sum('lime'));
  let held: BrokenOpen['bloom'] = null;
  if (bloom.fe > 0.3) {
    const massKg = bloom.fe + bloom.c + bloom.s + bloom.p + bloom.slag.kg;
    const pct = (kg: number) => (100 * kg) / massKg;
    held = {
      massKg, tempK: shaft.tempK[0]!, solid01: 0.32 + 0.2 * good,
      iron: { c: pct(bloom.c), s: pct(bloom.s), p: pct(bloom.p), slag: pct(bloom.slag.kg) },
    };
  }
  const out: BrokenOpen = {
    bloom: held, ore: shaft.ore?.stuff ?? '', tapped: shaft.tapped,
    burn: castFe > 0.2 * made ? 'castLumps' : goodFe > 0.6 * metFe && bloom.fe > 0.3 ? 'good' : 'cold',
    slagKg: slag.kg + rawKg + castFe + (held ? 0 : bloom.fe + bloom.slag.kg),
    // Drawn out glowing and drowned with water: some burns away first.
    charcoalKg: (cold ? 1 : 0.7) * sum('coal'), limestoneKg: cold ? sum('lime') : 0,
  };
  Object.assign(shaft, newShaft(), { breast: 'open', wet01: 0, cracked01: shaft.cracked01, tempK: shaft.tempK });
  return out;
}

/** A new breast wall of clay, and the cracks stopped with it. Only the new clay is wet. */
export const mendShaft = (shaft: Shaft): void => void Object.assign(shaft, { breast: 'closed', wet01: 0.5, cracked01: 0 });
