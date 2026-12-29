/** HUD styles, every rule scoped under `.ev-hud`. Colours from docs/02. */
import { MARK_COLOURS } from './anvilDraw';

const INK = '#1E1815';
const PAPER = '#DFD3BA';
const EMBER = '#E85D1A';
const BRASS = '#CDB075';

const SERIF = "'Iowan Old Style', 'Palatino Linotype', Palatino, 'Book Antiqua', Georgia, serif";
const MONO = "ui-monospace, 'Cascadia Mono', Consolas, Menlo, monospace";
const CHALK_SHADOW = `0 1px 2px ${INK}, 0 0 8px ${INK}`;

// F1: the guide band's colours, from the one table the drawing uses, for the legend chips and the advice line's edge.
const MARKED = (Object.entries(MARK_COLOURS) as [string, string | null][]).filter(([, colour]) => colour);
const MARK_CSS = MARKED.map(([mark, colour]) => `.ev-hud .ev-chip[data-mark='${mark}']::before { background: ${colour}; }`).join('\n');
const ADVICE_CSS = MARKED.map(([mark, colour]) => `.ev-hud .ev-advice[data-mark='${mark}'] { border-left-color: ${colour}; }`).join('\n');

export const HUD_CSS = `
.ev-hud {
  position: absolute; inset: 0; overflow: hidden;
  pointer-events: none; user-select: none;
  color: ${PAPER}; font-family: ${SERIF};
}
.ev-hud * { box-sizing: border-box; margin: 0; padding: 0; }

.ev-hud .ev-result {
  position: absolute; top: 7%; left: 50%; transform: translateX(-50%);
  padding: 12px 24px; text-align: center; white-space: nowrap;
  background: rgba(19,16,14,.88); color: ${BRASS}; border-block: 1px solid #987549;
  font: clamp(15px, 1.5vw, 24px) ${SERIF}; letter-spacing: .045em;
}
.ev-hud .ev-anvil {
  position: absolute; top: 4%; left: 50%; transform: translateX(-50%);
  width: min(540px, 96%); padding: 12px 18px;
  background: rgba(19,16,14,.88); border-top: 1px solid ${BRASS};
  font: 12px/1.4 ${MONO}; text-align: center;
}
.ev-hud .ev-anvil div:first-child { color: ${BRASS}; font: 17px ${SERIF}; }
.ev-hud .ev-ends { display: flex; justify-content: space-between; margin: 6px calc(17% + 10px) -6px 0; color: #b9ab8f; font-size: 10px; letter-spacing: 0.06em; }
.ev-hud .ev-profile { display: grid; grid-template-columns: 1fr 17%; gap: 10px; align-items: center; margin: 8px 0; }
.ev-hud .ev-profile canvas { display: block; width: 100%; min-width: 0; }
.ev-hud .ev-profile canvas + canvas { border-left: 1px solid #654b34; }
.ev-hud .ev-legend { display: flex; flex-wrap: wrap; justify-content: center; gap: 2px 10px; margin: -2px 0 6px; color: #b9ab8f; font-size: 10px; }
.ev-hud .ev-chip::before { content: ''; display: inline-block; width: 8px; height: 8px; margin-right: 4px; }
${MARK_CSS}
.ev-hud .ev-chip[data-mark='cut']::before { background: repeating-linear-gradient(135deg, ${MARK_COLOURS.cut} 0 2px, #3b3430 2px 3px); }
.ev-hud .ev-advice { margin: 0 0 6px; padding: 3px 8px; border-left: 4px solid #8a7a5c; background: rgba(255,246,224,.06); color: #fff6e0; font-size: 13px; text-align: left; }
${ADVICE_CSS}
/* The rules above set display, which beats the [hidden] attribute: say it again for these two. */
.ev-hud .ev-legend[hidden], .ev-hud .ev-advice[hidden] { display: none; }
.ev-hud .ev-under { color: #dec795; margin: -2px 0 6px; text-align: right; }
/* Replay fix H1: the hearth's heat, shown without Shift where the anvil panel would be. */
.ev-hud .ev-heat {
  position: absolute; top: 4%; left: 50%; transform: translateX(-50%);
  width: min(440px, 90%); padding: 8px 14px 6px;
  background: rgba(19,16,14,.78); border-top: 1px solid ${BRASS};
  text-align: center;
}
.ev-hud .ev-heat[hidden] { display: none; }
.ev-hud .ev-heat-label { color: #fff6e0; font: 14px/1.4 ${MONO}; letter-spacing: .02em; margin-bottom: 4px; }
.ev-hud .ev-heat canvas { display: block; width: 100%; height: 16px; }
.ev-hud .ev-reticle {
  position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%);
  width: 4px; height: 4px; border-radius: 50%;
  background: ${BRASS}; border: 0 solid ${BRASS};
  box-shadow: 0 0 3px ${INK};
  opacity: 0.85;
  transition: width 0.16s ease-out, height 0.16s ease-out, background-color 0.16s, border-width 0.16s, opacity 0.16s;
}
.ev-hud .ev-reticle[data-mode='active'] {
  width: 18px; height: 18px;
  background: transparent; border-width: 1.5px;
  box-shadow: 0 0 6px rgba(205, 176, 117, 0.55), inset 0 0 4px rgba(30, 24, 21, 0.6);
}
.ev-hud .ev-reticle[data-mode='hidden'] { opacity: 0; }

.ev-hud .ev-charge {
  position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%);
  width: 48px; height: 48px; opacity: 0; transition: opacity 0.18s;
  filter: drop-shadow(0 0 2px ${INK});
}
.ev-hud .ev-charge.ev-show { opacity: 1; }
.ev-hud .ev-charge path { fill: none; stroke-width: 2.5; stroke-linecap: round; }
.ev-hud .ev-charge .ev-track { stroke: ${PAPER}; opacity: 0.22; }
.ev-hud .ev-charge .ev-fill { stroke: ${BRASS}; stroke-dasharray: 1 2; stroke-dashoffset: 1; }
.ev-hud .ev-charge.ev-full .ev-fill { stroke: ${EMBER}; }

.ev-hud .ev-prompt {
  position: absolute; left: 50%; bottom: calc(9% + 64px); transform: translateX(-50%);
  width: max-content; max-width: 94%; text-align: center; font-size: 15px; letter-spacing: 0.04em;
  text-shadow: ${CHALK_SHADOW};
  opacity: 0; visibility: hidden; transition: opacity 0.18s, visibility 0s 0.18s;
}
.ev-hud .ev-prompt.ev-show { opacity: 0.85; visibility: visible; transition: opacity 0.18s; }

.ev-hud .ev-remark {
  position: absolute; left: 50%; bottom: 9%; transform: translateX(-50%);
  width: max-content; max-width: min(560px, 86%);
  text-align: center; font-style: italic; font-size: 18px; line-height: 1.4;
  text-shadow: ${CHALK_SHADOW};
  opacity: 0; transition: opacity 1.2s ease-in;
}
.ev-hud .ev-remark.ev-show { opacity: 0.92; transition: opacity 0.35s ease-out; }

.ev-hud .ev-caption {
  position: absolute; left: 50%; bottom: 3.5%; transform: translateX(-50%);
  width: max-content; max-width: 86%; text-align: center; font-size: 14px; letter-spacing: 0.04em;
  color: ${BRASS}; text-shadow: ${CHALK_SHADOW};
  opacity: 0; transition: opacity 0.8s ease-in;
}
.ev-hud .ev-caption.ev-show { opacity: 0.95; transition: opacity 0.12s ease-out; }

.ev-hud .ev-debug {
  position: absolute; left: 12px; top: 12px; z-index: 2;
  padding: 8px 10px; max-height: calc(100% - 24px); overflow: hidden;
  white-space: pre; font: 12px/1.45 ${MONO};
  background: rgba(30, 24, 21, 0.78); border-left: 2px solid ${BRASS};
}
.ev-hud .ev-debug[hidden] { display: none; }

.ev-hud .ev-title {
  position: absolute; inset: 0; z-index: 1;
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px;
  padding: 24px; text-align: center;
  background: rgba(30, 24, 21, 0.72);
  opacity: 0; visibility: hidden; transition: opacity 0.5s, visibility 0s 0.5s;
}
.ev-hud.ev-title-open .ev-title { opacity: 1; visibility: visible; transition: opacity 0.25s; }
.ev-hud.ev-title-open .ev-reticle,
.ev-hud.ev-title-open .ev-charge,
.ev-hud.ev-title-open .ev-prompt,
.ev-hud.ev-title-open .ev-heat { visibility: hidden; }

.ev-hud .ev-title h1 {
  font-weight: 400; font-size: clamp(36px, 7vw, 68px); letter-spacing: 0.05em;
  text-shadow: 0 0 24px rgba(232, 93, 26, 0.35), 0 2px 4px ${INK};
}
.ev-hud .ev-modes {
  pointer-events: auto; user-select: none; display: flex; flex-direction: column; align-items: center; gap: 6px; font-size: 17px;
}
.ev-hud .ev-modes[hidden] { display: none; }
.ev-hud .ev-mood { font-style: italic; font-size: 17px; opacity: 0.82; }
.ev-hud .ev-enter {
  color: ${EMBER}; font-size: 20px; letter-spacing: 0.14em;
  margin: 8px 0; padding: 6px 4px; border-bottom: 1px solid ${EMBER};
  text-shadow: ${CHALK_SHADOW};
}
.ev-hud .ev-keys { pointer-events: auto; user-select: none; font-size: 14px; }
/* Unfolded, the keys take the place of the settings: the card never scrolls, since the HUD lets the click through to the
   canvas. Four groups in two columns, scaled by the window's height, with sizes in em so the whole block shrinks together. */
.ev-hud .ev-title[data-keys='open'] .ev-settings { display: none; }
.ev-hud .ev-controls {
  display: grid; grid-template-columns: repeat(2, max-content); justify-content: center; align-items: start;
  gap: 1.3em 3.2em; font-size: clamp(9px, min(1.45vh, 0.85vw), 13.5px);
}
/* A Journey has seven groups to Free forge's four: they fill three columns, and take no more height. */
.ev-hud .ev-controls[data-mode='journey'] {
  display: block; columns: 3; column-gap: 2.4em; font-size: clamp(9px, min(1.45vh, 0.78vw), 13px);
}
.ev-hud .ev-controls[data-mode='journey'] dl { break-inside: avoid; margin-bottom: 1.3em; }
.ev-hud .ev-controls[hidden] { display: none; }
.ev-hud .ev-controls h2 {
  grid-column: 1 / -1; color: ${BRASS};
  font-weight: 400; font-style: italic; font-size: 1.1em; margin-bottom: 0.3em;
}
.ev-hud .ev-controls dl {
  display: grid; grid-template-columns: auto auto; gap: 0.2em 1em;
  text-align: left;
}
.ev-hud .ev-controls dt { text-align: right; white-space: nowrap; color: ${BRASS}; }
.ev-hud .ev-controls dd { opacity: 0.88; }

.ev-hud .ev-settings {
  pointer-events: auto; user-select: none; display: flex; flex-direction: column; align-items: center; gap: 6px;
  padding: 8px 18px; border-block: 1px solid #654b34; background: rgba(19,16,14,.55);
}
.ev-hud .ev-settings h2 { color: ${BRASS}; font-weight: 400; font-style: italic; font-size: 15px; }
.ev-hud .ev-setting { display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 4px 12px; font-size: 13.5px; }
.ev-hud .ev-setting[hidden] { display: none; }
.ev-hud .ev-label { color: ${BRASS}; }
.ev-hud .ev-hint { opacity: 0.7; font-style: italic; font-size: 12.5px; }
.ev-hud .ev-segments { display: inline-flex; }
.ev-hud .ev-option {
  font: inherit; color: ${PAPER}; background: transparent; cursor: pointer;
  padding: 3px 12px; border: 1px solid #987549; letter-spacing: 0.04em;
}
.ev-hud .ev-segments .ev-option + .ev-option { border-left-width: 0; }
.ev-hud .ev-option:hover { background: rgba(205, 176, 117, 0.14); }
.ev-hud .ev-option:focus-visible { outline: 1px solid ${EMBER}; outline-offset: 2px; }
.ev-hud .ev-option[aria-pressed='true'] { background: rgba(232, 93, 26, 0.28); color: #fff3dc; border-color: ${EMBER}; }
.ev-hud .ev-toggle .ev-state { margin-left: 8px; font-style: italic; opacity: 0.85; }

/* The keys of one place, beside the work. */
.ev-hud .ev-here {
  position: absolute; right: 2%; top: 50%; transform: translateY(-50%);
  padding: 12px 18px; background: rgba(19,16,14,.88); border-top: 1px solid ${BRASS};
}
.ev-hud .ev-here[hidden] { display: none; }
.ev-hud .ev-here .ev-controls { grid-template-columns: max-content; gap: 1em; font-size: clamp(10px, 1.45vh, 13.5px); }

@media (max-height: 960px) {
  .ev-hud .ev-title { gap: 8px; padding: 12px; }
  .ev-hud .ev-title h1 { font-size: 34px; }
  .ev-hud .ev-mood { display: none; }
  .ev-hud .ev-enter { margin: 0; font-size: 17px; }
}
@media (max-width: 1000px) {
  .ev-hud .ev-controls { grid-template-columns: max-content; }
}
`;
