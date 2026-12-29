/**
 * The workshop (track W, docs/05): what is built and what it gives, where things are kept, the yard, and the light of the
 * day. The rules are in `game/building`, and what is drawn is in `world/workshop` and `world/yard`.
 */
import * as THREE from 'three';
import { createWorkshopSound, streamGain, type WorkSound } from '../../audio/workshop';
import type { Holder, Provides, SmeltUnit } from '../../contracts/building';
import type { NewItem, TimberItem } from '../../contracts/item';
import type { SavedPart } from '../../contracts/journey';
import { SITE } from '../../contracts/site';
import { STUFF } from '../../contracts/stuff';
import type { FloorBox, InteractableId } from '../../contracts/world';
import { binSize, buildOf, YARD_SPOTS } from '../../game/building/builds';
import { banked, burnFuel, burning, burnsAs, FUEL, hearthCurve, inFullFireS, STANDS_S, warmHours, type HearthFire } from '../../game/building/hearth';
import { readWorkshop, saveWorkshop, type WorkshopState } from '../../game/building/save';
import { blown, chimneyM, isBuilt, isWet, pass, potM, steams, works, type Site } from '../../game/building/site';
import { seasoned } from '../../game/building/timber';
import { DOOR, RACK, ROOM } from '../../world/layout';
import { createWorkshopWorld } from '../../world/workshop';
import { TREES, type TreeWood } from '../../world/yard';
import type { AreaFrame, AreaHost, BuildingArea, Fixture } from '../areas/area';
import { createBarrow, type Barrow } from './barrow';
import { createCarry, unseenBox } from './carry';
import { createDrawings } from './drawings';
import { createSites, YARD_THINGS } from './sites';
import { createSupply } from './supply';
import { createWorks } from './works';

const FROM_THE_START: readonly InteractableId[] = ['hearth', 'bellows', 'anvil', 'tub', 'magnet'];
const OLD_RACK: Holder = {
  id: 'rack', name: 'Rack', place: 'smithy', takes: ['bar', 'tool', 'blade'], maxKg: 60,
  slots: [0, 1, 2, 3].map((n) => ({ x: (RACK.minX + RACK.maxX) / 2, y: RACK.topY, z: RACK.minZ + 0.08 + n * 0.09, yaw: 0, roll: 0 })),
};
/** Left empty by the old smith: a blade of the player's own steel closes the Journey (docs/06). */
const PEGS: Holder = {
  id: 'pegs', name: 'Pegs over the hearth', place: 'smithy', takes: ['blade'], maxKg: 5,
  slots: [{ x: -1, y: 1.705, z: -1.35, yaw: 0, roll: 0 }],
};
/** Masonry the hearth's fire is in. */
const HEARTH_BUILDS = new Set(['firepot14', 'firepot18', 'chimney30', 'chimney45', 'steelBox']);
/** What lay under the fallen hood (docs/05 §1.1): what of it there are items for. */
const UNDER_THE_HOOD = ['temperPlate', 'oilPot', 'compass'] as const;
/** Wet joints hiss again after this (s). */
const HISS_S = 1.5;
/** The clock's steps for wet joints and the fire, and for timber (h). */
const STEP_H = 0.01, DRYING_STEP_H = 1;

/** The front wall, the only one with things in reach on both sides of it. */
function frontWall(): THREE.Object3D {
  const [z0, z1] = [ROOM.maxZ, ROOM.maxZ + ROOM.wallT];
  const wall = new THREE.Group();
  for (const [x0, x1, y0] of [[ROOM.minX - ROOM.wallT, DOOR.minX, 0], [DOOR.maxX, ROOM.maxX + ROOM.wallT, 0], [DOOR.minX, DOOR.maxX, DOOR.topY]] as const) {
    wall.add(unseenBox(new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, ROOM.ridgeY, z1))));
  }
  return wall;
}

