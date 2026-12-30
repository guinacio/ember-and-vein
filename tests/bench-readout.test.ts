/**
 * What the vise and the grindstone tell the smith (playtest fixes R1, R2, R3, R7): the bevel under a tilted tool,
 * the grindstone strip the way the camera shows the bar, a strip that stays up while the worker answers a stroke,
 * and the drill's depth. The controllers run against a stand-in world, billet rig and worker.
 */
import { describe, expect, it } from 'vitest';
import { Quaternion, Vector3 } from 'three';
import { BILLET, STOCK } from '../src/contracts/constants';
import type { SimSnapshot } from '../src/contracts/sim';
import type { StationEffect } from '../src/contracts/station';
import { FINISH, type Workpiece } from '../src/contracts/workpiece';
import {
  benchReadout, biteOf, contactText, createReadoutMemory, highSpotText, edgeAt, edgeText, MEET_REMARK, passEffects, READOUT_HOLD_S,
} from '../src/core/stations/bench';
import { createGrindstone } from '../src/core/stations/grindstone';
import type { StationController, StationHud } from '../src/core/stations/station';
import { createVise } from '../src/core/stations/vise';
import { newPiece } from '../src/core/workpiece';
import { forge } from '../src/forge';
import { stationAt, toolNormal } from '../src/forge/bench';
import { projectRange } from '../src/forge/section';
import { locate } from '../src/game/holes';
import { TOOLS } from '../src/game/stations/vise';
import { KERF_COLOUR, STRIP_W, stripX, TIP_MARK_W } from '../src/ui/anvilDraw';
import { fakeHud } from './helpers/fakeHud';
import { offered } from './helpers/prompts';

const N = BILLET.stations;
const DT = 1 / 60;
const deg = (d: number) => (d * Math.PI) / 180;

const blade = (): Workpiece => ({ ...newPiece(), shape: forge.createStock({ ...STOCK, widthM: 0.03, thicknessM: 0.006 }) });

/** A snapshot with a heat gradient along the bar, so a reversed strip can be told from a plain one. */
function snapshotOf(generation: number, hardnessHRC = 20, surfaceK?: number): SimSnapshot {
  return {
    generation,
    surfaceK: Float32Array.from({ length: N }, (_, i) => surfaceK ?? 300 + i),
    hardnessHRC: new Float32Array(N).fill(hardnessHRC),
  } as SimSnapshot;
}

/** The parts of the billet rig a bench readout reads. */
function billetOf(piece: () => Workpiece) {
  return {
    stationAt: (atM: number) => stationAt(piece().shape, atM),
    extent(station: number, rollRad: number, scale = 1) {
      const { shape } = piece();
      const [low, high] = projectRange(shape.section, station, -Math.sin(rollRad), Math.cos(rollRad));
      return { min: low * scale, max: high * scale, lateral: 0 };
    },
    mount() {},
  };
}

type Remark = Extract<StationEffect, { type: 'remark' }>;
const isRemove = (e: StationEffect) => e.type === 'remove';

/**
 * A station controller with the engine's part played: effects change the piece, and a `remove` leaves no snapshot
 * until the worker answers, `latency` frames later (Infinity: it never does).
 */
function rig(make: (deps: never) => StationController, start: Workpiece = newPiece(), hardnessHRC = 20, surfaceK?: number) {
  let piece = start;
  let generation = 0;
  let snapshot: SimSnapshot | null = snapshotOf(generation, hardnessHRC, surfaceK);
  let waiting = 0;
  let t = 0;
  const pose = { position: new Vector3(), quaternion: new Quaternion() };
  const sparks: { at: Vector3; count: number; tempK: number; direction?: Vector3 }[] = [];
  const world = {
    billetAnchors: { vise: pose, grindstone: pose }, bench: { holdTool() {}, setVise() {}, setGrindstone() {} },
    burstSparks: (at: Vector3, count: number, tempK: number, direction?: Vector3) =>
      sparks.push({ at: at.clone(), count, tempK, direction: direction?.clone() }),
  };
  const controller = make({ world, billet: billetOf(() => piece), sound() {} } as never);
  const held = new Set<string>(), pressed = new Set<string>();
  const mouse = { left: false, wheel: 0, dx: 0 };
  const input = {
    pressed: (key: string) => pressed.has(key),
    held: (key: string) => held.has(key),
    down: (key: string) => held.has(key) || pressed.has(key),
    leftHeld: () => mouse.left,
    look: () => ({ dx: mouse.dx, dy: 0 }),
    // Scroll travel in notches this frame, as input.ts gives it; the bench stations no longer read `wheel()`.
    wheelDelta: () => mouse.wheel,
  };
  // As the engine's `frameNow`: every call reads the piece and the snapshot as they are now.
  const frame = () => ({ dtS: DT, timeS: t, active: true, input, piece, snapshot }) as never;
  const r = {
    controller, held, mouse, sparks,
    latency: 3,
    piece: () => piece,
    snapshot: () => snapshot,
    /** Loses the snapshot as a `cut` does, without a stroke. */
    loseSnapshot(latency: number) {
      snapshot = null;
      waiting = latency;
    },
    /** One frame: the worker, the step and its effects, then the HUD. */
    tick(): { effects: StationEffect[]; hud: StationHud } {
      if (!snapshot && --waiting < 0) snapshot = snapshotOf(++generation, hardnessHRC, surfaceK);
      const { effects } = controller.step(frame());
      for (const effect of effects) {
        if (effect.type === 'remove') {
          piece = { ...piece, shape: effect.shape };
          snapshot = null;
          waiting = r.latency;
        } else if (effect.type === 'surface') {
          piece = { ...piece, surface: { finish: effect.finish } };
        } else if (effect.type === 'holes') {
          piece = { ...piece, holes: effect.holes };
        }
      }
      pressed.clear();
      mouse.wheel = 0;
      mouse.dx = 0;
      const hud = controller.hud(frame());
      t += DT;
      return { effects, hud };
    },
    run(seconds: number, each?: (out: { effects: StationEffect[]; hud: StationHud }) => void) {
      for (let k = Math.round(seconds / DT); k > 0; k--) {
        const out = r.tick();
        each?.(out);
      }
    },
    press(key: string) {
      pressed.add(key);
      return r.tick();
    },
    wheel(steps: number) {
      for (let k = 0; k < Math.abs(steps); k++) {
        mouse.wheel = Math.sign(steps);
        r.tick();
      }
    },
    /** A full push stroke and its return; the effects of the frame the push ended on. */
    stroke(): StationEffect[] {
      const landed: StationEffect[] = [];
      mouse.left = true;
      r.run(0.75, (out) => landed.push(...out.effects));
      mouse.left = false;
      r.run(0.5, (out) => landed.push(...out.effects));
      return landed;
    },
  };
  controller.enter(frame(), 'roam');
  return r;
}

