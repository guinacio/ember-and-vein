/** The mine's small rules: what the air does to a flame, one stroke, ways out, the reticle on a hole, and how rock is drawn. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { WalkSpace } from '../src/contracts/place';
import { PLANES } from '../src/contracts/rock';
import { SITE } from '../src/contracts/site';
import { createAim, passes } from '../src/core/mine/aim';
import { AIR, bodyIn, flameIn } from '../src/core/mine/breath';
import { onRock, newPose } from '../src/core/mine/grips';
import { darkness } from '../src/core/mine/lamp';
import { behindLining, keepOffLining } from '../src/core/mine/lining';
import { contents } from '../src/core/mine/loads';
import { freshState, readState, saveState } from '../src/core/mine/state';
import { land, letFall, newSwing, stepSwing } from '../src/core/mine/swing';
import { CLIMB_M, ledgeAhead, shutIn } from '../src/core/mine/ways';
import { GROUND_IDS, layerLook, layerRow, stuffRow } from '../src/render/rock/grounds';
import { flameFalloff, nearFlame, underRock } from '../src/render/glsl';
import { createRockView } from '../src/render/rock';
import { createRockMaterial, createTimberMaterial } from '../src/render/rock/material';
import { rockChips } from '../src/render/rock/noise';
import { grooves, heapBuffers, outline, OWN_ROWS, rockGeometry } from '../src/render/rock/shapes';
import { heapShape } from '../src/rock/bodies';
import { buildAdit } from '../src/world/adit';
import { addMineLights, createFittings, createLampModel, createMineScene, foundTool, setDay } from '../src/world/mine';
import { STUFF } from '../src/contracts/stuff';
import { createRockCore } from '../src/rock';

describe('the flame', () => {
  it('sinks before the player suffers, and goes out before they faint', () => {
    const good = flameIn(20.9);
    expect(good).toMatchObject({ height01: 1, sooty01: 0, light01: 1 });
    // At the first mark it is a quarter shorter and already sooty, while breath is still easy.
    expect(flameIn(AIR.fresh).height01).toBeCloseTo(0.75, 2);
    expect(flameIn(AIR.fresh).sooty01).toBeGreaterThan(0.5);
    expect(bodyIn(AIR.fresh, 0)).toEqual({ breath01: 0, edges01: 0 });
    // A bead lights to 2 m where a good flame lights to 5: about a sixth of the light.
    expect(flameIn(16.5).light01).toBeLessThan(0.2);
    expect(flameIn(16.5).height01).toBeLessThan(0.35);
    expect(flameIn(15.4).height01).toBe(0);
    expect(bodyIn(15.4, 0).edges01).toBeGreaterThan(0.5);
  });

  it('only ever sinks as the air gets worse', () => {
    let last = flameIn(21);
    for (let o = 21; o > 14; o -= 0.1) {
      const now = flameIn(o);
      expect(now.height01).toBeLessThanOrEqual(last.height01 + 1e-9);
      expect(now.light01).toBeLessThanOrEqual(last.light01 + 1e-9);
      last = now;
    }
  });

  it('is wanted in the adit at any hour, and out of doors only at night', () => {
    expect(darkness('mine', 20, 12)).toBe(1);
    expect(darkness('smithy', 12, 12)).toBe(1);
    expect(darkness('smithy', 5, 12)).toBe(0);
    expect(darkness('smithy', 5, 23)).toBe(1);
    expect(darkness('smithy', 5, 3)).toBe(1);
  });
});

describe('the old lining', () => {
  const { line, linedToX, widthM, floorY } = SITE.adit;
  it('stops a body in the mine, though the rock has open space behind it', () => {
    for (const [x, z] of [[13.97, 4.66], [13.75, 4.5], [14.4, 4.55]] as const) expect(behindLining(x, z), `${x}, ${z}`).toBe(true);
    for (let at = 0; at <= 1; at += 0.1) expect(behindLining(line[1][0] + (line[2][0] - line[1][0]) * at, line[1][1] + (line[2][1] - line[1][1]) * at)).toBe(false);
    expect(behindLining(linedToX + 0.01, 4.5), 'from there on the rock itself does').toBe(false);
  });
  it('stops the lamp a hand holds out, and leaves it where there is room', () => {
    const held = { x: 13.9, y: floorY + 1.3, z: 4.6 }, free = { x: 13.8, z: 6.1 }, yard = { x: 5, z: 1 };
    keepOffLining(held, 0.2);
    const [ax, az] = line[1], [bx, bz] = line[2], long = Math.hypot(bx - ax, bz - az);
    expect(Math.abs((held.x - ax) * (bz - az) - (held.z - az) * (bx - ax)) / long).toBeCloseTo(widthM / 2 - 0.2, 6);
    expect(held.y).toBe(floorY + 1.3);
    for (const one of [free, yard]) {
      const was = { ...one };
      keepOffLining(one, 0.2);
      expect(one).toEqual(was);
    }
  });
});

describe('the light of the flame', () => {
  const lamp = addMineLights({ mine: new THREE.Scene(), smithy: new THREE.Scene() }).lamp.mine;
  const at = (distanceM: number) => flameFalloff(distanceM, lamp.decay);
  it('leaves the stone to be seen a hand\'s breadth from it, and the far wall as bright as ever', () => {
    for (const nearM of [0.12, 0.16, 0.3]) expect(at(nearM) / at(3.5), `${nearM} m`).toBeLessThan(9);
    for (const farM of [3, 4, 8]) expect(at(farM) / farM ** -lamp.decay, `${farM} m`).toBeGreaterThan(0.985);
  });
  it('falls on rock, on timber and on the lamp itself in that way', () => {
    const { vertexShader, fragmentShader } = THREE.ShaderLib.standard;
    const iron = (createLampModel().object.children as THREE.Mesh[]).map(({ material }) => material as THREE.Material).filter((material) => material instanceof THREE.MeshStandardMaterial);
    expect(iron.length).toBeGreaterThan(0);
    for (const material of [createRockMaterial(), createTimberMaterial(0xffffff, 0), ...iron]) {
      const shader = { uniforms: {}, vertexShader, fragmentShader };
      material.onBeforeCompile(shader as never, null as never);
      expect(shader.fragmentShader, material.name).toContain('lightDistance * lightDistance + ');
    }
    expect(nearFlame(fragmentShader)).not.toContain('#include <lights_pars_begin>');
  });
  it('is all the light there is inside the hill: rock, timber and lining leave the day behind', () => {
    const { vertexShader, fragmentShader } = THREE.ShaderLib.standard;
    const lining = buildAdit().children.map((one) => (one as THREE.Mesh).material as THREE.Material);
    expect(lining).toHaveLength(2);
    for (const material of [createRockMaterial(), createTimberMaterial(0xffffff, 0), ...lining]) {
      const shader = { uniforms: {}, vertexShader, fragmentShader };
      material.onBeforeCompile(shader as never, null as never);
      expect(shader.fragmentShader).toContain('directLight.color *= day01;');
      expect(shader.fragmentShader).toContain('reflectedLight.indirectDiffuse *= day01;');
      // Three looks into the sun's shadow only where the light is there.
      expect(shader.fragmentShader).toMatch(/directLight\.visible = day01 > \.3;[^]*directLight\.visible && receiveShadow \) \? getShadow\( directionalShadowMap/);
    }
    expect(underRock(fragmentShader)).not.toContain('#include <lights_fragment_begin>');
  });
  it('is not the only light at the mouth by day, and nearly so by night', () => {
    const scene = createMineScene(), day = scene.getObjectByName('mine:day') as THREE.PointLight, view = (scene.getObjectByName('mine:outdoors') as THREE.Mesh).material as THREE.MeshBasicMaterial;
    setDay(scene, 1);
    const [light, sky] = [day.intensity, view.color.r];
    setDay(scene, 0);
    expect(day.intensity / light).toBeLessThan(0.2);
    expect(view.color.r / sky).toBeLessThan(0.2);
    expect(day.intensity, 'a light that goes out would change every shader').toBeGreaterThan(0);
  });
});

describe('a stroke', () => {
  const run = (swing: ReturnType<typeof newSwing>, s: number, windup = 0) => {
    for (let t = 0; t < s - 1e-9; t += 0.005) stepSwing(swing, 0.005, windup);
  };
  it('follows the arm back, and is on the rock in the very frame the rock answers', () => {
    const swing = newSwing();
    run(swing, 0.3, 0.6);
    expect(swing).toMatchObject({ phase: 'rest', lift: 0.6, reach: 0 });
    letFall(swing);
    run(swing, 0.02);
    expect(swing.reach).toBeLessThan(0.5);
    land(swing, false);
    expect(swing.reach).toBe(1);
    run(swing, 0.05);
    expect(swing.reach, 'it bites').toBe(1);
    run(swing, 0.4);
    expect(swing).toMatchObject({ phase: 'rest', lift: 0, reach: 0 });
  });
  it('springs back at once from rock it cannot bite', () => {
    const bit = newSwing(), bounced = newSwing();
    land(bit, false);
    land(bounced, true);
    run(bit, 0.1);
    run(bounced, 0.1);
    expect(bounced.reach).toBeLessThan(0.6);
    expect(bit.reach).toBeGreaterThan(0.9);
    expect(bounced.lift, 'thrown up').toBeGreaterThan(0.2);
  });
  it('comes back by itself when nothing answers', () => {
    const swing = newSwing();
    letFall(swing);
    run(swing, 1);
    expect(swing.phase).toBe('rest');
  });
  it('puts the working end on the point, driving the way it was swung', () => {
    const tip = new THREE.Vector3(0.2, 0.012, 0), at = new THREE.Vector3(20, 1, 5), into = new THREE.Vector3(1, -0.2, 0.1).normalize();
    const { position, quaternion } = onRock(newPose(), tip, at, into, new THREE.Vector3(18.6, 1.3, 5.2));
    expect(tip.clone().applyQuaternion(quaternion).add(position).distanceTo(at)).toBeLessThan(1e-6);
    expect(new THREE.Vector3(1, 0, 0).applyQuaternion(quaternion).dot(into)).toBeCloseTo(1, 6);
    // The handle comes back to the hands, not away from them.
    expect(new THREE.Vector3(0, 0, 1).applyQuaternion(quaternion).x).toBeLessThan(0);
  });
});

/** A floor given by a height for each point, with a roof over it. */
const ground = (height: (x: number, z: number) => number, roof = Infinity): WalkSpace => ({
  floorAt: (x, z, fromY) => (height(x, z) <= fromY + 0.3 + 1e-9 ? height(x, z) : null),
  blocked: (x, z, y, tall) => {
    for (const [dx, dz] of [[0, 0], [0.24, 0], [-0.24, 0], [0, 0.24], [0, -0.24]] as const) if (height(x + dx, z + dz) > y + 0.3 + 1e-9) return true;
    return y + tall > roof;
  },
});
describe('ways out', () => {
  const pit = (deep: number) => (x: number, z: number) => (Math.abs(x) < 0.6 && Math.abs(z) < 0.6 ? -deep : 0);
  const inPit = (deep: number) => ({ x: 0.3, y: -deep, z: 0 });
  const EAST = -Math.PI / 2;
  it('climbs a side no higher than the arms reach, and no higher', () => {
    expect(ledgeAhead(ground(pit(1.2)), inPit(1.2), EAST)).toMatchObject({ y: 0 });
    expect(ledgeAhead(ground(pit(CLIMB_M + 0.1)), inPit(CLIMB_M + 0.1), EAST)).toBeNull();
    expect(ledgeAhead(ground(pit(0.2)), inPit(0.2), EAST), 'a step is only walked up').toBeNull();
    expect(ledgeAhead(ground(pit(1.2), 0.9), inPit(1.2), EAST), 'no room under the roof').toBeNull();
  });
  it('knows a pit from open ground, and one that can be climbed from one that cannot', () => {
    expect(shutIn(ground(() => 0), { x: 0, y: 0, z: 0 })).toBeNull();
    expect(shutIn(ground(pit(1.2)), { x: 0, y: -1.2, z: 0 })).toEqual({ climbs: true });
    expect(shutIn(ground(pit(2)), { x: 0, y: -2, z: 0 })).toEqual({ climbs: false });
  });
  describe('of a drift, whose way out is known', () => {
    /** 1.6 m wide and as long as asked, in rock; `heapAt`: a pile in it that fills it to the roof but for its foot. */
    const drift = (lengthM: number, heapAt = NaN) => ground((x, z) => {
      if (x < 0 || x > lengthM || Math.abs(z) > 0.8) return Infinity;
      const near = Math.abs(x - heapAt);
      return near < 0.5 ? Infinity : near < 1.2 ? 0.8 : 0;
    });
    const isOut = ({ x }: { x: number }) => x < 1;
    const at = (x: number) => ({ x, y: 0, z: 0 });
    it('sees that it lies open, however small the drift', () => {
      for (const x of [1.5, 3, 5.6]) expect(shutIn(drift(6), at(x), isOut), `at ${x}`).toBeNull();
      expect(shutIn(drift(40), at(39), isOut)).toBeNull();
    });
    it('sees that it is closed, however long, and that the foot of the pile is no way out', () => {
      for (const lengthM of [8, 40]) expect(shutIn(drift(lengthM, 3), at(6), isOut)).toEqual({ climbs: false });
    });
  });
});

