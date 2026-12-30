/** ffmpeg, from `FFMPEG` or the path. */
import { spawn } from 'node:child_process';
import { once } from 'node:events';

export const FPS = 30, WIDTH = 1920, HEIGHT = 1080, PICTURE = WIDTH * HEIGHT * 3;

const start = (args, stdio) => {
  const run = spawn(process.env.FFMPEG ?? 'ffmpeg', ['-y', '-v', 'error', ...args.map(String)], { stdio });
  const done = new Promise((resolve, reject) => {
    run.on('error', () => reject(new Error('ffmpeg is not there. Put it on the path, or its file in FFMPEG.')));
    run.on('close', (code) => (code ? reject(new Error(`ffmpeg ended with ${code}`)) : resolve()));
  });
  done.catch(() => {});
  return { run, done };
};
export const ffmpeg = (args, says = 'inherit') => start(args, ['ignore', says, 'inherit']).done;

/** The pictures (RGB) that ffmpeg makes, one at a time. */
export async function* pictures(args) {
  const { run, done } = start([...args, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], ['ignore', 'pipe', 'inherit']);
  let one = Buffer.allocUnsafe(PICTURE), at = 0;
  for await (const part of run.stdout) {
    for (let from = 0; from < part.length;) {
      const n = part.copy(one, at, from);
      from += n;
      at += n;
      if (at < PICTURE) continue;
      yield one;
      [one, at] = [Buffer.allocUnsafe(PICTURE), 0];
    }
  }
  await done;
}

/** Takes pictures (RGB) and writes a film. `args` says the rest: the sound, how, and where to. */
export function writer(args) {
  const { run, done } = start(['-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${WIDTH}x${HEIGHT}`, '-r', FPS, '-i', '-', ...args], ['pipe', 'inherit', 'inherit']);
  run.stdin.on('error', () => {});
  return {
    async put(picture) {
      if (!run.stdin.write(picture)) await Promise.race([once(run.stdin, 'drain'), done]);
    },
    end() {
      run.stdin.end();
      return done;
    },
  };
}
