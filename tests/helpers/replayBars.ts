/**
 * The replay's stuck bars (docs/16 1a), rebuilt through the real rules: heat from the sim core, and every blow
 * through solveContact → strikeSupport → strikeMovesMetal → strikeRest → forge.applyStrike (with the set-down), as
 * the anvil rule and the effects applier run it. Recipes from the sword-guide and free-chisel players' logs.
 */
import type { BilletShape, HammerKind, StrikeInput } from '../../src/contracts/billet';
import { SIM, STEELS, STOCK } from '../../src/contracts/constants';
import type { BarPose } from '../../src/contracts/handling';
import type { Grip } from '../../src/contracts/workpiece';
import { forge } from '../../src/forge';
import { solveContact, strikeMovesMetal, strikeRest, strikeSupport, touchSpan, type StrikeSupport } from '../../src/game/contact';
import { TANG_GRIP } from '../../src/game/grip';
import { ANVIL_HOME, resolvePose } from '../../src/game/pose';
import { placementFor } from '../../src/game/session';
import { PEEN_YAW_RAD } from '../../src/game/hammering';
import { HANDLING, materialRoll, stationAt } from '../../src/game/stations/anvil';
import { createSimCore } from '../../src/sim/simCore';
import { ANVIL_GEOMETRY } from '../../src/world/layout';

const QUARTER = Math.PI / 2;

export class ReplayBar {
  shape: BilletShape;
  grip: Grip = { ...TANG_GRIP };
  pose: BarPose = { ...ANVIL_HOME };
  /** Quarter turns of the roll in the tongs. */
  quarter = 0;
  aimM: number;
  hammer: HammerKind = 'face';
  /**
   * The head's turn about the vertical, as `cycleDie` sets it: 0 for the face and the peen across the bar
   * (`PEEN_YAW_RAD.across`), `PEEN_YAW_RAD.along` for the peen turned along it. Sent with every blow, as the game does.
   */
  yawRad: number = PEEN_YAW_RAD.across;
  energyJ = 90;
  readonly sim = createSimCore();
  readonly carbonPct: number;

  constructor(steel: 'mild' | 'highCarbon' = 'highCarbon') {
    this.carbonPct = STEELS[steel].carbonPct;
    this.shape = forge.createStock(STOCK);
    this.aimM = 0.85 * this.length;
    this.sim.handle({ type: 'reset', geometry: forge.summarize(this.shape), carbonPct: this.carbonPct });
    this.sim.handle({ type: 'ignite' });
    this.sim.handle({ type: 'airflow', flow01: 0.8 });
    this.sim.handle({ type: 'placement', placement: placementFor('held', 0) });
    for (let k = 0; k < 40 / SIM.dt; k++) this.sim.step();
  }

  get rollRad() { return this.quarter * QUARTER; }
  get length() { return forge.lengthM(this.shape); }
  private tipK() {
    const s = this.sim.snapshot().surfaceK;
    return this.grip.end === 'tang' ? s[s.length - 1]! : s[0]!;
  }

  /** In the hearth until the free end's surface reaches `tipK`. */
  heat(tipK: number, drawM = 0) {
    this.sim.handle({ type: 'airflow', flow01: 0.8 });
    this.sim.handle({ type: 'placement', placement: placementFor('hearth', 0, this.grip, this.length, drawM) });
    for (let k = 0; k < 400 / SIM.dt && this.tipK() < tipK; k++) this.sim.step();
    this.sim.handle({ type: 'airflow', flow01: 0 });
  }

  contact(pose = this.pose, quarter = this.quarter, grip = this.grip) {
    return solveContact(this.shape, grip, pose, quarter * QUARTER, ANVIL_GEOMETRY);
  }

  /** The support under `atM` as the HUD and the blow see it. */
  support(atM = this.aimM, pose = this.pose, quarter = this.quarter, grip = this.grip): StrikeSupport {
    return strikeSupport(this.shape, grip, pose, this.contact(pose, quarter, grip), stationAt(this.shape, atM));
  }

  /** Time on the anvil: it cools where it touches. */
  wait(s: number) {
    const span = touchSpan(this.shape, this.contact());
    this.sim.handle({ type: 'placement', placement: placementFor('anvil', 0, this.grip, this.length, 0, 'edge', span) });
    for (let k = 0; k < s / SIM.dt; k++) this.sim.step();
  }

  q(times = 1) { this.quarter += times; }
  level() { this.pose = resolvePose(this.pose, { x: 0, z: 0, tiltRad: -this.pose.tiltRad }, this.ctx()); }
  slide(seconds: number) { this.pose = resolvePose(this.pose, { x: seconds * HANDLING.slideXMps, z: 0, tiltRad: 0 }, this.ctx()); }
  ctx() { return { shape: this.shape, grip: this.grip, rollRad: this.rollRad, anvil: ANVIL_GEOMETRY }; }