describe('the reticle on a hole', () => {
  it('finds how near the line of sight passes to a wedge that stands out of the rock', () => {
    const eye = new THREE.Vector3(0, 1.6, 0), wedge = [new THREE.Vector3(1.4, 1.63, 0), new THREE.Vector3(1.5, 1.63, 0)] as const;
    const { alongM, besideM } = passes(eye, new THREE.Vector3(1, 0, 0), ...wedge);
    expect(besideM).toBeCloseTo(0.03, 6);
    expect(alongM).toBeGreaterThan(1.39);
    expect(passes(eye, new THREE.Vector3(-1, 0, 0), ...wedge).besideM, 'behind the back').toBeGreaterThan(1);
  });
});

describe('what the mine remembers', () => {
  it('is saved as it was at that moment, whatever happens before the save is written', () => {
    const state = freshState();
    state.black = { why: 'Morning.', under: { place: 'mine', at: [19.6, 2, 5.2] } };
    state.lampOut = true;
    const saved = saveState(state);
    // The player wakes and lights the lamp while the rock is still answering.
    state.black = null;
    state.lampOut = false;
    expect(readState(saved)).toEqual({ black: { why: 'Morning.', under: { place: 'mine', at: [19.6, 2, 5.2] } }, lampOut: true });
  });
});

