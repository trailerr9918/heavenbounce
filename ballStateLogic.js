// ballStateLogic.js
// Returns an animation state string based on ball physics and triggers.
// Works with animator that supports auto-flip.

export function getBallState(ball) {
  if (!ball) return 'Idle';

  // Frozen state
  if (ball.isFrozen) return "Frozen";

  // On platform states
  if (ball.onPlatform) {
    // Landing event has priority
    if (ball._justLanded) return "Landing";

    // Dribble visual flash (P)
    if (ball._dribbleFlash) return "Dribble_P";

    // Rolling: if vx significant
    if (Math.abs(ball.vx) > 0.15) return "RollingRight"; // we will auto-flip when vx<0

    // Idle by default when on platform
    return "Idle";
  }

  // In-air states
  // Going up after bounce
  if (ball.vy < 0) return "BounceUp";

  // Falling but moving horizontally: show midair left/right
  if (ball.vx > 0.12) return "MidairRight";
  if (ball.vx < -0.12) return "MidairLeft";

  // Default airborne falling
  return "Falling";
}
