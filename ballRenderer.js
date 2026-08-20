// ballRenderer.js
// Static sprite renderer using slime.png (idle/fall/land/bounce) and R1/L2 for right/left.
// Scales slime.png to 30% and scales R1/L2 to match slime height.

import { view } from './viewport.js';

export class BallRenderer {
  constructor(ctx, providedRadius = null, slimeSrc = './slime.png', rightSrc = './R1.png', leftSrc = './L2.png') {
    this.ctx = ctx;

    this.slimeSrc = slimeSrc;
    this.rightSrc = rightSrc;
    this.leftSrc = leftSrc;

    this.slimeImg = new Image();
    this.rImg = new Image();
    this.lImg = new Image();

    this.slimeImg.src = this.slimeSrc;
    this.rImg.src = this.rightSrc;
    this.lImg.src = this.leftSrc;

    this.slimeLoaded = false;
    this.rLoaded = false;
    this.lLoaded = false;

    this.slimeImg.onload = () => { this.slimeLoaded = true; this._maybeComputeScales(); };
    this.rImg.onload = () => { this.rLoaded = true; this._maybeComputeScales(); };
    this.lImg.onload = () => { this.lLoaded = true; this._maybeComputeScales(); };

    this.slimeImg.onerror = () => { console.warn('Failed to load', this.slimeSrc); };
    this.rImg.onerror = () => { console.warn('Failed to load', this.rightSrc); };
    this.lImg.onerror = () => { console.warn('Failed to load', this.leftSrc); };

    // Responsive: view.slimeScale = 0.30 * uiScale, recomputed on resize.
    this.SLIME_TARGET_SCALE = (view && view.slimeScale) ? view.slimeScale : 0.30;

    // computed draw dims
    this.slimeDrawW = 0; this.slimeDrawH = 0;
    this.rDrawW = 0; this.rDrawH = 0;
    this.lDrawW = 0; this.lDrawH = 0;

    this._squash = 0;
    this._glow = 0;

    // physics radius (if not provided, computed from slime visual height)
    this.radius = providedRadius || 0;
    this._providedRadius = providedRadius;

    // velocity threshold for showing L/R sprites
    this.vxThreshold = 0.12;
    this._lastScale = this.SLIME_TARGET_SCALE;
  }

  _maybeComputeScales() {
    if (!this.slimeLoaded) return;

    // Re-read the live scale so a resize/orientation change resizes the sprite.
    this.SLIME_TARGET_SCALE = (view && view.slimeScale) ? view.slimeScale : 0.30;

    const sW = this.slimeImg.width;
    const sH = this.slimeImg.height;

    this.slimeDrawW = Math.max(1, Math.round(sW * this.SLIME_TARGET_SCALE));
    this.slimeDrawH = Math.max(1, Math.round(sH * this.SLIME_TARGET_SCALE));

    if (this.rLoaded) {
      const rH = this.rImg.height, rW = this.rImg.width;
      const scaleR = this.slimeDrawH / rH;
      this.rDrawW = Math.max(1, Math.round(rW * scaleR));
      this.rDrawH = Math.max(1, Math.round(rH * scaleR));
    }

    if (this.lLoaded) {
      const lH = this.lImg.height, lW = this.lImg.width;
      const scaleL = this.slimeDrawH / lH;
      this.lDrawW = Math.max(1, Math.round(lW * scaleL));
      this.lDrawH = Math.max(1, Math.round(lH * scaleL));
    }

    if (!this._providedRadius || this._providedRadius <= 0) {
      // Slightly increase radius ratio for better collision feel
      this.radius = Math.max(6, Math.round(this.slimeDrawH * 0.44));
    } else {
      this.radius = this._providedRadius;
    }
  }

  setRadius(r) { this.radius = r; }

  squash(v) { this._squash = v; }
  resetSquash() { this._squash = 0; }

  setGlow(v) { this._glow = v; }

  rotateBy(_) {
    // placeholder hook for visual rotation; left intentionally tiny, real rotation handled elsewhere if desired
  }

  drawShadow(x, y) {
    const ctx = this.ctx;
    const shadowY = y + Math.max(6, Math.min(28, 8));
    const radiusX = Math.max(18, this.radius * 1.4);
    const radiusY = Math.max(6, this.radius * 0.55);
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(x, shadowY, radiusX, radiusY, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.fill();
    ctx.restore();
  }

  draw(x, y, vx = 0) {
    const ctx = this.ctx;

    if (!this.slimeLoaded && !this.rLoaded && !this.lLoaded) {
      ctx.save();
      ctx.beginPath();
      ctx.fillStyle = '#7af27a';
      ctx.arc(x, y, Math.max(6, this.radius || 12), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    const liveScale = (view && view.slimeScale) ? view.slimeScale : 0.30;
    if (!this.slimeDrawH || !this.slimeDrawW || Math.abs(liveScale - this._lastScale) > 1e-4) {
      this._maybeComputeScales();
      this._lastScale = liveScale;
    }

    let img = this.slimeImg;
    let drawW = this.slimeDrawW;
    let drawH = this.slimeDrawH;

    const vxT = this.vxThreshold * ((view && view.uiScale) ? view.uiScale : 1);
    if (vx > vxT && this.rLoaded) {
      img = this.rImg;
      drawW = this.rDrawW || this.slimeDrawW;
      drawH = this.rDrawH || this.slimeDrawH;
    } else if (vx < -vxT && this.lLoaded) {
      img = this.lImg;
      drawW = this.lDrawW || this.slimeDrawW;
      drawH = this.lDrawH || this.slimeDrawH;
    }

    if (!img.complete || !(img.naturalWidth > 0)) {
      ctx.save();
      ctx.beginPath();
      ctx.fillStyle = '#7af27a';
      ctx.arc(x, y, Math.max(6, this.radius || 12), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    const sq = Math.max(-0.35, Math.min(0.35, this._squash || 0));
    const scaleX = 1 + sq * 0.5;
    const scaleY = 1 - sq;

    ctx.save();
    ctx.translate(Math.round(x), Math.round(y));
    ctx.scale(scaleX, scaleY);

    // optional glow halo
    if (this._glow && this._glow > 0) {
      ctx.save();
      const glowR = Math.max(drawW, drawH) * 0.65;
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, glowR);
      g.addColorStop(0, `rgba(255,255,255,${Math.min(0.95, 0.35 * this._glow)})`);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, glowR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
    ctx.restore();
  }
}
