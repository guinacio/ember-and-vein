/**
 * A player at the anvil who does what the advice line says, and nothing cleverer: the real anvil controller, forge and
 * heat core, a real fire, and time that passes for every swing, turn and walk. They aim where the band still shows work,
 * nearest the tip, and go back to the fire when the words tell them to.
 */
import { PerspectiveCamera, Quaternion } from 'three';
import type { Pattern } from '../../src/contracts/billet';
import { BILLET } from '../../src/contracts/constants';
import type { StationId } from '../../src/contracts/station';
import { createAnvil } from '../../src/core/stations/anvil';
import { createEffects } from '../../src/core/stations/effects';
import { createHands } from '../../src/core/stations/hands';
import type { StationController, StationFrame } from '../../src/core/stations/station';
import { createWorkpieceStore } from '../../src/core/workpiece';
import { forge } from '../../src/forge';
import { stationAt } from '../../src/forge/bench';
import { fit } from '../../src/forge/patterns';
import { projectRange } from '../../src/forge/section';
import { AS_NEAR_AS_IT_GETS } from '../../src/game/guidance';
import { placementFor } from '../../src/game/session';
import { AIM_M_PER_PX } from '../../src/game/stations/anvil';
import { SimEngine } from '../../src/sim/simCore';
import { ANVIL_GEOMETRY } from '../../src/world/layout';

const N = BILLET.stations;
const DT = 1 / 30;

export interface Sitting {
  fit: number;
  blows: number;
  heats: number;
  minutes: number;
  /** Blows struck when the fit first reached a share. */
  blowsTo(share: number): number;
  lines: string[];
  store: ReturnType<typeof createWorkpieceStore>;
}

