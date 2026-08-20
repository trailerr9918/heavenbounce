// BallAnimator.js
// State-based animator with sprite-sheet support (frameRange), per-state scale, auto-flip,
// defensive draw (skips broken images), plus getFrameSize() to sync physics radius.

export class BallAnimator {
  constructor(ctx, opts = {}) {
    this.ctx = ctx;
    // default global scale — lowered so visuals are about half-size by default
    this.globalScale = typeof opts.scale === 'number' ? opts.scale : 0.15;
    this.animations = {}; // keyed by state name: { cfg, img }
    this.currentName = null;
    this.current = null;
    this._acc = 0;
    this.currentFrame = 0;
  }

  // configMap: { StateName: { src, type:'sheet'|'gif', frames, fps, frameRange, flipAuto, scale } }
  async loadAnimations(configMap) {
    const keys = Object.keys(configMap || {});
    for (const key of keys) {
      const cfg = Object.assign({}, configMap[key]);
      if (!cfg || !cfg.src) continue;

      const img = new Image();
      img.src = cfg.src;

      // Try to decode (may throw on GIFs in some browsers); keep image regardless.
      try { await img.decode(); } catch (e) { /* continue */ }

      // If sheet, infer frame sizes if possible
      if (cfg.type === 'sheet') {
        if (!cfg.frameW && cfg.frames && img.width) cfg.frameW = Math.round(img.width / cfg.frames);
        if (!cfg.frameH && img.height) cfg.frameH = cfg.frameW || img.height;
        cfg.totalFrames = cfg.frames || Math.floor(img.width / (cfg.frameW || 1));
      } else {
        cfg.type = cfg.type || 'gif';
        cfg.totalFrames = 1;
      }

      cfg.fps = typeof cfg.fps === 'number' ? cfg.fps : (cfg.type === 'sheet' ? 12 : 0);

      // ensure frameRange for sheets
      if (cfg.type === 'sheet') {
        if (!cfg.frameRange) cfg.frameRange = [0, (cfg.totalFrames || 1) - 1];
        cfg.frameRange[0] = Math.max(0, cfg.frameRange[0]);
        cfg.frameRange[1] = Math.min((cfg.totalFrames || 1) - 1, cfg.frameRange[1]);
      }

      this.animations[key] = { cfg, img };
    }

    // Set default current animation to Idle if present, otherwise first
    if (this.animations.Idle) this.setState('Idle');
    else {
      const first = Object.keys(this.animations)[0];
      if (first) this.setState(first);
    }
  }

  // return pixel size of a frame for a given state (useful to set ball.r)
  getFrameSize(stateName) {
    const entry = this.animations[stateName];
    if (!entry) return null;
    const cfg = entry.cfg;
    const img = entry.img;
    if (cfg.type === 'sheet') {
      if (cfg.frameW && cfg.frameH) return { w: cfg.frameW, h: cfg.frameH };
      // fallback to dividing width by frames if frameW missing
      if (cfg.totalFrames && img && img.naturalWidth) {
        return { w: Math.round(img.naturalWidth / cfg.totalFrames), h: img.naturalHeight || img.height };
      }
    }
    // gif/single-image
    return { w: img.naturalWidth || img.width, h: img.naturalHeight || img.height };
  }

  setState(name, ball = null) {
    if (!name) return;
    if (this.currentName === name) {
      // still update flip flag
      if (this.current && this.current.cfg.flipAuto && ball) {
        this.current._flipped = (ball.vx < 0);
      }
      return;
    }
    const entry = this.animations[name];
    if (!entry) return;
    this.currentName = name;
    this.current = entry;
    this._acc = 0;
    this.currentFrame = 0;
    this.current._flipped = false;
    if (this.current.cfg.flipAuto && ball) this.current._flipped = (ball.vx < 0);
  }

  // dt should be the same dt passed to your physics update (≈1 at 60fps in your loop)
  update(dt, ball = null) {
    if (!this.current) return;
    const cfg = this.current.cfg;

    // auto flip from vx
    if (cfg.flipAuto && ball) this.current._flipped = (ball.vx < 0);

    if (cfg.type === 'sheet') {
      const advance = (cfg.fps || 12) * (dt || 1) / 60; // normalized
      this._acc += advance;
      const [start, end] = cfg.frameRange || [0, (cfg.totalFrames || 1) - 1];
      const span = Math.max(1, end - start + 1);
      const idx = Math.floor(this._acc * (cfg.fps || 12)) % span;
      this.currentFrame = start + idx;
    } else {
      // GIFs are browser-driven, nothing to step here
    }
  }

  draw(ball) {
    if (!this.current || !this.current.img) return;
    const cfg = this.current.cfg;
    const img = this.current.img;

    // defensive: skip if image not ready or broken
    if (!img.complete || !(img.naturalWidth > 0)) return;

    const stateScale = (typeof cfg.scale === 'number') ? cfg.scale : 1;
    const scale = this.globalScale * stateScale;

    if (cfg.type === 'sheet') {
      const frameIndex = this.currentFrame % (cfg.totalFrames || 1);
      const frameW = cfg.frameW;
      const frameH = cfg.frameH;
      if (!frameW || !frameH) return;
      const drawW = frameW * scale;
      const drawH = frameH * scale;
      const cx = Math.round(ball.x);
      const cy = Math.round(ball.y);

      this.ctx.save();
      const shouldFlip = cfg.flip || (cfg.flipAuto && this.current._flipped);
      if (shouldFlip) {
        this.ctx.translate(cx, cy);
        this.ctx.scale(-1, 1);
        this.ctx.translate(-cx, -cy);
      }
      const sx = frameIndex * frameW;
      const sy = 0;
      this.ctx.drawImage(img, sx, sy, frameW, frameH, cx - drawW / 2, cy - drawH / 2, drawW, drawH);
      this.ctx.restore();
    } else {
      // GIF or single image
      const drawW = img.naturalWidth * scale;
      const drawH = img.naturalHeight * scale;
      const cx = Math.round(ball.x);
      const cy = Math.round(ball.y);

      this.ctx.save();
      const shouldFlip = cfg.flip || (cfg.flipAuto && this.current._flipped);
      if (shouldFlip) {
        this.ctx.translate(cx, cy);
        this.ctx.scale(-1, 1);
        this.ctx.translate(-cx, -cy);
      }
      this.ctx.drawImage(img, cx - drawW / 2, cy - drawH / 2, drawW, drawH);
      this.ctx.restore();
    }
  }
}
