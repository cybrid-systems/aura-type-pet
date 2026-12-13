/* 三只手绘宠物：小恐龙、小猫头鹰、小水獭。全部用 Canvas 2D 画出来。 */
(function () {
  const TP = window.TP;

  function ell(ctx, x, y, rx, ry) {
    ctx.beginPath();
    ctx.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), 0, 0, Math.PI * 2);
  }

  function eye(ctx, x, y, r, blink) {
    if (blink) {
      ctx.strokeStyle = '#4a3d52';
      ctx.lineWidth = r * 0.45;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x - r, y);
      ctx.quadraticCurveTo(x, y + r * 0.5, x + r, y);
      ctx.stroke();
      return;
    }
    ctx.fillStyle = '#4a3d52';
    ell(ctx, x, y, r, r * 1.15);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ell(ctx, x - r * 0.34, y - r * 0.4, r * 0.34, r * 0.42);
    ctx.fill();
  }

  function cheeks(ctx, x1, x2, y, color) {
    ctx.fillStyle = color || 'rgba(255, 160, 190, 0.5)';
    ell(ctx, x1, y, 10, 6);
    ctx.fill();
    ell(ctx, x2, y, 10, 6);
    ctx.fill();
  }

  function smile(ctx, y, width, open) {
    ctx.strokeStyle = '#5b4a63';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (open) {
      ctx.fillStyle = '#7a4a5c';
      ctx.ellipse(0, y, width * 0.44, width * 0.3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.moveTo(-width * 0.42, y);
      ctx.quadraticCurveTo(0, y + width * 0.36, width * 0.42, y);
      ctx.stroke();
    }
  }

  function hat(ctx, stage, stickers) {
    const has = (id) => (stickers || []).includes(id);
    if (!(stage >= 2 || has('party-hat'))) return;
    ctx.save();
    ctx.translate(4, -126);
    ctx.rotate(0.12);
    ctx.fillStyle = '#ff9fc2';
    ctx.beginPath();
    ctx.moveTo(-30, 12);
    ctx.lineTo(0, -34);
    ctx.lineTo(30, 12);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fff6fb';
    ctx.beginPath();
    ctx.moveTo(-7, 2);
    ctx.lineTo(0, -20);
    ctx.lineTo(7, 2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.arc(0, -36, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function scarf(ctx, stage) {
    if (stage < 3) return;
    ctx.fillStyle = '#ff8fb8';
    ctx.beginPath();
    ctx.ellipse(0, -20, 46, 13, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(24, -18);
    ctx.quadraticCurveTo(46, 4, 34, 30);
    ctx.quadraticCurveTo(24, 34, 16, 12);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffe3ef';
    ctx.fillRect(24, -16, 8, 30);
  }

  function glasses(ctx, stage, stickers) {
    if (!(stage >= 4 || (stickers || []).includes('glasses'))) return;
    ctx.strokeStyle = '#9d86d9';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(-24, -78, 22, 0, Math.PI * 2);
    ctx.arc(24, -78, 22, 0, Math.PI * 2);
    ctx.moveTo(-2, -78);
    ctx.lineTo(2, -78);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(157, 134, 217, 0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(-24, -78, 17, 0, Math.PI * 2);
    ctx.arc(24, -78, 17, 0, Math.PI * 2);
    ctx.stroke();
  }

  function crown(ctx, stickers) {
    if (!(stickers || []).includes('crown')) return;
    ctx.fillStyle = '#ffcf5c';
    ctx.beginPath();
    ctx.moveTo(-26, -108);
    ctx.lineTo(-18, -130);
    ctx.lineTo(-6, -114);
    ctx.lineTo(0, -134);
    ctx.lineTo(8, -114);
    ctx.lineTo(20, -130);
    ctx.lineTo(26, -108);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fff0b8';
    ctx.beginPath();
    ctx.arc(0, -114, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  function zzz(ctx, t) {
    ctx.save();
    ctx.fillStyle = 'rgba(120, 100, 140, 0.55)';
    ctx.font = 'bold 20px system-ui, sans-serif';
    const drift = (t * 18) % 24;
    ctx.fillText('Z', 58, -120 - drift);
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.fillText('z', 82, -108 - drift * 0.6);
    ctx.restore();
  }

  function drawDino(ctx, pet, mood, blink, t, stage, stickers) {
    const meta = TP.PET_META.dino;
    const g = ctx.createLinearGradient(0, -130, 0, 10);
    g.addColorStop(0, '#b9f4d4');
    g.addColorStop(1, meta.body);
    // 尾巴
    ctx.fillStyle = meta.dark;
    ctx.beginPath();
    ctx.moveTo(-38, -40);
    ctx.quadraticCurveTo(-104, -26, -96, 6);
    ctx.quadraticCurveTo(-72, -6, -40, -10);
    ctx.closePath();
    ctx.fill();
    // 背刺
    ctx.fillStyle = '#5cc79a';
    [-86, -64, -42].forEach((yy, i) => {
      ctx.beginPath();
      ctx.moveTo(-46 + i * 3, yy);
      ctx.lineTo(-18 + i * 4, yy - 22);
      ctx.lineTo(-16 + i * 4, yy + 8);
      ctx.closePath();
      ctx.fill();
    });
    // 身体
    ctx.fillStyle = g;
    ell(ctx, 0, -58, 60, 68);
    ctx.fill();
    // 肚皮
    ctx.fillStyle = meta.belly;
    ell(ctx, 2, -46, 36, 46);
    ctx.fill();
    // 小脚
    ctx.fillStyle = meta.dark;
    ell(ctx, -30, 12, 22, 16);
    ctx.fill();
    ell(ctx, 30, 12, 22, 16);
    ctx.fill();
    // 小手
    ctx.fillStyle = meta.dark;
    ell(ctx, -48, -44, 15, 11);
    ctx.fill();
    ell(ctx, 48, -44, 15, 11);
    ctx.fill();
    // 脸
    eye(ctx, -22, -82, 8, blink);
    eye(ctx, 22, -82, 8, blink);
    cheeks(ctx, -40, 40, -60);
    smile(ctx, -60, 30, mood === 'eat');
    // 小角
    ctx.fillStyle = '#ffe0a3';
    ctx.beginPath();
    ctx.moveTo(-14, -120);
    ctx.lineTo(-4, -138);
    ctx.lineTo(4, -118);
    ctx.closePath();
    ctx.fill();
    hat(ctx, stage, stickers);
    crown(ctx, stickers);
    scarf(ctx, stage);
    glasses(ctx, stage, stickers);
    if (mood === 'sleep') zzz(ctx, t);
  }

  function drawOwl(ctx, pet, mood, blink, t, stage, stickers) {
    const meta = TP.PET_META.owl;
    const g = ctx.createLinearGradient(0, -130, 0, 10);
    g.addColorStop(0, '#e3d8ff');
    g.addColorStop(1, meta.body);
    // 尾巴
    ctx.fillStyle = meta.dark;
    ctx.beginPath();
    ctx.moveTo(-24, -6);
    ctx.quadraticCurveTo(-34, 22, -8, 14);
    ctx.quadraticCurveTo(0, 22, 8, 14);
    ctx.quadraticCurveTo(34, 22, 24, -6);
    ctx.closePath();
    ctx.fill();
    // 身体
    ctx.fillStyle = g;
    ell(ctx, 0, -64, 62, 70);
    ctx.fill();
    // 肚皮
    ctx.fillStyle = meta.belly;
    ell(ctx, 0, -50, 38, 48);
    ctx.fill();
    // 翅膀
    ctx.fillStyle = meta.dark;
    ctx.beginPath();
    ctx.ellipse(-56, -62, 18, 38, 0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(56, -62, 18, 38, -0.25, 0, Math.PI * 2);
    ctx.fill();
    // 耳朵
    ctx.fillStyle = meta.dark;
    ctx.beginPath();
    ctx.moveTo(-46, -112);
    ctx.lineTo(-30, -140);
    ctx.lineTo(-12, -112);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(46, -112);
    ctx.lineTo(30, -140);
    ctx.lineTo(12, -112);
    ctx.closePath();
    ctx.fill();
    // 大眼
    ctx.fillStyle = '#fff';
    ell(ctx, -22, -86, 25, 27);
    ctx.fill();
    ell(ctx, 22, -86, 25, 27);
    ctx.fill();
    eye(ctx, -20, -86, 10, blink);
    eye(ctx, 20, -86, 10, blink);
    // 喙
    ctx.fillStyle = '#ffb84d';
    ctx.beginPath();
    ctx.moveTo(-9, -62);
    ctx.lineTo(0, -42);
    ctx.lineTo(9, -62);
    ctx.closePath();
    ctx.fill();
    cheeks(ctx, -44, 44, -54, 'rgba(255, 150, 190, 0.42)');
    // 小脚
    ctx.fillStyle = '#ffb84d';
    ell(ctx, -24, 10, 16, 10);
    ctx.fill();
    ell(ctx, 24, 10, 16, 10);
    ctx.fill();
    hat(ctx, stage, stickers);
    crown(ctx, stickers);
    scarf(ctx, stage);
    glasses(ctx, stage, stickers);
    if (mood === 'sleep') zzz(ctx, t);
  }

  function drawOtter(ctx, pet, mood, blink, t, stage, stickers) {
    const meta = TP.PET_META.otter;
    const g = ctx.createLinearGradient(0, -130, 0, 10);
    g.addColorStop(0, '#f0c89e');
    g.addColorStop(1, meta.body);
    // 尾巴
    ctx.strokeStyle = meta.dark;
    ctx.lineWidth = 18;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-28, -10);
    ctx.quadraticCurveTo(-92, 8, -74, 34);
    ctx.stroke();
    // 身体
    ctx.fillStyle = g;
    ell(ctx, 0, -58, 58, 68);
    ctx.fill();
    // 肚皮
    ctx.fillStyle = meta.belly;
    ell(ctx, 2, -44, 36, 46);
    ctx.fill();
    // 耳朵
    ctx.fillStyle = meta.dark;
    ell(ctx, -42, -108, 15, 15);
    ctx.fill();
    ell(ctx, 42, -108, 15, 15);
    ctx.fill();
    // 脸盘
    ctx.fillStyle = '#ffe9d1';
    ell(ctx, 0, -80, 44, 40);
    ctx.fill();
    // 眼睛
    eye(ctx, -17, -88, 7.5, blink);
    eye(ctx, 17, -88, 7.5, blink);
    // 鼻子
    ctx.fillStyle = '#7b5242';
    ell(ctx, 0, -74, 8, 6);
    ctx.fill();
    // 胡子
    ctx.strokeStyle = 'rgba(110, 78, 64, 0.6)';
    ctx.lineWidth = 2;
    [-16, -8, 8, 16].forEach((dx, i) => {
      ctx.beginPath();
      ctx.moveTo(dx * 0.7, -68);
      ctx.lineTo(dx * 2.2, -70 + (i % 2) * 6);
      ctx.stroke();
    });
    smile(ctx, -58, 22, mood === 'eat');
    cheeks(ctx, -38, 38, -66, 'rgba(255, 150, 180, 0.45)');
    // 小爪子
    ctx.fillStyle = meta.dark;
    ell(ctx, -46, -44, 15, 12);
    ctx.fill();
    ell(ctx, 46, -44, 15, 12);
    ctx.fill();
    ell(ctx, -24, 10, 18, 12);
    ctx.fill();
    ell(ctx, 24, 10, 18, 12);
    ctx.fill();
    // 手里的小星星
    ctx.fillStyle = '#ffcf5c';
    ctx.save();
    ctx.translate(52, -28 + Math.sin(t * 3) * 3);
    star(ctx, 0, 0, 9, 4);
    ctx.restore();
    hat(ctx, stage, stickers);
    crown(ctx, stickers);
    scarf(ctx, stage);
    glasses(ctx, stage, stickers);
    if (mood === 'sleep') zzz(ctx, t);
  }

  function star(ctx, x, y, r, points) {
    const n = points || 5;
    ctx.beginPath();
    for (let i = 0; i < n * 2; i++) {
      const radius = i % 2 === 0 ? r : r * 0.42;
      const a = -Math.PI / 2 + (i * Math.PI) / n;
      const px = x + Math.cos(a) * radius;
      const py = y + Math.sin(a) * radius;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  }

  const DRAWERS = { dino: drawDino, owl: drawOwl, otter: drawOtter };

  TP.drawPet = function (ctx, pet, x, y, size, mood, t, stage, stickers) {
    const draw = DRAWERS[pet] || drawDino;
    const scale = size / 150;
    const bob = mood === 'sleep' ? 0 : Math.sin(t * 2.1) * 3;
    const bounce = mood === 'happy' ? Math.abs(Math.sin(t * 8)) * 6 : 0;
    ctx.save();
    ctx.translate(x, y + bob - bounce);
    ctx.scale(scale, scale);
    ctx.fillStyle = 'rgba(150, 120, 150, 0.14)';
    ell(ctx, 0, 12, 66 - bounce * 0.3, 12);
    ctx.fill();
    const blink = mood === 'sleep' || (t % 4.2 > 3.95);
    draw(ctx, pet, mood, blink, t, stage || 1, stickers || []);
    ctx.restore();
  };

  TP.drawMiniPet = function (canvas, pet, stage, stickers) {
    const dpr = window.devicePixelRatio || 1;
    const cssW = canvas.clientWidth || 160;
    const cssH = cssW * 0.8;
    if (canvas.width !== Math.round(cssW * dpr)) {
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);
    TP.drawPet(ctx, pet, cssW / 2, cssH * 0.82, cssH * 0.72, 'idle', 1.2, stage, stickers);
  };

  TP.drawStar = star;
})();
