// gameConfig.js
// Tuned constants for stable, predictable physics.
//
// NOTE ON SCALE: these values are authored for the reference world scale
// (uiScale === 1). Anything expressed in *pixels* (velocities, gravity, gaps)
// must be multiplied by view.uiScale at use time so the game plays identically
// on a phone and a desktop. Ratios and multipliers below are scale-free.

// Sprite downscale at reference scale. Kept for compatibility; the live value
// is view.platformScale, which folds in the responsive uiScale.
export const GLOBAL_SCALE = 0.20;

// Gravity (floaty, cartoon-y) — px/frame^2 at reference scale.
export const GRAVITY = 0.025;

// Bounce decay: <1 loses energy each bounce, 1.0 conserves it.
// Previously 1.7, which every consumer clamped to 1.0 anyway — the configured
// value was silently ignored. Now set to a real, honest value.
export const BOUNCE_DECAY = 0.98;

// Base vertical energy conversion for measuredImpact -> bounce
export const BASE_BOUNCE_MULTIPLIER = 0.6;

// Impact conversion (fall speed -> measured impact)
export const IMPACT_MULTIPLIER = 2.2;

// P (dribble) tuning
export const P_ADD = 0.8;                 // fixed add to restored energy
export const P_CAP = 1.5;                 // maximum vertical energy P can create
export const P_EFFECTIVE_THRESHOLD = 2.0; // only allow P when lastImpact <= this

// How much of lastImpact P restores.
export const P_RESTORE_FACTOR = 0.85;

// Max vertical bounce speed — the runaway-height guard. Now actually enforced.
export const MAX_BOUNCE_VY = 6.5;

// Movement tuning
export const MAX_VX = 1.8;
// Strong per-frame damping: gives snappy arcade steering (equilibrium vx is
// MOVE_ACCEL/(1-AIR_DRAG)). Do not raise toward 1.0 without re-tuning MAX_VX.
export const AIR_DRAG = 0.785;
export const GROUND_FRICTION = 0.90;

// Lateral behaviour at bounce
export const HORIZONTAL_BOUNCE_RETENTION = 0.90;
export const LATERAL_BOUNCE_FACTOR = 0.12;

// Mask sampling / collision detail
export const PERIMETER_SAMPLES = 16;

// Horizontal acceleration per frame at reference scale.
export const MOVE_ACCEL = 0.12;

// Dribble window (ms) opened on a clean landing.
export const DRIBBLE_WINDOW_MS = 300;
