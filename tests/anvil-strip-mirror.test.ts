/**
 * Round 3 item 3: the anvil's side-view strip turns end for end with G, as the 3D bar does (billetRig turns the bar
 * a half turn held by the tip), and marks its tip end. The anvil controller says which way round the bar lies; the
 * HUD mirrors everything in the strip but the power bar.
 */
import { describe, expect, it } from 'vitest';
import { PerspectiveCamera, Quaternion } from 'three';
import type { AnvilReadout } from '../src/contracts/presentation';
import type { SimSnapshot } from '../src/contracts/sim';
import type { StationId } from '../src/contracts/station';
import { createAnvil } from '../src/core/stations/anvil';
import { createEffects } from '../src/core/stations/effects';
import { createHands } from '../src/core/stations/hands';
import type { StationController, StationFrame } from '../src/core/stations/station';
import { createWorkpieceStore } from '../src/core/workpiece';
import { stationAt } from '../src/forge/bench';
import { projectRange } from '../src/forge/section';
import { createSimCore } from '../src/sim/simCore';
import { createHud } from '../src/ui';
import { STRIP_W, stripEnds, TIP_MARK_W } from '../src/ui/anvilDraw';
import { ANVIL_GEOMETRY } from '../src/world/layout';

/** The anvil controller against stand-ins, in the engine's frame order (as tests/anvil-regrip-cut.test.ts). */
function rig(end: 'tang' | 'tip') {
  const store = createWorkpieceStore();
  store.move('anvil');
  store.setGrip({ end, fromEndM: 0 });
  const snapshot: SimSnapshot = createSimCore().snapshot();
  snapshot.surfaceK.fill(1250);
  snapshot.coreK.fill(1250);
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
  const anvil = createAnvil({ world, billet, hammerRig: { pose() {}, hide() {} }, hands } as never);
  const idle = (id: StationId): StationController => ({
    id, enter() {}, exit() {}, release() {}, reset() {}, debugState: () => ({}), pose: () => null,
    step: () => ({ effects: [], pumping: false, walkSpeed: 0, camera: { anvilFocus: false, watchHearth: false } }),
    hud: () => ({ prompt: null, reticle: 'idle', charge01: null, anvil: null }),
  });
  const effects = createEffects({
    store, sim: { send() {}, latest: () => snapshot }, timeS: () => 0, remark() {}, flint() {}, landed() {}, newPiece() {},
  }, { roam: idle('roam'), anvil, inspect: idle('inspect'), vise: idle('vise'), grindstone: idle('grindstone') },
  { station: 'anvil', lit: true });
  const keys = { down: new Set<string>(), pressed: new Set<string>() };
  const input = {
    pressed: (code: string) => keys.pressed.has(code), held: (code: string) => keys.down.has(code),
    down: (code: string) => keys.down.has(code), look: () => ({ dx: 0, dy: 0 }),
    rightPressed: () => false, rightHeld: () => false, wheelDelta: () => 0, wheel: () => 0 as const,
    leftPressed: () => false, leftReleased: () => false, leftHeld: () => false,
  };
  const camera = new PerspectiveCamera();
  const frame = (): StationFrame => ({
    dtS: 1 / 60, timeS: 0, active: true, input: input as never, camera, target: null,
    piece: store.piece(), location: store.location(), lit: true, snapshot,
  });
  anvil.reset(store.piece());
  anvil.enter(frame(), 'roam');
  return {
    store,
    readout: () => anvil.hud(frame()).anvil as AnvilReadout,
    tick(down: string[] = [], pressed: string[] = []) {
      keys.down = new Set(down);
      keys.pressed = new Set(pressed);
      effects.apply(anvil.step(frame()).effects, frame);
      anvil.pose(frame());
    },
  };
}

