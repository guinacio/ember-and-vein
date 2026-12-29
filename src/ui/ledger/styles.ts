/** The ledger's look, scoped under `.ev-ledger`: rag paper, brown ink, red earth (docs/02 §7). */
const PAPER = '#DFD3BA';
const INK = '#1E1815';
const RED = '#8A3B28';
const HIS = "'Segoe Script', 'Bradley Hand', 'Snell Roundhand', 'Apple Chancery', 'URW Chancery L', cursive";
const MINE = "'Segoe Print', 'Ink Free', 'Noteworthy', 'Comic Neue', 'Bradley Hand', cursive";
const PLAIN = "'Iowan Old Style', 'Palatino Linotype', Palatino, Georgia, serif";

export const LEDGER_CSS = `
.ev-ledger {
  position: absolute; inset: 0; z-index: 1; display: flex; flex-direction: column; align-items: center; justify-content: center;
  pointer-events: none; user-select: none; color: ${INK}; font: 18px/1.5 ${MINE};
}
.ev-ledger[hidden] { display: none; }
.ev-ledger * { box-sizing: border-box; margin: 0; padding: 0; }
.ev-ledger[data-plain='true'], .ev-ledger[data-plain='true'] .ev-ledger-page { font-family: ${PLAIN}; }
.ev-ledger-tabs { display: flex; gap: 4px; }
.ev-ledger-tabs span { padding: 4px 16px 2px; background: #b9ab8f; border-radius: 4px 4px 0 0; font-size: 16px; }
.ev-ledger-tabs span[aria-current] { background: ${PAPER}; color: ${RED}; }
.ev-ledger-pages {
  display: grid; grid-template-columns: 2fr 3fr; width: min(1040px, 92vw); height: min(620px, 74vh);
  background: ${PAPER}; box-shadow: 0 12px 40px rgba(0,0,0,.6);
}
.ev-ledger-page { padding: 26px 32px; overflow: hidden; }
.ev-ledger-page[data-hand='his'] { font-family: ${HIS}; color: #3b2a1c; }
.ev-ledger-page:first-child { border-right: 1px solid #a8987a; box-shadow: inset -18px 0 24px -18px rgba(30,24,21,.45); }
.ev-ledger-page h2 { font-weight: 400; font-size: 24px; color: ${RED}; margin-bottom: 10px; }
.ev-ledger-page p { margin-bottom: 10px; }
.ev-ledger-page ol, .ev-ledger-page ul { list-style: none; }
.ev-ledger-page li { padding: 1px 0 1px 18px; position: relative; }
.ev-ledger-page li[aria-current]::before { content: '–'; position: absolute; left: 2px; color: ${RED}; }
.ev-ledger-page li.ev-done { opacity: .6; text-decoration: line-through; }
.ev-ledger-drawing { float: right; width: 200px; height: 92px; margin: -34px 0 6px 20px; }
.ev-ledger-hill { display: block; width: 100%; height: 40%; margin-bottom: 8px; }
.ev-ledger-drawing path, .ev-ledger-hill path { fill: none; stroke: #4a3423; stroke-width: 1.3; stroke-linecap: round; stroke-linejoin: round; }
.ev-ledger-hill path { stroke-width: .25; }
.ev-ledger-hill text { font-size: 1px; fill: ${RED}; text-anchor: middle; }
.ev-ledger-keys { margin-top: 10px; color: ${PAPER}; font: 15px ${PLAIN}; text-shadow: 0 1px 2px ${INK}, 0 0 8px ${INK}; }
`;