const stats = (hud: StationHud) => hud.anvil?.stats ?? '';
const bevelMm = (hud: StationHud) => Number(/bevel (\d+\.\d) mm/.exec(stats(hud))?.[1]);

describe('the bevel in the stats line', () => {
  // G5 (docs/18): untilted, "edge 1.00 mm blunt" was the square corner of a bar nobody had worked.
  it('says to tilt under an untilted tool while every corner is square', () => {
    const piece = blade();
    expect(edgeText(edgeAt(piece, 20))).toBe('tilt to work an edge');
    expect(edgeText(edgeAt(piece, 20, { rollRad: 0, tiltRad: 0 }), 'wheel')).toBe('tilt to work an edge');
  });

  it('shows the bevel growing and the edge thinning under a coarse stone, then says once that the bevels met', () => {
    let piece = blade();
    const i = stationAt(piece.shape, 0.15);
    const stone = TOOLS.coarseStone;
    const top = { rollRad: 0, tiltRad: deg(15) }, bottom = { rollRad: Math.PI, tiltRad: -deg(15) };
    const said: Remark[] = [];
    const read: Record<number, string> = { 0: edgeText(edgeAt(piece, i, top)) };
    for (let pair = 1; pair <= 320; pair++) {
      for (const face of [top, bottom]) {
        const out = passEffects(piece, { fromM: 0.14, toM: 0.16, depthM: stone.biteM, ...face, minEdgeM: stone.minEdgeM, finish: stone.finish });
        for (const effect of out.effects) {
          if (effect.type === 'remove') piece = { ...piece, shape: effect.shape };
          if (effect.type === 'surface') piece = { ...piece, surface: { finish: effect.finish } };
          if (effect.type === 'remark') said.push(effect);
        }
      }
      read[pair] = edgeText(edgeAt(piece, i, top));
      // What the stats line used to say: the finest chord anywhere, held at 1 mm by the square corners of the spine.
      if (pair === 250) expect(edgeText(edgeAt(piece, i))).toBe('tilt to work an edge');
    }
    expect(read[0]).toBe('bevel 0.0 mm @15° · 6.00 mm left at the edge');
    expect(read[10]).toBe('bevel 0.4 mm @15° · 6.00 mm left at the edge');
    expect(read[50]).toBe('bevel 2.0 mm @15° · 5.23 mm left at the edge');
    expect(read[100]).toBe('bevel 4.0 mm @15° · 4.20 mm left at the edge');
    expect(read[200]).toBe('bevel 8.0 mm @15° · 2.13 mm left at the edge');
    // At its limit the stone has made a coarse edge: the grade follows the number once it is past blunt.
    expect(read[320]).toMatch(/^bevel 1\d\.\d mm @15° · 0\.3\d mm left at the edge, coarse$/);
    // Untilted now, the finest edge anywhere is this one, finer than a square corner: it reads as an edge.
    expect(edgeText(edgeAt(piece, i))).toMatch(/^edge 0\.\d\d mm coarse$/);
    expect(said.map((remark) => remark.text)).toEqual([MEET_REMARK]);
    expect(said[0]).toMatchObject({ key: 'meet' });
    expect(piece.surface.finish[i * BILLET.radial]).toBeGreaterThanOrEqual(FINISH.scale);
  });

  // Regression (review): turned edge-up (Q, roll 3π/2) under a tool tilted past 45°, the tool lies on the flat of the
  // blade and bevels the edge toward `up`: the very planes the flat pose cuts at ±15°. The readout measured toward
  // `across`, the blade's flank ("edge 30.00 mm" falling to 20.97 and stuck, no grade), and the bevels never met.
  it('reads the edge, not the flank, with the blade edge-up under a steep tool, as the same planes read flat', () => {
    let piece = blade();
    const i = stationAt(piece.shape, 0.15);
    const stone = TOOLS.coarseStone;
    const edgeUp = [{ rollRad: 1.5 * Math.PI, tiltRad: -deg(75) }, { rollRad: 1.5 * Math.PI, tiltRad: deg(75) }];
    const flat = [{ rollRad: 0, tiltRad: deg(15) }, { rollRad: Math.PI, tiltRad: -deg(15) }];
    edgeUp.forEach((tool, k) => {
      const [nu, nv] = toolNormal(tool.rollRad, tool.tiltRad), [fu, fv] = toolNormal(flat[k]!.rollRad, flat[k]!.tiltRad);
      expect(nu).toBeCloseTo(fu, 12);
      expect(nv).toBeCloseTo(fv, 12);
    });
    /** The readout under `tool`, its angle aside: the tool's own tilt, which differs between the twins. */
    const read = (tool: { rollRad: number; tiltRad: number }) => {
      const edge = edgeAt(piece, i, tool);
      return { text: edgeText(edge).replace(/@\d+°/, '@'), widthM: edge.widthM, facetM: edge.bevel?.facetM, grade: edge.grade };
    };
    const said: Remark[] = [];
    for (let pair = 1; pair <= 320; pair++) {
      for (const face of edgeUp) {
        const out = passEffects(piece, { fromM: 0.14, toM: 0.16, depthM: stone.biteM, ...face, minEdgeM: stone.minEdgeM, finish: stone.finish });
        for (const effect of out.effects) {
          if (effect.type === 'remove') piece = { ...piece, shape: effect.shape };
          if (effect.type === 'surface') piece = { ...piece, surface: { finish: effect.finish } };
          if (effect.type === 'remark') said.push(effect);
        }
      }
      if (pair % 20) continue;
      edgeUp.forEach((tool, k) => {
        const up = read(tool), twin = read(flat[k]!);
        expect(up.text, `pair ${pair}`).toBe(twin.text);
        expect(up.widthM).toBeCloseTo(twin.widthM, 9);
        expect(up.facetM).toBeCloseTo(twin.facetM!, 9);
      });
    }
    expect(read(edgeUp[1]!).text).toMatch(/^bevel 1\d\.\d mm @ · 0\.\d\d mm left at the edge, coarse$/);
    expect(said.map((remark) => remark.text)).toEqual([MEET_REMARK]);
  });
});

