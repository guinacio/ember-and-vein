/** Roam controller: keyboard and mouse into walking intents, the smithy's colliders, and targeting. */
import { burnPointK, TEMP_K } from '../../contracts/constants';
import type { WalkSpace } from '../../contracts/place';
import type { HeatReadout } from '../../contracts/presentation';
import type { StationEffect } from '../../contracts/station';
import type { SimSnapshot } from '../../contracts/sim';
import type { PieceLocation } from '../../contracts/workpiece';
import type { SmithyWorld } from '../../contracts/world';
import type { PlayerPose } from '../../game/stations/roam';
import { canSwapStock, freeEndPull, leansTo, STEEL_NAMES, stepRoam } from '../../game/stations/roam';
import {
  buryInHearth, DIP_MIN_M, dipLiftM, dipUnderM, flatLayM, fullDipM, hearthDrawFor, hearthRigDrawM, lengthInFireM, maxHearthDrawM,
  slideInDip, slideInHearth, toggleDip, type DipMedium,
} from '../../game/hands';
import { alongLength, drawRemark, FORGING_HEAT_K, hearthHints, heatLabel, type HearthHold } from '../../game/heat';
import { HANDS_BEAR_K } from '../../game/items/cooling';
import { SEP } from '../../game/lessons';
import {
  bathHints, dipRemark, HARDENS_FROM_C, liftRemark, newQuenchWatch, quenchEntry, quenchHeatTail, quenchNow, stationSpan, stepQuench, tooCoolToHarden,
  type QuenchEntry, type QuenchedStations, type QuenchWatch, type StationSpan, type SteelPoints,
} from '../../game/quench';
import { placementFor, promptFor, QUENCHES } from '../../game/session';
import {
  plateLiftRemark, plateReading, plateTail, SCALED_BELOW01, type PlateReading,
} from '../../game/temper';
import { forge } from '../../forge';
import { criticalK, settledHRC } from '../../sim/phases';
import { METALLURGY, OIL, WATER } from '../../sim/tuning';
import { REST_GOES_IN_REMARK } from '../../game/runBack';
import type { createBilletRig } from '../billetRig';
import type { createTargeting } from '../targeting';
import { carbonOf } from '../workpiece';
import type { Hands } from './hands';
import type { RunBack } from './runBack';
import type { StationController, StationFrame } from './station';

/** The steel's critical points, as the quench watch reads them. */
export function steelPoints(carbonPct: number): SteelPoints {
  const { ac1, ms } = criticalK(carbonPct);
  return { ac1K: ac1, msK: ms, noseK: METALLURGY.noseK };
}

/**
 * Round 3b: the stations as the quench watch and the result line read them, with the hardness each will settle at
 * cooled on to where the piece is: the bath's heat in the tub or the oil, the air's elsewhere. One reader for both, so
 * the result line's number is the verdict's.
 */
export function quenchedStations(snapshot: SimSnapshot, carbonPct: number, location: PieceLocation): QuenchedStations {
  const toK = location === 'tub' ? WATER.bathK : location === 'oil' ? OIL.bathK : TEMP_K.ambient;
  const settled = new Float32Array(snapshot.surfaceK.length);
  for (let i = 0; i < settled.length; i++) settled[i] = settledHRC(snapshot.phases, i, carbonPct, toK);
  return { ...snapshot.phases, surfaceK: snapshot.surfaceK, hardnessHRC: snapshot.hardnessHRC, settledHRC: settled };
}

/**
 * Round 3b: a watch carried in hand goes on only while it has work left (its verdict, or the finish that comes with
 * it) and only in hand or on the rack: the fire, the plate or work at another station ends it.
 */
const WATCHED_OUT_OF_BATH: readonly PieceLocation[] = ['held', 'rack'];

/**
 * Round 3b: back in the bath before its watch is done, the watch goes on, now over the stations under it this time (G or
 * a slid bite can put others there). A station newly under it that went in late counts as late: it did cool below
 * critical heat before it went in. One already under it the first time keeps what the first entry found.
 */
const mergeEntries = (was: QuenchEntry, now: QuenchEntry): QuenchEntry => ({
  hardening: was.hardening || now.hardening,
  late: was.late.map((l, i) => l | now.late[i]!),
  thickEnd: was.thickEnd || now.thickEnd,
  ...(was.hotEnough === undefined ? {} : { hotEnough: was.hotEnough || !!now.hotEnough }),
  wentInK: Math.max(was.wentInK, now.wentInK),
});

