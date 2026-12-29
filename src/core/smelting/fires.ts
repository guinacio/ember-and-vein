/** The works that go on by themselves once they are lit: the clamp, the roast pit and the steeling box. All of it is `E`. */
import type { SmeltUnit } from '../../contracts/building';
import { STEELS } from '../../contracts/constants';
import type { PieceItem } from '../../contracts/item';
import { STUFF } from '../../contracts/stuff';
import { forge } from '../../forge';
import { CLAMP, newClamp } from '../../smelt/clamp';
import { newPit, pitTakes, ROAST } from '../../smelt/roast';
import { clampSmoke, heatWord, pitSigns } from '../../smelt/signs';
import { BOX, newBox } from '../../smelt/steeling';
import { CLAMP_H, clampView, crackAt, pitView, steelBoxView } from '../../world/smelting/units';
import type { Fixture } from '../areas/area';
import { at } from './bench';
import { spotOf, target, type Work, type Yard } from './yard';

const join = (...words: (string | null | false)[]) => words.filter(Boolean).join('   ·   ') || null;

export function clampWork({ host, bench, core, air, sound }: Yard, unit: SmeltUnit, view: ReturnType<typeof clampView>): Work {
  const NEW = newClamp();
  const now = () => core.state()?.clamps[unit.id] ?? NEW;
  const heart: Fixture = {
    id: `smelt:${unit.id}`, place: unit.place, object: view.target,
    prompt() {
      const clamp = now(), { words } = clampSmoke(clamp);
      return join(words, clamp.phase === 'laid' ? 'E — drop embers down the middle' : clamp.phase === 'burning' ? 'E — close every vent'
        : clamp.shutH < CLAMP.coolH ? 'still hot right through' : 'E — break it open');
    },
    use() {
      const { phase, shutH } = now();
      if (!core.settled()) return;
      if (phase === 'laid') core.send({ type: 'lightClamp', unit: unit.id });
      else if (phase === 'burning') core.send({ type: 'closeVents', unit: unit.id });
      else if (shutH < CLAMP.coolH) return host.say('Opened now, it would all catch. Let it cool a while.');
      else core.send({ type: 'openClamp', unit: unit.id });
      sound()?.pat();
    },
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
export function pitWork({ host, bench, core, air, sound }: Yard, unit: SmeltUnit, view: ReturnType<typeof pitView>, bricksDamp: () => boolean): Work {
  const NEW = newPit();
  const now = () => core.state()?.pits[unit.id] ?? NEW;
  const held = () => host.items.inHands();
  const doing = (): { words: string; act(): void } | null => {
    const pit = now(), item = held();
    if (item?.kind === 'heap' && (item.stuff === 'cordwood' || item.stuff === 'brands')) {
      return pit.woodKg + WOOD_KG > ROAST.maxWoodKg ? null
        : { words: 'E — lay wood on it', act: () => core.send({ type: 'feedPit', unit: unit.id, massKg: bench.takeFrom(item, WOOD_KG).massKg }) };
    }
    if (item?.kind === 'heap' && pitTakes(item.stuff, !!item.ore)) {
      if (pit.lit || (pit.load && (pit.load.stuff !== item.stuff || pit.load.massKg + item.massKg > ROAST.maxKg))) return null;
      return {
        words: `E — spread the ${STUFF[item.stuff]!.name.toLowerCase()} on it`,
        act() {
          const damp = item.stuff === 'rawBrick' && bricksDamp();
          core.send({ type: 'loadPit', unit: unit.id, ...bench.takeFrom(item, item.massKg), ...(damp ? { damp } : {}) });
        },
      };
    }
    if (item || !pit.load) return null;
    if (!pit.lit && pit.woodKg > 0) return { words: 'E — light it', act: () => core.send({ type: 'lightPit', unit: unit.id }) };
    return { words: pit.lit ? 'E — rake it off the fire' : 'E — take it off', act: () => core.send({ type: 'emptyPit', unit: unit.id }) };
  };
  return {
    fixtures: [{
      id: `smelt:${unit.id}`, place: unit.place, object: view.target,
      prompt() {
        const pit = now();
        const wants = !pit.load ? 'An empty pit for ore, lime or brick' : pit.woodKg === 0 && !pit.lit && pit.woodLaidKg === 0 ? 'It wants wood' : null;
        return join(pitSigns(pit).words || wants, doing()?.words ?? null);
      },
      use() {
        if (!core.settled()) return;
        doing()?.act();
        sound()?.scoop(true);
      },
    }],
    heard(event) {
      if (event.type !== 'pitEmptied') return;
      event.out.forEach(({ stuff, massKg, ore }, i) => bench.put(unit.place, at(unit, 0.9 * (i - (event.out.length - 1) / 2), 0, 1.15), stuff, massKg, ore ? { ore } : {}));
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

export function boxWork({ host, bench, core, air, sound }: Yard, unit: SmeltUnit, view: ReturnType<typeof steelBoxView>): Work {
  const NEW = newBox();
  const now = () => core.state()?.boxes[unit.id] ?? NEW;
  const doing = (): { words: string; act(): void } | null => {
    const box = now(), item = host.items.inHands();
    if (box.lit) return item ? null : { words: 'E — break it open', act: () => core.send({ type: 'openBox', unit: unit.id }) };
    if (item?.kind === 'piece') {
      if (item.handle || box.seams > 0 || box.bars.length >= BOX.maxBars) return null;
      return {
        words: 'E — bed the bar in it',
        act() {
          const { composition } = item.piece;
          const bar = { id: item.id, thicknessM: thicknessM(item), c: composition?.c ?? STEELS[item.piece.steel].carbonPct, p: composition?.p ?? 0 };
          if (host.items.move(item.id, { at: 'away', why: 'in the steeling box' }).ok) core.send({ type: 'loadBox', unit: unit.id, bar });
        },
      };
    }
    if (!box.bars.length || (item && item.kind !== 'heap')) return null;
    const wants = BOX.coalKg - box.coalKg;
    // Burnt out overnight: there is nothing left to do but open it.
    if (box.seams > 0 && box.coalKg < 0.5) return { words: 'E — break it open', act: () => core.send({ type: 'openBox', unit: unit.id }) };
    if (wants > 0.05) {
      return bench.kg(unit, 'charcoal') < wants ? { words: 'It wants a full charge of charcoal beside it', act() {} }
        : { words: 'E — pack it with charcoal dust', act: () => core.send({ type: 'fuelBox', unit: unit.id, massKg: bench.take(unit, 'charcoal', wants) }) };
    }
    if (box.seams < BOX.seams && bench.kg(unit, 'clay') >= 1) {
      return { words: 'E — press clay into a joint of the lid', act: () => void (bench.take(unit, 'clay', 1), core.send({ type: 'sealBox', unit: unit.id })) };
    }
    return { words: 'E — heap the coals over it and light them', act: () => core.send({ type: 'lightBox', unit: unit.id, chimneyM: host.provides().chimneyM }) };
  };
  return {
    fixtures: [{
      id: `smelt:${unit.id}`, place: unit.place, object: view.target,
      prompt() {
        const box = now();
        const open = box.seams > 0 && box.seams < BOX.seams && !box.lit ? 'The lid still gapes' : null;
        return join(box.lit ? `Coals ${heatWord(box.tempK)}` : open ?? (box.bars.length ? null : 'A clay box for steeling bars'), doing()?.words ?? null);
      },
      use() {
        if (!core.settled()) return;
        doing()?.act();
        sound()?.pat();
      },
    }],
    heard(event) {
      if (event.type !== 'boxOpened') return;
      const { atH } = host.clock;
      event.bars.forEach(({ id, thicknessM: thick, c, burn01 }, i) => {
        const item = host.items.get(id);
        if (item?.kind !== 'piece') return;
        const { piece, rest } = item, { bar } = rest;
        const was = piece.composition ?? { c: STEELS[piece.steel].carbonPct, s: 0, p: 0, slag: 0 };
        const cold = (k: Float32Array) => k.map(() => 293);
        // A night in the coals and a slow cooling: soft all through, whatever it was before.
        host.items.change(id, {
          piece: { ...piece, steel: c > 0.5 ? 'highCarbon' : 'mild', composition: { ...was, c }, origin: { ...piece.origin, steeled: (piece.origin?.steeled ?? 0) + 1 } },
          rest: { atH, bar: { ...bar, surfaceK: cold(bar.surfaceK), coreK: cold(bar.coreK), workHardening: bar.workHardening.map(() => 0), burn: bar.burn.map((b) => Math.max(b, burn01)) } },
        });
        host.items.move(id, { at: 'floor', place: unit.place, pose: { ...at(unit, 0, 0, 0.55 + 0.1 * i), yaw: unit.pose.yaw } });
        host.happen({ type: 'steeled', thicknessM: thick, sealed: event.sealed });
      });
      bench.put(unit.place, at(unit, 0.8, 0, 0.3), 'charcoal', event.charcoalKg);
      if (!event.sealed) host.say('The lid had gaps. The bars are eaten where the air came in.');
    },
    update({ dtS, active }) {
      const box = now(), { x, y, z } = unit.pose;
      view.update({ bars: box.bars.length, packed: box.coalKg > 0.5 || box.lit, seams: box.seams, coalK: box.lit ? box.tempK : 293 }, dtS);
      if (!active || !box.lit) return;
      air.smoke('blue', x, y + 0.35, z, 2, dtS, 0.2);
      air.light(x, y + 0.5, z, Math.max(0, (box.tempK - 800) / 200));
      if (box.seams < BOX.seams) air.flame('blue', ...(Object.values(spotOf(unit, [0.2, 0.3, 0])) as [number, number, number]), 0.3, dtS, 0.03);
    },
  };
}