describe('the vise readout', () => {
  it('shows the bevel under a tilted file from the first stroke', () => {
    const r = rig(createVise);
    expect(stats(r.tick().hud)).toContain('tilt to work an edge');
    r.wheel(3);
    const before = r.tick().hud;
    expect(before.anvil!.name).toContain('tilt 15°');
    expect(stats(before)).toContain('bevel 0.0 mm @15° · 24.00 mm left at the edge');
    let last = 0;
    for (let k = 0; k < 3; k++) {
      expect(r.stroke().some(isRemove), `stroke ${k}`).toBe(true);
      const now = bevelMm(r.tick().hud);
      expect(now, `stroke ${k}`).toBeGreaterThan(last);
      last = now;
    }
    // 60 um a stroke at 15 degrees is 0.24 mm of facet.
    expect(last).toBeCloseTo(0.7, 1);
  });

  // G3 (docs/18): the tilt read one step per scroll gesture, so quick notches were swallowed.
  it('tilts the tool a step per wheel notch, notches in one frame and fractions included', () => {
    const tiltAfter = (perFrame: number, frames: number, fine = false) => {
      const r = rig(createVise);
      if (fine) r.held.add('ShiftLeft');
      for (let k = 0; k < frames; k++) {
        r.mouse.wheel = perFrame;
        r.tick();
      }
      return r.tick().hud.anvil!.name;
    };
    expect(tiltAfter(3, 1)).toContain('tilt 15°');
    expect(tiltAfter(1, 3)).toContain('tilt 15°');
    expect(tiltAfter(-2, 1)).toContain('tilt -10°');
    expect(tiltAfter(0.4, 3)).toContain('tilt 5°');
    expect(tiltAfter(1.2, 5)).toContain('tilt 30°');
    expect(tiltAfter(1, 1, true)).toContain('tilt 1°');
  });

  it('with a stone in hand, the prompt points to the file and the wheel for cutting a bevel', () => {
    const r = rig(createVise);
    expect(offered(r.tick().hud.prompt)).not.toContain('cut the bevel');
    for (const tool of ['Coarse stone', 'Fine stone', 'Leather strop']) {
      const { hud } = r.press('Digit4');
      expect(hud.anvil!.name, tool).toContain(tool);
      expect(offered(hud.prompt), tool).toContain('cut the bevel with the file (2) or at the wheel');
    }
    expect(offered(r.press('Digit2').hud.prompt)).not.toContain('cut the bevel');
  });

  // V2 (docs/18): the vise reads the surface heat under the tool from the snapshot, as it reads the hardness.
  it('a file on steel hotter than 300 °C under its band skates and says so; at 250 °C it cuts', () => {
    const hot = rig(createVise, newPiece(), 20, 450 + 273.15);
    const said = hot.stroke();
    expect(said.filter(isRemove)).toHaveLength(0);
    expect((said.filter((e) => e.type === 'remark') as Remark[]).map((e) => e.text))
      .toEqual(["Too hot to file: it would draw the file's temper. Let it cool, or cool it in the tub."]);
    const warm = rig(createVise, newPiece(), 20, 250 + 273.15);
    expect(warm.stroke().filter(isRemove)).toHaveLength(1);
  });

  it('shows the drill depth against the metal, and tells a dimple from a hole', () => {
    const r = rig(createVise);
    expect(stats(r.press('Digit3').hud)).toContain('new 5 mm hole · 0 / 24.0 mm   ·   no holes');
    r.stroke();
    expect(stats(r.tick().hud)).toContain('5 mm hole · 0.4 / 24.0 mm deep   ·   1 started, none through');
    r.stroke();
    expect(stats(r.tick().hud)).toContain('5 mm hole · 0.8 / 24.0 mm deep   ·   1 started, none through');
    // D1b: 3 mm along, the refusal says how far to move.
    r.mouse.dx = 7.5;
    expect(stats(r.tick().hud)).toContain('Too near another hole: move 3.5 mm further from it.   ·   1 started, none through');
  });

  // D2 (docs/18): whole strokes reach the float32 chord a hair short, so the strict test in the controller never said
  // the bit broke through (planDrill already called the hole through), and the saw needed one stroke more.
  describe('says the bit breaks through when whole strokes reach the far face exactly', () => {
    const drillThrough = (piece: Workpiece, strokes: number, quarterTurn = false) => {
      const r = rig(createVise, piece);
      if (quarterTurn) r.press('KeyQ');
      r.press('Digit3');
      const said: string[] = [];
      for (let k = 0; k < strokes; k++) {
        for (const effect of r.stroke()) if (effect.type === 'remark') said.push(effect.text);
      }
      return { said, stats: stats(r.tick().hud), r };
    };
    const BROKE = 'The bit breaks through · 5 mm hole.';

    it('24 mm stock: 60 full turns', () => {
      const { said, stats: line, r } = drillThrough(newPiece(), 60);
      expect(said.filter((text) => text === BROKE)).toHaveLength(1);
      expect(line).toContain('·   1 through   ·');
      // D1c: the strip's ring for it is filled.
      expect(r.tick().hud.anvil!.holes).toEqual([expect.objectContaining({ through: true, depth01: 1 })]);
      // The bit is blocked now: more turns say nothing more about breaking through.
      for (const effect of r.stroke()) expect(effect.type === 'remark' && effect.text).not.toBe(BROKE);
    });

    it('a 6 mm blade: 15 full turns', () => {
      const { said } = drillThrough(blade(), 15);
      expect(said.filter((text) => text === BROKE)).toHaveLength(1);
    });

    it('a 32 mm chord, where float32 lands 1.5 nm short: 80 full turns', () => {
      const wide = (): Workpiece => ({ ...newPiece(), shape: forge.createStock({ ...STOCK, widthM: 0.032, thicknessM: 0.01 }) });
      const { said, stats: line } = drillThrough(wide(), 80, true);
      expect(line).toContain('·   1 through   ·');
      expect(said.filter((text) => text === BROKE)).toHaveLength(1);
    });

    it('the saw goes through 24 mm in 20 full strokes, as its readout counts them', () => {
      const r = rig(createVise);
      r.press('Digit1');
      const landed: StationEffect[] = [];
      for (let k = 0; k < 19; k++) landed.push(...r.stroke());
      expect(landed.some(isRemove)).toBe(false);
      expect(stats(r.tick().hud)).toContain('cut 22.8 / 24.0 mm');
      const last = r.stroke();
      expect(last.some(isRemove)).toBe(true);
      expect(last.some((e) => e.type === 'remark' && e.text === 'Sawn through · 20.0 cm kept.')).toBe(true);
    });
  });

  // S1b (docs/18): "cut 6.0 mm" with no depth to go, and no kerf on the strip or the inset.
  it('shows the saw cut against the metal to go, and the kerf on the strip', () => {
    const r = rig(createVise);
    r.press('Digit1');
    expect(stats(r.tick().hud)).toContain('cut 0.0 / 24.0 mm');
    expect(r.tick().hud.anvil!.kerf).toBeUndefined();
    for (let k = 0; k < 5; k++) r.stroke();
    const { anvil } = r.tick().hud;
    expect(anvil!.stats).toContain('cut 6.0 / 24.0 mm');
    expect(anvil!.kerf!.depth01).toBeCloseTo(0.25, 6);
    // The kerf is at the aim, 0.2 m along a 0.3 m bar.
    expect(anvil!.kerf!.at).toBeCloseTo(0.2 / 0.3, 6);
    expect(anvil!.kerf!.at).toBeCloseTo(anvil!.aim, 9);
  });

  // docs/18 review: the white aim marker was drawn after the 3 px notch and hid it for the whole cut.
  it('on the HUD, the kerf notch and the hole rings are drawn over the aim marker, plain and mirrored', () => {
    const r = rig(createVise);
    r.press('Digit3');
    r.stroke();
    r.press('Digit1');
    for (let k = 0; k < 5; k++) r.stroke();
    const readout = r.tick().hud.anvil!;
    expect(readout.kerf!.at).toBe(readout.aim);
    expect(readout.holes).toHaveLength(1);
    for (const data of [readout, { ...readout, mirrored: true }]) {
      const { calls, hud } = fakeHud();
      hud.setAnvil(data);
      const at = calls.findIndex((c) => c.op === 'fillRect' && c.fillStyle === KERF_COLOUR);
      expect(at, `mirrored ${!!data.mirrored}`).toBeGreaterThan(-1);
      const [nx, ny, nw, nh] = calls[at]!.args as [number, number, number, number];
      expect(nh).toBeGreaterThan(0);
      const covers = calls.slice(at + 1).filter((c) => {
        if (c.op !== 'fillRect' || c.transform !== calls[at]!.transform) return false;
        const [x, y, w, h] = c.args as [number, number, number, number];
        return x <= nx && x + w >= nx + nw && y <= ny && y + h >= ny + nh;
      });
      expect(covers, `mirrored ${!!data.mirrored}`).toEqual([]);
      // The hole's dark fill starts at its centre (`moveTo`), after the aim marker.
      const marker = calls.findIndex((c) => c.op === 'fillRect' && c.args[1] === 0 && c.args[3] === 92);
      const ring = calls.findIndex((c, k) => k > marker && c.op === 'moveTo' && c.args[0] === stripX(readout.holes![0]!.at));
      expect(marker).toBeGreaterThan(-1);
      expect(ring).toBeGreaterThan(marker);
    }
  });

  // D1c (docs/18): the strip never showed a hole.
  it('puts a ring on the strip for each hole, as deep as it goes', () => {
    const r = rig(createVise);
    r.press('Digit3');
    expect(r.tick().hud.anvil!.holes).toBeUndefined();
    for (let k = 0; k < 6; k++) r.stroke();
    const [hole, ...rest] = r.tick().hud.anvil!.holes!;
    expect(rest).toEqual([]);
    expect(hole!.at).toBeCloseTo(0.2 / 0.3, 2);
    expect(hole!.through).toBe(false);
    expect(hole!.depth01).toBeCloseTo(2.4 / 24, 6);
  });

  it('keeps the strip up while the worker answers a file stroke, for half a second at most', () => {
    // A stroke's own cut: the strip is there on the frame the metal comes off, with no snapshot behind it.
    const r = rig(createVise);
    r.latency = Infinity;
    r.mouse.left = true;
    let onRemove: StationHud | null = null;
    r.run(0.75, ({ effects, hud }) => { if (effects.some(isRemove)) onRemove = hud; });
    expect(onRemove, 'the stroke took metal').not.toBeNull();
    expect(r.snapshot()).toBeNull();
    expect(onRemove!.anvil).not.toBeNull();
    // How long it stays, counted from a loss on a known frame.
    const fresh = rig(createVise);
    fresh.tick();
    fresh.loseSnapshot(Infinity);
    let shown = 0;
    fresh.run(1, ({ hud }) => { if (hud.anvil) shown++; });
    expect(shown).toBeGreaterThanOrEqual(Math.floor(READOUT_HOLD_S / DT) - 1);
    expect(shown).toBeLessThanOrEqual(Math.ceil(READOUT_HOLD_S / DT) + 1);
    expect(fresh.tick().hud.anvil).toBeNull();
    expect(offered(fresh.tick().hud.prompt)).toContain('one stroke');
  });

  it('a stroke still waits for the live snapshot while the strip shows the kept one', () => {
    const r = rig(createVise);
    r.tick();
    r.loseSnapshot(Infinity);
    r.mouse.left = true;
    const seen: boolean[] = [];
    const landed: StationEffect[] = [];
    r.run(0.4, ({ hud, effects }) => { seen.push(hud.anvil !== null); landed.push(...effects); });
    r.mouse.left = false;
    r.run(0.05, ({ hud, effects }) => { seen.push(hud.anvil !== null); landed.push(...effects); });
    expect(seen.every(Boolean)).toBe(true);
    expect(landed.some(isRemove)).toBe(false);
  });

  it('drops the kept snapshot when the saw severs the bar: its stations are not the new bar\'s', () => {
    const r = rig(createVise, blade());
    r.latency = Infinity;
    r.press('Digit1');
    r.held.add('ShiftLeft');
    let severed: { effects: StationEffect[]; hud: StationHud } | null = null;
    for (let k = 0; k < 8 && !severed; k++) {
      // Between strokes the worker answers; the cut itself is never answered.
      r.loseSnapshot(0);
      r.mouse.left = true;
      r.run(0.75, (out) => { if (out.effects.some(isRemove)) severed = out; });
      r.mouse.left = false;
      r.run(0.5);
    }
    expect(severed, 'the saw went through').not.toBeNull();
    expect(severed!.effects.some((e) => e.type === 'remark' && e.text.startsWith('Sawn through'))).toBe(true);
    // The very frame of the cut: no snapshot, and none kept.
    expect(severed!.hud.anvil).toBeNull();
  });

  it('drops the kept snapshot when the piece is replaced', () => {
    const r = rig(createVise);
    expect(r.tick().hud.anvil).not.toBeNull();
    r.controller.reset(newPiece());
    r.loseSnapshot(Infinity);
    expect(r.tick().hud.anvil).toBeNull();
  });
});

