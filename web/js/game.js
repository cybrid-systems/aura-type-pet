/* 游戏控制器：连接、宠物选择、单局与按键反馈。 */
(function () {
  const TP = window.TP;

  class Game {
    constructor() {
      this.scene = new TP.Scene(TP.$('#scene'), {
        onWaveDone: (plan) => this.onWaveDone(plan),
        onHit: (bubble) => this.onHit(bubble),
        onMiss: (bubble) => this.onMiss(bubble)
      });
      this.sound = new TP.Sound();
      this.net = new TP.Net((msg) => this.onMessage(msg), (status) => this.onConn(status));

      this.profile = { pet: 'dino', stage: 1, batch: 1, settings: {} };
      this.stickers = [];
      this.stages = [];
      this.keys = [];
      this.playing = false;
      this.roundId = null;
      this.wavePlan = null;
      this.roundStart = 0;
      this.roundEnding = false;
      this.combo = 0;
      this.stars = 0;
      this.hintTimer = 0;
      this.toastTimer = 0;
      this.lastSpeed = null;
      this.petLock = 0;
      this.roundStartAttempts = 0;
      this.muted = this.sound.muted;

      this.bindUI();
      this.initPetCards();
      this.updateMute();
      this.loadProfile();
      this.net.connect();
      this.loop();
    }

    bindUI() {
      TP.$('#start-btn').addEventListener('click', () => {
        this.sound.ensure();
        this.sound.click();
        this.startRound();
      });
      TP.$('#mute-btn').addEventListener('click', () => {
        this.sound.ensure();
        this.sound.setMuted(!this.sound.muted);
        this.updateMute();
      });
      TP.$('#stickers-btn').addEventListener('click', () => {
        this.sound.ensure();
        this.sound.click();
        this.openStickers();
      });
      TP.$('#sticker-close').addEventListener('click', () => {
        TP.$('#sticker-screen').classList.add('hidden');
      });
      TP.$('#again-btn').addEventListener('click', () => {
        this.sound.click();
        this.startRound();
      });
      TP.$('#pet-btn').addEventListener('click', () => {
        this.sound.click();
        TP.$('#summary-screen').classList.add('hidden');
        TP.$('#start-screen').classList.remove('hidden');
        this.renderPetCards();
      });

      window.addEventListener('keydown', (e) => this.onKeyDown(e));
      window.addEventListener('pointerdown', () => this.sound.ensure(), { once: false });
      window.setInterval(() => {
        if (this.playing && this.roundStart && !this.roundEnding && Date.now() - this.roundStart > 125000) {
          this.endRound('time');
        }
      }, 1000);
    }

    initPetCards() {
      const host = TP.$('#pet-list');
      host.textContent = '';
      this.cards = {};
      Object.keys(TP.PET_META).forEach((id) => {
        const meta = TP.PET_META[id];
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'pet-card';
        card.dataset.pet = id;
        const canvas = document.createElement('canvas');
        card.appendChild(canvas);
        const name = document.createElement('div');
        name.className = 'pet-name';
        name.textContent = meta.name;
        const note = document.createElement('div');
        note.className = 'pet-note';
        note.textContent = meta.note;
        card.appendChild(name);
        card.appendChild(note);
        card.addEventListener('click', () => {
          this.sound.ensure();
          this.sound.click();
          this.selectPet(id);
        });
        host.appendChild(card);
        this.cards[id] = { card, canvas };
      });
      this.renderPetCards();
    }

    renderPetCards() {
      Object.keys(this.cards || {}).forEach((id) => {
        const c = this.cards[id];
        c.card.classList.toggle('selected', id === this.profile.pet);
        TP.drawMiniPet(c.canvas, id, this.profile.stage || 1, this.stickers);
      });
    }

    async selectPet(pet) {
      this.profile.pet = pet;
      this.petLock = Date.now();
      this.scene.setPet(pet);
      this.renderPetCards();
      this.net.setHello({ type: 'hello' });
      try {
        await this.api('/api/profile/pet', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pet })
        });
      } catch (e) {
        this.toast('先记在心里，连上服务器再保存。');
      }
    }

    async api(path, options) {
      const res = await fetch(path, options);
      const text = await res.text();
      let data = null;
      try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
      if (!res.ok) {
        const msg = data && data.error ? data.error : '请求没有成功';
        throw new Error(msg);
      }
      return data;
    }

    async loadProfile() {
      try {
        const d = await this.api('/api/profile');
        if (d) this.applyProfile(d.profile, d.stages, d.stickers);
      } catch (e) {
        this.toast('正在等小服务器醒来…');
      }
    }

    applyProfile(profile, stages, stickers) {
      if (profile && profile.pet) {
        const keepPet = this.petLock && Date.now() - this.petLock < 3000 ? this.profile.pet : null;
        this.profile = Object.assign(this.profile, profile);
        if (keepPet) this.profile.pet = keepPet;
      }
      if (Array.isArray(stages)) this.stages = stages;
      if (Array.isArray(stickers)) this.stickers = stickers;
      this.scene.setPet(this.profile.pet);
      this.scene.setStage(this.profile.stage || 1);
      this.scene.setStickers(this.stickers);
      TP.$('#stage-name').textContent = TP.stageName(this.profile.stage);
      this.renderPetCards();
    }

    updateMute() {
      const btn = TP.$('#mute-btn');
      btn.textContent = this.sound.muted ? '声音：关' : '声音：开';
      btn.setAttribute('aria-pressed', this.sound.muted ? 'true' : 'false');
    }

    onConn(status) {
      const banner = TP.$('#conn');
      if (status === 'open') {
        banner.classList.add('hidden');
        if (!this.playing) this.net.setHello({ type: 'hello' });
        if (this.roundStartAttempts && !this.playing) this.tryStartRound();
      } else if (status === 'closed' || status === 'retry') {
        banner.classList.remove('hidden');
      }
    }

    startRound() {
      TP.$('#start-screen').classList.add('hidden');
      TP.$('#summary-screen').classList.add('hidden');
      this.playing = false;
      this.roundId = null;
      this.roundEnding = false;
      this.roundStart = 0;
      this.combo = 0;
      this.stars = 0;
      this.scene.resetRound();
      this.scene.setStage(this.profile.stage || 1);
      this.scene.setPet(this.profile.pet);
      TP.$('#star-count').textContent = '0';
      this.roundStartAttempts = 0;
      this.net.connect();
      this.tryStartRound();
    }

    tryStartRound() {
      if (this.playing) return;
      window.clearTimeout(this.startTimer);
      if (this.net.send({ type: 'round_start' })) {
        this.roundStartAttempts = (this.roundStartAttempts || 0) + 1;
        this.startTimer = window.setTimeout(() => {
          if (!this.playing && this.roundStartAttempts < 4) {
            this.toast('再等一下下，泡泡正在飘过来…');
            this.tryStartRound();
          }
        }, 1700);
      } else {
        this.startTimer = window.setTimeout(() => this.tryStartRound(), 700);
      }
    }

    onWaveDone(plan) {
      if (!this.playing || this.roundEnding) return;
      const last = plan && plan.has_more === false;
      if (last) {
        this.endRound('done');
      } else {
        this.net.send({ type: 'wave_end', round_id: this.roundId });
      }
    }

    endRound(reason) {
      if (!this.playing || this.roundEnding) return;
      this.roundEnding = true;
      this.net.send({ type: 'round_end', round_id: this.roundId, reason });
    }

    onHit(bubble) {
      this.sound.hit();
      this.combo += 1;
      if (this.combo % 5 === 0) this.sound.combo(this.combo);
      const kind = bubble && bubble.data ? bubble.data.kind : 'letter';
      if (kind === 'upper') this.sound.combo(4);
      this.stars = Math.max(this.stars, this.combo);
      TP.$('#star-count').textContent = String(this.stars);
      this.scene.setStars(this.stars);
    }

    onMiss() {
      this.sound.miss();
      this.combo = 0;
    }

    onKeyDown(e) {
      if (!this.playing) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      let key = null;
      if (e.key === ' ' || e.code === 'Space') key = 'space';
      else if (e.key.length === 1 && /[a-zA-Z]/.test(e.key)) key = e.key.toLowerCase();
      if (!key) return;
      e.preventDefault();
      this.sound.ensure();
      const now = performance.now();
      const action = this.scene.key(key, e.shiftKey);
      if (!action) return;
      const wallNow = Date.now();
      const shown = bubbleShownAt(action.bubble, now);
      this.net.send({
        type: 'key_event',
        round_id: this.roundId,
        bubble_id: action.bubble.data.id,
        expected: action.expected,
        pressed: key,
        shift: !!e.shiftKey,
        shown_at_ms: shown,
        pressed_at_ms: wallNow
      });
      this.scene.applyKey(action, now);
      if (!action.hit) {
        const label = action.expected === 'space' ? '空格' : action.expected.toUpperCase();
        this.showHint('用' + fingerLabel(action.expected) + '轻轻按 ' + label + ' 哦');
      } else {
        this.hideHint();
      }
    }

    onMessage(msg) {
      switch (msg.type) {
        case 'ready':
          this.net.setHello({ type: 'hello' });
          break;
        case 'hello_ok': {
          const incoming = Object.assign({}, msg.profile || {});
          if (incoming.pet && this.petLock && Date.now() - this.petLock < 3000) {
            incoming.pet = this.profile.pet;
          }
          this.profile = Object.assign(this.profile, incoming);
          if (Array.isArray(msg.stages)) this.stages = msg.stages;
          if (Array.isArray(msg.stickers)) this.stickers = msg.stickers;
          this.scene.setPet(this.profile.pet);
          this.scene.setStage(this.profile.stage || 1);
          this.scene.setStickers(this.stickers);
          TP.$('#stage-name').textContent = TP.stageName(this.profile.stage);
          this.renderPetCards();
          break;
        }
        case 'round_plan': {
          if (!msg.round_id) return;
          this.roundId = msg.round_id;
          this.wavePlan = msg;
          this.playing = true;
          this.roundStartAttempts = 0;
          window.clearTimeout(this.startTimer);
          if (!this.roundStart) this.roundStart = Date.now();
          this.scene.setStage(msg.stage || this.profile.stage || 1);
          if (msg.rule) this.scene.ruleUpdate({
            speed: msg.rule.speed,
            weak_key_size: msg.rule.weak_key_size
          });
          this.scene.startWave(msg);
          TP.$('#stage-name').textContent = TP.stageName(msg.stage || this.profile.stage);
          break;
        }
        case 'feedback':
          if (msg.hint) this.showHint(msg.hint);
          if (msg.shield) {
            this.scene.setShield(true);
            this.toast('护盾星来啦，泡泡不会掉出画面。');
          }
          if (typeof msg.combo === 'number') this.combo = msg.combo;
          if (typeof msg.stars === 'number') {
            this.stars = msg.stars;
            TP.$('#star-count').textContent = String(this.stars);
          }
          break;
        case 'rule_update':
          this.scene.ruleUpdate(msg);
          if (msg.plain_text) this.toast(msg.plain_text);
          if (msg.type === 'rule_update' && this.sound) this.sound.click();
          break;
        case 'stage_unlock':
          this.profile.stage = msg.stage || this.profile.stage;
          this.scene.setStage(this.profile.stage);
          this.scene.celebrate(performance.now());
          this.sound.unlock();
          this.toast(msg.message || '解锁新阶段啦！');
          TP.$('#stage-name').textContent = TP.stageName(this.profile.stage);
          this.renderPetCards();
          break;
        case 'summary':
          this.showSummary(msg);
          break;
        case 'error':
          this.toast(msg.error || '再试一次吧');
          break;
        default:
          break;
      }
    }

    showSummary(msg) {
      this.playing = false;
      this.roundEnding = true;
      this.roundStartAttempts = 0;
      window.clearTimeout(this.startTimer);
      this.scene.finishRound();
      this.scene.sleepy();
      if (Array.isArray(msg.stickers)) {
        this.stickers = msg.stickers;
        this.scene.setStickers(this.stickers);
      }
      const acc = Math.round((msg.accuracy || 0) * 100);
      TP.$('#summary-accuracy').textContent = acc + '%';
      TP.$('#summary-combo').textContent = String(msg.best_combo || 0);
      const letters = (msg.practiced || []).map((k) => k.toUpperCase()).join(' ');
      TP.$('#summary-letters').textContent = letters || '—';
      TP.$('#summary-message').textContent = msg.message || '今天也一起玩得很开心。';
      const improved = (msg.improved || []).map((k) => k.toUpperCase());
      TP.$('#summary-sticker').textContent = improved.length
        ? '变熟练的小字母：' + improved.join('、')
        : '每个字母都在慢慢长大。';
      TP.$('#summary-screen').classList.remove('hidden');
      this.sound.rainbow();
      this.roundStart = 0;
      this.wavePlan = null;
    }

    openStickers() {
      const grid = TP.$('#sticker-grid');
      grid.textContent = '';
      TP.STICKERS.forEach((st) => {
        const unlocked = this.stickers.includes(st.id);
        const card = document.createElement('div');
        card.className = 'sticker' + (unlocked ? '' : ' locked');
        const icon = document.createElement('div');
        icon.className = 'sticker-icon';
        icon.textContent = unlocked ? st.icon : '?';
        const name = document.createElement('div');
        name.className = 'sticker-name';
        name.textContent = unlocked ? st.name : '还没收集';
        const note = document.createElement('div');
        note.className = 'sticker-note';
        note.textContent = unlocked ? st.note : '叫醒 Boss 就能找到';
        card.appendChild(icon);
        card.appendChild(name);
        card.appendChild(note);
        grid.appendChild(card);
      });
      TP.$('#sticker-screen').classList.remove('hidden');
    }

    showHint(text) {
      const el = TP.$('#hint');
      el.textContent = text;
      el.classList.add('show');
      window.clearTimeout(this.hintTimer);
      this.hintTimer = window.setTimeout(() => el.classList.remove('show'), 2600);
    }

    hideHint() {
      TP.$('#hint').classList.remove('show');
    }

    toast(text) {
      const el = TP.$('#toast');
      el.textContent = text;
      el.classList.add('show');
      window.clearTimeout(this.toastTimer);
      this.toastTimer = window.setTimeout(() => el.classList.remove('show'), 4200);
    }

    loop() {
      const frame = (now) => {
        this.scene.update(now);
        this.scene.draw(now);
        if (this.playing && this.roundStart) {
          TP.$('#round-timer').textContent = TP.formatTime(Date.now() - this.roundStart);
        }
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    }
  }

  function bubbleShownAt(bubble, now) {
    const since = Math.max(0, now - (bubble.spawnAt || now));
    return Date.now() - since;
  }

  function fingerLabel(key) {
    if (key === 'space') return '大拇指';
    const left = 'qwertasdfgzxcvb';
    const right = 'yuiophjklnm';
    const map = {
      q: '左手小指', a: '左手小指', z: '左手小指',
      w: '左手无名指', s: '左手无名指', x: '左手无名指',
      e: '左手中指', d: '左手中指', c: '左手中指',
      r: '左手食指', f: '左手食指', v: '左手食指', t: '左手食指', g: '左手食指', b: '左手食指',
      y: '右手食指', h: '右手食指', n: '右手食指', u: '右手食指', j: '右手食指', m: '右手食指',
      i: '右手中指', k: '右手中指',
      o: '右手无名指', l: '右手无名指',
      p: '右手小指'
    };
    if (map[key]) return map[key];
    return left.includes(key) ? '左手' : right.includes(key) ? '右手' : '小手';
  }

  window.addEventListener('DOMContentLoaded', () => {
    window.typePet = new Game();
  });
})();
