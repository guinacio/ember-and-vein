// Makes docs/20_design_choices.html from docs/20_design_choices.md: the same
// list, with a search, filters and marks. Run it after the list has changed:
//   node docs/20_design_choices.mjs
import { readFileSync, writeFileSync } from 'node:fs';

const at = (name) => new URL(name, import.meta.url);
const md = readFileSync(at('./20_design_choices.md'), 'utf8');

const escape = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
/** The few marks the list uses inside a line. */
const inline = (s) =>
  escape(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>')
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>');

const first = new Set(/\*\*Start with these\*\*[^:]*: ([\d, ]+)\./.exec(md)[1].split(', '));

/** The sections in order, each with its rows and the lines written around them. */
const sections = [];
for (const line of md.split(/\r?\n/)) {
  const heading = /^(##|###) (.+)$/.exec(line);
  if (heading) {
    sections.push({ title: heading[2], group: heading[1] === '###' ? 'tracks' : 'lead', rows: [], notes: [] });
    continue;
  }
  const section = sections.at(-1);
  if (!section) continue;
  if (line.startsWith('|')) {
    const cells = line.slice(1, -1).split(' | ').map((c) => c.trim());
    if (cells[0] === '#' || cells[0].startsWith('---')) continue;
    if (cells.length !== 5) throw new Error(`Not five cells: ${line}`);
    const [n, chosen, others, why, cost] = cells;
    section.rows.push({ n, chosen, others, why, cost: cost.toLowerCase(), first: first.has(n) });
  } else if (line.trim() !== '') section.notes.push(line);
}
const filled = sections.filter((s) => s.rows.length > 0);
const rows = filled.flatMap((s) => s.rows);
const missing = [...first].filter((n) => !rows.some((r) => r.n === n));
if (missing.length > 0) throw new Error(`No such rows: ${missing.join(', ')}`);

const costs = { low: 'ok', medium: 'warn', high: 'bad' };
const row = (r) => `<li id="c${r.n}" data-cost="${r.cost}"${r.first ? ' data-first' : ''}>
<button class="mark" type="button" aria-pressed="false" title="Mark this one to change">${r.n}</button>
<div><p class="chosen">${inline(r.chosen)}</p>
<p><span class="lab">Instead of</span> ${inline(r.others)}</p>
<p><span class="lab">Because</span> ${inline(r.why)}</p></div>
<span class="tag ${costs[r.cost]}">${r.cost} cost</span></li>`;
const block = (s, i) => `<section data-group="${s.group}" id="s${i}">
<h2>${inline(s.title)} <span class="count">${s.rows.length}</span></h2>
${s.notes.map((n) => `<p class="hint">${inline(n)}</p>`).join('\n')}
<ol>
${s.rows.map(row).join('\n')}
</ol></section>`;

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Ember &amp; Vein · Design choices</title>
<!-- Made from 20_design_choices.md by 20_design_choices.mjs. Change those, not this. -->
<style>:root {
  --bg: #13100e; --panel: #1c1815; --panel2: #241f1b; --line: #3a322b; --line2: #4c4239;
  --text: #ece4d8; --muted: #a8998a; --ember: #ff7a2f; --ember2: #ffb15e;
  --ok: #8fbf7a; --warn: #e0b04a; --bad: #e0644a; --glow: #2c1a0f; --navbg: rgba(19,16,14,.95); --selbg: #3b2a17;
}
@media (prefers-color-scheme: light) {
  :root {
    --bg: #f6f1e8; --panel: #fffaf1; --panel2: #f0e8da; --line: #ddd2c0; --line2: #c9bba4;
    --text: #2a221a; --muted: #6b5d4e; --ember: #d9560f; --ember2: #a4480d;
    --ok: #3f7a2c; --warn: #855d06; --bad: #b8402a; --glow: #f8dcc0; --navbg: rgba(246,241,232,.96); --selbg: #f6dcc0;
  }
}
* { box-sizing: border-box; }
html { scroll-padding-top: 120px; }
body { margin: 0; color: var(--text); background: radial-gradient(1200px 700px at 15% -10%, var(--glow) 0%, transparent 60%), var(--bg); font: 15px/1.55 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
h1, h2 { font-family: Georgia, "Iowan Old Style", "Palatino Linotype", serif; font-weight: 600; }
h1 { font-size: 32px; margin: 0 0 6px; } h2 { font-size: 22px; margin: 0 0 6px; }
.count { color: var(--muted); font-size: 15px; font-family: system-ui, sans-serif; }
p { margin: 0 0 4px; } a { color: var(--ember2); }
code { font: 12.5px ui-monospace, "Cascadia Mono", Consolas, monospace; background: var(--panel2); padding: 0 4px; border-radius: 4px; }
main { max-width: 980px; margin: 0 auto; padding: 24px 20px 80px; }
.lede, .hint { color: var(--muted); max-width: 780px; } .hint { font-size: 13.5px; }
nav { position: sticky; top: 0; z-index: 2; background: var(--navbg); border-bottom: 1px solid var(--line); padding: 10px 20px; }
nav > div { max-width: 940px; margin: 0 auto; display: flex; flex-wrap: wrap; gap: 8px 12px; align-items: center; }
input[type=search] { flex: 1 1 220px; min-width: 0; font: inherit; color: var(--text); background: var(--panel); border: 1px solid var(--line2); border-radius: 8px; padding: 6px 10px; }
select, button { font: inherit; font-size: 13.5px; color: var(--text); background: var(--panel2); border: 1px solid var(--line2); border-radius: 8px; padding: 6px 10px; cursor: pointer; max-width: 100%; }
button:hover, select:hover { border-color: var(--ember); }
button[aria-pressed=true] { background: var(--selbg); color: var(--ember2); border-color: var(--ember); }
:focus-visible { outline: 2px solid var(--ember); outline-offset: 2px; }
#shown { color: var(--muted); font-size: 13.5px; }
section { margin: 34px 0; }
ol { list-style: none; margin: 10px 0 0; padding: 0; border: 1px solid var(--line); border-radius: 12px; background: var(--panel); }
li { display: grid; grid-template-columns: 52px 1fr auto; gap: 4px 12px; padding: 12px 14px; border-top: 1px solid var(--line); align-items: start; }
li:first-child { border-top: 0; }
.mark { padding: 3px 0; text-align: center; font-variant-numeric: tabular-nums; }
.chosen { font-weight: 600; } .lab { color: var(--muted); }
.tag { font-size: 12px; padding: 1px 8px; border-radius: 99px; border: 1px solid; white-space: nowrap; }
.ok { color: var(--ok); } .warn { color: var(--warn); } .bad { color: var(--bad); }
[hidden] { display: none !important; }
@media (max-width: 620px) { li { grid-template-columns: 44px 1fr; } .tag { grid-column: 2; justify-self: start; } nav { position: static; } html { scroll-padding-top: 0; } }
#where { width: 230px; }
</style>
</head>
<body>
<nav><div>
<input type="search" id="find" placeholder="Search ${rows.length} choices" aria-label="Search the choices">
<select id="where" aria-label="Section"><option value="">Every section</option><option value="lead">The lead's</option><option value="tracks">The track agents'</option>${filled.map((s, i) => `<option value="s${i}">${escape(s.title)}</option>`).join('')}</select>
<select id="cost" aria-label="Cost to change"><option value="">Any cost to change</option><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select>
<button type="button" id="first" aria-pressed="false">Start here (${first.size})</button>
<button type="button" id="marked" aria-pressed="false">Marked (0)</button>
<button type="button" id="copy" hidden>Copy marked</button>
<span id="shown" role="status"></span>
</div></nav>
<main>
<h1>Design choices</h1>
<p class="lede">Every choice of taste or design made while building the base game that you had not made yourself, with what else was considered. Press a number to mark a choice you would change, then copy the marked ones. The cost is how hard it is to change now: low is data or text, medium is one part of the game, high reaches several parts or old saves.</p>
<p id="none" class="lede" hidden>Nothing matches. Clear the search or the filters.</p>
${filled.map(block).join('\n')}
</main>
<script>
const by = (id) => document.getElementById(id);
const items = [...document.querySelectorAll('li')].map((li) => ({ li, button: li.querySelector('.mark'), words: li.textContent.toLowerCase() }));
const KEY = 'ember-vein-choices-marked';
let marked = new Set();
try { marked = new Set(JSON.parse(localStorage.getItem(KEY) ?? '[]')); } catch { /* the marks last as long as the page */ }
const pressed = (button) => button.getAttribute('aria-pressed') === 'true';

function show() {
  const words = by('find').value.toLowerCase().split(/\\s+/).filter(Boolean);
  const where = by('where').value;
  let shown = 0;
  for (const { li, button, words: text } of items) {
    const section = li.closest('section');
    const on = marked.has(li.id);
    button.setAttribute('aria-pressed', on);
    const fits = words.every((w) => text.includes(w))
      && (where === '' || section.id === where || section.dataset.group === where)
      && (by('cost').value === '' || li.dataset.cost === by('cost').value)
      && (!pressed(by('first')) || 'first' in li.dataset)
      && (!pressed(by('marked')) || on);
    li.hidden = !fits;
    if (fits) shown++;
  }
  for (const s of document.querySelectorAll('section')) s.hidden = !s.querySelector('li:not([hidden])');
  by('shown').textContent = shown === items.length ? '' : shown + ' shown';
  by('none').hidden = shown > 0;
  by('marked').textContent = 'Marked (' + marked.size + ')';
  by('copy').hidden = marked.size === 0;
}
for (const id of ['find', 'where', 'cost']) by(id).addEventListener('input', show);
for (const id of ['first', 'marked']) by(id).addEventListener('click', (e) => { e.target.setAttribute('aria-pressed', !pressed(e.target)); show(); });
for (const { li, button } of items) button.addEventListener('click', () => {
  if (!marked.delete(li.id)) marked.add(li.id);
  try { localStorage.setItem(KEY, JSON.stringify([...marked])); } catch { /* as above */ }
  show();
});
by('copy').addEventListener('click', async () => {
  const text = items.filter(({ li }) => marked.has(li.id)).map(({ li, button }) => button.textContent + ': ' + li.querySelector('.chosen').textContent).join('\\n');
  try { await navigator.clipboard.writeText('I would change these design choices:\\n' + text); by('copy').textContent = 'Copied'; }
  catch { by('copy').textContent = 'Could not copy'; }
  setTimeout(() => { by('copy').textContent = 'Copy marked'; }, 1500);
});
show();
</script>
</body>
</html>
`;
writeFileSync(at('./20_design_choices.html'), html);
console.log(`${rows.length} choices in ${filled.length} sections`);
