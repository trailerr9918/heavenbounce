// platformRenderer.js
import * as PF from './platformPhysics.js';

export function drawPlatforms(ctx, platforms) {
  if (!platforms || !ctx) return;
  for (const p of platforms) {
    if (!p || p.removed) continue;
    if (PF && typeof PF.drawPlatform === 'function') PF.drawPlatform(ctx, p);
    else {
      // fallback rectangle
      try {
        ctx.fillStyle = '#666';
        ctx.fillRect(Math.round(p.x), Math.round(p.y), Math.max(1, Math.round(p.width)), Math.max(1, Math.round(p.height)));
      } catch (e) {}
    }
  }
}
