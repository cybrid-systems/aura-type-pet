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
      this.keyboard = new TP.SoftKeyboard(TP.$('#keyboard'), (key, shift) => this.pressKey(key, shift));
      this.scene.setBottomInset(this.keyboard.H + 26);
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
      this.minWaveMs = 700;
      this.waveStartedAt = 0;
      this.waveEndTimer = 0;
      this.waveEndRetryTimer = 0;
      this.waveEndWaitTimer = 0;
      this.waveEndRetries = 0;
      this.pendingKeys = 0;
      this.nextCarnival = 20;
      this.inBoss = false;
      this.boss = null;
      this.bossLetters = [];
      this.bossIndex = 0;
      this.bossHits = 0;
      this.bossRequired = 4;
      this.bossStart = 0;
      this.bossTimeoutSent = false;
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
      const openMap = () => {
        this.sound.ensure();
        this.sound.click();
        this.renderStageMap();
        TP.$('#map-screen').classList.remove('hidden');
      };
      TP.$('#map-btn').addEventListener('click', openMap);
      TP.$('#map-btn2').addEventListener('click', openMap);
      TP.$('#map-close').addEventListener('click', () => {
        TP.$('#map-screen').classList.add('hidden');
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
        if (this.playing && this.roundStart && !this.roundEnding && !this.inBoss &&
            Date.now() - this.roundStart > 125000) {
          this.endRound('time');
        }
        if (this.inBoss && !this.bossTimeoutSent && Date.now() - this.bossStart > this.bossLimitMs) {
          this.bossTimeoutSent = true;
          this.command({ type: 'boss_event', round_id: this.roundId, action: 'timeout' });
          TP.$('#boss-tip').textContent = 'Boss 翻个身继续睡，下次再来叫醒它吧。';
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
      const opts = Object.assign({}, options || {});
      if (!opts.signal && typeof AbortSignal !== 'undefined' && AbortSignal.timeout) {
        opts.signal = AbortSignal.timeout(5000);
      }
      const res = await fetch(path, opts);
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
      this.nextCarnival = 20;
      this.waveStartedAt = 0;
      this.inBoss = false;
      this.boss = null;
      this.bossHits = 0;
      this.endAttempts = 0;
      this.parentOpen = false;
      this.roundPausedAt = 0;
      this.lastReward = null;
      this.lastSummaryRound = null;
      window.clearTimeout(this.waveEndTimer);
      window.clearTimeout(this.statePollTimer);
      window.clearTimeout(this.startTimer);
      TP.$('#boss-panel').classList.add('hidden');
      this.keyboard.setBossTarget(null);
      this.scene.resetRound();
      this.scene.setStage(this.profile.stage || 1);
      this.scene.setPet(this.profile.pet);
      TP.$('#star-count').textContent = '0';
      this.roundStartAttempts = 0;
      window.clearTimeout(this.waveEndTimer);
      window.clearTimeout(this.waveEndRetryTimer);
      window.clearTimeout(this.waveEndWaitTimer);
      window.clearTimeout(this.statePollTimer);
      this.waveEndRetries = 0;
      this.pendingKeys = 0;
      this.net.connect();
      this.tryStartRound();
    }

    handlePlan(msg) {
      if (!msg || !msg.round_id) return;
      if (this.wavePlan && this.wavePlan.round_id === msg.round_id &&
          this.wavePlan.wave === msg.wave) return;
      this.roundId = msg.round_id;
      this.wavePlan = msg;
      this.playing = true;
      this.roundStartAttempts = 0;
      window.clearTimeout(this.startTimer);
      window.clearTimeout(this.waveEndTimer);
      window.clearTimeout(this.waveEndRetryTimer);
      window.clearTimeout(this.waveEndWaitTimer);
      this.waveEndRetries = 0;
      if (!this.roundStart) this.roundStart = Date.now();
      this.waveStartedAt = Date.now();
      this.scene.setStage(msg.stage || this.profile.stage || 1);
      if (msg.rule) this.scene.ruleUpdate({
        speed: msg.rule.speed,
        weak_key_size: msg.rule.weak_key_size
      });
      this.scene.startWave(msg);
      TP.$('#stage-name').textContent = TP.stageName(msg.stage || this.profile.stage);
    }

    scheduleStatePoll(rid, wait) {
      if (!rid) return;
      window.clearTimeout(this.statePollTimer);
      this.statePollTimer = window.setTimeout(() => this.pollRoundState(rid), wait || 1500);
    }

    async pollLatestState(attempt) {
      try {
        const st = await this.api('/api/round/latest');
        this.applyState(st);
        if (!this.playing && !this.inBoss && attempt < 4) {
          window.setTimeout(() => this.pollLatestState(attempt + 1), 1200);
        }
      } catch (e) {
        if (attempt < 4) window.setTimeout(() => this.pollLatestState(attempt + 1), 1400);
      }
    }

    async pollRoundState(rid) {
      if (!rid) return;
      try {
        const st = await this.api('/api/round/state?round_id=' + encodeURIComponent(rid));
        this.applyState(st);
      } catch (e) {
        /* 断线时静默，WebSocket 会自己重连 */
      }
    }

    applyState(st) {
      if (!st || !st.ok) return;
      if (st.phase === 'finished' && st.summary) {
        if (this.lastSummaryRound !== st.summary.round_id) this.showSummary(st.summary);
        return;
      }
      if (st.phase === 'boss' && st.boss) {
        if (!this.inBoss) this.startBoss(st.boss);
        else {
          this.bossHits = st.boss.hits || this.bossHits;
          this.updateBossPanel();
        }
        if (!this.roundEnding) this.roundEnding = true;
        return;
      }
      if (st.phase === 'playing' && st.plan) {
        if (!this.wavePlan || st.plan.round_id !== this.roundId || st.plan.wave > this.wavePlan.wave) {
          this.handlePlan(st.plan);
        }
        if (this.roundEnding && !this.inBoss && this.endAttempts < 3) {
          this.endAttempts += 1;
          this.command({ type: 'round_end', round_id: st.plan.round_id, reason: 'retry' });
          this.scheduleStatePoll(st.plan.round_id, 1500);
        } else if (!this.roundEnding) {
          this.scheduleStatePoll(st.plan.round_id, 1800);
        }
      }
    }

    tryStartRound() {
      if (this.playing) return;
      window.clearTimeout(this.startTimer);
      this.roundStartAttempts = (this.roundStartAttempts || 0) + 1;
      this.command({ type: 'round_start' }).then(() => {
        if (this.playing) return;
        this.pollLatestState(0);
        if (this.roundStartAttempts < 4) {
          this.toast('再等一下下，泡泡正在飘过来…');
          this.startTimer = window.setTimeout(() => this.tryStartRound(), 1200);
        }
      });
    }

    onWaveDone(plan) {
      if (!this.playing || this.roundEnding) return;
      const last = plan && plan.has_more === false;
      const elapsed = Date.now() - (this.waveStartedAt || Date.now());
      const wait = Math.max(0, this.minWaveMs - elapsed);
      const roundElapsed = this.roundStart ? Date.now() - this.roundStart : 0;
      window.clearTimeout(this.waveEndTimer);
      if (roundElapsed > 115000) {
        this.endRound('time');
        return;
      }
      if (last && roundElapsed + wait > 122000) {
        this.endRound('time');
        return;
      }
      if (wait > 1200) this.showHint('小手真快，等下一波泡泡排好队～');
      this.waveEndTimer = window.setTimeout(() => {
        this.waitKeysThen(() => {
          if (!this.playing || this.roundEnding) return;
          if (last) this.endRound('done');
          else {
            this.command({ type: 'wave_end', round_id: this.roundId, wave: plan.wave });
            this.scheduleStatePoll(this.roundId, 1400);
            this.scheduleWaveRetry(plan.wave);
          }
        });
      }, wait);
    }

    waitKeysThen(fn, tries = 40) {
      if (this.pendingKeys > 0 && tries > 0) {
        this.waveEndWaitTimer = window.setTimeout(() => this.waitKeysThen(fn, tries - 1), 50);
        return;
      }
      fn();
    }

    scheduleWaveRetry(wave) {
      window.clearTimeout(this.waveEndRetryTimer);
      if (this.waveEndRetries >= 2) return;
      this.waveEndRetries += 1;
      this.waveEndRetryTimer = window.setTimeout(() => {
        if (!this.playing || this.roundEnding) return;
        if (this.wavePlan && this.wavePlan.wave !== wave) return;
        this.command({ type: 'wave_end', round_id: this.roundId, wave });
        this.scheduleStatePoll(this.roundId, 800);
        this.scheduleWaveRetry(wave);
      }, 1600);
    }

    endRound(reason) {
      if (!this.playing || this.roundEnding) return;
      this.roundEnding = true;
      this.endAttempts = 1;
      this.command({ type: 'round_end', round_id: this.roundId, reason });
      this.scheduleStatePoll(this.roundId, 1400);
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
      if (this.stars >= this.nextCarnival) {
        this.nextCarnival += 20;
        this.scene.carnival(performance.now());
        this.sound.rainbow();
        this.toast('彩虹狂欢！泡泡变慢了，和小宠物一起飞一会儿。');
      }
    }

    onMiss() {
      this.sound.miss();
      this.combo = 0;
    }

    setParentOpen(open) {
      if (open && !this.parentOpen) {
        this.parentOpen = true;
        this.roundPausedAt = Date.now();
      } else if (!open && this.parentOpen) {
        this.parentOpen = false;
        if (this.roundPausedAt && this.roundStart) {
          this.roundStart += Date.now() - this.roundPausedAt;
        }
        this.roundPausedAt = 0;
      }
    }

    onKeyDown(e) {
      const gateOpen = !TP.$('#parent-screen').classList.contains('hidden') ||
                       !TP.$('#parent-gate').classList.contains('hidden');
      if (gateOpen) return;
      if (!this.playing && !this.inBoss) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      let key = null;
      if (e.key === ' ' || e.code === 'Space') key = 'space';
      else if (e.key.length === 1 && /[a-zA-Z]/.test(e.key)) key = e.key.toLowerCase();
      if (!key) return;
      e.preventDefault();
      this.sound.ensure();
      this.keyboard.pressVisual(key);
      this.pressKey(key, e.shiftKey);
    }

    pressKey(key, shift) {
      if (this.inBoss) {
        this.bossKey(key);
        return;
      }
      if (!this.playing) return;
      const now = performance.now();
      const action = this.scene.key(key, shift);
      if (!action) return;
      const wallNow = Date.now();
      const shown = bubbleShownAt(action.bubble, now);
      this.pendingKeys += 1;
      this.command({
        type: 'key_event',
        round_id: this.roundId,
        bubble_id: action.bubble.data.id,
        expected: action.expected,
        pressed: key,
        shift: !!shift,
        shown_at_ms: shown,
        pressed_at_ms: wallNow
      }).finally(() => { this.pendingKeys = Math.max(0, this.pendingKeys - 1); });
      this.scene.applyKey(action, now);
      if (!action.hit) {
        const label = action.expected === 'space' ? '空格' : action.expected.toUpperCase();
        this.showHint('用' + fingerLabel(action.expected) + '轻轻按 ' + label + ' 哦');
      } else {
        this.hideHint();
      }
    }

    bossKey(key) {
      if (!this.inBoss || !this.bossLetters.length) return;
      const wanted = this.bossLetters[Math.min(this.bossIndex, this.bossLetters.length - 1)];
      if (key === 'space' || key !== wanted) {
        this.command({ type: 'boss_event', round_id: this.roundId, action: 'miss' });
        this.bossHits = 0;
        this.bossIndex = 0;
        this.updateBossPanel();
        this.sound.miss();
        const panel = TP.$('#boss-panel');
        panel.classList.remove('wobble');
        void panel.offsetWidth;
        panel.classList.add('wobble');
        this.showHint('Boss 翻了个身，连击重新开始，慢慢来。');
        return;
      }
      this.command({ type: 'boss_event', round_id: this.roundId, action: 'hit' });
      this.scheduleStatePoll(this.roundId, 1600);
      this.sound.hit();
      this.sound.combo(this.bossHits + 1);
      const panel = TP.$('#boss-panel');
      panel.classList.remove('happy');
      void panel.offsetWidth;
      panel.classList.add('happy');
      this.hideHint();
    }

    startBoss(msg) {
      window.clearTimeout(this.statePollTimer);
      if (this.inBoss && this.boss && this.boss.round_id === msg.round_id) return;
      this.inBoss = true;
      this.boss = msg;
      this.bossLetters = Array.isArray(msg.letters) && msg.letters.length ? msg.letters : ['f', 'j', 'd', 'k', 's', 'l'];
      this.bossIndex = 0;
      this.bossHits = 0;
      this.bossRequired = msg.required || 4;
      this.bossStart = Date.now();
      this.bossLimitMs = Math.max(5000, (msg.time_limit_s || 25) * 1000);
      this.bossTimeoutSent = false;
      this.roundEnding = true;
      this.scene.finishRound();
      this.scene.sleepy();
      TP.$('#boss-panel').classList.remove('hidden');
      TP.$('#boss-panel').classList.remove('happy', 'wobble');
      TP.$('#boss-tip').textContent = '连续按对 ' + this.bossRequired + ' 个字母，它就会醒来。';
      this.updateBossPanel();
      this.sound.click();
    }

    updateBossPanel() {
      const key = this.bossLetters[Math.min(this.bossIndex, this.bossLetters.length - 1)] || 'f';
      TP.$('#boss-target').textContent = key.toUpperCase();
      TP.$('#boss-count').textContent = this.bossHits + ' / ' + this.bossRequired;
      this.keyboard.setBossTarget(key);
      this.keyboard.targetFinger = TP.keyboardFinger(key);
    }

    updateRoundProgress() {
      if (!this.roundStart) {
        TP.$('#round-progress-fill').style.width = '0%';
        TP.$('#round-progress-flower').style.left = '0%';
        return;
      }
      const p = TP.clamp((Date.now() - this.roundStart) / 100000, 0, 1);
      const pct = (p * 100).toFixed(1) + '%';
      TP.$('#round-progress-fill').style.width = pct;
      TP.$('#round-progress-flower').style.left = pct;
    }

    onMessage(msg) {
      this.applyMessage(msg);
    }

    async command(msg) {
      try {
        const d = await this.api('/api/game/command', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(msg)
        });
        if (d && Array.isArray(d.messages)) this.handleMessages(d.messages);
        return d;
      } catch (e) {
        if (this.roundId) this.scheduleStatePoll(this.roundId, 900);
        return null;
      }
    }

    handleMessages(list) {
      (list || []).forEach((m) => this.applyMessage(m));
    }

    applyMessage(msg) {
      if (!msg || !msg.type) return;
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
        case 'round_plan':
          this.handlePlan(msg);
          break;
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
          this.loadProfile();
          TP.$('#map-btn').classList.add('pulse');
          window.setTimeout(() => TP.$('#map-btn').classList.remove('pulse'), 6000);
          break;
        case 'boss_start':
          this.startBoss(msg);
          break;
        case 'boss_feedback':
          if (typeof msg.hits === 'number') this.bossHits = msg.hits;
          if (typeof msg.required === 'number') this.bossRequired = msg.required;
          if (msg.hit) {
            this.sound.combo(this.bossHits);
            if (this.bossHits >= this.bossRequired) {
              this.keyboard.setBossTarget(null);
              TP.$('#boss-tip').textContent = 'Boss 睁开眼睛啦！';
            } else {
              this.bossIndex = Math.min(this.bossIndex + 1, this.bossLetters.length - 1);
              this.updateBossPanel();
            }
          } else {
            this.sound.miss();
            this.bossHits = 0;
            this.bossIndex = 0;
            this.updateBossPanel();
          }
          if (msg.message) this.showHint(msg.message);
          break;
        case 'reward':
          this.lastReward = msg.label || null;
          this.sound.boss();
          this.toast(msg.message || '获得新贴纸！');
          this.scene.celebrate(performance.now());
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
      window.clearTimeout(this.statePollTimer);
      this.lastSummaryRound = msg.round_id;
      this.playing = false;
      this.inBoss = false;
      this.roundEnding = true;
      this.roundStartAttempts = 0;
      window.clearTimeout(this.startTimer);
      window.clearTimeout(this.waveEndTimer);
      window.clearTimeout(this.waveEndRetryTimer);
      window.clearTimeout(this.waveEndWaitTimer);
      this.waveEndRetries = 0;
      TP.$('#boss-panel').classList.add('hidden');
      this.keyboard.setBossTarget(null);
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
      const stickerLine = msg.boss_woken
        ? (this.lastReward ? '叫醒 Boss 的奖励：' + this.lastReward + '，已经放进贴纸册。' : '叫醒 Boss 的奖励已经放进贴纸册。')
        : (improved.length ? '变熟练的小字母：' + improved.join('、') : '每个字母都在慢慢长大。');
      this.lastReward = null;
      TP.$('#summary-sticker').textContent = stickerLine;
      this.renderStageMap();
      TP.$('#summary-screen').classList.remove('hidden');
      this.sound.rainbow();
      this.roundStart = 0;
      this.wavePlan = null;
    }

    renderStageMap() {
      const host = TP.$('#stage-map');
      if (!host) return;
      const stages = Array.isArray(this.stages) && this.stages.length ? this.stages : [
        { number: 1, name: '小手找家', state: 'current', keys: ['f', 'j'] }
      ];
      host.textContent = '';
      stages.forEach((st) => {
        const node = document.createElement('div');
        node.className = 'stage-node ' + (st.state || 'locked');
        const orb = document.createElement('div');
        orb.className = 'stage-orb';
        orb.textContent = st.state === 'done' ? '★' : String(st.number);
        const name = document.createElement('div');
        name.className = 'stage-name';
        name.textContent = st.name || TP.stageName(st.number);
        const keys = document.createElement('div');
        keys.className = 'stage-keys';
        const ks = (st.keys || []).map((k) => k.toUpperCase()).join(' ');
        keys.textContent = st.state === 'locked' ? '还没解锁' : (ks || '准备好了');
        node.appendChild(orb);
        node.appendChild(name);
        node.appendChild(keys);
        host.appendChild(node);
      });
      if (this.profile.stage === 5) {
        const tip = document.createElement('div');
        tip.className = 'stage-keys';
        tip.style.gridColumn = '1 / -1';
        tip.style.marginTop = '8px';
        const weak = (this.profile.weak_keys || []).map((k) => k.toUpperCase()).join('、');
        tip.textContent = '今天的专属冒险：多练练 ' + (weak || '刚认识的字母') + '。';
        host.appendChild(tip);
      }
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
        this.scene.setBottomInset(this.keyboard.H + 26);
        if (!this.parentOpen) {
          this.scene.update(now);
          this.keyboard.update(this.scene, this.combo);
        }
        this.scene.draw(now);
        this.keyboard.draw(now);
        if (!this.parentOpen && this.playing && this.roundStart) {
          TP.$('#round-timer').textContent = TP.formatTime(Date.now() - this.roundStart);
          this.updateRoundProgress();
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
