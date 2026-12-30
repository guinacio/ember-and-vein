/** Plays chapters as the test does and writes down every input, with a sheet of small pictures to choose shots from. */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { OUT, openPage } from './server.mjs';

/** Between two pictures on the sheet (s of play). */
const EVERY_S = 6;

export async function scout(server, n) {
  const { browser, page } = await openPage(server, 480, 270);
  const got = await page.evaluate(async ([n, everyS]) => window.filming.scout(n, window.unpack(await (await fetch(`/save/${n}`)).text()), everyS), [n, EVERY_S]);
  writeFileSync(join(OUT, `${n}.recs.json`), JSON.stringify(got.recs));
  writeFileSync(join(OUT, `${n}.notes.txt`), got.notes.map(([step, line]) => `${String(step).padStart(6)}  ${line}`).join('\n'));
  const sheet = await browser.newPage({ viewport: { width: 2560, height: 1000 } });
  await sheet.setContent(`<style>body { margin: 0; background: #000; display: grid; grid-template-columns: repeat(10, 1fr) } div { position: relative } img { display: block; width: 100% }
    b { position: absolute; left: 4px; top: 2px; color: #ff0; font: bold 16px sans-serif; text-shadow: 0 0 3px #000, 0 0 3px #000 }</style>
    ${got.thumbs.map(([step, url]) => `<div><img src="${url}"><b>${step}</b></div>`).join('')}`);
  await sheet.screenshot({ path: join(OUT, `${n}.sheet.jpg`), type: 'jpeg', quality: 80, fullPage: true });
  await browser.close();
  console.log(`${n}  ${got.name}: ${got.recs.length} steps`, got.error, got.failed.join('; '));
}
