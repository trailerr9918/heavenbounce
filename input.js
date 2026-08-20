// input.js
// Keyboard state + P-down edge events.
//
// Note: 'p' is recorded in `keys` as well as firing listeners. The previous
// version returned early before `keys[k] = true`, so the polling fallback in
// loop.js could never observe it.

export const keys = {};
let pWasDown = false;
const _pListeners = [];

export function initInput() {
  window.addEventListener('keydown', e => {
    const k = (e.key || '').toLowerCase();
    if (k === 'w') { e.preventDefault(); return; }

    if (k === 'p') {
      if (!pWasDown) {
        for (const cb of _pListeners) {
          try { cb(); } catch (err) { console.error('p listener error', err); }
        }
      }
      pWasDown = true;
    }

    keys[k] = true;
  });

  window.addEventListener('keyup', e => {
    const k = (e.key || '').toLowerCase();
    if (k === 'w') { e.preventDefault(); return; }
    if (k === 'p') pWasDown = false;
    keys[k] = false;
  });

  // Held keys would otherwise stick when the player alt-tabs away.
  window.addEventListener('blur', () => {
    for (const k of Object.keys(keys)) keys[k] = false;
    pWasDown = false;
  });
}

export function addPDownListener(cb) {
  if (typeof cb === 'function') _pListeners.push(cb);
}
