/** Serves the page that films, with the Journey's saves and recorded inputs, and opens it in a browser without a window. */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deserialize } from 'node:v8';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

export const HERE = fileURLToPath(new URL('.', import.meta.url)), ROOT = fileURLToPath(new URL('../..', import.meta.url));
/** Everything made goes here, and none of it into git. */
export const OUT = join(HERE, 'out'), SAVES = join(OUT, 'saves');
mkdirSync(SAVES, { recursive: true });

/** A save has maps, sets and typed arrays, which JSON does not. */
const pack = (value) => JSON.stringify(value, function (key) {
  const v = this[key];
  if (ArrayBuffer.isView(v)) return { $: Buffer.isBuffer(v) ? 'Uint8Array' : v.constructor.name, b: Buffer.from(v.buffer, v.byteOffset, v.byteLength).toString('base64') };
  if (v instanceof ArrayBuffer) return { $: 'ArrayBuffer', b: Buffer.from(v).toString('base64') };
  if (v instanceof Map) return { $: 'Map', of: [...v] };
  if (v instanceof Set) return { $: 'Set', of: [...v] };
  if (typeof v === 'number' && !Number.isFinite(v)) return { $: 'number', of: String(v) };
  return v === undefined ? { $: 'undefined' } : v;
});
/** The other way, in the page. */
function unpack(text) {
  const go = (v) => {
    if (!v || typeof v !== 'object') return v;
    if (Array.isArray(v)) return v.map(go);
    if (v.$ === 'Map') return new Map(go(v.of));
    if (v.$ === 'Set') return new Set(go(v.of));
    if (v.$ === 'number') return Number(v.of);
    if (v.$ === 'undefined') return undefined;
    if (v.$) {
      const { buffer } = Uint8Array.from(atob(v.b), (one) => one.charCodeAt(0));
      return v.$ === 'ArrayBuffer' ? buffer : new window[v.$](buffer);
    }
    return Object.fromEntries(Object.entries(v).map(([k, one]) => [k, go(one)]));
  };
  return go(JSON.parse(text));
}

/** `/save/7` is the save chapter 7 begins from, `/recs/7` what was done in it, and a post to `/put/name` a file in `out`. */
function files(req, res, go) {
  const [, what, name] = new URL(req.url, 'http://film').pathname.split('/');
  if (what === 'save') res.end(name === '0' ? 'null' : pack(deserialize(readFileSync(join(SAVES, `${Number(name) - 1}.save`)))));
  else if (what === 'recs') res.end(readFileSync(join(OUT, `${Number(name)}.recs.json`)));
  else if (what === 'put') {
    const parts = [];
    req.on('data', (part) => parts.push(part));
    req.on('end', () => { writeFileSync(join(OUT, name), Buffer.concat(parts)); res.end(); });
  } else go();
}

const SHIMS = { vitest: 'vitest-shim.ts', 'node:fs': 'node-shim.ts', 'node:v8': 'node-shim.ts' };

export async function serve() {
  const server = await createServer({
    // A cache of its own: several may run at a time.
    root: ROOT, configFile: false, logLevel: 'error', cacheDir: join(OUT, `cache-${process.pid}`), define: { 'process.env.JOURNEY_SAVES': 'undefined' },
    server: { hmr: false, watch: null }, optimizeDeps: { entries: ['tools/film/page/index.html'] }, worker: { format: 'es' },
    plugins: [{
      name: 'film', enforce: 'pre',
      resolveId: (id) => (SHIMS[id] ? join(HERE, 'page', SHIMS[id]) : undefined),
      configureServer: (made) => void made.middlewares.use(files),
    }],
  });
  await server.listen();
  return server;
}

export async function openPage(server, width, height) {
  const browser = await chromium.launch({ channel: 'chromium', args: [...(process.platform === 'win32' ? ['--use-angle=d3d11'] : []), '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
  const page = await browser.newPage({ viewport: { width, height } });
  await page.addInitScript({ path: join(ROOT, 'e2e/fake-pointer-lock.js') });
  await page.addInitScript(`window.unpack = ${unpack}`);
  page.setDefaultTimeout(0);
  page.on('pageerror', (error) => console.log('  page:', error.stack?.slice(0, 600)));
  page.on('console', (line) => ['error', 'warning'].includes(line.type()) && console.log('  page:', line.text().slice(0, 300)));
  await page.goto(new URL('/tools/film/page/index.html', server.resolvedUrls.local[0]).href);
  await page.waitForFunction(() => 'filming' in window, null, { timeout: 120_000 });
  await page.evaluate(() => window.filming.ready);
  return { browser, page };
}