describe('the readout memory', () => {
  it('passes a live snapshot through, keeps the last one for the hold, then lets go', () => {
    const memory = createReadoutMemory();
    const a = snapshotOf(0), b = snapshotOf(1);
    expect(memory.read(null, 0)).toBeNull();
    expect(memory.read(a, 1)).toBe(a);
    expect(memory.read(null, 1.2)).toBe(a);
    expect(memory.read(null, 1.5)).toBe(a);
    expect(memory.read(null, 1.51)).toBeNull();
    // Once let go it does not come back, even if the clock does.
    expect(memory.read(null, 1.2)).toBeNull();
    expect(memory.read(b, 2)).toBe(b);
    memory.drop();
    expect(memory.read(null, 2.01)).toBeNull();
  });
});

describe('the grindstone strip', () => {
  // docs/18 review: the grindstone strip reversed its own arrays and never set `mirrored`, so the HUD's new end labels
  // said 'tang' over the tip. It now keeps every array tang-first, as the contract has it, and lets the HUD flip it.
  it('mirrored, keeps every array tang-first, tip cap and all, and says so with `mirrored`', () => {
    const piece = blade();
    // An uneven bar: unequal slabs, a thinner tip end and an old tapered tip.
    piece.shape.ds[0]! *= 2;
    for (let j = 0; j < BILLET.radial; j++) piece.shape.section[((N - 1) * BILLET.radial + j) * 2 + 1]! *= 0.5;
    piece.shape.endScale = 0.3;
    piece.shape.endBias = [0, 0];
    const billet = billetOf(() => piece) as never;
    const snapshot = snapshotOf(0);
    const view = { name: 'n', stats: 's', aimM: 0.1, rollRad: 0, power: 0.4 };
    const plain = benchReadout(piece, billet, snapshot, view);
    const mirrored = benchReadout(piece, billet, snapshot, { ...view, mirror: true });
    expect(plain.mirrored).toBeUndefined();
    expect(mirrored.mirrored).toBe(true);
    expect(plain.cap).toBeDefined();
    expect({ ...mirrored, mirrored: undefined }).toEqual({ ...plain, mirrored: undefined });
    // Tang first: the thin, tapered tip is the last station, the wide first slab the first.
    expect(mirrored.top[N - 1]).toBeCloseTo(plain.top[0]! / 2, 9);
    expect(mirrored.edges[1]! - mirrored.edges[0]!).toBeGreaterThan(mirrored.edges[N]! - mirrored.edges[N - 1]!);
    expect(mirrored.heat[0]).toBe(300);
    // The snapshot is the worker's: untouched.
    expect(snapshot.surfaceK[0]).toBe(300);
    expect(plain.heat).toBe(snapshot.surfaceK);
  });

  it('keeps the holes and the kerf tang-first too', () => {
    const piece = newPiece();
    piece.holes = [{ ...locate(piece.shape, 0.2), axisRad: 1.5 * Math.PI, acrossM: 0, diameterM: 0.005, depthM: 0.006 }];
    const billet = billetOf(() => piece) as never;
    const view = { name: 'n', stats: 's', aimM: 0.1, rollRad: 0, power: 0, kerf: { atM: 0.05, depth01: 0.5 } };
    const plain = benchReadout(piece, billet, snapshotOf(0), view);
    const mirrored = benchReadout(piece, billet, snapshotOf(0), { ...view, mirror: true });
    expect(plain.holes).toEqual([{ at: expect.closeTo(0.2 / 0.3, 2), through: false, depth01: expect.closeTo(0.25, 6) }]);
    expect(mirrored.holes).toEqual(plain.holes);
    expect(plain.kerf).toEqual({ at: expect.closeTo(0.05 / 0.3, 6), depth01: 0.5 });
    expect(mirrored.kerf).toEqual(plain.kerf);
    // At the grindstone the controller's own readout is the same, flagged mirrored; at the vise it is not.
    const r = rig(createGrindstone, piece);
    const anvil = r.tick().hud.anvil!;
    expect(anvil.mirrored).toBe(true);
    expect(anvil.holes![0]!.at).toBeCloseTo(plain.holes![0]!.at, 12);
    expect(rig(createVise, piece).tick().hud.anvil!.mirrored).toBeUndefined();
  });

  // docs/18 review: on the HUD the grindstone's ends were labelled tang left, tip right, over a strip drawn tip left.
  it('on the HUD, labels the grindstone strip tip left and the vise strip tang left, and notches the tip end', () => {
    const mirror = `-1,0,0,1,${STRIP_W},0`;
    for (const [make, words, transform] of [[createGrindstone, ['tip', 'tang'], mirror], [createVise, ['tang', 'tip'], 'identity']] as const) {
      const { calls, hud, ends } = fakeHud();
      const readout = rig(make).tick().hud.anvil!;
      hud.setAnvil(readout);
      expect(ends(), readout.name).toEqual(words);
      // The heat cells are drawn tang-first in the strip's own frame, flipped at the grindstone: the hot tip on the left.
      const heat = calls.filter((c) => c.op === 'fillRect' && c.args[3] === 94);
      expect(heat).toHaveLength(N);
      expect(heat.every((c) => c.transform === transform), readout.name).toBe(true);
      // The tip notch at the bar's tip end (x = 796 in its own frame), under the same transform.
      const notch = calls.find((c) => c.op === 'lineTo' && c.args[1] === TIP_MARK_W)!;
      expect(notch.args[0]).toBeCloseTo(796, 6);
      expect(notch.transform).toBe(transform);
    }
  });
  it('says where the wheel touches, in words', () => {
    expect(contactText(0.133, 0.3)).toBe('contact 133 mm from tang · 167 mm to tip');
    expect(contactText(0.3, 0.3)).toBe('contact 300 mm from tang · 0 mm to tip');
  });
});

