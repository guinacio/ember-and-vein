/**
 * Smelting (track S, docs/04): from ore to bar. What burns by itself is in the smelting core, in a worker of its own;
 * what the hands do is here, and every lump, heap and bar is an item. Which works there are, the workshop says
 * (`Provides.units`); this area draws each from then on, and works it.
 */
import * as THREE from 'three';
import type { SmeltUnit } from '../../contracts/building';
import type { SavedPart } from '../../contracts/journey';
import { STUFF } from '../../contracts/stuff';
import type { FloorBox } from '../../contracts/world';
import { createSmeltSound, type SmeltSound } from '../../audio/smelting';
import { readSmelt, saveSmelt } from '../../smelt';
import { TICK_H, type SmeltEvent } from '../../smelt/types';
import { createYardAir } from '../../world/smelting/air';
import { heapLook } from '../../world/smelting/parts';
import { clampView, furnaceView, pitView, steelBoxView, stoneView, stumpView } from '../../world/smelting/units';
import type { Area, AreaHost, Fixture } from '../areas/area';
import { createBench } from './bench';
import { createSmeltClient, smeltWorker } from './client';
import { boxWork, clampWork, pitWork } from './fires';
import { furnaceWork } from './furnace';
import { stoneWork, washing } from './stone';
import { createLumps, stumpWork } from './stump';
import { stand, type Work, type Yard } from './yard';

const VERSION = 1;
/** Pressed bricks dry for a night (hours). */
const BRICK_DRIES_H = 10;

interface Saved {
  core: SavedPart;
  /** The hour the core has been told of. */
  toldH: number;
  /** When the last brick pressed will be dry. */
  dryH: number;
}
function read({ version, data }: SavedPart): Saved {
  const { core, toldH, dryH } = (data ?? {}) as Partial<Saved>;
  if (version !== VERSION || !core || !Number.isFinite(toldH) || !Number.isFinite(dryH)) throw new Error('The saved smelting has the wrong form');
  return { core, toldH: toldH!, dryH: dryH! };
}

/** A work that is used up leaves nothing behind on the GPU but its shaders, which the next one uses again. */
function clear(group: THREE.Group) {
  group.removeFromParent();
  group.traverse((part) => {
    if (part instanceof THREE.Mesh) part.geometry.dispose();
  });
}

export function createSmelting(host: AreaHost, savedPart?: SavedPart): Area {
  const saved = savedPart && read(savedPart);
  const { clock, items } = host;
  let toldH = saved?.toldH ?? clock.atH;
  let dryH = saved?.dryH ?? 0;

  const works = new Map<string, { unit: SmeltUnit; work: Work; box: FloorBox; leave(): void }>();
  const hear = (event: SmeltEvent) => works.get(event.unit)?.work.heard?.(event);
  const core = createSmeltClient(smeltWorker(), saved && readSmelt(saved.core), hear);
  let sound: SmeltSound | null = null;
  const yard: Yard = {
    host, core, bench: createBench(host), air: createYardAir(host.scenes.smithy),
    sound() {
      const stage = sound ? null : host.audio();
      if (stage) sound = createSmeltSound(stage);
      return sound;
    },
  };
  const lumps = createLumps(host, yard.air.sparks);
  const always: readonly Fixture[] = [lumps.coals, washing(yard)];
  let fixtures = always;
  let colliders: readonly FloorBox[] = [];

  const build = (unit: SmeltUnit): [{ group: THREE.Group; halfM: number }, Work] => {
    switch (unit.kind) {
      case 'clamp': { const view = clampView(); return [view, clampWork(yard, unit, view)]; }
      case 'roastPit': { const view = pitView(); return [view, pitWork(yard, unit, view, () => clock.atH < dryH)]; }
      case 'bloomery': { const view = furnaceView(); return [view, furnaceWork(yard, unit, view)]; }
      case 'steelBox': { const view = steelBoxView(); return [view, boxWork(yard, unit, view)]; }
      case 'stump': { const view = stumpView(); return [view, stumpWork(yard, unit, view, lumps)]; }
      case 'dressingStone': { const view = stoneView(); return [view, stoneWork(yard, unit, view, () => void (dryH = clock.atH + BRICK_DRIES_H))]; }
    }
  };
  let known: readonly SmeltUnit[] | null = null;
  /** The workshop has finished something, or something is used up. */
  const follow = (units: readonly SmeltUnit[]) => {
    if (units === known) return;
    known = units;
    for (const [id, { leave }] of works) if (!units.some((unit) => unit.id === id)) {
      leave();
      works.delete(id);
    }
    for (const unit of units) {
      if (works.has(unit.id)) continue;
      const [view, work] = build(unit);
      works.set(unit.id, { unit, work, box: stand(host, unit, view), leave: () => clear(view.group) });
    }
    fixtures = [...always, ...[...works.values()].flatMap(({ work }) => work.fixtures)];
    colliders = [...works.values()].map(({ box }) => box);
  };
  /** The slow fires live by the day's clock, however it runs. */
  const tell = (hours: number, resting: boolean) => {
    if (hours <= 0) return;
    core.send({ type: 'advance', hours, resting });
    toldH += hours;
  };

  return {
    id: 'smelting',
    fixtures: () => fixtures,
    colliders: () => colliders,
    look(item) {
      if (item.kind === 'bloom') return lumps.look(item);
      return item.kind === 'heap' ? heapLook(item.stuff, item.massKg / (STUFF[item.stuff]?.heapDensity ?? 1500), item.ore?.size01) : null;
    },
    update(frame) {
      follow(host.provides().units);
      core.setAwake(frame.active);
      if (frame.active && clock.atH - toldH >= TICK_H) tell(clock.atH - toldH, false);
      if (frame.active && core.failed()) host.say('Something broke in the fires, and they stand still. Nothing you do now is saved: load the page again to go on from your last save.', 'smelt failed', Infinity);
      for (const { work } of works.values()) work.update(frame);
      lumps.update(frame);
      yard.air.update(frame.active ? frame.dtS : 0, frame.timeS);
    },
    advance(hours) {
      // Asked before the clock moves on.
      tell(clock.atH - toldH, false);
      tell(hours, true);
    },
    save() {
      const state = core.state();
      return state && core.settled() ? { version: VERSION, data: { core: saveSmelt(state), toldH, dryH } satisfies Saved } : null;
    },
    debugState: () => ({
      smelting: {
        ...core.state(), ...Object.assign({}, ...[...works.values()].map(({ work }) => work.debugState?.())), works: [...works.keys()],
        lumps: items.all().flatMap((item) => (item.kind === 'bloom' ? [{ id: item.id, nowK: lumps.nowK(item), solid01: item.solid01, detail: item.detail ?? null }] : [])),
      },
    }),
  };
}
