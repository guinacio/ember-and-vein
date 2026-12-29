/**
 * The fire that the masonry makes (docs/05 §3). A tall chimney pulls more air through the coals and a deep firepot burns
 * it, so the two together set the top of the hearth's curve. What burns in it, and wet joints, are here too.
 */
import { FINISHED_HEARTH, RUINED_HEARTH, type HearthCurve } from '../../contracts/building';
import { STUFF } from '../../contracts/stuff';

export const CHIMNEY = { stumpM: 0.9, courseM: 0.3 } as const;
/** Depth of the pot (m): the ruin's open pit, and the two firebrick ones. */
export type PotM = 0.08 | 0.14 | 0.18;

/** Hottest bed (K) by height of chimney (m), with a pot deep enough to use it. Straight lines between. */
const PULL: readonly (readonly [number, number])[] = [
  [CHIMNEY.stumpM, RUINED_HEARTH.peakK], [3, 1575], [4.5, FINISHED_HEARTH.peakK],
];
/** What each pot can burn at the most (K), and how much raw air passes through it to the steel. */
const POTS: Readonly<Record<PotM, { capK: number; rawAir: number }>> = {
  0.08: { capK: 1400, rawAir: RUINED_HEARTH.rawAir },
  0.14: { capK: 1600, rawAir: 1.2 },
  0.18: { capK: FINISHED_HEARTH.peakK, rawAir: FINISHED_HEARTH.rawAir },
};

export function hearthCurve(chimneyM: number, potM: PotM): HearthCurve {
  let pullK = PULL[0]![1];
  for (let i = 1; i < PULL.length; i++) {
    const [h0, k0] = PULL[i - 1]!, [h1, k1] = PULL[i]!;
    // The end of each line is its own number, not one computed: the finished hearth is Free forge's to the last bit.
    if (chimneyM >= h1 - 1e-9) pullK = k1;
    else if (chimneyM > h0) pullK = k0 + ((k1 - k0) * (chimneyM - h0)) / (h1 - h0);
  }
  const { capK, rawAir } = POTS[potM];
  return { embersK: FINISHED_HEARTH.embersK, peakK: Math.min(pullK, capK), rawAir };
}

// ---------------------------------------------------------------- fuel

/** What lies on the hearth to burn (kg). Split wood stands for all that smokes. */
export interface Fuel {
  charcoal: number;
  cordwood: number;
}
export interface HearthFire {
  lit: boolean;
  bedK: number;
}
export const FUEL = {
  roomKg: 12,
  /** The old smith's last coals: half a day's fire, blown now and then. */
  atStart: { charcoal: 6, cordwood: 0 } as Readonly<Fuel>,
  /** Kilograms in an hour of the day: banked, and more when blown to the top. About 3 kg a night and 2 kg an hour. */
  bankedKgPerH: 0.3,
  blownKgPerH: 1.7,
  /** Split wood is smoky and burns cool. */
  woodPeakK: 1150,
  /** Warm ash, with nothing left to blow on. */
  ashK: 480,
  lowKg: 1,
} as const;
/** What a stuff counts as on the hearth: everything that burns and is not charcoal is smoky wood. Null: it does not burn. */
export const burnsAs = (stuff: string): keyof Fuel | null => (STUFF[stuff]?.is !== 'fuel' ? null : stuff === 'charcoal' ? 'charcoal' : 'cordwood');

/** The masonry's curve with this fuel on it. */
export function burning(curve: Readonly<HearthCurve>, fuel: Readonly<Fuel>): HearthCurve {
  if (fuel.charcoal > 0) return { ...curve };
  const peakK = fuel.cordwood > 0 ? Math.min(curve.peakK, FUEL.woodPeakK) : FUEL.ashK;
  return { ...curve, embersK: Math.min(curve.embersK, peakK), peakK };
}

/** The fire as nobody blows it: its bed sinks to the embers. */
export const banked = (fire: Readonly<HearthFire>, curve: Readonly<HearthCurve>): HearthFire => ({ lit: fire.lit, bedK: Math.min(fire.bedK, curve.embersK) });

/** Charcoal that a lit fire eats in an hour (kg). */
const eatsKgPerH = ({ bedK }: Readonly<HearthFire>, { embersK, peakK }: Readonly<HearthCurve>): number =>
  FUEL.bankedKgPerH + FUEL.blownKgPerH * Math.min(1, Math.max(0, (bedK - embersK) / Math.max(1, peakK - embersK)));
/** A kilogram of wood burns away about twice as fast as one of charcoal. */
const WOOD_FOR_COAL = 2;

/** Fuel left after some hours. Charcoal burns first: it lies nearest the blast. */
export function burnFuel(fuel: Readonly<Fuel>, hours: number, fire: Readonly<HearthFire>, curve: Readonly<HearthCurve>): Fuel {
  if (!fire.lit || !(hours > 0)) return { ...fuel };
  const wanted = hours * eatsKgPerH(fire, curve), burnt = Math.min(wanted, fuel.charcoal);
  return { charcoal: fuel.charcoal - burnt, cordwood: Math.max(0, fuel.cordwood - WOOD_FOR_COAL * (wanted - burnt)) };
}
/** For how many of these hours the fire has something to burn. A lit hearth over ash is cold. */
export const warmHours = ({ charcoal, cordwood }: Readonly<Fuel>, hours: number, fire: Readonly<HearthFire>, curve: Readonly<HearthCurve>): number =>
  (fire.lit ? Math.min(hours, (charcoal + cordwood / WOOD_FOR_COAL) / eatsKgPerH(fire, curve)) : 0);

// ---------------------------------------------------------------- wet joints

/** Hours that count as a night: mortar sets, clay dries. */
export const NIGHT_H = 8;
/** A bed hotter than this (K) is a full fire: wet mortar blows and wet clay cracks. */
export const FULL_FIRE_K = 1200;
/** Wet joints steam from here, which is the warning. */
export const STEAMS_K = 1050;
/** Seconds of full fire that wet joints stand: time to hear them hiss and stop blowing. */
export const STANDS_S = 4;
/** How long wet joints have been in a full fire by now (s). It passes as fast as it came when the bed sinks. */
export const inFullFireS = (soFarS: number, dtS: number, fire: Readonly<HearthFire>): number => Math.max(0, soFarS + (fire.lit && fire.bedK > FULL_FIRE_K ? dtS : -dtS));
/** A small fire dries a clay pot this many times faster than the air. It does nothing for lime. */
const SMALL_FIRE_DRIES = 6;

export type Binder = 'mortar' | 'clay';
/** Hours a joint still needs after `hours` more. */
export function dries(wetH: number, hours: number, binder: Binder, smallFire: boolean): number {
  return Math.max(0, wetH - hours * (binder === 'clay' && smallFire ? SMALL_FIRE_DRIES : 1));
}