describe('the grindstone readout', () => {
  /** Where the aim marker lands across the strip as drawn, 0 at the left: the HUD flips a mirrored readout. */
  const onScreen = (anvil: NonNullable<StationHud['anvil']>) => (anvil.mirrored ? 1 - anvil.aim : anvil.aim);
  /** Treads the wheel up to speed, as tests/grindstone-controller.test.ts does. */
  const spinUp = (r: ReturnType<typeof rig>, seconds = 6) => {
    let t = 0;
    r.run(seconds, () => {
      t += DT;
      if (t % 0.85 < 0.4) r.held.add('Space');
      else r.held.delete('Space');
    });
  };
  const keepTreading = (r: ReturnType<typeof rig>, k: number) => {
    if ((k * DT) % 0.85 < 0.4) r.held.add('Space');
    else r.held.delete('Space');
  };

  it('draws the tip on the left, as the camera shows it, with the contact in words', () => {
    const r = rig(createGrindstone);
    const { hud } = r.tick();
    // A fresh bar meets the wheel 4 cm from its tip.
    expect(stats(hud)).toContain('contact 260 mm from tang · 40 mm to tip');
    // Tang-first like every readout, flagged so the HUD flips it: on screen the marker is 4 cm from the left end.
    expect(hud.anvil!.mirrored).toBe(true);
    expect(onScreen(hud.anvil!)).toBeCloseTo(0.04 / 0.3, 6);
    expect(hud.anvil!.heat[0]).toBe(300);
    expect(hud.anvil!.heat[N - 1]).toBe(300 + N - 1);
  });

  it('moves the marker the way the mouse goes', () => {
    const r = rig(createGrindstone);
    const start = onScreen(r.tick().hud.anvil!);
    r.mouse.dx = 100;
    const right = r.tick().hud;
    expect(onScreen(right.anvil!)).toBeGreaterThan(start);
    expect(stats(right)).toContain('contact 220 mm from tang · 80 mm to tip');
    r.mouse.dx = -50;
    const left = onScreen(r.tick().hud.anvil!);
    expect(left).toBeLessThan(onScreen(right.anvil!));
    expect(left).toBeGreaterThan(start);
  });

  it('keeps the strip up through every grind, and shows the bevel growing', () => {
    const r = rig(createGrindstone);
    r.wheel(4);
    spinUp(r);
    const before = r.tick().hud;
    expect(stats(before)).toContain('bevel 0.0 mm @20° · 24.00 mm left at the edge');
    r.mouse.left = true;
    let removes = 0, blank = 0, lost = 0, k = 0;
    r.run(4, ({ effects, hud }) => {
      keepTreading(r, k++);
      if (effects.some(isRemove)) removes++;
      if (!r.snapshot()) lost++;
      if (!hud.anvil) blank++;
    });
    expect(removes).toBeGreaterThanOrEqual(5);
    // The worker was silent for some frames after each grind, and the strip never went away.
    expect(lost).toBeGreaterThanOrEqual(removes * 3);
    expect(blank).toBe(0);
    expect(bevelMm(r.tick().hud)).toBeGreaterThan(0.3);
  });

  it('lets the strip go after half a second without an answer, and grinds nothing meanwhile', () => {
    const r = rig(createGrindstone);
    spinUp(r);
    r.latency = Infinity;
    r.mouse.left = true;
    let k = 0, removes = 0;
    const shownAfter: boolean[] = [];
    r.run(3, ({ effects, hud }) => {
      keepTreading(r, k++);
      if (removes > 0) shownAfter.push(hud.anvil !== null);
      if (effects.some(isRemove)) removes++;
    });
    // One grind landed; with no snapshot since, pressing a turning wheel for seconds took nothing more.
    expect(removes).toBe(1);
    const kept = shownAfter.indexOf(false);
    expect(kept).toBeGreaterThanOrEqual(Math.floor(READOUT_HOLD_S / DT) - 2);
    expect(kept).toBeLessThanOrEqual(Math.ceil(READOUT_HOLD_S / DT) + 1);
    expect(shownAfter.slice(kept).some(Boolean)).toBe(false);
    expect(offered(r.tick().hud.prompt)).toContain('tread the pedal');
  });

  it('drops the kept snapshot when the piece is replaced', () => {
    const r = rig(createGrindstone);
    expect(r.tick().hud.anvil).not.toBeNull();
    r.loseSnapshot(Infinity);
    expect(r.tick().hud.anvil).not.toBeNull();
    r.controller.reset(newPiece());
    expect(r.tick().hud.anvil).toBeNull();
  });
});