  /** One blow at the aim, a blow cycle after the last. */
  blow(cycleS = 1.15) {
    this.wait(cycleS);
    const contact = this.contact();
    const support = strikeSupport(this.shape, this.grip, this.pose, contact, stationAt(this.shape, this.aimM));
    const moves = strikeMovesMetal(support);
    // The die goes with every blow, as the anvil rule sends it (strike v2 phase B): the spread follows the patch.
    const blow: StrikeInput = {
      atM: this.aimM, rollRad: materialRoll(this.grip, this.rollRad), energyJ: moves ? this.energyJ : 0, hammer: this.hammer,
      die: { yawRad: this.hammer === 'face' ? 0 : this.yawRad },
    };
    if (moves) blow.rest = strikeRest(contact, this.grip);
    const s = this.sim.snapshot();
    const result = forge.applyStrike(this.shape, { surfaceK: s.surfaceK, coreK: s.coreK, workHardening: s.workHardening }, blow, this.carbonPct);
    this.sim.handle({ type: 'strike', strain: result.strain, energyJ: blow.energyJ, geometry: forge.summarize(this.shape) });
    return { support, result };
  }

  /** The sim's surface and core heat now, for a blow struck outside the bar's own `blow`. */
  material() {
    const s = this.sim.snapshot();
    return { surfaceK: s.surfaceK, coreK: s.coreK, workHardening: s.workHardening };
  }
}

/**
 * sword-guide r2 at #17: high-carbon, two flat blows, three peen blows, nine peen blows on edge at the end, four
 * turned over; the aim moved to 0.2642 and the bar reheated. The end now stands below the bar's line, face down (q2),
 * and the rigid bar rests on it: 6 mm up at 0.1745 on the game's die path (4 mm in the replay, before strike v2).
 */
export function swordAt17(): ReplayBar {
  const s = new ReplayBar('highCarbon');
  s.heat(1275);
  s.wait(4);
  for (let k = 0; k < 2; k++) s.blow();
  s.hammer = 'peen';
  for (let k = 0; k < 3; k++) s.blow();
  s.aimM = s.length;
  s.q();
  for (let k = 0; k < 9; k++) s.blow();
  s.q();
  for (let k = 0; k < 4; k++) s.blow();
  s.aimM = 0.2642;
  s.heat(1370, 0.036);
  return s;
}

/**
 * knife-guide r3 at #23: high-carbon, flat blows at 60 J near the end, a reheat, more, then cross-peen blows at 90 J
 * a little further back, a reheat, more peen blows. Then R for the flat face, Q onto the edge, three blows there: the
 * end, spread past both edges, holds the bar up (lifted at q1 and q3) but not past the faces (q0 touching).
 */
export function knifeOnEdge(): ReplayBar {
  const s = new ReplayBar('highCarbon');
  s.heat(1250);
  s.energyJ = 60;
  s.aimM = 0.3;
  for (let k = 0; k < 8; k++) s.blow();
  s.heat(1250);
  for (let k = 0; k < 6; k++) s.blow();
  s.hammer = 'peen';
  s.energyJ = 90;
  for (let k = 0; k < 4; k++) s.blow();
  s.aimM -= 0.035;
  for (let k = 0; k < 2; k++) s.blow();
  s.heat(1200);
  for (let k = 0; k < 7; k++) s.blow();
  s.hammer = 'face';
  s.q();
  for (let k = 0; k < 3; k++) s.blow();
  return s;
}

/**
 * free-chisel r2 at #18: flat blows, blows on edge at the end, peen blows on edge, turned, slid toward the horn,
 * three flat blows forged in the air. A bulb at the end, a thin neck behind it hung about 3 mm off the face.
 */
export function chiselAt18(): ReplayBar {
  const s = new ReplayBar('highCarbon');
  s.heat(1285);
  s.energyJ = 60;
  for (let k = 0; k < 3; k++) s.blow(0.8);
  s.aimM += 0.02;
  for (let k = 0; k < 4; k++) s.blow(0.8);
  s.energyJ = 90;
  for (let k = 0; k < 4; k++) s.blow();
  s.aimM += 0.01;
  for (let k = 0; k < 2; k++) s.blow();
  s.q();
  // Five on edge, not the replay's two: struck with its die as the game strikes it (strike v2), two leave the neck
  // near square (12.5 x 14.6 mm) after the four peen blows, and the tests need it on its edge as it stood in the
  // replay. More peen blows stand it on edge too, but drop it under 3 mm off the face (REACH_FULL_M).
  for (let k = 0; k < 5; k++) s.blow();
  s.heat(1300);
  s.level();
  s.aimM = s.length;
  for (let k = 0; k < 4; k++) s.blow();
  s.aimM = 0.2915;
  s.hammer = 'peen';
  for (let k = 0; k < 4; k++) s.blow();
  s.q();
  s.slide(-0.4);
  s.hammer = 'face';
  for (let k = 0; k < 3; k++) s.blow();
  return s;
}
