/**
 * Builds under the player's hands (docs/05 §3.2 and §5): where one can go on, the strokes that do it, putting furniture
 * where the player wants it, and showing as much of each as is there.
 */
import * as THREE from 'three';
import type { Plan } from '../../contracts/building';
import type { NewItem } from '../../contracts/item';
import { SITE } from '../../contracts/site';
import { THINGS } from '../../contracts/stuff';
import type { FloorBox } from '../../contracts/world';
import { BUILDS, buildOf, YARD_SPOTS, type ActSound, type Build, type Footprint, type Need } from '../../game/building/builds';
import { covers, overlap, toWall, WAY_M, waysThrough, whyNot, type Spot, type StandingPlace, type Surroundings, type Ways } from '../../game/building/placing';
import { PLAYER } from '../../game/movement';
import { whence } from '../../game/building/whence';
import { act, gather, have, isBuilt, lacking, needName, needWords, newSite, next, notYet, stepsDone, stillNeeds, takenDown, takesOf, wanted, type Site } from '../../game/building/site';
import { COLLIDERS } from '../../world';
import { STANDING } from '../../world/journey';
import { DOOR, ROOM, WINDOW } from '../../world/layout';
import type { WorkshopWorld } from '../../world/workshop';
import type { Furniture } from '../../world/workshop/furniture';
import { GATE } from '../../world/yard';
import type { Activity, AreaHost, Fixture } from '../areas/area';
import { createNotchCounter } from '../wheel';
import { fitBox, unseenBox } from './carry';
import { strokes } from './strokes';
import type { Supply } from './supply';

/** Where the reticle finds a build in a fixed place: from and to. Clear of what the hearth itself is used by. */
const PLACES: Readonly<Record<string, readonly [number, number, number, number, number, number]>> = {
  // The whole heap, and so nothing of the hearth can be reached before it is gone.
  clearHearth: [-1.72, 0.02, -2.38, -0.28, 1.2, -1.2],
  hearthFoot: [-1.72, 0.02, -1.38, -0.28, 0.5, -1.2],
  // High and set back: whoever stands close and looks at the coals looks under it.
  hood: [-1.75, 1.62, -2.4, -0.25, 2.6, -1.45],
  temperPlate: [-1.6, 0.76, -1.9, -1.31, 0.95, -1.26],
  steelBox: [-0.62, 0.79, -1.4, -0.32, 1.35, -1.26],
  roof: [1.1, 2.35, 0.5, 2.95, 3.3, 2.4],
  door: [1.9, 0.8, 2.3, 2.15, 1.5, 2.98],
  workbench: [2.32, 0.02, -1.1, 3, 0.95, 0.6],
  grindstone: [-3, 0.02, 0.4, -2.35, 1, 1.15],
  oilPot: [0.72, 0.02, -1.85, 1.12, 0.55, -1.38],
  barrow: [-0.6, 0.02, 9.1, 0.7, 0.6, 9.9],
};
const PLACE_OF: Readonly<Record<string, string>> = { firepot14: 'hearthFoot', firepot18: 'hearthFoot', chimney30: 'hood', chimney45: 'hood' };
/** On the hearth itself: silent until it can be gone on with, so that it never hides the fire. */
const ON_THE_HEARTH = new Set(['temperPlate', 'steelBox']);
/** Masonry the hearth's fire is in. */
export const HEARTH_BUILDS = new Set(['firepot14', 'firepot18', 'chimney30', 'chimney45', 'steelBox']);
/** Half the ground a unit in the yard covers (m). */
const UNIT_R: Readonly<Record<string, number>> = { clamp: 0.95, roastPit: 0.7, bloomery: 0.48 };

const box3 = ([x0, y0, z0, x1, y1, z1]: readonly [number, number, number, number, number, number]) => new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1));
const around = ({ x, z }: { x: number; z: number }, r: number): FloorBox => ({ minX: x - r, maxX: x + r, minZ: z - r, maxZ: z + r });

