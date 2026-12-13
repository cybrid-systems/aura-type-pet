/* 家长角落：长按/算术题入口、热力图、混淆键、大白话日志与安全微调。 */
(function () {
  const TP = window.TP;

  const FINGER_LABEL = {
    'left-pinky': '左手小指', 'left-ring': '左手无名指',
    'left-middle': '左手中指', 'left-index': '左手食指',
    'right-index': '右手食指', 'right-middle': '右手中指',
    'right-ring': '右手无名指', 'right-pinky': '右手小指',
    thumb: '大拇指'
  };

  class ParentPanel {
    constructor() {
      this.overview = null;
      this.heatmap = null;
      this.selected = null;
      this.focus = new Set();
      this.exitTimer = 0;
      this.gateAnswer = 0;
      this.pressing = 0;
      this.bind();
      this.newGateQuestion();
    }

    bind() {
      const entry = TP.$('#parent-entry');
      entry.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.pressing = Date.now();
        entry.classList.add('pressing');
        window.clearTimeout(this.pressTimer);
        this.pressTimer = window.setTimeout(() => {
          if (this.pressing) {
            this.pressing = 0;
            entry.classList.remove('pressing');
            this.open();
          }
        }, 3000);
      });
      const release = () => {
        entry.classList.remove('pressing');
        if (this.pressing) {
          const held = Date.now() - this.pressing;
          this.pressing = 0;
          if (held < 3000) this.openGate();
        }
      };
      entry.addEventListener('pointerup', release);
      entry.addEventListener('pointercancel', () => { this.pressing = 0; entry.classList.remove('pressing'); });
      entry.addEventListener('pointerleave', () => { this.pressing = 0; entry.classList.remove('pressing'); });

      TP.$('#gate-submit').addEventListener('click', () => this.submitGate());
      TP.$('#gate-cancel').addEventListener('click', () => TP.$('#parent-gate').classList.add('hidden'));
      TP.$('#gate-answer').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') this.submitGate();
      });
      TP.$('#parent-close').addEventListener('click', () => this.close());
      const startBtn = TP.$('#parent-start');
      if (startBtn) startBtn.addEventListener('click', () => this.openGate());
      TP.$('#parent-save').addEventListener('click', () => this.save());
      TP.$('#parent-rollback').addEventListener('click', () => this.rollback());
      TP.$('#parent-screen').addEventListener('pointerdown', () => this.resetExit());
      TP.$('#parent-screen').addEventListener('keydown', () => this.resetExit());
      TP.$('#parent-speed').addEventListener('input', (e) => {
        TP.$('#parent-speed-value').textContent = Number(e.target.value).toFixed(2);
      });
    }

    newGateQuestion() {
      const a = 2 + Math.floor(Math.random() * 8);
      const b = 1 + Math.floor(Math.random() * 8);
      this.gateAnswer = a + b;
      TP.$('#gate-question').textContent = a + ' + ' + b + ' = ?';
      TP.$('#gate-error').textContent = '';
      TP.$('#gate-answer').value = '';
    }

    openGate() {
      this.newGateQuestion();
      TP.$('#parent-gate').classList.remove('hidden');
      window.setTimeout(() => TP.$('#gate-answer').focus(), 80);
    }

    submitGate() {
      const v = Number(TP.$('#gate-answer').value);
      if (v === this.gateAnswer) {
        TP.$('#parent-gate').classList.add('hidden');
        this.open();
      } else {
        this.newGateQuestion();
        TP.$('#gate-error').textContent = '再算一次看看～';
      }
    }

    open() {
      TP.$('#parent-gate').classList.add('hidden');
      TP.$('#parent-screen').classList.remove('hidden');
      if (window.typePet) window.typePet.setParentOpen(true);
      this.resetExit();
      this.load();
    }

    close() {
      TP.$('#parent-screen').classList.add('hidden');
      window.clearTimeout(this.exitTimer);
      if (window.typePet) window.typePet.setParentOpen(false);
    }

    resetExit() {
      window.clearTimeout(this.exitTimer);
      this.exitTimer = window.setTimeout(() => {
        this.close();
        if (window.typePet) window.typePet.toast('家长角落已经自动收起啦。');
      }, 180000);
    }

    async api(path, options) {
      const opts = Object.assign({}, options || {});
      if (!opts.signal && typeof AbortSignal !== 'undefined' && AbortSignal.timeout) {
        opts.signal = AbortSignal.timeout(5000);
      }
      const res = await fetch(path, opts);
      const text = await res.text();
      let data = null;
      try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
      if (!res.ok) throw new Error((data && data.error) || '请求没有成功');
      return data;
    }

    async load(keepMessage) {
      try {
        const [ov, hm, cf, lg] = await Promise.all([
          this.api('/api/parent/overview'),
          this.api('/api/parent/heatmap'),
          this.api('/api/parent/confusions'),
          this.api('/api/parent/evo-log')
        ]);
        this.overview = ov;
        this.heatmap = hm;
        this.focus = new Set((ov.settings && ov.settings.focus_keys) || []);
        this.renderOverview();
        this.renderTrend();
        this.renderHeatmap();
        this.renderConfusions(cf);
        this.renderFocus();
        this.renderSpeed();
        this.renderLog(lg);
      } catch (e) {
        if (!keepMessage) {
          TP.$('#parent-error').style.color = '#c05a7a';
          TP.$('#parent-error').textContent = '暂时读不到成长数据：' + e.message;
        }
      }
    }

    renderOverview() {
      const ov = this.overview || {};
      const host = TP.$('#parent-overview');
      host.textContent = '';
      const cards = [
        ['当前阶段', TP.stageName(ov.stage) + ' · 第 ' + (ov.batch || 1) + ' 批'],
        ['累计局数', String(ov.rounds || 0)],
        ['练习时长', Math.round((ov.total_ms || 0) / 60000) + ' 分钟'],
        ['贴纸', String((ov.stickers || []).length) + ' / 6'],
        ['叫醒 Boss', String(ov.boss_wins || 0) + ' 次'],
        ['规则版本', 'v' + (ov.rules_version || 1)]
      ];
      cards.forEach(([label, value]) => {
        const card = document.createElement('div');
        card.className = 'parent-card';
        const l = document.createElement('span');
        l.className = 'label';
        l.textContent = label;
        const v = document.createElement('strong');
        v.textContent = value;
        card.appendChild(l);
        card.appendChild(v);
        host.appendChild(card);
      });
      const bal = Number(ov.balance || 0);
      const text = Math.abs(bal) < 0.12
        ? '左右手现在很平衡，继续保持。'
        : bal > 0
          ? '右手最近稍微慢一点，系统会让右手的字母多出现几次。'
          : '左手最近稍微慢一点，系统会让左手的字母多出现几次。';
      TP.$('#parent-balance').textContent = text;
    }

    renderTrend() {
      const host = TP.$('#parent-trend');
      host.textContent = '';
      const trend = (this.overview && this.overview.trend) || [];
      if (!trend.length) {
        const p = document.createElement('p');
        p.className = 'trend-empty';
        p.textContent = '还没有完成的局，先陪孩子玩一局吧。';
        host.appendChild(p);
        return;
      }
      trend.forEach((t) => {
        const bar = document.createElement('div');
        bar.className = 'bar';
        bar.style.height = Math.max(6, Math.round((t.accuracy || 0) * 100)) + '%';
        bar.title = '命中率 ' + Math.round((t.accuracy || 0) * 100) + '%';
        host.appendChild(bar);
      });
    }

    renderHeatmap() {
      const host = TP.$('#parent-heatmap');
      host.textContent = '';
      const rows = ['qwertyuiop'.split(''), 'asdfghjkl'.split(''), 'zxcvbnm'.split('')];
      const byKey = {};
      (this.heatmap && this.heatmap.keys || []).forEach((k) => { byKey[k.key] = k; });
      rows.forEach((row) => {
        const r = document.createElement('div');
        r.className = 'hm-row';
        row.forEach((key) => {
          const st = byKey[key] || { unlocked: false, mastery: 0 };
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'hm-key' + (st.unlocked ? '' : ' locked') + (st.weak ? ' weak' : '');
          btn.textContent = key.toUpperCase();
          if (st.unlocked) {
            const m = Math.max(0, Math.min(1, st.mastery || 0));
            const hue = 350 - m * 200;
            btn.style.background = 'hsl(' + hue + ', 78%, 84%)';
            btn.addEventListener('click', () => this.selectKey(key));
          } else {
            btn.title = '还没解锁';
          }
          if (this.selected === key) btn.classList.add('selected');
          r.appendChild(btn);
        });
        host.appendChild(r);
      });
    }

    selectKey(key) {
      this.selected = key;
      this.renderHeatmap();
      const st = ((this.heatmap && this.heatmap.keys) || []).find((k) => k.key === key);
      const host = TP.$('#parent-key-detail');
      if (!st) { host.textContent = '这个字母还没解锁。'; return; }
      host.textContent = '';
      const strong = document.createElement('strong');
      strong.textContent = key.toUpperCase() + ' ';
      host.appendChild(strong);
      const parts = [
        '正确率 ' + Math.round((st.accuracy || 0) * 100) + '%',
        '平均反应 ' + Math.round(st.rt_ms || 0) + ' ms',
        '练习 ' + (st.attempts || 0) + ' 次',
        st.weak ? '最近是弱键' : '熟练度在慢慢长',
        FINGER_LABEL[st.finger] || '小手'
      ];
      host.appendChild(document.createTextNode(parts.join(' · ')));
    }

    renderConfusions(cf) {
      const host = TP.$('#parent-confusions');
      host.textContent = '';
      const list = (cf && cf.confusions) || [];
      if (!list.length) {
        const p = document.createElement('p');
        p.className = 'confusion-empty';
        p.textContent = '还没发现明显按混的键，继续玩吧。';
        host.appendChild(p);
        return;
      }
      list.slice(0, 8).forEach((c) => {
        const row = document.createElement('div');
        row.className = 'confusion';
        const text = document.createElement('span');
        text.textContent = c.a.toUpperCase() + ' 和 ' + c.b.toUpperCase() +
          ' 最近按混了 ' + c.count + ' 次';
        const badge = document.createElement('span');
        badge.className = 'badge';
        badge.textContent = c.trained ? '已进入慢速特训' : '再观察一下';
        row.appendChild(text);
        row.appendChild(badge);
        host.appendChild(row);
      });
    }

    renderFocus() {
      const host = TP.$('#parent-focus');
      host.textContent = '';
      const unlocked = (this.heatmap && this.heatmap.unlocked) || [];
      'abcdefghijklmnopqrstuvwxyz'.split('').forEach((key) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'focus-chip' + (this.focus.has(key) ? ' on' : '');
        btn.textContent = key.toUpperCase();
        btn.disabled = !unlocked.includes(key);
        btn.addEventListener('click', () => {
          if (this.focus.has(key)) this.focus.delete(key);
          else if (this.focus.size >= 5) {
            TP.$('#parent-error').textContent = '重点字母最多选 5 个哦。';
            return;
          } else this.focus.add(key);
          TP.$('#parent-error').textContent = '';
          this.renderFocus();
        });
        host.appendChild(btn);
      });
    }

    renderSpeed() {
      const ov = this.overview || {};
      const slider = TP.$('#parent-speed');
      const lo = Number(ov.speed_min || 0.1);
      const hi = Number(ov.speed_max || 1);
      const cur = Math.max(lo, Math.min(hi, Number(ov.settings && ov.settings.max_speed || hi)));
      slider.min = String(lo);
      slider.max = String(hi);
      slider.step = '0.01';
      slider.value = String(cur);
      TP.$('#parent-speed-value').textContent = cur.toFixed(2);
    }

    async save() {
      const err = TP.$('#parent-error');
      err.textContent = '';
      const focus = Array.from(this.focus).sort();
      const speed = Number(TP.$('#parent-speed').value);
      try {
        const d = await this.api('/api/parent/tune', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ focus_keys: focus, max_speed: speed })
        });
        err.style.color = '#4b8a6a';
        err.textContent = d.plain_text || '已经保存，下一次出题会温和地变化。';
        await this.load(true);
      } catch (e) {
        err.style.color = '#c05a7a';
        err.textContent = e.message;
      }
    }

    async rollback() {
      const err = TP.$('#parent-error');
      err.textContent = '';
      try {
        const d = await this.api('/api/parent/rollback', { method: 'POST' });
        err.style.color = '#4b8a6a';
        err.textContent = d.plain_text || '已经恢复到上一版规则。';
        await this.load(true);
      } catch (e) {
        err.style.color = '#c05a7a';
        err.textContent = e.message;
      }
    }

    renderLog(lg) {
      const host = TP.$('#parent-log');
      host.textContent = '';
      const list = (lg && lg.log) || [];
      if (!list.length) {
        const p = document.createElement('p');
        p.className = 'confusion-empty';
        p.textContent = '还没有进化记录。';
        host.appendChild(p);
        return;
      }
      list.forEach((entry) => {
        const row = document.createElement('div');
        row.className = 'evo-entry';
        const meta = document.createElement('div');
        meta.className = 'meta';
        const badge = document.createElement('span');
        badge.className = 'evo-badge ' + (entry.kind || 'auto');
        badge.textContent = entry.kind === 'parent' ? '家长调整'
          : entry.kind === 'rollback' ? '自动回滚' : '自动调整';
        const time = document.createElement('span');
        time.textContent = this.timeText(entry.ts_ms);
        meta.appendChild(badge);
        meta.appendChild(time);
        const text = document.createElement('div');
        text.textContent = entry.plain_text || '（没有说明）';
        row.appendChild(meta);
        row.appendChild(text);
        const details = document.createElement('details');
        const summary = document.createElement('summary');
        summary.textContent = '技术细节';
        details.appendChild(summary);
        const pre = document.createElement('pre');
        pre.textContent = 'decision=' + (entry.decision || '') +
          '  v' + (entry.old_version == null ? '?' : entry.old_version) +
          ' → v' + (entry.new_version == null ? '?' : entry.new_version) +
          '\n' + JSON.stringify(entry.evidence || {}, null, 2);
        details.appendChild(pre);
        row.appendChild(details);
        host.appendChild(row);
      });
    }

    timeText(ms) {
      if (!ms) return '';
      const d = new Date(ms);
      const pad = (n) => String(n).padStart(2, '0');
      return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
    }
  }

  window.addEventListener('DOMContentLoaded', () => {
    window.parentPanel = new ParentPanel();
  });
})();