export function followAdvice(pattern: Pattern, opts: { untilFit?: number; maxMinutes?: number; walkS?: number; thinkS?: number; tipK?: number; aimErrorM?: number; seed?: number; journey?: boolean } = {}): Sitting {
  const { untilFit = 1, maxMinutes = 25, walkS = 5, thinkS = 0.5, tipK = 1420, aimErrorM = 0, seed = 1 } = opts;
  const store = createWorkpieceStore();
  store.setGuide(pattern);
  const sim = new SimEngine();
  sim.handle({ type: 'reset', geometry: forge.summarize(store.piece().shape), carbonPct: store.carbonPct() });
  sim.handle({ type: 'ignite' });
  sim.handle({ type: 'airflow', flow01: 0.69 });
  let snapshot = sim.snapshot();
  let timeS = 0, owedS = 0;
  const pass = (s: number) => {
    timeS += s;
    for (owedS += s; owedS >= 0.05; owedS -= 0.05) sim.step();
    snapshot = sim.snapshot();
  };
  const hands = createHands();
  const billet = {
    stationAt: (atM: number) => stationAt(store.piece().shape, atM),
    extent(station: number, rollRad: number, scale = 1) {
      const [low, high] = projectRange(store.piece().shape.section, station, -Math.sin(rollRad), Math.cos(rollRad));
      return { min: low * scale, max: high * scale, lateral: 0 };
    },
    place() {}, previewCut() {}, anvilLiftM: () => 0, probeLowest: () => ({ x: [], y: [], z: [] }),
  };
  const world = { anvil: ANVIL_GEOMETRY, billetAnchors: { anvil: { quaternion: new Quaternion() } } };
  const anvil = createAnvil({ world, billet, hammerRig: { pose() {}, hide() {} }, hands, ...(opts.journey ? { tools: { show() {} } } : {}) } as never);
  const idle = (id: StationId): StationController => ({
    id, enter() {}, exit() {}, release() {}, reset() {}, debugState: () => ({}), pose: () => null,
    step: () => ({ effects: [], pumping: false, walkSpeed: 0, camera: { anvilFocus: false, watchHearth: false } }),
    hud: () => ({ prompt: null, reticle: 'idle', charge01: null, anvil: null }),
  });
  let blows = 0;
  const effects = createEffects({
    store, sim: { send: (c) => sim.handle(c), latest: () => snapshot }, timeS: () => timeS, remark() {}, flint() {},
    landed: () => void blows++, newPiece() {},
  }, { roam: idle('roam'), anvil, inspect: idle('inspect'), vise: idle('vise'), grindstone: idle('grindstone') },
  { station: 'anvil', lit: true });
  const keys = new Set<string>();
  let down = '';
  const mouse = { pressed: false, released: false, dx: 0 };
  const input = {
    pressed: (code: string) => keys.has(code), held: (code: string) => code === down, down: (code: string) => code === down, look: () => ({ dx: mouse.dx, dy: 0 }),
    rightPressed: () => false, rightHeld: () => false, wheelDelta: () => 0, wheel: () => 0 as const,
    leftPressed: () => mouse.pressed, leftReleased: () => mouse.released, leftHeld: () => false,
  };
  const camera = new PerspectiveCamera();
  const frame = (): StationFrame => ({
    dtS: DT, timeS, active: true, input: input as never, camera, target: null, piece: store.piece(), location: 'anvil', lit: true, snapshot,
  });
  const tick = (key?: string) => {
    if (key) keys.add(key);
    effects.apply(anvil.step(frame()).effects, frame);
    keys.clear();
    mouse.pressed = mouse.released = false;
    mouse.dx = 0;
    hands.settle(DT);
    anvil.pose(frame());
    pass(DT);
    return anvil.hud(frame()).anvil!;
  };
  const wait = (s: number) => { let hud = tick(); for (let t = DT; t < s; t += DT) hud = tick(); return hud; };
  const strike = (holdS: number) => { mouse.pressed = true; wait(holdS); mouse.released = true; return wait(0.3); };
  // A hand does not land on the millimetre: Lehmer's generator, so a run can be repeated.
  let random = seed;
  const off = () => aimErrorM * (2 * ((random = (random * 48271) % 2147483647) / 2147483647) - 1);
  /** Which way the free end lies from the tang: the mouse, and the words, go by the bar as it is held. */
  const toFree = () => (store.piece().grip.end === 'tang' ? 1 : -1);
  const aimAt = (atM: number) => { mouse.dx = (toFree() * (atM + off() - aimM())) / AIM_M_PER_PX; return tick(); };
  /** What holds the bar up, dealt with as the words say. */
  const wayOut = (line: string) => {
    if (/dress it/.test(line)) {
      for (let k = 0; k < 2; k++) {
        aimAt(toFree() > 0 ? forge.lengthM(store.piece().shape) - 0.004 : 0.004);
        wait(thinkS);
        strike(0.72);
        tick('KeyQ');
        if (/level it/.test(line)) tick('KeyX');
        tick('KeyQ');
        wait(0.3);
      }
      return tick();
    }
    if (/\(D\)|hold D/.test(line)) { down = 'KeyD'; wait(0.4); down = ''; return tick(); }
    if (/hold A/.test(line)) { down = 'KeyA'; wait(0.3); down = ''; return tick(); }
    if (/\(tap G\)/.test(line)) { down = 'KeyG'; tick(); down = ''; return tick(); }
    if (/X levels|\(X\)/.test(line)) tick('KeyX');
    if (/\(Q/.test(line)) tick('KeyQ');
    if (/\(Q twice/.test(line)) tick('KeyQ');
    return wait(0.4);
  };
  const aimM = () => (anvil.debugState() as { aimM: number }).aimM;
  const place = (at: 'hearth' | 'held' | 'anvil') => sim.handle({ type: 'placement', placement: placementFor(at, at === 'held' ? 1.5 : 0,
    store.piece().grip, forge.lengthM(store.piece().shape), 0, 'edge', at === 'anvil' ? anvil.restSpan() : undefined) });

  const lines: string[] = [], history: number[] = [];
  let heats = 0;
  anvil.reset(store.piece());
  const done = () => fit(store.piece().shape, pattern) >= untilFit || timeS > maxMinutes * 60;
  pass(40);
  while (!done()) {
    heats++;
    place('held'); pass(walkS);
    place('hearth');
    for (let t = 0; t < 150 && snapshot.surfaceK[toFree() > 0 ? N - 3 : 2]! < tipK; t += DT) pass(DT);
    place('held'); pass(walkS);
    anvil.enter(frame(), 'roam');
    let hud = tick();
    let moves = 0;
    const before = blows;
    for (let guard = 0; guard < 300 && !done(); guard++) {
      place('anvil');
      let line = hud.advice ?? '';
      lines.push(`${blows} @${stationAt(store.piece().shape, aimM())} ${line}`);
      if (line === AS_NEAR_AS_IT_GETS) return finish();
      const move = /the most to do is (\d+) cm toward the (tongs|free end)/.exec(line);
      if (move) { hud = aimAt(aimM() + (move[2] === 'tongs' ? -1 : 1) * toFree() * Number(move[1]) / 100); pass(0.6); if (++moves > 12) break; continue; }
      moves = 0;
      if (/reheat/i.test(line) || /Too hot/.test(hud.stats)) break;
      if (/holds? the bar (up )?off|holds the bar up|in the tongs' jaws|hangs over|Nothing under|hold A/.test(line)) {
        hud = wayOut(line);
        continue;
      }
      const holdS = 0.72;
      if (/: Q, then|^Q, then/.test(line)) tick('KeyQ');
      if (/R(, | twice,| for| twice for)/.test(line)) { tick('KeyR'); if (/R twice/.test(line)) tick('KeyR'); }
      const key = /press (\d)/.exec(line);
      if (key) tick(`Digit${key[1]}`);
      wait(thinkS);
      hud = strike(holdS);
      history.push(fit(store.piece().shape, pattern));
    }
    if (blows === before && heats > 3) break;
    // A new heat starts at the full swing again, as a hand does.
    tick('Digit3');
  }
  return finish();

  function finish(): Sitting {
    return { fit: fit(store.piece().shape, pattern), blows, heats, minutes: timeS / 60, blowsTo: (share) => history.findIndex((f) => f >= share) + 1, lines, store };
  }
}
