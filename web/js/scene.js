/* Canvas 2D 糖果风场景：云朵、彩虹泡泡、星星、爱心和三只宠物。 */
(function () {
  const TP = window.TP;

  function ell(ctx, x, y, rx, ry) {
    ctx.beginPath();
    ctx.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), 0, 0, Math.PI * 2);
  }

  class Scene {
    constructor(canvas, callbacks) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.cb = callbacks || {};
      this.dpr = 1;
      this.W = 0;
      this.H = 0;
      this.pet = 'dino';
      this.stage = 1;
      this.stickers = [];
      this.mood = 'idle';
      this.moodUntil = 0;
      this.bubbles = [];
      this.particles = [];
      this.clouds = [];
      this.wave = null;
      this.waveActive = false;
      this.speedMul = 1;
      this.speedTarget = 1;
      this.sizeMul = 1;
      this.sizeTarget = 1;
      this.lastRuleSpeed = null;
      this.stars = 0;
      this.shield = false;
      this.flashT = 0;
      this.carnivalUntil = 0;
      this.bottomInset = 220;
      this.onWaveDone = null;
      this.t = 0;
      for (let i = 0; i < 7; i++) {
        this.clouds.push({
          x: Math.random(),
          y: 0.08 + Math.random() * 0.38,
          s: 0.55 + Math.random() * 0.8,
          v: 0.002 + Math.random() * 0.004
        });
      }
      this.resize();
      window.addEventListener('resize', () => this.resize());
      this.last = performance.now();
    }

    resize() {
      const dpr = Math.min(2.5, window.devicePixelRatio || 1);
      const w = this.canvas.clientWidth || window.innerWidth;
      const h = this.canvas.clientHeight || window.innerHeight;
      this.W = w;
      this.H = h;
      this.dpr = dpr;
      const bw = Math.round(w * dpr);
      const bh = Math.round(h * dpr);
      if (this.canvas.width !== bw || this.canvas.height !== bh) {
        this.canvas.width = bw;
        this.canvas.height = bh;
      }
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    setPet(pet) { this.pet = pet || 'dino'; }
    setBottomInset(h) { this.bottomInset = Math.max(0, h || 0); }
    setStage(stage) { this.stage = Math.max(1, stage || 1); }
    setStickers(list) { this.stickers = Array.isArray(list) ? list : []; }
    setStars(n) { this.stars = n || 0; }
    setShield(on) { this.shield = !!on; }

    resetRound() {
      this.bubbles = [];
      this.particles = [];
      this.wave = null;
      this.waveActive = false;
      this.mood = 'idle';
      this.moodUntil = 0;
      this.speedMul = 1;
      this.speedTarget = 1;
      this.sizeMul = 1;
      this.sizeTarget = 1;
      this.shield = false;
    }

    startWave(plan) {
      this.wave = plan;
      this.waveActive = true;
      this.shield = false;
      const now = performance.now();
      let at = now + 260;
      this.bubbles = (plan.bubbles || []).map((b) => {
        at += Math.max(220, b.delay_ms || 800);
        return {
          data: b,
          seq: Array.isArray(b.sequence) && b.sequence.length ? b.sequence.slice() : [b.expected],
          progress: 0,
          spawnAt: at,
          x: TP.rand(0.12, 0.88),
          y: -0.2,
          resolved: false,
          wobble: 0,
          popT: 0,
          radius: 0,
          flash: 0,
          spawned: false
        };
      });
    }

    ruleUpdate(update) {
      if (!update) return;
      const speed = Number(update.speed);
      if (isFinite(speed)) {
        if (this.lastRuleSpeed === null) {
          this.speedTarget = TP.clamp(speed / 0.35, 0.55, 1.9);
        } else {
          const ratio = speed / Math.max(0.05, this.lastRuleSpeed);
          this.speedTarget = TP.clamp(this.speedTarget * ratio, 0.55, 1.9);
        }
        this.lastRuleSpeed = speed;
      }
      const size = Number(update.weak_key_size);
      if (isFinite(size)) this.sizeTarget = TP.clamp(size / 1.35, 0.85, 1.3);
    }

    carnival(now) {
      this.carnivalUntil = now + 5000;
      this.flashT = Math.max(this.flashT, 0.6);
    }

    celebrate(now) {
      this.mood = 'happy';
      this.moodUntil = now + 1800;
      this.flashT = 1;
      for (let i = 0; i < 26; i++) {
        this.particles.push({
          type: 'star',
          x: TP.rand(0.1, 0.9) * this.W,
          y: TP.rand(0.2, 0.6) * this.H,
          vx: TP.rand(-80, 80),
          vy: TP.rand(-120, -30),
          life: 0,
          ttl: TP.rand(0.9, 1.7),
          size: TP.rand(5, 11),
          color: '#ffcf5c'
        });
      }
    }

    sleepy() {
      this.mood = 'sleep';
      this.moodUntil = 0;
    }

    finishRound() {
      this.wave = null;
      this.waveActive = false;
      this.bubbles = [];
      this.shield = false;
    }

    activeBubbles() {
      return this.bubbles.filter((b) => !b.resolved && b.spawned);
    }

    expectedNow(b) {
      return b.seq[Math.min(b.progress, b.seq.length - 1)];
    }

    shiftOk(b, shift) {
      if (b.data.kind === 'space') return true;
      if (b.data.shift) return !!shift;
      return !shift;
    }

    key(key, shift) {
      if (!this.waveActive) return null;
      const active = this.activeBubbles();
      if (!active.length) return null;
      const matches = active.filter((b) => this.expectedNow(b) === key && this.shiftOk(b, shift));
      let target = null;
      if (matches.length) {
        target = matches.reduce((a, b) => (a.y >= b.y ? a : b));
      } else {
        target = active.reduce((a, b) => (a.y >= b.y ? a : b));
      }
      const expected = this.expectedNow(target);
      return {
        bubble: target,
        expected,
        pressed: key,
        shift: !!shift,
        hit: matches.length > 0
      };
    }

    applyKey(action, now) {
      const b = action && action.bubble;
      if (!b) return;
      if (!action.hit) {
        b.wobble = 1;
        if (this.cb.onMiss) this.cb.onMiss(b, action);
        return;
      }
      b.flash = 1;
      b.progress += 1;
      if (b.progress >= b.seq.length) {
        b.resolved = true;
        b.popT = now;
        this.mood = 'eat';
        this.moodUntil = now + 760;
        this.burst(b, now);
        if (this.cb.onHit) this.cb.onHit(b, action);
      } else {
        for (let i = 0; i < 4; i++) {
          this.particles.push({
            type: 'spark',
            x: b.x * this.W + TP.rand(-20, 20),
            y: b.y * this.H + TP.rand(-20, 20),
            vx: TP.rand(-40, 40),
            vy: TP.rand(-60, 10),
            life: 0,
            ttl: 0.5,
            size: TP.rand(2, 5),
            color: '#fff6b8'
          });
        }
        if (this.cb.onPartial) this.cb.onPartial(b, action);
      }
    }

    burst(b, now) {
      const px = b.x * this.W;
      const py = b.y * this.H;
      for (let i = 0; i < 5; i++) {
        this.particles.push({
          type: 'star',
          x: px + TP.rand(-14, 14),
          y: py + TP.rand(-14, 14),
          vx: TP.rand(-50, 50),
          vy: TP.rand(-90, -20),
          life: 0,
          ttl: 0.85,
          size: TP.rand(4, 8),
          color: '#ffcf5c',
          homing: true
        });
      }
      for (let i = 0; i < 3; i++) {
        this.particles.push({
          type: 'heart',
          x: px + TP.rand(-10, 10),
          y: py + TP.rand(-10, 10),
          vx: TP.rand(-26, 26),
          vy: TP.rand(-60, -20),
          life: 0,
          ttl: 0.9,
          size: TP.rand(6, 10),
          color: '#ff8fb8'
        });
      }
    }

    update(now) {
      this.resizeIfNeeded();
      const dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
      this.last = now;
      this.t += dt;
      const ease = 1 - Math.exp(-dt * 3.2);
      this.speedMul = TP.lerp(this.speedMul, this.speedTarget, ease);
      this.sizeMul = TP.lerp(this.sizeMul, this.sizeTarget, ease);
      this.flashT = Math.max(0, this.flashT - dt * 1.4);
      for (const c of this.clouds) {
        c.x += c.v * dt;
        if (c.x > 1.15) c.x = -0.15;
      }

      if (this.waveActive) {
        for (const b of this.bubbles) {
          if (b.resolved) continue;
          if (!b.spawned && now >= b.spawnAt) {
            b.spawned = true;
            b.x = TP.clamp(b.x, 0.12, 0.88);
          }
          if (!b.spawned) continue;
          const carnival = now < this.carnivalUntil ? 1.45 : 1;
          const fall = Math.max(1200, (b.data.fall_ms || 6000) / this.speedMul * carnival);
          const p = (now - b.spawnAt) / fall;
          b.y = -0.16 + p * 1.2;
          if (p >= 1.12) {
            b.resolved = true;
            b.escaped = true;
            this.makeCloud(b);
          }
          if (b.wobble > 0) b.wobble = Math.max(0, b.wobble - dt * 2.6);
          if (b.flash > 0) b.flash = Math.max(0, b.flash - dt * 4);
        }
        if (this.waveActive && this.bubbles.length && this.bubbles.every((b) => b.resolved)) {
          this.waveActive = false;
          const done = this.wave;
          this.wave = null;
          if (this.cb.onWaveDone) this.cb.onWaveDone(done);
        }
      }

      for (const p of this.particles) {
        p.life += dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.type === 'star' && p.homing) {
          const tx = this.W * 0.5;
          const ty = this.H - 120;
          p.vx += (tx - p.x) * dt * 1.8;
          p.vy += (ty - p.y) * dt * 1.8;
          p.vx *= 0.98;
          p.vy *= 0.98;
        } else {
          p.vy += (p.type === 'heart' ? -15 : 60) * dt;
        }
      }
      this.particles = this.particles.filter((p) => p.life < p.ttl);
      if (this.mood !== 'sleep' && this.moodUntil && now > this.moodUntil) {
        this.mood = 'idle';
        this.moodUntil = 0;
      }
    }

    resizeIfNeeded() {
      const w = this.canvas.clientWidth || window.innerWidth;
      const h = this.canvas.clientHeight || window.innerHeight;
      if (Math.abs(w - this.W) > 1 || Math.abs(h - this.H) > 1) this.resize();
    }

    makeCloud(b) {
      for (let i = 0; i < 3; i++) {
        this.particles.push({
          type: 'cloud',
          x: b.x * this.W + TP.rand(-10, 10),
          y: b.y * this.H,
          vx: TP.rand(-12, 12),
          vy: TP.rand(-34, -18),
          life: 0,
          ttl: 1.2,
          size: TP.rand(14, 22),
          color: 'rgba(255,255,255,0.9)'
        });
      }
    }

    draw(now) {
      const ctx = this.ctx;
      const W = this.W;
      const H = this.H;
      ctx.clearRect(0, 0, W, H);
      this.drawBackground(ctx, W, H);
      this.drawBubbles(ctx, W, H, now);
      this.drawParticles(ctx);
      this.drawPet(ctx, W, H, now);
      if (now < this.carnivalUntil) {
        const k = TP.clamp((this.carnivalUntil - now) / 5000, 0, 1);
        ctx.globalAlpha = 0.10 + k * 0.10;
        const bands = ['#ffd6e8', '#ffe9b8', '#d9f7d0', '#c8ecff', '#e3d8ff'];
        bands.forEach((col, i) => {
          ctx.fillStyle = col;
          ctx.fillRect(0, (i * H) / 5, W, H / 5);
        });
        ctx.globalAlpha = 1;
        ctx.fillStyle = 'rgba(255,255,255,0.7)';
        for (let i = 0; i < 10; i++) {
          const x = ((now / 14 + i * 137) % (W + 60)) - 30;
          const y = (Math.sin(i * 1.7 + now / 500) * 0.5 + 0.5) * H * 0.8;
          TP.drawStar(ctx, x, y, 6 + (i % 3) * 2, 5);
        }
      }
      if (this.flashT > 0) {
        ctx.fillStyle = 'rgba(255, 240, 170, ' + (this.flashT * 0.18) + ')';
        ctx.fillRect(0, 0, W, H);
      }
    }

    drawBackground(ctx, W, H) {
      const sky = ctx.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, 'rgba(255, 247, 251, 0.72)');
      sky.addColorStop(0.55, 'rgba(232, 249, 255, 0.55)');
      sky.addColorStop(1, 'rgba(255, 240, 214, 0.5)');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, W, H);

      // 太阳
      const sunX = W * 0.86;
      const sunY = H * 0.16;
      const sun = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, 86);
      sun.addColorStop(0, 'rgba(255, 230, 150, 0.95)');
      sun.addColorStop(1, 'rgba(255, 230, 150, 0)');
      ctx.fillStyle = sun;
      ctx.fillRect(sunX - 90, sunY - 90, 180, 180);

      // 云朵
      for (const c of this.clouds) {
        this.drawCloud(ctx, c.x * W, c.y * H, 70 * c.s);
      }

      // 彩虹弧
      ctx.lineWidth = 16;
      const colors = ['#ffd6e8', '#ffe9b8', '#d9f7d0', '#c8ecff', '#e3d8ff'];
      colors.forEach((col, i) => {
        ctx.strokeStyle = col;
        ctx.globalAlpha = 0.38;
        ctx.beginPath();
        ctx.arc(W * 0.2, H * 0.78, 260 - i * 16, Math.PI * 1.08, Math.PI * 1.92);
        ctx.stroke();
      });
      ctx.globalAlpha = 1;

      // 草地
      const hill = ctx.createLinearGradient(0, H * 0.78, 0, H);
      hill.addColorStop(0, '#d8f5cf');
      hill.addColorStop(1, '#b6e9b0');
      ctx.fillStyle = hill;
      ctx.beginPath();
      ctx.moveTo(0, H * 0.86);
      ctx.quadraticCurveTo(W * 0.25, H * 0.76, W * 0.5, H * 0.84);
      ctx.quadraticCurveTo(W * 0.78, H * 0.92, W, H * 0.8);
      ctx.lineTo(W, H);
      ctx.lineTo(0, H);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      for (let i = 0; i < 9; i++) {
        ell(ctx, ((i * 137) % 100) / 100 * W, H * (0.86 + (i % 3) * 0.03), 30, 8);
        ctx.fill();
      }
    }

    drawCloud(ctx, x, y, s) {
      ctx.fillStyle = 'rgba(255,255,255,0.86)';
      ell(ctx, x, y, 44 * s, 22 * s);
      ctx.fill();
      ell(ctx, x - 28 * s, y + 4 * s, 24 * s, 16 * s);
      ctx.fill();
      ell(ctx, x + 30 * s, y + 4 * s, 26 * s, 17 * s);
      ctx.fill();
      ell(ctx, x + 2 * s, y - 14 * s, 24 * s, 20 * s);
      ctx.fill();
    }

    drawBubbles(ctx, W, H, now) {
      const list = this.bubbles
        .filter((b) => b.spawned && (!b.resolved || now - b.popT < 260))
        .sort((a, b) => a.y - b.y);
      for (const b of list) {
        const r = 48 * (b.data.size || 1) * this.sizeMul;
        b.radius = r;
        const wob = b.wobble > 0 ? Math.sin(this.t * 34) * 10 * b.wobble : 0;
        const x = b.x * W + wob;
        const y = b.y * H;
        ctx.save();
        const popped = b.resolved && b.popT;
        if (popped) {
          const k = TP.clamp((now - b.popT) / 260, 0, 1);
          ctx.globalAlpha = 1 - k;
          ctx.translate(x, y);
          ctx.scale(1 + k * 0.7, 1 + k * 0.7);
        } else {
          ctx.translate(x, y);
        }
        this.drawBubble(ctx, b, r);
        ctx.restore();
      }
    }

    drawBubble(ctx, b, r) {
      const kind = b.data.kind || 'letter';
      const hue = kind === 'upper' ? 44 : kind === 'space' ? 52 : TP.letterColor(b.data.expected);
      if (kind === 'space') {
        const g = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r);
        g.addColorStop(0, '#fffbe0');
        g.addColorStop(0.55, '#ffe58f');
        g.addColorStop(1, '#ffc83d');
        ctx.fillStyle = g;
        ell(ctx, 0, 0, r, r);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.9)';
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.fillStyle = '#b47200';
        ctx.font = '700 ' + Math.round(r * 0.42) + 'px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('空格', 0, 0);
        ctx.font = '600 ' + Math.round(r * 0.2) + 'px system-ui, sans-serif';
        ctx.fillStyle = 'rgba(180,114,0,0.72)';
        ctx.fillText('超级大招', 0, r * 0.46);
        return;
      }
      const g = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r);
      if (kind === 'upper') {
        g.addColorStop(0, '#fffbe6');
        g.addColorStop(0.55, '#ffe27a');
        g.addColorStop(1, '#ffbf3f');
      } else {
        g.addColorStop(0, 'hsla(' + hue + ', 100%, 96%, 0.98)');
        g.addColorStop(0.55, 'hsla(' + hue + ', 92%, 84%, 0.92)');
        g.addColorStop(1, 'hsla(' + hue + ', 78%, 72%, 0.78)');
      }
      ctx.fillStyle = g;
      ell(ctx, 0, 0, r, r);
      ctx.fill();
      ctx.strokeStyle = kind === 'upper' ? 'rgba(255, 210, 90, 0.95)' : 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.strokeStyle = 'hsla(' + hue + ', 90%, 70%, 0.28)';
      ctx.lineWidth = 6;
      ell(ctx, 0, 0, r * 0.86, r * 0.86);
      ctx.stroke();
      // 高光
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ell(ctx, -r * 0.34, -r * 0.38, r * 0.22, r * 0.13);
      ctx.fill();

      const seq = b.seq;
      const current = Math.min(b.progress, seq.length - 1);
      const label = seq.map((ch, i) => (i === current ? ch.toUpperCase() : ch)).join(kind === 'double' ? '·' : '');
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = b.flash > 0 ? '#ffffff' : kind === 'upper' ? '#8b5b00' : 'rgba(80,60,90,0.9)';
      ctx.font = '800 ' + Math.round(r * (seq.length > 1 ? 0.62 : 0.78)) + 'px "PingFang SC", system-ui, sans-serif';
      ctx.fillText(label, 0, -r * 0.02);
      if (b.flash > 0) {
        ctx.globalAlpha = b.flash * 0.6;
        ctx.fillStyle = '#fff6b8';
        ell(ctx, 0, 0, r * 1.12, r * 1.12);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      if (kind === 'upper') {
        ctx.fillStyle = 'rgba(139,91,0,0.72)';
        ctx.font = '600 ' + Math.round(r * 0.2) + 'px system-ui, sans-serif';
        ctx.fillText('Shift', 0, r * 0.46);
      }
    }

    drawParticles(ctx) {
      for (const p of this.particles) {
        const a = 1 - p.life / p.ttl;
        ctx.globalAlpha = Math.max(0, a);
        if (p.type === 'star') {
          ctx.fillStyle = p.color;
          TP.drawStar(ctx, p.x, p.y, p.size, 5);
        } else if (p.type === 'heart') {
          this.drawHeart(ctx, p.x, p.y, p.size, p.color);
        } else if (p.type === 'spark') {
          ctx.fillStyle = p.color;
          ell(ctx, p.x, p.y, p.size, p.size);
          ctx.fill();
        } else {
          ctx.fillStyle = p.color;
          this.drawCloud(ctx, p.x, p.y, p.size / 44);
        }
      }
      ctx.globalAlpha = 1;
    }

    drawHeart(ctx, x, y, s, color) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(x, y + s * 0.75);
      ctx.bezierCurveTo(x - s * 1.3, y - s * 0.3, x - s * 0.5, y - s * 1.2, x, y - s * 0.45);
      ctx.bezierCurveTo(x + s * 0.5, y - s * 1.2, x + s * 1.3, y - s * 0.3, x, y + s * 0.75);
      ctx.fill();
    }

    drawPet(ctx, W, H, now) {
      const size = Math.min(H * 0.24, 210) * (0.92 + this.stage * 0.035);
      const x = W * 0.5;
      const y = H - Math.max(40, this.bottomInset);
      if (this.shield) {
        const r = size * 0.42;
        ctx.strokeStyle = 'rgba(143, 227, 196, 0.85)';
        ctx.lineWidth = 6;
        ctx.setLineDash([14, 12]);
        ctx.beginPath();
        ctx.arc(x, y - size * 0.42, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(143, 227, 196, 0.12)';
        ctx.beginPath();
        ctx.arc(x, y - size * 0.42, r, 0, Math.PI * 2);
        ctx.fill();
      }
      TP.drawPet(ctx, this.pet, x, y, size, this.mood, now / 1000, this.stage, this.stickers);
    }
  }

  TP.Scene = Scene;
})();
