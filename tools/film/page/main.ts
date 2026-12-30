/** The page that films: `scout` plays a chapter as the script does and writes its inputs down, `open`/`next` replay them for the camera. */
import type * as THREE from 'three';
import type { WalkSpace } from '../../../src/contracts/place';
import { createRenderPipeline } from '../../../src/render';
import { prepareSurfaces } from '../../../src/world/textures';
import { createPlayer, type Tally } from '../../../tests/helpers/journeyPlayer';
import { FRAME_S, openJourney, type JourneyRig } from '../../../tests/helpers/journeyRig';
import { CHAPTERS } from '../../../tests/journey-whole.test';
import { sign, state, watched, type Rec } from './show';
import { failed } from './vitest-shim';
import { pathTo, type Spot } from './walk';

const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
let pipeline: ReturnType<typeof createRenderPipeline>;
const ready = prepareSurfaces().then(() => {
  pipeline = createRenderPipeline(canvas);
  pipeline.setSize(innerWidth, innerHeight, 'High');
});
const draw = (rig: JourneyRig) => {
  const { camera } = rig.host.cameraRig;
  if (Math.abs(camera.aspect - innerWidth / innerHeight) > 1e-6) rig.host.cameraRig.resize(innerWidth / innerHeight);
  pipeline.render(rig.place().scene as THREE.Scene, camera);
};
type Saved = NonNullable<Parameters<typeof openJourney>[0]>['saved'];
const openAt = (saved: Saved) => openJourney({ saved, watched: watched() });

async function scout(n: number, kept: { saved: Saved; tally: Tally } | null, everyS: number) {
  await ready;
  const notes: [number, string][] = [], thumbs: [number, string][] = [];
  Object.assign(state, { recs: [], recording: true });
  let rigNow: JourneyRig | null = null, drawnAt = -1e9;
  state.onStep = () => {
    if (!everyS || !rigNow || (state.recs.length - drawnAt) * FRAME_S < everyS) return;
    drawnAt = state.recs.length;
    draw(rigNow);
    thumbs.push([drawnAt, canvas.toDataURL('image/jpeg', 0.7)]);
  };
  const rig = rigNow = openAt(kept?.saved ?? null);
  const p = createPlayer(rig, kept ? { ...kept.tally } : undefined, (line) => void notes.push([state.recs.length, line]));
  let error = '';
  try {
    CHAPTERS[n]![1](p, rig);
  } catch (e) {
    error = String((e as Error).message);
  }
  return { name: CHAPTERS[n]![0], recs: state.recs, notes, thumbs, error, failed: [...failed] };
}

// ---- the replay

interface Shot {
  /** The chapter's steps it shows. */
  from: number; to: number;
  /** The sound begins so long before the picture, for what still rings. */
  leadS: number;
  fps: number;
  /** Nobody plays. The camera goes from one stance to another ([x, y, z, yaw, pitch]), after a key that closes what is open. */
  glide?: { from: number[]; to: number[]; seconds: number; press?: string };
}
let rig: JourneyRig, recs: Rec[], shot: Shot, frames: AsyncGenerator<string>;
let audio: { to(t: number): Promise<void>; end(): Promise<AudioBuffer> } | null = null;
let apart = 0, firstApart = '', soundFromS = 0;

function openAudio(lengthS: number) {
  const ctx = new OfflineAudioContext(2, Math.ceil(lengthS * 48000), 48000);
  const resume = ctx.resume.bind(ctx), suspend = ctx.suspend.bind(ctx);
  // The game asks whether its sound runs, and would start it by itself.
  Object.defineProperty(ctx, 'state', { get: () => 'running' });
  ctx.resume = async () => {};
  ctx.suspend = async () => {};
  state.audioContext = () => ctx;
  state.api!.unlock();
  const at0 = suspend(0), done = ctx.startRendering();
  let started = at0;
  return {
    async to(t: number) {
      await started;
      const there = suspend(t);
      started = there;
      await resume();
      await there;
    },
    async end() {
      await resume();
      return done;
    },
  };
}
const idle = (rec: Rec) => !rec.p && !rec.h && !rec.l && !rec.r && !rec.m && rec.a === 1;
const ease = (t: number) => { const x = Math.min(1, Math.max(0, t)); return x * x * x * (x * (6 * x - 15) + 10); };
const turn = (from: number, to: number) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from));

