/**
 * Base game: the tongs hand follows the hammer. Wherever the hammer is held, the bar is brought down on the face there
 * (`lieAbout`), so a blow forges it and does not bend it down first: with the tongs still, the thick eye of a pick held its
 * point 6 to 11 mm over the anvil, and a point struck as the advice says came out as a hook. A smith who tilts the bar
 * keeps it so until they level it (X) or lay it down anew.
 */
import type { AnvilGeometry } from '../../contracts/anvil';
import type { BarPose } from '../../contracts/handling';
import type { Workpiece } from '../../contracts/workpiece';
import { lieAbout } from '../../game/pose';
import { stationAt, type AnvilTool } from '../../game/stations/anvil';
import { createShapeTracker } from './nextBlow';

/** How fast the tongs go up and down (rad/s): the whole way in a quarter of a second. */
const TONGS_RAD_PER_S = 0.4;

export interface TongsAsk extends Pick<Workpiece, 'shape' | 'grip'> {
  pose: Readonly<BarPose>;
  tool: AnvilTool;
  /** The roll the hand asks for. */
  rollRad: number;
  aimM: number;
}

export function createTongsHand(anvil: AnvilGeometry) {
  const track = createShapeTracker();
  let follows = true;
  let kept = { of: '', tiltRad: 0 };
  return {
    follows: () => follows,
    /** The bar is laid down anew. */
    free() {
      follows = true;
    },
    /** The smith tilted it themselves; levelled, it is the hand's again. */
    held(tiltRad: number) {
      follows = tiltRad === 0;
    },
    /** The tilt after `dtS` more seconds. Through a tool, or across the horn, the bar lies as it was laid. */
    follow({ shape, grip, pose, tool, rollRad, aimM }: Readonly<TongsAsk>, dtS: number): number {
      if (!follows || tool !== 'hammer' || pose.across) return pose.tiltRad;
      const of = [track(shape), stationAt(shape, aimM), grip.end, grip.fromEndM, rollRad, pose.x, pose.z].join();
      if (kept.of !== of) kept = { of, tiltRad: lieAbout(aimM, pose, { shape, grip, rollRad, anvil, overFace: true }) };
      const most = TONGS_RAD_PER_S * dtS;
      return pose.tiltRad + Math.max(-most, Math.min(most, kept.tiltRad - pose.tiltRad));
    },
  };
}