/** What always stands in the yard and is the workshop's. The stump and the dressing stone are the smelter's. */
export const YARD_THINGS: readonly FloorBox[] = [
  { minX: YARD_SPOTS.trestles.x - 0.72, maxX: YARD_SPOTS.trestles.x + 0.72, minZ: YARD_SPOTS.trestles.z - 0.38, maxZ: YARD_SPOTS.trestles.z + 0.38 },
  { minX: YARD_SPOTS.trough.x - 0.46, maxX: YARD_SPOTS.trough.x + 0.46, minZ: YARD_SPOTS.trough.z - 0.25, maxZ: YARD_SPOTS.trough.z + 0.25 },
  // The lean-to with the small bellows.
  { minX: YARD_SPOTS.bloomery.x - 1.5, maxX: YARD_SPOTS.bloomery.x - 0.66, minZ: YARD_SPOTS.bloomery.z - 0.46, maxZ: YARD_SPOTS.bloomery.z + 0.46 },
];
const ROOM_BOUNDS: FloorBox = { minX: ROOM.minX, maxX: ROOM.maxX, minZ: ROOM.minZ, maxZ: ROOM.maxZ };
/** Where one stands at the door and at each station. The first is the door. */
const STANDS: readonly StandingPlace[] = [
  { x: 1.4, z: 2.3, name: 'door' }, { x: -1, z: -1.05, name: 'hearth' }, { x: -2.1, z: -1.05, name: 'bellows' }, { x: -0.5, z: 0.1, name: 'anvil' }, { x: 0.38, z: -1.1, name: 'tub' },
  { x: 0.92, z: -1.1, name: 'oil pot' }, { x: 1.45, z: -1.5, name: 'rack' }, { x: 2, z: -0.6, name: 'bench' }, { x: -1.85, z: 0.75, name: 'grindstone' },
  { x: -0.66, z: 1.2, name: 'cot' }, { x: -1.9, z: 0, name: 'way to the block' },
];
const ON_WALLS: Surroundings['onWalls'] = [
  { minX: DOOR.minX - 0.1, maxX: DOOR.maxX + 0.1, minZ: 2, maxZ: 3, minY: 0, maxY: 2.4 },
  { minX: -3.1, maxX: -2.6, minZ: -0.5, maxZ: WINDOW.maxZ + 0.1, minY: 0.9, maxY: 1.9 },
  { minX: 2.6, maxX: 3.1, minZ: -1.2, maxZ: 0.75, minY: 1, maxY: 2.2 },
  { minX: -1.8, maxX: -0.2, minZ: -2.5, maxZ: -1.3, minY: 0, maxY: 4 },
];
/** Ways across the yard that stay open, and ground that is somebody's. */
export const YARD_WAYS: Surroundings['keepFree'] = [
  { minX: 0.5, maxX: 2.4, minZ: 2.9, maxZ: 6.6, why: 'It would block the door.' },
  // For whoever comes to the gate, what they leave there, and the stand where a piece is tried.
  { minX: GATE.x0 - 0.9, maxX: GATE.x1 + 0.9, minZ: 2.9, maxZ: 5.9, why: 'That ground is kept clear before the gate.' },
  { minX: 2.4, maxX: 9, minZ: 4.2, maxZ: 9.9, why: 'It would stand in the way to the adit.' },
  { ...SITE.bog, minX: SITE.bog.minX - WAY_M, maxX: 9, minZ: SITE.bog.minZ - WAY_M, why: 'That is the bog.' },
  { ...SITE.stream, minZ: SITE.stream.minZ - 0.5, why: 'The bank is too wet.' },
  ...[...YARD_SPOTS.clamps, YARD_SPOTS.roastPit, YARD_SPOTS.bloomery].map((spot) => ({ ...around(spot, 1), why: 'That ground is needed for the fires.' })),
  // Before the furnace: whoever works it, and the heaps it is fed from.
  { minX: YARD_SPOTS.bloomery.x - 1, maxX: YARD_SPOTS.bloomery.x + 2.1, minZ: YARD_SPOTS.bloomery.z, maxZ: YARD_SPOTS.trestles.z, why: 'That ground is needed for the fires.' },
];
const HUNG_Y = 1.32;
/** Higher than this, a thing hangs on the wall and does not lie on the ground (m). */
const HANGS_Y = 0.8;
const PLACE_AHEAD_M = 1.35;

