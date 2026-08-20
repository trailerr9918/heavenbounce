// platformManager.js
// Robust endless spawner + per-frame platform updates (shake/fall/fade/glow).
// Repaired: falling physics applied uniformly so ROCKY/TIMED platforms actually fall and get removed.
// Also supports excludedZones to avoid immediate respawn where a platform just fell away.

import * as PF from './platformPhysics.js';

const DEBUG_SPAWN = false;

// tuning constants
const BASE_VERTICAL_GAP = 140;
const GAP_VARIANCE = 80;
const BASE_HORIZONTAL_FRACTION = 0.18;
const ABOVE_BUFFER = 8;            // how many platforms to guarantee ahead of camera
const MAX_SPAWN_ATTEMPTS = 16;     // safety cap per spawn call to avoid tight loop
const ROCKY_SHAKE_DELAY = 650;     // ms rock shake duration before fall
const DIFFICULTY_RAMP_MS = 2 * 60 * 1000; // 2 minutes ramp
const FALL_GRAVITY = 0.28;        // acceleration applied to falling platforms
const FALL_TERMINAL = 14;         // terminal fall speed for platforms
const REMOVE_BELOW_SCREEN = 600;  // px beyond canvas bottom to remove platform

// internal diagnostics
let _startTime = null;
let _spawnedCount = 0;
let _maxAltitude = 0;

export function resetDifficulty() {
  _startTime = performance.now();
  _spawnedCount = 0;
  _maxAltitude = 0;
}

function difficultyFactor(now, ball) {
  if (!_startTime) _startTime = now || performance.now();
  const t = (now || performance.now()) - _startTime;
  let fac = Math.min(1, Math.max(0, t / DIFFICULTY_RAMP_MS));
  if (ball && typeof ball.y === 'number') {
    // altitude is negative when ball moves up in your camera system; normalize to positive altitude
    const altitude = Math.max(0, Math.round(Math.max(0, -ball.y)));
    if (altitude > _maxAltitude) _maxAltitude = altitude;
    const altFactor = Math.min(1, _maxAltitude / 2000);
    fac = Math.min(1, fac + altFactor * 0.35);
  }
  return fac;
}

export function getSpawnStats() {
  return {
    spawnedCount: _spawnedCount,
    maxAltitude: _maxAltitude,
    startTime: _startTime
  };
}

// weighted choice by difficulty (returns filename)
function choosePlatformByDifficulty(difficulty) {
  const base = {
    '6.png': 0.45, // regular
    '1.png': 0.20, // ice
    '7.png': 0.15, // timed
    '2.png': 0.10, // rocky
    '9.png': 0.10  // dead
  };
  const rockBoost = difficulty * 0.18;
  const deadBoost = difficulty * 0.12;
  const reduceFromRegular = rockBoost + deadBoost;
  const weights = {
    '6.png': Math.max(0.08, base['6.png'] - reduceFromRegular),
    '1.png': base['1.png'],
    '7.png': base['7.png'],
    '2.png': Math.min(0.45, base['2.png'] + rockBoost),
    '9.png': Math.min(0.35, base['9.png'] + deadBoost)
  };
  const sum = Object.values(weights).reduce((s,v)=>s+v,0);
  let r = Math.random() * sum;
  for (const k of Object.keys(weights)) {
    r -= weights[k];
    if (r <= 0) return k;
  }
  return '6.png';
}

function getHighestPlatformY(platforms) {
  let minY = Infinity;
  for (const p of (platforms || [])) {
    if (!p || p.removed) continue;
    if (typeof p.y === 'number' && p.y < minY) minY = p.y;
  }
  if (minY === Infinity) return null;
  return minY;
}

// Helper: create a simple fallback platform object with a drawable canvas
function createFallbackPlatform(canvas, x, y, width = null, height = null) {
  const w = width || Math.max(80, Math.round(canvas.width * 0.6));
  const h = height || 40;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const cx = c.getContext('2d');
  cx.fillStyle = '#8a8a8a';
  cx.fillRect(0, 0, w, h);
  const alpha = new Uint8ClampedArray(w * h).fill(255);
  const topOutline = new Int32Array(w);
  for (let ix = 0; ix < w; ix++) topOutline[ix] = 0;
  return {
    image: 'fallback',
    x: x || 0,
    y: y || 0,
    width: w,
    height: h,
    _mask: { img: c, w: w, h: h, alpha, topOutline },
    _spriteW: w,
    _spriteH: h,
    _scaleX: 1,
    _scaleY: 1,
    touchedAt: null,
    falling: false,
    fallSpeed: 0,
    shake: { active: false, startedAt: 0, offsetX: 0 },
    removed: false,
    broken: false,
    _timedScheduled: false,
    opacity: 1,
    type: PF.PLATFORM_TYPES ? PF.PLATFORM_TYPES.REGULAR : 'regular'
  };
}

