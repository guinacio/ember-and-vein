/** Quiet DOM overlay: reticle, prompt, wind-up arc, remarks, debug panel and title card. */
import type { CreateHud, GameMode, Hud } from '../contracts/presentation';
import { chargeArc, element, keyLists, titleCard } from './dom';
import {
  adviceLine, BAND_H, BAND_Y, centroid, coalsEdgePx, fitCaption, fitOutlines, hammerLine, peenAlong, HEAT_H, HEAT_W, heatColour, holeRings,
  isTouching, KERF_COLOUR, kerfNotch, kerfShadeAtAim, lowestY, MARK_COLOURS, MARK_LEGEND, markRuns,
  patchSpanPx, profileRadius, sightAlpha, SLICE_H, SLICE_W, STRIP_H, STRIP_W, TIP_MARK_COLOUR, TIP_MARK_W,
  supportCaption,
  sliceX, sliceY, splitRuns, stripEnds,
} from './anvilDraw';
import { modesPanel } from './modes';
import { settingsPanel } from './settings';
import { controlsAt, onChange, quantiseCharge, remarkDurationMs } from './logic';
import { HUD_CSS } from './styles';

export const createHud: CreateHud = (root) => {
  const doc = root.ownerDocument;
  // The title card is up from the start; the game hides it once the player clicks in.
  const hud = element(doc, 'div', 'ev-hud ev-title-open');

  const reticle = element(doc, 'div', 'ev-reticle');
  reticle.dataset.mode = 'idle';
  const charge = chargeArc(doc);
  const prompt = element(doc, 'div', 'ev-prompt');
  // Once it has faded out the words go too: a hidden prompt must not keep the last station's hints in the page.
  prompt.addEventListener('transitionend', () => {
    if (!prompt.classList.contains('ev-show')) prompt.textContent = '';
  });
  const remarkLine = element(doc, 'div', 'ev-remark');
  remarkLine.setAttribute('aria-live', 'polite');
  const captionLine = element(doc, 'div', 'ev-caption');
  captionLine.setAttribute('aria-live', 'polite');
  const debug = element(doc, 'pre', 'ev-debug');
  debug.hidden = true;

  const modes = modesPanel(doc);
  const settings = settingsPanel(doc);
  const title = titleCard(doc, modes.node, settings.node);
  /** The keys of where the player is, while they ask for them. */
  const here = element(doc, 'div', 'ev-here');
  here.hidden = true;
  let mode: GameMode = 'forge';
  const panel = element(doc, 'div', 'ev-anvil');
  const result = element(doc, 'div', 'ev-result');
  result.hidden = true;
  result.setAttribute('role', 'status');
  const name = element(doc, 'div');
  const graph = element(doc, 'canvas');
  graph.width = STRIP_W;
  graph.height = STRIP_H;
  const ctx = graph.getContext('2d')!;
  const stats = element(doc, 'div');
  const profile = element(doc, 'div', 'ev-profile');
  const slice = element(doc, 'canvas');
  slice.width = 148;
  slice.height = 128;
  const detail = slice.getContext('2d')!;
  profile.append(graph, slice);
  // What is under the aim, in words: legible at the panel's size, unlike text drawn into the small inset.
  const underLine = element(doc, 'div', 'ev-under');
  // F1: what the band's colours mean, and the one line of advice for the station at the aim.
  const legend = element(doc, 'div', 'ev-legend');
  for (const { mark, label } of MARK_LEGEND) {
    const chip = element(doc, 'span', 'ev-chip');
    chip.dataset.mark = mark;
    chip.textContent = label;
    legend.append(chip);
  }
  const advice = element(doc, 'div', 'ev-advice');
  // docs/18 U1: which end of the bar each end of the strip is.
  const ends = element(doc, 'div', 'ev-ends');
  const [leftEnd, rightEnd] = [element(doc, 'span'), element(doc, 'span')];
  ends.append(leftEnd, rightEnd);
  panel.append(name, ends, profile, legend, advice, underLine, stats);
  panel.hidden = true;
  // Replay fix H1: the bar's heat at the hearth, a thin strip from the tongs to the free end under one line of words.
  const heatPanel = element(doc, 'div', 'ev-heat');
  heatPanel.hidden = true;
  const heatWords = element(doc, 'div', 'ev-heat-label');
  const heatStrip = element(doc, 'canvas');
  heatStrip.width = HEAT_W;
  heatStrip.height = HEAT_H;
  const heatCtx = heatStrip.getContext('2d')!;
  heatPanel.append(heatWords, heatStrip);
  hud.append(
    result,
    panel,
    heatPanel,
    element(doc, 'style', '', HUD_CSS),
    reticle,
    charge.svg,
    prompt,
    remarkLine,
    captionLine,
    here,
    title.node,
    debug,
  );
  root.append(hud);

  /** A line of words that shows, stays long enough to read, and fades on its own. */
  const passingLine = (line: HTMLElement) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    return (text: string) => {
      clearTimeout(timer);
      // Keep the last words while the line fades out.
      if (text && text !== line.textContent) line.textContent = text;
      line.classList.toggle('ev-show', Boolean(text));
      if (text) timer = setTimeout(() => line.classList.remove('ev-show'), remarkDurationMs(text));
    };
  };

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
      const end = stripEnds(!!data.mirrored);
      if (leftEnd.textContent !== end.left) leftEnd.textContent = end.left;
      if (rightEnd.textContent !== end.right) rightEnd.textContent = end.right;
      ctx.clearRect(0, 0, STRIP_W, STRIP_H);
      // Round 3: held by the tip the bar lies the other way round in the view, and so does the strip (all but the
      // power bar, which fills as it always has).
      if (data.mirrored) ctx.setTransform(-1, 0, 0, 1, STRIP_W, 0);
      const marks = data.guideMarks;
      legend.hidden = !marks;
      const line = adviceLine(data);
      advice.hidden = !line.text;
      if (advice.textContent !== line.text) advice.textContent = line.text;
      advice.dataset.mark = line.mark;
      // Use the original axis as the fixed reference even as the piece turns.
      const radius = profileRadius(Math.max(.016, -Math.min(...data.bottom, ...data.guideBottom), ...data.top, ...data.guideTop), data.under);
      const y = (height: number) => 46 - height * 40 / radius;
      const x = (i: number) => 4 + data.edges[i] * 792;
      const last = data.top.length - 1;
      const under = data.under;
      if (under) {
        // The anvil top under each station: a solid band, a gap where nothing is under the bar.
        ctx.fillStyle = '#5d6066';
        ctx.strokeStyle = '#9aa0a6';
        ctx.lineWidth = 2;
        for (let i = 0; i < under.length && i < data.top.length; i++) {
          if (!Number.isFinite(under[i])) continue;
          const top = Math.min(96, y(under[i]));
          ctx.fillRect(x(i), top, x(i + 1) - x(i) + .5, 96 - top);
          ctx.beginPath();
          ctx.moveTo(x(i), top);
          ctx.lineTo(x(i + 1), top);
          ctx.stroke();
        }
      }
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
        ctx.fillStyle = heatColour(data.heat[i]);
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
      const contact = data.contact;
      if (contact) {
        // Underside by contact: solid green where it rests, dashed brown where there is a gap.
        ctx.save();
        for (let i = 0; i < contact.length && i < data.bottom.length; i++) {
          const touching = isTouching(contact[i]);
          ctx.strokeStyle = touching ? '#7fd28a' : '#9a6a3a';
          ctx.lineWidth = touching ? 3 : 2;
          ctx.setLineDash(touching ? [] : [4, 4]);
          ctx.beginPath();
          ctx.moveTo(x(i), y(data.bottom[i]));
          ctx.lineTo(x(i + 1), y(data.bottom[i]));
          ctx.stroke();
        }
        ctx.restore();
      }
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
      if (marks) {
        // The guide band: its own row under the strip, one colour per run of stations, hatched where it is cut work.
        ctx.save();
        for (const run of markRuns(marks)) {
          const x0 = x(run.from), w = x(run.to) - x0;
          ctx.fillStyle = MARK_COLOURS[run.mark]!;
          ctx.fillRect(x0, BAND_Y, w, BAND_H);
          if (run.mark === 'cut') {
            ctx.beginPath();
            ctx.rect(x0, BAND_Y, w, BAND_H);
            ctx.clip();
            ctx.strokeStyle = '#3b3430';
            ctx.lineWidth = 2;
            for (let hx = x0 - BAND_H; hx < x0 + w; hx += 6) {
              ctx.beginPath();
              ctx.moveTo(hx, BAND_Y + BAND_H);
              ctx.lineTo(hx + BAND_H, BAND_Y);
              ctx.stroke();
            }
          }
        }
        ctx.restore();
        ctx.fillStyle = '#fff';
        ctx.fillRect(2 + data.aim * 792, BAND_Y - 3, 4, BAND_H + 6);
      }
      ctx.fillStyle = '#fff';
      ctx.fillRect(2 + (cut?.start ?? data.aim) * 792, 0, 4, 92);
      // docs/18 S1b, D1c: the saw's kerf as a dark notch down from the top, and a ring per hole, dark as deep as it goes.
      // Drawn over the aim marker: a new kerf starts at the aim and stays under it for the whole cut.
      const notch = kerfNotch(data, y);
      if (notch) {
        ctx.fillStyle = KERF_COLOUR;
        ctx.fillRect(notch.x - 1.5, notch.top, 3, notch.bottom - notch.top);
      }
      for (const ring of holeRings(data, y)) {
        if (ring.fill01 > 0) {
          ctx.beginPath();
          ctx.moveTo(ring.x, ring.y);
          ctx.arc(ring.x, ring.y, ring.r, -Math.PI / 2, -Math.PI / 2 + ring.fill01 * 2 * Math.PI);
          ctx.closePath();
          ctx.fillStyle = KERF_COLOUR;
          ctx.fill();
        }
        ctx.beginPath();
        ctx.arc(ring.x, ring.y, ring.r, 0, 2 * Math.PI);
        ctx.strokeStyle = '#ffe6ac';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      // Round 3: a notch over the tip end, so the strip says which way it runs.
      const tipX = x(data.top.length);
      ctx.fillStyle = TIP_MARK_COLOUR;
      ctx.beginPath();
      ctx.moveTo(tipX - TIP_MARK_W, 0);
      ctx.lineTo(tipX, 0);
      ctx.lineTo(tipX, TIP_MARK_W);
      ctx.closePath();
      ctx.fill();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = '#534030';
      ctx.fillRect(4, 98, 792, 6);
      ctx.fillStyle = '#efa950';
      ctx.fillRect(4, 98, 792 * data.power, 6);

      detail.clearRect(0, 0, SLICE_W, SLICE_H);
      detail.textAlign = 'center';
      const said = supportCaption({ sighting: Boolean(data.sight?.length), cutting: Boolean(data.cut), label: data.support?.label });
      underLine.textContent = said ?? '';
      underLine.hidden = said === null;
      const caption = (text: string, color: string) => {
        const fit = fitCaption(text, SLICE_W - 6);
        detail.fillStyle = color;
        detail.font = `${fit.size}px monospace`;
        detail.fillText(fit.text, SLICE_W / 2, 121);
      };
      const sight = data.sight;
      if (sight?.length) {
        const fit = fitOutlines(sight);
        const px = (v: number, c: number, mid: number) => mid + (v - c) * fit.zoom;
        detail.lineWidth = 1;
        for (let k = 0; k < sight.length; k++) {
          const o = sight[k];
          detail.beginPath();
          for (let j = 0; j + 1 < o.length; j += 2) detail.lineTo(px(o[j], fit.cx, 74), px(o[j + 1], fit.cy, 48));
          detail.closePath();
          detail.strokeStyle = `rgba(255,230,172,${sightAlpha(k, sight.length).toFixed(2)})`;
          detail.lineWidth = k === sight.length - 1 ? 2 : 1;
          detail.stroke();
        }
        detail.beginPath();
        for (const o of sight) {
          const [mx, my] = centroid(o);
          detail.lineTo(px(mx, fit.cx, 74), px(my, fit.cy, 48));
        }
        detail.strokeStyle = '#7fd2ff';
        detail.lineWidth = 1.5;
        detail.stroke();
        caption('SIGHT', '#dec795');
        return;
      }
      const support = cut ? undefined : data.support;
      if (support) {
        const s = support.surface;
        detail.fillStyle = '#5d6066';
        detail.strokeStyle = '#9aa0a6';
        detail.lineWidth = 2;
        for (const [a, b] of splitRuns(s)) {
          detail.beginPath();
          for (let j = a; j < b; j += 2) detail.lineTo(sliceX(s[j]), sliceY(s[j + 1]));
          detail.stroke();
          detail.lineTo(sliceX(s[b - 2]), SLICE_H);
          detail.lineTo(sliceX(s[a]), SLICE_H);
          detail.closePath();
          detail.fill();
        }
        const outlineAt = (points: number[], fill: string, stroke: string) => {
          detail.beginPath();
          for (let j = 0; j + 1 < points.length; j += 2) detail.lineTo(sliceX(points[j]), sliceY(points[j + 1]));
          detail.closePath();
          detail.fillStyle = fill;
          detail.fill();
          detail.strokeStyle = stroke;
          detail.lineWidth = 2;
          detail.stroke();
        };
        outlineAt(data.section, '#687988', '#ffe6ac');
        if (support.patch) {
          const by = sliceY(lowestY(data.section));
          const [px0, px1] = patchSpanPx(support.patch);
          detail.strokeStyle = '#9bf0a0';
          detail.lineWidth = 3;
          detail.beginPath();
          detail.moveTo(px0, by);
          detail.lineTo(px1, by);
          detail.stroke();
        }
        const [hx0, hy0, hx1, hy1] = hammerLine(support.hammer);
        detail.strokeStyle = '#fff';
        detail.lineWidth = 2.5;
        detail.beginPath();
        detail.moveTo(sliceX(hx0), sliceY(hy0) - 2);
        detail.lineTo(sliceX(hx1), sliceY(hy1) - 2);
        detail.stroke();
        if (peenAlong(support.hammer)) {
          // Strike v2 phase B: the peen turned along the bar, seen end-on, a wedge standing on its edge.
          const mx = sliceX((hx0 + hx1) / 2), my = sliceY((hy0 + hy1) / 2) - 2;
          const half = (sliceX(hx1) - sliceX(hx0)) / 2;
          detail.beginPath();
          detail.moveTo(mx - half * 2.2, my - 14);
          detail.lineTo(mx, my);
          detail.lineTo(mx + half * 2.2, my - 14);
          detail.stroke();
        }
        caption('AT AIM', '#dec795');
        return;
      }
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (let j = 0; j + 1 < data.section.length; j += 2) {
        const px = data.section[j], py = data.section[j + 1];
        if (px < x0) x0 = px;
        if (px > x1) x1 = px;
        if (py < y0) y0 = py;
        if (py > y1) y1 = py;
      }
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
      const zoom = 86 / Math.max(x1 - x0, y1 - y0, .001);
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
      // S1b: at the kerf the section lies in the plane of the cut, sawn from its top down across its full width.
      const sawn = cut ? 0 : kerfShadeAtAim(data);
      if (sawn > 0) {
        detail.save();
        detail.beginPath();
        for (let j = 0; j < data.section.length; j += 2) detail.lineTo(74 + (data.section[j] - cx) * zoom, 48 + (data.section[j + 1] - cy) * zoom);
        detail.closePath();
        detail.clip();
        const top = 48 + (y0 - cy) * zoom;
        detail.fillStyle = 'rgba(27,23,20,.85)';
        detail.fillRect(0, top, SLICE_W, sawn * (y1 - y0) * zoom);
        detail.restore();
      }
      detail.fillStyle = cut?.blocked ? '#ff8762' : '#dec795';
      detail.font = '19px monospace';
      detail.fillText(cut?.after.length ? 'END VIEW' : 'AT AIM', 74, 121);
    },
    setHeat(data) {
      heatPanel.hidden = !data;
      if (!data) return;
      if (heatWords.textContent !== data.label) heatWords.textContent = data.label;
      const n = data.strip.length;
      heatCtx.clearRect(0, 0, HEAT_W, HEAT_H);
      for (let i = 0; i < n; i++) {
        heatCtx.fillStyle = heatColour(data.strip[i]);
        heatCtx.fillRect((i * HEAT_W) / n, 3, HEAT_W / n + .5, HEAT_H - 6);
      }
      // Where the coals end: a bright tick across the strip, the coals' side shaded below it.
      const edge = coalsEdgePx(data.inFire01);
      heatCtx.fillStyle = 'rgba(232,93,26,.55)';
      heatCtx.fillRect(edge, HEAT_H - 3, HEAT_W - edge, 3);
      heatCtx.fillStyle = '#fff6e0';
      heatCtx.fillRect(Math.min(HEAT_W - 2, Math.max(0, edge - 1)), 0, 2, HEAT_H);
    },
    setPrompt: onChange<string | null>((text) => {
      // Keep the old words while the prompt fades out; the `transitionend` above then empties it.
      if (text) prompt.textContent = text;
      prompt.classList.toggle('ev-show', Boolean(text));
    }, null),

    setReticle: onChange<'idle' | 'active' | 'hidden'>((mode) => {
      reticle.dataset.mode = mode;
    }, 'idle'),

    setCharge: (charge01) => setCharge(quantiseCharge(charge01)),

    remark: passingLine(remarkLine),
    caption: passingLine(captionLine),

    setDebug: onChange<string | null>((text) => {
      debug.hidden = text === null;
      debug.textContent = text ?? '';
    }, null),

    setSettings: (current, callback) => settings.set(current, callback),
    setKeys: onChange<string | null>((at) => {
      here.hidden = at === null;
      here.textContent = '';
      if (at !== null) here.append(keyLists(doc, controlsAt(mode, at)));
    }, null),
    setModes(current, onChoose) {
      mode = current;
      modes.set(current, onChoose);
      title.show(current);
      settings.show(current);
    },

    setTitleVisible: onChange<boolean>((visible) => {
      hud.classList.toggle('ev-title-open', visible);
    }, true),
  };

  return api;
};