export interface SitesPorts {
  world: WorkshopWorld;
  supply: Supply;
  /** All sites, begun and done. This module changes the list. */
  sites: Site[];
  nextId(): string;
  sound(what: ActSound): void;
  /** Something about a site is not as it was. `completed`: its last act was just done. */
  changed(site: Site, completed: boolean): void;
  /** Feet of other things that stand about, such as the barrow. */
  others(): readonly FloorBox[];
  /** Another part of the game works at it now, draws it and keeps its floor. */
  handedOver(id: string): boolean;
}

const sizeOf = (build: Build): Footprint | null => (build.stand.at === 'free' ? build.stand.size : null);
/** Nothing is left to do at it: finished, and neither blown, cracked nor loose. */
const whole = (site: Site | undefined): boolean => !!site && next(site).is === 'done';

export function createSites(host: AreaHost, { world, supply, sites, nextId, sound, changed, others, handedOver }: SitesPorts) {
  const { items, input, player } = host;
  const layer = new THREE.Group();
  host.scenes.smithy.add(layer);
  const furniture = new Map<string, Furniture>();
  const fixtures: Fixture[] = [];
  const colliders: FloorBox[] = [];

  /** Parts that are there: whole steps, and one under way once its second act is done. None of what another part of the game draws. */
  const shownSteps = (site: Site): number => {
    if (handedOver(site.id)) return 0;
    const last = buildOf(site.build).steps[site.steps.length - 1];
    return last && site.acts < Math.min(2, last.acts.length) ? site.steps.length - 1 : site.steps.length;
  };
  const byBuild = (build: string) => sites.find((site) => site.build === build);
  const done = (build: string): boolean => {
    const site = byBuild(build);
    return !!site && isBuilt(site);
  };

  /** Builds in fixed places and where they can stand, with the site there if it is begun. */
  const fixedSpots = BUILDS.flatMap((build) => build.stand.at === 'fixed'
    ? build.stand.spots.map((at, i) => ({ build, at, id: (build.stand as { spots: readonly unknown[] }).spots.length > 1 ? `${build.id}${i + 1}` : build.id })) : []);

  /** Finished, and no longer where it was built. */
  const rolledOff = (site: Site) => !!buildOf(site.build).rolls && isBuilt(site);
  /** Drawn as a piece of its own: furniture, and the barrow until it is finished and rolls. */
  const isLoose = (site: Site) => sizeOf(buildOf(site.build)) !== null || (!!buildOf(site.build).rolls && !isBuilt(site));
  const show = () => {
    for (const { build, id } of fixedSpots) {
      const site = sites.find((one) => one.id === id);
      const steps = site ? shownSteps(site) : 0;
      build.steps.forEach((_, i) => world.show(`${id}:${i}`, build.id === 'clearHearth' ? i >= steps : i < steps));
    }
    // Where the finished room has the thing itself, that takes the place of what was built.
    const steps = (build: string) => stepsDone(byBuild(build) ?? newSite('', build, { x: 0, y: 0, z: 0, yaw: 0 }));
    world.show('ruin:bench', steps('workbench') === 0);
    world.show('ruin:wheel', steps('grindstone') === 0);
    world.showInRoom('bench', done('workbench'));
    if (done('workbench')) for (const i of [0, 1]) world.show(`workbench:${i}`, false);
    world.showInRoom('grindstone', done('grindstone'));
    if (done('grindstone')) world.show('grindstone:0', false);
    world.showInRoom('door', steps('door') > 0);
    world.showInRoom('oil', done('oilPot'));
    world.showInRoom('plate', done('temperPlate'));
    // The furnace is worked with bellows that move.
    world.show('bellows', !handedOver('bloomery'));
    for (const site of sites) {
      if (!isLoose(site)) continue;
      let piece = furniture.get(site.id);
      if (!piece) {
        piece = world.furniture(site.build);
        piece.group.position.set(site.at.x, site.at.y, site.at.z);
        piece.group.rotation.y = site.at.yaw;
        layer.add(piece.group);
        furniture.set(site.id, piece);
      }
      piece.show(shownSteps(site));
    }
    for (const [id, piece] of furniture) if (!sites.some((site) => site.id === id && isLoose(site))) {
      piece.dispose();
      furniture.delete(id);
    }
  };

  /** The ground a site covers, once something stands there. */
  const footprint = (site: Site): FloorBox | null => {
    if (handedOver(site.id)) return null;
    const size = sizeOf(buildOf(site.build)), r = UNIT_R[site.build];
    return size ? (size.on === 'hung' ? null : covers(size, site.at)) : r ? around(site.at, r) : null;
  };
  /** Whoever is inside something solid may walk out of it any way they like, also out of the world. */
  const standsIn = (site: Site): boolean => {
    const box = footprint(site);
    return !!box && overlap(around(player, PLAYER.radius), box);
  };

  // ---- the strokes
  const wants = (site: Site) => lacking(takesOf(next(site)), supply.near({ place: 'smithy', ...site.at }));
  const here = () => items.all().flatMap((item) => (item.where.at === 'floor' && item.where.place === 'smithy' ? [{ item, pose: item.where.pose }] : []));
  /** What lies about on the ground. It could not be got out from under a build. */
  const lying = () => here().flatMap(({ item, pose }) => (pose.y < HANGS_Y ? [around(pose, item.kind === 'heap' ? 0.25 : 0.1)] : []));
  /** The old smith's tools on their nails, which hang down along the front wall. */
  const onNails = () => here().flatMap(({ item, pose }) => {
    const downM = item.kind === 'thing' && THINGS[item.thing]?.size === 'long' ? 1.1 : 0.25;
    return pose.y < HANGS_Y ? [] : [{ ...around(pose, 0.12), minY: pose.y - downM, maxY: pose.y + 0.08 }];
  });
  const covered = ({ build, at }: Site): boolean => {
    const r = UNIT_R[build];
    return !!r && lying().some((box) => overlap(box, around(at, r)));
  };
  const work = (id: string): Activity => {
    const site = () => sites.find((one) => one.id === id)!;
    return strokes(host, {
      id: 'build',
      act() {
        const what = next(site());
        return what.is === 'done' ? 'done' : what.act;
      },
      land() {
        const was = site(), what = next(was), takes = takesOf(what), near = supply.near({ place: 'smithy', ...was.at });
        const missing = lacking(takes, near);
        if (missing) {
          host.say(`${needWords(missing)[0]!.toUpperCase()}${needWords(missing).slice(1)}: not within reach.`);
          return false;
        }
        // Marked out, it could be walked into. Nobody is walled in.
        if (was.steps.length === 0 && standsIn(was)) {
          host.say('You are standing in its place.');
          return false;
        }
        const now = act(was, supply.take(gather(takes, near)!));
        sites[sites.indexOf(was)] = now;
        const build = buildOf(now.build);
        sound(what.is === 'repair' ? (what.mortar ? 'mortar' : 'clay') : what.is === 'tighten' || what.is === 'done' ? 'mallet' : what.step.sound);
        const completed = !isBuilt(was) && isBuilt(now);
        refresh();
        changed(now, completed);
        const binder = build.steps[now.steps.length - 1]?.binder;
        const stepOver = stepsDone(now) > stepsDone(was) || what.is === 'repair';
        if (stepOver && binder && (completed || what.is === 'repair' || build.unit === undefined)) {
          host.say(binder === 'mortar' ? 'The mortar wants a night. A full fire would blow the joints.'
            : HEARTH_BUILDS.has(build.id) ? 'The clay wants a night, or a small fire. A full one would crack it.' : 'The clay wants a night.', 'wet', 60);
        } else if (completed) host.say(build.done ?? `${build.name}: done.`);
        return next(now).is !== 'done' && !(stepOver && wants(now));
      },
    });
  };
  /** Where it comes from, if there is none of it to be fetched. */
  const nowhere = (need: Need): string | null => (have(need, items.all().filter((item) => item.where.at !== 'away')) > 0 ? null : whence(need));
  const raw = (missing: Need, at: Site['at']) => notYet(missing, supply.near({ place: 'smithy', ...at }), host.clock.atH);
  const beginAt = (build: Build, at: Site['at'], id: string) => {
    if (host.forge.live()?.location === 'held') return host.say('Put the bar down first.');
    if (!sites.some((one) => one.id === id)) {
      const fresh = newSite(id, build.id, at);
      if (covered(fresh)) return host.say(`${build.name}: something lies in its place.`);
      const missing = wants(fresh), why = missing && raw(missing, at);
      const more = missing && (why ? `${why[0]!.toUpperCase()}${why.slice(1)}.` : nowhere(missing));
      if (missing) return host.say(`${build.name}: ${needWords(missing)} must lie within reach.${more ? ` ${more}` : ''}`);
      sites.push(fresh);
      refresh();
    }
    host.begin(work(id));
  };

  /** What `E` does at a build, or what it wants. */
  const promptAt = (build: Build, site: Site | undefined, at: Site['at'], id: string): string | null => {
    if (host.forge.live()?.location === 'held') return null;
    const now = site ?? newSite(id, build.id, at), what = next(now);
    if (what.is === 'done' || rolledOff(now)) return null;
    if (!site && covered(now)) return `${build.name}   ·   something lies in its place`;
    const missing = wants(now);
    if (missing && ON_THE_HEARTH.has(build.id)) return null;
    if (missing) {
      const words = needWords(missing, wanted(missing).amount - have(missing, supply.near({ place: 'smithy', ...at })));
      return [build.name, `bring ${words}`, raw(missing, at)].filter(Boolean).join('   ·   ');
    }
    return `E — ${build.name.toLowerCase()}: ${what.act}`;
  };
  /** What stands on another build waits until nothing is left to do on that one: both are reached at the same place. */
  const open = (build: Build) => !build.on || whole(byBuild(build.on));
  const siteFixture = (build: Build, at: Site['at'], id: string, object: THREE.Object3D): Fixture => ({
    id: `site:${id}`, place: 'smithy', object,
    prompt: () => (open(build) ? promptAt(build, sites.find((one) => one.id === id), at, id) : null),
    use: () => beginAt(build, at, id),
  });
  /** The marked ground itself until something stands on it, so that what lies there can be picked up. */
  const boxOfSpot = (build: Build, at: Site['at'], begun: boolean): THREE.Box3 => {
    const place = PLACES[PLACE_OF[build.id] ?? build.id];
    if (place) return box3(place);
    const r = UNIT_R[build.id] ?? 0.5;
    return box3([at.x - r, 0, at.z - r, at.x + r, !begun ? 0.02 : build.id === 'bloomery' ? 1.2 : 0.55, at.z + r]);
  };
  const always = fixedSpots.map(({ build, at, id }) => {
    const object = unseenBox(boxOfSpot(build, at, false));
    layer.add(object);
    return siteFixture(build, at, id, object);
  });
  /** The reticle's box round each piece of furniture. */
  const boxes = new Map<string, THREE.Mesh>();
  const boxOfFurniture = (size: Footprint, at: Site['at']): THREE.Box3 => {
    const { minX, maxX, minZ, maxZ } = covers(size, at);
    return box3([minX, at.y - (size.on === 'hung' ? 0.2 : 0), minZ, maxX, at.y + size.heightM, maxZ]);
  };

  const boxed = (id: string, size: Footprint, at: Site['at']): THREE.Mesh => {
    let mesh = boxes.get(id);
    if (!mesh) {
      mesh = unseenBox(boxOfFurniture(size, at));
      layer.add(mesh);
      boxes.set(id, mesh);
    }
    return mesh;
  };

  // ---- taking down
  const canFall = (site: Site) => sizeOf(buildOf(site.build)) !== null;
  const takeDown = (id: string) => {
    const site = sites.find((one) => one.id === id);
    if (!site || !canFall(site)) return;
    const back = takenDown(site);
    sites.splice(sites.indexOf(site), 1);
    const { x, z, yaw } = player;
    supply.layDown(back as NewItem[], { x: x - Math.sin(yaw) * 0.6, z: z - Math.cos(yaw) * 0.6, yaw: site.at.yaw }, 'build');
    sound('wood');
    refresh();
    changed(site, false);
  };

  /** Drives the pegs of something finished home, wherever it stands by now. Null: its joints are tight. */
  const mend = (id: string): (() => void) | null => {
    const site = sites.find((one) => one.id === id);
    return site && isBuilt(site) && next(site).is === 'tighten' ? () => void host.begin(work(id)) : null;
  };

  // ---- putting furniture somewhere
  const standing = () => sites.flatMap((site) => footprint(site) ?? []);
  /**
   * Somebody with a load goes through where a body has a hand's breadth to spare. What is only marked out counts as standing
   * too, or two of them could close the door between them.
   */
  const waysInRoom = (): Ways => {
    const walk = host.walk(), there = standing();
    return waysThrough(ROOM_BOUNDS, (x, z) => !there.some((box) => overlap(around({ x, z }, WAY_M / 2), box))
      && [[0, 0], [0.1, 0], [-0.1, 0], [0, 0.1], [0, -0.1]].every(([dx, dz]) => !walk.blocked(x + dx!, z + dz!, 0, 1.7)), STANDS);
  };
  const surroundings = (ways: Ways | null): Surroundings => {
    const hung = sites.filter((site) => sizeOf(buildOf(site.build))?.on === 'hung');
    const walk = host.walk(), known = [...(ways ? [...COLLIDERS, ...STANDING] : YARD_THINGS), ...standing(), ...others()];
    return {
      bounds: ways ? ROOM_BOUNDS : SITE.yard,
      obstacles: [...known, ...lying()],
      // The floor does not say who has something there: what is in the way and none of ours is another area's.
      taken: (x, z) => walk.blocked(x, z, 0, 1.7) && !known.some((box) => overlap(around({ x, z }, PLAYER.radius), box)),
      ways,
      keepFree: ways ? [] : YARD_WAYS,
      onWalls: [...ON_WALLS, ...onNails(), ...hung.map((site) => ({ ...covers(sizeOf(buildOf(site.build))!, site.at), minY: site.at.y, maxY: site.at.y + sizeOf(buildOf(site.build))!.heightM }))],
      player,
    };
  };
  const inRoom = () => player.z < ROOM.maxZ + 0.2;
  const spotAhead = (size: Footprint, turned: number): Spot => {
    const step = 0.05, round = (v: number) => Math.round(v / step) * step;
    const x = player.x - Math.sin(player.yaw) * PLACE_AHEAD_M, z = player.z - Math.cos(player.yaw) * PLACE_AHEAD_M;
    if (size.on === 'floor') return { x: round(x), y: 0, z: round(z), yaw: (turned * Math.PI) / 2 };
    const at = toWall(size, round(x), round(z), ROOM_BOUNDS);
    return { ...at, y: size.on === 'hung' ? HUNG_Y : 0 };
  };
  const placing = (build: Build, size: Footprint): Activity => {
    const ghost = world.ghost(build.id), notches = createNotchCounter();
    /** Nothing in the room moves while the piece is carried. Asked when it first comes in: it may be picked in the yard. */
    let ways: Ways | null = null;
    let turned = Math.round(player.yaw / (Math.PI / 2)), spot: Spot | null = null, why: string | null = null, key = '';
    const look = () => {
      const next = spotAhead(size, turned), room = inRoom();
      const k = [next.x, next.z, next.yaw, room, Math.round(player.x * 5), Math.round(player.z * 5)].join();
      if (k === key) return;
      key = k;
      spot = next;
      why = !room && !size.yard ? 'That belongs under a roof, against a wall.' : whyNot(size, spot, surroundings(room ? ways ??= waysInRoom() : null));
    };
    return {
      id: 'place', view: null, rooted: () => false,
      begin: () => void layer.add(ghost.group),
      end: () => ghost.dispose(),
      release() {},
      step() {
        turned += notches.take(input.wheelDelta());
        look();
        if (input.rightPressed()) return host.end();
        if (!input.pressed('KeyE')) return;
        if (why || !spot) return host.say(why ?? 'It does not fit there.');
        const id = nextId(), at = { ...spot }, fresh = newSite(id, build.id, at);
        host.end();
        const missing = wants(fresh);
        // It is chalked out there, and waits for what it is made of.
        sites.push(fresh);
        refresh();
        changed(fresh, false);
        const from = missing && nowhere(missing);
        if (missing) host.say(`Marked out. It wants ${needWords(missing)} within reach.${from ? ` ${from}` : ''}`);
        else host.begin(work(id));
      },
      pose() {
        look();
        if (!spot) return;
        ghost.group.position.set(spot.x, spot.y, spot.z);
        ghost.group.rotation.y = spot.yaw;
      },
      hud: () => ({
        prompt: `${build.name}   ·   ${why ?? 'E — set it here'}${size.on === 'floor' ? '   ·   Wheel — turn it' : ''}   ·   Right mouse — leave it`,
        reticle: why ? 'idle' : 'active', charge01: null,
      }),
    };
  };

  const plans = (): Plan[] => BUILDS.map((build) => {
    const mine = sites.filter((site) => site.build === build.id), begun = mine.find((site) => !whole(site));
    // Of furniture and clamps there can always be another.
    const again = build.stand.at === 'free' || build.stand.spots.length > 1, done = mine.length > 0 && !begun;
    const all = items.all().filter((item) => item.where.at !== 'away');
    return {
      id: build.id, name: build.name, state: begun ? 'begun' : done && !again ? 'done' : 'open',
      needs: done && !again ? [] : stillNeeds(build, (build.stand.at === 'fixed' && begun) || null)
        .map((need) => {
          const from = nowhere(need);
          return { what: needName(need), unit: wanted(need).unit, want: wanted(need).amount, have: Math.round(have(need, all) * 10) / 10, ...(from ? { whence: from } : {}) };
        }),
    };
  });
  const startPlan = (id: string) => {
    const build = BUILDS.find((one) => one.id === id);
    if (!build) return;
    const size = sizeOf(build);
    if (size) {
      if (host.place() !== 'smithy') return host.say('Go back to the smithy for that.');
      host.begin(placing(build, size));
      return;
    }
    if (!open(build)) return host.say(`First: ${buildOf(build.on!).name.toLowerCase()}.`);
    const siteAt = (spot: { id: string }) => sites.find((site) => site.id === spot.id);
    const spot = fixedSpots.find((one) => one.build === build && !whole(siteAt(one)));
    if (!spot) return host.say(`${build.name}: that is done.`);
    const begun = siteAt(spot), inYard = spot.at.z > ROOM.maxZ + ROOM.wallT;
    if (begun && rolledOff(begun)) return host.say(`${build.name}: its joints are loose. Drive the pegs home where it stands.`);
    staked = inYard ? spot.id : null;
    mark();
    if (host.place() === 'smithy' && Math.hypot(spot.at.x - player.x, spot.at.z - player.z) < 3) beginAt(build, spot.at, spot.id);
    else host.say(`${build.name}: its place is ${inYard ? 'staked out in the yard' : 'in the smithy'}. Look at it there.`);
  };
  /** The place in the yard of the plan chosen last. Nothing else would show where that is before something stands there. */
  let staked: string | null = null;
  const mark = () => {
    // A site begun and left again has nothing to show yet, and its stakes stay.
    const spot = fixedSpots.find(({ id }) => id === staked && !sites.some((site) => site.id === id && (handedOver(id) || shownSteps(site) > 0)));
    if (!spot) return world.stake(null);
    const { min, max } = boxOfSpot(spot.build, spot.at, false);
    world.stake({ minX: min.x, maxX: max.x, minZ: min.z, maxZ: max.z });
  };

  /** After any change to the list. */
  function refresh() {
    show();
    mark();
    fixtures.length = colliders.length = 0;
    fixtures.push(...always);
    fixedSpots.forEach(({ build, at, id }, i) => fitBox(always[i]!.object as THREE.Mesh, boxOfSpot(build, at, sites.some((one) => one.id === id))));
    for (const [id, mesh] of boxes) if (!sites.some((site) => site.id === id)) {
      mesh.removeFromParent();
      boxes.delete(id);
    }
    for (const site of sites) {
      const build = buildOf(site.build), size = sizeOf(build);
      if (size) {
        const spot = siteFixture(build, site.at, site.id, boxed(site.id, size, site.at));
        // Marked out in the wrong place, or no longer wanted.
        fixtures.push(isBuilt(site) ? spot : {
          ...spot,
          prompt: () => (input.held('ShiftLeft') || input.held('ShiftRight') ? `E — take the ${build.name.toLowerCase()} down` : spot.prompt()),
          use: () => (input.held('ShiftLeft') || input.held('ShiftRight') ? takeDown(site.id) : spot.use()),
        });
      }
      // Only marked out, there is nothing yet to walk into.
      const ground = site.steps.length > 0 ? footprint(site) : null;
      if (ground) colliders.push(ground);
    }
  }
  refresh();

  return { fixtures, colliders, plans, startPlan, mend, takeDown: (id: string) => (sites.some((site) => site.id === id && canFall(site)) ? () => takeDown(id) : null), refresh };
}