/** Wheel toward you (down) draws the bar back out of the coals; away from you (up) pushes it deeper. */
const HEARTH_M_PER_NOTCH = 0.01;
/** The bellows have rested this long (s of play), and a bar that is not hot enough waits for nothing. */
const RESTED_S = 3;
/** docs/18 Q1: the same at the tub and the oil pot: down lifts the tip, up dips it deeper. */
const DIP_M_PER_NOTCH = 0.01;

export interface RoamDeps {
  world: SmithyWorld;
  /** The player's pose, shared with the camera, saves and dev tooling. Roam is the only station that moves it. */
  player: PlayerPose;
  billet: Pick<ReturnType<typeof createBilletRig>, 'place'>;
  hands: Hands;
  findTarget: ReturnType<typeof createTargeting>;
  /** docs/18 Q1: how the piece went into the bath it is in (`WorkpieceStore.plunge`). Flat (Shift+E) it goes in whole. */
  plunge(): 'edge' | 'flat';
  /** docs/18 Q2: where a loaded save left the piece; omitted for a fresh game. */
  restoredAt?: PieceLocation;
  /** Base game: what a Journey changes. Absent in Free forge. */
  journey?: {
    walk: WalkSpace;
    /** The player may look round but not walk. */
    rooted(): boolean;
    /** The hands hold something that is not the bar: they can neither use a station nor pump. */
    handsFull(): boolean;
    /** The colours of an end hardened alone, read here and in the close view (I). */
    back: RunBack;
  };
}

