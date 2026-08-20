// ballEntity.js
import { Ball } from './ballPhysics.js';
import { BallRenderer } from './ballRenderer.js';

export function createBall(ctx, providedRadius = null, slimeSrc = './slime.png', rSrc = './R1.png', lSrc = './L2.png') {
  const ballRenderer = new BallRenderer(ctx, providedRadius, slimeSrc, rSrc, lSrc);
  const ball = new Ball(ballRenderer);
  // ensure renderer radius used after image loads (but set now if available)
  if (ballRenderer.radius) ball.r = ballRenderer.radius;
  return { ball, ballRenderer };
}
