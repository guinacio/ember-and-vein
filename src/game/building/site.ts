/**
 * A build under way or done (docs/05 §5.2): which acts were done, what went into it, and what is wet, cracked or loose.
 * It can be left at any act and gone on with later. Everything put in is kept as it was, so taking it down gives it back.
 */
import type { Amount, HeapItem, Item, ItemId, NewItem } from '../../contracts/item';
import { PARTS, STUFF, THINGS, WOODS } from '../../contracts/stuff';
import { buildOf, type Build, type Need, type Step } from './builds';
import { CHIMNEY, dries, NIGHT_H, STEAMS_K, type Binder, type HearthFire, type PotM } from './hearth';
import { JOINT_DRY, SEASON_H, SEASONED } from './timber';

export interface DoneStep {
  used: NewItem[];
  /** Hours until its mortar or clay is dry. */
  wetH: number;
  /** A full fire was lit on it while it was wet. */
  cracked: boolean;
}
export interface Site {
  id: string;
  build: string;
  at: { x: number; y: number; z: number; yaw: number };
  /** One for each step begun. */
  steps: DoneStep[];
  /** Acts done of the last step begun. */
  acts: number;
  /** Hours until green wood in it has shrunk; null when none was green. */
  shrinksH: number | null;
}

export const newSite = (id: string, build: string, at: Site['at']): Site => ({ id, build, at: { ...at }, steps: [], acts: 0, shrinksH: null });

/** What the hands can do at a site now. */
export type Next =
  | { is: 'begin'; step: Step; act: string }
  | { is: 'act'; step: Step; act: string }
  | { is: 'repair'; index: number; takes: readonly Need[]; act: string; mortar: boolean }
  | { is: 'tighten'; act: string }
  | { is: 'done' };

const REPAIR: Readonly<Record<Binder, Need>> = { mortar: { stuff: 'mortar', kg: 4 }, clay: { stuff: 'clay', kg: 3 } };

export function next(site: Readonly<Site>): Next {
  const { steps } = buildOf(site.build);
  const index = site.steps.findIndex((one) => one.cracked);
  if (index >= 0) {
    const binder = steps[index]!.binder!, mortar = binder === 'mortar';
    return { is: 'repair', index, takes: [REPAIR[binder]], act: mortar ? 'point the blown joints' : 'patch the cracks with clay', mortar };
  }
  const begun = site.steps.length;
  const current = steps[begun - 1];
  if (current && site.acts < current.acts.length) return { is: 'act', step: current, act: current.acts[site.acts]! };
  if (site.shrinksH === 0) return { is: 'tighten', act: 'drive the pegs home again' };
  const step = steps[begun];
  return step ? { is: 'begin', step, act: step.acts[0]! } : { is: 'done' };
}

export const takesOf = (what: Next): readonly Need[] => (what.is === 'begin' ? what.step.takes : what.is === 'repair' ? what.takes : []);

const isGreen = (item: NewItem): boolean => item.kind === 'timber' && item.moisture01 > JOINT_DRY;
/** What went into it, as it is by now: green wood dries where it stands, as far as its joints have shrunk. */
const byNow = ({ steps, shrinksH }: Readonly<Site>): DoneStep[] => (shrinksH === null ? [...steps] : steps.map((one) => ({
  ...one, used: one.used.map((item) => (item.kind === 'timber' && isGreen(item) ? { ...item, moisture01: SEASONED + (item.moisture01 - SEASONED) * (shrinksH / SEASON_H) } : item)),
})));

/** One act. `used` is what was taken for it; only the first act of a step and a repair take anything. */
export function act(site: Readonly<Site>, used: readonly NewItem[]): Site {
  const what = next(site);
  const steps = [...site.steps];
  switch (what.is) {
    case 'done': return { ...site };
    case 'repair':
      steps[what.index] = { ...steps[what.index]!, wetH: NIGHT_H, cracked: false };
      return { ...site, steps };
    case 'tighten': return { ...site, shrinksH: null, steps: steps.map((one) => ({ ...one, used: one.used.map((item) => (isGreen(item) ? { ...item, moisture01: SEASONED } as NewItem : item)) })) };
    case 'begin': {
      const step = { used: [...used], wetH: what.step.binder ? NIGHT_H : 0, cracked: false };
      // One clock for all its wood: what stood there before keeps the dryness it had reached.
      return used.some(isGreen) ? { ...site, steps: [...byNow(site), step], acts: 1, shrinksH: SEASON_H } : { ...site, steps: [...steps, step], acts: 1 };
    }
    case 'act':
      steps[steps.length - 1] = { ...steps.at(-1)!, wetH: what.step.binder ? NIGHT_H : 0 };
      return { ...site, steps, acts: site.acts + 1 };
  }
}

