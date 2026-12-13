/* 基础工具：数值、存储、宠物与贴纸的展示资料。 */
(function () {
  const TP = window.TP = window.TP || {};

  TP.clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  TP.lerp = (a, b, t) => a + (b - a) * t;
  TP.rand = (lo, hi) => lo + Math.random() * (hi - lo);
  TP.pick = (xs) => xs[Math.floor(Math.random() * xs.length)];
  TP.easeOut = (t) => 1 - Math.pow(1 - t, 3);
  TP.easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

  TP.store = {
    get(key, fallback) {
      try {
        const v = localStorage.getItem(key);
        return v === null ? fallback : JSON.parse(v);
      } catch (e) {
        return fallback;
      }
    },
    set(key, value) {
      try {
        localStorage.setItem(key, JSON.stringify(value));
      } catch (e) {
        /* 隐私模式里 localStorage 可能不可用，忽略即可 */
      }
    }
  };

  TP.PET_META = {
    dino: { name: '小恐龙', note: '圆滚滚的绿色小勇士', body: '#8fe3b8', dark: '#5cc79a', belly: '#fff1cf' },
    owl: { name: '小猫头鹰', note: '夜里也看得清字母', body: '#c8b6f2', dark: '#9d86d9', belly: '#fff0f8' },
    otter: { name: '小水獭', note: '抱着星星游泳的小可爱', body: '#d7a978', dark: '#b8875b', belly: '#ffe9d1' }
  };

  TP.STICKERS = [
    { id: 'party-hat', name: '派对帽', note: '叫醒 Boss 的礼物', icon: '帽' },
    { id: 'scarf', name: '软软围巾', note: '练到中排的奖励', icon: '巾' },
    { id: 'glasses', name: '圆框眼镜', note: '26 键都见过的奖励', icon: '镜' },
    { id: 'crown', name: '星星皇冠', note: '超级连招的奖励', icon: '冠' },
    { id: 'bow-tie', name: '蝴蝶结', note: '连续叫醒 Boss 的礼物', icon: '结' },
    { id: 'flag', name: '彩虹小旗', note: '每日冒险的礼物', icon: '旗' }
  ];

  TP.STAGE_NAMES = {
    1: '小手找家',
    2: '中排大冒险',
    3: '上下山寻宝',
    4: '超级连招',
    5: '每日自进化冒险'
  };

  TP.stageName = (n) => TP.STAGE_NAMES[n] || '小手找家';

  TP.letterColor = (key) => {
    const code = (key || 'a').charCodeAt(0) - 97;
    const hues = [338, 18, 42, 160, 190, 212, 262, 300];
    return hues[((code % hues.length) + hues.length) % hues.length];
  };

  TP.formatTime = (ms) => {
    const s = Math.max(0, Math.floor(ms / 1000));
    const m = Math.floor(s / 60);
    return m + ':' + String(s % 60).padStart(2, '0');
  };

  TP.$ = (sel) => document.querySelector(sel);
})();
