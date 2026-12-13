/** Keyboard, mouse and pointer lock, sampled once per frame. */
import { createWheelGesture } from './wheel';

export interface Input {
  /** The player is "in" the world (pointer locked, or forced by tooling). */
  active(): boolean;
  forceActive(on: boolean): void;
  held(code: string): boolean;
  pressed(code: string): boolean;
  leftHeld(): boolean;
  leftPressed(): boolean;
  leftReleased(): boolean;
  rightPressed(): boolean;
  /** Direction of a scroll gesture that began this frame. */
  wheel(): -1 | 0 | 1;
  look(): { dx: number; dy: number };
  endFrame(): void;
}

export function createInput(canvas: HTMLCanvasElement, onGesture: () => void): Input {
  const keys = new Set<string>();
  const justPressed = new Set<string>();
  let forced = false;
  let left = false;
  let leftDownEdge = false;
  let leftUpEdge = false;
  let rightEdge = false;
  const wheelGesture = createWheelGesture();
  let wheelStep: -1 | 0 | 1 = 0;
  let dx = 0;
  let dy = 0;

  const locked = () => document.pointerLockElement === canvas;
  const active = () => forced || locked();
  const clear = () => {
    keys.clear();
    justPressed.clear();
    left = false;
  };

  window.addEventListener('keydown', (event) => {
    if (event.code === 'F2' || event.code === 'F3' || event.code === 'Space') event.preventDefault();
    if (event.repeat) return;
    keys.add(event.code);
    justPressed.add(event.code);
  });
  window.addEventListener('keyup', (event) => keys.delete(event.code));
  window.addEventListener('blur', clear);
  document.addEventListener('pointerlockchange', () => {
    if (!locked()) clear();
  });

  canvas.addEventListener('mousedown', (event) => {
    onGesture();
    if (!active()) {
      // The entering click only captures the mouse. Refusals (e.g. too soon after Esc) are harmless.
      void Promise.resolve(canvas.requestPointerLock()).catch(() => {});
      return;
    }
    if (event.button === 0) {
      left = true;
      leftDownEdge = true;
    }
    if (event.button === 2) rightEdge = true;
  });
  window.addEventListener('mouseup', (event) => {
    if (event.button === 0 && left) {
      left = false;
      leftUpEdge = true;
    }
  });
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  window.addEventListener('mousemove', (event) => {
    if (!locked()) return;
    dx += event.movementX;
    dy += event.movementY;
  });
  window.addEventListener('wheel', (event) => {
    const step = wheelGesture(event.deltaY, event.timeStamp);
    if (active() && step !== 0) wheelStep = step;
  });

  return {
    active,
    forceActive: (on) => {
      forced = on;
    },
    held: (code) => keys.has(code),
    pressed: (code) => justPressed.has(code),
    leftHeld: () => left,
    leftPressed: () => leftDownEdge,
    leftReleased: () => leftUpEdge,
    rightPressed: () => rightEdge,
    wheel: () => wheelStep,
    // Some browsers report a huge jump on the first locked move.
    look: () => ({ dx: Math.max(-250, Math.min(250, dx)), dy: Math.max(-250, Math.min(250, dy)) }),
    endFrame: () => {
      justPressed.clear();
      leftDownEdge = leftUpEdge = rightEdge = false;
      wheelStep = dx = dy = 0;
    },
  };
}