describe('the feathers of a wedge', () => {
  /** Which way each pair is spread, for wedged holes at these points of a face that looks west. */
  const spreads = (...at: [y: number, z: number][]) => {
    const fittings = createFittings();
    fittings.setHoles(at.map(([y, z], id) => ({ id, at: [20, y, z], dir: [1, 0, 0], depthM: 0.2, radiusM: 0.014, wedge: { load01: 0.3, bentRad: 0 } })));
    const feathers = fittings.group.getObjectByName('feathers') as THREE.InstancedMesh, matrix = new THREE.Matrix4();
    return at.map((_, i) => {
      feathers.getMatrixAt(i, matrix);
      return new THREE.Vector3().setFromMatrixColumn(matrix, 1).toArray().map((v) => Math.round(Math.abs(v) * 100) / 100);
    });
  };
  it('press against the two halves that are to part, along the bed and up the wall', () => {
    expect(spreads([1.4, 5], [1.4, 5.2])).toEqual([[0, 1, 0], [0, 1, 0]]);
    expect(spreads([1.4, 5], [1.6, 5])).toEqual([[0, 0, 1], [0, 0, 1]]);
    expect(spreads([1.4, 5], [1.55, 5.15], [1.7, 5.3])[1], 'aslant').toEqual([0, 0.71, 0.71]);
  });
  it('lie as they always did round a wedge that stands alone', () => {
    expect(spreads([1.4, 5])).toEqual([[0, 1, 0]]);
    expect(spreads([0.3, 5], [1.6, 5]), 'too far apart to be one line').toEqual([[0, 1, 0], [0, 1, 0]]);
  });
});

