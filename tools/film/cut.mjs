/** Joins the shots, with their captions, into one film: picture by picture, and never more than two shots open. */
import { mkdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { ffmpeg, FPS, HEIGHT, PICTURE, pictures, WIDTH, writer } from './ffmpeg.mjs';
import { OUT } from './server.mjs';

/** The film comes out of black and goes back to it (s). A caption fades this long, and stays this long unless it says so. */
const OPEN_S = 0.8, CLOSE_S = 1.2, FADE_S = 0.45, STAYS_S = 4;
const CARDS = join(OUT, 'cards');
/** As the game's own HUD. */
const CSS = `* { margin: 0; box-sizing: border-box }
body { width: ${WIDTH}px; height: ${HEIGHT}px; position: relative; overflow: hidden; color: #EFE5CF; font-family: 'Iowan Old Style', 'Palatino Linotype', Palatino, 'Book Antiqua', Georgia, serif }
.caption { position: absolute; left: 0; bottom: 0; width: 1000px; height: 460px; padding: 0 0 70px 72px; display: flex; flex-direction: column; justify-content: flex-end;
  background: radial-gradient(ellipse 860px 380px at 0% 100%, rgba(12,9,7,.80), rgba(12,9,7,.45) 45%, rgba(12,9,7,0) 100%) }
.day { color: #DDBE80; font-size: 30px; letter-spacing: .14em; margin-bottom: 6px; text-shadow: 0 1px 3px #000 }
.line { font-size: 46px; line-height: 1.16; max-width: 500px; text-wrap: balance; letter-spacing: .01em; text-shadow: 0 2px 6px rgba(0,0,0,.9) }
.card { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; white-space: pre-line }
.over { background: radial-gradient(ellipse 1000px 460px at 50% 50%, rgba(12,9,7,.62), rgba(12,9,7,.38) 50%, rgba(12,9,7,0) 100%) }
.title { font-size: 150px; letter-spacing: .05em; line-height: 1; text-shadow: 0 3px 24px rgba(0,0,0,.85) }
.rule { width: 420px; height: 2px; background: #CDB075; margin: 38px 0 32px }
.sub { font-size: 44px; line-height: 1.4; color: #E9DCC0; text-shadow: 0 2px 10px rgba(0,0,0,.95) }
.small { font-size: 32px; line-height: 1.5; color: #CDB99A; margin-top: 44px }`;

/** Captions and title cards, as clear pictures. */
async function drawCards(clips) {
  mkdirSync(CARDS, { recursive: true });
  const browser = await chromium.launch({ channel: 'chromium' });
  const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT } });
  const part = (name, text) => (text ? `<div class="${name}">${text.replaceAll('&', '&amp;').replaceAll('<', '&lt;')}</div>` : '');
  for (const [i, { shot, title, sub, small, day, line }] of clips.entries()) {
    if (!title && !line) continue;
    const body = title ? `<div class="card ${shot ? 'over' : ''}">${part('title', title)}<div class="rule"></div>${part('sub', sub)}${part('small', small)}</div>`
      : `<div class="caption">${part('day', day)}${part('line', line)}</div>`;
    await page.setContent(`<style>${CSS}</style>${body}`);
    await page.screenshot({ path: join(CARDS, `${i}.png`), omitBackground: true });
  }
  await browser.close();
}

/** `b` over `a`, so much of it (0 to 1). */
function mix(a, b, share) {
  const w = Math.round(share * 256), out = Buffer.allocUnsafe(PICTURE);
  for (let i = 0; i < PICTURE; i++) out[i] = (a[i] * (256 - w) + b[i] * w) >> 8;
  return out;
}
const smooth = (t) => t * t * (3 - 2 * t);

