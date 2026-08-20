/*
  ballActions.js
  Handles the ball’s behavior & physics.
  Renderer is in ball.js — this file controls its state.
*/

export class Ball {
    constructor(renderer) {
        this.r = renderer.radius;
        this.renderer = renderer;

        // Position & velocity
        this.x = 150;
        this.y = 300;
        this.vx = 0;
        this.vy = 0;

        // States
        this.bounceEnergy = 16;      // Starting bounce height
        this.onPlatform = false;
        this.isFrozen = false;
        this.canEscape = false;
        this.rolling = false;

        // Constants
        this.gravity = 0.55;
        this.bounceDecay = 0.82;
        this.jumpForce = 18;
    }

    update(delta) {
        if (this.isFrozen) return; // complete stop

        // Gravity
        this.vy += this.gravity;

        // Position update
        this.x += this.vx;
        this.y += this.vy;

        // Natural rolling friction
        if (this.rolling) {
            this.vx *= 0.97;
            if (Math.abs(this.vx) < 0.05) {
                this.vx = 0;
                this.rolling = false;
            }
        }
    }

    naturalBounce() {
        this.vy = -this.bounceEnergy;
        this.bounceEnergy *= this.bounceDecay;

        this.renderer.squash(0.25);
        setTimeout(() => this.renderer.resetSquash(), 80);
    }

    applyDribble() {
        this.bounceEnergy += 0.35;
        this.renderer.setGlow(1);
        setTimeout(() => this.renderer.setGlow(0), 120);

        this.renderer.squash(0.35);
        setTimeout(() => this.renderer.resetSquash(), 90);
    }

    jump() {
        this.vy = -this.jumpForce;
        this.renderer.stretch(0.3);
        setTimeout(() => this.renderer.resetSquash(), 90);
    }

    freeze() {
        this.isFrozen = true;
        this.canEscape = true;
        this.vx = 0;
        this.vy = 0;

        this.renderer.setGlow(0);
        this.renderer.squash(0); // no animation = deadlocked
    }

    escapeJump() {
        if (!this.canEscape) return;

        this.isFrozen = false;
        this.canEscape = false;
        this.jump();
    }

    fallFast() {
        this.vy += 4; // faster drop
    }
}
