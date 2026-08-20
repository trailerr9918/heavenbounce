// loop.js
import { createBall } from './ballEntity.js';
import * as PS from './platformSpawner.js';
import { initInput, keys as inputKeys } from './input.js';
import { updateCamera } from './camera.js';
import { startDeathSequence } from './reset.js';
import { renderDeath } from './deathAnimation.js';
import { drawPlatforms } from './platformRenderer.js';
import * as PF from './platformPhysics.js';

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
function resize(){ canvas.width = canvas.offsetWidth; canvas.height = canvas.offsetHeight; }
window.addEventListener('resize', resize);
resize();

const hud = document.getElementById('hud');
const loadingText = document.getElementById('loadingText');

const { ball, ballRenderer } = createBall(ctx, null, './slime.png', './R1.png', './L2.png');

// wire spawner
try { PS.initSpawner(canvas, ball, ['1.png','2.png','6.png','7.png','9.png']); } catch(e){}

// input
try { initInput(); } catch(e){}

// Ensure P works: prioritized native keydown single-press (reliable across input modules)
window.addEventListener('keydown', (ev) => {
  try {
    const k = (ev.key || '').toLowerCase();
    if (k === 'p') {
      if (!ev.repeat) {
        if (ball && typeof ball.applyDribble === 'function') {
          try { ball.applyDribble(); } catch(e){}
        }
      }
    }
  } catch(e){}
});

// polling fallback single-press state (keeps compatibility with inputKeys)
let pWasDown = false;

// Helper: fill space above with platforms until highestY <= -topBuffer (bounded to avoid infinite JS loop)
function fillPlatformsIfNeeded() {
  try {
    if (typeof PS.getPlatforms !== 'function' || typeof PS.maybeSpawn !== 'function') return;
    const TOP_BUFFER = Math.max(canvas.height * 1.2, 800);
    const MAX_ITER = 12; // safety bound
    let iter = 0;
    let platforms = PS.getPlatforms() || [];
    let highestY = Infinity;
    for (const p of platforms) { if (!p || p.removed) continue; if (p.y < highestY) highestY = p.y; }
    if (!isFinite(highestY)) highestY = canvas.height * 0.25;
    // while highestY > -TOP_BUFFER, request spawns (fire-and-forget)
    while (highestY > -TOP_BUFFER && iter < MAX_ITER) {
      try { PS.maybeSpawn(); } catch(e){}
      iter++;
      // re-evaluate highestY (best-effort; maybeSpawn may be async, but calling repeatedly increases chance of filling)
      platforms = PS.getPlatforms() || [];
      highestY = Infinity;
      for (const p of platforms) { if (!p || p.removed) continue; if (p.y < highestY) highestY = p.y; }
      if (!isFinite(highestY)) highestY = canvas.height * 0.25;
    }
  } catch (e) {
    // don't break loop
  }
}

