/** The works that go on by themselves once they are lit: the clamp, the roast pit and the steeling box. All of it is `E`. */
import type { SmeltUnit } from '../../contracts/building';
import { STEELS } from '../../contracts/constants';
import type { ItemId, PieceItem } from '../../contracts/item';
import { STUFF } from '../../contracts/stuff';
import { forge } from '../../forge';
import { CLAMP, newClamp, woodTurned } from '../../smelt/clamp';
import { newPit, pitTakes, ROAST, takesLoad } from '../../smelt/roast';
import { clampSmoke, heatWord, pitSigns } from '../../smelt/signs';
import { BOX, boxHasBurnt, newBox } from '../../smelt/steeling';
import { AMBIENT_K, type SmeltCommand } from '../../smelt/types';
import { CLAMP_H, clampView, crackAt, pitView, steelBoxView } from '../../world/smelting/units';
import type { Fixture } from '../areas/area';
import { at } from './bench';
import { spotOf, target, type Offer, type Work, type Yard } from './yard';

const join = (...words: (string | null | undefined | false)[]) => words.filter(Boolean).join('   ·   ') || null;

export function clampWork({ host, bench, core, air, press, sound }: Yard, unit: SmeltUnit, view: ReturnType<typeof clampView>): Work {
  const NEW = newClamp();
  const now = () => core.state()?.clamps[unit.id] ?? NEW;
  const doing = (): Offer => {
    const clamp = now();
    const act = (type: 'lightClamp' | 'closeVents' | 'openClamp') => () => {
      core.send({ type, unit: unit.id });
      sound()?.pat();
      if (type === 'closeVents' && !woodTurned(clamp)) host.say('It goes out. No wood has turned yet, so it can be lit again.');
    };
    switch (clamp.phase) {
      case 'laid': return { words: 'E — drop embers down the middle', act: act('lightClamp') };
      case 'burning': return { words: 'E — close every vent', act: act('closeVents') };
      case 'shut': return clamp.shutH < CLAMP.coolH ? { words: 'still hot right through', act: () => host.say('Opened now, it would all catch. Let it cool a while.') }
        : { words: 'E — break it open', act: act('openClamp') };
    }
  };
  const heart: Fixture = {
    id: `smelt:${unit.id}`, place: unit.place, object: view.target,
    prompt: () => join(clampSmoke(now()).words, doing().words),
    use: () => press(doing),
  };
  const cracks = [0, 1, 2, 3].map((crack): Fixture => {
    const object = target(0.34, 0.34, 0.34, 0);
    view.group.add(object);
    return {
      id: `smelt:${unit.id}:crack${crack}`, place: unit.place, object,
      prompt: () => (now().phase === 'burning' && now().cracks[crack]?.open ? 'Smoke pours from a crack   ·   E — stop it with earth' : null),
      use() {
        core.send({ type: 'patchClamp', unit: unit.id, crack });
        sound()?.pat();
      },
    };
  });
  return {
    fixtures: [heart, ...cracks],
    heard(event) {
      if (event.type !== 'clampOpened') return;
      bench.put(unit.place, at(unit, 0, 0, 0), 'charcoal', event.charcoalKg);
      bench.put(unit.place, at(unit, 1.1, 0, 0.2), 'brands', event.brandsKg);
      host.happen({ type: 'clampOpened', when: event.when, charcoalKg: event.charcoalKg });
      host.say(event.when === 'early' ? 'Half of it is brown and heavy still: brands, not charcoal.'
        : event.when === 'late' ? 'The middle has burnt away to ash.' : 'Black right through, and it rings.');
      unit.spent();
    },
    update({ dtS, active }) {
      const clamp = now(), { smoke, thick01, glow01 } = clampSmoke(clamp);
      view.update({ shut: clamp.phase === 'shut', glow01, cracks: clamp.cracks }, dtS);
      clamp.cracks.forEach((crack, i) => cracks[i]?.object.position.copy(crackAt(crack.angleRad, crack.up01)));
      if (!active) return;
      const { x, y, z } = unit.pose;
      if (smoke !== 'none') air.smoke(smoke, x, y + CLAMP_H, z, 14 * thick01, dtS, 0.16);
      if (clamp.phase === 'burning') for (const crack of clamp.cracks) {
        if (!crack.open) continue;
        const from = crackAt(crack.angleRad, crack.up01), out = at(unit, from.x, from.y, -from.z);
        air.smoke('brown', out.x, out.y, out.z, 7, dtS, 0.03);
      }
      if (glow01 > 0) air.light(x, y + 1.1, z, 3 * glow01);
    },
  };
}

