// gameConfig.js
// Tuned constants for stable, predictable physics with limited P restore and lateral retention.

export const GLOBAL_SCALE = 0.20;

// Gravity (floaty, cartoon-y)
export const GRAVITY = 0.025;

// Bounce decay: <1 reduces bounce height each bounce; 1.0 would keep energy; >1 would amplify (not recommended).
export const BOUNCE_DECAY = 1.7;

// Base vertical energy conversion for measuredImpact -> bounce
export const BASE_BOUNCE_MULTIPLIER = 0.6;

// Impact conversion (fall speed -> measured impact)
export const IMPACT_MULTIPLIER = 2.2;

// P (dribble) tuning
export const P_ADD = 0.8;                 // fixed add to restored energy
export const P_CAP = 1.5;                 // maximum vertical energy P can create
export const P_EFFECTIVE_THRESHOLD = 2.0; // only allow P when lastImpact <= this (keeps P meaningful)

// P restore factor: how much of lastImpact P can restore (as a fraction)
export const P_RESTORE_FACTOR = 0.85;

// Max vertical bounce velocity magnitude (prevents runaway heights)
export const MAX_BOUNCE_VY = 6.5;

// Movement tuning
export const MAX_VX = 1.8;
export const AIR_DRAG = 0.785;
export const GROUND_FRICTION = 0.90;

// Lateral behavior at bounce: preserve most horizontal momentum and add small lateral kick
export const HORIZONTAL_BOUNCE_RETENTION = 0.90; // multiply vx on landing
export const LATERAL_BOUNCE_FACTOR = 0.12; // fraction of measuredImpact applied as small lateral nudge

// Mask sampling / collision detail
export const PERIMETER_SAMPLES = 16;
