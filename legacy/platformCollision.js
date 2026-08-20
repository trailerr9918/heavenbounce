// platformCollision.js
// Masked-platform collision detection + behavior triggers + rendering + outline-table optimization
// Single-folder ready. Uses GLOBAL_SCALE = 0.25 (25% of original size) and forces the top of each column to be solid.

import { createPlatform, PLATFORM_MAP, PLATFORM_BEHAVIOR } from './platform.js';

const ALPHA_THRESHOLD = 10;
const PERIMETER_SAMPLES = 16;
const GLOBAL_SCALE = 0.25; // All platforms are rendered at 25% of original size (no upscaling)

// cache for masks and outlines
const imageMaskCache = new Map(); // src -> { img, canvas, w, h, alpha, topOutline }

export async function preloadPlatformImage(src) {
  if (imageMaskCache.has(src)) return imageMaskCache.get(src);

  const img = await new Promise((resolve, reject) => {
    const i = new Image();
    i.src = src;
    i.onload = () => resolve(i);
    i.onerror = (e) => reject(new Error('Failed to load ' + src));
  });

  const w = img.width;
  const h = img.height;

  // draw into offscreen canvas at natural resolution
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  const imgData = ctx.getImageData(0, 0, w, h).data;

  // extract alpha channel
  const alpha = new Uint8ClampedArray(w * h);
  for (let i = 0, p = 0; i < imgData.length; i += 4, p++) {
    alpha[p] = imgData[i + 3];
  }

  // compute topOutline: for each column x, top-most y index which has alpha > threshold
  // If no solid pixel in a column, we force it to 0 so top is always solid.
  const topOutline = new Int32Array(w);
  for (let x = 0; x < w; x++) {
    let found = -1;
    for (let y = 0; y < h; y++) {
      if (alpha[y * w + x] > ALPHA_THRESHOLD) { found = y; break; }
    }
    if (found === -1) found = 0; // FORCE top solid if transparent column
    topOutline[x] = found;
  }

  const mask = { img, canvas, w, h, alpha, topOutline };
  imageMaskCache.set(src, mask);
  return mask;
}

/*
  createPlatformWithMask(imageFile, x, y)
  - Uses the image natural pixel size downscaled by GLOBAL_SCALE (25%).
  - No upscaling. Collision mask math accounts for the scale.
*/
export async function createPlatformWithMask(imageFile, x, y) {
  const src = imageFile.includes('/') ? imageFile : `${imageFile}`; // single-folder filename
  const mask = await preloadPlatformImage(src);

  const natW = mask.w;
  const natH = mask.h;

  // final dimensions are exactly 25% of original
  const finalW = Math.max(1, Math.round(natW * GLOBAL_SCALE));
  const finalH = Math.max(1, Math.round(natH * GLOBAL_SCALE));

  const pl = createPlatform(imageFile, x, y, finalW, finalH);

  pl._maskSrc = src;
  pl._mask = mask;
  pl._spriteW = natW;
  pl._spriteH = natH;
  pl._scaleX = finalW / mask.w;
  pl._scaleY = finalH / mask.h;
  pl.touchedAt = null;
  pl.falling = false;
  pl.fallSpeed = 0;
  pl.shake = { active: false, startedAt: 0, offsetX: 0, shakeAt: 0, willDisappearAt: 0 };
  pl.removed = false;
  pl._timedScheduled = false;
  pl.broken = pl.broken || false;

  return pl;
}

// convert world coordinate (wx, wy) -> mask pixel coordinate (ix, iy)
// this accounts for the platform's rendered width/height vs the mask natural size
function worldToMaskIndex(pl, wx, wy) {
  const mask = pl._mask;
  const lx = wx - pl.x; // local x inside platform box
  const ly = wy - pl.y;
  const ix = Math.floor((lx / pl.width) * mask.w);
  const iy = Math.floor((ly / pl.height) * mask.h);
  return { ix, iy };
}

function maskPixelSolid(mask, ix, iy) {
  if (ix < 0 || iy < 0 || ix >= mask.w || iy >= mask.h) return false;
  return mask.alpha[iy * mask.w + ix] > ALPHA_THRESHOLD;
}

export function aabbCircleOverlap(pl, ball) {
  const rx = pl.x, ry = pl.y, rw = pl.width, rh = pl.height;
  const cx = ball.x, cy = ball.y;
  const r = ball.r || (ball.renderer && ball.renderer.radius) || 26;
  const nearestX = Math.max(rx, Math.min(cx, rx + rw));
  const nearestY = Math.max(ry, Math.min(cy, ry + rh));
  const dx = cx - nearestX, dy = cy - nearestY;
  return (dx * dx + dy * dy) <= (r * r);
}

function samplePerimeterAgainstMask(pl, ball, samples = PERIMETER_SAMPLES) {
  const mask = pl._mask;
  const cx = ball.x, cy = ball.y;
  const r = ball.r || ball.renderer.radius;
  const results = [];
  for (let i = 0; i < samples; i++) {
    const a = (i / samples) * Math.PI * 2;
    const px = cx + Math.cos(a) * r * 0.95;
    const py = cy + Math.sin(a) * r * 0.95;
    const { ix, iy } = worldToMaskIndex(pl, px, py);
    const solid = maskPixelSolid(mask, ix, iy);
    results.push({ angle: a, px, py, solid, ix, iy });
  }
  return results;
}

