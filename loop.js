// loop.js
// Game bootstrap + main loop.

import { createBall } from './ballEntity.js';
import * as PS from './platformSpawner.js';
import { initInput, keys as inputKeys } from './input.js';
import { updateCamera } from './camera.js';
import { startDeathSequence } from './reset.js';
import { renderDeath } from './deathAnimation.js';
import { drawPlatforms } from './platformRenderer.js';
import * as PF from './platformPhysics.js';
import { initViewport, view, onResize, applyTransform } from './viewport.js';
import { initTouchControls, touchState } from './touchControls.js';
import { MOVE_ACCEL } from './gameConfig.js';

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d', { alpha: false });

// Sizes the backing store for DPR and computes view.uiScale.
initViewport(canvas, ctx);

const hud = document.getElementById('hud');
const loadingText = document.getElementById('loadingText');
const hintEl = document.getElementById('hint');

const { ball, ballRenderer } = createBall(ctx, null, './slime.png', './R1.png', './L2.png');

try { PS.initSpawner(canvas, ball, ['1.png','2.png','6.png','7.png','9.png']); } catch (e) {}
try { initInput(); } catch (e) {}

// ---------------------------------------------------------------------------
// Dribble input: one funnel, so keyboard and touch behave identically.
// applyDribble() is already one-shot per landing, so double delivery is safe.
// ---------------------------------------------------------------------------
function doDribble() {
  if (!ball || typeof ball.applyDribble !== 'function') return;
  try { ball.applyDribble(); } catch (e) {}
}

window.addEventListener('keydown', (ev) => {
  const k = (ev.key || '').toLowerCase();
  if (k === 'p' && !ev.repeat) doDribble();
  // Stop arrow keys / space scrolling the page.
  if (['arrowleft','arrowright','arrowup','arrowdown',' '].includes(k)) ev.preventDefault();
}, { passive: false });

const touch = initTouchControls(canvas, { onDribble: doDribble, keys: inputKeys });

// Re-scale existing platforms when the viewport changes so a rotate doesn't
// leave desktop-sized platforms on a phone-sized screen.
onResize((v, prevScale) => {
  applyTransform();
  if (!prevScale || Math.abs(v.uiScale - prevScale) < 1e-4) return;
  const ratio = v.uiScale / prevScale;
  try {
    for (const p of PS.getPlatforms() || []) {
      if (!p) continue;
      PF.rescalePlatform(p);
      // Keep vertical rhythm proportional to the new scale.
      p.y = v.height * 0.5 + (p.y - v.height * 0.5) * ratio;
    }
    if (ballRenderer && typeof ballRenderer._maybeComputeScales === 'function') {
      ballRenderer._maybeComputeScales();
      if (ballRenderer.radius) ball.r = ballRenderer.radius;
    }
  } catch (e) {}
});

let pWasDown = false;

// ---------------------------------------------------------------------------
// Sky filling. maybeSpawn() is async; the old code fired it up to 12x per frame
// and re-read the (not yet updated) array, which spammed spawns. We now await a
// single in-flight call and never overlap them.
// ---------------------------------------------------------------------------
let fillInFlight = false;
async function fillPlatformsIfNeeded() {
  if (fillInFlight) return;
  fillInFlight = true;
  try {
    if (typeof PS.getPlatforms !== 'function' || typeof PS.maybeSpawn !== 'function') return;
    const TOP_BUFFER = Math.max(view.height * 1.2, 800 * view.uiScale);
    const MAX_ITER = 12;

    const highest = () => {
      let hy = Infinity;
      for (const p of PS.getPlatforms() || []) {
        if (!p || p.removed) continue;
        if (p.y < hy) hy = p.y;
      }
      return isFinite(hy) ? hy : view.height * 0.25;
    };

    let iter = 0;
    while (highest() > -TOP_BUFFER && iter < MAX_ITER) {
      await PS.maybeSpawn();
      iter++;
    }
  } catch (e) {
    // never let spawning kill the loop
  } finally {
    fillInFlight = false;
  }
}

