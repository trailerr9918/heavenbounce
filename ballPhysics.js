// ballPhysics.js
// Ball physics with reliable P (dribble) behaviour and resolution independence.
//
// All pixel-valued constants are multiplied by view.uiScale so that a bounce
// covers the same fraction of the screen regardless of device size.

import {
  GRAVITY,
  BOUNCE_DECAY,
  P_ADD,
  P_CAP,
  P_EFFECTIVE_THRESHOLD,
  AIR_DRAG,
  GROUND_FRICTION,
  MAX_VX,
  MAX_BOUNCE_VY,
  BASE_BOUNCE_MULTIPLIER,
  DRIBBLE_WINDOW_MS
} from './gameConfig.js';
import { view } from './viewport.js';

// SINGLE TIMEBASE.
// The collision resolver calls landedVisualReset() with performance.now()
// (ms since page load) while applyDribble() previously read Date.now() (ms
// since 1970). The dribble window was therefore always ~1.7e12 ms in the past
// and P could never fire. Everything now goes through nowMs().
const nowMs = () => (typeof performance !== 'undefined' && performance.now)
  ? performance.now()
  : Date.now();

export class Ball {
  constructor(renderer) {
    this.renderer = renderer || null;

    this.r = (renderer && renderer.radius) ? renderer.radius : 14;

    this.x = 200;
    this.y = 200;
    this.vx = 0;
    this.vy = 0;

    this.prevX = this.x;
    this.prevY = this.y;
    this.prevVY = 0;

    this.energy = 8;
    this.lastImpact = 0;
    this.onPlatform = false;
    this.isFrozen = false;
    this.rolling = false;

    this._canDribbleUntil = 0;
    this._dribbleFlash = 0;

    this._inDeathSequence = false;
    this._deathStart = 0;
    this._deathDuration = 0;
  }

  get scale() {
    return (view && typeof view.uiScale === 'number' && view.uiScale > 0) ? view.uiScale : 1;
  }

  applyBounce(measuredImpact = 0, modifier = 1, now = nowMs()) {
    if (this.isFrozen) return;

    const s = this.scale;
    const safeDecay = (typeof BOUNCE_DECAY === 'number') ? Math.min(1.0, BOUNCE_DECAY) : 0.92;
    const baseMult = (typeof BASE_BOUNCE_MULTIPLIER === 'number') ? BASE_BOUNCE_MULTIPLIER : 0.7;
    const raw = Math.abs(measuredImpact || 0) * baseMult * (modifier || 1);
    const MIN_BOUNCE = 0.25 * s;
    let finalEnergy = Math.max(MIN_BOUNCE, raw * safeDecay);

    // Enforce the runaway-height guard (previously exported but never used).
    finalEnergy = Math.min(finalEnergy, MAX_BOUNCE_VY * s);

    this.vy = -Math.abs(finalEnergy);
    this.energy = finalEnergy;
    this.lastImpact = Math.abs(measuredImpact || 0);

    try {
      if (typeof this.landedVisualReset === 'function') this.landedVisualReset(now);
    } catch (e) {}
  }

  applyDribble() {
    const now = nowMs();
    const s = this.scale;

    if (!this.onPlatform) return false;
    if (now > (this._canDribbleUntil || 0)) return false;

    const impact = Math.abs(this.lastImpact || 0);
    if (impact <= 0) return false;

    // Threshold and impact both live in scaled pixel space.
    const effectiveThresh = ((typeof P_EFFECTIVE_THRESHOLD === 'number') ? P_EFFECTIVE_THRESHOLD * 1.8 : 3.6) * s;
    if (impact > effectiveThresh) return false;

    const cap = ((typeof P_CAP === 'number') ? P_CAP : 3.2) * s;
    const add = ((typeof P_ADD === 'number') ? P_ADD : 1.4) * s;
    const boosted = Math.min(cap, impact + add);

    this.vy = -Math.abs(Math.min(boosted, MAX_BOUNCE_VY * s));
    this.energy = Math.abs(this.vy);

    this.onPlatform = false;
    this._canDribbleUntil = 0;
    this._dribbleFlash = now + 140;

    try {
      if (this.renderer && typeof this.renderer.squash === 'function') {
        this.renderer.squash(0.20);
        setTimeout(() => { try { this.renderer.resetSquash(); } catch (e) {} }, 140);
      }
    } catch (e) {}

    return true;
  }

  landedVisualReset(now) {
    try {
      if (this.renderer && typeof this.renderer.squash === 'function') {
        this.renderer.squash(0.16);
        setTimeout(() => { try { this.renderer.resetSquash(); } catch (e) {} }, 110);
      }
    } catch (e) {}

    this.onPlatform = true;
    this._canDribbleUntil = (typeof now === 'number' ? now : nowMs()) + DRIBBLE_WINDOW_MS;
  }

  update(dt) {
    if (this.isFrozen) return;

    const s = this.scale;

    this.prevX = this.x;
    this.prevY = this.y;
    this.prevVY = this.vy;

    this.vy += GRAVITY * s * dt;

    // Frame-rate independent drag: AIR_DRAG is defined per 60fps frame, so it
    // must be raised to the dt power rather than applied once per update.
    this.vx *= Math.pow(AIR_DRAG, dt);
    const maxVx = MAX_VX * s;
    this.vx = Math.max(-maxVx, Math.min(maxVx, this.vx));

    // Clamp fall speed: on a slow phone a long frame could otherwise tunnel the
    // ball straight through a platform between two samples.
    const maxFall = MAX_BOUNCE_VY * s * 1.6;
    if (this.vy > maxFall) this.vy = maxFall;

    this.x += this.vx * dt * 12;
    this.y += this.vy * dt * 12;

    if (this.onPlatform) this.applyGroundFriction(dt);

    if (this.onPlatform) {
      const now = nowMs();
      if (now > (this._canDribbleUntil || 0) && this.vy < -0.6 * s) {
        this.onPlatform = false;
      }
    }
  }

  applyGroundFriction(dt = 1) {
    this.vx *= Math.pow(GROUND_FRICTION, dt);
    if (Math.abs(this.vx) < 0.03 * this.scale) this.vx = 0;
  }

  freeze() {
    this.isFrozen = true;
    this.vx = 0;
    this.vy = 0;
    this._canDribbleUntil = 0;
  }
}