export function createBuilding(host: AreaHost, saved?: SavedPart): BuildingArea {
  const { items } = host;
  const state: WorkshopState = saved ? readWorkshop(saved) : {
    sites: [], nextId: 1, fuel: { ...FUEL.atStart }, felled: { larch: 0, oak: 0, ash: 0 }, props: 0, barrow: null, atH: host.clock.atH, driedAtH: host.clock.atH,
  };
  const world = createWorkshopWorld(host.scenes, YARD_SPOTS);
  const wall = frontWall();

  let speaker: ReturnType<typeof createWorkshopSound> | null = null;
  const sound = (what: WorkSound) => speaker?.play(what);
  let barrow: Barrow | null = null;
  const binOf = (holder: string) => {
    const site = siteOf(holder);
    return site ? binSize(buildOf(site.build)) : null;
  };
  const supply = createSupply(host, { barrow: () => barrow?.at ?? null, binOf });

  // ---- what the builds give
  const siteOf = (id: string) => state.sites.find((site) => site.id === id);
  const spent = (id: string) => () => {
    const site = siteOf(id);
    if (!site) return;
    // A clamp has burnt down. Anything else has its last ring broken open, and wants it laid again.
    if (site.build === 'clamp') state.sites.splice(state.sites.indexOf(site), 1);
    else {
      const steps = site.steps.slice(0, -1);
      state.sites[state.sites.indexOf(site)] = { ...site, steps, acts: buildOf(site.build).steps[steps.length - 1]?.acts.length ?? 0 };
    }
    sites.refresh();
    stale = true;
  };
  const always: SmeltUnit[] = (['stump', 'dressingStone'] as const).map((kind) => ({ id: kind, kind, place: 'smithy', pose: YARD_SPOTS[kind], spent() {} }));
  const holderOf = (site: Site): Holder | null => {
    const { holder } = buildOf(site.build);
    if (!holder || !isBuilt(site)) return null;
    const { x, y, z, yaw } = site.at, [c, s] = [Math.cos(yaw), Math.sin(yaw)];
    return {
      id: site.id, name: holder.name, place: 'smithy', takes: holder.takes, maxKg: holder.maxKg,
      slots: holder.slots.map((slot) => ({ x: x + c * slot.x + s * slot.z, y: y + slot.y, z: z - s * slot.x + c * slot.z, yaw: yaw + slot.yaw, roll: slot.roll })),
    };
  };
  const work = (): Provides => {
    const good = state.sites.filter(works), has = (build: string) => good.some((site) => site.build === build);
    const height = chimneyM(state.sites);
    return {
      hearth: burning(hearthCurve(height, potM(state.sites)), state.fuel),
      // The hole in the roof and the open door let in as much as each other.
      draught: 1 + (Number(!has('roof')) + Number(!has('door'))) / 10,
      stations: new Set([...FROM_THE_START, ...good.flatMap((site) => buildOf(site.build).station ?? [])]),
      units: [...always, ...good.flatMap((site): SmeltUnit[] => {
        const { unit } = buildOf(site.build);
        return unit ? [{ id: site.id, kind: unit, place: 'smithy', pose: site.at, spent: spent(site.id) }] : [];
      })],
      holders: [OLD_RACK, PEGS, ...state.sites.flatMap((site) => holderOf(site) ?? [])],
      barrow: barrow !== null,
      chimneyM: height,
    };
  };
  let provided = work();
  /** Look again at the first frame: a saved barrow is not wheeled out yet. */
  let stale = true;
  /** What a site gives changes only when one of these does. */
  const facts = () => JSON.stringify([state.sites.map((site) => [site.id, works(site), isBuilt(site)]), chimneyM(state.sites), potM(state.sites), state.fuel.charcoal > 0, state.fuel.cordwood > 0, barrow !== null]);
  let known = facts();

  // ---- things that move and stand about
  const wheelOut = (at: NonNullable<WorkshopState['barrow']>) => {
    state.barrow = at;
    barrow = createBarrow(host, world.furniture('barrow'), at, { supply, tipped: () => sound('pour'), tighten: () => sites.mend('barrow') });
  };
  const clearedHearth = () => {
    supply.layDown([{ kind: 'heap', stuff: 'fieldstone', massKg: 60, where: { at: 'hands' } }], { x: -1.25, z: 0.75 }, 'salvage');
    UNDER_THE_HOOD.forEach((thing, i) => {
      const pose = supply.floor.nearest(0, { x: -2.25 + 0.36 * i, z: -0.12, yaw: 0.3 });
      const lies = items.all().find((item) => item.kind === 'thing' && item.thing === thing);
      if (lies?.where.at === 'away') items.move(lies.id, { at: 'floor', place: 'smithy', pose });
      else if (!lies) items.add({ kind: 'thing', thing, where: { at: 'floor', place: 'smithy', pose } }, 'salvage');
    });
    host.say('Under the stones: an iron plate, and the old smith\'s iron box with his oil pot and a compass.');
  };
  const sites = createSites(host, {
    world, supply, sites: state.sites, sound,
    nextId: () => `made${state.nextId++}`,
    changed(site, completed) {
      stale = true;
      if (!completed) return;
      host.happen({ type: 'built', build: site.build });
      if (site.build === 'clearHearth') clearedHearth();
      if (site.build === 'barrow') wheelOut({ place: 'smithy', x: site.at.x, y: 0, z: site.at.z, yaw: site.at.yaw });
    },
    others: () => (barrow && barrow.at.place === 'smithy' && !barrow.pushed() ? [barrow.footprint()] : []),
  });
  if (state.barrow) wheelOut(state.barrow);
  const showTrees = () => {
    for (const wood of Object.keys(TREES) as TreeWood[]) TREES[wood].forEach((_, n) => world.show(`tree:${wood}:${n}`, n >= state.felled[wood]));
  };
  showTrees();
  const trades = createWorks(host, { supply, state, barrow: () => barrow, sound, changed: showTrees });
  const carry = createCarry(host, {
    provides: () => provided, supply, timber: world.timber,
    tray: () => (barrow ? { place: barrow.at.place, object: barrow.tray } : null),
    binOf,
    takeDown: sites.takeDown,
  });

  const drawings = createDrawings(host, sites);

  // ---- fuel
  const coals = unseenBox(new THREE.Box3(new THREE.Vector3(-1.55, 0.5, -2.2), new THREE.Vector3(-0.35, 1.2, -1.26)));
  world.group.add(coals);
  const fuelling: Fixture = {
    id: 'fuel', place: 'smithy', object: coals,
    prompt() {
      const held = items.inHands();
      return held?.kind === 'heap' && burnsAs(held.stuff) ? `E — put ${STUFF[held.stuff]!.name.toLowerCase()} on the hearth` : null;
    },
    use() {
      const held = items.inHands(), as = held?.kind === 'heap' ? burnsAs(held.stuff) : null;
      if (held?.kind !== 'heap' || !as) return;
      const roomKg = FUEL.roomKg - state.fuel.charcoal - state.fuel.cordwood;
      if (roomKg < 0.5) return host.say('The hearth is heaped full.');
      const kg = Math.min(roomKg, held.massKg);
      const lot = items.split(held.id, { massKg: kg }, { at: 'away', why: 'on the fire' });
      if (!lot.ok) return host.say(lot.why);
      items.remove(lot.id, 'fire');
      state.fuel[as] += kg;
      sound('pour');
      stale = true;
    },
  };

  // ---- time
  const curve = () => hearthCurve(chimneyM(state.sites), potM(state.sites));
  /** Hours since timber last dried in which the hearth was warm. */
  let warmH = 0;
  /** Hours pass over the fuel and what is wet or green in the builds, with the fire as it was in them. */
  const live = (hours: number, fire: HearthFire) => {
    warmH += warmHours(state.fuel, hours, fire, curve());
    const had = state.fuel.charcoal + state.fuel.cordwood;
    state.fuel = burnFuel(state.fuel, hours, fire, curve());
    const left = state.fuel.charcoal + state.fuel.cordwood;
    if (had > FUEL.lowKg && left <= FUEL.lowKg) host.say('The fire is burning low. It wants charcoal.');
    if (had > 0 && left === 0) host.say('Nothing is left on the hearth but ash. Put charcoal on, and it will catch again.');
    state.sites.forEach((site, i) => {
      const now = state.sites[i] = pass(site, hours, HEARTH_BUILDS.has(site.build) ? fire : null);
      if (isWet(site) && !isWet(now) && isBuilt(now) && buildOf(site.build).unit) host.say(`${buildOf(site.build).name}: dry, and ready for work.`);
      if (now.shrinksH === 0 && site.shrinksH !== 0) host.say(`The green wood of the ${buildOf(site.build).name.toLowerCase()} has shrunk. Its joints are loose.`);
    });
    stale = true;
  };
  /** Wet joints over the fire hiss and steam first. In a full fire they blow, but not at once. */
  let fullS = 0, hissInS = 0;
  const heat = (dtS: number) => {
    const fire = host.forge.fire(), wet = state.sites.filter((site) => HEARTH_BUILDS.has(site.build) && isWet(site));
    const steaming = wet.filter((site) => steams(site, fire));
    world.steam(dtS, steaming.flatMap(({ id, steps }) => steps.flatMap((step, i) => (step.wetH > 0 ? `${id}:${i}` : []))));
    hissInS = Math.max(0, hissInS - dtS);
    if (steaming.length > 0 && hissInS === 0 && host.place() === 'smithy') {
      hissInS = HISS_S;
      sound('hiss');
      host.caption('Steam hisses out of the wet joints.');
    }
    fullS = wet.length > 0 ? inFullFireS(fullS, dtS, fire) : 0;
    if (fullS < STANDS_S) return;
    fullS = 0;
    for (const site of wet) {
      state.sites[state.sites.indexOf(site)] = blown(site);
      const mortar = buildOf(site.build).steps[0]!.binder === 'mortar';
      host.say(mortar ? 'The wet mortar blew out of the joints. They must be pointed again.' : 'The wet clay cracked in the heat. It wants patching.');
      if (mortar) host.happen({ type: 'mortarFailed' });
      sound('stone');
    }
    stale = true;
  };
  const inDraught = ({ x, z }: { x: number; z: number }) => Math.hypot(x + 1, z + 1.6) < 1.9 && chimneyM(state.sites) > 1;
  /** Moisture after the hours since timber last dried: beside the chimney it dries faster while there is a fire. */
  const dried = (item: Readonly<TimberItem>, hours: number): number => {
    const at = supply.spotOf(item);
    if (!at || at.place === 'mine') return item.moisture01;
    if (at.z >= ROOM.maxZ + 0.1) return seasoned(item.moisture01, hours, item.where.at === 'holder' ? 'cover' : 'open');
    const warm = inDraught(at) ? Math.min(hours, warmH) : 0;
    return seasoned(seasoned(item.moisture01, warm, 'chimney'), hours - warm, 'cover');
  };
  const dry = () => {
    const { atH } = host.clock, hours = atH - state.driedAtH;
    if (hours < DRYING_STEP_H) return;
    for (const item of items.all()) {
      const moisture01 = item.kind === 'timber' ? dried(item, hours) : null;
      if (moisture01 !== null && moisture01 !== (item as TimberItem).moisture01) items.change(item.id, { moisture01 } as Partial<NewItem>, 'air');
    }
    state.driedAtH = atH;
    warmH = 0;
  };

  // ---- the area
  const still: FloorBox[] = [];
  /** Asked many times a frame while somebody walks, so it is put together only when a build or the barrow has changed. */
  const standing = () => {
    still.length = 0;
    still.push(...YARD_THINGS, ...sites.colliders);
    if (barrow && !barrow.pushed() && barrow.at.place === 'smithy') still.push(barrow.footprint());
  };
  let barrowStood = false;
  const fixtures: Fixture[] = [];
  /**
   * The runner asks for fixtures only while nothing has the hands, and not at the forge's stations. An area cannot ask for
   * that itself (`AreaHost` has no word for it), so it is taken from here.
   */
  let asked = false;
  standing();
  return {
    id: 'building',
    provides: () => provided,
    plans: sites.plans,
    startPlan: sites.startPlan,
    fixtures() {
      asked = true;
      fixtures.length = 0;
      fixtures.push(...carry.fixtures());
      if (barrow) fixtures.push(...barrow.fixtures());
      fixtures.push(fuelling, drawings, ...sites.fixtures, ...trades.fixtures);
      return fixtures;
    },
    colliders: () => still,
    inHand: trades.inHand,
    elsewhere: () => carry.elsewhere,
    solid: (place) => (place === 'smithy' ? wall : null),
    look: world.look,
    update(frame: AreaFrame) {
      const stage = host.audio();
      if (stage && !speaker) speaker = createWorkshopSound(stage);
      const free = asked;
      asked = false;
      if (frame.active) {
        const hours = host.clock.atH - state.atH;
        if (hours >= STEP_H) {
          state.atH = host.clock.atH;
          live(hours, host.forge.fire());
        }
        heat(frame.dtS);
        dry();
      }
      if (frame.active) barrow?.update();
      const stands = barrow !== null && !barrow.pushed();
      if (stale || stands !== barrowStood) {
        stale = false;
        barrowStood = stands;
        standing();
        const now = facts();
        if (now !== known) {
          known = now;
          provided = work();
        }
      }
      carry.update(frame, free);
      const { x, z } = host.player, outside = host.place() === 'smithy';
      if (outside) {
        world.daylight.update(host.clock.hour, host.player, !state.sites.some((site) => site.build === 'roof' && isBuilt(site)));
        world.yard.update(frame.active ? frame.dtS : 0);
      }
      speaker?.around(outside ? streamGain(SITE.stream.minZ + 0.7 - z, z < ROOM.maxZ && Math.abs(x) < ROOM.maxX) : 0, barrow?.rolling01() ?? 0);
    },
    /** Nobody blows the fire while they sleep or fell a tree. */
    advance(hours) {
      state.atH += hours;
      live(hours, banked(host.forge.fire(), curve()));
    },
    save: () => saveWorkshop(state),
    debugState: () => ({
      workshop: { sites: state.sites.map(({ id, build, steps, acts }) => ({ id, build, steps: steps.length, acts })), fuel: state.fuel, barrow: state.barrow, chimneyM: provided.chimneyM, sun: world.daylight.sun() },
    }),
  };
}
