/** The smelting core (docs/07 §6): what goes on by itself at the clamp, the pit, the furnace and the steeling box. */
import type { SavedPart } from '../contracts/journey';
import { closeClamp, newClamp, openClamp, tickClamp } from './clamp';
import { loadPit, newPit, pitOut, roastStopped, takesLoad, tickPit } from './roast';
import { breakOpen, charge, mendShaft, newShaft, stepShaft, tapShaft, tickShaft } from './shaft';
import { BOX, newBox, tickBox } from './steeling';
import { AMBIENT_K, SMELT, type SmeltCommand, type SmeltCore, type SmeltEvent, type SmeltState } from './types';

const VERSION = 1;
const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
/** Every number, list and name that `like` has is there in `x`, and of the same kind. */
const alike = (x: unknown, like: object): boolean => isObj(x) && Object.entries(like).every(([key, value]) =>
  value === null || (Array.isArray(value) ? Array.isArray(x[key]) : isObj(value) ? alike(x[key], value) : typeof x[key] === typeof value && !Number.isNaN(x[key])));

/** The state as it was saved. Throws when it is not one of ours. */
export function readSmelt({ version, data }: SavedPart): SmeltState {
  const kinds = [['clamps', newClamp()], ['pits', newPit()], ['shafts', newShaft()], ['boxes', newBox()]] as const;
  const fits = version === VERSION && isObj(data) && typeof data.owed === 'number' && typeof data.smelts === 'number'
    && kinds.every(([key, like]) => isObj(data[key]) && Object.values(data[key]).every((one) => alike(one, like)));
  if (!fits) throw new Error('The saved furnaces have the wrong form');
  return data as unknown as SmeltState;
}
export const saveSmelt = (state: SmeltState): SavedPart => ({ version: VERSION, data: state });

export function createSmeltCore(saved?: SmeltState): SmeltCore {
  const state: SmeltState = saved ? structuredClone(saved) : { owed: 0, smelts: 0, clamps: {}, pits: {}, shafts: {}, boxes: {} };
  let handled = 0;
  let events: SmeltEvent[] = [];

  const clamp = (unit: string) => (state.clamps[unit] ??= newClamp());
  const pit = (unit: string) => (state.pits[unit] ??= newPit());
  const shaft = (unit: string) => (state.shafts[unit] ??= newShaft());
  const box = (unit: string) => (state.boxes[unit] ??= newBox());

  const advance = (hours: number, resting: boolean) => {
    state.owed += Math.max(0, hours) * SMELT.ticksPerHour;
    // What rounding leaves out of a whole tick is not lost: it is owed.
    const ticks = Math.floor(state.owed + 1e-6);
    state.owed -= ticks;
    for (let i = 0; i < ticks; i++) {
      Object.values(state.clamps).forEach(tickClamp);
      Object.values(state.pits).forEach(tickPit);
      Object.values(state.boxes).forEach(tickBox);
      if (resting) Object.values(state.shafts).forEach(tickShaft);
    }
  };

  const obey = (command: SmeltCommand) => {
    if (command.type === 'advance') return advance(command.hours, command.resting);
    const { unit } = command;
    switch (command.type) {
      case 'lightClamp':
        clamp(unit).phase = 'burning';
        break;
      case 'patchClamp': {
        const crack = clamp(unit).cracks[command.crack];
        if (crack) crack.open = false;
        break;
      }
      case 'closeVents':
        closeClamp(clamp(unit));
        break;
      case 'openClamp':
        events.push({ type: 'clampOpened', unit, ...openClamp(clamp(unit)) });
        delete state.clamps[unit];
        break;
      case 'loadPit': {
        const { stuff, massKg, ore, dryInH } = command;
        const load = { stuff, massKg, ...(ore ? { ore } : {}), ...(dryInH ? { dryInH } : {}) };
        if (takesLoad(pit(unit))) loadPit(pit(unit), load);
        // Refused, it lies beside the pit as if it had been taken off again.
        else events.push({ type: 'pitEmptied', unit, out: [load], roasted: null, burst: false });
        break;
      }
      case 'feedPit':
        pit(unit).woodKg += command.massKg;
        pit(unit).woodLaidKg += command.massKg;
        break;
      case 'lightPit':
        pit(unit).lit = true;
        break;
      case 'emptyPit': {
        const was = pit(unit);
        const wood = was.woodKg > 0.5 ? [{ stuff: 'cordwood', massKg: was.woodKg }] : [];
        const touched = was.load?.ore && was.roast01 > was.load.ore.roasted01;
        events.push({
          type: 'pitEmptied', unit, out: [...pitOut(was), ...wood], burst: was.burst01 > 0,
          roasted: touched || was.fused01 > 0 ? { stuff: was.load!.stuff, stopped: roastStopped(was) } : null,
        });
        state.pits[unit] = { ...newPit(), tempK: was.tempK };
        break;
      }
      case 'charge':
        charge(shaft(unit), command.stuff, command.massKg, command.ore);
        break;
      case 'lightShaft':
        shaft(unit).lit = true;
        break;
      case 'blow':
        shaft(unit).blow01 = Math.max(0, command.flow01);
        break;
      case 'tap':
        events.push({ type: 'tapped', unit, ...tapShaft(shaft(unit)) });
        break;
      case 'breakOpen': {
        const out = breakOpen(shaft(unit));
        if (out.ore) state.smelts++;
        events.push({ type: 'brokenOpen', unit, smelt: state.smelts, ...out });
        break;
      }
      case 'mendShaft':
        mendShaft(shaft(unit));
        break;
      case 'loadBox':
        box(unit).bars.push({ ...command.bar, burn01: 0 });
        break;
      case 'fuelBox':
        box(unit).coalKg += command.massKg;
        break;
      case 'sealBox':
        box(unit).seams = Math.min(BOX.seams, box(unit).seams + 1);
        break;
      case 'lightBox':
        Object.assign(box(unit), { lit: true, chimneyM: command.chimneyM });
        break;
      case 'openBox': {
        const { bars, seams, hottestK, coalKg } = box(unit);
        events.push({ type: 'boxOpened', unit, bars, sealed: seams === BOX.seams, hottestK, charcoalKg: coalKg });
        state.boxes[unit] = newBox();
        break;
      }
    }
  };

  return {
    handle(command) {
      handled++;
      obey(command);
    },
    step() {
      let alive = false;
      for (const [unit, one] of Object.entries(state.shafts)) {
        if (!one.lit && one.tempK[0]! < AMBIENT_K + 1) continue;
        alive = true;
        stepShaft(one, () => void events.push({ type: 'shaftCracked', unit }));
      }
      return alive;
    },
    events() {
      const heard = events;
      events = [];
      return heard;
    },
    snapshot: () => ({ handled, state: structuredClone(state) }),
  };
}
