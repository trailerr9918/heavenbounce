// touchControls.js
// Touch input for phones/tablets.
//
// Two independent input surfaces:
//   1. Drag-anywhere steering  - horizontal position of the thumb relative to
//      where it first touched down steers the ball. Relative (not absolute)
//      so the player's thumb never has to hunt for a fixed stick.
//   2. Tap-to-dribble          - a discrete tap (short, low travel) fires P.
//      Also exposed as a dedicated on-screen button for discoverability.
//
// Emits into the same `keys` map the keyboard uses, so gameplay code stays
// input-agnostic.

const TAP_MAX_MS = 250;      // longer than this is a drag, not a tap
const TAP_MAX_TRAVEL = 18;   // CSS px of slop allowed before a tap becomes a drag
const DEAD_ZONE = 6;         // px of thumb travel ignored before steering starts
const FULL_TILT = 46;        // px of travel for maximum steering

export const touchState = {
  active: false,
  axis: 0          // -1 .. 1 horizontal steering
};

export function initTouchControls(canvas, { onDribble, keys }) {
  const isTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints || 0) > 0;
  if (!isTouch) return { isTouch: false };

  document.body.classList.add('is-touch');

  let pointerId = null;
  let startX = 0, startY = 0, startT = 0;
  let travelled = 0;

  const setAxis = (v) => {
    touchState.axis = Math.max(-1, Math.min(1, v));
    // Mirror into the keys map so handleInput() needs no special-casing.
    keys.__axis = touchState.axis;
  };

  const release = () => {
    pointerId = null;
    touchState.active = false;
    setAxis(0);
  };

  canvas.addEventListener('pointerdown', (e) => {
    if (pointerId !== null) return;
    pointerId = e.pointerId;
    startX = e.clientX; startY = e.clientY;
    startT = performance.now();
    travelled = 0;
    touchState.active = true;
    try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    e.preventDefault();
  }, { passive: false });

  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId !== pointerId) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    travelled = Math.max(travelled, Math.hypot(dx, dy));

    const mag = Math.abs(dx);
    if (mag <= DEAD_ZONE) setAxis(0);
    else setAxis(Math.sign(dx) * Math.min(1, (mag - DEAD_ZONE) / (FULL_TILT - DEAD_ZONE)));
    e.preventDefault();
  }, { passive: false });

  const endHandler = (e) => {
    if (e.pointerId !== pointerId) return;
    const dt = performance.now() - startT;
    if (dt <= TAP_MAX_MS && travelled <= TAP_MAX_TRAVEL) {
      try { onDribble && onDribble(); } catch (_) {}
    }
    release();
    e.preventDefault();
  };

  canvas.addEventListener('pointerup', endHandler, { passive: false });
  canvas.addEventListener('pointercancel', endHandler, { passive: false });

  // Losing focus mid-drag would otherwise leave the ball steering forever.
  window.addEventListener('blur', release);
  document.addEventListener('visibilitychange', () => { if (document.hidden) release(); });

  // ---- On-screen buttons -------------------------------------------------
  const bind = (el, onDown, onUp) => {
    if (!el) return;
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      el.classList.add('pressed');
      onDown && onDown();
    }, { passive: false });
    const up = (e) => {
      e.preventDefault(); e.stopPropagation();
      el.classList.remove('pressed');
      onUp && onUp();
    };
    el.addEventListener('pointerup', up, { passive: false });
    el.addEventListener('pointercancel', up, { passive: false });
    el.addEventListener('pointerleave', up, { passive: false });
  };

  bind(document.getElementById('btnLeft'),
    () => { keys.__btnLeft = true; }, () => { keys.__btnLeft = false; });
  bind(document.getElementById('btnRight'),
    () => { keys.__btnRight = true; }, () => { keys.__btnRight = false; });
  bind(document.getElementById('btnDribble'),
    () => { try { onDribble && onDribble(); } catch (_) {} });

  return { isTouch: true };
}