// preload & initial spawn
(async function init() {
  try {
    if (loadingText) loadingText.textContent = 'Preloading...';

    // Preload platform images via PF.preloadPlatformImage if available
    if (PF && typeof PF.preloadPlatformImage === 'function') {
      const files = ['1.png','2.png','6.png','7.png','9.png'];
      await Promise.all(files.map(f => PF.preloadPlatformImage(f).catch(()=>{})));
    }

    if (loadingText) loadingText.textContent = 'Spawning...';
    try { await PS.spawnInitialIfNeeded(); } catch(e){}
    if (loadingText) loadingText.style.display = 'none';

    // make sure top is filled at start
    fillPlatformsIfNeeded();

    // Start loop
    let lastTime = performance.now();
    let loopRunning = true;

    function resetGame() {
      try { PS.resetSpawner(); } catch(e){}
      ball.x = canvas.width / 2;
      ball.y = canvas.height * 0.6;
      ball.vx = 0;
      ball.vy = 0;
      ball.isFrozen = false;
      ball.canEscape = false;
      ball._inDeathSequence = false;
      try { PS.spawnInitialIfNeeded(); } catch(e){}
      // ensure spawn after reset
      setTimeout(() => { try { fillPlatformsIfNeeded(); } catch(_){} }, 40);
    }

    function handleInput(dt) {
      if (!ball) return;
      const accel = 0.12 * dt;
      if (inputKeys && (inputKeys['a'] || inputKeys['arrowleft'])) ball.vx -= accel;
      else if (inputKeys && (inputKeys['d'] || inputKeys['arrowright'])) ball.vx += accel;
      else {
        if (ball.onPlatform && typeof ball.applyGroundFriction === 'function') ball.applyGroundFriction();
        else ball.vx *= 0.985;
      }

      // polling fallback for P if inputKeys is used by your input module
      try {
        const isP = !!(inputKeys && inputKeys['p']);
        if (isP && !pWasDown) {
          if (ball && typeof ball.applyDribble === 'function') {
            try { ball.applyDribble(); } catch(e){}
          }
        }
        pWasDown = isP;
      } catch(e){}
    }

    function render(now = performance.now()) {
      ctx.clearRect(0,0,canvas.width,canvas.height);
      const bg = document.getElementById('bgImage');
      if (bg && bg.complete) ctx.drawImage(bg, 0, 0, canvas.width, canvas.height);

      const platforms = PS.getPlatforms();
      drawPlatforms(ctx, platforms);

      // icy glow overlay for ICE platforms (simple & cheap)
      for (let p of platforms) {
        if (!p || p.removed) continue;
        if (p.type === PF.PLATFORM_TYPES.ICE) {
          const t = (now || performance.now()) * 0.0025;
          const pulse = 0.35 + 0.18 * Math.sin(t + (p.x * 0.013));
          const gx = Math.round(p.x + (p.width / 2));
          const gy = Math.round(p.y + Math.max(4, p.height * 0.08));
          const maxR = Math.max(40, p.width * 0.9);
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

      // If in death sequence, render the full original death visuals and return early
      if (ball._inDeathSequence) {
        renderDeath(ball, ballRenderer, ctx, canvas, PS.getPlatforms(), now, hud);
        return;
      }

      // shadow + ball draw (normal)
      if (ballRenderer && typeof ballRenderer.drawShadow === 'function') ballRenderer.drawShadow(ball.x, ball.y, canvas.height);
      if (ballRenderer && typeof ballRenderer.draw === 'function') ballRenderer.draw(ball.x, ball.y, ball.vx);
    }

    function loop(now) {
      if (!loopRunning) return;
      const realDt = Math.max(1, Math.min(33, now - lastTime));
      const dt = realDt / (1000 / 60);
      lastTime = now;

      handleInput(dt);
      try { ball.update(dt); } catch(e){}

      // collisions (check near platforms)
      const platforms = PS.getPlatforms();
      for (const p of platforms) {
        if (p.removed) continue;
        if (Math.abs(p.y - ball.y) > canvas.height * 0.9) continue;
        try { PF.resolveBallPlatformCollision(ball, p, now); } catch(e){}
      }

      // if platform marked ball as frozen (dead platform), start local death animation
      if (ball.isFrozen && !ball._inDeathSequence) {
        try { startDeathSequence(ball, now); } catch(e){}
      }

      // camera: scroll if ball above threshold (capped delta)
      let moved = false;
      try { moved = !!updateCamera(ball, platforms, canvas); } catch(e){ moved = false; }

      if (moved) {
        try { PS.maybeSpawn(); } catch(e){}
      } else {
        // fallback camera-follow to guarantee endless run in case updateCamera returned falsy
        const topThreshold = canvas.height * 0.35;
        if (ball.y < topThreshold) {
          let delta = topThreshold - ball.y;
          delta = Math.min(delta, Math.max(160, canvas.height * 0.6));
          for (const p of platforms) {
            if (p) p.y += delta;
          }
          ball.y = topThreshold;
          try { PS.maybeSpawn(); } catch(e){}
        }
      }

      // ensure sky filled (aggressively refill if needed)
      fillPlatformsIfNeeded();

      // run platform per-frame updates
      try { PS.updatePlatforms(dt, now); } catch(e){}

      // cleanup via platformManager's cleanup
      try { PS.cleanupPlatforms(canvas.height); } catch(e){}

      // off-bottom reset
      if (ball.y > canvas.height + 240 && !ball._inDeathSequence) resetGame();

      // HUD
      if (hud) {
        const pWindowMs = Math.max(0, (ball && ball._canDribbleUntil) ? Math.round(ball._canDribbleUntil - Date.now()) : 0);
        hud.textContent = `Platforms: ${PS.getPlatforms().length} | Ball Y: ${Math.round(ball.y)} | P = dribble on platform`;
      }

      // render (pass now so death animation can use precise timestamp)
      render(now);

      // if in death sequence and finished, restart
      if (ball._inDeathSequence) {
        const elapsed = now - (ball._deathStart || now);
        if (elapsed > (ball._deathDuration + 90)) {
          // clear the frozen flag so reset starts fresh
          ball.isFrozen = false;
          ball._inDeathSequence = false;
          resetGame();
          requestAnimationFrame(loop);
          return;
        }
      }

      requestAnimationFrame(loop);
    }

    requestAnimationFrame(loop);
  } catch (err) {
    console.error(err);
    if (loadingText) loadingText.textContent = 'Init failed. See console.';
  }

  // local helper resetGame declared outside to be accessible in loop scope
  function resetGame() {
    try { PS.resetSpawner(); } catch(e){}
    ball.x = canvas.width / 2;
    ball.y = canvas.height * 0.6;
    ball.vx = 0;
    ball.vy = 0;
    ball.isFrozen = false;
    ball.canEscape = false;
    ball._inDeathSequence = false;
    try { PS.spawnInitialIfNeeded(); } catch(e){}
    // ensure fill
    setTimeout(() => { try { fillPlatformsIfNeeded(); } catch(_){} }, 40);
  }
})();
