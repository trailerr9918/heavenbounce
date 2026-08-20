// platformPhysics.js
// Robust collision resolver with mask-based CCD + rectangle-top fallback.
// Rocky platform behaviour: mark broken and schedule fall via _brokenAt; platformManager will animate shake -> fall.

import { GLOBAL_SCALE, PERIMETER_SAMPLES, IMPACT_MULTIPLIER, BASE_BOUNCE_MULTIPLIER, BOUNCE_DECAY } from './gameConfig.js';
import { view } from './viewport.js';

/** Live platform sprite scale (GLOBAL_SCALE folded with responsive uiScale). */
function platformScale() {
  return (view && typeof view.platformScale === 'number' && view.platformScale > 0)
    ? view.platformScale
    : GLOBAL_SCALE;
}

/**
 * Resize an existing platform in place to the current world scale, anchored on
 * its horizontal centre so the level doesn't visually jump on rotate.
 */
export function rescalePlatform(pl) {
  if (!pl || !pl._mask) return;
  const sc = platformScale();
  const newW = Math.max(1, Math.round(pl._mask.w * sc));
  const newH = Math.max(1, Math.round(pl._mask.h * sc));
  if (newW === pl.width && newH === pl.height) return;
  const cx = pl.x + pl.width / 2;
  pl.x = Math.round(cx - newW / 2);
  pl.width = newW;
  pl.height = newH;
  pl._scaleX = newW / pl._mask.w;
  pl._scaleY = newH / pl._mask.h;
}

const DEBUG_COLLISION = false;

export const PLATFORM_TYPES = { ICE: 'ice', ROCKY: 'rocky', REGULAR: 'regular', TIMED: 'timed', DEAD: 'dead' };
export const PLATFORM_MAP = { '1.png': PLATFORM_TYPES.ICE, '2.png': PLATFORM_TYPES.ROCKY, '6.png': PLATFORM_TYPES.REGULAR, '7.png': PLATFORM_TYPES.TIMED, '9.png': PLATFORM_TYPES.DEAD };

const ALPHA_THRESHOLD = 10;
const maskCache = new Map();

export async function preloadPlatformImage(src) {
  if (maskCache.has(src)) return maskCache.get(src);

  const img = await new Promise((resolve, reject) => {
    const i = new Image();
    i.src = src;
    i.onload = () => resolve(i);
    i.onerror = (e) => reject(e);
  });

  const w = img.width, h = img.height;
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;

  const alpha = new Uint8ClampedArray(w * h);
  for (let p = 0, i = 0; i < data.length; i += 4, p++) alpha[p] = data[i + 3];

  const topOutline = new Int32Array(w);
  for (let x = 0; x < w; x++) {
    let found = -1;
    for (let y = 0; y < h; y++) {
      if (alpha[y * w + x] > ALPHA_THRESHOLD) { found = y; break; }
    }
    if (found === -1) found = 0;
    topOutline[x] = found;
  }

  const obj = { img, w, h, alpha, topOutline };
  maskCache.set(src, obj);
  return obj;
}

export async function createPlatformWithMask(imageFile, x, y) {
  const mask = await preloadPlatformImage(imageFile);
  const sc = platformScale();
  const finalW = Math.max(1, Math.round(mask.w * sc));
  const finalH = Math.max(1, Math.round(mask.h * sc));
  const pl = {
    image: imageFile,
    x, y, width: finalW, height: finalH,
    _mask: mask, _spriteW: mask.w, _spriteH: mask.h,
    _scaleX: finalW / mask.w, _scaleY: finalH / mask.h,
    touchedAt: null, falling: false, fallSpeed: 0,
    shake: { active: false, startedAt: 0, offsetX: 0 },
    removed: false, broken: false, _timedScheduled: false,
    opacity: 1
  };
  pl.type = PLATFORM_MAP[imageFile] || PLATFORM_TYPES.REGULAR;
  return pl;
}

function worldToMaskIndex(pl, wx, wy) {
  const mask = pl._mask;
  const lx = wx - pl.x;
  const ly = wy - pl.y;
  const ix = Math.floor((lx / pl.width) * mask.w);
  const iy = Math.floor((ly / pl.height) * mask.h);
  return { ix, iy };
}
function maskSolid(mask, ix, iy) {
  if (!mask) return false;
  if (ix < 0 || iy < 0 || ix >= mask.w || iy >= mask.h) return false;
  return mask.alpha[iy * mask.w + ix] > ALPHA_THRESHOLD;
}