// G1, G2 (docs/18): the wheel rides the highest metal in its 24 mm band, and the readout looked at the aim only. With
// a 1 mm bend beside the aim it read "bevel 0.0 mm" for tens of seconds while the bend was being ground, and the
// players took Shift for the switch that makes the wheel cut.
describe('the grindstone names the high spot it rides', () => {
  /** A uniform 32 x 4.6 mm blade, bent `bendMm` up (v) two stations toward the tip from a fresh bar's aim. */
  const sword = (bendMm = 0): Workpiece => {
    const shape = forge.createStock({ ...STOCK, widthM: 0.032, thicknessM: 0.0046 });
    const aim = stationAt(shape, forge.lengthM(shape) - 0.04);
    shape.offset[2 * (aim + 2) + 1]! += bendMm / 1000;
    return { ...newPiece(), shape };
  };
  const HIGH = /wheel on a high spot (\d+) mm toward the tip · aim (\d\.\d+) mm below/;
  /** Tilted 15°, spun up, then pressed light while treading, `each` frame until it returns true or `seconds` pass. */
  function grind(r: ReturnType<typeof rig>, seconds: number, each: (out: { effects: StationEffect[]; hud: StationHud }, t: number) => boolean | void) {
    let k = 0;
    const tread = () => {
      if ((k++ * DT) % 0.85 < 0.4) r.held.add('Space');
      else r.held.delete('Space');
    };
    r.wheel(3);
    r.run(6, tread);
    r.mouse.left = true;
    let done = false;
    for (let f = 0; f < seconds / DT && !done; f++) {
      tread();
      done = each(r.tick(), f * DT) === true;
    }
  }
  it('finds where a flat tool bears: the aim on a level bar, the bend beside it otherwise', () => {
    const [nu, nv] = toolNormal(0, deg(15));
    const level = sword(0).shape;
    const aim = stationAt(level, 0.26);
    expect(biteOf(level, 0.248, 0.272, nu, nv, 0.26)).toMatchObject({ station: aim, gapM: 0 });
    const bent = sword(0).shape;
    bent.offset[2 * (aim - 2) + 1]! += 0.0005;
    const bite = biteOf(bent, 0.248, 0.272, nu, nv, 0.26)!;
    expect(bite.station).toBe(aim - 2);
    expect(bite.gapM).toBeCloseTo(0.0005 * nv, 9);
    expect(bite.alongM).toBeLessThan(0);
    expect(highSpotText('wheel', bite)).toMatch(/^wheel on a high spot \d+ mm toward the tang · aim 0\.5 mm below$/);
    expect(highSpotText('wheel', { ...bite, gapM: 0.00004 })).toMatch(/aim 0\.04 mm below$/);
  });

  const highRemarks = (effects: StationEffect[]) =>
    effects.filter((e): e is Remark => e.type === 'remark' && e.key === 'high');

  it('names the bend the wheel is grinding and says the aim is untouched, until the aim is reached', () => {
    const r = rig(createGrindstone, sword(1));
    const before: { stats: string[]; remarks: Remark[] } = { stats: [], remarks: [] };
    const after: { stats: string[]; remarks: Remark[] } = { stats: [], remarks: [] };
    let reachedAt = -1;
    grind(r, 60, ({ effects, hud }, t) => {
      if (reachedAt < 0 && bevelMm(hud) > 0) reachedAt = t;
      const into = reachedAt < 0 ? before : after;
      into.stats.push(stats(hud));
      into.remarks.push(...highRemarks(effects));
      return reachedAt >= 0 && t > reachedAt + 3;
    });
    expect(reachedAt, 'the wheel reached the aim').toBeGreaterThan(1);
    // While the aim still read bevel 0.0, the stats named the high spot: the middle of the bent slab, two stations
    // toward the tip from the aim.
    const named = before.stats.filter((line) => line.includes('bevel 0.0 mm') && HIGH.test(line));
    expect(named.length).toBeGreaterThan(before.stats.length / 2);
    const [, mm, gap] = HIGH.exec(named[0]!)!;
    const { shape } = sword();
    const bent = stationAt(shape, 0.26) + 2;
    const middle = shape.ds.slice(0, bent).reduce((a, b) => a + b, 0) + shape.ds[bent]! / 2;
    expect(Number(mm)).toBe(Math.round((middle - 0.26) * 1000));
    expect(Number(gap)).toBeGreaterThan(0.8);
    // And the remark said so, with the way to take it faster while the gap was large.
    expect(before.remarks.length).toBeGreaterThan(0);
    expect(before.remarks[0]!.text).toMatch(/^The wheel is grinding a high spot \d+ mm toward the tip; the aim, \d\.\d mm lower, is not touched yet\. Shift bears down/);
    expect(before.remarks[0]).toMatchObject({ key: 'high', everyS: 12 });
    // Once the aim is ground, both go.
    expect(after.stats.filter((line) => line.includes('high spot'))).toEqual([]);
    expect(after.remarks).toEqual([]);
  }, 30_000);

  // Its numbers change with every pass, so along a sweep it was a new remark several times a second.
  it('says nothing of high spots while the aim is moving, and says it once where it rests', () => {
    const r = rig(createGrindstone, sword(1));
    const swept: Remark[] = [], rested: Remark[] = [];
    let passes = 0;
    grind(r, 24, ({ effects }, t) => {
      if (effects.some(isRemove)) passes++;
      r.mouse.dx = t < 12 ? (Math.floor(t / 2) % 2 ? -4 : 4) : 0;
      (t < 12.5 ? swept : rested).push(...highRemarks(effects));
    });
    expect(passes).toBeGreaterThan(20);
    expect(swept).toEqual([]);
    expect(rested.length).toBeLessThanOrEqual(1);
  }, 30_000);

  it('never names a high spot on a uniform blade', () => {
    const r = rig(createGrindstone, sword(0));
    const lines: string[] = [], remarks: Remark[] = [];
    grind(r, 8, ({ effects, hud }) => {
      lines.push(stats(hud));
      remarks.push(...highRemarks(effects));
    });
    expect(bevelMm(r.tick().hud)).toBeGreaterThan(0.3);
    expect(lines.filter((line) => line.includes('high spot'))).toEqual([]);
    expect(remarks).toEqual([]);
  });

  // G2: light grinding works on hardened steel; no hidden Shift threshold.
  it('grinds a bevel on a 61 HRC blade light, without Shift', () => {
    const r = rig(createGrindstone, sword(0), 61);
    const speeds: number[] = [];
    grind(r, 20, () => {
      speeds.push((r.controller.debugState!() as { wheel01: number }).wheel01);
    });
    const mean = speeds.reduce((a, b) => a + b, 0) / speeds.length;
    expect(mean).toBeGreaterThan(0.4);
    expect(mean).toBeLessThan(0.75);
    expect(bevelMm(r.tick().hud)).toBeGreaterThanOrEqual(1);
  });
});

