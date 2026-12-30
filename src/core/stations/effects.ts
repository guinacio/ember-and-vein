/**
 * The one place every `StationEffect` is applied, for stations and global keys alike, and where control moves
 * between stations.
 */
import type { StrikeInput, StrikeResult } from '../../contracts/billet';
import type { SimClient } from '../simClient';
import type { StationEffect, StationId } from '../../contracts/station';
import { forge } from '../../forge';
import type { BreakRemark } from '../../game/breaking';
import { COLD_BLOW_REMARK } from '../../game/guidance';
import { setDownRemark, stationAt, SUPPORT_REMARK_KEYS } from '../../game/stations/anvil';
import type { WorkpieceStore } from '../workpiece';
import { breakAfterStrike, type BreakStep } from './breaks';
import type { History } from './history';
import type { CoreEffect, StationController, StationFrame } from './station';

/** Everything effects reach outside the store and the sim. Fakes in tests. */
export interface EffectPorts {
  store: WorkpieceStore;
  sim: Pick<SimClient, 'send' | 'latest'>;
  /** Seconds of game time, for remark cooldowns. */
  timeS(): number;
  remark(text: string): void;
  /** Flint on steel. */
  flint(): void;
  /** A blow landed: sound, camera shake and sparks. */
  landed(blow: Pick<StrikeInput, 'atM'>, energy01: number, result: Pick<StrikeResult, 'tempAtHitK' | 'cold'>): void;
  /** A different piece is in hand: reset what is not a station (the roll in the tongs). */
  newPiece(): void;
  /** M5: the Real damage setting is on (burnt sections crumble under the hammer). Off when omitted. */
  realDamage?(): boolean;
  /**
   * Strike v2 phase C: a piece fell off the bar. The world drops it as a glowing prop and the audio snaps and
   * clatters. Called before the `remove` that shortens the bar. Nothing when omitted (tests).
   */
  offcut?(offcut: OffcutEffect): void;
  /** Base game: what a Journey remembers of the bar, and keeps of what falls off it. Absent in Free forge. */
  history?: Pick<History, 'did' | 'tore'>;
}

const NO_STRAIN = new Float32Array(0);

export type OffcutEffect = Extract<StationEffect, { type: 'offcut' }>;

export interface Effects {
  /** The controller with the smith's hands. */
  active(): StationController;
  lit(): boolean;
  /** Apply in order, then make the last station change asked for: `exit` on the old, `enter` on the new. */
  apply(effects: readonly CoreEffect[], frame: () => StationFrame): void;
}