export function aabbCircleOverlap(pl, ball) {
  const rx = pl.x, ry = pl.y, rw = pl.width, rh = pl.height;
  const cx = ball.x, cy = ball.y, r = ball.r;
  const nearestX = Math.max(rx, Math.min(cx, rx + rw));
  const nearestY = Math.max(ry, Math.min(cy, ry + rh));
  const dx = cx - nearestX, dy = cy - nearestY;
  return (dx * dx + dy * dy) <= (r * r);
}

export function getHighestSolidMaskYAtWorldX(pl, worldX) {
  if (!pl || !pl._mask) return null;
  const mask = pl._mask;
  const localX = worldX - pl.x;
  const ixFloat = (localX / pl.width) * mask.w;
  const ix = Math.floor(ixFloat);
  if (ix < 0 || ix >= mask.w) return null;
  const iy = mask.topOutline[ix];
  if (iy === -1 || iy === null) return null;
  const worldY = pl.y + (iy / mask.h) * pl.height;
  return { iy, worldY };
}

const MIN_BOUNCE_ENERGY = 0.25;
function effectiveBaseMultiplier() { return Math.min(1.0, (typeof BASE_BOUNCE_MULTIPLIER === 'number' ? BASE_BOUNCE_MULTIPLIER : 1.0)); }

// NOTE: we no longer set vy here directly — we defer to ball.applyBounce for unified behavior.
// applyDecayedBounce kept for internal use but now calls ball.applyBounce
function applyDecayedBounce(ball, impactForce, now) {
  if (!ball || typeof ball.applyBounce !== 'function') {
    // fallback direct set (rare)
    const rawEnergy = impactForce * effectiveBaseMultiplier();
    const safeDecay = (typeof BOUNCE_DECAY === 'number') ? Math.min(1.0, BOUNCE_DECAY) : 0.9;
    const decayedEnergy = Math.max(MIN_BOUNCE_ENERGY, rawEnergy * safeDecay);
    ball.vy = -Math.abs(decayedEnergy);
    ball.lastImpact = impactForce;
    ball.energy = Math.abs(ball.vy);
    if (typeof ball.landedVisualReset === 'function') ball.landedVisualReset(now);
    return;
  }

  // measured impact passed through directly
  ball.applyBounce(impactForce, 1, now);
}

function sideCollisionResponse(ball, samples) {
  const left = samples.some(s => s.solid && Math.cos(s.angle) < -0.6);
  const right = samples.some(s => s.solid && Math.cos(s.angle) > 0.6);

  // A genuine head-bump: solid geometry directly ABOVE the ball centre.
  // sin(angle) < -0.6 is the top arc of the sample circle.
  const above = samples.some(s => s.solid && Math.sin(s.angle) < -0.6);

  if (left && ball.vx < 0) {
    ball.vx = Math.abs(ball.vx) * 0.3;
  } else if (right && ball.vx > 0) {
    ball.vx = -Math.abs(ball.vx) * 0.3;
  } else if (ball.vy < 0 && above) {
    // Only damp upward motion when we actually hit something overhead.
    // Previously this ran on ANY unclassified overlap, so every frame spent
    // rising through a sprite's transparent padding multiplied vy by 0.6 —
    // which silently ate the entire dribble boost and capped the climb.
    ball.vy *= 0.6;
  }
}

// Precompute sample angles to avoid trig overhead
const SAMPLES = (typeof PERIMETER_SAMPLES === 'number' && PERIMETER_SAMPLES > 0) ? PERIMETER_SAMPLES : 16;
const SAMPLE_ANGLES = new Array(SAMPLES);
const SAMPLE_COS = new Array(SAMPLES);
const SAMPLE_SIN = new Array(SAMPLES);
for (let i = 0; i < SAMPLES; i++) {
  const a = (i / SAMPLES) * Math.PI * 2;
  SAMPLE_ANGLES[i] = a;
  SAMPLE_COS[i] = Math.cos(a);
  SAMPLE_SIN[i] = Math.sin(a);
}

