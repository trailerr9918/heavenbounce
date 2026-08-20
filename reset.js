// reset.js

export const DEATH_DURATION = 900; // ms

function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
function easeInQuad(t) { return t * t; }

export function startDeathSequence(ball, now) {
  if (ball._inDeathSequence) return;
  ball._inDeathSequence = true;
  ball._deathStart = now;
  ball._deathDuration = DEATH_DURATION;
  ball.canEscape = false;
  // freeze movement visually
  ball.vx = 0;
  ball.vy = 0;
}