describe('what the mine leaves out of a picture', () => {
  it('is never timber or a hole that is in view, wherever they are set next', () => {
    const fittings = createFittings();
    const setAt = (x: number) => {
      fittings.setProps([{ id: 1, at: [x, 0, 5], yaw: 0, kind: 'set', heightM: 1.9, widthM: 1.4, thicknessM: 0.14, wood: 'larch', moisture01: 0.2, tight01: 0.5, load01: 0 }]);
      fittings.setHoles([{ id: 1, at: [x, 1.4, 4], dir: [0, 0, -1], depthM: 0.2, radiusM: 0.014, wedge: { load01: 0, bentRad: 0 } }]);
      fittings.setFires([{ at: [x, 0, 5], heat01: 1 }]);
    };
    const parts = fittings.group.children as THREE.InstancedMesh[], matrix = new THREE.Matrix4(), corner = new THREE.Vector3();
    for (const x of [14, 60]) {
      setAt(x);
      for (const [n, part] of parts.entries()) {
        expect(part.count, `kind ${n}`).toBeGreaterThan(0);
        const points = part.geometry.getAttribute('position');
        for (let i = 0; i < part.count; i++) for (let p = 0; p < points.count; p++) {
          part.getMatrixAt(i, matrix);
          expect(part.boundingSphere!.distanceToPoint(corner.fromBufferAttribute(points, p).applyMatrix4(matrix)), `kind ${n} at ${x}`).toBeLessThan(1e-3);
        }
      }
    }
  });
  it('is the shadow of a part of a found tool that another part throws already', () => {
    for (const [thing, shadows] of [['hammer', 2], ['sledge', 2], ['pryBar', 1], ['compass', 1]] as const) {
      const tool = foundTool(thing)!, parts: THREE.Mesh[] = [];
      tool.traverse((part) => void (part instanceof THREE.Mesh && parts.push(part)));
      const boxOf = (part: THREE.Mesh) => new THREE.Box3().setFromObject(part);
      const thrown = parts.filter((part) => part.castShadow).map((part) => boxOf(part).expandByScalar(0.002));
      expect(thrown, thing).toHaveLength(shadows);
      for (const part of parts) expect(thrown.some((shadow) => shadow.containsBox(boxOf(part))), `${thing}: ${parts.indexOf(part)}`).toBe(true);
    }
  });
  it('is no more than its own space round the parts of a long tool: what lies beside the handle can be aimed at', () => {
    foundTool('sledge')!.traverse((part) => {
      if (!(part instanceof THREE.Mesh)) return;
      const { x, z } = new THREE.Box3().setFromObject(part).getSize(new THREE.Vector3());
      expect(Math.min(x, z)).toBeLessThan(0.07);
    });
  });
  it('is the shadow of rock far from the lamp', () => {
    const core = createRockCore({ scene: 'hill', drillGain: 1 });
    core.handle({ type: 'player', at: [19, 0, 5.2], heightM: 1.75, lampLit: true });
    const view = createRockView();
    view.apply(core.snapshot(), core.hello().layers);
    const chunks = view.solid.children as THREE.Mesh[], corner = new THREE.Vector3();
    const nearestM = (chunk: THREE.Mesh, to: THREE.Vector3) => {
      const points = chunk.geometry.getAttribute('position');
      let least = Infinity;
      for (let p = 0; p < points.count; p++) least = Math.min(least, corner.fromBufferAttribute(points, p).distanceTo(to));
      return least;
    };
    const lamp = new THREE.Vector3(19, 1, 5.2);
    view.seenFrom('mine', lamp);
    const dark = chunks.filter((chunk) => !chunk.castShadow);
    expect(dark.length).toBeGreaterThan(3);
    expect(dark.length).toBeLessThan(chunks.length);
    for (const chunk of dark) expect(nearestM(chunk, lamp)).toBeGreaterThan(6.9);
    // Out of the adit the drift is seen, but there only the sun throws shadows.
    view.seenFrom('smithy', new THREE.Vector3(13.4, 1.7, 6.4));
    const drift = chunks.filter((chunk) => chunk.visible && (chunk.userData.chunk as { key: number[] }).key[0]! >= 3);
    expect(drift.length).toBeGreaterThan(1);
    expect(drift.some((chunk) => chunk.castShadow)).toBe(false);
    // Most of it is hidden, and costs nothing drawn after what hides it.
    expect(drift.every((chunk) => chunk.renderOrder > 0)).toBe(true);
  });
});