/** Returns the film's length (s). What a clip can say is in the README. */
export async function cut({ gain, crf, clips }, file, draft) {
  await drawCards(clips);
  const long = clips.map(({ from = 0, to }) => Math.round((to - from) * FPS)), into = clips.map(({ fade = 0.25 }, i) => (i ? Math.round(fade * FPS) : 0));
  const total = long.reduce((sum, n, i) => sum + n - into[i], 0), totalS = total / FPS;

  async function* clip(i) {
    const { shot, from = 0, still = 0, title, line, at = Math.max(into[i] / FPS, 0.3), stays = STAYS_S } = clips[i], lengthS = long[i] / FPS;
    const picture = shot ? ['-ss', from, '-i', join(OUT, `${shot}.mov`)] : ['-f', 'lavfi', '-i', `color=c=0x120e0b:s=${WIDTH}x${HEIGHT}:r=${FPS}`];
    const card = title || line ? ['-loop', 1, '-framerate', FPS, '-t', lengthS, '-i', join(CARDS, `${i}.png`)] : [];
    // A caption is gone before the next shot is there. The last one goes with the film.
    const goesS = i === clips.length - 1 ? Infinity : Math.min(lengthS - FADE_S - into[i + 1] / FPS / 2, at + stays);
    const over = card.length ? `;[1:v]format=gbrap,fade=in:st=${at}:d=${FADE_S}:alpha=1${goesS < Infinity ? `,fade=out:st=${goesS}:d=${FADE_S}:alpha=1` : ''}[c];[p][c]overlay=0:0:format=gbrp:eof_action=pass[v]` : ';[p]null[v]';
    const n = long[i] - Math.round(still * FPS);
    let last, count = 0;
    for await (last of pictures([...picture, ...card, '-filter_complex', `[0:v]scale=in_color_matrix=bt601:in_range=tv,format=gbrp[p]${over}`, '-map', '[v]', '-frames:v', n])) {
      count++;
      yield last;
    }
    if (count < n) throw new Error(`${shot} is shorter than its clip: ${count} pictures of ${n}`);
    for (; count < long[i]; count++) yield last;
  }

  const sound = join(OUT, 'sound.wav');
  const parts = clips.map(({ gain = 0 }, i) => `[${i}:a]asetpts=PTS-STARTPTS,volume=${gain}dB,apad=whole_dur=${long[i] / FPS},atrim=0:${long[i] / FPS}[a${i}]`);
  const joins = clips.slice(1).map((_, i) => `[${i ? `j${i}` : 'a0'}][a${i + 1}]acrossfade=d=${into[i + 1] / FPS}:c1=qsin:c2=qsin[j${i + 1}]`);
  await ffmpeg([...clips.flatMap(({ shot, from = 0 }, i) => (shot ? ['-ss', from, '-t', long[i] / FPS, '-vn', '-i', join(OUT, `${shot}.mov`)] : ['-f', 'lavfi', '-t', long[i] / FPS, '-i', 'anullsrc=r=48000:cl=stereo'])),
    '-filter_complex', [...parts, ...joins, `[j${clips.length - 1}]volume=${gain}dB,alimiter=limit=0.8:attack=2:release=120:level=false,afade=in:d=0.6,afade=out:st=${totalS - 1.6}:d=1.6[out]`].join(';'),
    '-map', '[out]', '-c:a', 'pcm_s16le', sound]);

  const film = writer(['-i', sound, '-map', '0:v', '-map', '1:a', '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
    '-c:v', 'libx264', '-crf', draft ? 28 : crf, '-preset', draft ? 'ultrafast' : 'slow', '-profile:v', 'high', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '-metadata', 'title=Ember & Vein', '-shortest', file]);
  const black = Buffer.alloc(PICTURE);
  let count = 0;
  const put = async (picture) => {
    const share = Math.min(1, count / (OPEN_S * FPS), (total - 1 - count) / (CLOSE_S * FPS));
    count++;
    await film.put(share < 1 ? mix(black, picture, Math.max(0, share)) : picture);
  };
  const take = async (from) => (await from.next()).value;
  let now = clip(0), left = long[0];
  for (let i = 1; i <= clips.length; i++) {
    const both = into[i] ?? 0;
    for (; left > both; left--) await put(await take(now));
    if (i === clips.length) break;
    const next = clip(i);
    for (let k = 1; k <= both; k++) await put(mix(await take(now), await take(next), smooth(k / (both + 1))));
    // To its end, so that ffmpeg is done and heard.
    await now.next();
    [now, left] = [next, long[i] - both];
  }
  await film.end();
  console.log(`${file}: ${totalS.toFixed(1)} s, ${(statSync(file).size / 1e6).toFixed(0)} MB`);
  return totalS;
}

/** The same film for a chat: 720 lines, and about so many MB. */
export async function shrink(file, small, lengthS, megabytes = 15) {
  const kbits = Math.floor((megabytes * 8000) / lengthS - 100), log = join(OUT, 'pass');
  const pass = (n, args) => ffmpeg(['-i', file, '-vf', 'scale=1280:720:flags=lanczos', '-c:v', 'libx264', '-preset', 'slow', '-b:v', `${kbits}k`, '-pix_fmt', 'yuv420p',
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-pass', n, '-passlogfile', log, ...args]);
  await pass(1, ['-an', '-f', 'null', '-']);
  await pass(2, ['-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', '-metadata', 'title=Ember & Vein', small]);
}
