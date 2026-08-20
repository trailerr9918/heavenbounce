// deathAnimation.js
// Extracted exact death animation visuals from original main.js
// Exports renderDeath and startDeathSequence (startDeathSequence kept in reset.js, but we provide this rendering here).

import { view } from './viewport.js';

const CW = () => (view && view.width) ? view.width : 800;
const CH = () => (view && view.height) ? view.height : 600;
const SC = () => (view && view.uiScale) ? view.uiScale : 1;

function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
function easeInQuad(t) { return t * t; }

/**
 * renderDeath:
 * - ball: Ball instance
 * - ballRenderer: BallRenderer instance (for draw + drawShadow)
 * - ctx: canvas context
 * - canvas: canvas element
 * - platforms: platforms array
 * - now: timestamp
 */
export function renderDeath(ball, ballRenderer, ctx, canvas, platforms, now = performance.now(), hud = null) {
  const nowLocal = now || performance.now();
  const elapsed = Math.max(0, nowLocal - (ball._deathStart || nowLocal));
  const t = Math.min(1, elapsed / (ball._deathDuration || 900));

  // expanding flash (white) that quickly fades
  ctx.save();
  const flashStrength = 1 - easeOutCubic(t); // strong early, fade out
  const flashR = Math.min(Math.max(CW(), CH()) * 0.9, (60 + t * 1200) * SC());
  const flashGrad = ctx.createRadialGradient(ball.x, ball.y, 0, ball.x, ball.y, flashR);
  flashGrad.addColorStop(0, `rgba(255,255,255,${0.9 * flashStrength})`);
  flashGrad.addColorStop(0.6, `rgba(255,250,240,${0.65 * flashStrength})`);
  flashGrad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = flashGrad;
  ctx.fillRect(0,0,CW(),CH());
  ctx.restore();

  // subtle vignette darken as flash fades (adds polish)
  ctx.save();
  const vignAlpha = 0.12 * easeInQuad(t);
  ctx.fillStyle = `rgba(0,0,0,${vignAlpha})`;
  ctx.fillRect(0,0,CW(),CH());
  ctx.restore();

  // draw ball scaled and faded
  const scale = 1 - 0.92 * easeOutCubic(t); // shrink to ~0.08
  const alpha = 1 - easeInQuad(t);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(ball.x, ball.y);
  ctx.scale(scale, scale);
  ctx.translate(-ball.x, -ball.y);
  if (ballRenderer && typeof ballRenderer.drawShadow === 'function') ballRenderer.drawShadow(ball.x, ball.y, CH());
  if (ballRenderer && typeof ballRenderer.draw === 'function') ballRenderer.draw(ball.x, ball.y, ball.vx);
  ctx.restore();

  // small particle-like rings (subtle)
  ctx.save();
  const rings = 2;
  for (let i=0;i<rings;i++){
    const rr = (12 + t * (60 + i*30)) * SC();
    ctx.beginPath();
    ctx.lineWidth = 2.0 * (1 - t) * SC();
    ctx.strokeStyle = `rgba(220,240,255,${0.5 * (1 - t)})`;
    ctx.arc(ball.x, ball.y, rr, 0, Math.PI*2);
    ctx.stroke();
  }
  ctx.restore();

  if (hud) hud.textContent = `Platforms: ${platforms.length} | BallY: ${Math.round(ball.y)} | GAME OVER`;
}