export function createRoam({ world, player, billet, hands, findTarget, plunge, restoredAt, journey }: RoamDeps): StationController {
  let pumping = false, restedS = 0;
  /**
   * F3: the smith leans over the plate. Looking at it starts the lean, and from then on it goes by the smith alone: the
   * reticle is cast from the eye the lean moves, so a lean that needed the plate under it let go halfway and began again.
   */
  let leaning = false;
  /**
   * docs/18 Q2: the bath a loaded save left the piece in, until the first active frame with a snapshot. A watch opened
   * on that frame reads a quench part way through, not the piece going in (`quenchEntry`'s `restored`).
   */
  let restoredIn: PieceLocation | null = restoredAt && QUENCHES.includes(restoredAt) ? restoredAt : null;
  /**
   * Q1: the quench the piece is in, or was lifted from before its watch was done (round 3): the bath it is in (null
   * out of it, round 3b), the stations under it and whether that is only the tip (both as they were last under it, out
   * of it), what it was like going in and what has been said. `generation` is the bar's: new stock ends it.
   */
  let quench: { at: PieceLocation | null; span: StationSpan; tipOnly: boolean; generation: number; watch: QuenchWatch } | null = null;

  const back = journey?.back;

  /** The temper plate under the piece this frame, or undefined away from the plate or before a snapshot. */
  const plateOf = (frame: StationFrame): PlateReading | undefined => frame.location === 'plate' && frame.snapshot
    ? plateReading(frame.piece.shape, frame.piece.surface, frame.piece.grip, frame.snapshot.oxide01, frame.snapshot.plateK,
      frame.snapshot.phases.martensite)
    : undefined;
  /** T1: lifted off the plate while still hot, the colours keep running. */
  const liftOffPlate = (frame: StationFrame, plate: PlateReading | undefined): StationEffect[] => {
    if (!plate || !frame.snapshot) return [];
    let hottestK = -Infinity;
    for (const k of frame.snapshot.surfaceK) hottestK = Math.max(hottestK, k);
    const text = plateLiftRemark(plate, hottestK);
    return text ? [{ type: 'remark', text }] : [];
  };
  const shift = (frame: { input: { held(code: string): boolean } }) =>
    frame.input.held('ShiftLeft') || frame.input.held('ShiftRight');
  const lengthOf = (frame: StationFrame) => forge.lengthM(frame.piece.shape);

  const magnetFacts = (frame: StationFrame) => {
    if (!frame.snapshot) return {};
    const { tip01, body01 } = freeEndPull(frame.snapshot.magnetic01, frame.piece.shape.ds, frame.piece.grip);
    const drawnBack = hearthDrawFor(hands.state.hearthDrawM, lengthOf(frame), frame.piece.grip.fromEndM) > 0;
    return { magnetPull01: tip01, magnetBodyPull01: body01, drawnBack };
  };

  /** H1: where the hand can move the bar in the coals. */
  const hold = (frame: StationFrame): HearthHold => {
    const lengthM = lengthOf(frame), bite = frame.piece.grip.fromEndM, draw = hands.state.hearthDrawM;
    return {
      inFireM: lengthInFireM(draw, lengthM, bite),
      canDeeper: hearthDrawFor(draw, lengthM, bite) > 0,
      canDrawBack: draw < maxHearthDrawM(lengthM, bite),
    };
  };

  /** M1: at the hearth the tongs hand pushes the bar deeper or draws it back, a centimetre a notch; H1 says so. */
  const wheelInHearth = (frame: StationFrame): StationEffect[] => {
    const notches = frame.input.wheelDelta();
    if (notches === 0) return [];
    const lengthM = lengthOf(frame), bite = frame.piece.grip.fromEndM, was = hands.state.hearthDrawM;
    const deltaM = notches * HEARTH_M_PER_NOTCH;
    hands.state = slideInHearth(hands.state, deltaM, lengthM, bite);
    const text = drawRemark(deltaM, hands.state.hearthDrawM - was, lengthInFireM(hands.state.hearthDrawM, lengthM, bite),
      maxHearthDrawM(lengthM, bite), bite);
    return text ? [{ type: 'remark', text }] : [];
  };

  /**
   * Q1: the tip-first dip the piece is in, or that the tongs hold it for before the bath under the reticle (round 6 F1:
   * the depth can be set before the bar goes in). Null anywhere else, or laid in flat.
   */
  const dipOf = (frame: StationFrame) => {
    const { location, target } = frame;
    const inBath = location !== 'held';
    const bath = inBath ? location : target;
    if ((inBath && plunge() === 'flat') || (bath !== 'tub' && bath !== 'oil')) return null;
    const medium: DipMedium = bath === 'tub' ? 'water' : 'oil';
    const lengthM = lengthOf(frame), bite = frame.piece.grip.fromEndM;
    const underM = dipUnderM(hands.state.quenchDepthM, medium, lengthM, bite);
    return {
      medium, lengthM, bite, underM, inBath,
      canDeeper: underM < fullDipM(medium, lengthM, bite) - 1e-9,
      canLift: underM > DIP_MIN_M + 1e-9,
    };
  };
  /**
   * Q1: at the tub or the oil pot the wheel sets how deep the tip goes, a centimetre a notch: up deeper, down lifts. Q
   * goes straight to the tip alone, or back to all of it (round 6 F1).
   */
  const setDip = (frame: StationFrame): StationEffect[] => {
    const dip = dipOf(frame);
    if (!dip) return [];
    const { medium, lengthM, bite } = dip;
    let deltaM = -frame.input.wheelDelta() * DIP_M_PER_NOTCH;
    if (frame.input.pressed('KeyQ')) hands.state = toggleDip(hands.state, medium, lengthM, bite);
    else if (deltaM !== 0) hands.state = slideInDip(hands.state, deltaM, medium, lengthM, bite);
    else return [];
    const underM = dipUnderM(hands.state.quenchDepthM, medium, lengthM, bite);
    if (deltaM === 0) deltaM = underM - dip.underM;
    const text = dip.inBath ? dipRemark(deltaM, underM - dip.underM, underM) : null;
    return text ? [{ type: 'remark', text }] : [];
  };
  /** Q1: how far the rig holds the bar up along the bath it is in. */
  const bathLiftM = (frame: StationFrame): number => {
    const { location } = frame;
    if (location !== 'tub' && location !== 'oil') return 0;
    const medium: DipMedium = location === 'tub' ? 'water' : 'oil';
    const lengthM = lengthOf(frame);
    return dipLiftM(dipOf(frame)?.underM ?? flatLayM(medium, lengthM), medium, lengthM, frame.piece.grip.fromEndM);
  };

  /** Q1: the stations under the water or the oil, by the same placement the heat solver gets (with the dip's depth). */
  const spanUnder = (frame: StationFrame, bath = frame.location, how = plunge()) => {
    const { from01, to01 } = placementFor(bath, 0, frame.piece.grip, lengthOf(frame), 0, how, undefined, hands.state.quenchDepthM);
    return stationSpan(frame.piece.shape.ds, from01, to01);
  };
  /** The quench as it would begin now. */
  const entering = ({ piece, snapshot }: StationFrame, span: StationSpan, restored = false): QuenchEntry =>
    quenchEntry({ surfaceK: snapshot!.surfaceK, ...snapshot!.phases }, forge.summarize(piece.shape).area, span, steelPoints(carbonOf(piece)), restored);

  /**
   * Q1: remember the piece as it goes into a quench, then say why it came out hard or soft, and finish a worked piece
   * with the last word (C8). Round 3: lifted out of a hardening quench before its watch is done, it is watched on in
   * hand, cooling in the air, to the same verdict and finish; put back into the bath, the same watch goes on. Round 3b:
   * a done watch is let go, so it never finishes a piece again; the fire, the plate, another station, fresh stock and
   * a reset end it too.
   */
  const watchQuench = (frame: StationFrame): StationEffect[] => {
    const { location, snapshot, piece } = frame;
    const inBath = QUENCHES.includes(location);
    if (!snapshot || (quench && quench.generation !== snapshot.generation)) quench = null;
    // In the bath a done watch stays, saying nothing: a fresh one there would read the austenite still left below Ms
    // as a new hardening quench. Out of it, a done watch is let go.
    const keepOut = (w: QuenchWatch) => !w.done && w.entry.hardening && WATCHED_OUT_OF_BATH.includes(location);
    if (!inBath && quench && !keepOut(quench.watch)) quench = null;
    if (!snapshot || (!inBath && !quench)) return [];
    const steel = steelPoints(carbonOf(piece)), said: StationEffect[] = [];
    if (inBath) {
      // Round 3b: the stations under the bath, every frame: a re-dip after G holds others.
      const span = spanUnder(frame), tipOnly = dipOf(frame)?.canDeeper ?? false;
      if (quench?.at !== location) {
        const entry = entering(frame, span, restoredIn === location);
        // Carried in hand, its watch not done (before its verdict, or before the finish that comes with it): the same
        // quench goes on.
        if (quench && quench.at === null) quench = { ...quench, watch: { ...quench.watch, entry: mergeEntries(quench.watch.entry, entry) } };
        else {
          // In a Journey a bar whose end is hard goes in to stop what runs back into it, or to cool: no quench to judge.
          const cools = restoredIn !== location && !!back?.tempers(frame);
          quench = { at: location, span, tipOnly, generation: snapshot.generation, watch: { ...newQuenchWatch(entry), done: cools } };
          if (cools) said.push(...back!.into(frame, !tipOnly));
        }
      }
      quench = { ...quench, at: location, span, tipOnly };
    } else quench!.at = null;
    const q = quench!;
    const now = { ...quenchNow(quenchedStations(snapshot, carbonOf(piece), location), piece.shape.ds, q.span, q.watch.entry, steel), tipOnly: q.tipOnly };
    let maxSurfaceK = -Infinity;
    for (const k of snapshot.surfaceK) maxSurfaceK = Math.max(maxSurfaceK, k);
    // In a Journey the whole piece is wanted cold, for the hand and for its handle. The point is hard by then, and the end in
    // the tongs goes in after it. After a dip of the tip alone it waits until it has lost its glow: until then its heat can
    // run back, and water would harden it too.
    const hot = !!journey && location === 'tub' && plunge() === 'edge' && maxSurfaceK > HANDS_BEAR_K;
    const end = q.tipOnly && inBath ? back?.read(frame) : null;
    const restGoesIn = hot && (!q.tipOnly || (!!end && !end.glows));
    const out = stepQuench(q.watch, now, {
      maxSurfaceK, status: piece.status, inHand: !inBath, journey: !!journey, restGoesIn, runsBack: !!end?.running && end.glows,
    }, steel);
    q.watch = out.watch;
    said.push(...out.effects);
    if (!q.watch.done || !restGoesIn) return said;
    if (q.tipOnly && said.length === 0) said.push({ type: 'remark', text: REST_GOES_IN_REMARK });
    return [{ type: 'move', to: 'tub', plunge: 'flat' }, ...said];
  };

  /** Round 3: what lifting the piece out of the bath before its verdict means, said on the way out. */
  const liftOut = (frame: StationFrame): StationEffect[] => {
    if (!quench || !frame.snapshot || !QUENCHES.includes(frame.location)) return [];
    const runs = back?.out(frame);
    if (runs) {
      quench = null;
      return runs;
    }
    const text = liftRemark(quench.watch, { ...frame.snapshot.phases, surfaceK: frame.snapshot.surfaceK }, quench.span,
      steelPoints(carbonOf(frame.piece)));
    return text ? [{ type: 'remark', text }] : [];
  };

  /** H1: the bar's heat while it lies in the hearth, from the tongs to the free end, evenly along its length. */
  const hearthHeat = (frame: StationFrame): HeatReadout | null => {
    const { snapshot, piece } = frame;
    if (frame.location !== 'hearth' || !snapshot) return null;
    const fromTang = piece.grip.end === 'tang';
    const strip = alongLength(snapshot.surfaceK, piece.shape.ds, fromTang, new Float32Array(snapshot.surfaceK.length));
    return {
      strip,
      inFire01: Math.min(1, hold(frame).inFireM / lengthOf(frame)),
      label: heatLabel(strip, burnPointK(carbonOf(piece)), fromTang ? 'tip' : 'tang'),
    };
  };

  /** Free forge says it once, at the start (`BELLOWS_NOTE`). Without a blast the coals never bring a bar to forging heat. */
  const wantsAir = ({ snapshot, piece }: StationFrame): boolean => !!journey && !!snapshot && restedS > RESTED_S
    && snapshot.surfaceK.at(piece.grip.end === 'tang' ? -1 : 0)! < FORGING_HEAT_K;

  /** Q1: at the tub and the oil pot, the hottest heat: under the quench once in it, the whole bar before. */
  const quenchTail = (frame: StationFrame): string | null => {
    const { location, target, snapshot, piece } = frame;
    if (!snapshot || (target !== 'tub' && target !== 'oil') || (location !== target && location !== 'held')) return null;
    const { first, last } = location === target ? spanUnder(frame) : { first: 0, last: snapshot.surfaceK.length - 1 };
    const shows = location === 'held' ? back?.tail(frame) : null;
    if (shows) return shows;
    // In a Journey the word comes before the water, not after it. An end that is hard goes in to stop its temper, or to cool.
    const tooCool = !!journey && location === 'held' && carbonOf(piece) >= HARDENS_FROM_C && !back?.tempers(frame)
      && tooCoolToHarden(entering(frame, spanUnder(frame, target, 'edge')), piece.shape.ds);
    return quenchHeatTail(Math.max(...snapshot.surfaceK.subarray(first, last + 1)), tooCool);
  };

  return {
    id: 'roam',
    // Round 3b: back from work at another station (not a look at it with I), a watch carried in hand is over.
    enter(_frame, from) {
      if (from !== 'inspect' && quench?.at === null) quench = null;
    },
    exit() {
      pumping = leaning = false;
    },
    release() {
      pumping = false;
    },
    step(frame) {
      if (!frame.active) {
        pumping = leaning = false;
        return { effects: [], pumping, walkSpeed: 0, camera: { anvilFocus: false, watchHearth: false } };
      }
      const { input } = frame;
      const { dx, dy } = input.look();
      const free = !journey?.handsFull(), walks = journey?.rooted() ? 0 : 1;
      const plate = plateOf(frame);
      const out = stepRoam(
        { player: { ...player }, pumping },
        {
          inspect: input.pressed('KeyI'),
          use: free && input.pressed('KeyE'),
          lookDx: dx,
          lookDy: dy,
          forward: walks * (Number(input.held('KeyW')) - Number(input.held('KeyS'))),
          strafe: walks * (Number(input.held('KeyD')) - Number(input.held('KeyA'))),
          pumpHeld: free && input.leftHeld(),
          pumpPressed: free && input.leftPressed(),
          lookCloser: shift(frame),
          swapStock: input.pressed('KeyQ'),
        },
        {
          dtS: frame.dtS,
          location: frame.location,
          lit: frame.lit,
          target: frame.target,
          colliders: world.colliders,
          walkBounds: world.walkBounds,
          walk: journey?.walk,
          steel: frame.piece.steel,
          worked: frame.piece.status.worked,
          ...magnetFacts(frame),
          temper: plate,
        },
      );
      Object.assign(player, out.state.player);
      const effects = [...out.effects];
      // H1: a bar buried in the coals goes in at full depth, before this frame's placement reads the draw.
      if (effects.some((e) => e.type === 'move' && e.to === 'hearth')) hands.state = buryInHearth(hands.state);
      if (frame.location === 'hearth' && frame.target === 'hearth') effects.push(...wheelInHearth(frame));
      // Q1: a tip-first dip goes as deep as the hand last held one (round 6 F1).
      const goesIn = effects.some((e) => e.type === 'move' && QUENCHES.includes(e.to));
      if (!goesIn && free && (frame.location === 'held' || frame.target === frame.location)) effects.push(...setDip(frame));
      // C9: not on the frame the piece leaves: `frame.location` is still the quench, and "leave it in" would follow it
      // out. Round 3: leaving a quench before its verdict is said instead.
      const move = effects.find((e) => e.type === 'move');
      if (!move) effects.push(...watchQuench(frame), ...(back && frame.location === 'held' ? back.watch(frame) : []));
      else if (move.to === 'held') effects.push(...liftOut(frame), ...liftOffPlate(frame, plate));
      if (frame.snapshot) restoredIn = null;
      pumping = out.state.pumping;
      restedS = pumping ? 0 : restedS + frame.dtS;
      // F3: with the bar on the plate, looking at it leans the smith over it, where the colours can be read.
      const at = world.billetAnchors?.plate.position;
      leaning = !move && frame.location === 'plate' && (leaning || frame.target === 'plate') && !!at && leansTo(player, at.x, at.z);
      return { effects, pumping, walkSpeed: out.walkSpeed, camera: { ...out.camera, overPlate: leaning } };
    },
    pose(frame) {
      const { status, shape, grip } = frame.piece;
      billet.place(frame.location, frame.camera, hands.state.rollRad, status.finished, null, status.decorativeGrip,
        { hearthDrawM: hearthRigDrawM(hands.state.hearthDrawM, forge.lengthM(shape), grip.fromEndM), quenchLiftM: bathLiftM(frame) });
      return findTarget(frame.camera, frame.location);
    },
    hud(frame) {
      const { location, target, active } = frame;
      const { finished } = frame.piece.status;
      const act = active ? promptFor({ location, lit: frame.lit }, target) : null;
      let prompt = act;
      // In the coals the bar is worked where it lies, and there is more to learn than what `E` does.
      const inCoals = active && location === 'hearth' && target === 'hearth';
      if (active && location === 'held') {
        prompt = ['I — inspect', prompt].filter(Boolean).join(SEP);
      } else if (active && finished && location === target && (target === 'rack' || target === 'tub' || target === 'oil')) {
        prompt = 'E — pick up finished piece';
      }
      if (active && canSwapStock({ location, target, worked: frame.piece.status.worked })) {
        const other = frame.piece.steel === 'mild' ? 'highCarbon' : 'mild';
        prompt = `${prompt ?? ''}   ·   Q — ${STEEL_NAMES[other]} instead`;
      }
      // On the plate: the colour of the strip and the plate's heat, once there is a bare strip to show one.
      const plate = active && target === 'plate' ? plateOf(frame) : undefined;
      if (prompt && plate && plate.bright01 >= SCALED_BELOW01) prompt = `${prompt}   ·   ${plateTail(plate)}`;
      // Q1: at the tub and the oil pot, how deep it goes and how hot it is, before the bar goes in as well.
      const atBath = act !== null && (target === 'tub' || target === 'oil');
      const shows = active && location === 'held' && !atBath ? back?.tail(frame) : null;
      if (shows) prompt = [prompt, shows].filter(Boolean).join(SEP);
      const done = finished && location === target;
      return {
        prompt: inCoals ? hearthHints(hold(frame), wantsAir(frame)) : atBath ? bathHints(done ? prompt! : act, done ? null : dipOf(frame), quenchTail(frame)) : prompt,
        reticle: !active ? 'hidden' : target && (prompt || inCoals) ? 'active' : 'idle',
        charge01: null,
        anvil: null,
        heat: active ? hearthHeat(frame) : null,
      };
    },
    // Fresh stock leaves the hand on the bellows lever, as it always has; a quench in progress, or watched in hand, is forgotten.
    reset() {
      quench = null;
      leaning = false;
      back?.reset();
    },
    debugState: () => ({}),
  };
}