/** Steps whose every act is done. */
export const stepsDone = (site: Readonly<Site>): number => {
  const last = buildOf(site.build).steps[site.steps.length - 1];
  return last && site.acts < last.acts.length ? site.steps.length - 1 : site.steps.length;
};
export const isBuilt = (site: Readonly<Site>): boolean => stepsDone(site) === buildOf(site.build).steps.length;
export const isWet = (site: Readonly<Site>): boolean => site.steps.some((one) => one.wetH > 0);
/** Built, dry, whole and tight: it does what it is for. */
export const works = (site: Readonly<Site>): boolean => isBuilt(site) && !isWet(site) && !site.steps.some((one) => one.cracked) && site.shrinksH !== 0;

/** Hours pass. `fire` is the hearth's, for masonry round it. The same object when nothing changed. */
export function pass(site: Readonly<Site>, hours: number, fire: Readonly<HearthFire> | null): Site {
  const { steps: plan } = buildOf(site.build);
  const steps = site.steps.map((one, i) => (one.wetH <= 0 ? one : { ...one, wetH: dries(one.wetH, hours, plan[i]!.binder!, !!fire?.lit) }));
  const shrinksH = site.shrinksH ? Math.max(0, site.shrinksH - hours) : site.shrinksH;
  if (shrinksH === site.shrinksH && steps.every((one, i) => one === site.steps[i])) return site as Site;
  return { ...site, steps, shrinksH };
}
export const steams = (site: Readonly<Site>, fire: Readonly<HearthFire>): boolean => fire.lit && fire.bedK > STEAMS_K && isWet(site);
/** A full fire was in it for too long: every joint that is still wet blows. The same object when none is. */
export const blown = (site: Readonly<Site>): Site =>
  (isWet(site) ? { ...site, steps: site.steps.map((one) => (one.wetH > 0 ? { ...one, wetH: 0, cracked: true } : one)) } : site as Site);

/** What taking it down gives back: all that went in but the mortar and the clay, which are rubble now (docs/05 §9.5). */
export const takenDown = (site: Readonly<Site>): NewItem[] =>
  byNow(site).flatMap((one) => one.used).filter((item) => !(item.kind === 'heap' && (item.stuff === 'mortar' || item.stuff === 'clay')));

// ---------------------------------------------------------------- the hearth's masonry

/** Height of the chimney that draws: sound courses, from the bottom up to the first blown one. */
export function chimneyM(sites: readonly Readonly<Site>[]): number {
  let courses = 0;
  for (const id of ['chimney30', 'chimney45']) {
    const site = sites.find((one) => one.build === id);
    if (!site) break;
    const blown = site.steps.findIndex((one) => one.cracked);
    const sound = blown >= 0 ? Math.min(blown, stepsDone(site)) : stepsDone(site);
    courses += sound;
    if (sound < buildOf(id).steps.length) break;
  }
  // Tenths of a metre: twelve courses of 0.3 m on 0.9 m are 4.5 m, not nearly.
  return Math.round((CHIMNEY.stumpM + courses * CHIMNEY.courseM) * 10) / 10;
}

export function potM(sites: readonly Readonly<Site>[]): PotM {
  const sound = (id: string) => sites.some((one) => one.build === id && isBuilt(one) && !one.steps.some((step) => step.cracked));
  return !sound('firepot14') ? 0.08 : sound('firepot18') ? 0.18 : 0.14;
}

// ---------------------------------------------------------------- materials within reach

export const needName = (need: Need): string =>
  'stuff' in need ? STUFF[need.stuff]!.name.toLowerCase()
    : 'part' in need ? `${PARTS[need.part]!.name.toLowerCase()}${need.count === 1 ? '' : 's'}`
      : 'thing' in need ? THINGS[need.thing]!.name.toLowerCase()
        : `${need.wood ? `${WOODS[need.wood]!.name.toLowerCase()} ` : ''}${need.timber}${need.count === 1 ? '' : 's'}`;
