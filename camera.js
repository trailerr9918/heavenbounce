// camera.js
// The ball never really climbs: when it crosses the top threshold we push the
// whole world down instead. All maths in CSS pixels, scaled by uiScale.

import { view } from './viewport.js';

export function updateCamera(ball, platforms, canvas) {
  if (!ball || !platforms) return false;

  const h = (view && view.height) ? view.height : (canvas ? canvas.height : 600);
  const s = (view && view.uiScale) ? view.uiScale : 1;

  const topThreshold = h * 0.35;
  if (ball.y < topThreshold) {
    let delta = topThreshold - ball.y;
    // Cap per-frame scroll so a huge dt (tab restore) can't teleport the world.
    delta = Math.min(delta, Math.max(160 * s, h * 0.6));
    for (const p of platforms) {
      if (!p) continue;
      p.y += delta;
    }
    ball.y = topThreshold;
    return true;
  }
  return false;
}
