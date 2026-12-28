(function (global) {
  'use strict';

  const { CONFIG, SoundManager } = global.BasketBounce;

  class BasketBounceGame {
    constructor(canvas, ui) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.ui = ui;
      this.sound = new SoundManager();

      this.state = 'menu'; // 'menu' | 'playing' | 'paused' | 'gameover'
      this.score = 0;
      this.bestScore = this.loadBestScore();
      this.streak = 0;
      this.maxStreak = 0;
      this.shotsTaken = 0;
      this.shotsMade = 0;
      this.timeLeft = CONFIG.roundDuration;
      this.elapsed = 0;
      this.lastFrameTime = 0;
      this.rafId = null;

      this.shakeTimer = 0;
      this.shakeStrength = 0;

      // Aiming state (pointer coordinates in logical canvas space)
      this.aim = {
        active: false,
        startX: 0,
        startY: 0,
        currX: 0,
        currY: 0,
        launchVx: 0,
        launchVy: 0,
        valid: false,
      };

      // Hoop state
      this.hoop = {
        x: CONFIG.hoopBaseX,
        y: CONFIG.hoopBaseY,
        netSway: 0,
        netSwayVel: 0,
        rimGlow: 0,
      };

      // Ball state
      this.ball = this.createBall(200, 330);

      // Visual effects
      this.particles = [];
      this.callouts = [];
      this.buildings = this.generateSkyline();

      this.bindEvents();
      this.handleResize();
      this.syncHud();
      this.updateSoundButton();
      this.startLoop();
    }

    loadBestScore() {
      try {
        const raw = localStorage.getItem(CONFIG.bestScoreKey);
        const value = parseInt(raw, 10);
        return Number.isFinite(value) && value > 0 ? value : 0;
      } catch {
        return 0;
      }
    }

    saveBestScore(value) {
      try {
        localStorage.setItem(CONFIG.bestScoreKey, String(value));
      } catch {
        // Ignore storage errors (e.g., private browsing).
      }
    }

    generateSkyline() {
      const shapes = [];
      let x = -10;
      const heights = [125, 165, 105, 195, 140, 220, 130, 175, 115, 205, 150, 185, 120, 160, 135];
      const widths = [68, 54, 72, 62, 58, 70, 52, 66, 74, 60, 56, 68, 64, 76, 80];

      for (let i = 0; i < heights.length; i++) {
        const w = widths[i];
        const h = heights[i];
        const windows = [];
        const cols = Math.max(2, Math.floor((w - 16) / 14));
        const rows = Math.max(3, Math.floor((h - 24) / 18));
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            if ((i * 7 + r * 3 + c * 5) % 3 === 0) {
              windows.push({
                rx: 10 + c * 14,
                ry: 14 + r * 18,
              });
            }
          }
        }
        shapes.push({ x, w, h, windows });
        x += w - 4;
      }
      return shapes;
    }

    createBall(x, y) {
      return {
        x,
        y,
        prevX: x,
        prevY: y,
        vx: 0,
        vy: 0,
        radius: CONFIG.ballRadius,
        angle: 0,
        spin: 0,
        ready: true,
        launched: false,
        scored: false,
        hitRim: false,
        hitBackboard: false,
        floorBounces: 0,
        flightTime: 0,
        settleTimer: 0,
        resetTimer: 0,
        trail: [],
      };
    }

    resetBall(randomize = true) {
      let spawnX = 200;
      let spawnY = 330;

      if (randomize) {
        spawnX = 125 + Math.random() * 260;
        spawnY = 265 + Math.random() * 115;
      }

      this.ball = this.createBall(spawnX, spawnY);
      this.aim.active = false;
      this.aim.valid = false;
    }

    startGame() {
      this.sound.ensureContext();
      this.state = 'playing';
      this.score = 0;
      this.streak = 0;
      this.maxStreak = 0;
      this.shotsTaken = 0;
      this.shotsMade = 0;
      this.timeLeft = CONFIG.roundDuration;
      this.elapsed = 0;
      this.particles = [];
      this.callouts = [];
      this.hoop.x = CONFIG.hoopBaseX;
      this.hoop.y = CONFIG.hoopBaseY;
      this.hoop.netSway = 0;
      this.hoop.netSwayVel = 0;
      this.hoop.rimGlow = 0;
      this.resetBall(false);
      this.syncHud();
      this.hideAllOverlays();
    }

    togglePause() {
      if (this.state === 'playing') {
        this.state = 'paused';
        this.aim.active = false;
        this.aim.valid = false;
        this.ui.pauseOverlay.classList.remove('hidden');
      } else if (this.state === 'paused') {
        this.state = 'playing';
        this.lastFrameTime = performance.now();
        this.ui.pauseOverlay.classList.add('hidden');
      }
    }

    toggleSound() {
      this.sound.toggleMute();
      this.updateSoundButton();
    }

    updateSoundButton() {
      this.ui.soundBtn.textContent = this.sound.muted ? '🔇' : '🔊';
      this.ui.soundBtn.setAttribute('aria-label', this.sound.muted ? 'Unmute sound' : 'Mute sound');
    }

    endGame() {
      this.state = 'gameover';
      this.aim.active = false;
      this.aim.valid = false;
      this.sound.playBuzzer();

      const isNewBest = this.score > this.bestScore;
      if (isNewBest) {
        this.bestScore = this.score;
        this.saveBestScore(this.bestScore);
      }

      const accuracy = this.shotsTaken > 0 ? Math.round((this.shotsMade / this.shotsTaken) * 100) : 0;
      this.ui.resultBadge.textContent = isNewBest ? 'New Best Score!' : "Time's Up!";
      this.ui.finalScore.textContent = this.score;
      this.ui.finalBest.textContent = this.bestScore;
      this.ui.finalMade.textContent = `${this.shotsMade}/${this.shotsTaken}`;
      this.ui.finalAccuracy.textContent = `${accuracy}%`;
      this.ui.finalStreak.textContent = this.maxStreak;
      this.syncHud();
      this.ui.gameoverOverlay.classList.remove('hidden');
    }

    hideAllOverlays() {
      this.ui.startOverlay.classList.add('hidden');
      this.ui.pauseOverlay.classList.add('hidden');
      this.ui.gameoverOverlay.classList.add('hidden');
    }

    syncHud() {
      this.ui.score.textContent = this.score;
      this.ui.best.textContent = this.bestScore;
      this.ui.streak.textContent = this.streak;
      const displayTime = Math.max(0, Math.ceil(this.timeLeft));
      this.ui.timer.textContent = displayTime;
      this.ui.timerPill.classList.toggle('low', this.state === 'playing' && this.timeLeft <= 10);
    }

    handleResize() {
      const rect = this.canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.round(rect.width * dpr);
      const targetH = Math.round(rect.height * dpr);

      if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
        this.canvas.width = targetW;
        this.canvas.height = targetH;
      }
    }

    toLogicalCoords(clientX, clientY) {
      const rect = this.canvas.getBoundingClientRect();
      return {
        x: ((clientX - rect.left) / rect.width) * CONFIG.width,
        y: ((clientY - rect.top) / rect.height) * CONFIG.height,
      };
    }

    bindEvents() {
      const canvas = this.canvas;

      const onPointerDown = (e) => {
        if (this.state !== 'playing' || !this.ball.ready) return;
        e.preventDefault();
        this.sound.ensureContext();
        const pt = this.toLogicalCoords(e.clientX, e.clientY);
        this.aim.active = true;
        this.aim.startX = pt.x;
        this.aim.startY = pt.y;
        this.aim.currX = pt.x;
        this.aim.currY = pt.y;
        this.aim.valid = false;
        if (canvas.setPointerCapture) {
          canvas.setPointerCapture(e.pointerId);
        }
      };

      const onPointerMove = (e) => {
        if (!this.aim.active || this.state !== 'playing') return;
        e.preventDefault();
        const pt = this.toLogicalCoords(e.clientX, e.clientY);
        this.aim.currX = pt.x;
        this.aim.currY = pt.y;

        const dx = this.aim.startX - this.aim.currX;
        const dy = this.aim.startY - this.aim.currY;
        const dist = Math.hypot(dx, dy);

        if (dist < CONFIG.minDragDistance) {
          this.aim.valid = false;
          return;
        }

        const clampedDist = Math.min(dist, CONFIG.maxDragDistance);
        const speed = Math.min(CONFIG.maxLaunchSpeed, clampedDist * CONFIG.dragPower);
        this.aim.launchVx = (dx / dist) * speed;
        this.aim.launchVy = (dy / dist) * speed;
        this.aim.valid = true;
      };

      const onPointerUp = (e) => {
        if (!this.aim.active) return;
        if (canvas.releasePointerCapture) {
          try {
            canvas.releasePointerCapture(e.pointerId);
          } catch {
            // Pointer may already be released.
          }
        }
        if (this.state === 'playing' && this.ball.ready && this.aim.valid) {
          this.launchBall(this.aim.launchVx, this.aim.launchVy);
        }
        this.aim.active = false;
        this.aim.valid = false;
      };

      canvas.addEventListener('pointerdown', onPointerDown);
      canvas.addEventListener('pointermove', onPointerMove);
      canvas.addEventListener('pointerup', onPointerUp);
      canvas.addEventListener('pointercancel', onPointerUp);

      window.addEventListener('resize', () => this.handleResize());
    }

    launchBall(vx, vy) {
      this.ball.ready = false;
      this.ball.launched = true;
      this.ball.vx = vx;
      this.ball.vy = vy;
      this.ball.spin = (vx >= 0 ? -1 : 1) * Math.min(11, Math.hypot(vx, vy) * 0.011);
      this.ball.flightTime = 0;
      this.ball.settleTimer = 0;
      this.ball.resetTimer = 0;
      this.shotsTaken += 1;
      this.sound.playLaunch();
    }

    startLoop() {
      this.lastFrameTime = performance.now();
      const tick = (now) => {
        const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTime) / 1000));
        this.lastFrameTime = now;

        this.update(dt);
        this.render();
        this.rafId = requestAnimationFrame(tick);
      };
      this.rafId = requestAnimationFrame(tick);
    }

    update(dt) {
      this.elapsed += dt;

      if (this.shakeTimer > 0) {
        this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      }

      // Spring physics for net sway
      const netSpring = -95 * this.hoop.netSway - 9.5 * this.hoop.netSwayVel;
      this.hoop.netSwayVel += netSpring * dt;
      this.hoop.netSway += this.hoop.netSwayVel * dt;
      this.hoop.rimGlow = Math.max(0, this.hoop.rimGlow - dt * 2.4);

      this.updateParticles(dt);
      this.updateCallouts(dt);

      if (this.state !== 'playing') {
        // Gentle idle bob on the menu screen
        if (this.state === 'menu') {
          this.ball.y = 326 + Math.sin(this.elapsed * 2.6) * 8;
          this.ball.angle += dt * 0.65;
        }
        return;
      }

      // Countdown timer
      const prevSec = Math.ceil(this.timeLeft);
      this.timeLeft -= dt;
      if (this.timeLeft <= 0) {
        this.timeLeft = 0;
        this.endGame();
        return;
      }
      if (Math.ceil(this.timeLeft) !== prevSec) {
        this.syncHud();
      }

      // Dynamic hoop motion as score rises
      if (this.score >= 5) {
        const ampY = Math.min(62, (this.score - 4) * 5.5);
        this.hoop.y = CONFIG.hoopBaseY + Math.sin(this.elapsed * 1.15) * ampY;
      }
      if (this.score >= 12) {
        const ampX = Math.min(48, (this.score - 11) * 4.5);
        this.hoop.x = CONFIG.hoopBaseX + Math.sin(this.elapsed * 0.85) * ampX;
      }

      this.updateBall(dt);
    }

    getBackboardRect() {
      const x = this.hoop.x + CONFIG.backboardOffsetX;
      const y = this.hoop.y - CONFIG.backboardTopOffset;
      return {
        x,
        y,
        w: CONFIG.backboardWidth,
        h: CONFIG.backboardHeight,
      };
    }

    updateBall(dt) {
      const b = this.ball;

      if (b.ready) {
        b.y += Math.sin(this.elapsed * 4.2) * 0.08;
        return;
      }

      b.flightTime += dt;

      // Record motion trail
      b.trail.push({ x: b.x, y: b.y });
      if (b.trail.length > 14) {
        b.trail.shift();
      }

      const subDt = dt / CONFIG.subSteps;
      for (let i = 0; i < CONFIG.subSteps; i++) {
        b.prevX = b.x;
        b.prevY = b.y;

        b.vy += CONFIG.gravity * subDt;
        b.vx *= Math.pow(CONFIG.airDrag, subDt * 60);
        b.x += b.vx * subDt;
        b.y += b.vy * subDt;
        b.angle += b.spin * subDt;

        this.resolveBoundaryCollisions(b);
        this.resolveBackboardCollision(b);
        this.resolveRimCollisions(b);
        this.checkScore(b);
      }

      // Reset timer logic
      if (b.scored) {
        b.resetTimer += dt;
        if (b.resetTimer >= CONFIG.scoredResetDelay) {
          this.resetBall(true);
        }
        return;
      }

      const speed = Math.hypot(b.vx, b.vy);
      const nearFloor = b.y >= CONFIG.floorY - b.radius - 3;
      if (nearFloor && speed < CONFIG.settleSpeedThreshold) {
        b.settleTimer += dt;
      } else {
        b.settleTimer = 0;
      }

      const outOfBounds = b.x < -b.radius * 2 || b.x > CONFIG.width + b.radius * 2;
      if (b.settleTimer >= CONFIG.settleDelay || b.flightTime >= CONFIG.maxFlightTime || outOfBounds) {
        if (!b.scored && this.streak > 0) {
          this.streak = 0;
          this.syncHud();
        }
        this.resetBall(true);
      }
    }

    resolveBoundaryCollisions(b) {
      // Floor
      if (b.y + b.radius > CONFIG.floorY) {
        b.y = CONFIG.floorY - b.radius;
        if (b.vy > 0) {
          const impact = Math.abs(b.vy);
          b.vy = -b.vy * CONFIG.floorBounce;
          b.vx *= CONFIG.floorFriction;
          b.spin = b.vx / b.radius;

          if (impact > 95) {
            if (!b.scored) {
              b.floorBounces += 1;
            }
            const intensity = Math.min(1, impact / 650);
            this.sound.playBounce(intensity);
            this.spawnDust(b.x, CONFIG.floorY, 5 + Math.round(intensity * 5));
          } else {
            b.vy = 0;
          }
        }
      }

      // Left wall
      if (b.x - b.radius < CONFIG.wallPadding) {
        b.x = CONFIG.wallPadding + b.radius;
        if (b.vx < 0) {
          const intensity = Math.min(1, Math.abs(b.vx) / 600);
          b.vx = -b.vx * CONFIG.wallBounce;
          this.sound.playBounce(intensity * 0.7);
        }
      }

      // Right wall
      if (b.x + b.radius > CONFIG.width - CONFIG.wallPadding) {
        b.x = CONFIG.width - CONFIG.wallPadding - b.radius;
        if (b.vx > 0) {
          const intensity = Math.min(1, Math.abs(b.vx) / 600);
          b.vx = -b.vx * CONFIG.wallBounce;
          this.sound.playBounce(intensity * 0.7);
        }
      }
    }

    resolveBackboardCollision(b) {
      const rect = this.getBackboardRect();
      const closestX = Math.max(rect.x, Math.min(b.x, rect.x + rect.w));
      const closestY = Math.max(rect.y, Math.min(b.y, rect.y + rect.h));

      const dx = b.x - closestX;
      const dy = b.y - closestY;
      const distSq = dx * dx + dy * dy;

      if (distSq >= b.radius * b.radius) return;

      const dist = Math.sqrt(distSq);
      let nx = -1;
      let ny = 0;
      let overlap = b.radius;

      if (dist > 0.0001) {
        nx = dx / dist;
        ny = dy / dist;
        overlap = b.radius - dist;
      }

      b.x += nx * overlap;
      b.y += ny * overlap;

      const vn = b.vx * nx + b.vy * ny;
      if (vn < 0) {
        b.vx -= (1 + CONFIG.backboardBounce) * vn * nx;
        b.vy -= (1 + CONFIG.backboardBounce) * vn * ny;
        b.spin *= 0.7;

        const impact = Math.min(1, Math.abs(vn) / 550);
        if (impact > 0.12) {
          if (!b.scored) {
            b.hitBackboard = true;
          }
          this.sound.playBackboard(impact);
          this.spawnSparks(closestX, closestY, '#ffffff', 5);
        }
      }
    }

    resolveRimCollisions(b) {
      const pegs = [
        { x: this.hoop.x - CONFIG.rimHalfWidth, y: this.hoop.y },
        { x: this.hoop.x + CONFIG.rimHalfWidth, y: this.hoop.y },
      ];

      const minDist = b.radius + CONFIG.rimThickness;
      const minDistSq = minDist * minDist;

      for (const peg of pegs) {
        const dx = b.x - peg.x;
        const dy = b.y - peg.y;
        const distSq = dx * dx + dy * dy;

        if (distSq >= minDistSq || distSq === 0) continue;

        const dist = Math.sqrt(distSq);
        const nx = dx / dist;
        const ny = dy / dist;
        const overlap = minDist - dist;

        b.x += nx * overlap;
        b.y += ny * overlap;

        const vn = b.vx * nx + b.vy * ny;
        if (vn < 0) {
          b.vx -= (1 + CONFIG.rimBounce) * vn * nx;
          b.vy -= (1 + CONFIG.rimBounce) * vn * ny;
          b.spin += (nx * b.vy - ny * b.vx) * 0.008;

          const impact = Math.min(1, Math.abs(vn) / 520);
          if (impact > 0.1) {
            if (!b.scored) {
              b.hitRim = true;
            }
            this.hoop.netSwayVel += (b.vx >= 0 ? 1 : -1) * 0.9 * impact;
            this.sound.playRim(impact);
            this.spawnSparks(peg.x, peg.y, '#ff9f43', 5);
          }
        }
      }
    }

    checkScore(b) {
      if (b.scored || b.vy <= 0) return;

      const hoopY = this.hoop.y;
      if (b.prevY < hoopY && b.y >= hoopY) {
        const t = (hoopY - b.prevY) / (b.y - b.prevY);
        const crossX = b.prevX + (b.x - b.prevX) * t;
        const innerHalf = CONFIG.rimHalfWidth - b.radius * 0.22;

        if (Math.abs(crossX - this.hoop.x) <= innerHalf) {
          b.scored = true;
          b.vx *= 0.42;
          b.vy *= 0.68;
          this.handleScore(b);
        }
      }
    }

    handleScore(b) {
      this.shotsMade += 1;
      this.streak += 1;
      if (this.streak > this.maxStreak) {
        this.maxStreak = this.streak;
      }

      const isSwish = !b.hitRim;
      const isBank = b.hitBackboard;
      const isBounce = b.floorBounces >= 1;

      let points = CONFIG.basePoints;
      const tags = [];

      if (isSwish) {
        points += CONFIG.swishBonus;
        tags.push('SWISH');
      }
      if (isBank) {
        points += CONFIG.bankBonus;
        tags.push('BANK');
      }
      if (isBounce) {
        points += CONFIG.bounceBonus;
        tags.push('BOUNCE');
      }

      const multiplier = this.streak >= 3 ? Math.min(3, 1 + Math.floor(this.streak / 3)) : 1;
      const gained = points * multiplier;
      this.score += gained;

      if (this.score > this.bestScore) {
        this.bestScore = this.score;
        this.saveBestScore(this.bestScore);
      }

      this.hoop.rimGlow = 1;
      this.hoop.netSwayVel += (b.vx >= 0 ? 1 : -1) * 5.2 + 2.4;
      this.shakeTimer = 0.14;
      this.shakeStrength = isSwish ? 4.5 : 3;

      this.sound.playScore(isSwish, this.streak);
      this.spawnConfetti(this.hoop.x, this.hoop.y + 8, isSwish ? 28 : 18);

      let label = `+${gained}`;
      if (tags.length > 0) {
        label += ` ${tags[0]}!`;
      }
      if (multiplier > 1) {
        label += ` x${multiplier}`;
      }

      this.callouts.push({
        x: this.hoop.x,
        y: this.hoop.y - 38,
        vy: -58,
        text: label,
        color: isBounce ? '#38d9a9' : isSwish ? '#ffe066' : '#ff9f43',
        life: 1.15,
        maxLife: 1.15,
      });

      this.syncHud();
    }

    spawnDust(x, y, count) {
      for (let i = 0; i < count; i++) {
        this.particles.push({
          x: x + (Math.random() - 0.5) * 20,
          y: y - 2,
          vx: (Math.random() - 0.5) * 110,
          vy: -25 - Math.random() * 65,
          size: 2.5 + Math.random() * 3.5,
          color: 'rgba(255, 224, 185, 0.75)',
          life: 0.35 + Math.random() * 0.25,
          maxLife: 0.6,
          gravity: 160,
        });
      }
    }

    spawnSparks(x, y, color, count) {
      for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 70 + Math.random() * 140;
        this.particles.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 40,
          size: 2 + Math.random() * 2.5,
          color,
          life: 0.25 + Math.random() * 0.2,
          maxLife: 0.45,
          gravity: 340,
        });
      }
    }

    spawnConfetti(x, y, count) {
      const palette = ['#ff7a29', '#ffe066', '#38d9a9', '#ff6b81', '#ffffff'];
      for (let i = 0; i < count; i++) {
        const angle = -Math.PI + Math.random() * Math.PI * 2;
        const speed = 90 + Math.random() * 220;
        this.particles.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 120,
          size: 3.5 + Math.random() * 4,
          color: palette[i % palette.length],
          life: 0.75 + Math.random() * 0.45,
          maxLife: 1.2,
          gravity: 420,
        });
      }
    }

    updateParticles(dt) {
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.life -= dt;
        if (p.life <= 0) {
          this.particles.splice(i, 1);
          continue;
        }
        p.vy += p.gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }
    }

    updateCallouts(dt) {
      for (let i = this.callouts.length - 1; i >= 0; i--) {
        const c = this.callouts[i];
        c.life -= dt;
        if (c.life <= 0) {
          this.callouts.splice(i, 1);
          continue;
        }
        c.y += c.vy * dt;
        c.vy *= 0.96;
      }
    }

    render() {
      const ctx = this.ctx;
      const scaleX = this.canvas.width / CONFIG.width;
      const scaleY = this.canvas.height / CONFIG.height;

      ctx.save();
      ctx.scale(scaleX, scaleY);

      if (this.shakeTimer > 0) {
        const mag = this.shakeStrength * (this.shakeTimer / 0.14);
        ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 2);
      }

      this.drawBackground(ctx);
      this.drawCourt(ctx);
      this.drawHoopSupport(ctx);
      this.drawTrajectory(ctx);
      this.drawBallShadow(ctx);
      this.drawBackRim(ctx);
      this.drawBall(ctx);
      this.drawFrontRimAndNet(ctx);
      this.drawParticles(ctx);
      this.drawCallouts(ctx);

      ctx.restore();
    }

    drawBackground(ctx) {
      // Sunset sky gradient
      const sky = ctx.createLinearGradient(0, 0, 0, CONFIG.floorY);
      sky.addColorStop(0, '#1e1938');
      sky.addColorStop(0.45, '#592e54');
      sky.addColorStop(0.78, '#c95c48');
      sky.addColorStop(1, '#f4a261');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, CONFIG.width, CONFIG.floorY);

      // Sun glow
      const sunX = 270;
      const sunY = 230;
      const sunGlow = ctx.createRadialGradient(sunX, sunY, 18, sunX, sunY, 210);
      sunGlow.addColorStop(0, 'rgba(255, 240, 195, 0.95)');
      sunGlow.addColorStop(0.28, 'rgba(255, 196, 120, 0.45)');
      sunGlow.addColorStop(1, 'rgba(255, 150, 90, 0)');
      ctx.fillStyle = sunGlow;
      ctx.beginPath();
      ctx.arc(sunX, sunY, 210, 0, Math.PI * 2);
      ctx.fill();

      // Subtle stars near zenith
      ctx.fillStyle = 'rgba(255, 248, 232, 0.6)';
      const starCoords = [
        [80, 48], [160, 82], [295, 36], [420, 62], [510, 32],
        [625, 74], [740, 40], [860, 68], [910, 110], [115, 130],
      ];
      for (const [sx, sy] of starCoords) {
        const twinkle = 1.2 + Math.sin(this.elapsed * 2 + sx) * 0.5;
        ctx.beginPath();
        ctx.arc(sx, sy, twinkle, 0, Math.PI * 2);
        ctx.fill();
      }

      // City skyline silhouette
      for (const b of this.buildings) {
        const top = CONFIG.floorY - 72 - b.h * 0.62;
        ctx.fillStyle = 'rgba(28, 21, 44, 0.62)';
        ctx.fillRect(b.x, top, b.w, CONFIG.floorY - top);

        ctx.fillStyle = 'rgba(255, 214, 153, 0.25)';
        for (const win of b.windows) {
          const wy = top + win.ry;
          if (wy < CONFIG.floorY - 40) {
            ctx.fillRect(b.x + win.rx, wy, 6, 9);
          }
        }
      }

      // Distant rooftop fence line
      ctx.fillStyle = 'rgba(22, 16, 36, 0.45)';
      ctx.fillRect(0, CONFIG.floorY - 38, CONFIG.width, 38);
      ctx.strokeStyle = 'rgba(255, 224, 190, 0.16)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, CONFIG.floorY - 38);
      ctx.lineTo(CONFIG.width, CONFIG.floorY - 38);
      ctx.stroke();
    }

    drawCourt(ctx) {
      // Main court floor
      const floorGrad = ctx.createLinearGradient(0, CONFIG.floorY, 0, CONFIG.height);
      floorGrad.addColorStop(0, '#c2713e');
      floorGrad.addColorStop(0.18, '#a75a2f');
      floorGrad.addColorStop(1, '#6b341b');
      ctx.fillStyle = floorGrad;
      ctx.fillRect(0, CONFIG.floorY, CONFIG.width, CONFIG.height - CONFIG.floorY);

      // Court horizon trim
      ctx.fillStyle = '#ffe5c4';
      ctx.globalAlpha = 0.72;
      ctx.fillRect(0, CONFIG.floorY, CONFIG.width, 4);
      ctx.globalAlpha = 1;

      // Subtle wooden/plank lines
      ctx.strokeStyle = 'rgba(55, 24, 10, 0.25)';
      ctx.lineWidth = 1.5;
      for (let x = 0; x <= CONFIG.width; x += 64) {
        ctx.beginPath();
        ctx.moveTo(x, CONFIG.floorY + 4);
        ctx.lineTo(x + (x - CONFIG.width / 2) * 0.22, CONFIG.height);
        ctx.stroke();
      }

      // Painted key accent
      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.beginPath();
      ctx.moveTo(590, CONFIG.floorY + 4);
      ctx.lineTo(905, CONFIG.floorY + 4);
      ctx.lineTo(940, CONFIG.height);
      ctx.lineTo(540, CONFIG.height);
      ctx.closePath();
      ctx.fill();
    }

    drawHoopSupport(ctx) {
      const rect = this.getBackboardRect();
      const poleX = rect.x + rect.w + 26;

      // Vertical support pole
      const poleGrad = ctx.createLinearGradient(poleX - 8, 0, poleX + 8, 0);
      poleGrad.addColorStop(0, '#3a344c');
      poleGrad.addColorStop(0.5, '#68607e');
      poleGrad.addColorStop(1, '#262133');
      ctx.fillStyle = poleGrad;
      ctx.fillRect(poleX - 8, this.hoop.y - 36, 16, CONFIG.floorY - (this.hoop.y - 36));

      // Horizontal arm connecting pole to backboard
      ctx.fillStyle = '#47405d';
      ctx.fillRect(rect.x + rect.w - 1, this.hoop.y - 12, poleX - (rect.x + rect.w) + 2, 16);

      // Base pad on floor
      ctx.fillStyle = '#2d273c';
      ctx.fillRect(poleX - 18, CONFIG.floorY - 12, 36, 12);

      // Backboard shadow/edge
      ctx.fillStyle = '#1f192b';
      ctx.fillRect(rect.x - 2, rect.y - 2, rect.w + 4, rect.h + 4);

      // Backboard face
      const bbGrad = ctx.createLinearGradient(rect.x, rect.y, rect.x + rect.w, rect.y);
      bbGrad.addColorStop(0, '#ffffff');
      bbGrad.addColorStop(1, '#dcd7e6');
      ctx.fillStyle = bbGrad;
      ctx.fillRect(rect.x, rect.y, rect.w, rect.h);

      // Orange target square indicator
      ctx.fillStyle = '#ff6b2b';
      ctx.fillRect(rect.x, this.hoop.y - 30, 4, 34);
    }

    drawBackRim(ctx) {
      const leftX = this.hoop.x - CONFIG.rimHalfWidth;
      const rightX = this.hoop.x + CONFIG.rimHalfWidth;
      const y = this.hoop.y;

      // Connector bracket from rim to backboard
      ctx.fillStyle = '#d9480f';
      ctx.fillRect(rightX, y - 4, CONFIG.backboardOffsetX - CONFIG.rimHalfWidth + 2, 8);

      // Back rim ellipse arc
      ctx.save();
      ctx.strokeStyle = this.hoop.rimGlow > 0 ? '#ffe066' : '#d9480f';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.ellipse(this.hoop.x, y, CONFIG.rimHalfWidth, 8, 0, Math.PI, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    drawFrontRimAndNet(ctx) {
      const hx = this.hoop.x;
      const hy = this.hoop.y;
      const r = CONFIG.rimHalfWidth;
      const depth = CONFIG.netDepth;
      const sway = this.hoop.netSway * 10;

      // Net mesh
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 250, 245, 0.86)';
      ctx.lineWidth = 2;
      const strands = 6;

      const topPoints = [];
      const bottomPoints = [];
      for (let i = 0; i <= strands; i++) {
        const t = i / strands;
        topPoints.push({
          x: hx - r + t * r * 2,
          y: hy + 2,
        });
        bottomPoints.push({
          x: hx - r * 0.54 + t * (r * 1.08) + sway,
          y: hy + depth + Math.abs(sway) * 0.12,
        });
      }

      // Criss-cross lines
      for (let i = 0; i < strands; i++) {
        ctx.beginPath();
        ctx.moveTo(topPoints[i].x, topPoints[i].y);
        ctx.lineTo(bottomPoints[i + 1].x, bottomPoints[i + 1].y);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(topPoints[i + 1].x, topPoints[i + 1].y);
        ctx.lineTo(bottomPoints[i].x, bottomPoints[i].y);
        ctx.stroke();
      }

      // Outer edge lines
      ctx.beginPath();
      ctx.moveTo(topPoints[0].x, topPoints[0].y);
      ctx.lineTo(bottomPoints[0].x, bottomPoints[0].y);
      ctx.moveTo(topPoints[strands].x, topPoints[strands].y);
      ctx.lineTo(bottomPoints[strands].x, bottomPoints[strands].y);
      ctx.stroke();
      ctx.restore();

      // Front rim ellipse arc (drawn over the ball)
      ctx.save();
      if (this.hoop.rimGlow > 0) {
        ctx.shadowColor = '#ffe066';
        ctx.shadowBlur = 18 * this.hoop.rimGlow;
      }
      ctx.strokeStyle = this.hoop.rimGlow > 0 ? '#ffd43b' : '#ff6b2b';
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.ellipse(hx, hy, r, 8, 0, 0, Math.PI);
      ctx.stroke();
      ctx.restore();

      // Highlight rivets at left/right rim points
      ctx.fillStyle = '#fff0df';
      ctx.beginPath();
      ctx.arc(hx - r, hy, 2.5, 0, Math.PI * 2);
      ctx.arc(hx + r, hy, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    drawTrajectory(ctx) {
      if (this.state !== 'playing' || !this.ball.ready) return;

      // Subtle pulsing ring to signal the ball is ready to drag & shoot
      if (!this.aim.active) {
        const pulse = 1 + Math.sin(this.elapsed * 4.5) * 0.14;
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 224, 150, 0.45)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(this.ball.x, this.ball.y, (this.ball.radius + 9) * pulse, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
        return;
      }

      if (!this.aim.valid) return;

      // Simulated trajectory preview (includes floor bounce!)
      let px = this.ball.x;
      let py = this.ball.y;
      let vx = this.aim.launchVx;
      let vy = this.aim.launchVy;
      const step = CONFIG.previewStep;

      ctx.save();
      for (let i = 1; i <= CONFIG.previewDots; i++) {
        vy += CONFIG.gravity * step;
        vx *= Math.pow(CONFIG.airDrag, step * 60);
        px += vx * step;
        py += vy * step;

        if (py + this.ball.radius > CONFIG.floorY) {
          py = CONFIG.floorY - this.ball.radius;
          vy = -vy * CONFIG.floorBounce;
          vx *= CONFIG.floorFriction;
        }
        if (px - this.ball.radius < CONFIG.wallPadding) {
          px = CONFIG.wallPadding + this.ball.radius;
          vx = -vx * CONFIG.wallBounce;
        }
        if (px + this.ball.radius > CONFIG.width - CONFIG.wallPadding) {
          px = CONFIG.width - CONFIG.wallPadding - this.ball.radius;
          vx = -vx * CONFIG.wallBounce;
        }

        const alpha = (1 - i / (CONFIG.previewDots + 2)) * 0.85;
        const dotR = 3.2 + (1 - i / CONFIG.previewDots) * 2.2;
        ctx.fillStyle = `rgba(255, 240, 200, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(px, py, dotR, 0, Math.PI * 2);
        ctx.fill();
      }

      // Draw soft slingshot drag indicator around pointer start
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.moveTo(this.aim.startX, this.aim.startY);
      ctx.lineTo(this.aim.currX, this.aim.currY);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = 'rgba(255, 176, 103, 0.75)';
      ctx.beginPath();
      ctx.arc(this.aim.startX, this.aim.startY, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    drawBallShadow(ctx) {
      const heightAboveFloor = Math.max(0, CONFIG.floorY - (this.ball.y + this.ball.radius));
      const factor = Math.max(0.25, 1 - heightAboveFloor / 420);
      const rx = this.ball.radius * (0.8 + factor * 0.45);
      const ry = 5.5 * factor + 2;

      ctx.save();
      ctx.fillStyle = `rgba(28, 12, 6, ${(0.38 * factor).toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(this.ball.x, CONFIG.floorY + 3, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    drawBall(ctx) {
      const b = this.ball;

      // Subtle motion trail while in flight
      if (!b.ready && b.trail.length > 2) {
        ctx.save();
        for (let i = 0; i < b.trail.length; i++) {
          const t = b.trail[i];
          const ratio = (i + 1) / b.trail.length;
          ctx.fillStyle = `rgba(255, 145, 55, ${(ratio * 0.2).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(t.x, t.y, b.radius * (0.35 + ratio * 0.55), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.angle);

      // Base leather gradient
      const grad = ctx.createRadialGradient(-b.radius * 0.32, -b.radius * 0.32, b.radius * 0.15, 0, 0, b.radius);
      grad.addColorStop(0, '#ffac52');
      grad.addColorStop(0.55, '#f06d1b');
      grad.addColorStop(1, '#a93b0a');

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, b.radius, 0, Math.PI * 2);
      ctx.fill();

      // Clip seams inside sphere
      ctx.beginPath();
      ctx.arc(0, 0, b.radius - 1, 0, Math.PI * 2);
      ctx.clip();

      ctx.strokeStyle = 'rgba(42, 18, 8, 0.78)';
      ctx.lineWidth = 2.1;

      // Center cross seams
      ctx.beginPath();
      ctx.moveTo(-b.radius, 0);
      ctx.lineTo(b.radius, 0);
      ctx.moveTo(0, -b.radius);
      ctx.lineTo(0, b.radius);
      ctx.stroke();

      // Curved side seams
      ctx.beginPath();
      ctx.arc(-b.radius * 0.92, 0, b.radius * 0.78, -Math.PI * 0.45, Math.PI * 0.45);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(b.radius * 0.92, 0, b.radius * 0.78, Math.PI * 0.55, Math.PI * 1.45);
      ctx.stroke();

      ctx.restore();

      // Subtle rim light outline
      ctx.strokeStyle = 'rgba(40, 16, 6, 0.55)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
      ctx.stroke();
    }

    drawParticles(ctx) {
      ctx.save();
      for (const p of this.particles) {
        const alpha = Math.max(0, p.life / p.maxLife);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    drawCallouts(ctx) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '800 22px "Segoe UI", system-ui, sans-serif';

      for (const c of this.callouts) {
        const alpha = Math.max(0, c.life / c.maxLife);
        ctx.globalAlpha = alpha;
        ctx.lineWidth = 5;
        ctx.strokeStyle = 'rgba(18, 12, 28, 0.8)';
        ctx.strokeText(c.text, c.x, c.y);
        ctx.fillStyle = c.color;
        ctx.fillText(c.text, c.x, c.y);
      }
      ctx.restore();
    }
  }

  global.BasketBounce = global.BasketBounce || {};
  global.BasketBounce.BasketBounceGame = BasketBounceGame;
})(window);