export const wanted = (need: Need): { amount: number; unit: 'kg' | 'pieces' } =>
  ('stuff' in need ? { amount: need.kg, unit: 'kg' } : { amount: 'thing' in need ? 1 : need.count, unit: 'pieces' });
/** "51 kg of building stone", "2 oak posts". */
export const needWords = (need: Need, amount = wanted(need).amount): string =>
  ('stuff' in need ? `${Math.ceil(amount)} kg of ${needName(need)}` : 'thing' in need ? `the ${needName(need)}` : `${amount} ${needName(need)}`);

const fits = (need: Need, item: Readonly<Item>): boolean =>
  'stuff' in need ? item.kind === 'heap' && item.stuff === need.stuff
    : 'part' in need ? item.kind === 'part' && item.part === need.part
      : 'thing' in need ? item.kind === 'thing' && item.thing === need.thing
        : item.kind === 'timber' && item.form === need.timber && (!need.wood || item.wood === need.wood);
const amountOf = (item: Readonly<Item>): number => (item.kind === 'heap' ? item.massKg : item.kind === 'part' ? item.count : 1);

export const have = (need: Need, supply: readonly Readonly<Item>[]): number =>
  supply.reduce((sum, item) => sum + (fits(need, item) ? amountOf(item) : 0), 0);
/** A whisker under is enough: loads were shared out by halves. */
const SLACK = 1e-6;
export const lacking = (needs: readonly Need[], supply: readonly Readonly<Item>[]): Need | null =>
  needs.find((need) => have(need, supply) < wanted(need).amount - SLACK) ?? null;

/** Why what lies there and looks right will not do yet, in words, or null. */
export function notYet(need: Need, supply: readonly Readonly<Item>[], atH: number): string | null {
  const raw = 'stuff' in need && need.stuff === 'firebrick' ? supply.filter((item): item is HeapItem => item.kind === 'heap' && item.stuff === 'rawBrick') : [];
  if (raw.length === 0) return null;
  return raw.every(({ dryAtH = 0 }) => dryAtH > atH) ? 'the bricks here are damp still, and not fired' : 'the bricks here are not fired yet';
}

export interface Take {
  id: ItemId;
  /** Null: all of it. */
  amount: Amount | null;
}
/** Which of the things within reach go into it, the first in `supply` first. Seasoned wood goes before green. Null: something is lacking. */
export function gather(needs: readonly Need[], supply: readonly Readonly<Item>[]): Take[] | null {
  if (lacking(needs, supply)) return null;
  const wet = (item: Readonly<Item>) => (item.kind === 'timber' ? item.moisture01 : 0);
  return needs.flatMap((need) => {
    let left = wanted(need).amount;
    const out: Take[] = [];
    for (const item of supply.filter((one) => fits(need, one)).sort((a, b) => wet(a) - wet(b))) {
      if (left <= SLACK) break;
      const there = amountOf(item);
      const part = there > left + SLACK;
      out.push({ id: item.id, amount: !part ? null : item.kind === 'heap' ? { massKg: left } : { count: left } });
      left -= Math.min(there, left);
    }
    return out;
  });
}

/** All that a build still needs, summed by kind: for its joints that blew, and for the steps to come. */
export function stillNeeds(build: Build, site: Readonly<Site> | null): Need[] {
  const sums = new Map<string, Need>();
  const repairs = site?.steps.flatMap((one, i) => (one.cracked ? REPAIR[build.steps[i]!.binder!] : [])) ?? [];
  for (const need of [...repairs, ...build.steps.slice(site?.steps.length ?? 0).flatMap((step) => step.takes)]) {
    const name = 'timber' in need ? `${need.timber}:${need.wood}` : 'stuff' in need ? need.stuff : 'part' in need ? need.part : need.thing;
    const was = sums.get(name);
    if (was && 'kg' in was && 'kg' in need) sums.set(name, { ...was, kg: was.kg + need.kg });
    else if (was && 'count' in was && 'count' in need) sums.set(name, { ...was, count: was.count + need.count });
    else sums.set(name, need);
  }
  return [...sums.values()];
}