(async function init() {
  try {
    if (loadingText) loadingText.textContent = 'Preloading...';

    if (PF && typeof PF.preloadPlatformImage === 'function') {
      const files = ['1.png','2.png','6.png','7.png','9.png'];
      await Promise.all(files.map(f => PF.preloadPlatformImage(f).catch(() => {})));
    }

    if (loadingText) loadingText.textContent = 'Spawning...';
    try { await PS.spawnInitialIfNeeded(); } catch (e) {}
    if (loadingText) loadingText.style.display = 'none';

    await fillPlatformsIfNeeded();

    if (hintEl) {
      hintEl.textContent = touch && touch.isTouch
        ? 'Drag to steer  •  Tap to dribble'
        : 'A / D to steer  •  P to dribble';
      setTimeout(() => hintEl.classList.add('hidden'), 4200);
    }

    let lastTime = performance.now();

    function resetGame() {
      try { PS.resetSpawner(); } catch (e) {}
      ball.x = view.width / 2;
      ball.y = view.height * 0.6;
      ball.vx = 0;
      ball.vy = 0;
      ball.isFrozen = false;
      ball.canEscape = false;
      ball._inDeathSequence = false;
      ball.onPlatform = false;
      ball.lastImpact = 0;
      try { PS.spawnInitialIfNeeded().then(() => fillPlatformsIfNeeded()); } catch (e) {}
    }

    function handleInput(dt) {
      if (!ball) return;
      const accel = MOVE_ACCEL * view.uiScale * dt;

      // Analogue steering from touch drag, if any.
      const axis = (touchState && touchState.active) ? touchState.axis : 0;
      const btnLeft = !!inputKeys.__btnLeft;
      const btnRight = !!inputKeys.__btnRight;

      const kbLeft = !!(inputKeys && (inputKeys['a'] || inputKeys['arrowleft']));
      const kbRight = !!(inputKeys && (inputKeys['d'] || inputKeys['arrowright']));

      if (axis !== 0) {
        ball.vx += accel * axis;
      } else if (kbLeft || btnLeft) {
        ball.vx -= accel;
      } else if (kbRight || btnRight) {
        ball.vx += accel;
      } else {
        if (ball.onPlatform && typeof ball.applyGroundFriction === 'function') ball.applyGroundFriction(dt);
        else ball.vx *= Math.pow(0.985, dt);
      }

      const isP = !!(inputKeys && inputKeys['p']);
      if (isP && !pWasDown) doDribble();
      pWasDown = isP;
    }

    function render(now) {
      const W = view.width, H = view.height;

      ctx.clearRect(0, 0, W, H);
      const bg = document.getElementById('bgImage');
      if (bg && bg.complete && bg.naturalWidth > 0) {
        ctx.drawImage(bg, 0, 0, W, H);
      } else {
        ctx.fillStyle = '#071028';
        ctx.fillRect(0, 0, W, H);
      }

      const platforms = PS.getPlatforms();
      drawPlatforms(ctx, platforms);

      // Icy glow overlay for ICE platforms.
      for (const p of platforms) {
        if (!p || p.removed) continue;
        if (p.type === PF.PLATFORM_TYPES.ICE) {
          const t = now * 0.0025;
          const pulse = 0.35 + 0.18 * Math.sin(t + (p.x * 0.013));
          const gx = Math.round(p.x + (p.width / 2));
          const gy = Math.round(p.y + Math.max(4, p.height * 0.08));
          const maxR = Math.max(40 * view.uiScale, p.width * 0.9);
          const grad = ctx.createRadialGradient(gx, gy, 4, gx, gy, maxR);
          grad.addColorStop(0, `rgba(200,245,255,${Math.min(0.65, 0.32 + pulse * 0.45)})`);
          grad.addColorStop(0.5, `rgba(170,220,255,${Math.min(0.38, 0.18 + pulse * 0.25)})`);
          grad.addColorStop(1, 'rgba(160,210,255,0)');
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(gx, gy, maxR, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      if (ball._inDeathSequence) {
        renderDeath(ball, ballRenderer, ctx, canvas, platforms, now, hud);
        return;
      }

      if (ballRenderer && typeof ballRenderer.drawShadow === 'function') ballRenderer.drawShadow(ball.x, ball.y, H);
      if (ballRenderer && typeof ballRenderer.draw === 'function') ballRenderer.draw(ball.x, ball.y, ball.vx);
    }

    function loop(now) {
      // Clamp dt: a backgrounded tab returns a huge delta that would tunnel the
      // ball through every platform at once.
      const realDt = Math.max(1, Math.min(33, now - lastTime));
      const dt = realDt / (1000 / 60);
      lastTime = now;

      handleInput(dt);
      try { ball.update(dt); } catch (e) {}

      const platforms = PS.getPlatforms();
      for (const p of platforms) {
        if (!p || p.removed) continue;
        if (Math.abs(p.y - ball.y) > view.height * 0.9) continue;
        try { PF.resolveBallPlatformCollision(ball, p, now); } catch (e) {}
      }

      if (ball.isFrozen && !ball._inDeathSequence) {
        try { startDeathSequence(ball, now); } catch (e) {}
      }

      let moved = false;
      try { moved = !!updateCamera(ball, platforms, canvas); } catch (e) { moved = false; }
      if (moved) fillPlatformsIfNeeded();

      fillPlatformsIfNeeded();

      try { PS.updatePlatforms(dt, now); } catch (e) {}
      try { PS.cleanupPlatforms(view.height); } catch (e) {}

      if (ball.y > view.height + 240 * view.uiScale && !ball._inDeathSequence) resetGame();

      if (hud) {
        hud.textContent = `Platforms: ${platforms.length} | Y: ${Math.round(ball.y)} | ${view.width}x${view.height} @${view.dpr}x s=${view.uiScale.toFixed(2)}`;
      }

      render(now);

      if (ball._inDeathSequence) {
        const elapsed = now - (ball._deathStart || now);
        if (elapsed > (ball._deathDuration + 90)) {
          ball.isFrozen = false;
          ball._inDeathSequence = false;
          resetGame();
        }
      }

      requestAnimationFrame(loop);
    }

    requestAnimationFrame(loop);
  } catch (err) {
    console.error(err);
    if (loadingText) loadingText.textContent = 'Init failed: ' + (err && err.message ? err.message : err);
  }
})();
