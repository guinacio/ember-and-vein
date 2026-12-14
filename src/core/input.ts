/** Keyboard, mouse and pointer lock, sampled once per frame. */
import { createWheelGesture, wheelNotchesOf } from './wheel';

export interface Input {
  /** The player is "in" the world (pointer locked, or forced by tooling). */
  active(): boolean;
  forceActive(on: boolean): void;
  held(code: string): boolean;
  pressed(code: string): boolean;
  /**
   * M1: held now, or pressed since the last frame even if already let go, so a tap shorter than a frame still
   * counts as one frame held (G's tap at a low frame rate).
   */
  down(code: string): boolean;
  leftHeld(): boolean;
  leftPressed(): boolean;
  leftReleased(): boolean;
  rightPressed(): boolean;
  /** M1: the right button is down. */
  rightHeld(): boolean;
  /** Direction of a scroll gesture that began this frame. */
  wheel(): -1 | 0 | 1;
  /** M1: scroll travel this frame in wheel notches, positive toward the user; trackpads give fractions. */
  wheelDelta(): number;
  look(): { dx: number; dy: number };
  endFrame(): void;
}

/** Keys down now and keys pressed since the last frame: the DOM-free part of the keyboard. */
export function createKeys() {
  const keys = new Set<string>();
  const justPressed = new Set<string>();
  return {
    press(code: string) {
      keys.add(code);
      justPressed.add(code);
    },
    lift: (code: string) => void keys.delete(code),
    clear() {
      keys.clear();
      justPressed.clear();
    },
    held: (code: string) => keys.has(code),
    pressed: (code: string) => justPressed.has(code),
    down: (code: string) => keys.has(code) || justPressed.has(code),
    endFrame: () => justPressed.clear(),
  };
}

/**
 * Whether a keydown's browser default is cancelled. F2 and F3 are the game's, always. Space (page scroll, a focused
 * button's click) and Backspace (history) are the game's only while it is active: on the pause screen Space must
 * still press the focused settings button.
 */
export function cancelsKeyDefault(code: string, active: boolean): boolean {
  if (code === 'F2' || code === 'F3') return true;
  return active && (code === 'Space' || code === 'Backspace');
}

export function createInput(canvas: HTMLCanvasElement, onGesture: () => void): Input {
  const keyboard = createKeys();
  let forced = false;
  let left = false;
  let leftDownEdge = false;
  let leftUpEdge = false;
  let rightEdge = false;
  let right = false;
  let wheelNotches = 0;
  const wheelGesture = createWheelGesture();
  let wheelStep: -1 | 0 | 1 = 0;
  let dx = 0;
  let dy = 0;

  const locked = () => document.pointerLockElement === canvas;
  const active = () => forced || locked();
  const clear = () => {
    keyboard.clear();
    left = false;
    right = false;
  };

  window.addEventListener('keydown', (event) => {
    if (cancelsKeyDefault(event.code, active())) event.preventDefault();
    if (event.repeat) return;
    keyboard.press(event.code);
  });
  window.addEventListener('keyup', (event) => keyboard.lift(event.code));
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
    if (event.button === 2) {
      right = true;
      rightEdge = true;
    }
  });
  window.addEventListener('mouseup', (event) => {
    if (event.button === 0 && left) {
      left = false;
      leftUpEdge = true;
    }
    if (event.button === 2) right = false;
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
    if (active()) wheelNotches += wheelNotchesOf(event.deltaY, event.deltaMode);
  });

  return {
    active,
    forceActive: (on) => {
      forced = on;
    },
    held: keyboard.held,
    pressed: keyboard.pressed,
    down: keyboard.down,
    leftHeld: () => left,
    leftPressed: () => leftDownEdge,
    leftReleased: () => leftUpEdge,
    rightPressed: () => rightEdge,
    rightHeld: () => right,
    wheel: () => wheelStep,
    wheelDelta: () => wheelNotches,
    // Some browsers report a huge jump on the first locked move.
    look: () => ({ dx: Math.max(-250, Math.min(250, dx)), dy: Math.max(-250, Math.min(250, dy)) }),
    endFrame: () => {
      keyboard.endFrame();
      leftDownEdge = leftUpEdge = rightEdge = false;
      wheelStep = dx = dy = wheelNotches = 0;
    },
  };
}