const WOOD_KG = 5;
export function pitWork({ host, bench, core, air, press, sound }: Yard, unit: SmeltUnit, view: ReturnType<typeof pitView>): Work {
  const NEW = newPit();
  const now = () => core.state()?.pits[unit.id] ?? NEW;
  const doing = (): Offer | null => {
    const pit = now(), item = host.items.inHands();
    const act = (command: () => SmeltCommand) => () => {
      core.send(command());
      sound()?.scoop(true);
    };
    if (item?.kind === 'heap' && (item.stuff === 'cordwood' || item.stuff === 'brands')) {
      return pit.woodKg + WOOD_KG > ROAST.maxWoodKg ? null
        : { words: 'E — lay wood on it', act: act(() => ({ type: 'feedPit', unit: unit.id, massKg: bench.takeFrom(item, WOOD_KG).massKg })) };
    }
    if (item?.kind === 'heap' && pitTakes(item.stuff, !!item.ore)) {
      if (pit.lit) return null;
      if (!takesLoad(pit)) return { words: 'What lies there has been in the fire. Take it off first' };
      if (pit.load && (pit.load.stuff !== item.stuff || pit.load.massKg + item.massKg > ROAST.maxKg)) return null;
      const dryInH = Math.max(0, (item.dryAtH ?? 0) - host.clock.atH);
      return {
        words: join(dryInH > 0 && 'They are dark with damp still, and would burst in the fire', `E — spread the ${STUFF[item.stuff]!.name.toLowerCase()} on it`)!,
        act: act(() => ({ type: 'loadPit', unit: unit.id, ...bench.takeFrom(item, item.massKg), ...(dryInH > 0 ? { dryInH } : {}) })),
      };
    }
    if (item || !pit.load) return null;
    if (!pit.lit && pit.woodKg > 0) return { words: 'E — light it', act: act(() => ({ type: 'lightPit', unit: unit.id })) };
    return { words: pit.lit ? 'E — rake it off the fire' : 'E — take it off', act: act(() => ({ type: 'emptyPit', unit: unit.id })) };
  };
  return {
    fixtures: [{
      id: `smelt:${unit.id}`, place: unit.place, object: view.target,
      prompt() {
        const pit = now();
        const wants = !pit.load ? 'An empty pit for ore, lime or brick' : pit.woodKg === 0 && !pit.lit && pit.woodLaidKg === 0 ? 'It wants wood' : null;
        return join(pitSigns(pit).words || wants, doing()?.words);
      },
      use: () => press(doing),
    }],
    heard(event) {
      if (event.type !== 'pitEmptied') return;
      event.out.forEach(({ stuff, massKg, ore, dryInH }, i) => bench.put(unit.place, at(unit, 0.9 * (i - (event.out.length - 1) / 2), 0, 1.15), stuff, massKg,
        { ...(ore ? { ore } : {}), ...(dryInH ? { dryAtH: host.clock.atH + dryInH } : {}) }));
      if (event.roasted) host.happen({ type: 'roasted', ...event.roasted });
      if (event.burst) host.say('Most of the bricks have burst. They were still damp inside.');
    },
    update({ dtS, active }) {
      const pit = now(), { steam01, haze01 } = pitSigns(pit);
      view.update({ stuff: pit.load?.stuff ?? null, fill01: Math.min(1, (pit.load?.massKg ?? 0) / 40), wood01: pit.woodKg / 40, coalK: pit.lit ? pit.tempK : Math.min(pit.tempK, 700) }, dtS);
      if (!active || !pit.lit) return;
      const { x, y, z } = unit.pose;
      air.smoke('white', x, y + 0.35, z, 12 * steam01, dtS, 0.35);
      air.smoke('yellow', x, y + 0.35, z, 10 * haze01, dtS, 0.35);
      air.smoke('blue', x, y + 0.35, z, 2, dtS, 0.3);
      if (pit.woodKg > 0) air.flame(pit.tempK > ROAST.fuseK ? 'white' : 'yellow', x, y + 0.14, z, Math.min(1, pit.woodKg / 40), dtS, 0.42);
      air.light(x, y + 0.6, z, Math.max(0, (pit.tempK - 700) / 150));
    },
  };
}