describe('the anvil strip follows the grip (round 3)', () => {
  it('held by the tang it runs as it always has; G to the tip mirrors it, and G back again', () => {
    const r = rig('tang');
    expect(r.readout().mirrored).toBe(false);
    r.tick(['KeyG'], ['KeyG']);
    r.tick();
    expect(r.store.piece().grip.end).toBe('tip');
    expect(r.readout().mirrored).toBe(true);
    r.tick(['KeyG'], ['KeyG']);
    r.tick();
    expect(r.store.piece().grip.end).toBe('tang');
    expect(r.readout().mirrored).toBe(false);
  });

  /** Just enough DOM for `createHud`, with a canvas that records its transforms, fills and paths. */
  function fakeHud() {
    const calls: { op: string; args: number[]; transform: string }[] = [];
    let transform = 'identity';
    class Node {
      className = ''; textContent = ''; hidden = false; width = 0; height = 0;
      dataset: Record<string, string> = {}; style: Record<string, string> = {}; children: Node[] = [];
      constructor(readonly tag: string, readonly ownerDocument: unknown) {}
      get classList() { return { toggle() {}, remove() {}, add() {} }; }
      append(...nodes: Node[]) { this.children.push(...nodes); }
      replaceChildren(...nodes: Node[]) { this.children = nodes; }
      setAttribute() {}
      addEventListener() {}
      getContext() {
        const ctx: Record<string, unknown> = { fillStyle: '' };
        return new Proxy(ctx, {
          get: (t, k) => {
            if (k === 'setTransform') return (...a: number[]) => void (transform = a.join(',') === '1,0,0,1,0,0' ? 'identity' : a.join(','));
            if (k === 'fillRect' || k === 'moveTo' || k === 'lineTo') return (...a: number[]) => void calls.push({ op: k, args: a, transform });
            if (k === 'measureText') return () => ({ width: 10 });
            return k in t ? t[k as string] : () => {};
          },
          set: (t, k, v) => ((t[k as string] = v), true),
        });
      }
    }
    const doc = { createElement: (tag: string) => new Node(tag, doc), createElementNS: (_: string, tag: string) => new Node(tag, doc) };
    const root = new Node('div', doc);
    return { calls, root, hud: createHud(root as unknown as HTMLElement) };
  }

  it('the HUD mirrors the strip but not the power bar, and notches the tip end', () => {
    const r = rig('tip');
    const { calls, hud } = fakeHud();
    hud.setAnvil({ ...r.readout(), power: 0.5 });
    const mirror = `-1,0,0,1,${STRIP_W},0`;
    // The heat fills and the aim are drawn mirrored; the power bar's two fills last, the right way round.
    expect(calls.filter((c) => c.op === 'fillRect').slice(0, 5).every((c) => c.transform === mirror)).toBe(true);
    const power = calls.filter((c) => c.op === 'fillRect' && c.args[1] === 98);
    expect(power.map((c) => [c.args[0], c.args[2], c.transform])).toEqual([[4, 792, 'identity'], [4, 396, 'identity']]);
    // The notch at the tip end of the bar (x = 796 in the bar's own frame, mirrored to the left in the view).
    const notch = calls.find((c) => c.op === 'lineTo' && c.args[1] === TIP_MARK_W)!;
    expect(notch.transform).toBe(mirror);
    expect(notch.args[0]).toBeCloseTo(796, 6);

    const { calls: tang, hud: tangHud } = fakeHud();
    tangHud.setAnvil({ ...rig('tang').readout(), power: 0.5 });
    expect(tang.every((c) => c.transform === 'identity')).toBe(true);
  });

  // docs/18 U1: the strip's ends were marked only by a 10 px notch, and nothing said which was which.
  it('names the ends: tang left and tip right held by the tang, tip left and tang right held by the tip', () => {
    expect(stripEnds(false)).toEqual({ left: 'tang', right: 'tip' });
    expect(stripEnds(true)).toEqual({ left: 'tip', right: 'tang' });
    type Node = { className: string; textContent: string; children: Node[] };
    const find = (node: Node, name: string): Node | undefined =>
      node.className === name ? node : node.children.map((n) => find(n, name)).find(Boolean);
    for (const [end, words] of [['tang', ['tang', 'tip']], ['tip', ['tip', 'tang']]] as const) {
      const { root, hud } = fakeHud();
      hud.setAnvil({ ...rig(end).readout(), power: 0 });
      const ends = find(root as unknown as Node, 'ev-ends')!;
      expect(ends.children.map((n) => n.textContent), end).toEqual(words);
    }
  });
});
