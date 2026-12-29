/** The claims of docs/05 §9 that are the workshop's, as rules: the fire, the builds, what they are made of, and where things stand. */
import { Mesh, MeshStandardMaterial, Vector3, type BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { FINISHED_HEARTH, RUINED_HEARTH } from '../src/contracts/building';
import type { Item, NewItem } from '../src/contracts/item';
import { STUFF, WOODS } from '../src/contracts/stuff';
import { BUILDS, binSize, buildOf, type Build, type Need } from '../src/game/building/builds';
import { banked, burnFuel, burning, burnsAs, CHIMNEY, FUEL, FULL_FIRE_K, hearthCurve, inFullFireS, NIGHT_H, warmHours, type PotM } from '../src/game/building/hearth';
import { covers, waysThrough, whyNot, type Surroundings } from '../src/game/building/placing';
import { act, blown, chimneyM, gather, isBuilt, lacking, newSite, next, pass, potM, stillNeeds, takenDown, takesOf, works, type Site } from '../src/game/building/site';
import { CUTS, GREEN, log, saw, SEASON_H, SEASONED, seasoned, timberKg } from '../src/game/building/timber';
import { HEARTH } from '../src/sim/tuning';
import { DOOR } from '../src/world/layout';
import { createFurniture } from '../src/world/workshop/furniture';

/** The sim's rule for the bed (`bedTargetK`), with the masonry's numbers in it. */
const bedK = ({ embersK, peakK }: { embersK: number; peakK: number }, flow01: number) => embersK + (peakK - embersK) * flow01 ** HEARTH.flowExponent;
const FLOWS = Array.from({ length: 21 }, (_, i) => i / 20);
const HEIGHTS = Array.from({ length: 13 }, (_, i) => Math.round((CHIMNEY.stumpM + i * CHIMNEY.courseM) * 10) / 10);
const POTS: PotM[] = [0.08, 0.14, 0.18];
/** Blowing at a steady rhythm, as in today's hearth: 1530 K of its 1720 (docs/05 §3.1). */
const STEADY = 0.73;

/** The items a need asks for, from nowhere. */
let nextId = 1;
const supply = (need: Need, moisture01 = SEASONED): Item[] => {
  const base = { id: nextId++, where: { at: 'hands' } as const };
  if ('stuff' in need) return [{ ...base, kind: 'heap', stuff: need.stuff, massKg: need.kg }];
  if ('part' in need) return [{ ...base, kind: 'part', part: need.part, count: need.count, quality: { hardnessHV: 120, toughness01: 0.8, fit01: 0.9, c: 0.1, s: 0, p: 0, slag: 2 } }];
  if ('thing' in need) return [{ ...base, kind: 'thing', thing: need.thing }];
  const { count: _, ...size } = CUTS[need.timber as keyof typeof CUTS];
  return Array.from({ length: need.count }, () => ({ ...base, id: nextId++, kind: 'timber' as const, form: need.timber, wood: need.wood ?? 'larch', ...size, moisture01 }));
};
/** Acts until `steps` steps are done, or all. */
const raise = (build: string, { steps = Infinity, moisture01 = SEASONED } = {}): Site => {
  let site = newSite(build, build, { x: 0, y: 0, z: 0, yaw: 0 });
  for (let i = 0; i < 200; i++) {
    const what = next(site);
    if (what.is === 'done' || (what.is === 'begin' && site.steps.length >= steps)) return site;
    site = act(site, takesOf(what).flatMap((need) => supply(need, moisture01)));
  }
  throw new Error(`${build} has no end`);
};
const night = (site: Site) => pass(site, NIGHT_H, null);
/** Of a closed shape, by its triangles (m3). */
const volumeOf = (shape: BufferGeometry): number => {
  const g = shape.index ? shape.toNonIndexed() : shape, at = g.getAttribute('position');
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  let m3 = 0;
  for (let i = 0; i < at.count; i += 3) m3 += a.fromBufferAttribute(at, i).dot(b.fromBufferAttribute(at, i + 1).cross(c.fromBufferAttribute(at, i + 2))) / 6;
  return m3;
};

describe('the fire follows the masonry (docs/05 §3.1)', () => {
  it('1: built to 4.5 m with an 18 cm pot it is today\'s hearth, exactly, at every air flow', () => {
    const sites = ['clearHearth', 'firepot14', 'firepot18', 'chimney30', 'chimney45'].map((id) => raise(id));
    expect(chimneyM(sites)).toBe(4.5);
    expect(potM(sites)).toBe(0.18);
    const curve = burning(hearthCurve(chimneyM(sites), potM(sites)), FUEL.atStart);
    expect(curve).toEqual(FINISHED_HEARTH);
    expect([curve.embersK, curve.peakK]).toEqual([HEARTH.embersK, HEARTH.peakK]);
    for (const flow of FLOWS) expect(bedK(curve, flow)).toBe(bedK(HEARTH, flow));
  });

  it('2: more chimney never makes a cooler fire, nor does a deeper pot, and a shallow pot caps it at 1400 K', () => {
    for (const pot of POTS) for (let i = 1; i < HEIGHTS.length; i++) {
      expect(hearthCurve(HEIGHTS[i]!, pot).peakK).toBeGreaterThanOrEqual(hearthCurve(HEIGHTS[i - 1]!, pot).peakK);
    }
    for (const h of HEIGHTS) for (let i = 1; i < POTS.length; i++) {
      expect(hearthCurve(h, POTS[i]!).peakK).toBeGreaterThanOrEqual(hearthCurve(h, POTS[i - 1]!).peakK);
      expect(hearthCurve(h, POTS[i]!).rawAir, 'and less raw air').toBeLessThan(hearthCurve(h, POTS[i - 1]!).rawAir);
    }
    expect(hearthCurve(4.5, 0.08).peakK).toBe(1400);
  });

  it('3: the ruin cannot reach 1450 K, whatever the rhythm', () => {
    const ruin = hearthCurve(CHIMNEY.stumpM, 0.08);
    expect(ruin).toEqual(RUINED_HEARTH);
    for (const flow of FLOWS) expect(bedK(ruin, flow)).toBeLessThan(1450);
  });

  it('gives the beds of the table: a weld only while blown hard at 3 m, and at a steady rhythm when finished', () => {
    const rebuilt = hearthCurve(3, 0.14);
    expect(bedK(rebuilt, 1)).toBe(1575);
    expect(Math.abs(bedK(rebuilt, STEADY) - 1420)).toBeLessThan(10);
    expect(Math.abs(bedK(FINISHED_HEARTH, STEADY) - 1530)).toBeLessThan(10);
    expect(Math.abs(bedK(RUINED_HEARTH, STEADY) - 1250)).toBeLessThan(10);
    for (let i = 1; i < HEIGHTS.length; i++) {
      const perHalfMetre = ((hearthCurve(HEIGHTS[i]!, 0.18).peakK - hearthCurve(HEIGHTS[i - 1]!, 0.18).peakK) / CHIMNEY.courseM) * 0.5;
      expect(perHalfMetre).toBeGreaterThan(45);
      expect(perHalfMetre).toBeLessThan(56);
    }
  });

  it('can be used at any course', () => {
    for (let courses = 0; courses <= 7; courses++) {
      expect(chimneyM([raise('chimney30', { steps: courses })])).toBeCloseTo(0.9 + 0.3 * courses, 9);
    }
  });

  it('burns about 3 kg in a banked night and 2 kg in an hour blown hard, the same in one go or in nine', () => {
    const fuel = { charcoal: 10, cordwood: 0 };
    expect(10 - burnFuel(fuel, 10, { lit: true, bedK: 950 }, RUINED_HEARTH).charcoal).toBeCloseTo(3, 6);
    expect(10 - burnFuel(fuel, 1, { lit: true, bedK: 1350 }, RUINED_HEARTH).charcoal).toBeCloseTo(2, 6);
    expect(burnFuel(fuel, 5, { lit: false, bedK: 293 }, RUINED_HEARTH)).toEqual(fuel);
    let bits = { charcoal: 1, cordwood: 20 };
    const once = burnFuel(bits, 9, { lit: true, bedK: 1100 }, RUINED_HEARTH);
    for (let i = 0; i < 9; i++) bits = burnFuel(bits, 1, { lit: true, bedK: 1100 }, RUINED_HEARTH);
    expect(bits.cordwood).toBeCloseTo(once.cordwood, 9);
    expect(once.charcoal).toBe(0);
  });

  it('is warm only as long as it has something to burn, and a banked fire is no hotter than its embers', () => {
    const lit = { lit: true, bedK: 1350 }, calm = banked(lit, RUINED_HEARTH);
    expect(calm).toEqual({ lit: true, bedK: RUINED_HEARTH.embersK });
    expect(warmHours({ charcoal: 1, cordwood: 1 }, 10, calm, RUINED_HEARTH)).toBeCloseTo(5, 6);
    expect(warmHours({ charcoal: 6, cordwood: 0 }, 10, calm, RUINED_HEARTH)).toBe(10);
    expect(warmHours({ charcoal: 6, cordwood: 0 }, 10, { lit: false, bedK: 293 }, RUINED_HEARTH)).toBe(0);
  });

  it('burns every fuel there is: charcoal, and all the rest as smoky wood', () => {
    for (const [stuff, row] of Object.entries(STUFF)) {
      expect(burnsAs(stuff), stuff).toBe(row.is !== 'fuel' ? null : stuff === 'charcoal' ? 'charcoal' : 'cordwood');
    }
    expect(burnsAs('brands')).toBe('cordwood');
  });

  it('reaches 1150 K at most on split wood, and goes to ash on nothing', () => {
    for (const curve of [RUINED_HEARTH, FINISHED_HEARTH]) {
      expect(burning(curve, { charcoal: 0, cordwood: 5 }).peakK).toBe(1150);
      expect(burning(curve, { charcoal: 0, cordwood: 0 }).peakK).toBeLessThan(750);
      expect(burning(curve, { charcoal: 0.1, cordwood: 5 })).toEqual(curve);
    }
  });
});

describe('wet joints (docs/05 §3.2)', () => {
  const full = { lit: true, bedK: FULL_FIRE_K + 50 }, small = { lit: true, bedK: 950 };

  it('a full fire blows wet mortar, and the chimney draws only up to the first blown course until it is pointed again', () => {
    let site = night(raise('chimney30', { steps: 3 }));
    site = act(site, supply({ stuff: 'buildingStone', kg: 51 }));
    while (next(site).is === 'act') site = act(site, []);
    expect(chimneyM([site])).toBe(2.1);
    expect(chimneyM([pass(site, 0.01, full)]), 'not at once').toBe(2.1);
    site = blown(site);
    expect(site.steps.map((one) => one.cracked)).toEqual([false, false, false, true]);
    expect(chimneyM([site])).toBe(1.8);
    expect(next(site)).toMatchObject({ is: 'repair', takes: [{ stuff: 'mortar' }] });
    site = night(act(site, []));
    expect(chimneyM([site])).toBe(2.1);
    expect(blown(site), 'set mortar stands any fire').toBe(site);
    let hotS = 0;
    for (let i = 0; i < 20; i++) hotS = inFullFireS(hotS, 0.1, full);
    expect(hotS).toBeCloseTo(2, 6);
    for (let i = 0; i < 30; i++) hotS = inFullFireS(hotS, 0.1, small);
    expect(hotS, 'who stops blowing in time has lost nothing').toBe(0);
  });

  it('a small fire dries a clay pot in a little over an hour, and does nothing for lime', () => {
    expect(works(pass(raise('firepot14'), 1.5, small))).toBe(true);
    expect(works(pass(raise('firepot14'), 1.5, null))).toBe(false);
    expect(works(pass(raise('chimney30'), 1.5, small))).toBe(false);
    expect(works(night(raise('chimney30')))).toBe(true);
  });

  it('a cracked pot is as shallow as the old pit until it is patched', () => {
    const pot = blown(raise('firepot14'));
    expect(potM([pot])).toBe(0.08);
    expect(stillNeeds(buildOf('firepot14'), pot), 'and says with what').toEqual([{ stuff: 'clay', kg: 12 }]);
    let patched = pot;
    while (next(patched).is === 'repair') patched = act(patched, []);
    expect(potM([patched])).toBe(0.14);
  });

  it('dries the same in one night as in its hours', () => {
    let site = raise('bloomery');
    const once = pass(site, 8, null);
    for (let i = 0; i < 8; i++) site = pass(site, 1, null);
    expect(site).toEqual(once);
  });
});

describe('timber (docs/05 §4)', () => {
  it('a green log can be lifted, a tree is about 300 kg, and sawing loses nothing', () => {
    for (const wood of Object.keys(WOODS)) {
      const one = log(wood);
      expect(timberKg(one)).toBeLessThanOrEqual(50);
      expect(saw(one, 'firewood'), 'or all of it for the fire').toEqual({ pieces: [], offcutsKg: timberKg(one) });
      for (const cut of ['post', 'beam', 'plank', 'billet'] as const) {
        const { pieces, offcutsKg } = saw(one, cut);
        expect(offcutsKg, `${wood} ${cut}`).toBeGreaterThan(0);
        expect(pieces.reduce((kg, piece) => kg + timberKg(piece), 0) + offcutsKg).toBeCloseTo(timberKg(one), 9);
        expect(Math.max(...pieces.map((piece) => piece.thicknessM))).toBeLessThanOrEqual(one.thicknessM);
      }
    }
    expect(6 * timberKg(log('larch'))).toBeCloseTo(288, 0);
  });

  it('dries in four nights under cover, in two by the chimney, slowly in the open and never in a drift', () => {
    expect(seasoned(GREEN, SEASON_H, 'cover')).toBeCloseTo(SEASONED, 9);
    expect(seasoned(GREEN, SEASON_H - 12, 'cover')).toBeGreaterThan(SEASONED);
    expect(seasoned(GREEN, SEASON_H / 2, 'chimney')).toBeCloseTo(SEASONED, 9);
    expect(seasoned(GREEN, SEASON_H, 'open')).toBeGreaterThan(0.6);
    expect(seasoned(GREEN, 1000, 'none')).toBe(GREEN);
    let bit = GREEN;
    for (let i = 0; i < 9; i++) bit = seasoned(bit, 1, 'cover');
    expect(bit).toBeCloseTo(seasoned(GREEN, 9, 'cover'), 9);
  });

  it('green wood in a joint shrinks and works loose, and holds once it is pegged again; dry wood never does', () => {
    const green = pass(raise('workbench', { moisture01: GREEN }), SEASON_H - 1, null);
    expect(works(green)).toBe(true);
    const loose = pass(green, 1, null);
    expect(works(loose)).toBe(false);
    expect(next(loose).is).toBe('tighten');
    const tight = act(loose, []);
    expect(works(pass(tight, 1000, null))).toBe(true);
    expect(works(pass(raise('workbench'), 1000, null))).toBe(true);
  });

  it('what had dried where it stood stays dry when green wood is added to it', () => {
    let rack = pass(raise('dryingRack', { steps: 1, moisture01: GREEN }), SEASON_H - 1, null);
    const wetOf = (form: string) => takenDown(rack).flatMap((item) => (item.kind === 'timber' && item.form === form ? item.moisture01 : []));
    const was = wetOf('post');
    expect(Math.max(...was)).toBeLessThan(0.17);
    rack = act(rack, takesOf(next(rack)).flatMap((need) => supply(need, GREEN)));
    expect(wetOf('post')).toEqual(was);
    expect(wetOf('plank')).toEqual([GREEN, GREEN, GREEN]);
  });

  it('a build takes the seasoned timber first', () => {
    const [green] = supply({ timber: 'post', count: 1, wood: 'oak' }, GREEN), [dry] = supply({ timber: 'post', count: 1, wood: 'oak' });
    expect(gather([{ timber: 'post', count: 1, wood: 'oak' }], [green!, dry!])).toEqual([{ id: dry!.id, amount: null }]);
  });
});

describe('building', () => {
  const massKg = (item: NewItem): number => item.kind === 'heap' ? item.massKg : item.kind === 'timber' ? timberKg(item) : item.kind === 'part' ? item.count : 1;

  it.each(BUILDS.map((build) => [build.id, build] as const))('5: %s gives back what went into it, less mortar and clay', (id, build) => {
    for (const steps of [1, build.steps.length]) {
      const site = raise(id, { steps });
      const wentIn = build.steps.slice(0, steps).flatMap((step) => step.takes).filter((need) => !('stuff' in need && (need.stuff === 'mortar' || need.stuff === 'clay')));
      const back = takenDown(site);
      expect(lacking(wentIn, back.map((item, i) => ({ ...item, id: i }) as Item))).toBeNull();
      expect(back.reduce((sum, item) => sum + massKg(item), 0)).toBeCloseTo(wentIn.flatMap((need) => supply(need)).reduce((sum, item) => sum + massKg(item), 0), 6);
    }
  });

  it('bins and the door are of no more board than was brought for them', () => {
    const { lengthM, widthM, thicknessM } = CUTS.plank, board = { timber: 'plank', wood: 'larch' };
    const planks = (id: string, step = 0) => buildOf(id).steps[step]!.takes.find((need) => 'timber' in need && need.timber === board.timber) as { count: number };
    const wood = new MeshStandardMaterial();
    for (const id of ['oreBin', 'bunker']) {
      const { group } = createFurniture(id, { timber: wood, oak: wood, iron: wood });
      let drawnM3 = 0;
      group.traverse((part) => {
        if (part instanceof Mesh) drawnM3 += volumeOf(part.geometry);
      });
      expect(drawnM3, id).toBeGreaterThan(0.03);
      expect(planks(id).count * lengthM * widthM * thicknessM, id).toBeGreaterThan(drawnM3);
    }
    expect(planks('door').count * widthM, 'side by side in the doorway').toBeGreaterThan(DOOR.maxX - DOOR.minX);
  });

  it('a bin takes what it has room for, by weight or by volume', () => {
    for (const id of ['oreBin', 'bunker']) {
      const { w, d, h } = binSize(buildOf(id))!;
      expect(w * d * h * STUFF.charcoal!.heapDensity!, 'not even the bunker is full by weight before it is full to the rim').toBeLessThan(buildOf(id).holder!.maxKg + 5);
    }
    expect(binSize(buildOf('barRack'))).toBeNull();
  });

  it('takes nothing while anything is lacking, and says what is still needed', () => {
    const needs = buildOf('chimney30').steps[0]!.takes;
    const some = [...supply({ stuff: 'buildingStone', kg: 51 }), ...supply({ stuff: 'mortar', kg: 9 })];
    expect(gather(needs, some)).toBeNull();
    expect(lacking(needs, some)).toEqual({ stuff: 'fieldstone', kg: 20 });
    const all = stillNeeds(buildOf('chimney30'), null);
    expect(all).toContainEqual({ stuff: 'buildingStone', kg: 20 * 17 });
    expect(all).toContainEqual({ part: 'strap', count: 2 });
    expect(stillNeeds(buildOf('chimney45'), null)).toContainEqual({ stuff: 'buildingStone', kg: 12 * 17 });
    expect(stillNeeds(buildOf('firepot14'), raise('firepot14', { steps: 1 }))).toContainEqual({ stuff: 'firebrick', kg: 54 });
  });

  it('shares one heap between needs without using it twice, and leaves the rest', () => {
    const [heap] = supply({ stuff: 'cordwood', kg: 300 });
    expect(gather([{ stuff: 'cordwood', kg: 50 }], [heap!])).toEqual([{ id: heap!.id, amount: { massKg: 50 } }]);
    for (const build of BUILDS) for (const step of build.steps) {
      const kinds = step.takes.map((need) => JSON.stringify({ ...need, kg: 0, count: 0 }));
      expect(new Set(kinds).size, `${build.id}: one need for each kind`).toBe(kinds.length);
    }
  });

  it('4: every build can be completed from what the start, the land and the builds before it give', () => {
    /** What lies in the ruin (docs/05 §1.1), what the land gives by hand, and what the salvaged tools fell. */
    const got = new Set(['thing:axe', 'thing:woodSaw', 'thing:sledge', 'thing:pick', 'thing:hammer', 'thing:nailPlate', 'thing:eyePunch', 'thing:brickMould',
      'stuff:cordwood', 'stuff:charcoal', 'stuff:slate', 'stuff:oldBrick', 'bar', 'stuff:clay', 'stuff:sand', 'stuff:fieldstone', 'stuff:bogIron']);
    /** Each: what comes of it, and what it needs. The first rows are other tracks' work, as docs/03, 04 and 05 §6 have it. */
    const ways: [string[], string[]][] = [
      [['stuff:charcoal'], ['unit:clamp']], [['bar'], ['unit:bloomery', 'stuff:bogIron', 'stuff:charcoal']],
      [['part:wedge', 'part:feather', 'part:nail', 'part:bracket', 'part:hinge', 'part:strap', 'part:pin', 'part:crank', 'drill'], ['bar']],
      [['stuff:limestone', 'stuff:buildingStone'], ['drill', 'part:wedge', 'part:feather', 'thing:sledge']],
      [['stuff:quicklime'], ['unit:roastPit', 'stuff:limestone', 'stuff:cordwood']],
      [['stuff:firebrick'], ['unit:roastPit', 'stuff:clay', 'stuff:sand', 'stuff:oldBrick', 'thing:brickMould', 'stuff:cordwood']],
      [['stuff:mortar'], ['stuff:quicklime', 'stuff:sand']],
      [['timber:log'], ['thing:axe', 'thing:woodSaw']], [['timber:post', 'timber:beam', 'timber:plank', 'timber:billet'], ['timber:log', 'thing:woodSaw']],
      [['thing:temperPlate', 'thing:oilPot'], ['built:clearHearth']],
    ];
    const keyOf = (need: Need) => 'stuff' in need ? `stuff:${need.stuff}` : 'part' in need ? `part:${need.part}` : 'thing' in need ? `thing:${need.thing}` : `timber:${need.timber}`;
    const open = (build: Build) => (!build.on || got.has(`built:${build.on}`)) && build.steps.every((step) => step.takes.every((need) => got.has(keyOf(need))));
    for (let i = 0; i < 20; i++) {
      for (const [gives, wants] of ways) if (wants.every((want) => got.has(want))) gives.forEach((one) => got.add(one));
      for (const build of BUILDS) if (open(build)) {
        got.add(`built:${build.id}`);
        if (build.unit) got.add(`unit:${build.unit}`);
      }
    }
    expect(BUILDS.filter((build) => !got.has(`built:${build.id}`)).map((build) => build.id)).toEqual([]);
  });

  it('names only stuff, parts, things and woods that exist', () => {
    for (const build of BUILDS) for (const need of stillNeeds(build, null)) {
      if ('stuff' in need) expect(STUFF[need.stuff]).toBeDefined();
      expect(isBuilt(raise(build.id))).toBe(true);
    }
  });
});

describe('7: a placed thing never blocks the door, a station or the player', () => {
  /** A room of 4 × 4 m with a door in the south wall and an anvil by the north one. */
  const room = { minX: 0, maxX: 4, minZ: 0, maxZ: 4 };
  const stands = [{ x: 2, z: 3.8, name: 'door' }, { x: 2, z: 0.6, name: 'anvil' }];
  const free = (x: number, z: number) => x > 0.35 && x < 3.65 && z > 0.35 && !(z > 3.65 && Math.abs(x - 2) > 0.3);
  const around = (more: Partial<Surroundings> = {}, walkable = free): Surroundings => ({
    bounds: room, obstacles: [], taken: () => false, ways: waysThrough(room, walkable, stands), keepFree: [], onWalls: [], player: { x: 0.5, z: 2 }, ...more,
  });
  const bin = { widthM: 0.8, depthM: 0.6, heightM: 0.6, on: 'floor', yard: true } as const;
  const at = (x: number, z: number, yaw = 0) => ({ x, y: 0, z, yaw });

  it('says why: the wall, another thing, the player, the door, a station cut off', () => {
    expect(whyNot(bin, at(3, 2), around())).toBeNull();
    expect(whyNot(bin, at(3.8, 2), around())).toBe('It does not fit there.');
    expect(whyNot(bin, at(3, 2), around({ obstacles: [{ minX: 3.2, maxX: 4, minZ: 1, maxZ: 3 }] }))).toBe('Something stands there already.');
    expect(whyNot(bin, at(0.9, 2), around())).toBe('You are standing in its place.');
    expect(whyNot(bin, at(2, 3.7), around())).toBe('It would block the door.');
    expect(whyNot(bin, at(2, 0.6), around())).toBe('It would block the anvil.');
    // A row of things across the room but for one gap: the bin would close it.
    const row = [{ minX: 0, maxX: 2.6, minZ: 1.8, maxZ: 2.2 }];
    const walkable = (x: number, z: number) => free(x, z) && !(x < 2.95 && z > 1.45 && z < 2.55);
    expect(whyNot(bin, at(3.4, 1.4), around({ obstacles: row, player: { x: 0.5, z: 3.3 } }, walkable))).toBe('It would block the anvil.');
  });

  it('stays off what another part of the game has standing there, and is not put off by the wall behind it', () => {
    const cot = { minX: 1.2, maxX: 2.6, minZ: 3.3, maxZ: 4 };
    // As a body feels it: a wall or a thing within its own half width.
    const taken = (x: number, z: number) => x < 0.25 || x > 3.75 || z < 0.25 || z > 3.75
      || Math.hypot(Math.max(cot.minX - x, 0, x - cot.maxX), Math.max(cot.minZ - z, 0, z - cot.maxZ)) < 0.25;
    const rack = { widthM: 0.9, depthM: 0.35, heightM: 1.1, on: 'againstWall', yard: false } as const;
    const open = around({ taken, ways: null });
    expect(whyNot(rack, at(3.4, 3.825, Math.PI), open), 'a free wall').toBeNull();
    expect(whyNot(rack, at(1.9, 3.825, Math.PI), open), 'the head of the bed').toBe('Something stands there already.');
    expect(whyNot(bin, at(1.9, 3.1), open), 'its side').toBe('Something stands there already.');
    expect(whyNot(bin, at(1.9, 2.4), open)).toBeNull();
  });

  it('leaves a way 0.7 m wide wherever it is allowed', () => {
    for (let x = 0.4; x <= 3.6; x += 0.2) for (let z = 0.3; z <= 3.7; z += 0.2) {
      if (whyNot(bin, at(x, z), around())) continue;
      const box = covers(bin, at(x, z));
      for (const stand of stands) {
        const d = Math.hypot(Math.max(box.minX - stand.x, 0, stand.x - box.maxX), Math.max(box.minZ - stand.z, 0, stand.z - box.maxZ));
        expect(d).toBeGreaterThan(0.25);
      }
    }
  });
});
