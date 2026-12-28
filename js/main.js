(function () {
  'use strict';

  const { BasketBounceGame } = window.BasketBounce;

  const canvas = document.getElementById('game-canvas');
  const ui = {
    score: document.getElementById('score'),
    best: document.getElementById('best'),
    streak: document.getElementById('streak'),
    timer: document.getElementById('timer'),
    timerPill: document.getElementById('timer-pill'),

    soundBtn: document.getElementById('sound-btn'),
    pauseBtn: document.getElementById('pause-btn'),
    restartBtn: document.getElementById('restart-btn'),

    startOverlay: document.getElementById('start-overlay'),
    pauseOverlay: document.getElementById('pause-overlay'),
    gameoverOverlay: document.getElementById('gameover-overlay'),

    playBtn: document.getElementById('play-btn'),
    resumeBtn: document.getElementById('resume-btn'),
    pauseRestartBtn: document.getElementById('pause-restart-btn'),
    playAgainBtn: document.getElementById('play-again-btn'),

    resultBadge: document.getElementById('result-badge'),
    finalScore: document.getElementById('final-score'),
    finalBest: document.getElementById('final-best'),
    finalMade: document.getElementById('final-made'),
    finalAccuracy: document.getElementById('final-accuracy'),
    finalStreak: document.getElementById('final-streak'),
  };

  const game = new BasketBounceGame(canvas, ui);

  ui.playBtn.addEventListener('click', () => game.startGame());
  ui.playAgainBtn.addEventListener('click', () => game.startGame());
  ui.resumeBtn.addEventListener('click', () => game.togglePause());
  ui.pauseRestartBtn.addEventListener('click', () => game.startGame());
  ui.pauseBtn.addEventListener('click', () => game.togglePause());
  ui.restartBtn.addEventListener('click', () => game.startGame());
  ui.soundBtn.addEventListener('click', () => game.toggleSound());

  window.addEventListener('keydown', (e) => {
    const key = e.key.toLowerCase();

    if (key === 'p') {
      game.togglePause();
    } else if (key === 'r' && game.state !== 'menu') {
      game.startGame();
    } else if (key === 'm') {
      game.toggleSound();
    } else if ((key === ' ' || key === 'enter') && (game.state === 'menu' || game.state === 'gameover')) {
      e.preventDefault();
      game.startGame();
    }
  });
})();
