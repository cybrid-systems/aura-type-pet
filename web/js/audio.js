/* 零依赖 WebAudio：全部音效实时合成，不加载音频文件。 */
(function () {
  const TP = window.TP;

  class Sound {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.muted = !!TP.store.get('typepet.muted', false);
      this.lastCombo = 0;
    }

    ensure() {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
        return;
      }
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      this.ctx = new Ctx();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.42;
      this.master.connect(this.ctx.destination);
    }

    setMuted(muted) {
      this.muted = muted;
      TP.store.set('typepet.muted', muted);
      if (this.master) {
        this.master.gain.setTargetAtTime(muted ? 0 : 0.42, this.ctx.currentTime, 0.02);
      }
    }

    tone(freq, dur, type, volume, delay, bend) {
      if (!this.ctx || this.muted) return;
      const t0 = this.ctx.currentTime + (delay || 0);
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      if (bend) osc.frequency.exponentialRampToValueAtTime(Math.max(40, bend), t0 + dur);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(volume || 0.16, t0 + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(t0);
      osc.stop(t0 + dur + 0.03);
    }

    hit() {
      this.ensure();
      this.tone(880, 0.16, 'sine', 0.16, 0);
      this.tone(1320, 0.22, 'sine', 0.12, 0.06);
      this.tone(1760, 0.18, 'triangle', 0.05, 0.1);
    }

    miss() {
      this.ensure();
      this.tone(320, 0.16, 'sine', 0.1, 0, 220);
      this.tone(220, 0.2, 'triangle', 0.05, 0.03);
    }

    combo(count) {
      this.ensure();
      const base = [523, 587, 659, 784, 880];
      const n = Math.min(base.length, 2 + Math.floor((count || 1) % base.length));
      for (let i = 0; i < n; i++) {
        this.tone(base[i] * 2, 0.13, 'sine', 0.07, i * 0.055);
      }
    }

    rainbow() {
      this.ensure();
      const notes = [523, 659, 784, 1047, 1319];
      notes.forEach((n, i) => this.tone(n, 0.28, 'triangle', 0.08, i * 0.09));
    }

    boss() {
      this.ensure();
      [392, 523, 659, 784].forEach((n, i) => this.tone(n, 0.3, 'sine', 0.1, i * 0.11));
    }

    click() {
      this.ensure();
      this.tone(660, 0.08, 'sine', 0.06, 0);
    }

    unlock() {
      this.ensure();
      [659, 784, 988, 1319].forEach((n, i) => this.tone(n, 0.35, 'sine', 0.1, i * 0.1));
    }
  }

  TP.Sound = Sound;
})();