describe('a point out before the rock', () => {
  it('is as far off as asked, or in a narrow slot the middle of it', () => {
    const solid = new THREE.Group();
    const wallAt = (x: number) => {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(1, 4, 4));
      wall.position.x = x;
      solid.add(wall);
      solid.updateMatrixWorld(true);
    };
    const aim = createAim({ rock: {}, camera: new THREE.PerspectiveCamera() } as never, { solid, group: solid } as never);
    const face = { at: [1, 1, 0], normal: [-1, 0, 0] } as never;
    wallAt(1.5);
    expect(aim.before(face, 0.25)[0]).toBeCloseTo(0.75, 1);
    wallAt(0.2);
    expect(aim.before(face, 0.25)[0], 'the far side is 0.3 m away').toBeCloseTo(0.85, 1);
  });
});

describe('a found tool', () => {
  it('lies lengthwise about its middle on the ground, no wider than a hand\'s breadth or two', () => {
    for (const thing of ['hammer', 'sledge', 'pryBar']) {
      const box = new THREE.Box3().setFromObject(foundTool(thing)!), size = box.getSize(new THREE.Vector3());
      expect(size.x, thing).toBeGreaterThan(1.8 * size.z);
      expect(size.z, thing).toBeLessThan(0.2);
      expect(Math.abs(box.min.x + box.max.x), thing).toBeLessThan(0.15);
      expect(box.min.y, thing).toBeGreaterThan(-0.005);
    }
  });
  it('is a straight bar, foot and all, if it is the pry bar', () => {
    expect(new THREE.Box3().setFromObject(foundTool('pryBar')!).getSize(new THREE.Vector3()).z).toBeLessThan(0.04);
  });
});