/**
 * spawnInitial(canvas, ball, PLATFORM_FILES)
 * Creates the ground + initial diagonal ladder.
 */
export async function spawnInitial(canvas, ball, PLATFORM_FILES) {
  resetDifficulty();

  const platforms = [];

  // Ground
  let ground = null;
  try {
    if (PF && typeof PF.createPlatformWithMask === 'function') {
      ground = await PF.createPlatformWithMask('6.png', 20, canvas.height - 120);
    }
  } catch (e) {
    ground = null;
    console.warn('Ground spawn failed', e);
  }
  if (!ground) {
    ground = createFallbackPlatform(canvas, 20, canvas.height - 120, canvas.width - 40, 48);
  }

  // Normalize width/x
  if (ground && typeof ground.width === 'number') {
    if (ground.width > canvas.width - 40) {
      ground.width = canvas.width - 40;
      ground.x = 20;
    } else {
      ground.x = Math.round((canvas.width - ground.width) / 2);
    }
  } else {
    ground.width = ground.width || Math.max(80, canvas.width - 40);
    ground.x = ground.x || 20;
  }

  platforms.push(ground);

  // place ball safely
  if (ball) {
    ball.x = (ground.x || 20) + (ground.width || 120) / 2;
    ball.y = (ground.y || (canvas.height - 120)) - (ball.r || 14);
    ball.vx = 0; ball.vy = 0; ball.onPlatform = false;
  }

  const horizontalStep = Math.round(Math.max(80, canvas.width * BASE_HORIZONTAL_FRACTION));
  let currentX = (ball && ball.x) ? ball.x - horizontalStep : 100;
  let currentY = (ground && typeof ground.y === 'number') ? ground.y - BASE_VERTICAL_GAP : (canvas.height - 120 - BASE_VERTICAL_GAP);
  let direction = 1;

  // initial ladder
  for (let i = 0; i < 10; i++) {
    currentX = Math.max(24, Math.min(canvas.width - 120, currentX));
    const file = choosePlatformByDifficulty(0);
    let p = null;
    try {
      if (PF && typeof PF.createPlatformWithMask === 'function') {
        p = await PF.createPlatformWithMask(file, Math.round(currentX), Math.round(currentY));
      }
    } catch (err) {
      p = null;
      console.warn('Initial platform creation error', err);
    }

    if (p && typeof p === 'object') {
      p.spawnedAt = performance.now();
      p.opacity = 1;
      platforms.push(p);
      _spawnedCount++;
    } else {
      const fallback = createFallbackPlatform(canvas, Math.round(currentX), Math.round(currentY), 120, 40);
      fallback.spawnedAt = performance.now();
      platforms.push(fallback);
      _spawnedCount++;
    }

    currentY -= (BASE_VERTICAL_GAP + Math.random() * GAP_VARIANCE);
    currentX += direction * horizontalStep;
    direction *= -1;
  }

  return platforms;
}

/**
 * maybeSpawn(platforms, canvas, PLATFORM_FILES, ball, now, excludedZones)
 * Ensures there's always ABOVE_BUFFER platforms ahead of the camera.
 * excludedZones: optional array of { x, y, radius } to avoid spawning within radius
 */
