(function (root) {
  'use strict';

  root.MineMath = root.MineMath || {};

  let audioCtx = null;
  let enabled = true;

  function ensureContext() {
    if (!enabled) return null;
    try {
      if (!audioCtx) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (Ctx) audioCtx = new Ctx();
      }
      if (audioCtx && audioCtx.state === 'suspended') {
        audioCtx.resume();
      }
      return audioCtx;
    } catch (err) {
      return null;
    }
  }

  function playTone(freq, duration, type, volume, delay) {
    const ctx = ensureContext();
    if (!ctx) return;
    const start = ctx.currentTime + (delay || 0);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type || 'square';
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(volume || 0.08, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + duration);
  }

  root.MineMath.Audio = {
    setEnabled(flag) {
      enabled = Boolean(flag);
    },
    click() {
      playTone(360, 0.04, 'square', 0.045, 0);
    },
    step() {
      playTone(160, 0.04, 'triangle', 0.03, 0);
    },
    mine() {
      playTone(220, 0.06, 'square', 0.07, 0);
      playTone(140, 0.07, 'sawtooth', 0.06, 0.04);
    },
    emerald() {
      playTone(587.3, 0.08, 'square', 0.08, 0);
      playTone(880, 0.14, 'square', 0.09, 0.07);
    },
    wrong() {
      playTone(180, 0.14, 'sawtooth', 0.09, 0);
      playTone(125, 0.22, 'sawtooth', 0.09, 0.12);
    },
    powerup() {
      [440, 554.4, 659.3, 880].forEach((f, i) => playTone(f, 0.1, 'square', 0.08, i * 0.07));
    },
    fanfare() {
      [523.2, 659.3, 784, 1046.5].forEach((f, i) => playTone(f, 0.15, 'square', 0.09, i * 0.1));
    }
  };
})(window);
