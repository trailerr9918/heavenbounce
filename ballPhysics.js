// ballPhysics.js
// Fixed ball physics with reliable P (dribble) behavior.
// No glow, no renderer-dependent timing. Minimal, defensive implementation.

import {
  GRAVITY,
  BOUNCE_DECAY,
  P_ADD,
  P_CAP,
  P_EFFECTIVE_THRESHOLD,
  AIR_DRAG,
  GROUND_FRICTION,
  MAX_VX,
  IMPACT_MULTIPLIER,
  BASE_BOUNCE_MULTIPLIER
} from './gameConfig.js';

export class Ball {
  constructor(renderer) {
    this.renderer = renderer || null;

    // visual radius (renderer may set this)
    this.r = (renderer && renderer.radius) ? renderer.radius : 14;

    // position / velocity
    this.x = 200;
    this.y = 200;
    this.vx = 0;
    this.vy = 0;

    // previous frame values for impact calc
    this.prevX = this.x;
    this.prevY = this.y;
    this.prevVY = 0;

    // gameplay state
    this.energy = 8;
    this.lastImpact = 0;         // measuredImpact (fallSpeed * IMPACT_MULTIPLIER) stored on landing
    this.onPlatform = false;
    this.isFrozen = false;
    this.rolling = false;

    // dribble window (ms timestamp)
    this._canDribbleUntil = 0;

    // death flags
    this._inDeathSequence = false;
    this._deathStart = 0;
    this._deathDuration = 0;
  }

  // apply a bounce from collision resolver; measuredImpact should already include IMPACT_MULTIPLIER
  applyBounce(measuredImpact = 0, modifier = 1, now = Date.now()) {
    if (this.isFrozen) return;

    const safeDecay = (typeof BOUNCE_DECAY === 'number') ? Math.min(1.0, BOUNCE_DECAY) : 0.92;
    const baseMult = (typeof BASE_BOUNCE_MULTIPLIER === 'number') ? BASE_BOUNCE_MULTIPLIER : 0.7;
    const raw = Math.abs(measuredImpact || 0) * baseMult * (modifier || 1);
    const MIN_BOUNCE = 0.25;
    const finalEnergy = Math.max(MIN_BOUNCE, raw * safeDecay);

    this.vy = -Math.abs(finalEnergy);
    this.energy = finalEnergy;

    // record measured impact for P logic (measuredImpact expected = fallSpeed * IMPACT_MULTIPLIER)
    this.lastImpact = Math.abs(measuredImpact || 0);

    // call landed visual helper (no glow)
    try {
      if (typeof this.landedVisualReset === 'function') this.landedVisualReset(now);
    } catch (e) {}
  }

  // apply the P (dribble) boost — robust checks and one-shot behavior
  applyDribble() {
    const now = Date.now();

    // must be on a platform (or very recently landed if you prefer - keep strict)
    if (!this.onPlatform) return;

    // must be within the dribble window
    if (now > (this._canDribbleUntil || 0)) return;

    const impact = Math.abs(this.lastImpact || 0);
    if (impact <= 0) return;

    // make the threshold a bit more forgiving due to IMPACT_MULTIPLIER tuning
    const effectiveThresh = (typeof P_EFFECTIVE_THRESHOLD === 'number') ? (P_EFFECTIVE_THRESHOLD * 1.8) : 3.6;
    if (impact > effectiveThresh) return;

    // compute boost: capped
    const cap = (typeof P_CAP === 'number') ? P_CAP : 3.2;
    const add = (typeof P_ADD === 'number') ? P_ADD : 1.4;
    const boosted = Math.min(cap, impact + add);

    this.vy = -Math.abs(boosted);
    this.energy = Math.abs(this.vy);

    // leave platform AFTER applying the bounce
    this.onPlatform = false;

    // one-use per landing
    this._canDribbleUntil = 0;

    // small squash visual if renderer supports it (defensive)
    try {
      if (this.renderer && typeof this.renderer.squash === 'function') {
        this.renderer.squash(0.20);
        setTimeout(() => { try { this.renderer.resetSquash(); } catch (e) {} }, 140);
      }
    } catch (e) {}
  }

  // called by collision resolver on a clean landing; sets dribble window
  landedVisualReset(now) {
    try {
      if (this.renderer && typeof this.renderer.squash === 'function') {
        this.renderer.squash(0.16);
        setTimeout(() => { try { this.renderer.resetSquash(); } catch (e) {} }, 110);
      }
    } catch (e) {}

    this.onPlatform = true;

    // dribble window length (ms)
    const WINDOW_MS = 300;
    this._canDribbleUntil = (typeof now === 'number' ? now : Date.now()) + WINDOW_MS;
  }

  update(dt) {
    if (this.isFrozen) return;

    this.prevX = this.x;
    this.prevY = this.y;
    this.prevVY = this.vy;

    // gravity
    this.vy += GRAVITY * dt;

    // horizontal drag/clamp
    this.vx *= AIR_DRAG;
    this.vx = Math.max(-MAX_VX, Math.min(MAX_VX, this.vx));

    // integrate (dt normalized so dt ~ 1 at 60fps)
    this.x += this.vx * dt * 12;
    this.y += this.vy * dt * 12;

    // ground friction when on platform
    if (this.onPlatform) this.applyGroundFriction();

    // if still marked onPlatform but moving upward beyond window, clear it
    if (this.onPlatform) {
      const now = Date.now();
      if (now > (this._canDribbleUntil || 0) && this.vy < -0.6) {
        this.onPlatform = false;
      }
    }
  }

  applyGroundFriction() {
    this.vx *= GROUND_FRICTION;
    if (Math.abs(this.vx) < 0.03) this.vx = 0;
  }

  freeze() {
    this.isFrozen = true;
    this.vx = 0;
    this.vy = 0;
    this._canDribbleUntil = 0;
  }
}
