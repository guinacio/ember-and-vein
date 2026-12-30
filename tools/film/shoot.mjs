/** Films one shot: the chapter's inputs again, up to where the shot ends, with a picture of every frame and the game's sound. */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ffmpeg, FPS, HEIGHT, WIDTH } from './ffmpeg.mjs';
import { OUT, openPage } from './server.mjs';

/** The sound begins this much earlier than the picture (s). */
const LEAD_S = 2;

export async function shoot(server, name, { chapter, from, to = from + 1, glide }) {
  const frames = join(OUT, `frames-${name}`), sound = join(OUT, `${name}.f32`), began = performance.now();
  rmSync(frames, { recursive: true, force: true });
  mkdirSync(frames, { recursive: true });
  const { browser, page } = await openPage(server, WIDTH, HEIGHT);
  const camera = await page.context().newCDPSession(page);
  await page.evaluate(async ([n, shot]) => {
    const [kept, recs] = await Promise.all(['save', 'recs'].map(async (what) => (await fetch(`/${what}/${n}`)).text()));
    await window.filming.open(window.unpack(kept)?.saved ?? null, JSON.parse(recs), shot);
  }, [chapter, { from, to, glide, leadS: LEAD_S, fps: FPS }]);
  let count = 0, last;
  while (!(last = await page.evaluate(() => window.filming.next())).done) {
    const { data } = await camera.send('Page.captureScreenshot', { format: 'jpeg', quality: 96, optimizeForSpeed: true });
    writeFileSync(join(frames, `${String(count++).padStart(5, '0')}.jpg`), Buffer.from(data, 'base64'));
  }
  const fromS = await page.evaluate((url) => window.filming.sound(url), `/put/${name}.f32`);
  await browser.close();
  await ffmpeg(['-framerate', FPS, '-i', join(frames, '%05d.jpg'), '-f', 'f32le', '-ar', 48000, '-ac', 2, '-ss', fromS, '-i', sound,
    '-t', count / FPS, '-c:v', 'libx264', '-crf', 12, '-preset', 'fast', '-pix_fmt', 'yuv420p', '-c:a', 'pcm_s16le', join(OUT, `${name}.mov`)]);
  rmSync(frames, { recursive: true });
  rmSync(sound);
  console.log(`${name}: ${(count / FPS).toFixed(1)} s, filmed in ${((performance.now() - began) / 1000).toFixed(0)} s`, last.apart ? `${last.apart} steps are not as the script had them, first ${last.firstApart}` : '');
}