function samplePerimeter(pl, ball, samples = SAMPLES) {
  const mask = pl._mask;
  const cx = ball.x, cy = ball.y, r = ball.r;
  const res = [];
  for (let i = 0; i < samples; i++) {
    const cosA = SAMPLE_COS[i];
    const sinA = SAMPLE_SIN[i];
    const a = SAMPLE_ANGLES[i];
    const px = cx + cosA * r * 0.95;
    const py = cy + sinA * r * 0.95;
    const { ix, iy } = worldToMaskIndex(pl, px, py);
    const solid = maskSolid(mask, ix, iy);
    res.push({ angle: a, px, py, solid, ix, iy });
    const deg = (a * 180 / Math.PI);
    if (solid && (deg >= 135 && deg <= 225)) {
      // early exit when we found a bottom hit
      break;
    }
  }
  return res;
}

export function resolveBallPlatformCollision(ball, pl, now = performance.now()) {
  if (!ball || !pl) return;
  if (pl.removed) return;
  if (!aabbCircleOverlap(pl, ball)) return;

  const fallSpeed = Math.max(0, (typeof ball.prevVY === 'number' ? ball.prevVY : ball.vy));
  const impactMultiplier = (typeof IMPACT_MULTIPLIER === 'number' ? IMPACT_MULTIPLIER : 4.2);
  const measuredImpact = fallSpeed * impactMultiplier;

  const prevBottom = (typeof ball.prevY === 'number') ? (ball.prevY + ball.r) : (ball.y + ball.r);
  const currBottom = ball.y + ball.r;

  const highest = getHighestSolidMaskYAtWorldX(pl, ball.x);
  if (highest && typeof prevBottom !== 'undefined') {
    const topY = highest.worldY;
    if (prevBottom <= topY && currBottom >= topY) {
      if (ball.vy >= -8 * (view.uiScale || 1)) {
        ball.y = topY - ball.r;

        if (pl.type === PLATFORM_TYPES.ICE) {
          ball.vx *= 0.5;
          applyDecayedBounce(ball, measuredImpact * 0.6, now);
        } else if (pl.type === PLATFORM_TYPES.ROCKY) {
          if (!pl.broken) {
            pl.broken = true;
            pl._brokenAt = now;
            pl.shake = pl.shake || { active: true, startedAt: now, offsetX: 0 };
            pl.shake.active = true;
            pl.shake.startedAt = now;
            applyDecayedBounce(ball, measuredImpact, now);
            return;
          } else {
            return;
          }
        } else if (pl.type === PLATFORM_TYPES.DEAD) {
          if (typeof ball.freeze === 'function') ball.freeze();
          return;
        } else {
          applyDecayedBounce(ball, measuredImpact, now);
          if (pl.type === PLATFORM_TYPES.TIMED && !pl._timedScheduled) {
            pl._timedScheduled = true;
            pl.shake.shakeAt = now + 1500;
            pl.shake.willDisappearAt = now + 2000;
          }
        }
        return;
      }
    }
  }

  const samples = samplePerimeter(pl, ball);
  const anySolid = samples.some(s => s.solid);
  if (anySolid) {
    const bottomHits = samples.filter(s => {
      const deg = (s.angle * 180 / Math.PI);
      return s.solid && (deg >= 135 && deg <= 225);
    });

    if (bottomHits.length > 0) {
      const highest2 = getHighestSolidMaskYAtWorldX(pl, ball.x);

      if (highest2 && typeof highest2.worldY !== 'undefined') {
        const landingY = highest2.worldY - ball.r;
        const landTol = 10 * (view.uiScale || 1);
        if (ball.vy >= 0 && ball.y + ball.r <= landingY + landTol) {
          ball.y = landingY;
          if (pl.type === PLATFORM_TYPES.ICE) {
            ball.vx *= 0.5;
            applyDecayedBounce(ball, measuredImpact * 0.6, now);
          } else if (pl.type === PLATFORM_TYPES.ROCKY) {
            if (!pl.broken) {
              pl.broken = true;
              pl._brokenAt = now;
              pl.shake = pl.shake || { active: true, startedAt: now, offsetX: 0 };
              pl.shake.active = true;
              pl.shake.startedAt = now;
              applyDecayedBounce(ball, measuredImpact, now);
              return;
            } else return;
          } else if (pl.type === PLATFORM_TYPES.DEAD) {
            if (typeof ball.freeze === 'function') ball.freeze();
            return;
          } else {
            applyDecayedBounce(ball, measuredImpact, now);
            if (pl.type === PLATFORM_TYPES.TIMED && !pl._timedScheduled) {
              pl._timedScheduled = true;
              pl.shake.shakeAt = now + 1500;
              pl.shake.willDisappearAt = now + 2000;
            }
          }
          return;
        } else {
          sideCollisionResponse(ball, samples);
          return;
        }
      } else {
        const topRectY = pl.y;
        const TOLERANCE = 12 * (view.uiScale || 1);

        if ((prevBottom <= topRectY + TOLERANCE) && (currBottom >= topRectY - TOLERANCE) &&
            ball.vy >= -8 * (view.uiScale || 1)) {
          ball.y = topRectY - ball.r;
          applyDecayedBounce(ball, measuredImpact, now);
          if (pl.type === PLATFORM_TYPES.ICE) ball.vx *= 0.5;
          if (pl.type === PLATFORM_TYPES.ROCKY && !pl.broken) {
            pl.broken = true;
            pl._brokenAt = now;
            pl.shake = pl.shake || { active: true, startedAt: now, offsetX: 0 };
            pl.shake.active = true;
            pl.shake.startedAt = now;
            // schedule fall via platformManager
          }
          return;
        } else {
          sideCollisionResponse(ball, samples);
          return;
        }
      }
    }
  }

  sideCollisionResponse(ball, samples);
}