/** How thick a bar is, evened over its length: a rectangle with its area and its girth (m). */
export function thicknessM({ piece }: Pick<PieceItem, 'piece'>): number {
  const { ds, area, perimeter } = forge.summarize(piece.shape);
  let sum = 0, long = 0;
  for (let i = 0; i < ds.length; i++) {
    const half = perimeter[i]! / 2;
    sum += ds[i]! * ((half - Math.sqrt(Math.max(0, half * half - 4 * area[i]!))) / 2);
    long += ds[i]!;
  }
  return sum / long;
}

/** Hotter than this (K), a bar would light the charcoal dust. */
const DUST_BEARS_K = 330;
export function boxWork({ host, bench, core, air, press, sound }: Yard, unit: SmeltUnit, view: ReturnType<typeof steelBoxView>): Work {
  const NEW = newBox(), gap = spotOf(unit, [0.15, 0.27, 0]);
  const { items, forge: tongs } = host;
  const now = () => core.state()?.boxes[unit.id] ?? NEW;
  /** The bar in the hands or in the tongs goes into the charcoal. */
  const bed = (id: ItemId) => {
    const live = tongs.live(), to = { at: 'away', why: 'in the steeling box' } as const;
    if (live?.id === id && live.hottestK > DUST_BEARS_K) return host.say('It is too hot still, and would light the dust. Lay it on the ground.');
    const gone = live?.id === id ? tongs.putAway(to) : items.move(id, to);
    if (!gone.ok) return host.say(gone.why);
    // Asked only now: until it was put away, the item still had the shape it went to the anvil with.
    const item = items.get(id) as Readonly<PieceItem>, { composition, steel } = item.piece;
    core.send({ type: 'loadBox', unit: unit.id, bar: { id, thicknessM: thicknessM(item), c: composition?.c ?? STEELS[steel].carbonPct, p: composition?.p ?? 0 } });
  };
  const doing = (): Offer | null => {
    const box = now(), live = tongs.live(), item = live?.location === 'held' ? items.get(live.id) : items.inHands();
    const act = (does: () => void) => () => {
      does();
      sound()?.pat();
    };
    const open = act(() => core.send({ type: 'openBox', unit: unit.id }));
    if (box.lit || boxHasBurnt(box)) return item ? null : { words: 'E — break it open', act: open };
    if (item?.kind === 'piece') return item.handle || box.seams > 0 || box.bars.length >= BOX.maxBars ? null : { words: 'E — bed the bar in it', act: act(() => bed(item.id)) };
    if (!box.bars.length || (item && item.kind !== 'heap')) return null;
    const wants = BOX.coalKg - box.coalKg;
    if (wants > 0.05) {
      if (bench.kg(unit, 'charcoal') >= wants) return { words: 'E — pack it with charcoal dust', act: act(() => core.send({ type: 'fuelBox', unit: unit.id, massKg: bench.take(unit, 'charcoal', wants) })) };
      const words = 'It wants a full charge of charcoal beside it';
      return item ? { words } : { words: `${words}   ·   E — take the bars out`, act: open };
    }
    if (box.seams < BOX.seams && bench.kg(unit, 'clay') >= 1) {
      return { words: 'E — press clay into a joint of the lid', act: act(() => void (bench.take(unit, 'clay', 1), core.send({ type: 'sealBox', unit: unit.id }))) };
    }
    return { words: 'E — heap the coals over it and light them', act: act(() => core.send({ type: 'lightBox', unit: unit.id, chimneyM: host.provides().chimneyM })) };
  };
  return {
    fixtures: [{
      id: `smelt:${unit.id}`, place: unit.place, object: view.target,
      prompt() {
        const box = now();
        const sees = box.lit ? `Coals ${heatWord(box.tempK)}` : boxHasBurnt(box) ? 'Burnt out'
          : box.seams > 0 && box.seams < BOX.seams ? 'The lid still gapes' : box.bars.length ? null : 'A clay box for steeling bars';
        return join(sees, doing()?.words);
      },
      use: () => press(doing),
    }],
    heard(event) {
      if (event.type !== 'boxOpened') return;
      const { atH } = host.clock, { yaw } = host.player, feet = bench.byTheFeet(0);
      // A box that never got hot has done nothing to them, and it was no night in it.
      const soaked = event.hottestK > BOX.softensK;
      let took = false;
      event.bars.forEach(({ id, thicknessM: thick, c, burn01 }, i) => {
        const item = items.get(id);
        if (item?.kind !== 'piece') return;
        // Side by side on the floor. The box may stand on a hearth, with a wall behind it.
        items.move(id, { at: 'floor', place: unit.place, pose: { ...at({ pose: { ...feet, yaw } }, 0, 0, 0.08 * (i - (event.bars.length - 1) / 2)), yaw } });
        if (!soaked) return;
        const { piece, rest } = item, { bar } = rest;
        const was = piece.composition ?? { c: STEELS[piece.steel].carbonPct, s: 0, p: 0, slag: 0 };
        const cold = (k: Float32Array) => k.map(() => 293);
        took ||= c > was.c + 0.005;
        // Hours in the coals and a slow cooling: soft all through, whatever it was before.
        items.change(id, {
          piece: { ...piece, steel: c > 0.5 ? 'highCarbon' : 'mild', composition: { ...was, c }, origin: { ...piece.origin, steeled: (piece.origin?.steeled ?? 0) + 1 } },
          rest: { atH, bar: { ...bar, surfaceK: cold(bar.surfaceK), coreK: cold(bar.coreK), workHardening: bar.workHardening.map(() => 0), burn: bar.burn.map((b) => Math.max(b, burn01)) } },
        });
        host.happen({ type: 'steeled', thicknessM: thick, sealed: event.sealed });
      });
      bench.put(unit.place, bench.byTheFeet(0.7), 'charcoal', event.charcoalKg);
      if (event.bars.some(({ burn01 }) => burn01 > 0.01)) host.say('The lid had gaps. The bars are eaten where the air came in.');
      else if (soaked && !took) host.say('The coals never got past a dull red, and the iron took nothing up.');
      else if (!soaked && event.hottestK > AMBIENT_K) host.say('The coals had hardly caught. The iron is as it was.');
    },
    update({ dtS, active }) {
      const box = now(), { x, y, z } = unit.pose;
      view.update({ bars: box.bars.length, packed: box.coalKg > 0.5 || box.lit, seams: box.seams, coalK: box.lit ? box.tempK : 293 }, dtS);
      if (!active || !box.lit) return;
      air.smoke('blue', x, y + 0.35, z, 2, dtS, 0.2);
      air.light(x, y + 0.5, z, Math.max(0, (box.tempK - 800) / 200));
      if (box.seams < BOX.seams) air.flame('blue', gap.x, gap.y, gap.z, 0.3, dtS, 0.03);
    },
  };
}
