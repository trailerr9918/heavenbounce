// camera.js

export function updateCamera(ball, platforms, canvas) {
  if (!ball || !platforms || !canvas) return false;

  const topThreshold = canvas.height * 0.35;
  if (ball.y < topThreshold) {
    let delta = topThreshold - ball.y;
    delta = Math.min(delta, Math.max(160, canvas.height * 0.6));
    for (const p of platforms) {
      if (!p) continue;
      p.y += delta;
    }
    ball.y = topThreshold;
    return true; // camera moved
  }
  return false;
}
