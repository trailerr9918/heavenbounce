// platformSpawner.js
// Glue layer that uses platformManager but prevents immediate respawn near recently-removed platforms.

import * as PM from './platformManager.js';

let platforms = [];
const DEFAULT_FILES = ['1.png','2.png','6.png','7.png','9.png'];
let PLATFORM_FILES = DEFAULT_FILES;
let canvasRef = null;
let ballRef = null;

// recent removed zones to avoid re-spawning here immediately
// entries: { x, y, radius, expiresAt }
const recentRemovedZones = [];
const REMOVED_ZONE_LIFETIME = 15000; // ms

export function initSpawner(canvas, ball, files = null) {
  canvasRef = canvas;
  ballRef = ball;
  if (Array.isArray(files) && files.length) PLATFORM_FILES = files;
  platforms = [];
}

export async function spawnInitialIfNeeded() {
  if (!canvasRef || !ballRef) return;
  if (platforms.length === 0) {
    const init = await PM.spawnInitial(canvasRef, ballRef, PLATFORM_FILES);
    for (const p of init) platforms.push(p);
  }
  return platforms;
}

export async function maybeSpawn(now = performance.now()) {
  if (!canvasRef || !ballRef) return;
  // clean expired removed zones first
  const nowTs = (typeof now === 'number') ? now : Date.now();
  while (recentRemovedZones.length && recentRemovedZones[0].expiresAt <= nowTs) recentRemovedZones.shift();
  await PM.maybeSpawn(platforms, canvasRef, PLATFORM_FILES, ballRef, now, recentRemovedZones);
}

export function updatePlatforms(dt, now = performance.now()) {
  if (!platforms) return;
  PM.updatePlatforms(platforms, dt, now);
}

export function cleanupPlatforms(canvasHeight) {
  // compute removed ones by comparing arrays before & after cleanup
  const before = platforms.slice();

  // platformManager exports no cleanupPlatforms(), so this always took the
  // fallback branch, which only dropped already-`removed` platforms. Static
  // platforms scrolled far below the viewport were retained forever, so the
  // array grew without bound (96+ after a short climb) and every frame paid
  // for collision checks against them.
  const cutoff = canvasHeight + 600;
  const after = (typeof PM.cleanupPlatforms === 'function')
    ? PM.cleanupPlatforms(platforms, canvasHeight)
    : platforms.filter(p => p && !p.removed && p.y <= cutoff);

  // detect removed
  const removed = [];
  for (const p of before) {
    if (!after.includes(p)) removed.push(p);
  }

  // store removed positions with expiry
  const now = Date.now();
  for (const r of removed) {
    try {
      const radius = Math.max(80, Math.round(Math.max(r.width || 80, r.height || 40)));
      recentRemovedZones.push({ x: r.x || 0, y: r.y || 0, radius, expiresAt: now + REMOVED_ZONE_LIFETIME });
    } catch (e) {}
  }

  // compact recentRemovedZones (keep sorted by expiresAt)
  recentRemovedZones.sort((a,b)=>a.expiresAt - b.expiresAt);

  platforms = after;
  return platforms;
}

export function getPlatforms() {
  return platforms;
}

export function resetSpawner() {
  platforms = [];
  recentRemovedZones.length = 0;
}