// uses precomputed topOutline to get the world Y of top-most solid pixel under worldX
function getHighestSolidMaskYAtWorldX(pl, worldX) {
  const mask = pl._mask;
  const localX = worldX - pl.x;
  const ixFloat = (localX / pl.width) * mask.w;
  const ix = Math.floor(ixFloat);
  if (ix < 0 || ix >= mask.w) return null;
  const iy = mask.topOutline[ix]; // already forced to 0 if empty
  if (iy === -1 || iy === null || typeof iy === 'undefined') return null;
  const pixelOffsetY = (iy / mask.h) * pl.height;
  const worldY = pl.y + pixelOffsetY;
  return { iy, worldY };
}

function applySideCollisionResponse(ball, samples) {
  const leftHit = samples.some(s => s.solid && Math.abs(Math.cos(s.angle)) > 0.6 && Math.cos(s.angle) < 0);
  const rightHit = samples.some(s => s.solid && Math.abs(Math.cos(s.angle)) > 0.6 && Math.cos(s.angle) > 0);
  if (leftHit && ball.vx < 0) {
    ball.vx = Math.abs(ball.vx) * 0.3;
  } else if (rightHit && ball.vx > 0) {
    ball.vx = -Math.abs(ball.vx) * 0.3;
  } else {
    if (ball.vy < 0) ball.vy *= 0.6;
  }
}

function applyPlatformBehaviorOnLanding(ball, pl, now) {
  const type = pl.type || PLATFORM_MAP[pl.image];
  const behavior = PLATFORM_BEHAVIOR[type] || PLATFORM_BEHAVIOR.regular;
  if (!pl.touchedAt) pl.touchedAt = now;

  if (behavior.timeLimit && !pl._timedScheduled) {
    pl._timedScheduled = true;
    pl.shake.shakeAt = pl.touchedAt + (behavior.shakeWarningAt || (behavior.timeLimit - 500));
    pl.shake.willDisappearAt = pl.touchedAt + behavior.timeLimit;
  }

  if (type === 'ice') {
    ball.vx *= (behavior.speedMultiplier || 0.5);
    ball.bounceEnergy *= (behavior.bounceMultiplier || 0.5);
  } else if (type === 'rocky') {
    if (!pl.broken) {
      pl.broken = true;
      ball.naturalBounce && ball.naturalBounce();
      setTimeout(() => {
        pl.falling = true;
        pl.fallSpeed = 2;
      }, 160);
    }
  } else if (type === 'regular') {
    ball.naturalBounce && ball.naturalBounce();
  } else if (type === 'timed') {
    ball.naturalBounce && ball.naturalBounce();
  } else if (type === 'dead') {
    ball.freeze && ball.freeze();
  } else {
    ball.naturalBounce && ball.naturalBounce();
  }
}

export function resolveBallPlatformCollision(ball, pl, now = performance.now()) {
  if (pl.removed) return;

  if (pl.falling) {
    pl.fallSpeed = (pl.fallSpeed || 0) + 0.6;
    pl.y += pl.fallSpeed;
    return;
  }

  if (!aabbCircleOverlap(pl, ball)) return;

  const samples = samplePerimeterAgainstMask(pl, ball, PERIMETER_SAMPLES);
  const anySolid = samples.some(s => s.solid);
  if (!anySolid) return;

  const bottomHits = samples.filter(s => {
    const deg = (s.angle * 180 / Math.PI);
    return s.solid && (deg >= 135 && deg <= 225);
  });

  if (bottomHits.length > 0) {
    const highest = getHighestSolidMaskYAtWorldX(pl, ball.x);
    if (highest && typeof highest.worldY !== 'undefined' && highest.worldY !== null) {
      const landingY = highest.worldY - (ball.r || ball.renderer.radius);
      if (ball.vy >= 0 && ball.y + (ball.r || ball.renderer.radius) <= landingY + 10) {
        ball.y = landingY;
        ball.onPlatform = true;
        applyPlatformBehaviorOnLanding(ball, pl, now);
      } else {
        applySideCollisionResponse(ball, samples);
      }
      return;
    } else {
      applySideCollisionResponse(ball, samples);
      return;
    }
  }

  applySideCollisionResponse(ball, samples);
}

// draw platform with shake & falling, respecting pl.width/pl.height which are the 25% scaled values
export function drawPlatform(ctx, pl) {
  if (pl.removed) return;
  const mask = pl._mask;
  if (!mask) return;
  const img = mask.img;
  ctx.save();

  const ox = (pl.shake && pl.shake.active) ? (pl.shake.offsetX || 0) : 0;
  const ty = pl.falling ? (pl.fallSpeed || 0) : 0;

  ctx.drawImage(img, 0, 0, mask.w, mask.h, Math.round(pl.x + ox), Math.round(pl.y + ty), Math.round(pl.width), Math.round(pl.height));

  ctx.restore();
}

// cleanup helper
export function cleanupPlatforms(platforms, canvasHeight) {
  return platforms.filter(p => {
    if (p.removed) return false;
    if (p.falling && p.y > canvasHeight + 400) return false;
    return true;
  });
}