/* ---------------------------------------------------------------------------
   Platform lifecycle manager + drawing helpers
   - cleanupPlatforms(platforms, canvasHeight) => returns a filtered/updated array
   - drawPlatform(ctx, pl) => draws platform sprite with shake & opacity
   --------------------------------------------------------------------------- */

const FALL_GRAVITY = 0.9;         // acceleration for falling platforms
const FALL_TERMINAL = 48;        // terminal fall speed
const ROCKY_FALL_DELAY = 650;    // ms after broken before start falling
const TIMED_SHAKE_BEFORE_DISAPPEAR = 1500; // ms
const TIMED_DISAPPEAR_AFTER = 2000;        // ms (willDisappearAt = now + TIMED_DISAPPEAR_AFTER)
const SHAKE_AMPLITUDE = 8;       // px
const SHAKE_FREQ = 0.008;        // radians per ms
const FADE_OUT_DURATION = 350;   // ms

export function cleanupPlatforms(platforms = [], canvasHeight = 600) {
  const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
  const out = [];

  for (let pl of platforms) {
    if (!pl) continue;

    // If already marked removed, skip
    if (pl.removed) continue;

    // ensure defaults
    pl.fallSpeed = pl.fallSpeed || 0;
    pl.opacity = (typeof pl.opacity === 'number') ? pl.opacity : 1;
    pl.shake = pl.shake || { active: false, startedAt: now, offsetX: 0 };

    // TIMED platforms: if scheduled via resolver, use their shake/willDisappearAt fields
    if (pl.type === PLATFORM_TYPES.TIMED && pl._timedScheduled) {
      // ensure shake object has fields
      if (!pl.shake.shakeAt) pl.shake.shakeAt = pl._timedScheduledAt || (now + TIMED_SHAKE_BEFORE_DISAPPEAR);
      if (!pl.shake.willDisappearAt) pl.shake.willDisappearAt = pl.shake.shakeAt + (TIMED_DISAPPEAR_AFTER - TIMED_SHAKE_BEFORE_DISAPPEAR);
    }

    // If platform was broken (rocky), schedule falling after ROCKY_FALL_DELAY
    if (pl.broken && !pl.falling) {
      if (!pl._brokenAt) pl._brokenAt = now;
      const elapsed = now - pl._brokenAt;

      // start shake immediately and schedule fall
      pl.shake.active = true;
      pl.shake.startedAt = pl.shake.startedAt || pl._brokenAt;

      if (elapsed >= ROCKY_FALL_DELAY) {
        pl.falling = true;
        // small starting impulse
        pl.fallSpeed = Math.min(6, (pl.fallSpeed || 0) + 2 + (Math.random() * 2));
      }
    }

    // if shake scheduled fields exist (from TIMED platforms) and it's time, mark broken/timed fade
    if (pl.shake && pl.shake.willDisappearAt && !pl.falling) {
      if (now >= pl.shake.willDisappearAt) {
        // begin fade & fall
        pl.falling = true;
        pl.fallSpeed = pl.fallSpeed || 2;
        // give a small random horizontal offset so visuals vary
        pl.shake.offsetX = (Math.random() - 0.5) * 6;
      } else if (now >= (pl.shake.shakeAt || 0)) {
        pl.shake.active = true;
      }
    }

    // If falling: apply gravity, update y, reduce opacity near disappear threshold
    if (pl.falling) {
      const s2 = (view.uiScale || 1);
      pl.fallSpeed = Math.min(FALL_TERMINAL * s2, (pl.fallSpeed || 0) + FALL_GRAVITY * s2);
      pl.y += pl.fallSpeed;
      // fade out as it goes well past bottom or after willDisappearAt
      if (pl.shake && pl.shake.willDisappearAt) {
        const since = now - pl.shake.willDisappearAt;
        if (since > 0) {
          const t = Math.min(1, since / FADE_OUT_DURATION);
          pl.opacity = Math.max(0, 1 - t);
        }
      }
    } else {
      // Not falling: if shaking, compute a horizontal offset
      if (pl.shake && pl.shake.active) {
        const since = now - (pl.shake.startedAt || now);
        // amplitude decays slowly if broken
        const amp = (pl.broken ? SHAKE_AMPLITUDE : Math.max(1, SHAKE_AMPLITUDE * 0.45));
        pl.shake.offsetX = Math.sin(since * SHAKE_FREQ) * amp * (1 + ((since % 300) / 600));
      } else {
        pl.shake.offsetX = 0;
      }
    }

    // If platform is well off-screen at bottom and falling, remove it
    if (pl.falling && pl.y > canvasHeight + 400) {
      pl.removed = true;
      continue;
    }

    // If fully faded out, remove
    if (typeof pl.opacity === 'number' && pl.opacity <= 0.02) {
      pl.removed = true;
      continue;
    }

    // keep platform
    out.push(pl);
  }

  // return new array (main.js will assign back)
  return out;
}

