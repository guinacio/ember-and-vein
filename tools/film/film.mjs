/** `npm run film -- <saves | scout | shoot | cut>`. See the README beside this file. */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { cut, shrink } from './cut.mjs';
import { ffmpeg } from './ffmpeg.mjs';
import { scout } from './scout.mjs';
import { HERE, OUT, ROOT, SAVES, serve } from './server.mjs';
import { shoot } from './shoot.mjs';

const [command, ...rest] = process.argv.slice(2);
const film = JSON.parse(readFileSync(join(HERE, 'film.json'), 'utf8'));

/** One after another. One that fails does not stop the rest. */
async function each(things, run) {
  const server = await serve();
  try {
    for (const thing of things) {
      try {
        await run(server, thing);
      } catch (error) {
        console.error(`${thing}: ${error.message}`);
        process.exitCode = 1;
      }
    }
  } finally {
    await server.close();
    rmSync(server.config.cacheDir, { recursive: true, force: true });
  }
}

const COMMANDS = {
  saves() {
    const { status } = spawnSync(process.execPath, [join(ROOT, 'node_modules/vitest/vitest.mjs'), 'run', '--mode', 'journey', '--bail', '1', '--reporter', 'verbose'], { cwd: ROOT, stdio: 'inherit', env: { ...process.env, JOURNEY_SAVES: SAVES } });
    process.exitCode = status ?? 1;
  },
  scout: () => each(rest.length ? rest.map(Number) : [...new Set(Object.values(film.shots).map((shot) => shot.chapter))], scout),
  async shoot() {
    const names = rest.length ? rest : Object.keys(film.shots), unknown = names.filter((name) => !film.shots[name]);
    if (unknown.length) throw new Error(`film.json has no shot ${unknown.join(', ')}`);
    await ffmpeg(['-version'], 'ignore');
    await each(names, (server, name) => shoot(server, name, film.shots[name]));
  },
  async cut() {
    const missing = [...new Set(film.clips.map(({ shot }) => shot))].filter((shot) => shot && !existsSync(join(OUT, `${shot}.mov`)));
    if (missing.length) throw new Error(`Not filmed yet: ${missing.join(', ')}`);
    if (rest.includes('--draft')) return void await cut(film, join(OUT, 'draft.mp4'), true);
    const file = join(OUT, 'ember-and-vein.mp4');
    await shrink(file, join(OUT, 'ember-and-vein-small.mp4'), await cut(film, file, false));
  },
};
try {
  if (!COMMANDS[command]) throw new Error(`npm run film -- <${Object.keys(COMMANDS).join(' | ')}>`);
  await COMMANDS[command]();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
