/* 彩色 8 指软键盘：左右手各 4 指 + 拇指空格，F/J 有小凸点。 */
(function () {
  const TP = window.TP;

  const FINGER_COLORS = {
    'left-pinky': '#ff9fb8',
    'left-ring': '#ffcf8a',
    'left-middle': '#c8ec9a',
    'left-index': '#9fd8ff',
    'right-index': '#b9a7ff',
    'right-middle': '#ff9fd8',
    'right-ring': '#ffc9a3',
    'right-pinky': '#9fe8d8',
    thumb: '#ffe08a'
  };

  const FINGER_LABELS = {
    'left-pinky': '左手小指',
    'left-ring': '左手无名指',
    'left-middle': '左手中指',
    'left-index': '左手食指',
    'right-index': '右手食指',
    'right-middle': '右手中指',
    'right-ring': '右手无名指',
    'right-pinky': '右手小指',
    thumb: '大拇指'
  };

  function fingerOf(key) {
    if (key === 'space') return 'thumb';
    if ('qaz'.includes(key)) return 'left-pinky';
    if ('wsx'.includes(key)) return 'left-ring';
    if ('edc'.includes(key)) return 'left-middle';
    if ('rfvtgb'.includes(key)) return 'left-index';
    if ('yhnujm'.includes(key)) return 'right-index';
    if ('ik'.includes(key)) return 'right-middle';
    if ('ol'.includes(key)) return 'right-ring';
    if (key === 'p') return 'right-pinky';
    return 'right-pinky';
  }

  function handOf(key) {
    const f = fingerOf(key);
    if (f === 'thumb') return 'both';
    return f.startsWith('left') ? 'left' : 'right';
  }

  class SoftKeyboard {
    constructor(canvas, onKey) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.onKey = onKey || (() => {});
      this.keys = [];
      this.pressedUntil = {};
      this.target = null;
      this.targetFinger = null;
      this.bossTarget = null;
      this.shiftSide = null;
      this.shiftLatch = 0;
      this.combo = 0;
      this.W = 0;
      this.H = 0;
      this.dpr = 1;
      this.resize();
      window.addEventListener('resize', () => this.resize());
      canvas.addEventListener('pointerdown', (e) => this.pointer(e));
      canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    }

    resize() {
      const dpr = Math.min(2.5, window.devicePixelRatio || 1);
      const w = this.canvas.clientWidth || 900;
      const h = this.canvas.clientHeight || 200;
      this.W = w;
      this.H = h;
      this.dpr = dpr;
      if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) {
        this.canvas.width = Math.round(w * dpr);
        this.canvas.height = Math.round(h * dpr);
      }
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.layout();
    }

    layout() {
      const W = this.W;
      const H = this.H;
      const m = Math.max(8, W * 0.012);
      const gap = Math.max(4, W * 0.006);
      const rowGap = gap;
      const keyH = Math.min(52, (H - rowGap * 3 - 6) / 4);
      const row1 = 'qwertyuiop'.split('');
      const row2 = 'asdfghjkl'.split('');
      const row3 = 'zxcvbnm'.split('');
      const usable = W - m * 2;
      const keyW = (usable - gap * 9) / 10;
      const shiftW = keyW * 1.55;
      const keys = [];

      row1.forEach((k, i) => keys.push(this.makeKey(k, k, m + i * (keyW + gap), 0, keyW, keyH)));
      const row2Start = m + (usable - (row2.length * keyW + (row2.length - 1) * gap)) / 2;
      row2.forEach((k, i) => keys.push(this.makeKey(k, k, row2Start + i * (keyW + gap), keyH + rowGap, keyW, keyH)));

      const y3 = 2 * (keyH + rowGap);
      keys.push(this.makeKey('shift', 'Shift', m, y3, shiftW, keyH, 'left-pinky', 'shift-left'));
      keys.push(this.makeKey('shift', 'Shift', W - m - shiftW, y3, shiftW, keyH, 'right-pinky', 'shift-right'));
      const lettersW = row3.length * keyW + (row3.length - 1) * gap;
      const row3Start = m + (usable - (shiftW * 2 + gap * 2 + lettersW)) / 2 + shiftW + gap;
      row3.forEach((k, i) => keys.push(this.makeKey(k, k, row3Start + i * (keyW + gap), y3, keyW, keyH)));

      const y4 = 3 * (keyH + rowGap);
      const spaceW = Math.min(usable * 0.52, keyW * 5.4);
      keys.push(this.makeKey('space', '空格', m + (usable - spaceW) / 2, y4, spaceW, keyH, 'thumb', 'space'));
      this.keys = keys;
    }

    makeKey(key, label, x, y, w, h, finger, id) {
      return {
        key,
        label,
        x,
        y,
        w,
        h,
        finger: finger || fingerOf(key),
        id: id || key,
        bump: key === 'f' || key === 'j'
      };
    }

    pointer(e) {
      const rect = this.canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const key = this.keys.find((k) => x >= k.x && x <= k.x + k.w && y >= k.y && y <= k.y + k.h);
      if (!key) return;
      e.preventDefault();
      if (key.key === 'shift') {
        this.shiftLatch = Date.now() + 4000;
        this.pressedUntil[key.id] = Date.now() + 180;
        return;
      }
      const shift = key.key !== 'space' && Date.now() < this.shiftLatch;
      this.pressedUntil[key.id] = Date.now() + 160;
      this.onKey(key.key, shift);
    }

    pressVisual(key) {
      this.pressedUntil[key] = Date.now() + 160;
    }

    update(scene, combo) {
      this.combo = combo || 0;
      if (this.bossTarget) return;
      const active = scene ? scene.activeBubbles() : [];
      if (!active.length) {
        this.target = null;
        this.targetFinger = null;
        return;
      }
      const b = active.reduce((a, c) => (a.y >= c.y ? a : c));
      const key = scene.expectedNow(b);
      this.target = key;
      this.targetFinger = fingerOf(key);
      if (b.data.shift) {
        this.shiftSide = handOf(key) === 'left' ? 'shift-right' : 'shift-left';
      } else {
        this.shiftSide = null;
      }
    }

    setBossTarget(key) {
      this.bossTarget = key || null;
      this.target = key || null;
      this.targetFinger = key ? fingerOf(key) : null;
      this.shiftSide = null;
    }

    draw(now) {
      this.resizeIfNeeded();
      const ctx = this.ctx;
      ctx.clearRect(0, 0, this.W, this.H);
      const comboBoost = Math.min(1, this.combo / 20);
      for (const k of this.keys) {
        this.drawKey(ctx, k, now, comboBoost);
      }
    }

    drawKey(ctx, k, now, comboBoost) {
      const fingerColor = FINGER_COLORS[k.finger] || '#ddd';
      const pressed = (this.pressedUntil[k.id] || 0) > now;
      const isTarget = this.target === k.key && (k.key !== 'shift' || this.shiftSide === null || k.id === this.shiftSide);
      const isShiftNeeded = k.key === 'shift' && this.shiftSide === k.id;
      const isSpaceTarget = k.key === 'space' && (this.target === 'space' || this.combo >= 5);
      const latched = k.key === 'shift' && Date.now() < this.shiftLatch;
      const target = isTarget || isShiftNeeded || isSpaceTarget || latched;
      const sameFinger = this.targetFinger && this.targetFinger === k.finger;
      const y = k.y + (pressed ? 2 : 0);

      ctx.save();
      if (target) {
        const pulse = 0.5 + Math.sin(now / 180) * 0.5;
        ctx.shadowColor = fingerColor;
        ctx.shadowBlur = 14 + pulse * 10;
      } else if (sameFinger) {
        ctx.shadowColor = fingerColor;
        ctx.shadowBlur = 6;
      }
      ctx.fillStyle = target ? mix(fingerColor, '#ffffff', 0.62) : 'rgba(255,255,255,0.82)';
      roundRect(ctx, k.x, y, k.w, k.h, Math.min(12, k.h * 0.3));
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.lineWidth = target ? 3 : 1.6;
      ctx.strokeStyle = target ? fingerColor : hexA(fingerColor, 0.55);
      ctx.stroke();

      // 底部手指色
      ctx.fillStyle = hexA(fingerColor, target ? 0.9 : 0.62);
      roundRect(ctx, k.x + 3, y + k.h - 6, k.w - 6, 3.5, 2);
      ctx.fill();

      if (k.bump) {
        ctx.fillStyle = hexA(fingerColor, 0.9);
        ctx.beginPath();
        ctx.arc(k.x + k.w / 2, y + k.h - 11, 2.4, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle = target ? '#4a3d52' : 'rgba(91,74,99,0.86)';
      const isShift = k.key === 'shift';
      const isSpace = k.key === 'space';
      const size = isSpace ? Math.min(13, k.h * 0.26) : isShift ? Math.min(12, k.h * 0.25) : Math.min(20, k.h * 0.42);
      ctx.font = (target ? '800 ' : '700 ') + size + 'px "PingFang SC", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const label = isSpace ? (this.combo >= 5 ? '空格 · 超级大招' : '空格') : isShift ? 'Shift' : k.label.toUpperCase();
      ctx.fillText(label, k.x + k.w / 2, y + k.h / 2 - 1);
      ctx.restore();
    }

    labelFor(key) {
      if (key === 'space') return '大拇指';
      return FINGER_LABELS[fingerOf(key)] || '小手';
    }

    resizeIfNeeded() {
      const w = this.canvas.clientWidth || 900;
      const h = this.canvas.clientHeight || 200;
      if (Math.abs(w - this.W) > 1 || Math.abs(h - this.H) > 1) this.resize();
    }
  }

  function roundRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function hexA(hex, a) {
    const h = hex.replace('#', '');
    const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }

  function mix(a, b, t) {
    const pa = parseInt(a.replace('#', ''), 16);
    const pb = parseInt(b.replace('#', ''), 16);
    const r = Math.round(((pa >> 16) & 255) * (1 - t) + ((pb >> 16) & 255) * t);
    const g = Math.round(((pa >> 8) & 255) * (1 - t) + ((pb >> 8) & 255) * t);
    const bl = Math.round((pa & 255) * (1 - t) + (pb & 255) * t);
    return 'rgb(' + r + ',' + g + ',' + bl + ')';
  }

  TP.SoftKeyboard = SoftKeyboard;
  TP.keyboardFinger = fingerOf;
  TP.keyboardFingerLabel = (key) => FINGER_LABELS[fingerOf(key)] || '小手';
})();
