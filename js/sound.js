(function (global) {
  'use strict';

  class SoundManager {
    constructor() {
      this.ctx = null;
      this.muted = false;
    }

    ensureContext() {
      if (this.muted) return null;
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    toggleMute() {
      this.muted = !this.muted;
      return this.muted;
    }

    playTone({ type = 'sine', freqStart = 220, freqEnd = 220, duration = 0.12, gain = 0.12, delay = 0 }) {
      const ctx = this.ensureContext();
      if (!ctx) return;

      const start = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const amp = ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(freqStart, start);
      if (freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), start + duration);
      }

      amp.gain.setValueAtTime(0.0001, start);
      amp.gain.linearRampToValueAtTime(gain, start + 0.008);
      amp.gain.exponentialRampToValueAtTime(0.0001, start + duration);

      osc.connect(amp);
      amp.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + duration + 0.02);
    }

    playLaunch() {
      this.playTone({
        type: 'triangle',
        freqStart: 150,
        freqEnd: 310,
        duration: 0.09,
        gain: 0.11,
      });
    }

    playBounce(intensity = 0.6) {
      const clamped = Math.max(0.15, Math.min(1, intensity));
      this.playTone({
        type: 'sine',
        freqStart: 125 + clamped * 45,
        freqEnd: 56,
        duration: 0.09 + clamped * 0.04,
        gain: 0.05 + clamped * 0.13,
      });
    }

    playRim(intensity = 0.5) {
      const clamped = Math.max(0.2, Math.min(1, intensity));
      this.playTone({
        type: 'triangle',
        freqStart: 420,
        freqEnd: 290,
        duration: 0.08,
        gain: 0.06 + clamped * 0.08,
      });
      this.playTone({
        type: 'square',
        freqStart: 980,
        freqEnd: 760,
        duration: 0.05,
        gain: 0.018 * clamped,
      });
    }

    playBackboard(intensity = 0.6) {
      const clamped = Math.max(0.2, Math.min(1, intensity));
      this.playTone({
        type: 'sine',
        freqStart: 180,
        freqEnd: 90,
        duration: 0.085,
        gain: 0.06 + clamped * 0.1,
      });
    }

    playScore(isSwish = false, streak = 1) {
      const boost = Math.min(streak - 1, 5) * 28;
      this.playTone({
        type: 'triangle',
        freqStart: 523 + boost,
        freqEnd: 659 + boost,
        duration: 0.14,
        gain: 0.11,
      });
      this.playTone({
        type: 'sine',
        freqStart: 784 + boost,
        freqEnd: 1046 + boost,
        duration: 0.22,
        gain: 0.11,
        delay: 0.07,
      });

      if (isSwish) {
        this.playNoiseBurst(0.16, 0.06);
      }
    }

    playNoiseBurst(duration = 0.14, volume = 0.05) {
      const ctx = this.ensureContext();
      if (!ctx) return;

      const sampleCount = Math.floor(ctx.sampleRate * duration);
      const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < sampleCount; i++) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / sampleCount);
      }

      const source = ctx.createBufferSource();
      source.buffer = buffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1800;
      filter.Q.value = 1.1;

      const gain = ctx.createGain();
      gain.gain.value = volume;

      source.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      source.start();
    }

    playBuzzer() {
      this.playTone({
        type: 'sawtooth',
        freqStart: 210,
        freqEnd: 195,
        duration: 0.45,
        gain: 0.09,
      });
      this.playTone({
        type: 'sawtooth',
        freqStart: 140,
        freqEnd: 128,
        duration: 0.45,
        gain: 0.07,
      });
    }
  }

  global.BasketBounce = global.BasketBounce || {};
  global.BasketBounce.SoundManager = SoundManager;
})(window);