export function createEffects(
  ports: EffectPorts,
  stations: Record<StationId, StationController>,
  start: { station: StationId; lit: boolean },
): Effects {
  const { store, sim } = ports;
  /** Per key: until when it is held back, and the words it last said. */
  const cooldowns = new Map<string, { untilS: number; text: string }>();
  let active = stations[start.station];
  let lit = start.lit;
  /**
   * The key of the remark last put on screen; undefined for an unkeyed one or a cleared line. The HUD fades a remark
   * on its own timer, so this may name one already gone: clearing it again is harmless (`Hud.remark('')`).
   */
  let shownKey: string | undefined;
  /**
   * The batch being applied brings advice about what the bar rests on that will be on screen after it (a hung
   * blow's): its remark will be shown, or its key is the one already up. Advice held back by its cooldown does not
   * count, or a stale remark would outlive the blow that landed (review C3).
   */
  let freshSupportAdvice = false;
  /**
   * Strike v2 phase C: what a blow's damage or break says. Said once the whole batch is applied, so a station's own
   * remark later in the same batch (a hung blow's advice) cannot cover it: a break's words are what shows.
   */
  let breakWords: BreakRemark | null = null;

  /** The key said these same words less than its interval ago. A different reason under the key is news (A2). */
  const heldBack = (key: string, text: string): boolean => {
    const last = cooldowns.get(key);
    return !!last && last.untilS > ports.timeS() && last.text === text;
  };

  /** Shows `text`, unless its key said the same words less than `everyS` ago. */
  const remark = (text: string, key?: string, everyS = 20) => {
    if (key !== undefined) {
      if (heldBack(key, text)) return;
      cooldowns.set(key, { untilS: ports.timeS() + everyS, text });
    }
    ports.remark(text);
    shownKey = text ? key : undefined;
  };

  /**
   * Takes the keyed remark on screen down. `forget` also lets its key speak again at once: only for a landed blow,
   * which proves the advice wrong. A move keeps the cooldown, so the same words re-sent in that frame (a rule that
   * still reads where the piece was) stay held back (review C9).
   */
  const clearShown = (forget: boolean) => {
    if (shownKey === undefined) return;
    if (forget) cooldowns.delete(shownKey);
    shownKey = undefined;
    ports.remark('');
  };

  /** The blow parted the bar: the offcut, then the cut, then whatever is measured from the tang. */
  const part = ({ offcut, remove }: NonNullable<BreakStep['cut']>) => {
    applyOne(offcut);
    applyOne(remove);
    ports.history?.did(remove);
    // The tang end fell: what the stations measure from the tang moves with it (review of strike v2 C, item 2).
    if (offcut.end !== 'tang') return;
    const piece = store.piece();
    for (const each of Object.values(stations)) each.tangTrimmed?.(offcut.lengthM, piece);
  };

  /** Returns the station this effect hands control to, if any. */
  const applyOne = (effect: CoreEffect): StationId | null => {
    switch (effect.type) {
      case 'remark':
        remark(effect.text, effect.key, effect.everyS);
        return null;
      case 'enter':
        return effect.station;
      case 'ignite':
        lit = true;
        ports.flint();
        sim.send({ type: 'ignite' });
        return null;
      case 'move':
        store.move(effect.to, effect.plunge);
        // The piece is somewhere else: advice keyed to where it was is moot.
        clearShown(false);
        return null;
      case 'strike': {
        const snapshot = sim.latest();
        if (!snapshot) return null;
        // Where the blow lands, read before it moves the metal.
        const { shape } = store.piece();
        const station = stationAt(shape, effect.blow.atM);
        const lengthM = forge.lengthM(shape);
        const result = store.strike(snapshot, effect.blow);
        // Burnt steel falls apart under the blow; the worker gets the crumbled geometry with the strike.
        if (ports.realDamage?.() && store.crumble(snapshot.burn, result.strain)) {
          remark('It crumbles like wet sand. The steel is burnt.', 'crumble', 15);
        }
        // Strike v2 phase C: the worker adds the forge's damage to the crack, in place of its old law.
        sim.send({
          type: 'strike', strain: result.strain, energyJ: effect.blow.energyJ, geometry: forge.summarize(store.piece().shape),
          crackDelta: result.damage,
        });
        ports.landed(effect.blow, effect.energy01, result);
        if (result.cold) remark(COLD_BLOW_REMARK, 'cold', 8);
        // Playtest S1: the blow bent the bar down onto the anvil, or could not. Said after the clink, so it shows.
        const setDown = setDownRemark(effect.blow, result, station, lengthM);
        if (setDown) remark(setDown.text, setDown.key, setDown.everyS);
        // Phase C: the blow cracked the bar or parted it. A part drops the offcut, then cuts the bar (docs/17 §4.5);
        // its words, or a crack's, go last of all (`breakWords`).
        const broke = breakAfterStrike(store.piece(), snapshot, result, ports.realDamage?.() ?? false, effect.blow.rollRad);
        if (broke.tore) ports.history?.tore(broke.tore.look, broke.tore.tempK);
        if (broke.cut) part(broke.cut);
        if (broke.remark) breakWords = broke.remark;
        // docs/16 A2: a blow that landed proves the advice about what the bar rests on stale. Take it down, unless
        // the blow said something of its own (it is on screen instead) or the same frame brings fresh advice.
        if (effect.blow.energyJ > 0 && !freshSupportAdvice && shownKey !== undefined && SUPPORT_REMARK_KEYS.has(shownKey)) clearShown(true);
        return null;
      }
      case 'toolBlow': {
        const snapshot = sim.latest();
        if (!snapshot) return null;
        if (effect.eyes) store.setEyes(effect.eyes);
        const { result } = effect;
        sim.send({
          type: 'strike', strain: new Float32Array(snapshot.surfaceK.length), energyJ: 0, geometry: forge.summarize(store.piece().shape),
          crackDelta: result.damage,
        });
        ports.landed(effect, effect.energy01, result);
        const broke = breakAfterStrike(store.piece(), snapshot, { ...result, strain: NO_STRAIN, peakStrain: 0 }, ports.realDamage?.() ?? false);
        if (broke.tore) ports.history?.tore(broke.tore.look, broke.tore.tempK);
        if (broke.cut) part(broke.cut);
        if (broke.remark) breakWords = broke.remark;
        return null;
      }
      case 'remove':
        store.remove(effect.shape, effect.source, effect.slots);
        sim.send({ type: 'cut', geometry: forge.summarize(effect.shape), source: effect.source });
        return null;
      case 'status':
        store.setStatus(effect.patch);
        return null;
      case 'guide':
        store.setGuide(effect.guide);
        return null;
      case 'grip':
        store.setGrip(effect.grip);
        return null;
      case 'surface':
        store.setFinish(effect.finish);
        return null;
      case 'friction':
        sim.send({ type: 'friction', heatJ: effect.heatJ });
        return null;
      case 'holes':
        store.setHoles(effect.holes);
        return null;
      case 'eyes':
        store.setEyes(effect.eyes);
        return null;
      case 'offcut':
        ports.offcut?.(effect);
        return null;
      case 'freshStock': {
        store.fresh(effect.steel);
        ports.newPiece();
        const piece = store.piece();
        for (const station of Object.values(stations)) station.reset(piece);
        remark('');
        sim.send({ type: 'reset', geometry: forge.summarize(piece.shape), carbonPct: store.carbonPct() });
        return 'roam';
      }
    }
  };

  return {
    active: () => active,
    lit: () => lit,
    apply(effects, frame) {
      let next: StationId | null = null;
      freshSupportAdvice = effects.some((e) => e.type === 'remark' && e.key !== undefined && SUPPORT_REMARK_KEYS.has(e.key)
        && (e.key === shownKey || !heldBack(e.key, e.text)));
      breakWords = null;
      for (const effect of effects) {
        next = applyOne(effect) ?? next;
        ports.history?.did(effect);
      }
      // Set by `applyOne` as it ran, which narrowing cannot see.
      const words = breakWords as BreakRemark | null;
      if (words) remark(words.text, words.key, words.everyS);
      breakWords = null;
      if (next === null || next === active.id) return;
      const from = active;
      from.exit(frame());
      active = stations[next];
      active.enter(frame(), from.id);
    },
  };
}