export async function maybeSpawn(platforms, canvas, PLATFORM_FILES, ball, now = performance.now(), excludedZones = []) {
  if (!platforms || !canvas) return;

  const diff = difficultyFactor(now, ball);
  const topThreshold = Math.round(canvas.height * 0.25);

  // count how many non-removed platforms are above the threshold
  let countAbove = 0;
  for (const p of platforms) {
    if (!p || p.removed) continue;
    if (typeof p.y === 'number' && p.y < topThreshold) countAbove++;
  }

  // safety: if no platforms, spawn initial
  if (platforms.length === 0) {
    const init = await spawnInitial(canvas, ball, PLATFORM_FILES);
    for (const p of init) platforms.push(p);
    return;
  }

  let attempts = 0;
  let localAttempts = 0;
  while (countAbove < ABOVE_BUFFER && attempts < MAX_SPAWN_ATTEMPTS && localAttempts < MAX_SPAWN_ATTEMPTS * 4) {
    attempts++;
    localAttempts++;

    let highestY = getHighestPlatformY(platforms);
    if (highestY === null) highestY = Math.round(canvas.height * 0.25);

    const gapBase = BASE_VERTICAL_GAP + Math.round(diff * 60);
    const verticalGap = gapBase + Math.round(Math.random() * GAP_VARIANCE);
    const horizStep = Math.round(Math.max(60, canvas.width * (BASE_HORIZONTAL_FRACTION + diff * 0.06)));

    const direction = (Math.random() > 0.5) ? 1 : -1;
    let newX = Math.round((canvas.width / 2) + (Math.random() - 0.5) * (canvas.width * 0.35) + direction * horizStep);
    newX = Math.max(22, Math.min(canvas.width - 120, newX));
    const newY = Math.round(highestY - verticalGap);

    // check excluded zones — if inside any, try another position
    let tooClose = false;
    for (const z of (excludedZones || [])) {
      if (!z) continue;
      const dx = newX - (z.x || 0);
      const dy = newY - (z.y || 0);
      const d2 = dx*dx + dy*dy;
      const minR = (z.radius || 140);
      if (d2 <= (minR * minR)) { tooClose = true; break; }
    }
    if (tooClose) {
      // don't count as a full spawn attempt; allow more tries up to localAttempts
      continue;
    }

    const chosen = choosePlatformByDifficulty(diff);

    try {
      let p = null;
      if (PF && typeof PF.createPlatformWithMask === 'function') {
        p = await PF.createPlatformWithMask(chosen, newX, newY);
      }
      if (p && typeof p === 'object') {
        p.spawnedAt = performance.now();
        p.opacity = (p.opacity === undefined) ? 1 : p.opacity;
        platforms.push(p);
        _spawnedCount++;
        if (p.y < topThreshold) countAbove++;
        if (DEBUG_SPAWN) console.log('spawned', chosen, 'at', newX, newY, 'diff', diff.toFixed(2));
      } else {
        // fallback
        const fb = createFallbackPlatform(canvas, newX, newY, 120, 40);
        fb.spawnedAt = performance.now();
        platforms.push(fb);
        _spawnedCount++;
        if (fb.y < topThreshold) countAbove++;
      }
    } catch (err) {
      console.warn('platform spawn error for', chosen, newX, newY, err);
      const fb = createFallbackPlatform(canvas, newX, newY, 120, 40);
      fb.spawnedAt = performance.now();
      platforms.push(fb);
      _spawnedCount++;
      if (fb.y < topThreshold) countAbove++;
    }
  }
}

/**
 * updatePlatforms(platforms, dt, now)
 * Called each frame to update platform visuals & state.
 * Ensures falling platforms move; timed/rocky platforms schedule fall; removed flagged when off-screen or fully faded.
 */
