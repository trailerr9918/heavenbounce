// viewport.js
// Single source of truth for canvas sizing, device-pixel-ratio and world scale.
//
// The whole game is authored in CSS pixels. The canvas backing store is sized by
// DPR so it stays crisp on phones, and every drawing call happens through a
// pre-applied transform, so gameplay code never has to think about DPR.
//
// `uiScale` is the master world scale. Sprites, gravity, velocities and spawn
// gaps are all multiplied by it, which keeps the game self-similar: a bounce
// clears the same *fraction* of the screen on a phone as it does on a desktop.

// Reference platform width (CSS px) that the original desktop tuning assumed.
const REF_PLATFORM_W = 118;

// Platform width as a fraction of screen width, clamped so platforms are never
// absurdly wide on a phone nor pin-thin on an ultrawide monitor.
const PLATFORM_WIDTH_FRACTION = 0.16;
const MIN_PLATFORM_W = 68;
const MAX_PLATFORM_W = 132;

// Base sprite scales at uiScale === 1.
export const BASE_PLATFORM_SPRITE_SCALE = 0.20;
export const BASE_SLIME_SPRITE_SCALE = 0.30;

export const view = {
  canvas: null,
  ctx: null,
  width: 800,        // CSS px
  height: 600,       // CSS px
  dpr: 1,
  uiScale: 1,
  platformScale: BASE_PLATFORM_SPRITE_SCALE,
  slimeScale: BASE_SLIME_SPRITE_SCALE,
  isTouch: false,
  isPortrait: false
};

const _listeners = [];

/** Register a callback fired after every resize. Receives (view, prevUiScale). */
export function onResize(cb) {
  if (typeof cb === 'function') _listeners.push(cb);
}

function computeScale(cssW) {
  const target = Math.max(
    MIN_PLATFORM_W,
    Math.min(MAX_PLATFORM_W, cssW * PLATFORM_WIDTH_FRACTION)
  );
  return target / REF_PLATFORM_W;
}

export function applyTransform() {
  const { ctx, dpr } = view;
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

export function resizeNow() {
  const canvas = view.canvas;
  if (!canvas) return;

  // clientWidth/Height reflect the CSS box, which is what we author against.
  const cssW = Math.max(1, Math.round(canvas.clientWidth || window.innerWidth));
  const cssH = Math.max(1, Math.round(canvas.clientHeight || window.innerHeight));

  // Cap DPR: phones report 3-4x, which quadruples fill cost for no visible gain.
  const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));

  const prevUiScale = view.uiScale;

  const bw = Math.round(cssW * dpr);
  const bh = Math.round(cssH * dpr);
  if (canvas.width !== bw) canvas.width = bw;
  if (canvas.height !== bh) canvas.height = bh;

  view.width = cssW;
  view.height = cssH;
  view.dpr = dpr;
  view.isPortrait = cssH >= cssW;
  view.uiScale = computeScale(cssW);
  view.platformScale = BASE_PLATFORM_SPRITE_SCALE * view.uiScale;
  view.slimeScale = BASE_SLIME_SPRITE_SCALE * view.uiScale;

  applyTransform();

  for (const cb of _listeners) {
    try { cb(view, prevUiScale); } catch (e) { console.warn('resize listener failed', e); }
  }
}

export function initViewport(canvas, ctx) {
  view.canvas = canvas;
  view.ctx = ctx;
  view.isTouch = (typeof window !== 'undefined') &&
    (('ontouchstart' in window) || (navigator.maxTouchPoints || 0) > 0);

  let raf = 0;
  const schedule = () => {
    if (raf) cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => { raf = 0; resizeNow(); });
  };

  window.addEventListener('resize', schedule);
  window.addEventListener('orientationchange', () => setTimeout(resizeNow, 120));

  // iOS Safari changes the visual viewport when the URL bar collapses; without
  // this the canvas keeps a stale height and the ball appears to sink offscreen.
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', schedule);
    window.visualViewport.addEventListener('scroll', schedule);
  }

  if (typeof ResizeObserver !== 'undefined') {
    try { new ResizeObserver(schedule).observe(canvas); } catch (e) {}
  }

  resizeNow();
  return view;
}