/** How somebody gets from one stance to another: they walk, look where they go, and at the end at what they came for. */
function way(from: number[], to: number[], availS: number): number[][] {
  const walk = rig.journey.walk(rig.place().id) as WalkSpace;
  const [x0, y0, z0, yaw0, pitch0] = from as [number, number, number, number, number], [x1, , z1, yaw1, pitch1] = to as [number, number, number, number, number];
  const straightM = Math.hypot(x1 - x0, z1 - z0);
  const path: Spot[] = straightM < 0.03 ? [{ x: x0, y: y0, z: z0 }] : pathTo(walk, { x: x0, y: y0, z: z0 }, { x: x1, y: to[1]!, z: z1 });
  const lengths = path.map((_, i) => (i ? Math.hypot(path[i]!.x - path[i - 1]!.x, path[i]!.z - path[i - 1]!.z) : 0));
  const lengthM = lengths.reduce((a, b) => a + b, 0);
  const at = (m: number): Spot => {
    let left = Math.min(lengthM, Math.max(0, m));
    for (let i = 1; i < path.length; i++) {
      if (left <= lengths[i]! || i === path.length - 1) {
        const k = lengths[i]! ? Math.min(1, left / lengths[i]!) : 1, a = path[i - 1]!, b = path[i]!;
        return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k };
      }
      left -= lengths[i]!;
    }
    return path[0]!;
  };
  const turned = Math.abs(turn(yaw0, yaw1) - yaw0) + Math.abs(pitch1 - pitch0);
  const goS = lengthM / 1.5 + (lengthM > 0.05 ? 0.4 : 0), lookS = 0.25 + turned / 2.2;
  const allS = Math.max(goS + (lengthM > 1 ? 0.35 : 0), lookS), n = Math.max(1, Math.ceil(Math.max(allS, Math.min(availS, allS * 1.1)) / FRAME_S));
  const out: number[][] = [];
  let yaw = yaw0, pitch = pitch0;
  for (let k = 1; k <= n; k++) {
    const t = k / n, m = lengthM * ease(Math.min(1, (t * n * FRAME_S) / Math.max(goS, 1e-6))), here = at(m);
    if (lengthM > 1.2) {
      // Along the way the eyes are on the ground some steps ahead.
      const ahead = at(m + 0.9), far = Math.hypot(ahead.x - here.x, ahead.z - here.z);
      const heading = far > 0.3 ? Math.atan2(-(ahead.x - here.x), -(ahead.z - here.z)) : yaw1;
      const arrives = ease((t * n * FRAME_S - (n * FRAME_S - 0.9)) / 0.8);
      const goal = turn(heading, yaw1), wantYaw = turn(yaw, heading + (goal - heading) * arrives), wantPitch = -0.16 + (pitch1 - -0.16) * arrives;
      const quick = 1 - Math.exp(-FRAME_S / 0.22);
      yaw += (wantYaw - yaw) * quick;
      pitch += (wantPitch - pitch) * quick;
      const land = ease((t - 0.75) / 0.25);
      out.push([here.x, here.y, here.z, yaw + (turn(yaw, yaw1) - yaw) * land, pitch + (pitch1 - pitch) * land]);
    } else {
      const e = ease(t);
      out.push([here.x, here.y, here.z, yaw0 + (turn(yaw0, yaw1) - yaw0) * e, pitch0 + (pitch1 - pitch0) * e]);
    }
  }
  out[out.length - 1] = [...to];
  return out;
}

const pose = () => { const { x, y, z, yaw, pitch } = rig.player; return [x, y, z, yaw, pitch]; };
const put = ([x, y, z, yaw, pitch]: number[]) => void Object.assign(rig.player, { x, y, z, yaw, pitch });
function hands(rec: Rec | null) {
  const { pressed, held, left, right, mouse } = rig.hands;
  pressed.clear();
  held.clear();
  for (const code of rec?.p ?? []) pressed.add(code);
  for (const code of rec?.h ?? []) held.add(code);
  const [lh, lp, lr] = rec?.l ?? [0, 0, 0], [rh, rp] = rec?.r ?? [0, 0], [dx, dy, notches] = rec?.m ?? [0, 0, 0];
  Object.assign(left, { held: !!lh, pressed: !!lp, released: !!lr });
  Object.assign(right, { held: !!rh, pressed: !!rp });
  Object.assign(mouse, { dx, dy, notches });
}
/** CSS fades run by the film's time, not by the clock on the wall. */
const seen = new WeakSet<Animation>();
function fades(ms: number) {
  for (const one of document.getAnimations()) {
    if (!seen.has(one)) {
      seen.add(one);
      one.pause();
      one.currentTime = 0;
    }
    const end = Number(one.effect!.getComputedTiming().endTime), next = Number(one.currentTime ?? 0) + ms;
    if (next >= end) one.finish();
    else one.currentTime = next;
  }
}

