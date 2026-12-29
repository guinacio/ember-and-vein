/**
 * A smith who makes a Journey's pieces by the anvil's own rules: each blow lies on the anvil as the contact solver has it
 * and is struck by the forge, an eye is punched and drifted, a part comes off on the hardy, and steel is hardened by the
 * heat core. No shape is written by hand. Only the fire is left out: the metal is always at a good heat.
 */
import type { BilletShape, HammerKind, Pattern } from '../../src/contracts/billet';
import { BILLET, TEMP_K } from '../../src/contracts/constants';
import type { BarPose } from '../../src/contracts/handling';
import type { Composition, PieceItem } from '../../src/contracts/item';
import type { Eye, Grip } from '../../src/contracts/workpiece';
import { atRest, endPiece } from '../../src/core/stations/history';
import { newPiece } from '../../src/core/workpiece';
import { forge } from '../../src/forge';
import { ironHardness } from '../../src/forge/chemistry';
import { cutOnHardy, driftEye, punchEye } from '../../src/forge/hotWork';
import { HANDLE_TO, measure } from '../../src/forge/patterns';
import { CRACK_SEEN } from '../../src/game/breaking';
import { solveContact } from '../../src/game/contact';
import { HORN_HOME } from '../../src/game/pose';
import { turnOf } from '../../src/game/spine';
import { blowOn } from '../../src/game/stations/anvil';
import { SimEngine } from '../../src/sim/simCore';
import { ANVIL_GEOMETRY as ANVIL } from '../../src/world/layout';
import { cloneShape } from './smith';

const N = BILLET.stations;
const FLAT = 0, ON_EDGE = Math.PI / 2;