// G5 (docs/18): "edge 21.86 mm" beside a 4.6 mm section. The stats said 'edge' for two measures and never which edge.
describe('the readout says which edge the tool works', () => {
  const sword = (): Workpiece => ({ ...newPiece(), shape: forge.createStock({ ...STOCK, widthM: 0.032, thicknessM: 0.0046 }) });
  const LEFT = /bevel (\d+\.\d) mm @15° · (\d+\.\d\d) mm left at the edge/;
  /** Grinds light at 15° for `seconds`, treading, after `setup`; the HUD of every frame. */
  function grindAt(r: ReturnType<typeof rig>, seconds: number, setup?: () => void) {
    let k = 0;
    const tread = () => {
      if ((k++ * DT) % 0.85 < 0.4) r.held.add('Space');
      else r.held.delete('Space');
    };
    r.wheel(3);
    setup?.();
    r.run(6, tread);
    r.mouse.left = true;
    const out: { effects: StationEffect[]; hud: StationHud }[] = [];
    r.run(seconds, (frame) => {
      tread();
      out.push(frame);
    });
    r.mouse.left = false;
    return out;
  }
  const remarks = (frames: { effects: StationEffect[] }[]) =>
    frames.flatMap(({ effects }) => effects.filter((e): e is Remark => e.type === 'remark').map((e) => e.text));
  const OVER = (tool: string) => `Turned over: the ${tool} now meets the other edge. Tilt the other way for the same edge.`;

  it('tilted, gives the thickness left at the edge under the wheel, falling as it is ground', () => {
    const r = rig(createGrindstone, sword());
    const lines = grindAt(r, 6).map(({ hud }) => stats(hud));
    const first = LEFT.exec(lines[0]!)!, last = LEFT.exec(lines.at(-1)!)!;
    expect(first[2]).toBe('4.60');
    expect(Number(last[1])).toBeGreaterThan(1);
    expect(Number(last[2])).toBeLessThan(4.6);
    const edge = edgeAt(r.piece(), stationAt(r.piece().shape, 0.26), { rollRad: 0, tiltRad: deg(15) });
    expect(last[2]).toBe((edge.widthM * 1000).toFixed(2));
  });

  it('with the blade on edge, says the wheel is on the narrow edge instead of a flank\'s width', () => {
    const r = rig(createGrindstone, sword());
    const lines = grindAt(r, 3, () => r.press('KeyQ')).map(({ hud }) => stats(hud));
    for (const line of lines) {
      expect(line).toContain('· the wheel is on the narrow edge: lay the blade flat (Q) to bevel it');
      expect(line).not.toMatch(/left at the edge|edge \d/);
    }
  });

  it('at the vise, names the file on the narrow edge, and a square bar says to tilt', () => {
    const r = rig(createVise, sword());
    expect(stats(r.tick().hud)).toContain('tilt to work an edge');
    r.wheel(3);
    expect(stats(r.tick().hud)).toContain('bevel 0.0 mm @15° · 4.60 mm left at the edge');
    r.press('KeyQ');
    expect(stats(r.tick().hud)).toContain('bevel 0.0 mm @15° · the file is on the narrow edge: lay the blade flat (Q) to bevel it');
  });

  it('says once that turning a bevelled piece over brings the other edge to the wheel', () => {
    const r = rig(createGrindstone, sword());
    grindAt(r, 4);
    const turned = remarks([r.press('KeyX')]);
    expect(turned).toEqual([OVER('wheel')]);
    expect(stats(r.tick().hud)).toContain('bevel 0.0 mm @15° · 4.60 mm left at the edge');
    // Q Q is the same half turn, said on the second quarter.
    const q = rig(createGrindstone, sword());
    grindAt(q, 4);
    expect(remarks([q.press('KeyQ')])).toEqual([]);
    expect(remarks([q.press('KeyQ')])).toEqual([OVER('wheel')]);
    // An unworked piece turned over has nothing to say.
    const fresh = rig(createGrindstone, sword());
    fresh.wheel(3);
    expect(remarks([fresh.press('KeyX')])).toEqual([]);
  });

  it('and at the vise, under the file', () => {
    const r = rig(createVise, sword());
    r.wheel(3);
    for (let k = 0; k < 4; k++) r.stroke();
    expect(remarks([r.press('KeyX')])).toEqual([OVER('file')]);
  });
});