export function updatePlatforms(platforms, dt, now = performance.now()) {
  // Get canvas height safely
  const mainCanvas = (typeof document !== 'undefined') ? (document.getElementById && document.getElementById('gameCanvas')) : null;
  const canvasHeight = (mainCanvas && mainCanvas.height) ? mainCanvas.height : (window && window.innerHeight ? window.innerHeight : 600);

  for (const pl of platforms) {
    if (!pl) continue;
    if (pl.removed) continue;

    // ---------- ROCKY: shake then fall ----------
    if (pl.type === PF.PLATFORM_TYPES.ROCKY && pl.broken && !pl.falling) {
      if (!pl._brokenAt) pl._brokenAt = now;
      const elapsed = now - pl._brokenAt;
      const progress = Math.min(1, elapsed / ROCKY_SHAKE_DELAY);

      pl.shake = pl.shake || { active: true, startedAt: pl._brokenAt, offsetX: 0 };
      pl.shake.active = true;
      pl.shake.startedAt = pl.shake.startedAt || pl._brokenAt;
      pl.shake.offsetX = Math.round(Math.sin(now / 60) * 6 * (0.5 + progress));
      // small pre-fall jiggle in y for effect
      pl.y += Math.sin(now / 140) * (0.6 * progress);

      if (elapsed >= ROCKY_SHAKE_DELAY) {
        pl.falling = true;
        pl.fallSpeed = 1.6 + Math.random() * 1.2;
        pl.shake.active = false;
        pl.shake.offsetX = 0;
      }
      // proceed to next platform (fall physics handled in universal block below)
    }

    // ---------- TIMED: schedule fade -> fall ----------
    if (pl.type === PF.PLATFORM_TYPES.TIMED && pl._timedScheduled) {
      // ensure shake timings exist
      if (!pl.shake) pl.shake = { active: false, startedAt: now, offsetX: 0 };
      if (!pl.shake.shakeAt) pl.shake.shakeAt = pl._timedScheduledAt || (now + 1500);
      if (!pl.shake.willDisappearAt) pl.shake.willDisappearAt = pl.shake.shakeAt + 500;

      // when shake period starts -> activate shake
      if (now >= pl.shake.shakeAt) {
        pl.shake.active = true;
        pl.shake.startedAt = pl.shake.startedAt || now;
      }

      // fade progress as we approach willDisappearAt
      if (pl.shake.willDisappearAt) {
        const timeLeft = pl.shake.willDisappearAt - now;
        const total = Math.max(120, (pl.shake.willDisappearAt - (pl.shake.shakeAt || (pl.shake.willDisappearAt - 500))));
        const t = Math.max(0, Math.min(1, 1 - (timeLeft / total)));
        pl.opacity = Math.max(0, 1 - t);
      }

      // when disappearance time reached => begin fall
      if (pl.shake.willDisappearAt && now >= pl.shake.willDisappearAt) {
        pl.falling = true;
        pl._timedScheduled = false;
        pl.shake.active = false;
        pl.shake.offsetX = 0;
        // small initial fall impulse if none
        pl.fallSpeed = pl.fallSpeed || 1.8;
      }
    }

    // ---------- ICE: glow pulse ----------
    if (pl.type === PF.PLATFORM_TYPES.ICE) {
      pl.glow = pl.glow || { t: 0, alpha: 0.0 };
      pl.glow.t += dt;
      const t1 = pl.glow.t;
      const pulse = 0.35 + 0.18 * Math.sin(t1 + (pl.x * 0.013));
      pl.glow.alpha = Math.min(0.65, 0.32 + pulse * 0.45);
    }

    // ---------- UNIVERSAL FALL PHYSICS ----------
    if (pl.falling) {
      // ensure fallSpeed exists
      if (typeof pl.fallSpeed !== 'number') pl.fallSpeed = 1.8;

      // accelerate platform downward
      pl.fallSpeed = Math.min(FALL_TERMINAL, pl.fallSpeed + FALL_GRAVITY * Math.max(0.6, dt));
      pl.y += pl.fallSpeed * Math.max(0.6, dt); // scale by dt for smoother motion on low dt

      // fade more strongly as it falls (optional)
      if (pl.shake && pl.shake.willDisappearAt) {
        // if scheduled, fade relative to time since willDisappearAt
        const since = now - pl.shake.willDisappearAt;
        if (since > 0) {
          const t = Math.min(1, since / 350);
          pl.opacity = Math.max(0, 1 - t);
        }
      } else {
        // as it falls farther below its original spawn Y, gradually fade a bit
        if (typeof pl.spawnedAt === 'number' && pl.y > (pl._origY || pl.y + 1) + 120) {
          pl.opacity = Math.max(0, (pl.opacity || 1) - 0.02);
        }
      }

      // remove when far below screen or fully transparent
      if (pl.y > canvasHeight + REMOVE_BELOW_SCREEN || (typeof pl.opacity === 'number' && pl.opacity <= 0.02)) {
        pl.removed = true;
        continue;
      }

      // skip other logic for falling platforms
      continue;
    }

    // ---------- cleanup if faded unintentionally ----------
    if (typeof pl.opacity === 'number' && pl.opacity <= 0.02) {
      pl.removed = true;
      continue;
    }
  } // end for(platforms)
}
