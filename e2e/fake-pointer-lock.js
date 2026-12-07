// Injected into every automated browser page before the game loads. Never remove it from a test.
//
// Chromium honours requestPointerLock() even when headless, and takes the real OS cursor: a test run
// clipped the desktop mouse to the 1600x900 test viewport. These fakes keep the lock inside the page.
(() => {
  let locked = null;
  const changed = () => queueMicrotask(() => document.dispatchEvent(new Event('pointerlockchange')));
  Object.defineProperty(Document.prototype, 'pointerLockElement', { configurable: true, get: () => locked });
  Element.prototype.requestPointerLock = function () {
    locked = this;
    changed();
    return Promise.resolve();
  };
  Document.prototype.exitPointerLock = function () {
    if (!locked) return;
    locked = null;
    changed();
  };
  window.__fakePointerLock = true;
})();