// G4 (docs/18): nothing marked where the wheel bites; the only sparks in the game were the hammer's.
describe('the grindstone throws sparks where it bites', () => {
  /** Spun up, then pressed for `seconds` (wet or dry, light or bearing down), treading: the sparks thrown meanwhile. */
  function grindFor(seconds: number, opts: { wet?: boolean; press?: boolean; tread?: boolean; bear?: boolean } = {}) {
    const r = rig(createGrindstone);
    if (opts.wet) r.press('KeyT');
    let k = 0;
    const tread = () => {
      if (opts.tread !== false && (k++ * DT) % 0.85 < 0.4) r.held.add('Space');
      else r.held.delete('Space');
    };
    r.run(6, tread);
    r.sparks.length = 0;
    r.mouse.left = opts.press !== false;
    if (opts.bear) r.held.add('ShiftLeft');
    r.run(seconds, tread);
    return r.sparks;
  }
  const total = (sparks: { count: number }[]) => sparks.reduce((sum, s) => sum + s.count, 0);

  it('streams hot sparks off the rim at the contact, along the rim motion, about ten bursts a second', () => {
    const sparks = grindFor(2);
    expect(sparks.length).toBeGreaterThanOrEqual(15);
    expect(sparks.length).toBeLessThanOrEqual(21);
    for (const s of sparks) {
      // The rig's rim anchor is the origin with the axle along X and the rim's outward normal along Y.
      expect(s.at.length()).toBeLessThan(0.02);
      expect(s.tempK).toBeGreaterThanOrEqual(1400);
      expect(s.direction).toBeDefined();
      expect(Math.abs(s.direction!.dot(new Vector3(0, 1, 0)))).toBeLessThan(1e-9);
      expect(Math.abs(s.direction!.dot(new Vector3(1, 0, 0)))).toBeLessThan(1e-9);
    }
  });

  it('throws more bearing down, only a few wet, and none off the wheel or with it still', () => {
    const dry = total(grindFor(3));
    expect(dry).toBeGreaterThan(40);
    expect(total(grindFor(3, { bear: true }))).toBeGreaterThan(dry);
    expect(total(grindFor(3, { wet: true }))).toBeLessThan(dry / 3);
    expect(grindFor(3, { press: false })).toEqual([]);
    const still = rig(createGrindstone);
    still.mouse.left = true;
    still.run(2);
    expect(still.sparks).toEqual([]);
  });
});

it('a Journey keeps what the saw takes off, all of it, and Free forge says nothing of it', () => {
  const sawn = (keepsEnds: boolean) => {
    const r = rig(((deps: object) => createVise({ ...deps, keepsEnds } as never)) as never);
    r.press('Digit1');
    const before = forge.volumeM3(r.piece().shape);
    const seen: StationEffect[] = [];
    for (let k = 0; k < 40 && !seen.some((e) => e.type === 'remove'); k++) seen.push(...r.stroke());
    const off = seen.find((e): e is Extract<StationEffect, { type: 'offcut' }> => e.type === 'offcut');
    return { off, order: seen.map((e) => e.type), lost: before - forge.volumeM3(r.piece().shape) };
  };
  const journey = sawn(true);
  expect(journey.off!.lengthM * journey.off!.areaM2).toBeCloseTo(journey.lost, 9);
  expect(journey.order.indexOf('offcut')).toBeLessThan(journey.order.indexOf('remove'));
  const free = sawn(false);
  expect(free.lost).toBeCloseTo(journey.lost, 12);
  expect(free.off).toBeUndefined();
});
