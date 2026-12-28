(function (global) {
  'use strict';

  const CONFIG = {
    // Logical canvas size (16:9). Scaled automatically to fit any viewport.
    width: 960,
    height: 540,
    floorY: 468,
    wallPadding: 14,

    // Round settings
    roundDuration: 60,
    bestScoreKey: 'basket_bounce_best_score_v1',

    // Physics
    gravity: 980,
    airDrag: 0.9985,
    subSteps: 4,
    maxLaunchSpeed: 1080,
    dragPower: 5.6,
    minDragDistance: 14,
    maxDragDistance: 190,

    // Ball
    ballRadius: 20,
    floorBounce: 0.78,
    floorFriction: 0.92,
    wallBounce: 0.74,
    rimBounce: 0.62,
    backboardBounce: 0.72,

    // Hoop
    hoopBaseX: 760,
    hoopBaseY: 252,
    rimHalfWidth: 36,
    rimThickness: 5,
    backboardOffsetX: 46,
    backboardWidth: 12,
    backboardHeight: 112,
    backboardTopOffset: 82,
    netDepth: 56,

    // Scoring
    basePoints: 2,
    swishBonus: 1,
    bankBonus: 1,
    bounceBonus: 2,

    // Trajectory preview
    previewDots: 24,
    previewStep: 0.032,

    // Timing
    scoredResetDelay: 0.72,
    maxFlightTime: 4.5,
    settleSpeedThreshold: 65,
    settleDelay: 0.55,
  };

  global.BasketBounce = global.BasketBounce || {};
  global.BasketBounce.CONFIG = CONFIG;
})(window);
