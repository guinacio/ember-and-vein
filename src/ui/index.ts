/** Quiet DOM overlay: reticle, prompt, wind-up arc, remarks, debug panel and title card. */
import type { CreateHud, Hud } from '../contracts/presentation';
import { chargeArc, element, titleCard } from './dom';
import { settingsPanel } from './settings';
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

  const settings = settingsPanel(doc);
  const panel = element(doc, 'div', 'ev-anvil');
  const result = element(doc, 'div', 'ev-result');
  result.hidden = true;
  result.setAttribute('role', 'status');
  const name = element(doc, 'div');
  const graph = element(doc, 'canvas');
  graph.width = 800;
  graph.height = 104;
  const ctx = graph.getContext('2d')!;
  const stats = element(doc, 'div');
  const profile = element(doc, 'div', 'ev-profile');
  const slice = element(doc, 'canvas');
  slice.width = 148;
  slice.height = 128;
  const detail = slice.getContext('2d')!;
  profile.append(graph, slice);
  panel.append(name, profile, stats);
  panel.hidden = true;
  hud.append(
    result,
    panel,
    element(doc, 'style', '', HUD_CSS),
    reticle,
    charge.svg,
    prompt,
    remarkLine,
    titleCard(doc, settings.node),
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
    setResult: onChange<string | null>((text) => {
      result.hidden = !text;
      result.textContent = text ?? '';
    }, null),
    setAnvil(data) {
      panel.hidden = !data;
      if (!data) return;
      if (name.textContent !== data.name) name.textContent = data.name;
      if (stats.textContent !== data.stats) stats.textContent = data.stats;
      ctx.clearRect(0, 0, 800, 104);
      // Use the original axis as the fixed reference even as the piece turns.
      const radius = Math.max(.016, -Math.min(...data.bottom, ...data.guideBottom), ...data.top, ...data.guideTop);
      const y = (height: number) => 46 - height * 40 / radius;
      const x = (i: number) => 4 + data.edges[i] * 792;
      const last = data.top.length - 1;
      const middle = (i: number) => data.cap && i === last ? x(i) : (x(i)+x(i+1))/2;
      // Follow the same station centres as the rendered mesh.
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(x(0), y(data.top[0]));
      data.top.forEach((h,i) => ctx.lineTo(middle(i), y(h)));
      ctx.lineTo(x(data.top.length), y(data.cap?.max ?? data.top[last]));
      ctx.lineTo(x(data.bottom.length), y(data.cap?.min ?? data.bottom[last]));
      for (let i=data.bottom.length-1; i>=0; i--) ctx.lineTo(middle(i),y(data.bottom[i]));
      ctx.lineTo(x(0),y(data.bottom[0]));
      ctx.closePath();
      ctx.clip();
      for (let i = 0; i < data.top.length; i++) {
        const heat = Math.max(0, Math.min(1, (data.heat[i] - 750) / 720));
        ctx.fillStyle = heat ? `hsl(${heat * 44} 90% ${33 + 35 * heat}%)` : '#737d85';
        ctx.fillRect(x(i), 0, x(i + 1) - x(i) + .5, 94);
      }
      const cut = data.cut;
      if (cut) {
        if (cut.slope) {
          ctx.beginPath();
          ctx.moveTo(4,0);
          ctx.lineTo(796,0);
          if (data.cap) ctx.lineTo(796, y(data.cap.max + cut.slope*(data.cap.min-data.cap.max)));
          for (let i=data.top.length-1; i>=0; i--) {
            const f = cut.slope * Math.max(0,data.edges[i+1]-cut.start)/Math.max(1e-6,1-cut.start);
            ctx.lineTo(middle(i),y(data.top[i] + f*(data.bottom[i]-data.top[i])));
          }
          ctx.closePath();
          ctx.clip();
        }
        ctx.fillStyle = cut.trim || cut.slope ? '#f85339ca' : '#f8b85388';
        ctx.fillRect(4+cut.start*792,0,792,94);
      }
      ctx.restore();
      ctx.save();
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(255,246,224,.66)';
      ctx.setLineDash([9, 7]);
      ctx.beginPath();
      ctx.moveTo(x(0), y(0));
      ctx.lineTo(x(data.top.length), y(0));
      ctx.stroke();
      ctx.restore();
      if (data.guideTop.length) {
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = '#ffe6ac';
        for (const side of [data.guideTop, data.guideBottom]) {
          ctx.beginPath();
          ctx.moveTo(x(0), y(side[0]));
          side.forEach((r, i) => ctx.lineTo(middle(i), y(r)));
          ctx.lineTo(x(data.top.length), y(side[last]));
          ctx.stroke();
        }
      }
      ctx.fillStyle = '#fff';
      ctx.fillRect(2 + (cut?.start ?? data.aim) * 792, 0, 4, 92);
      ctx.fillStyle = '#534030';
      ctx.fillRect(4, 98, 792, 6);
      ctx.fillStyle = '#efa950';
      ctx.fillRect(4, 98, 792 * data.power, 6);

      detail.clearRect(0,0,148,128);
      const xx = data.section.filter((_, i) => i%2 === 0);
      const yy = data.section.filter((_, i) => i%2 === 1);
      const cx = (Math.min(...xx)+Math.max(...xx))/2, cy = (Math.min(...yy)+Math.max(...yy))/2;
      const zoom = 86/Math.max(Math.max(...xx)-Math.min(...xx), Math.max(...yy)-Math.min(...yy), .001);
      const outline = (points: number[], fill: string, stroke: string) => {
        detail.beginPath();
        for (let j = 0; j < points.length; j+=2) {
          detail.lineTo(74+(points[j]-cx)*zoom,48+(points[j+1]-cy)*zoom);
        }
        detail.closePath();
        detail.fillStyle = fill;
        detail.fill();
        detail.strokeStyle = stroke;
        detail.lineWidth = 2;
        detail.stroke();
      };
      if (cut?.after.length) {
        outline(data.section, '#b64229', '#ff7654');
        outline(cut.after, '#687988', '#ffe6ac');
      } else outline(data.section, '#687988', '#ffe6ac');
      detail.fillStyle = cut?.blocked ? '#ff8762' : '#dec795';
      detail.font = '19px monospace';
      detail.textAlign = 'center';
      detail.fillText(cut?.after.length ? 'END VIEW' : 'AT AIM', 74, 121);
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

    setSettings: (current, callback) => settings.set(current, callback),

    setTitleVisible: onChange<boolean>((visible) => {
      hud.classList.toggle('ev-title-open', visible);
    }, true),
  };

  return api;
};