async function* roll(): AsyncGenerator<string> {
  let audioS = 0, sub = 0;
  soundFromS = -1;
  const every = Math.round(60 / shot.fps);
  const leadStep = shot.from - Math.round(shot.leadS / FRAME_S);
  const steps = async function* (rec: Rec | null, at: number[] | null, active: boolean, on: boolean) {
    hands(rec);
    if (at) put(at);
    for (const _ of rig.step(active)) {
      if (audio) await audio.to((audioS += 1 / 60));
      if (on && soundFromS < 0) soundFromS = audioS - 1 / 60;
      if (on && sub++ % every === 0) {
        draw(rig);
        fades(1000 / shot.fps);
        yield `${rig.state().place}`;
      }
    }
  };
  for (let i = 6; i < Math.min(shot.to, recs.length); i++) {
    // Longer than the shot: those walks take time that the script did not.
    if (!audio && i >= leadStep) audio = openAudio((shot.to - i) * FRAME_S * 1.6 + (shot.glide?.seconds ?? 0) + 30);
    if (shot.glide && i === shot.from) {
      // Evenly, but for its first and last moments.
      const { from, to, seconds, press } = shot.glide, n = Math.round(seconds / FRAME_S), soft = 0.12;
      const even = (t: number) => (t < soft ? (t * t) / (2 * soft) : t > 1 - soft ? 1 - soft - ((1 - t) * (1 - t)) / (2 * soft) : t - soft / 2) / (1 - soft);
      if (press) for (let k = 0; k < 30; k++) yield* steps({ p: k === 10 ? [press] : [], a: 1 } as unknown as Rec, null, true, false);
      for (let k = 0; k < 24; k++) yield* steps(null, from, false, false);
      for (let k = 1; k <= n; k++) { const t = even(k / n); yield* steps(null, from.map((v, j) => v + (to[j]! - v) * t), false, true); }
      return;
    }
    const on = i >= shot.from, rec = recs[i]!;
    if (on && rec.s) {
      const now = pose(), jumpM = Math.hypot(rec.s[0]! - now[0]!, rec.s[2]! - now[2]!), turned = Math.abs(turn(now[3]!, rec.s[3]!) - now[3]!) + Math.abs(rec.s[4]! - now[4]!);
      if (jumpM > 0.04 || turned > 0.05) {
        // The script jumps about while it looks for a place to stand. Only where it ends counts.
        let j = i, last = rec.s;
        while (j < Math.min(shot.to, recs.length) && idle(recs[j]!)) {
          if (recs[j]!.s) last = recs[j]!.s!;
          j++;
        }
        const goes = way(now, j > i ? last : rec.s, (j - i) * FRAME_S);
        if (j > i || turned > 0.35 || jumpM > 0.04) {
          for (const at of goes) yield* steps(null, at, true, true);
          for (let k = i + goes.length; k < j; k++) yield* steps(null, null, true, true);
          if (j > i) { i = j - 1; continue; }
        }
      }
    }
    yield* steps(rec, rec.s ?? null, !!rec.a, on);
    if (sign(rig) !== rec.c) {
      apart++;
      firstApart ||= `step ${i}${on ? ' (filmed)' : ''}: ${sign(rig)}  was  ${rec.c}`;
    }
  }
}

async function open(saved: Saved, of: Rec[], what: Shot) {
  await ready;
  Object.assign(state, { recording: false, onStep: null });
  [recs, shot, apart, firstApart] = [of, what, 0, ''];
  rig = openAt(saved);
  document.querySelector<HTMLElement>('#hud')!.style.opacity = shot.glide ? '0' : '1';
  frames = roll();
}
const next = async () => {
  const { done, value } = await frames.next();
  return { done: !!done, place: value ?? '', apart, firstApart };
};
/** Sends the sound (48 kHz, two channels, floats) and says where in it the picture begins (s). */
async function sound(url: string) {
  const buffer = await audio!.end(), n = buffer.length, out = new Float32Array(n * 2);
  for (let c = 0; c < 2; c++) buffer.getChannelData(c).forEach((v, i) => (out[i * 2 + c] = v));
  await fetch(url, { method: 'POST', body: out.buffer });
  return soundFromS;
}
Object.assign(window, { filming: { ready, scout, open, next, sound, chapters: CHAPTERS.length } });