describe('picking a face of rock', () => {
  it('finds just what a search of every triangle finds', () => {
    const core = createRockCore({ scene: 'hill', drillGain: 1 });
    core.handle({ type: 'player', at: [19, 0, 5.2], heightM: 1.75, lampLit: true });
    const view = createRockView();
    view.apply(core.snapshot(), core.hello().layers);
    view.group.updateMatrixWorld(true);
    const ray = new THREE.Raycaster();
    ray.far = 2.2;
    const slow: THREE.Intersection[] = [];
    let met = 0;
    for (let i = 0; i < 400; i++) {
      const dir = new THREE.Vector3(Math.sin(i * 1.7), Math.sin(i * 0.61) * 0.9, Math.cos(i * 1.7)).normalize();
      ray.set(new THREE.Vector3(16 + (i % 40) * 0.1, 0.4 + (i % 7) * 0.2, 5.2 + Math.sin(i) * 0.5), dir);
      const fast = ray.intersectObject(view.solid, true)[0];
      slow.length = 0;
      for (const mesh of view.solid.children) THREE.Mesh.prototype.raycast.call(mesh as THREE.Mesh, ray, slow);
      slow.sort((a, b) => a.distance - b.distance);
      expect(fast?.distance ?? null, `ray ${i}`).toEqual(slow[0] ? expect.closeTo(slow[0].distance, 6) : null);
      if (!fast) continue;
      met++;
      expect(fast.face!.normal.dot(slow[0]!.face!.normal)).toBeGreaterThan(0.5);
    }
    expect(met).toBeGreaterThan(200);
  });
});

