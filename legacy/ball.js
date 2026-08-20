/*
  ball.js
  Handles the visual rendering of the ball on canvas.
  NOT physics. NOT movement logic.
  Only drawing and visual effects.
*/

export class BallRenderer {
    constructor(ctx, radius = 26) {
        this.ctx = ctx;
        this.radius = radius;

        // Visual states controlled by ballActions.js
        this.squashX = 1;
        this.squashY = 1;
        this.rotation = 0;
        this.glow = 0;   // For dribble effect
    }

    draw(x, y) {
        const ctx = this.ctx;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(this.rotation);

        // Apply squash/stretch
        ctx.scale(this.squashX, this.squashY);

        // Cartoon glow (dribble)
        if (this.glow > 0) {
            ctx.shadowColor = `rgba(255, 180, 70, ${this.glow})`;
            ctx.shadowBlur = 25 * this.glow;
        } else {
            ctx.shadowBlur = 0;
        }

        // Draw ball (HD cartoon style)
        const r = this.radius;
        const grad = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r);
        grad.addColorStop(0, "#ffdd66");
        grad.addColorStop(0.5, "#ff8844");
        grad.addColorStop(1, "#ee5533");

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();

        // Minimal cartoon highlight
        ctx.fillStyle = "rgba(255,255,255,0.3)";
        ctx.beginPath();
        ctx.ellipse(-r * 0.25, -r * 0.35, r * 0.4, r * 0.25, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
    }
	
	drawShadow(x, y, canvasHeight) {
    const ctx = this.ctx;
    const r = this.radius;

    // Distance from bottom of screen
    const distToGround = canvasHeight - y;

    // Shadow scaling rules
    const maxShadowScale = 1.0;  // shadow when ball touches ground
    const minShadowScale = 0.2;  // shadow when ball is high up

    // Normalize distance -> 0 to 1
    let t = distToGround / canvasHeight;
    t = Math.min(1, Math.max(0, t));

    // Shadow size shrinks with height
    const scale = minShadowScale + (maxShadowScale - minShadowScale) * (1 - t);

    // Shadow opacity increases as ball gets close
    const opacity = 0.12 + 0.35 * (1 - t);

    // Shadow width/height
    const shadowW = r * 2.2 * scale;
    const shadowH = r * 0.55 * scale;

    ctx.save();
    ctx.globalAlpha = opacity;
    ctx.filter = "blur(6px)";
    ctx.fillStyle = "rgba(0,0,0,1)";
    ctx.beginPath();
    ctx.ellipse(x, canvasHeight - 4, shadowW, shadowH, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
}


    // ==== VISUAL STATE CONTROLS ====

    squash(amount = 0.2) {
        this.squashX = 1 + amount;
        this.squashY = 1 - amount;
    }

    stretch(amount = 0.2) {
        this.squashX = 1 - amount;
        this.squashY = 1 + amount;
    }

    resetSquash() {
        this.squashX = 1;
        this.squashY = 1;
    }

    setGlow(val) {
        this.glow = Math.min(1, Math.max(0, val));
    }

    rotateBy(v) {
        this.rotation += v;
    }
}
