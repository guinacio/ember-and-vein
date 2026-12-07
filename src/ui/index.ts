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

  hud.append(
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
