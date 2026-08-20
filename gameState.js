// gameState.js
// Provides triggerDeath(ball, renderer, restartCallback) and restart logic.

export let inDeathSequence = false;

export function triggerDeath(ball, renderer, restartCallback, options = {}) {
  if (inDeathSequence) return;
  inDeathSequence = true;

  // options
  const deathSprite = options.deathSprite || './D4.png';
  const rollForce = typeof options.rollForce === 'number' ? options.rollForce : 1.8;
  const dropForce = typeof options.dropForce === 'number' ? options.dropForce : 2.6;
  const duration = typeof options.duration === 'number' ? options.duration : 1400;

  // disable further dribble/collision
  ball._canDribbleUntil = 0;
  ball.canCollide = false; // main loop should respect this flag and skip collisions

  // override sprite to D4 and give a small roll velocity
  if (renderer && typeof renderer.setOverrideSprite === 'function') {
    renderer.setOverrideSprite(deathSprite);
    // rotate slightly while rolling: we'll animate by setting vx/vy below
  }

  // give the ball a roll and push downward so it visually "rolls off" the platform
  // if ball.vx is 0 choose a direction randomly
  if (!ball.vx) ball.vx = (Math.random() > 0.5 ? 1 : -1) * rollForce;
  else ball.vx = ball.vx >= 0 ? Math.max(ball.vx, rollForce) : Math.min(ball.vx, -rollForce);

  // give a downward nudge so it drops
  ball.vy = Math.abs(dropForce);

  // mark that ball is in death mode
  ball._inDeathSequence = true;

  // show "game over" HUD or similar if you want — main.js can check inDeathSequence to display text

  // after duration, call restartCallback if provided
  setTimeout(() => {
    inDeathSequence = false;
    if (typeof renderer.clearOverrideSprite === 'function') renderer.clearOverrideSprite();
    if (typeof restartCallback === 'function') restartCallback();
  }, duration);
}
