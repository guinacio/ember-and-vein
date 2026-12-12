/** Quiet DOM overlay: reticle, prompt, wind-up arc, remarks, debug panel and title card. */
import type { CreateHud, Hud } from '../contracts/presentation';
import { chargeArc, element, titleCard } from './dom';
import { onChange, quantiseCharge, remarkDurationMs } from './logic';
import { HUD_CSS } from './styles';

export const createHud: CreateHud = (root) => {
  const doc = root.ownerDocument;
  // The title card is up from the start; the game hides it once the player clicks in.
  const hud = element(doc, 'div', 'ev-hud ev-title-open');

  const reticle = element(doc, 'div', 'ev-reticle');
  reticle.dataset.mode = 'idle';
  const charge = chargeArc(doc);
  const prompt = element(doc, 'div', 'ev-prompt');
  const remarkLine = element(doc, 'div', 'ev-remark');
  remarkLine.setAttribute('aria-live', 'polite');
  const debug = element(doc, 'pre', 'ev-debug');
  debug.hidden = true;

  const panel = element(doc, 'div', 'ev-anvil');
  const name = element(doc, 'div');
  const graph = element(doc, 'canvas');
  graph.width = 800;
  graph.height = 104;
  const ctx = graph.getContext('2d')!;
  const stats = element(doc, 'div');
  panel.append(name, graph, stats);
  panel.hidden = true;
  hud.append(
    panel,
    element(doc, 'style', '', HUD_CSS),
    reticle,
    charge.svg,
    prompt,
    remarkLine,
    titleCard(doc),
    debug,
  );
  root.append(hud);

  let remarkTimer: ReturnType<typeof setTimeout> | undefined;
  let remarkText = '';

  const setCharge = onChange<number | null>((value) => {
    charge.svg.classList.toggle('ev-show', value !== null);
    // Keep the last fill while the arc fades out.
    if (value === null) return;
    charge.svg.classList.toggle('ev-full', value >= 1);
    charge.fill.style.strokeDashoffset = String(1 - value);
  }, null);

  const api: Hud = {
    setAnvil(data) {
      panel.hidden = !data;
      if (!data) return;
      if (name.textContent !== data.name) name.textContent = data.name;
      if (stats.textContent !== data.stats) stats.textContent = data.stats;
      ctx.clearRect(0, 0, 800, 104);
      const base = Math.min(...data.bottom);
      const scale = 80 / Math.max(.032, Math.max(...data.top, ...data.target) - base);
      const y = (height: number) => 86 - (height - base) * scale;
      const x = (i: number) => 4 + data.edges[i] * 792;
      for (let i = 0; i < data.top.length; i++) {
        const top = y(data.top[i]);
        const heat = Math.max(0, Math.min(1, (data.heat[i] - 750) / 720));
        ctx.fillStyle = heat ? `hsl(${heat * 44} 90% ${33 + 35 * heat}%)` : '#737d85';
        ctx.fillRect(x(i), top, x(i + 1) - x(i) + .5, y(data.bottom[i]) - top);
      }
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#ffe6ac';
      ctx.beginPath();
      data.target.forEach((height, i) => ctx.lineTo((x(i) + x(i + 1)) / 2, y(height)));
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.fillRect(2 + data.aim * 792, 0, 4, 92);
      ctx.fillStyle = '#534030';
      ctx.fillRect(4, 98, 792, 6);
      ctx.fillStyle = '#efa950';
      ctx.fillRect(4, 98, 792 * data.power, 6);
    },
    setPrompt: onChange<string | null>((text) => {
      // Keep the old words while the prompt fades out.
      if (text) prompt.textContent = text;
      prompt.classList.toggle('ev-show', Boolean(text));
    }, null),

    setReticle: onChange<'idle' | 'active' | 'hidden'>((mode) => {
      reticle.dataset.mode = mode;
    }, 'idle'),

    setCharge: (charge01) => setCharge(quantiseCharge(charge01)),

    remark(text) {
      clearTimeout(remarkTimer);
      if (text && text !== remarkText) {
        remarkText = text;
        remarkLine.textContent = text;
      }
      remarkLine.classList.toggle('ev-show', Boolean(text));
      if (text) remarkTimer = setTimeout(() => remarkLine.classList.remove('ev-show'), remarkDurationMs(text));
    },

    setDebug: onChange<string | null>((text) => {
      debug.hidden = text === null;
      debug.textContent = text ?? '';
    }, null),

    setTitleVisible: onChange<boolean>((visible) => {
      hud.classList.toggle('ev-title-open', visible);
    }, true),
  };

  return api;
};