describe('how rock is drawn', () => {
  /** A square face of a block, side `m`, as two triangles; `block` and `plane` are theirs. */
  const square = (m: number, atX: number) => [[0, 0], [m, 0], [m, m], [0, 0], [m, m], [0, m]].flatMap(([x, y]) => [atX + x!, y!, 0]);
  const flat = (positions: number[], blocks: number[]) => ({
    positions: new Float32Array(positions), normals: new Float32Array(positions.map((_, i) => (i % 3 === 2 ? 1 : 0))), ground: new Uint8Array((positions.length / 3) * 4),
    planes: new Uint8Array(blocks.length).fill(PLANES.indexOf('bed')), blocks: new Uint32Array(blocks),
  });
  const nearest = (edges: Uint16Array, triangle: number, weights: readonly number[]) =>
    Math.min(...[0, 1, 2].map((k) => weights.reduce((sum, w, corner) => sum + w * edges[(triangle * 3 + corner) * 4 + k]!, 0))) * 4 / 65535;

  it('outlines the face of a block and not the triangles it is cut into', () => {
    const edges = outline(flat(square(0.4, 0), [7, 7]));
    // The middle of the square lies on the diagonal, and 0.2 m from every side.
    expect(nearest(edges, 0, [0.5, 0, 0.5])).toBeCloseTo(0.2, 3);
    expect(nearest(edges, 0, [0.5, 0.5, 0]), 'on the side itself').toBeCloseTo(0, 3);
    expect(edges[3]! & 7).toBe(PLANES.indexOf('bed'));
  });
  it('shows the joint between two blocks that lie flush', () => {
    const edges = outline(flat([...square(0.4, 0), ...square(0.4, 0.4)], [7, 7, 8, 8]));
    expect(nearest(edges, 0, [0, 0.5, 0.5])).toBeCloseTo(0, 3);
    const whole = outline(flat([...square(0.4, 0), ...square(0.4, 0.4)], [7, 7, 7, 7]));
    expect(nearest(whole, 0, [0, 0.5, 0.5]), 'one block has none there').toBeGreaterThan(0.1);
  });
  it('draws no line where one chunk ends and the next begins', () => {
    const edges = outline({ ...flat(square(0.4, 3.6), [7, 7]), key: [0, 0, 0] });
    expect(nearest(edges, 0, [0, 0.5, 0.5]), 'at x = 4').toBeGreaterThan(0.1);
  });
  it('knows from the core\'s rims how deep in a crack each corner lies, and lights a rim beside a crack as the face', () => {
    const core = createRockCore({ scene: 'hill', drillGain: 1 });
    core.handle({ type: 'player', at: [19, 0, 5.2], heightM: 1.75, lampLit: true });
    const chunk = core.snapshot().chunks.find(({ planes, positions }) => planes.length > 400 && positions[0]! > 16)!;
    const deep = grooves(chunk), lit = rockGeometry(chunk, OWN_ROWS).getAttribute('normal').array;
    expect(deep[0]).toBe(0);
    let bottoms = 0, leaning = 0;
    for (let t = 0; t < chunk.planes.length; t++) {
      const corners = [...deep.subarray(t * 3, t * 3 + 3)];
      if (Math.max(...corners) < 250) continue;
      bottoms++;
      // The flat it belongs to is the last triangle before it that lies in no crack.
      let flat = t;
      while (Math.max(deep[flat * 3]!, deep[flat * 3 + 1]!, deep[flat * 3 + 2]!) > 0) flat--;
      if ([0, 1, 2].reduce((sum, k) => sum + lit[flat * 9 + k]! * lit[t * 9 + k]!, 0) < 0.995) leaning++;
    }
    expect(bottoms / chunk.planes.length).toBeGreaterThan(0.2);
    expect(leaning).toBe(0);
  });
  it('is chipped alike from one end of its pattern into the next', () => {
    const { data, width: n } = rockChips().image as { data: Uint8Array; width: number };
    const jump = (x: number, next: number) => {
      let sum = 0;
      for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) for (let k = 0; k < 4; k++) sum += Math.abs(data[((z * n + y) * n + x) * 4 + k]! - data[((z * n + y) * n + next) * 4 + k]!);
      return sum;
    };
    expect(jump(n - 1, 0)).toBeLessThan(1.4 * jump(n / 2, n / 2 + 1));
  });
  it('has a look for all stony stuff, and tells ground nobody has drawn from nothing', () => {
    for (const [stuff, { is }] of Object.entries(STUFF)) if (['ore', 'rock', 'earth'].includes(is)) expect(GROUND_IDS[stuffRow(stuff)], stuff).not.toBe('rubble');
    expect(layerLook('something new')).toBe(layerLook('rubble'));
    for (const layer of createRockCore({ scene: 'hill', drillGain: 1 }).hello().layers) expect(GROUND_IDS[layerRow(layer)], layer).toBe(layer);
  });
  it('draws a heap as large as its mass, standing on the ground, the same each time', () => {
    const size = (massKg: number) => {
      const { positions } = heapBuffers({ hematite: massKg }, 3);
      const box = new THREE.Box3().setFromArray(positions);
      expect(box.min.y).toBeGreaterThanOrEqual(0);
      expect(box.min.y).toBeLessThan(0.02);
      return box.max.x - box.min.x;
    };
    expect(size(80) / size(10)).toBeCloseTo(2, 0);
    expect(heapBuffers({ rubble: 20 }, 5)).toEqual(heapBuffers({ rubble: 20 }, 5));
    expect(heapBuffers({ rubble: 400 }, 5).planes.length).toBeLessThan(1000);
    expect(contents({ clay: 7, bogIron: 12 })).toBe('bog iron and clay');
  });
  it('lets turf grow on the bog and on nothing that was dug there: peat is brown wherever it lies', () => {
    const { vertexShader, fragmentShader } = THREE.ShaderLib.standard, shader = { uniforms: {}, vertexShader, fragmentShader };
    createRockMaterial().onBeforeCompile(shader as never, null as never);
    expect(shader.fragmentShader).toContain(`if (vRow == ${layerRow('bog')} &&`);
    for (const stuff of Object.keys(STUFF)) expect(stuffRow(stuff), stuff).not.toBe(layerRow('bog'));
  });
  it('draws a load of peat as crumbs, of stone as stones, and of sand as one slope', () => {
    /** How far across the largest piece is, as a share of the heap, and how many there are. */
    const pieces = (kg: Record<string, number>) => {
      const { positions, blocks } = heapBuffers(kg, 3), whole = new THREE.Box3().setFromArray(positions), each = new Map<number, THREE.Box3>(), at = new THREE.Vector3();
      blocks!.forEach((block, t) => {
        if (!each.has(block)) each.set(block, new THREE.Box3());
        for (let k = 0; k < 3; k++) each.get(block)!.expandByPoint(at.fromArray(positions, (t * 3 + k) * 3));
      });
      each.delete(0);
      const across = (box: THREE.Box3) => box.max.x - box.min.x;
      return { count: each.size, largest: Math.max(0, ...[...each.values()].map(across)) / across(whole) };
    };
    const peat = pieces({ peat: 12 }), stone = pieces({ hematite: 25 });
    expect(peat.count).toBeGreaterThan(40);
    expect(peat.largest).toBeLessThan(0.25);
    expect(stone.largest).toBeGreaterThan(peat.largest);
    expect(pieces({ sand: 12 }).count).toBe(0);
  });
  it.each([5, 40, 600])('draws a heap of %d kg as the cone it is walked on as', (massKg) => {
    const mesh = new THREE.Mesh(rockGeometry(heapBuffers({ limestone: massKg }, 1), OWN_ROWS), new THREE.MeshBasicMaterial());
    const { radiusM, heightM } = heapShape({ limestone: massKg });
    const rays = [0.2, 0.4, 0.6, 0.8].flatMap((out01) => Array.from({ length: 24 }, (_, i) => {
      const at = new THREE.Vector3(Math.cos(i * Math.PI / 12) * out01 * radiusM, 9, Math.sin(i * Math.PI / 12) * out01 * radiusM);
      const top = new THREE.Raycaster(at, new THREE.Vector3(0, -1, 0)).intersectObject(mesh)[0]?.point.y ?? 0;
      return top / heightM - (1 - out01);
    }));
    expect(Math.abs(rays.reduce((sum, off) => sum + off, 0) / rays.length), 'on the whole, as shares of its height').toBeLessThan(0.15);
    const box = new THREE.Box3().setFromObject(mesh);
    expect(box.max.x / radiusM).toBeGreaterThan(0.85);
    expect(box.max.x / radiusM).toBeLessThan(1.2);
  });
});
