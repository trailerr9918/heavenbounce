// input.js
// Simple input module with a P-down event listener (single-fire on keydown transition)

export const keys = {};
let pWasDown = false;
const _pListeners = [];

export function initInput() {
  window.addEventListener('keydown', e => {
    const k = (e.key || '').toLowerCase();
    if (k === 'w') { e.preventDefault(); return; }
    if (k === 'p') {
      // only fire listeners on transition from up -> down
      if (!pWasDown) {
        for (const cb of _pListeners) {
          try { cb(); } catch (err) { console.error('p listener error', err); }
        }
      }
      pWasDown = true;
      return;
    }
    keys[k] = true;
  });

  window.addEventListener('keyup', e => {
    const k = (e.key || '').toLowerCase();
    if (k === 'w') { e.preventDefault(); return; }
    if (k === 'p') pWasDown = false;
    keys[k] = false;
  });
}

// register a listener called once per keydown transition for 'p'
export function addPDownListener(cb) {
  if (typeof cb === 'function') _pListeners.push(cb);
}