export function drawPlatform(ctx, pl) {
  if (!ctx || !pl) return;
  if (pl.removed) return;

  const imgObj = (pl._mask && pl._mask.img) ? pl._mask.img : null;
  const drawX = Math.round(pl.x + (pl.shake && pl.shake.offsetX ? pl.shake.offsetX : 0));
  const drawY = Math.round(pl.y);
  const w = Math.max(1, Math.round(pl.width));
  const h = Math.max(1, Math.round(pl.height));

  ctx.save();
  // apply opacity if present
  if (typeof pl.opacity === 'number') ctx.globalAlpha = Math.max(0, Math.min(1, pl.opacity));

  if (imgObj && imgObj.complete) {
    try {
      ctx.drawImage(imgObj, 0, 0, pl._spriteW, pl._spriteH, drawX, drawY, w, h);
    } catch (e) {
      // fallback: if earlier parameters mismatch, try simple draw
      try { ctx.drawImage(imgObj, drawX, drawY, w, h); } catch (e2) { /* ignore */ }
    }
  } else {
    // simple placeholder rectangle if image missing
    ctx.fillStyle = '#666';
    ctx.fillRect(drawX, drawY, w, h);
  }

  // debug: draw top outline or perimeter sample markers
  if (DEBUG_COLLISION && pl._mask) {
    try {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,0,0,0.6)';
      ctx.lineWidth = 1;
      const m = pl._mask;
      const step = Math.max(1, Math.floor(m.w / 30));
      for (let ix = 0; ix < m.w; ix += step) {
        const iy = m.topOutline[ix];
        const worldY = pl.y + (iy / m.h) * pl.height;
        const worldX = pl.x + (ix / m.w) * pl.width;
        ctx.beginPath();
        ctx.moveTo(worldX, worldY);
        ctx.lineTo(worldX, worldY + 6);
        ctx.stroke();
      }
      ctx.restore();
    } catch (e) {}
  }

  ctx.restore();
}
