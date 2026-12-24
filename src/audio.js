/* NRSound — 《霓虹疯流》 独立 WebAudio 音乐/音效模块（纯合成、零外部资源）
 * 风格：132 BPM 酸性狂欢 / 彩虹夜店 / 热带狂潮
 * 所有接口经 window.NRSound 暴露；无 WebAudio 时全部静默 no-op，不抛错。
 */
(function () {
  'use strict';

  var AC = window.AudioContext || window.webkitAudioContext;
  var BPM = 132;
  var BEAT = 60 / BPM;          // 0.4545s
  var SIXT = BEAT / 4;          // 16分音符 0.1136s
  var LOOKAHEAD = 0.12;         // 提前调度窗口
  var TICK_MS = 25;
  var MUTE_KEY = 'neonRaftMuted_v1';
  var MASTER_LEVEL = 0.62;

  // ---- 状态 ----
  var ctx = null;
  var ready = false;
  var master = null, comp = null, limiter = null;
  var musicMix = null, toneFilter = null, musicGain = null;
  var sfxBus = null, delay = null, delaySend = null, delayFb = null, delayOut = null;
  var noiseBuf = null;

  var muted = false;
  try { muted = localStorage.getItem(MUTE_KEY) === '1'; } catch (e) {}

  var timer = null;
  var fadeOutTimer = null;
  var nextNoteTime = 0;
  var step = 0;
  var musicOn = false;
  var ducked = false;
  var playing = true;
  var intensity = 0;
  var boosting = false;
  var lastToneMs = 0;

  // ---- 编曲数据 ----
  // 8 小节循环（A 小调 / 弗里几亚色彩）
  var BASS_ROOTS = [55.00, 55.00, 65.41, 73.42, 55.00, 55.00, 87.31, 82.41]; // A1 A1 C2 D2 A1 A1 F2 E2
  // 16 步贝斯型：根音偏移半音（null=休止）
  var BASS_PATTERN = [0, 0, null, 12, 0, null, 1, 0, 0, 12, null, 0, 1, null, 10, 12];
  var BASS_ACCENT = [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0];
  var BASS_SLIDE = [0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0];

  // 高音 square arp（A 小调五声音阶：A C D E G）
  var ARP_A = [0, 7, 12, 7, 5, 12, 17, 5, 0, 10, 12, 15, 7, 12, 19, 10];
  var ARP_B = [12, 7, 0, 7, 15, 12, 7, 12, 17, 12, 10, 7, 19, 15, 12, 10];
  // 吃珠音阶（五声音阶半音偏移）
  var ORB_SCALE = [0, 3, 5, 7, 10, 12, 15, 17, 19, 22, 24, 27, 29, 31, 34, 36];

  // ---- 工具 ----
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function nowMs() { return (window.performance && performance.now) ? performance.now() : Date.now(); }

  function persistMute() {
    try { localStorage.setItem(MUTE_KEY, muted ? '1' : '0'); } catch (e) {}
  }

  function applyMasterGain() {
    if (!ctx || !master) return;
    try {
      var t = ctx.currentTime;
      master.gain.cancelScheduledValues(t);
      master.gain.setTargetAtTime(muted ? 0 : MASTER_LEVEL, t, 0.015);
    } catch (e) {}
  }

  function updateMusicVol(tc) {
    if (!ctx || !musicGain) return;
    var target = (ducked || !playing) ? 0.16 : 1.0;
    try {
      musicGain.gain.setTargetAtTime(musicOn ? target : 0.0001, ctx.currentTime, tc || 0.07);
    } catch (e) {}
  }

  // ---- 初始化 ----
  function buildGraph() {
    master = ctx.createGain();
    master.gain.value = muted ? 0 : MASTER_LEVEL;

    comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 18;
    comp.ratio.value = 8;
    comp.attack.value = 0.004;
    comp.release.value = 0.2;

    limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -5;
    limiter.knee.value = 4;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.001;
    limiter.release.value = 0.08;

    master.connect(comp);
    comp.connect(limiter);
    limiter.connect(ctx.destination);

    sfxBus = ctx.createGain();
    sfxBus.gain.value = 0.9;
    sfxBus.connect(master);

    musicMix = ctx.createGain();
    musicMix.gain.value = 1;

    toneFilter = ctx.createBiquadFilter();
    toneFilter.type = 'lowpass';
    toneFilter.frequency.value = 1400;
    toneFilter.Q.value = 0.8;

    musicGain = ctx.createGain();
    musicGain.gain.value = 0.0001;

    musicMix.connect(toneFilter);
    toneFilter.connect(musicGain);
    musicGain.connect(master);

    // 附点八分延迟（给 arp 空间感）
    delay = ctx.createDelay(1.0);
    delay.delayTime.value = SIXT * 3; // ~0.341s
    delaySend = ctx.createGain();
    delaySend.gain.value = 0.5;
    delayFb = ctx.createGain();
    delayFb.gain.value = 0.3;
    delayOut = ctx.createGain();
    delayOut.gain.value = 0.5;

    delaySend.connect(delay);
    delay.connect(delayFb);
    delayFb.connect(delay);
    delay.connect(delayOut);
    delayOut.connect(musicMix);

    // 1 秒白噪声缓冲
    var len = Math.floor(ctx.sampleRate * 1.0);
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    var data = noiseBuf.getChannelData(0);
    for (var i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

    ready = true;
  }

  function ensure() {
    if (!AC) return false;
    try {
      if (!ctx) {
        ctx = new AC();
        buildGraph();
      }
      if (ctx.state === 'suspended') {
        var p = ctx.resume();
        if (p && p.catch) p.catch(function () {});
      }
      return ready;
    } catch (e) {
      ready = false;
      return false;
    }
  }

  // ---- 基础发声构件 ----
  function noiseHit(t, dur, ftype, f0, f1, q, peak, dest, attack) {
    var src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    var flt = ctx.createBiquadFilter();
    flt.type = ftype;
    flt.frequency.setValueAtTime(Math.max(20, f0), t);
    if (f1 && f1 !== f0) {
      flt.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    }
    flt.Q.value = q || 0.7;
    var g = ctx.createGain();
    var atk = attack || 0.004;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(flt);
    flt.connect(g);
    g.connect(dest || sfxBus);
    src.start(t, Math.random() * 0.25);
    src.stop(t + dur + 0.05);
  }

  // ---- 鼓组 ----
  function kick(t, vel) {
    var o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(158, t);
    o.frequency.exponentialRampToValueAtTime(46, t + 0.1);
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.92 * (vel || 1), t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
    o.connect(g);
    g.connect(musicMix);
    o.start(t);
    o.stop(t + 0.28);
    // 击打头
    noiseHit(t, 0.03, 'lowpass', 2600, 800, 0.7, 0.08 * (vel || 1), musicMix, 0.002);
  }

  function clap(t, vel) {
    var v = vel || 1;
    noiseHit(t, 0.16, 'bandpass', 1800, 1300, 1.1, 0.32 * v, musicMix, 0.005);
    noiseHit(t + 0.014, 0.14, 'bandpass', 2400, 1900, 1.0, 0.2 * v, musicMix, 0.005);
    var o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(195, t);
    o.frequency.exponentialRampToValueAtTime(125, t + 0.07);
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.16 * v, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    o.connect(g);
    g.connect(musicMix);
    o.start(t);
    o.stop(t + 0.1);
  }

  function openHat(t, vel) {
    noiseHit(t, 0.15, 'highpass', 7200, 6800, 0.8, 0.1 * (vel || 1), musicMix, 0.004);
  }

  function closedHat(t, vel) {
    noiseHit(t, 0.045, 'highpass', 8500, 8000, 0.8, 0.055 * (vel || 1), musicMix, 0.002);
  }

  // ---- Acid 贝斯 ----
  function bassNote(t, freq, dur, accent, slideFrom) {
    var o = ctx.createOscillator();
    o.type = 'sawtooth';
    if (slideFrom) {
      o.frequency.setValueAtTime(slideFrom, t);
      o.frequency.exponentialRampToValueAtTime(freq, t + dur * 0.55);
    } else {
      o.frequency.setValueAtTime(freq, t);
    }

    var f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    var p = intensity;
    var boost = boosting ? 1 : 0;
    f.Q.value = clamp(10 + (accent ? 7 : 0) + p * 4 + boost * 4, 6, 24);
    var base = 170 + p * 520 + boost * 420;
    var top = base + (accent ? 1900 + p * 1300 + boost * 900 : 650 + p * 1000 + boost * 600);
    f.frequency.setValueAtTime(Math.min(9000, top), t);
    f.frequency.exponentialRampToValueAtTime(Math.max(70, base), t + dur * 0.92);

    var g = ctx.createGain();
    var peak = (accent ? 0.27 : 0.19) + boost * 0.02;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.96);

    o.connect(f);
    f.connect(g);
    g.connect(musicMix);
    o.start(t);
    o.stop(t + dur + 0.03);
  }

  // ---- Square Arp ----
  function arpNote(t, freq, level, dur) {
    var o = ctx.createOscillator();
    o.type = 'square';
    o.frequency.setValueAtTime(freq, t);

    var f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 3600 + intensity * 2600 + (boosting ? 1400 : 0);
    f.Q.value = 1.2;

    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, level), t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + (dur || 0.13));

    o.connect(f);
    f.connect(g);
    g.connect(musicMix);
    g.connect(delaySend);
    o.start(t);
    o.stop(t + (dur || 0.13) + 0.03);
  }

  // ---- 调度 ----
  function scheduleStep(s, t) {
    var absBar = Math.floor(s / 16);
    var bar = absBar % 8;
    var i = s % 16;
    var p = intensity;
    var boost = boosting;

    // 四拍底鼓
    if (i % 4 === 0) kick(t, 1);
    // 2、4 拍拍手
    if (i === 4 || i === 12) clap(t, 1);
    // 反拍开镲
    if (i % 4 === 2) openHat(t, 0.8 + p * 0.3);
    // 高能量时补 16 分闭镲
    if ((p > 0.2 || boost) && (i % 2 === 1)) closedHat(t, 0.3 + p * 0.6 + (boost ? 0.15 : 0));
    // 4/8 小节尾小加花
    if ((bar === 3 || bar === 7) && i >= 12) clap(t, 0.45 + 0.15 * (i - 12));

    // Acid bassline
    var semi = BASS_PATTERN[i];
    if (semi !== null) {
      var root = BASS_ROOTS[bar];
      var f = root * Math.pow(2, semi / 12);
      var acc = BASS_ACCENT[i] === 1;
      var dur = (acc ? 0.78 : 0.96) * SIXT;
      var from = null;
      if (BASS_SLIDE[i]) from = f * Math.pow(2, -2 / 12);
      bassNote(t, f, dur, acc, from);
    }

    // 高音 square arp（A 小调五声音阶）
    var pat = (bar >= 4) ? ARP_B : ARP_A;
    var off = pat[i];
    if (bar < 2 && (i % 2 === 1)) off = null; // 前两小节稀疏，后段更密
    if (off !== null) {
      var freq = 440 * Math.pow(2, off / 12);
      var level = (0.05 + p * 0.032) * (boost ? 1.35 : 1);
      if (bar < 2) level *= 0.8;
      arpNote(t, freq, level, 0.12);
    }
  }

  function scheduler() {
    if (!ctx || !musicOn) return;
    var now = ctx.currentTime;

    // 标签页失焦/后台节流恢复：快进跳过积压步，避免同时爆出一串音
    if (nextNoteTime < now - 0.06) {
      var behind = now - nextNoteTime;
      var skip = Math.floor(behind / SIXT);
      if (skip > 0) {
        step += skip;
        nextNoteTime += skip * SIXT;
      }
      if (nextNoteTime < now) {
        nextNoteTime = now + 0.05;
      }
    }

    var guard = 0;
    while (nextNoteTime < now + LOOKAHEAD && guard++ < 8) {
      if (!muted) {
        try { scheduleStep(step, nextNoteTime); } catch (e) {}
      }
      nextNoteTime += SIXT;
      step++;
    }
  }

  function applyTone(force) {
    if (!ctx || !toneFilter) return;
    var ms = nowMs();
    if (!force && ms - lastToneMs < 55) return;
    lastToneMs = ms;
    var p = clamp(intensity, 0, 1);
    var cutoff = Math.min(18000, 1300 + 7200 * p + (boosting ? 5500 : 0));
    var q = 0.8 + 1.4 * p + (boosting ? 1.4 : 0);
    var t = ctx.currentTime;
    try {
      toneFilter.frequency.setTargetAtTime(cutoff, t, 0.12);
      toneFilter.Q.setTargetAtTime(q, t, 0.12);
    } catch (e) {}
  }

  // ---- 音乐控制 ----
  function startMusic() {
    if (!ensure()) return;
    if (fadeOutTimer) { clearTimeout(fadeOutTimer); fadeOutTimer = null; }
    ducked = false;
    if (timer !== null) {
      // 调度器已存在：恢复音量
      musicOn = true;
      updateMusicVol(0.1);
      return;
    }
    musicOn = true;
    step = 0;
    nextNoteTime = ctx.currentTime + 0.09;
    try {
      var g = musicGain.gain;
      var t = ctx.currentTime;
      g.cancelScheduledValues(t);
      g.setValueAtTime(0.0001, t);
      g.setTargetAtTime((ducked || !playing) ? 0.16 : 1.0, t, 0.1);
    } catch (e) {}
    applyTone(true);
    scheduler();
    timer = setInterval(scheduler, TICK_MS);
  }

  function duckMusic() {
    ducked = true;
    updateMusicVol(0.08);
  }

  function resumeMusic() {
    ducked = false;
    playing = true;
    if (musicOn) updateMusicVol(0.1);
  }

  function haltMusic() {
    musicOn = false;
    if (timer !== null) {
      clearInterval(timer);
      timer = null;
    }
    if (!ctx || !musicGain) return;
    var now = ctx.currentTime;
    try {
      var g = musicGain.gain;
      var cur = Math.max(0.0001, g.value);
      g.cancelScheduledValues(now);
      g.setValueAtTime(cur, now);
      g.linearRampToValueAtTime(0.0001, now + 0.22);
    } catch (e) {}
    if (fadeOutTimer) clearTimeout(fadeOutTimer);
    fadeOutTimer = setTimeout(function () {
      fadeOutTimer = null;
      if (!musicOn && ctx && musicGain) {
        try { musicGain.gain.setValueAtTime(0.0001, ctx.currentTime); } catch (e) {}
      }
    }, 380);
  }

  function setIntensity(p, boost, play) {
    var changed = false;
    if (typeof p === 'number' && isFinite(p)) {
      var np = clamp(p, 0, 1);
      if (Math.abs(np - intensity) > 0.004) { intensity = np; changed = true; }
    }
    var nb = !!boost;
    if (nb !== boosting) { boosting = nb; changed = true; }
    if (typeof play === 'boolean' && play !== playing) {
      playing = play;
      changed = true;
      updateMusicVol(0.08);
    }
    if (changed && ctx) applyTone();
  }

  function setMuted(m) {
    muted = !!m;
    persistMute();
    applyMasterGain();
  }

  function toggleMute() {
    muted = !muted;
    persistMute();
    applyMasterGain();
    return muted;
  }

  function isMuted() { return muted; }

  // ---- 音效 ----
  function canSfx() {
    return ready && ctx && !muted;
  }

  function orb(index) {
    if (!canSfx()) return;
    try {
      var idx = Math.max(0, Math.floor(index || 0));
      var semi = ORB_SCALE[Math.min(idx, ORB_SCALE.length - 1)];
      var f = 587.33 * Math.pow(2, Math.min(24, semi) / 12);
      var t = ctx.currentTime + 0.002;

      var o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.setValueAtTime(f, t);
      o.frequency.exponentialRampToValueAtTime(f * 1.04, t + 0.09);

      var o2 = ctx.createOscillator();
      o2.type = 'sine';
      o2.frequency.setValueAtTime(f * 2, t);

      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.17, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);

      var g2 = ctx.createGain();
      g2.gain.value = 0.3;
      o.connect(g);
      o2.connect(g2);
      g2.connect(g);
      g.connect(sfxBus);

      o.start(t); o2.start(t);
      o.stop(t + 0.18); o2.stop(t + 0.18);
    } catch (e) {}
  }

  function near() {
    if (!canSfx()) return;
    try {
      var t = ctx.currentTime + 0.002;
      // 噪声扫频 whoosh：先升后降
      var src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      var flt = ctx.createBiquadFilter();
      flt.type = 'bandpass';
      flt.Q.value = 1.4;
      flt.frequency.setValueAtTime(420, t);
      flt.frequency.exponentialRampToValueAtTime(2800, t + 0.1);
      flt.frequency.exponentialRampToValueAtTime(700, t + 0.26);
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.22, t + 0.07);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.27);
      src.connect(flt); flt.connect(g); g.connect(sfxBus);
      src.start(t, Math.random() * 0.2);
      src.stop(t + 0.3);
      // 轻微低频掠过
      var o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(240, t);
      o.frequency.exponentialRampToValueAtTime(520, t + 0.14);
      var og = ctx.createGain();
      og.gain.setValueAtTime(0.0001, t);
      og.gain.exponentialRampToValueAtTime(0.05, t + 0.06);
      og.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      o.connect(og); og.connect(sfxBus);
      o.start(t); o.stop(t + 0.24);
    } catch (e) {}
  }

  function hit() {
    if (!canSfx()) return;
    try {
      var t = ctx.currentTime + 0.002;
      // 沉闷重击
      var o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(135, t);
      o.frequency.exponentialRampToValueAtTime(38, t + 0.2);
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.68, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
      o.connect(g); g.connect(sfxBus);
      o.start(t); o.stop(t + 0.36);

      noiseHit(t, 0.17, 'lowpass', 620, 180, 0.8, 0.32, sfxBus, 0.003);
      noiseHit(t, 0.04, 'bandpass', 1400, 900, 1.0, 0.16, sfxBus, 0.002);
    } catch (e) {}
  }

  function smash() {
    if (!canSfx()) return;
    try {
      var t = ctx.currentTime + 0.002;
      noiseHit(t, 0.2, 'bandpass', 2600, 1000, 0.9, 0.34, sfxBus, 0.003);
      noiseHit(t + 0.01, 0.13, 'highpass', 4200, 3800, 0.7, 0.18, sfxBus, 0.003);
      noiseHit(t + 0.04, 0.14, 'bandpass', 1500, 700, 1.0, 0.14, sfxBus, 0.004);

      var o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.setValueAtTime(175, t);
      o.frequency.exponentialRampToValueAtTime(58, t + 0.16);
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.34, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
      o.connect(g); g.connect(sfxBus);
      o.start(t); o.stop(t + 0.22);
    } catch (e) {}
  }

  function boost() {
    if (!canSfx()) return;
    try {
      var t = ctx.currentTime + 0.002;
      // 上扬 riser
      var o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(180, t);
      o.frequency.exponentialRampToValueAtTime(1480, t + 0.42);
      var f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.Q.value = 6;
      f.frequency.setValueAtTime(500, t);
      f.frequency.exponentialRampToValueAtTime(5200, t + 0.4);
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.2, t + 0.05);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.48);
      o.connect(f); f.connect(g); g.connect(sfxBus);
      o.start(t); o.stop(t + 0.5);

      var src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      var nf = ctx.createBiquadFilter();
      nf.type = 'highpass';
      nf.frequency.setValueAtTime(600, t);
      nf.frequency.exponentialRampToValueAtTime(5200, t + 0.42);
      var ng = ctx.createGain();
      ng.gain.setValueAtTime(0.0001, t);
      ng.gain.exponentialRampToValueAtTime(0.13, t + 0.08);
      ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.46);
      src.connect(nf); nf.connect(ng); ng.connect(sfxBus);
      src.start(t, Math.random() * 0.2);
      src.stop(t + 0.5);
    } catch (e) {}
  }

  function deny() {
    if (!canSfx()) return;
    try {
      var t0 = ctx.currentTime + 0.002;
      var tones = [165, 124];
      for (var k = 0; k < 2; k++) {
        var t = t0 + k * 0.115;
        var o = ctx.createOscillator();
        o.type = 'square';
        o.frequency.setValueAtTime(tones[k], t);
        var f = ctx.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.value = 820;
        f.Q.value = 2;
        var g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.17, t + 0.005);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.095);
        o.connect(f); f.connect(g); g.connect(sfxBus);
        o.start(t); o.stop(t + 0.11);
      }
    } catch (e) {}
  }

  function count() {
    if (!canSfx()) return;
    try {
      var t = ctx.currentTime + 0.002;
      var o = ctx.createOscillator();
      o.type = 'square';
      o.frequency.setValueAtTime(659.25, t);
      var f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 2400;
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.17, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
      o.connect(f); f.connect(g); g.connect(sfxBus);
      o.start(t); o.stop(t + 0.13);
    } catch (e) {}
  }

  function go() {
    if (!canSfx()) return;
    try {
      var t = ctx.currentTime + 0.002;
      var freqs = [880, 1318.51];
      for (var k = 0; k < freqs.length; k++) {
        var o = ctx.createOscillator();
        o.type = 'square';
        o.frequency.setValueAtTime(freqs[k], t);
        var f = ctx.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.value = 4200;
        var g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(k === 0 ? 0.16 : 0.12, t + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);
        o.connect(f); f.connect(g); g.connect(sfxBus);
        o.start(t); o.stop(t + 0.4);
      }
      noiseHit(t, 0.25, 'bandpass', 3000, 5200, 1.2, 0.1, sfxBus, 0.01);
    } catch (e) {}
  }

  function win() {
    if (!canSfx()) return;
    try {
      var t0 = ctx.currentTime + 0.002;
      var seq = [
        { f: 440.00, at: 0.00, d: 0.12 },
        { f: 554.37, at: 0.11, d: 0.12 },
        { f: 659.25, at: 0.22, d: 0.12 },
        { f: 880.00, at: 0.34, d: 0.55 }
      ];
      for (var k = 0; k < seq.length; k++) {
        var s = seq[k];
        var t = t0 + s.at;
        var o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.setValueAtTime(s.f, t);
        var o2 = ctx.createOscillator();
        o2.type = 'square';
        o2.frequency.setValueAtTime(s.f, t);
        o2.detune.value = 6;
        var f = ctx.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.setValueAtTime(2600, t);
        f.frequency.exponentialRampToValueAtTime(1500, t + s.d);
        f.Q.value = 1.2;
        var g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.16, t + 0.015);
        g.gain.setValueAtTime(0.16, t + Math.max(0.02, s.d - 0.07));
        g.gain.exponentialRampToValueAtTime(0.0001, t + s.d + 0.06);
        var og = ctx.createGain();
        og.gain.value = 0.35;
        o.connect(f);
        o2.connect(og);
        og.connect(f);
        f.connect(g);
        g.connect(sfxBus);
        o.start(t); o2.start(t);
        o.stop(t + s.d + 0.1); o2.stop(t + s.d + 0.1);
      }
    } catch (e) {}
  }

  function fail(reason) {
    if (!canSfx()) return;
    try {
      var t = ctx.currentTime + 0.002;
      if (reason === 'timeout') {
        // 超时：缓慢下坠 + 低通收窄
        var o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.setValueAtTime(349.23, t);
        o.frequency.exponentialRampToValueAtTime(82.41, t + 0.8);
        var f = ctx.createBiquadFilter();
        f.type = 'lowpass';
        f.Q.value = 3;
        f.frequency.setValueAtTime(2000, t);
        f.frequency.exponentialRampToValueAtTime(260, t + 0.8);
        var g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.22, t + 0.02);
        g.gain.setValueAtTime(0.22, t + 0.55);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.95);
        o.connect(f); f.connect(g); g.connect(sfxBus);
        o.start(t); o.stop(t + 0.98);
      } else {
        // capsize / 其他：带摇晃的落水滑音 + 水花
        var o2 = ctx.createOscillator();
        o2.type = 'sine';
        o2.frequency.setValueAtTime(523.25, t);
        o2.frequency.exponentialRampToValueAtTime(98, t + 0.65);
        var lfo = ctx.createOscillator();
        lfo.type = 'sine';
        lfo.frequency.setValueAtTime(11, t);
        var lfoG = ctx.createGain();
        lfoG.gain.setValueAtTime(28, t);
        lfoG.gain.exponentialRampToValueAtTime(6, t + 0.6);
        lfo.connect(lfoG);
        lfoG.connect(o2.frequency);
        var g2 = ctx.createGain();
        g2.gain.setValueAtTime(0.0001, t);
        g2.gain.exponentialRampToValueAtTime(0.22, t + 0.02);
        g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.75);
        o2.connect(g2); g2.connect(sfxBus);
        o2.start(t); lfo.start(t);
        o2.stop(t + 0.78); lfo.stop(t + 0.78);
        noiseHit(t + 0.02, 0.32, 'lowpass', 1800, 380, 0.9, 0.1, sfxBus, 0.03);
      }
    } catch (e) {}
  }

  function click() {
    if (!canSfx()) return;
    try {
      var t = ctx.currentTime + 0.002;
      var o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.setValueAtTime(1046.5, t);
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.1, t + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
      o.connect(g); g.connect(sfxBus);
      o.start(t); o.stop(t + 0.06);
      noiseHit(t, 0.02, 'highpass', 4000, 4000, 0.7, 0.04, sfxBus, 0.002);
    } catch (e) {}
  }

  // ---- 导出 ----
  window.NRSound = {
    ensure: ensure,
    startMusic: startMusic,
    duckMusic: duckMusic,
    resumeMusic: resumeMusic,
    haltMusic: haltMusic,
    setIntensity: setIntensity,
    toggleMute: toggleMute,
    setMuted: setMuted,
    isMuted: isMuted,
    orb: orb,
    near: near,
    hit: hit,
    smash: smash,
    boost: boost,
    deny: deny,
    count: count,
    go: go,
    win: win,
    fail: fail,
    click: click
  };
})();