export function smith(iron: Composition, stock = { lengthM: 0.3, widthM: 0.024, thicknessM: 0.024 }, tempK = 1350) {
  let shape = forge.createStock(stock);
  let eyes: Eye[] = [];
  let guide: Pattern | null = null;
  let grip: Grip = { end: 'tang', fromEndM: 0 };
  let crack = new Float32Array(N);
  let blows = 0;
  const state = () => ({
    surfaceK: new Float32Array(N).fill(tempK), coreK: new Float32Array(N).fill(tempK), workHardening: new Float32Array(N), crack, composition: iron,
  });
  /** The bar pushed along until the aim is over the middle of the face. */
  const over = (atM: number): BarPose => {
    const fromHand = grip.end === 'tang' ? atM : forge.lengthM(shape) - atM;
    return { x: Math.min(0.12, Math.max(-0.8, (ANVIL.face.x0 + ANVIL.face.x1) / 2 - fromHand)), z: 0, tiltRad: 0 };
  };
  const blow = (onto: BilletShape, atM: number, rollRad: number, energyJ: number, kind: HammerKind = 'face', yawRad = 0, pose = over(atM), acrossM = 0) => {
    const contact = solveContact(onto, grip, pose, rollRad, ANVIL);
    return forge.applyStrike(onto, state(), blowOn({ shape: onto, anvil: ANVIL, journey: true }, { grip, pose, rollRad }, contact, { aimM: atM, acrossM, kind, yawRad }, energyJ), iron.c);
  };
  const strike = (...how: Parameters<typeof blow> extends [unknown, ...infer Rest] ? Rest : never) => {
    const { damage, partAt, partCause } = blow(shape, ...how);
    if (damage) crack = crack.map((c, i) => c + damage[i]!);
    if (partAt !== undefined) throw new Error(`It came apart at station ${partAt}: ${partCause}`);
    blows++;
  };
  const middleM = (i: number) => shape.ds.subarray(0, i).reduce((sum, ds) => sum + ds, 0) + shape.ds[i]! / 2;

  /** Back to the fire: what has not yet opened to a crack anneals out there, as in the heat core (`sim/damage.ts`). */
  const reheat = () => void (crack = crack.map((c) => (c < CRACK_SEEN ? 0 : c)));

  return {
    shape: () => shape, eyes: () => eyes, crack: () => crack, blows: () => blows, fit: () => (guide ? measure(shape, guide).fit : 0),
    middleM, strike, reheat,
    /** Draws the bar toward a guide, up and down it, each time with the blow that does most there. */
    drawTo(pattern: Pattern, { passes = 12, from = HANDLE_TO + 1, enough = 0.95 } = {}) {
      guide = pattern;
      const off = (one: BilletShape) => measure(one, pattern).squaredError;
      for (let pass = 0; pass < passes && measure(shape, pattern).fit < enough; pass++) {
        const before = off(shape);
        reheat();
        for (let i = N - 1; i >= from; i -= 2) for (const roll of [FLAT, ON_EDGE]) {
          let best = off(shape), how: [number, HammerKind, number] | null = null;
          for (const [kind, yaw] of [['face', 0], ['peen', 0], ['peen', Math.PI / 2]] as const) for (const energyJ of [25, 60, 90]) {
            const tried = cloneShape(shape);
            blow(tried, middleM(i), roll, energyJ, kind, yaw);
            if (off(tried) < best - 1e-6) [best, how] = [off(tried), [energyJ, kind, yaw]];
          }
          if (how) strike(middleM(i), roll, ...how);
        }
        if (off(shape) > before * 0.98) break;
      }
    },
    /** The other end into the tongs: what was the handle can be worked now. */
    regrip: () => void (grip = { end: grip.end === 'tang' ? 'tip' : 'tang', fromEndM: 0 }),
    /** Hangs `pastM` of the free end over the heel, or past the horn, and strikes near its end until the bar has turned by `rad`. */
    bend(pastM: number, rad: number, { rollRad = FLAT, horn = false, energyJ = 40 } = {}) {
      const lengthM = forge.lengthM(shape);
      const pose: BarPose = horn ? { ...HORN_HOME, z: lengthM - pastM } : { x: ANVIL.face.x1 - (lengthM - pastM), z: 0, tiltRad: 0 };
      const atM = grip.end === 'tang' ? lengthM - 0.01 : 0.01;
      let n = 0;
      for (; turnOf(shape) < rad && n < 60; n++) strike(atM, rollRad, energyJ, 'face', 0, pose);
      return n;
    },
    /** Punched from both sides `atM` from the tang, and perhaps drifted. */
    eye(atM: number, drifted = false) {
      const drive = (tool: typeof punchEye, rollRad: number, until: string) => {
        for (let n = 0; n < 80; n++) {
          const out = tool(shape, state(), eyes, { atM, rollRad, energyJ: 90, acrossM: 0 }, iron.c);
          if ('blocked' in out) throw new Error(out.blocked);
          eyes = out.eyes;
          crack = crack.map((c, i) => c + out.damage[i]!);
          blows++;
          if (out.said === until) return;
        }
        throw new Error(`The eye was not ${until}`);
      };
      drive(punchEye, FLAT, 'solid');
      drive(punchEye, Math.PI, 'through');
      if (drifted) drive(driftEye, Math.PI, 'full');
    },
    /** Parts the bar on the hardy, `atM` from the tang, and keeps the end named. */
    part(atM: number, keep: 'tang' | 'tip') {
      for (let depthM = 0, n = 0, parts = false; !parts; n++) {
        ({ depthM, parts } = cutOnHardy(shape, state(), { atM, rollRad: FLAT, energyJ: 90 }, depthM, iron.c));
        if (n > 60) throw new Error('It would not part');
      }
      const end = endPiece({ ...newPiece(), shape, ...(eyes.length ? { eyes } : {}) }, atM, keep);
      if (!end) throw new Error('Too little would be left');
      shape = end.piece.shape;
      eyes = end.piece.eyes ?? [];
      crack = Float32Array.from(end.source, (i) => crack[i]!);
    },
    reshape: (change: (was: BilletShape) => BilletShape) => void (shape = change(shape)),
    /** Out of the last heat and left to cool, or hardened and tempered (`heat`), as an item. */
    done(name: string, heat?: (sim: SimEngine) => void): PieceItem {
      const sim = new SimEngine();
      const all = (value: number) => new Float32Array(N).fill(value);
      sim.handle({ type: 'restore', state: {
        geometry: forge.summarize(shape), carbonPct: iron.c, ...ironHardness(iron), hearth: { lit: false, fire01: 0, bedK: TEMP_K.ambient },
        bar: { surfaceK: all(tempK), coreK: all(tempK), scale01: all(0), workHardening: all(0), crack: crack.slice(), burn: all(0) },
      } });
      sim.handle({ type: 'rest', hours: 3 });
      heat?.(sim);
      return {
        id: 1, kind: 'piece', name, where: { at: 'hands' }, rest: atRest(sim.snapshot(), 0),
        record: { blows, heats: 1, hottestK: tempK, quenches: [], dressings: 0, uses: {} },
        piece: { ...newPiece(), shape, composition: iron, guide, ...(eyes.length ? { eyes } : {}), status: { ...newPiece().status, worked: true } },
      };
    },
  };
}
