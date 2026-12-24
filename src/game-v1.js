(() => {
  'use strict';

  /* ============================================================
   *  霓虹疯流 · 一分钟高贵
   *  竖屏 2D 漂流 / 60s 时间挑战 / 距离 + 成就结算
   * ============================================================ */

  const HERO_SRC = '__HERO_SRC__';
  const TARGET = 2400;
  const TIME_LIMIT = 60;
  const ACH_POINTS = 70;
  const GEM_GOAL = 20;
  const BOOST_MIN = 20;
  const BOOST_DRAIN = 38;
  const BOOST_ORB = 4;
  const BOOST_NEAR = 8;
  const BOOST_SMASH = 8;
  const BASE_SPEED_START = 38;
  const BASE_SPEED_END = 44;
  const BOOST_MULT = 1.55;
  const S_TIME = 10;
  const A_TIME = 3;
  const MAX_HULL = 4;
  const DEBUG = /(?:^|[?&])debug=1(?:&|$)/.test(location.search);
  const TAU = Math.PI * 2;
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const XLINK_NS = 'http://www.w3.org/1999/xlink';

  const C = {
    ink: '#170A33',
    deep: '#24065A',
    violet: '#6A1BFF',
    purple: '#3A0D91',
    pink: '#FF2D9B',
    hot: '#FF1F6D',
    orange: '#FF7A1A',
    yellow: '#FFE600',
    lime: '#B8FF1A',
    cyan: '#14E5FF',
    blue: '#166BFF',
    white: '#FFFDF5',
    cream: '#FFF2CC'
  };
  const RAINBOW = [C.pink, C.orange, C.yellow, C.lime, C.cyan, C.violet];

  const RATINGS = [
    { min: 0, title: '牛马失败者', emoji: '🥴', grade: 'F', line: '纯血牛马，建议回工位继续拉磨。' },
    { min: 450, title: '摸鱼漂移生', emoji: '🐟', grade: 'D', line: '水感还行，但野心只漂了半口气。' },
    { min: 1000, title: '癫疯实习生', emoji: '🌀', grade: 'C', line: '疯是疯了，方向还不太高贵。' },
    { min: 1700, title: '霓虹弄潮儿', emoji: '⚡', grade: 'B', line: '浪得很花，可惜终点没追上你。' },
    { min: 2250, title: '彩虹暴发户', emoji: '🌈', grade: 'A', line: '富得流油，就是慢了那么一步。' },
    { min: 2650, title: '无冕高贵种', emoji: '👑', grade: 'S', line: '只差一点点，高贵却已经溢出屏幕。' }
  ];
  const WIN_RATINGS = {
    S: { title: '天选高贵种', emoji: '👑', grade: 'S', line: '速度、珠光、疯值全部拉满，连闸门都为你鼓掌。' },
    A: { title: '彩虹暴发户', emoji: '🌈', grade: 'A', line: '高贵来得又快又猛，终点已被你染成彩虹。' },
    B: { title: '高贵通关者', emoji: '👑', grade: 'B', line: '闸门没关上——从今天起，你不再是被选择的物种。' }
  };
  const ACH_DEFS = [
    {
      id: 'gems', icon: 'ico-gem', name: '珠光宝气',
      detail: () => `高贵珠 ${Math.min(S.gems, 999)}/${GEM_GOAL}`,
      on: () => S.gems >= GEM_GOAL
    },
    {
      id: 'near', icon: 'ico-near', name: '贴脸大师',
      detail: () => `贴脸 ${S.near}/6`,
      on: () => S.near >= 6
    },
    {
      id: 'smash', icon: 'ico-smash', name: '绩效粉碎机',
      detail: () => `开疯撞碎 ${S.smash}/3`,
      on: () => S.smash >= 3
    },
    {
      id: 'clean', icon: 'ico-clean', name: '琉璃不坏',
      detail: () => S.hits === 0
        ? (S.dist >= 600 ? `零碰撞 · 已漂 ${Math.floor(S.dist)}m` : `零碰撞 · ${Math.floor(S.dist)}/600m`)
        : `撞了 ${S.hits} 次，船体有伤`,
      on: () => S.hits === 0 && S.dist >= 600
    }
  ];

  /* ---------- 小工具 ---------- */
  const $ = (id) => document.getElementById(id);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const rand = (a, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
  const randInt = (n) => Math.floor(Math.random() * n);
  const mod = (a, n) => ((a % n) + n) % n;
  const laneX = (i) => W * [0.20, 0.50, 0.80][i];

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = randInt(i + 1);
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  /* ---------- DOM ---------- */
  const stageEl = $('stage');
  const canvas = $('game');
  const ctx = canvas.getContext('2d', { alpha: false });
  const fxTop = $('fxTop');
  const fxCtx = fxTop ? fxTop.getContext('2d') : null;

  const hudEl = $('hud');
  const timerBox = $('timerBox');
  const timeVal = $('timeVal');
  const distVal = $('distVal');
  const speedVal = $('speedVal');
  const progressFill = $('progressFill');
  const progressHead = $('progressHead');
  const hullEl = $('hull');
  const hullSpans = Array.from(hullEl.querySelectorAll('span'));
  const gemVal = $('gemVal');
  const nearVal = $('nearVal');
  const muteBtn = $('muteBtn');
  const pauseBtn = $('pauseBtn');
  const boostBtn = $('boostBtn');
  const boostLabel = $('boostLabel');
  const boostSub = $('boostSub');
  const dragHint = $('dragHint');

  const countdownEl = $('countdown');
  const countText = $('countText');
  const countSub = $('countSub');

  const coverEl = $('cover');
  const heroGapEl = $('heroGap');
  const startBtn = $('startBtn');
  const bestLine = $('bestLine');

  const pauseEl = $('pause');
  const resumeBtn = $('resumeBtn');
  const restartBtn = $('restartBtn');
  const pauseHomeBtn = $('pauseHomeBtn');
  const pauseMuteBtn = $('pauseMuteBtn');

  const resultEl = $('result');
  const reportNo = $('reportNo');
  const resultKicker = $('resultKicker');
  const resultTitle = $('resultTitle');
  const resultLine = $('resultLine');
  const gradeStamp = $('gradeStamp');
  const gradeLetter = $('gradeLetter');
  const reportStampUse = $('reportStampUse');
  const resDist = $('resDist');
  const resTimeLabel = $('resTimeLabel');
  const resTime = $('resTime');
  const resValue = $('resValue');
  const resFormula = $('resFormula');
  const nextTier = $('nextTier');
  const achGrid = $('achGrid');
  const againBtn = $('againBtn');
  const homeBtn = $('homeBtn');
  const copyBtn = $('copyBtn');
  const resultMuteBtn = $('resultMuteBtn');
  const toastEl = $('toast');

  /* ---------- 声音包装：NRSound 由 src/audio.js 提供，缺失时静默 ---------- */
  const Sound = window.NRSound || null;
  function aud(name, ...args) {
    if (!Sound || typeof Sound[name] !== 'function') return;
    try { return Sound[name](...args); } catch (e) { /* 声音失败绝不影响游戏 */ }
  }

  /* ---------- 英雄图 ---------- */
  const heroImg = new Image();
  let heroReady = false;
  heroImg.onload = () => {
    heroReady = true;
    if (S.state === 'title') measureCoverGap();
  };
  heroImg.src = HERO_SRC;

  /* ---------- 尺寸与相机 ---------- */
  let W = 360;
  let H = 640;
  let DPR = 1;
  let playerY = 448;
  let pxPerM = 4.64;
  let viewAhead = 120;
  let visualTime = 0;
  let attractD = 0;
  let toastTimer = 0;

  const S = {
    state: 'title',
    dist: 0,
    timeLeft: TIME_LIMIT,
    speed: 0,
    hull: MAX_HULL,
    gems: 0,
    near: 0,
    smash: 0,
    hits: 0,
    boostMeter: 55,
    boosting: false,
    boostLock: 0,
    invuln: 0,
    slowTimer: 0,
    shake: 0,
    flash: 0,
    flashColor: '#FF2D9B',
    entities: [],
    particles: [],
    topParticles: [],
    floaters: [],
    cursorD: 214,
    lastPattern: '',
    time: 0,
    countdownT: 0,
    countdownStage: 3,
    showGoT: 0,
    hintT: 0,
    hintVisible: false,
    vortexMsgCd: 0,
    result: null,
    isNewBest: false,
    reportNo: '0007',
    best: null,
    boostFxAcc: 0
  };
  const player = { x: 180, y: 448, vx: 0, tilt: 0 };
  const keys = { left: false, right: false };
  const drag = { active: false, id: null, target: 180 };
  const coverHero = { x: 180, y: 430, scale: 0.9 };

  const streaks = [];
  const titleStars = [];

  const hudCache = {
    time: '', dist: -1, prog: -1, speed: -1, hull: -1, gems: -1, near: -1,
    boostPct: -1, ready: null, boosting: null, state: ''
  };

  /* ============================================================
   *  尺寸与背景预计算
   * ============================================================ */
  function resize() {
    const oldW = W;
    const oldH = H;
    W = Math.max(280, stageEl.clientWidth || window.innerWidth);
    H = Math.max(420, stageEl.clientHeight || window.innerHeight);
    // 横屏提示遮罩出现时，正在进行的对局自动暂停，避免在遮罩后面偷偷掉时间
    if (window.innerHeight <= 500 && window.innerWidth > window.innerHeight && S.state === 'playing') {
      pauseGame();
    }
    DPR = clamp(window.devicePixelRatio || 1, 1, 2);
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    if (fxTop) {
      fxTop.width = Math.round(W * DPR);
      fxTop.height = Math.round(H * DPR);
      fxTop.style.width = W + 'px';
      fxTop.style.height = H + 'px';
    }
    playerY = Math.round(H * 0.70);
    pxPerM = H / 138;
    viewAhead = (playerY + 130) / pxPerM;

    if (oldW > 0 && oldW !== W && S.state !== 'title' && S.entities.length) {
      const sx = W / oldW;
      for (const e of S.entities) {
        e.x *= sx;
        if (e.baseX !== undefined) e.baseX *= sx;
      }
      drag.target = clamp(drag.target * sx, 30, W - 30);
      player.x = clamp(player.x * sx, 28, W - 28);
    }
    player.y = playerY;
    if (S.state === 'title') {
      player.x = W / 2;
      drag.target = player.x;
    }
    player.x = clamp(player.x, 28, W - 28);
    drag.target = clamp(drag.target, 30, W - 30);
    if (oldH !== H || oldW !== W) buildStreaks();
    buildTitleStars();
    if (S.state === 'title') {
      measureCoverGap();
    }
  }

  function buildStreaks() {
    const rng = mulberry32(20261030);
    streaks.length = 0;
    const cols = [
      'rgba(255,255,255,', 'rgba(255,255,255,', 'rgba(255,255,255,',
      'rgba(184,255,26,', 'rgba(255,230,0,', 'rgba(255,45,155,', 'rgba(20,229,255,'
    ];
    for (let i = 0; i < 38; i++) {
      streaks.push({
        u: 0.06 + rng() * 0.88,
        phase: rng(),
        len: 18 + rng() * 60,
        spd: 0.72 + rng() * 0.72,
        w: 1.4 + rng() * 3,
        a: 0.12 + rng() * 0.3,
        col: cols[i % cols.length],
        curve: rng() * 2 - 1
      });
    }
  }

  function buildTitleStars() {
    const rng = mulberry32(771);
    titleStars.length = 0;
    for (let i = 0; i < 16; i++) {
      titleStars.push({
        u: 0.05 + rng() * 0.9,
        v: 0.05 + rng() * 0.85,
        size: 3 + rng() * 6,
        phase: rng() * TAU,
        rot: rng() * 1.5 - 0.75,
        col: [C.yellow, C.cyan, C.white, C.lime, C.pink][i % 5]
      });
    }
  }

  function measureCoverGap() {
    if (S.state !== 'title') return;
    const gr = heroGapEl.getBoundingClientRect();
    const sr = stageEl.getBoundingClientRect();
    const left = gr.left - sr.left - stageEl.clientLeft;
    const top = gr.top - sr.top - stageEl.clientTop;
    coverHero.x = left + gr.width / 2;
    coverHero.y = top + gr.height / 2 + 2;
    coverHero.scale = clamp(Math.min((gr.width - 24) / 240, (gr.height + 24) / 292), 0.38, 1.14);
  }

  /* ============================================================
   *  背景绘制
   * ============================================================ */
  function edgeAt(y, side, t, scrollPx) {
    const ph = side < 0 ? 0 : 1.7;
    return 22
      + Math.sin(y * 0.011 + scrollPx * 0.0043 + t * 1.55 + ph) * 7.5
      + Math.sin(y * 0.027 - scrollPx * 0.0065 - t * 2.1 + ph * 0.6) * 3.5;
  }

  function drawStar4(x, y, outer, inner, rot, fill) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot || 0);
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      const r = i % 2 === 0 ? outer : inner;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    ctx.restore();
  }

  function drawBackground(t, dist) {
    const scrollPx = dist * pxPerM;

    // 河岸底色 + 斜向色带
    ctx.fillStyle = C.deep;
    ctx.fillRect(-30, -30, W + 60, H + 60);
    const band = 58;
    const period = H + band * 2;
    const bands = Math.ceil(H / band) + 5;
    for (let i = -3; i < bands; i++) {
      const y = mod(i * band + scrollPx * 0.46, period) - band;
      ctx.fillStyle = (i & 1) ? '#2C096E' : '#3B0F90';
      ctx.beginPath();
      ctx.moveTo(-30, y);
      ctx.lineTo(W + 30, y + 86);
      ctx.lineTo(W + 30, y + 86 + band);
      ctx.lineTo(-30, y + band);
      ctx.closePath();
      ctx.fill();
    }

    // 河岸彩虹岩层
    const strataCols = [C.pink, C.yellow, C.lime, C.orange];
    const step = 26;
    for (const side of [-1, 1]) {
      for (let k = 3; k >= 0; k--) {
        ctx.beginPath();
        for (let y = -30; y <= H + 30; y += step) {
          const e = edgeAt(y, side, t, scrollPx);
          const x = side < 0 ? e - 4 - k * 11 : W - e + 4 + k * 11;
          if (y === -30) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.strokeStyle = C.ink;
        ctx.lineWidth = 14;
        ctx.stroke();
        ctx.strokeStyle = strataCols[k];
        ctx.lineWidth = 8.5;
        ctx.stroke();
      }
    }

    // 河岸上的霓虹水母植物（部分被水盖住）
    const slot = 36;
    const first = Math.floor((dist - 20) / slot);
    const last = Math.ceil((dist + viewAhead + 30) / slot);
    for (let n = first; n <= last; n++) {
      const worldD = n * slot + 11;
      const y = playerY - (worldD - dist) * pxPerM;
      if (y < -170 || y > H + 180) continue;
      const side = (n & 1) ? 1 : -1;
      drawBankJelly(side < 0 ? 6 : W - 6, y, side, n, t);
    }

    // 河水
    ctx.beginPath();
    for (let y = -30; y <= H + 30; y += 20) {
      const x = edgeAt(y, -1, t, scrollPx);
      if (y === -30) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    for (let y = H + 30; y >= -30; y -= 20) {
      const x = W - edgeAt(y, 1, t, scrollPx);
      ctx.lineTo(x, y);
    }
    ctx.closePath();
    const wg = ctx.createLinearGradient(0, 0, 0, H);
    wg.addColorStop(0, '#1FEAFF');
    wg.addColorStop(0.42, '#10B5FF');
    wg.addColorStop(1, '#0A5AF0');
    ctx.fillStyle = wg;
    ctx.fill();

    // 水下的宽光带
    ctx.save();
    ctx.globalAlpha = 0.1;
    ctx.fillStyle = '#FFFFFF';
    for (let k = 0; k < 2; k++) {
      const baseX = W * (0.32 + k * 0.33);
      ctx.beginPath();
      for (let y = -20; y <= H + 20; y += 30) {
        const x = baseX + Math.sin(y * 0.013 + scrollPx * 0.003 + t * 0.9 + k * 2.1) * 22 - 15;
        if (y === -20) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      for (let y = H + 20; y >= -20; y -= 30) {
        const x = baseX + Math.sin(y * 0.013 + scrollPx * 0.003 + t * 0.9 + k * 2.1) * 22 + 15;
        ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // 三航道虚线（速度参考）
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,.17)';
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.setLineDash([15, 40]);
    ctx.lineDashOffset = -(scrollPx * 1.15 + t * 60);
    for (let lane = 0; lane < 3; lane++) {
      ctx.beginPath();
      const lx = W * (0.22 + lane * 0.28);
      for (let y = -24; y <= H + 24; y += 24) {
        const x = lx + Math.sin(y * 0.017 + scrollPx * 0.004 + t * 1.1 + lane * 1.4) * 7;
        if (y === -24) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.restore();

    // 水流速度线
    ctx.save();
    ctx.lineCap = 'round';
    const span = H + 180;
    for (const s of streaks) {
      const y = mod(s.phase * span + scrollPx * s.spd * 0.95 + t * 24 * s.spd, span) - 90;
      const eL = edgeAt(y, -1, t, scrollPx);
      const eR = W - edgeAt(y, 1, t, scrollPx);
      const x = clamp(W * (0.06 + 0.88 * s.u) + Math.sin(y * 0.02 + s.phase * 7) * 8, eL + 12, eR - 12);
      ctx.strokeStyle = s.col + s.a.toFixed(3) + ')';
      ctx.lineWidth = s.w;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - 4 * s.curve, y + s.len);
      ctx.stroke();
    }
    ctx.restore();

    // 河岸浪花边
    for (const side of [-1, 1]) {
      for (let pass = 0; pass < 2; pass++) {
        ctx.beginPath();
        for (let y = -30; y <= H + 30; y += 22) {
          const e = edgeAt(y, side, t, scrollPx);
          const x = side < 0 ? e + 2 : W - e - 2;
          if (y === -30) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.strokeStyle = pass === 0 ? C.ink : C.white;
        ctx.lineWidth = pass === 0 ? 11 : 6;
        ctx.stroke();
      }
    }

    // 边缘小气泡
    ctx.save();
    for (const side of [-1, 1]) {
      for (let i = 0; i < 6; i++) {
        const y = mod(i * 173 + scrollPx * 1.25 + (side < 0 ? 0 : 80), H + 60) - 30;
        const e = edgeAt(y, side, t, scrollPx);
        const x = side < 0 ? e + 16 + (i % 3) * 5 : W - e - 16 - (i % 3) * 5;
        ctx.globalAlpha = 0.55;
        ctx.fillStyle = (i % 2) ? C.white : C.cyan;
        ctx.beginPath();
        ctx.arc(x, y, 2 + (i % 3), 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawBankJelly(x, y, side, n, t) {
    const sway = Math.sin(t * 1.25 + n * 1.7) * 0.12;
    const palette = [
      ['#FF2D9B', '#FFE600'],
      ['#14E5FF', '#FF2D9B'],
      ['#B8FF1A', '#14E5FF'],
      ['#FF7A1A', '#FFE600']
    ][mod(n, 4)];
    const scale = 1.05 + (mod(n * 7, 5) * 0.07);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(sway);
    ctx.scale(scale, scale);
    ctx.globalAlpha = 0.98;

    // 触手
    for (let i = 0; i < 4; i++) {
      const ox = -22 + i * 14;
      ctx.beginPath();
      ctx.moveTo(ox, 8);
      ctx.bezierCurveTo(ox - 12, 34, ox + 14, 52 + i * 4, ox - 4, 76 + (i % 2) * 10);
      ctx.strokeStyle = C.ink;
      ctx.lineWidth = 11;
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.strokeStyle = i % 2 ? palette[0] : C.violet;
      ctx.lineWidth = 5;
      ctx.stroke();
    }

    // 伞盖
    ctx.beginPath();
    ctx.moveTo(-44, 5);
    ctx.bezierCurveTo(-48, -36, -24, -56, 0, -56);
    ctx.bezierCurveTo(24, -56, 48, -36, 44, 5);
    ctx.bezierCurveTo(30, 20, 16, 22, 0, 22);
    ctx.bezierCurveTo(-16, 22, -30, 20, -44, 5);
    ctx.closePath();
    ctx.fillStyle = palette[0];
    ctx.fill();
    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 6.5;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // 伞盖花纹
    ctx.fillStyle = palette[1];
    ctx.beginPath();
    ctx.ellipse(-18, -22, 11, 7, -0.5, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(16, -26, 8, 5, 0.5, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.55)';
    ctx.beginPath();
    ctx.ellipse(-8, -40, 14, 4, -0.15, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(23,10,51,.28)';
    ctx.beginPath();
    ctx.ellipse(22, -6, 12, 9, 0.2, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function drawMiniGem(x, y, r, rot) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot || 0);
    const g = ctx.createRadialGradient(0, 0, 1, 0, 0, r * 2.4);
    g.addColorStop(0, 'rgba(255,255,255,.55)');
    g.addColorStop(0.45, 'rgba(20,229,255,.25)');
    g.addColorStop(1, 'rgba(20,229,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, r * 2.4, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0, -r * 1.35);
    ctx.lineTo(r, 0);
    ctx.lineTo(0, r * 1.35);
    ctx.lineTo(-r, 0);
    ctx.closePath();
    const lg = ctx.createLinearGradient(-r, -r, r, r);
    lg.addColorStop(0, C.yellow);
    lg.addColorStop(0.5, C.pink);
    lg.addColorStop(1, C.cyan);
    ctx.fillStyle = lg;
    ctx.fill();
    ctx.strokeStyle = C.ink;
    ctx.lineWidth = Math.max(2, r * 0.24);
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, -r * 1.35);
    ctx.lineTo(-r * 0.3, 0);
    ctx.lineTo(0, r * 1.35);
    ctx.strokeStyle = 'rgba(255,255,255,.7)';
    ctx.lineWidth = Math.max(1.2, r * 0.12);
    ctx.stroke();
    ctx.restore();
  }

  /* ============================================================
   *  关卡生成
   * ============================================================ */
  function makeRockPoly(seed) {
    const rng = mulberry32(seed);
    const pts = [];
    const n = 9;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + (rng() - 0.5) * 0.26;
      pts.push({ a, f: 0.8 + rng() * 0.32 });
    }
    return pts;
  }

  function addOrb(x, d) {
    S.entities.push({
      kind: 'orb', worldD: d, x: clamp(x, 44, W - 44), r: 13, cr: 13,
      phase: rand(0, TAU), dead: false
    });
  }

  function addRock(x, d, scale) {
    const sc = scale || 1;
    S.entities.push({
      kind: 'rock', worldD: d, x: clamp(x, 50, W - 50), r: 33 * sc, cr: 20 * sc,
      poly: makeRockPoly(rand(1, 99999)), rot: rand(-0.25, 0.25), dead: false, hit: false, checkedPass: false
    });
  }

  function addJelly(x, d, amp, spd, phase) {
    S.entities.push({
      kind: 'jelly', worldD: d, baseX: clamp(x, 52, W - 52), x: clamp(x, 52, W - 52),
      amp, spd, phase, r: 30, cr: 22, dead: false, hit: false, checkedPass: false
    });
  }

  function addVortex(x, d) {
    S.entities.push({
      kind: 'vortex', worldD: d, x: clamp(x, 64, W - 64), baseX: 0, r: 46, cr: 30,
      pull: 150, phase: rand(0, TAU), dead: false
    });
  }

  function addOrbLine(x, baseD, startOff, count, step) {
    for (let i = 0; i < count; i++) addOrb(x, baseD + startOff + i * step);
  }

  function buildPattern(name, baseD, p) {
    const L = [laneX(0), laneX(1), laneX(2)];
    let span = 17;

    if (name === 'orbArc') {
      const dir = Math.random() < 0.5 ? -1 : 1;
      const n = 5;
      const stp = 4.5;
      const amp = W * 0.27;
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        const x = W / 2 - dir * amp * Math.cos(t * Math.PI);
        addOrb(x, baseD + i * stp);
      }
      span = stp * (n - 1);
    } else if (name === 'rockSingle') {
      const idx = randInt(3);
      const rx = L[idx];
      const off = 7 + rand(0, 2);
      addRock(rx, baseD + off, rand(0.95, 1.1));
      const safe = idx === 1 ? (Math.random() < 0.5 ? 0 : 2) : 1;
      addOrbLine(L[safe], baseD, 2, 3, 5.5);
      // 贴着礁石内侧的风险珠，顺便教玩家“贴脸”
      addOrb(rx + (rx < W / 2 ? 52 : -52), baseD + off);
      span = Math.max(17.5, off + 1);
    } else if (name === 'twoRocks') {
      const gapLane = randInt(3);
      const others = [0, 1, 2].filter((i) => i !== gapLane);
      const o1 = 4 + rand(0, 1.4);
      const o2 = 7.2 + rand(0, 1.4);
      addRock(L[others[0]], baseD + o1);
      addRock(L[others[1]], baseD + o2);
      addOrbLine(L[gapLane], baseD, 2, 3, 5.5);
      span = Math.max(17, o2 + 1);
    } else if (name === 'slalom') {
      const arr = shuffle([0, 1, 2]);
      const offs = [3, 14, 25];
      addRock(L[arr[0]], baseD + offs[0]);
      addRock(L[arr[1]], baseD + offs[1]);
      addRock(L[arr[2]], baseD + offs[2]);
      const lane1 = arr[0] !== arr[1] ? 3 - arr[0] - arr[1] : (arr[0] + 1) % 3;
      const lane2 = arr[1] !== arr[2] ? 3 - arr[1] - arr[2] : (arr[2] + 1) % 3;
      addOrb(L[lane1], baseD + 8.5);
      addOrb(L[lane2], baseD + 19.5);
      addOrb(L[lane2], baseD + 22.5);
      span = 26;
    } else if (name === 'vortexArc') {
      addVortex(W * 0.5, baseD + 8);
      const dir = Math.random() < 0.5 ? -1 : 1;
      const x = clamp(W / 2 + dir * W * 0.28, 54, W - 54);
      addOrbLine(x, baseD, 4, 3, 5);
      span = 18;
    } else if (name === 'jelly') {
      const two = p > 0.35 && Math.random() < 0.35;
      let jl;
      if (two) {
        const a = randInt(3);
        let b = randInt(3);
        while (b === a) b = randInt(3);
        jl = [a, b];
      } else {
        jl = [randInt(3)];
      }
      for (const idx of jl) addJelly(L[idx], baseD + 8, rand(20, 30), rand(1.1, 1.8), rand(0, TAU));
      const free = [0, 1, 2].filter((i) => !jl.includes(i));
      const f = free.length ? free[0] : (jl[0] + 1) % 3;
      addOrbLine(L[f], baseD, 2, 3, 5.5);
      span = 17.5;
    } else if (name === 'jellyRock') {
      const a = randInt(3);
      let b = randInt(3);
      while (b === a) b = randInt(3);
      addRock(L[a], baseD + 6.5);
      addJelly(L[b], baseD + 10.5, rand(18, 26), rand(1.1, 1.7), rand(0, TAU));
      addOrbLine(L[3 - a - b], baseD, 2, 3, 5.5);
      span = 18;
    } else if (name === 'vortexGate') {
      const layout = randInt(4);
      let vx, rx, free;
      if (layout === 0) { vx = L[1]; rx = L[2]; free = 0; }
      else if (layout === 1) { vx = L[1]; rx = L[0]; free = 2; }
      else if (layout === 2) { vx = L[2]; rx = L[1]; free = 0; }
      else { vx = L[0]; rx = L[1]; free = 2; }
      addVortex(vx, baseD + 9.5);
      addRock(rx, baseD + 4.5);
      addOrbLine(L[free], baseD, 2.5, 3, 5.2);
      span = 18.5;
    }
    return span;
  }

  function choosePattern(p) {
    const w = {
      orbArc: 1.15,
      rockSingle: p < 0.12 ? 2.4 : 2.0,
      twoRocks: 1.0 + p * 1.2,
      slalom: p > 0.22 ? 0.35 + p * 1.25 : 0,
      vortexArc: 1.15 + p * 0.25,
      jelly: 0.95 + p * 0.15,
      jellyRock: p > 0.33 ? 0.35 + p * 1.1 : 0,
      vortexGate: p > 0.48 ? 0.25 + (p - 0.48) * 2.6 : 0
    };
    if (S.lastPattern && w[S.lastPattern] !== undefined) w[S.lastPattern] *= 0.22;
    let total = 0;
    for (const k in w) total += w[k];
    let r = Math.random() * total;
    for (const k in w) {
      r -= w[k];
      if (r <= 0) return k;
    }
    return 'rockSingle';
  }

  function gapFor(p) {
    return lerp(20, 14.2, p) + rand(0, 2.2);
  }

  function spawnUntil() {
    const limit = S.dist + viewAhead + 30;
    let guard = 0;
    while (S.cursorD < limit && guard++ < 24) {
      const p = clamp((S.cursorD - 150) / TARGET, 0, 1);
      const pat = choosePattern(p);
      const baseD = S.cursorD;
      const span = buildPattern(pat, baseD, p);
      S.cursorD = baseD + span + gapFor(p);
      S.lastPattern = pat;
    }
  }

  function setupTutorial() {
    const L = [laneX(0), laneX(1), laneX(2)];
    addOrbLine(L[1], 150, 0, 3, 5.5);
    addOrbLine(L[2], 181, 0, 3, 5.5);
    addRock(L[0], 188, 1.0);
    addOrb(L[0] + 54, 188);
    S.cursorD = 214;
  }

  /* ============================================================
   *  粒子与飘字
   * ============================================================ */
  function addParticle(p) {
    if (S.particles.length > 300) S.particles.shift();
    S.particles.push(Object.assign({
      x: 0, y: 0, vx: 0, vy: 0, life: 0.6, max: 0.6, size: 4, color: C.yellow,
      type: 'dot', rot: 0, vr: 0, gravity: 0, drag: 1.6, grow: 1.1
    }, p));
  }

  function addTopParticle(p) {
    if (S.topParticles.length > 320) S.topParticles.shift();
    S.topParticles.push(Object.assign({
      x: 0, y: 0, vx: 0, vy: 0, life: 2.6, max: 2.6, size: 10, color: C.yellow,
      type: 'confetti', rot: 0, vr: 0, gravity: 260, drag: 0.25, grow: 1, sway: 0, phase: 0
    }, p));
  }

  function orbBurst(x, y) {
    const cols = [C.cyan, C.yellow, C.pink, C.white, C.lime];
    for (let i = 0; i < 11; i++) {
      const a = rand(0, TAU);
      const sp = rand(50, 180);
      addParticle({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 30,
        life: rand(0.3, 0.6), max: 0.6, size: rand(2.5, 5), color: cols[i % cols.length], type: 'spark', drag: 2.2
      });
    }
    addParticle({ x, y, type: 'ring', color: C.cyan, size: 8, life: 0.32, max: 0.32, grow: 2.8 });
  }

  function hitBurst(x, y) {
    for (let i = 0; i < 20; i++) {
      const a = rand(0, TAU);
      const sp = rand(80, 300);
      addParticle({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40,
        life: rand(0.35, 0.75), max: 0.75, size: rand(3, 7),
        color: [C.hot, C.pink, C.orange, C.white, C.yellow][i % 5],
        type: i % 3 === 0 ? 'star' : 'spark', drag: 2.1, vr: rand(-9, 9), gravity: 120
      });
    }
    addParticle({ x, y, type: 'ring', color: C.hot, size: 12, life: 0.38, max: 0.38, grow: 3.8 });
  }

  function smashBurst(x, y) {
    for (let i = 0; i < 24; i++) {
      const a = rand(0, TAU);
      const sp = rand(90, 340);
      addParticle({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 50,
        life: rand(0.35, 0.8), max: 0.8, size: rand(4, 9),
        color: RAINBOW[i % RAINBOW.length], type: i % 2 ? 'star' : 'spark',
        drag: 2.0, vr: rand(-10, 10), gravity: 80
      });
    }
    addParticle({ x, y, type: 'ring', color: C.yellow, size: 14, life: 0.36, max: 0.36, grow: 4.2 });
  }

  function nearBurst(x, y) {
    for (let i = 0; i < 7; i++) {
      const a = rand(-Math.PI, 0);
      const sp = rand(40, 130);
      addParticle({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: rand(0.25, 0.5), max: 0.5, size: rand(2.5, 5),
        color: i % 2 ? C.lime : C.white, type: 'spark', drag: 2.4
      });
    }
  }

  function spawnConfetti(n) {
    for (let i = 0; i < n; i++) {
      const col = RAINBOW[i % RAINBOW.length];
      addTopParticle({
        x: rand(0, W), y: rand(-H * 0.3, -10), vx: rand(-80, 80), vy: rand(70, 220),
        life: rand(2.0, 3.2), max: 3.2, size: rand(6, 12), color: col,
        type: 'confetti', rot: rand(0, TAU), vr: rand(-9, 9), gravity: rand(150, 280),
        drag: 0.35, sway: rand(20, 60), phase: rand(0, TAU)
      });
    }
  }

  function addFloater(x, y, text, color, size) {
    if (S.floaters.length > 18) S.floaters.shift();
    S.floaters.push({
      x: clamp(x, 56, W - 56), y, vy: -44, life: 0.95, max: 0.95,
      text, color: color || C.yellow, size: size || 16
    });
  }

  function updateParticlesList(list, dt) {
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i];
      p.life -= dt;
      if (p.life <= 0) { list.splice(i, 1); continue; }
      const d = Math.exp(-p.drag * dt);
      p.vx *= d;
      p.vy = p.vy * d + p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      if (p.sway) p.x += Math.sin(visualTime * 2.6 + p.phase) * p.sway * dt;
    }
  }

  function updateFloaters(dt) {
    for (let i = S.floaters.length - 1; i >= 0; i--) {
      const f = S.floaters[i];
      f.life -= dt;
      if (f.life <= 0) { S.floaters.splice(i, 1); continue; }
      f.y += f.vy * dt;
      f.vy *= Math.exp(-1.5 * dt);
    }
  }

  function drawParticlesOn(g, list, isTop) {
    for (const p of list) {
      const a = clamp(p.life / Math.min(p.max, 0.45), 0, 1);
      g.save();
      g.globalAlpha = isTop ? clamp(p.life / 0.7, 0, 1) : a;
      if (p.type === 'confetti') {
        g.translate(p.x, p.y);
        g.rotate(p.rot);
        const sq = 0.35 + 0.65 * Math.abs(Math.cos(p.rot * 0.9 + p.phase));
        g.fillStyle = p.color;
        g.fillRect(-p.size / 2, -p.size * 0.32 * sq, p.size, p.size * 0.64 * sq);
        g.strokeStyle = 'rgba(23,10,51,.55)';
        g.lineWidth = 1.5;
        g.strokeRect(-p.size / 2, -p.size * 0.32 * sq, p.size, p.size * 0.64 * sq);
      } else if (p.type === 'ring') {
        const k = 1 - p.life / p.max;
        g.strokeStyle = p.color;
        g.lineWidth = Math.max(1.5, 5 * (1 - k));
        g.beginPath();
        g.arc(p.x, p.y, p.size * (1 + k * p.grow), 0, TAU);
        g.stroke();
      } else if (p.type === 'spark') {
        g.strokeStyle = p.color;
        g.lineWidth = p.size * 0.55;
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(p.x, p.y);
        g.lineTo(p.x - p.vx * 0.035, p.y - p.vy * 0.035);
        g.stroke();
      } else if (p.type === 'star') {
        g.translate(p.x, p.y);
        g.rotate(p.rot);
        g.fillStyle = p.color;
        g.strokeStyle = C.ink;
        g.lineWidth = 2;
        g.beginPath();
        for (let i = 0; i < 8; i++) {
          const ang = (i / 8) * TAU;
          const r = i % 2 === 0 ? p.size : p.size * 0.42;
          if (i === 0) g.moveTo(Math.cos(ang) * r, Math.sin(ang) * r);
          else g.lineTo(Math.cos(ang) * r, Math.sin(ang) * r);
        }
        g.closePath();
        g.fill();
        g.stroke();
      } else {
        g.fillStyle = p.color;
        g.beginPath();
        g.arc(p.x, p.y, p.size * (0.4 + 0.6 * a), 0, TAU);
        g.fill();
      }
      g.restore();
    }
  }

  function drawFloaters() {
    for (const f of S.floaters) {
      const k = f.life / f.max;
      const pop = k > 0.8 ? 1 + (1 - (1 - k) / 0.2) * 0.16 : 1;
      ctx.save();
      ctx.globalAlpha = clamp(k / 0.35, 0, 1);
      ctx.translate(f.x, f.y);
      ctx.scale(pop, pop);
      ctx.rotate(-0.04);
      ctx.font = `900 ${f.size}px "Microsoft YaHei", "PingFang SC", "Arial Black", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = C.ink;
      ctx.lineWidth = Math.max(4, f.size * 0.32);
      ctx.strokeText(f.text, 0, 0);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, 0, 0);
      ctx.restore();
    }
  }

  /* ============================================================
   *  HUD、界面显隐与提示
   * ============================================================ */
  function updateHud(force) {
    const timeStr = Math.max(0, S.timeLeft).toFixed(2);
    if (force || timeStr !== hudCache.time) {
      timeVal.textContent = timeStr;
      hudCache.time = timeStr;
    }
    const warn = S.state === 'playing' && S.timeLeft <= 10;
    if (force || warn !== hudCache.warn) {
      timerBox.classList.toggle('warn', warn);
      hudCache.warn = warn;
    }
    const dist = Math.floor(Math.min(S.dist, TARGET));
    if (force || dist !== hudCache.dist) {
      distVal.textContent = String(dist);
      hudCache.dist = dist;
    }
    const prog = clamp(S.dist / TARGET, 0, 1);
    const pct = Math.round(prog * 1000) / 10;
    if (force || pct !== hudCache.prog) {
      progressFill.style.transform = `scaleX(${prog.toFixed(4)})`;
      progressHead.style.left = `${(prog * 100).toFixed(2)}%`;
      hudCache.prog = pct;
    }
    const kmh = Math.round(S.speed * 3.6);
    if (force || kmh !== hudCache.speed) {
      speedVal.textContent = String(kmh);
      hudCache.speed = kmh;
    }
    if (force || S.hull !== hudCache.hull) {
      for (let i = 0; i < hullSpans.length; i++) {
        hullSpans[i].classList.toggle('lost', i >= S.hull);
      }
      hullEl.setAttribute('aria-label', `船体 ${Math.max(0, S.hull)}/${MAX_HULL}`);
      hudCache.hull = S.hull;
    }
    if (force || S.gems !== hudCache.gems) {
      gemVal.textContent = String(S.gems);
      hudCache.gems = S.gems;
    }
    if (force || S.near !== hudCache.near) {
      nearVal.textContent = String(S.near);
      hudCache.near = S.near;
    }
    const bm = clamp(S.boostMeter, 0, 100);
    const bpct = Math.round(bm);
    if (force || bpct !== hudCache.boostPct) {
      boostBtn.style.setProperty('--charge', bm.toFixed(1));
      boostSub.textContent = bpct + '%';
      hudCache.boostPct = bpct;
    }
    const showReady = S.state === 'playing' && S.boostMeter >= BOOST_MIN && !S.boosting;
    if (force || showReady !== hudCache.ready || S.boosting !== hudCache.boosting) {
      boostBtn.classList.toggle('ready', showReady);
      boostBtn.classList.toggle('boosting', !!S.boosting);
      boostLabel.textContent = S.boosting ? '收疯' : '开疯';
      boostBtn.setAttribute('aria-label', S.boosting ? '停止开疯' : '开疯喷射');
      hudCache.ready = showReady;
      hudCache.boosting = S.boosting;
      if (showReady) boostBtn.style.setProperty('--ring', '#FFE600');
      else if (S.boosting) boostBtn.style.setProperty('--ring', '#FF2D9B');
      else boostBtn.style.setProperty('--ring', 'rgba(255,255,255,.36)');
    }
  }

  function syncChrome() {
    const st = S.state;
    stageEl.dataset.state = st;
    coverEl.classList.toggle('is-off', st !== 'title');
    resultEl.classList.toggle('is-off', st !== 'result');
    pauseEl.classList.toggle('is-off', st !== 'paused');
    const hudOn = st === 'countdown' || st === 'playing' || st === 'paused';
    hudEl.classList.toggle('is-off', !hudOn);
    boostBtn.classList.toggle('is-off', !(st === 'countdown' || st === 'playing'));
    dragHint.classList.toggle('is-off', !((st === 'countdown' || st === 'playing') && S.hintVisible));
    const cdOn = st === 'countdown' || (st === 'playing' && S.showGoT > 0);
    countdownEl.classList.toggle('is-off', !cdOn);
    coverEl.setAttribute('aria-hidden', st === 'title' ? 'false' : 'true');
    resultEl.setAttribute('aria-hidden', st === 'result' ? 'false' : 'true');
    pauseEl.setAttribute('aria-hidden', st === 'paused' ? 'false' : 'true');
    if (st === 'title') updateBestLine();
    updateHud(true);
  }

  function updateBestLine() {
    if (!bestLine) return;
    if (!S.best) {
      bestLine.textContent = '本机暂无漂流记录 · 第一舟由你划';
      return;
    }
    const b = S.best;
    if (b.win) {
      bestLine.textContent = `本机最佳：${b.title}${b.emoji} · ${Number(b.elapsed).toFixed(2)}s 冲线`;
    } else {
      bestLine.textContent = `本机最佳：${b.title}${b.emoji} · 漂流价值 ${b.value}`;
    }
  }

  function hideHint() {
    if (!S.hintVisible) return;
    S.hintVisible = false;
    dragHint.classList.add('is-off');
  }

  function updateHint(dt) {
    if (!S.hintVisible) return;
    S.hintT -= dt;
    if (S.hintT <= 0) hideHint();
  }

  function showToast(msg, ms) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), ms || 1600);
  }

  function updateMuteUI() {
    let muted = false;
    try { muted = !!(Sound && typeof Sound.isMuted === 'function' && Sound.isMuted()); } catch (e) {}
    muteBtn.classList.toggle('muted', muted);
    muteBtn.setAttribute('aria-label', muted ? '开启音效' : '关闭音效');
    const label = `音效：${muted ? '关' : '开'}`;
    pauseMuteBtn.textContent = label;
    resultMuteBtn.textContent = label;
  }

  function toggleMute() {
    if (!Sound) return;
    try {
      if (typeof Sound.ensure === 'function') Sound.ensure();
      if (typeof Sound.toggleMute === 'function') Sound.toggleMute();
    } catch (e) {}
    updateMuteUI();
    showToast(Sound.isMuted && Sound.isMuted() ? '音效已关闭 · 安静地疯' : '音效已开启 · 吵起来', 1000);
  }

  /* ============================================================
   *  单局状态
   * ============================================================ */
  function resetRun() {
    S.dist = 0;
    S.timeLeft = TIME_LIMIT;
    S.speed = 0;
    S.hull = MAX_HULL;
    S.gems = 0;
    S.near = 0;
    S.smash = 0;
    S.hits = 0;
    S.boostMeter = 55;
    S.boosting = false;
    S.boostLock = 0;
    S.invuln = 0;
    S.slowTimer = 0;
    S.shake = 0;
    S.flash = 0;
    S.entities.length = 0;
    S.particles.length = 0;
    S.topParticles.length = 0;
    S.floaters.length = 0;
    S.cursorD = 214;
    S.lastPattern = '';
    S.time = 0;
    S.countdownT = 0;
    S.countdownStage = 3;
    S.showGoT = 0;
    S.hintT = 5.4;
    S.hintVisible = true;
    S.vortexMsgCd = 0;
    S.result = null;
    S.isNewBest = false;
    S.boostFxAcc = 0;
    keys.left = false;
    keys.right = false;
    drag.active = false;
    drag.id = null;
    player.x = W / 2;
    player.y = playerY;
    player.vx = 0;
    player.tilt = 0;
    drag.target = player.x;
    setupTutorial();
    hudCache.boostPct = -1;
    updateHud(true);
  }

  function startRun() {
    aud('ensure');
    aud('click');
    aud('haltMusic');
    hideCountdown();
    resetRun();
    blurActive();
    S.state = 'countdown';
    S.countdownT = 1.8;
    S.countdownStage = 3;
    showCount('3', '闸门即将关闭', false);
    aud('count');
    fxCtx && fxCtx.clearRect(0, 0, W, H);
    syncChrome();
    updateMuteUI();
    if (DEBUG) S.reportNo = String(7 + randInt(90)).padStart(4, '0');
  }

  function showCount(text, sub, isGo) {
    countText.textContent = text;
    countSub.textContent = sub;
    countText.classList.toggle('go', !!isGo);
    countText.style.animation = 'none';
    void countText.offsetWidth;
    countText.style.animation = '';
    countdownEl.classList.remove('is-off');
  }

  function hideCountdown() {
    countdownEl.classList.add('is-off');
  }

  function updateCountdown(dt) {
    S.countdownT -= dt;
    S.time += dt;
    if (S.countdownT > 0) {
      const stage = Math.ceil(S.countdownT / 0.6);
      if (stage !== S.countdownStage && stage >= 1 && stage <= 3) {
        S.countdownStage = stage;
        showCount(String(stage), '闸门即将关闭', false);
        aud('count');
      }
      movePlayer(dt, false);
      updateHint(dt);
    } else {
      beginPlay();
    }
  }

  function beginPlay() {
    S.state = 'playing';
    S.timeLeft = TIME_LIMIT;
    S.speed = BASE_SPEED_START;
    S.showGoT = 0.55;
    showCount('冲!', '高贵或牛马，就看这一分钟', true);
    aud('go');
    aud('startMusic');
    aud('setIntensity', 0, false, true);
    blurActive();
    syncChrome();
    updateHud(true);
  }

  function pauseGame() {
    if (S.state !== 'playing') return;
    S.state = 'paused';
    keys.left = false;
    keys.right = false;
    drag.active = false;
    drag.id = null;
    blurActive();
    aud('duckMusic');
    syncChrome();
  }

  function resumeGame() {
    if (S.state !== 'paused') return;
    S.state = 'playing';
    drag.active = false;
    drag.id = null;
    drag.target = clamp(player.x, 30, W - 30);
    aud('resumeMusic');
    blurActive();
    syncChrome();
  }

  function goHome() {
    aud('click');
    aud('haltMusic');
    hideCountdown();
    S.state = 'title';
    S.boosting = false;
    S.speed = 0;
    S.showGoT = 0;
    S.hintVisible = false;
    S.entities.length = 0;
    S.particles.length = 0;
    S.topParticles.length = 0;
    S.floaters.length = 0;
    S.result = null;
    S.shockT = 0;
    keys.left = false;
    keys.right = false;
    drag.active = false;
    drag.id = null;
    player.x = W / 2;
    player.vx = 0;
    player.tilt = 0;
    drag.target = player.x;
    attractD = 0;
    S.dist = 0;
    S.timeLeft = TIME_LIMIT;
    S.hull = MAX_HULL;
    S.gems = 0;
    S.near = 0;
    S.smash = 0;
    S.hits = 0;
    S.boostMeter = 55;
    if (fxCtx) fxCtx.clearRect(0, 0, W, H);
    blurActive();
    syncChrome();
    requestAnimationFrame(() => {
      measureCoverGap();
      updateMuteUI();
    });
  }

  function blurActive() {
    try {
      if (document.activeElement && typeof document.activeElement.blur === 'function') document.activeElement.blur();
    } catch (e) {}
  }

  /* ============================================================
   *  玩家与交互逻辑
   * ============================================================ */
  function canvasX(e) {
    const r = canvas.getBoundingClientRect();
    return clamp((e.clientX - r.left) * (W / r.width), 30, W - 30);
  }

  function movePlayer(dt, allowVortex) {
    if (!drag.active) {
      const dir = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
      if (dir) drag.target = clamp(drag.target + dir * 480 * dt, 30, W - 30);
    }
    drag.target = clamp(drag.target, 30, W - 30);

    if (allowVortex && !S.boosting) applyVortexPull(dt);

    const prev = player.x;
    const k = 1 - Math.exp(-dt * 13);
    player.x += (drag.target - player.x) * k;
    player.x = clamp(player.x, 28, W - 28);
    const vx = (player.x - prev) / Math.max(dt, 0.001);
    player.vx += (vx - player.vx) * (1 - Math.exp(-dt * 12));
    const targetTilt = clamp(player.vx / 900, -0.3, 0.3);
    player.tilt += (targetTilt - player.tilt) * (1 - Math.exp(-dt * 10));
  }

  function applyVortexPull(dt) {
    for (const e of S.entities) {
      if (e.kind !== 'vortex' || e.dead) continue;
      const y = playerY - (e.worldD - S.dist) * pxPerM;
      if (y < -120 || y > H + 30) continue;
      const dx = e.x - player.x;
      const dy = y - playerY;
      const d = Math.hypot(dx, dy);
      if (d < e.pull) {
        const k = 1 - d / e.pull;
        const shift = dx * k * 1.85 * dt;
        player.x += shift;
        drag.target = clamp(drag.target + shift * 0.94, 30, W - 30);
        if (d < e.r * 0.64) {
          S.slowTimer = Math.max(S.slowTimer, 0.1);
          if (S.vortexMsgCd <= 0) {
            S.vortexMsgCd = 1.4;
            addFloater(player.x, player.y - 72, '被卷了! 减速', C.yellow, 15);
            aud('deny');
          }
        }
      }
    }
  }

  function startBoost() {
    if (S.state !== 'playing' || S.boosting) return;
    if (S.boostMeter < BOOST_MIN || S.boostLock > 0) {
      boostBtn.classList.remove('nope');
      void boostBtn.offsetWidth;
      boostBtn.classList.add('nope');
      aud('deny');
      showToast('疯值不足 · 抢高贵珠或贴脸躲障碍', 1100);
      return;
    }
    S.boosting = true;
    S.boostLock = 0;
    S.slowTimer = 0;
    S.shake = Math.max(S.shake, 5);
    S.flash = Math.max(S.flash, 0.35);
    S.flashColor = C.yellow;
    addFloater(player.x, player.y - 86, '开疯!', C.yellow, 26);
    aud('boost');
    spawnBoostBurst();
    updateHud(true);
  }

  function endBoost(empty) {
    if (!S.boosting) return;
    S.boosting = false;
    S.boostLock = 0.12;
    if (empty) aud('deny');
    updateHud(true);
  }

  function toggleBoost() {
    if (S.state !== 'playing') return;
    if (S.boosting) endBoost(false);
    else startBoost();
  }

  function spawnBoostBurst() {
    for (let i = 0; i < 18; i++) {
      const a = rand(0, TAU);
      const sp = rand(80, 260);
      addParticle({
        x: player.x + rand(-22, 22), y: player.y + rand(-10, 30),
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp + 60,
        life: rand(0.3, 0.65), max: 0.65, size: rand(3, 7),
        color: RAINBOW[i % RAINBOW.length], type: i % 2 ? 'star' : 'spark', drag: 1.8
      });
    }
  }

  function emitBoostParticles(dt) {
    S.boostFxAcc += dt * 70;
    while (S.boostFxAcc >= 1) {
      S.boostFxAcc -= 1;
      addParticle({
        x: player.x + rand(-24, 24), y: player.y + rand(34, 58),
        vx: rand(-45, 45), vy: rand(80, 190),
        life: rand(0.28, 0.6), max: 0.6, size: rand(3, 8),
        color: RAINBOW[randInt(RAINBOW.length)], type: Math.random() < 0.35 ? 'star' : 'dot', drag: 1.1
      });
    }
  }

  function collectOrb(e) {
    e.dead = true;
    S.gems++;
    S.boostMeter = Math.min(100, S.boostMeter + BOOST_ORB);
    orbBurst(e.x, playerY - (e.worldD - S.dist) * pxPerM);
    addFloater(e.x, playerY - (e.worldD - S.dist) * pxPerM - 24, '+1', C.yellow, 15);
    aud('orb', S.gems);
    updateHud(false);
  }

  function registerNearMiss(e, ex, y) {
    e.near = true;
    S.near++;
    S.boostMeter = Math.min(100, S.boostMeter + BOOST_NEAR);
    nearBurst(player.x + (ex - player.x) * 0.5, y - 12);
    addFloater(player.x, player.y - 72, '贴脸! 疯值+8', C.lime, 15);
    aud('near');
    updateHud(false);
  }

  function smashHazard(e, ex, y) {
    e.dead = true;
    S.smash++;
    S.boostMeter = Math.min(100, S.boostMeter + BOOST_SMASH);
    smashBurst(ex, y);
    addFloater(ex, y - 30, '撞碎绩效!', C.yellow, 17);
    S.shake = Math.max(S.shake, 10);
    S.flash = Math.max(S.flash, 0.42);
    S.flashColor = C.yellow;
    aud('smash');
    updateHud(false);
  }

  function hitHazard(e, ex, y) {
    e.hit = true;
    S.hull = Math.max(0, S.hull - 1);
    S.hits++;
    S.invuln = 1.1;
    S.slowTimer = 0.6;
    S.speed = Math.min(S.speed, 18);
    S.shake = 15;
    S.flash = 1;
    S.flashColor = C.pink;
    hitBurst(player.x, player.y);
    addFloater(player.x, player.y - 74, '自尊 -1', C.white, 18);
    aud('hit');
    // 轻推离开碰撞中心，避免贴脸二次判定
    const away = player.x >= ex ? 1 : -1;
    player.x = clamp(player.x + away * 10, 28, W - 28);
    drag.target = clamp(drag.target + away * 10, 30, W - 30);
    updateHud(false);
    if (S.hull <= 0 && S.state === 'playing') {
      finishRun('capsize');
    }
  }

  function updateEntities(dt) {
    const pr = 18;
    for (const e of S.entities) {
      if (e.dead) continue;
      const y = playerY - (e.worldD - S.dist) * pxPerM;
      let ex = e.x;
      if (e.kind === 'jelly') {
        ex = clamp(e.baseX + Math.sin(S.time * e.spd + e.phase) * e.amp, 38, W - 38);
        e.curX = ex;
      }

      if (e.kind === 'orb') {
        if (y > -50 && y < H + 60) {
          const dx = ex - player.x;
          const dy = y - playerY;
          if (dx * dx + dy * dy < (e.cr + 25) * (e.cr + 25)) collectOrb(e);
        }
        continue;
      }
      if (e.kind === 'vortex') continue;

      const dx = ex - player.x;
      const dy = y - playerY;
      const rr = e.cr + pr;
      if (dx * dx + dy * dy < rr * rr) {
        if (S.boosting) {
          smashHazard(e, ex, y);
          continue;
        }
        if (!e.hit) {
          if (S.invuln <= 0) {
            hitHazard(e, ex, y);
            if (S.state !== 'playing') break;
          } else {
            e.hit = true;
          }
        }
      }

      if (!e.hit && !e.checkedPass && e.worldD < S.dist && y > playerY + rr + 8) {
        e.checkedPass = true;
        const gap = Math.abs(ex - player.x) - rr;
        if (gap >= 0 && gap <= 22) registerNearMiss(e, ex, y);
      }
    }
    if (S.entities.length > 0) {
      S.entities = S.entities.filter((e) => {
        if (e.dead) return false;
        const y = playerY - (e.worldD - S.dist) * pxPerM;
        return y < H + 150;
      });
    }
  }

  function updatePlaying(dt) {
    S.time += dt;
    const p = clamp(S.dist / TARGET, 0, 1);
    const base = BASE_SPEED_START + (BASE_SPEED_END - BASE_SPEED_START) * p;
    let target = base;

    if (S.boosting) {
      target = base * BOOST_MULT;
      S.boostMeter -= BOOST_DRAIN * dt;
      if (S.boostMeter <= 0) {
        S.boostMeter = 0;
        endBoost(true);
        target = base;
      }
      S.slowTimer = 0;
    }
    if (S.slowTimer > 0) {
      S.slowTimer = Math.max(0, S.slowTimer - dt);
      target = Math.min(target, 21);
    }
    if (S.boostLock > 0) S.boostLock = Math.max(0, S.boostLock - dt);
    if (S.invuln > 0) S.invuln = Math.max(0, S.invuln - dt);
    if (S.vortexMsgCd > 0) S.vortexMsgCd = Math.max(0, S.vortexMsgCd - dt);

    const accel = S.speed < target ? 58 : 40;
    S.speed += clamp(target - S.speed, -accel * dt, accel * dt);
    if (S.speed < 0) S.speed = 0;

    if (S.showGoT > 0) {
      S.showGoT -= dt;
      if (S.showGoT <= 0) syncChrome();
    }
    updateHint(dt);

    movePlayer(dt, true);
    if (S.boosting) emitBoostParticles(dt);

    S.dist += S.speed * dt;
    spawnUntil();
    updateEntities(dt);
    if (S.state !== 'playing') return;

    if (S.dist >= TARGET) {
      S.dist = TARGET;
      finishRun('win');
      return;
    }
    S.timeLeft -= dt;
    if (S.timeLeft <= 0) {
      S.timeLeft = 0;
      finishRun('timeout');
      return;
    }
    aud('setIntensity', p, S.boosting, true);
    updateHud(false);
  }

  /* ============================================================
   *  结算与评价
   * ============================================================ */
  function loadBest() {
    try {
      const raw = localStorage.getItem('neonRaftBest_v1');
      if (!raw) return null;
      const o = JSON.parse(raw);
      if (o && typeof o.title === 'string' && typeof o.value === 'number' && typeof o.win === 'boolean') return o;
    } catch (e) {}
    return null;
  }

  function computeResult(cause) {
    const ach = ACH_DEFS.map((def) => ({
      id: def.id, icon: def.icon, name: def.name,
      detail: def.detail(), on: !!def.on()
    }));
    const achCount = ach.filter((a) => a.on).length;
    const unlocked = ach.filter((a) => a.on).map((a) => a.id);

    if (cause === 'win') {
      let grade = 'B';
      if (S.timeLeft >= S_TIME && S.gems >= GEM_GOAL) grade = 'S';
      else if (S.timeLeft >= A_TIME) grade = 'A';
      const wr = WIN_RATINGS[grade];
      const wDist = Math.max(TARGET, Math.floor(S.dist || TARGET));
      const value = wDist + achCount * ACH_POINTS + Math.floor(Math.max(0, S.timeLeft) * 10);
      return {
        cause: 'win', win: true, title: wr.title, emoji: wr.emoji, grade: wr.grade, line: wr.line,
        value, distance: wDist, timeLeft: Math.max(0, S.timeLeft),
        elapsed: Math.max(0, TIME_LIMIT - S.timeLeft),
        achCount, unlocked, ach, next: null
      };
    }

    const distance = Math.max(0, Math.floor(S.dist));
    const value = distance + achCount * ACH_POINTS;
    let idx = 0;
    for (let i = RATINGS.length - 1; i >= 0; i--) {
      if (value >= RATINGS[i].min) { idx = i; break; }
    }
    const rating = RATINGS[idx];
    const nextRating = RATINGS[idx + 1] || null;
    return {
      cause: cause === 'capsize' ? 'capsize' : 'timeout',
      win: false, title: rating.title, emoji: rating.emoji, grade: rating.grade, line: rating.line,
      value, distance, timeLeft: Math.max(0, S.timeLeft), elapsed: TIME_LIMIT - Math.max(0, S.timeLeft),
      achCount, unlocked, ach,
      next: nextRating ? { title: nextRating.title, emoji: nextRating.emoji, need: nextRating.min - value } : null
    };
  }

  function isBetterRecord(candidate, current) {
    if (!current) return true;
    if (candidate.win !== current.win) return !!candidate.win;
    if (candidate.win) return candidate.elapsed < current.elapsed - 0.0001;
    return candidate.value > current.value;
  }

  function saveBest(result) {
    const rec = {
      win: result.win, title: result.title, emoji: result.emoji, grade: result.grade,
      value: result.value, elapsed: result.win ? result.elapsed : 0,
      timeLeft: result.timeLeft, distance: result.distance
    };
    if (!isBetterRecord(rec, S.best)) return false;
    S.best = rec;
    try { localStorage.setItem('neonRaftBest_v1', JSON.stringify(rec)); } catch (e) {}
    return true;
  }

  function renderResult(res) {
    const win = res.win;
    let kicker;
    if (win) kicker = `高贵通关！闸门还没关${S.isNewBest ? ' · 新纪录' : ''}`;
    else if (res.cause === 'capsize') kicker = '翻船出局！高贵号沉了';
    else kicker = '时间到！闸门已关';
    resultKicker.textContent = kicker;
    reportNo.textContent = 'NO. ' + S.reportNo;
    resultTitle.innerHTML = `${res.title}<span>${res.emoji}</span>`;
    resultLine.textContent = res.line;
    gradeLetter.textContent = res.grade;
    gradeStamp.className = 'grade-stamp grade-' + res.grade;
    if (reportStampUse) {
      const stampId = win ? '#stamp-win' : '#stamp-fail';
      reportStampUse.setAttribute('href', stampId);
      reportStampUse.setAttributeNS(XLINK_NS, 'xlink:href', stampId);
    }

    resDist.innerHTML = `${res.distance}<small>m</small>`;
    if (win) {
      resTimeLabel.textContent = '剩余时间';
      resTime.innerHTML = `${res.timeLeft.toFixed(2)}<small>s</small>`;
      resFormula.textContent = `距离 ${res.distance} + 成就 ${res.achCount} × 70 + 剩余 ${res.timeLeft.toFixed(2)}s × 10 = ${res.value}`;
      if (res.grade === 'S') {
        nextTier.innerHTML = `用时 <b>${res.elapsed.toFixed(2)}s</b> 冲线，闸门关闭前还剩 <b>${res.timeLeft.toFixed(2)}s</b>——速度、珠光、疯值全部拉满，连闸门都为你鼓掌。`;
      } else if (res.grade === 'A') {
        const timeNeed = Math.max(0, S_TIME - res.timeLeft);
        const gemNeed = Math.max(0, GEM_GOAL - S.gems);
        let extra;
        if (timeNeed > 0 && gemNeed > 0) extra = `再快 <b>${timeNeed.toFixed(2)}s</b>，并多抢 <b>${gemNeed}</b> 颗高贵珠`;
        else if (timeNeed > 0) extra = `再快 <b>${timeNeed.toFixed(2)}s</b>`;
        else extra = `多抢 <b>${gemNeed}</b> 颗高贵珠`;
        nextTier.innerHTML = `用时 <b>${res.elapsed.toFixed(2)}s</b> 冲线。想升 <b>S 天选高贵种👑</b>：${extra}（S 需剩余 ≥ ${S_TIME.toFixed(2)}s 且高贵珠 ≥ ${GEM_GOAL}）。`;
      } else {
        nextTier.innerHTML = `用时 <b>${res.elapsed.toFixed(2)}s</b> 压线冲进高贵。想升 <b>A 彩虹暴发户🌈</b>：剩余时间 ≥ ${A_TIME.toFixed(2)}s；想冲 <b>S</b>：剩余 ≥ ${S_TIME.toFixed(2)}s 且高贵珠 ≥ ${GEM_GOAL}。`;
      }
    } else {
      resTimeLabel.textContent = '剩余时间';
      resTime.innerHTML = `${res.timeLeft.toFixed(2)}<small>s</small>`;
      resFormula.textContent = `距离 ${res.distance} + 成就 ${res.achCount} × 70 = ${res.value}`;
      if (res.next) {
        nextTier.innerHTML = `再前进 <b>${res.next.need}m</b>（或多拿 ${Math.ceil(res.next.need / 70)} 个成就），就能升级为 <b>${res.next.title}${res.next.emoji}</b>。`;
      } else {
        nextTier.innerHTML = `距离终点只差 <b>${Math.ceil(TARGET - S.dist)}m</b>。闸门没等你，但高贵已经溢出。`;
      }
    }
    resValue.textContent = String(res.value);

    achGrid.innerHTML = '';
    for (const a of res.ach) {
      const card = document.createElement('div');
      card.className = 'ach' + (a.on ? ' on' : '');
      const ico = document.createElementNS(SVG_NS, 'svg');
      ico.setAttribute('class', 'ach-ico');
      ico.setAttribute('viewBox', '0 0 64 64');
      ico.setAttribute('aria-hidden', 'true');
      const use = document.createElementNS(SVG_NS, 'use');
      use.setAttribute('href', '#' + a.icon);
      use.setAttributeNS(XLINK_NS, 'xlink:href', '#' + a.icon);
      ico.appendChild(use);
      const body = document.createElement('div');
      body.className = 'ach-body';
      const b = document.createElement('b');
      b.textContent = a.name;
      const sp = document.createElement('span');
      sp.textContent = a.detail;
      body.append(b, sp);
      const pts = document.createElement('span');
      pts.className = 'ach-points';
      pts.textContent = '+70';
      card.append(ico, body, pts);
      achGrid.append(card);
    }
    resultEl.scrollTop = 0;
  }

  function finishRun(cause) {
    if (S.state !== 'playing') return;
    if (cause === 'win') {
      if (S.dist < TARGET) S.dist = TARGET;
      S.speed = 0;
    } else if (cause === 'timeout') {
      S.timeLeft = 0;
    }
    S.boosting = false;
    S.boostLock = 0;
    keys.left = false;
    keys.right = false;
    drag.active = false;
    drag.id = null;

    const res = computeResult(cause);
    S.result = res;
    S.state = 'result';
    S.isNewBest = saveBest(res);
    S.shake = cause === 'win' ? 7 : 15;
    S.flash = cause === 'win' ? 1 : 0.9;
    S.flashColor = cause === 'win' ? C.yellow : C.pink;

    blurActive();
    renderResult(res);
    syncChrome();
    updateMuteUI();
    requestAnimationFrame(() => { resultEl.scrollTop = 0; });

    if (cause === 'win') {
      aud('win');
      spawnConfetti(105);
    } else {
      aud('fail', cause);
    }
    aud('haltMusic');
    if (DEBUG) S.reportNo = String(7 + randInt(90)).padStart(4, '0');
  }

  function buildShareText(r) {
    const outcome = r.win ? '高贵通关' : (r.cause === 'capsize' ? '翻船出局' : '时间到，闸门已关');
    const lines = [
      '《霓虹疯流》漂流价值鉴定书',
      `结果：${outcome}`,
      `称号：${r.title}${r.emoji}（${r.grade} 级）`,
      r.win ? `用时：${r.elapsed.toFixed(2)}s，剩余 ${r.timeLeft.toFixed(2)}s` : `距离：${r.distance} / ${TARGET}m`,
      `漂流价值：${r.value}`,
      `成就：${r.achCount}/4${r.achCount ? '（' + r.ach.filter((a) => a.on).map((a) => a.name).join('、') + '）' : ''}`,
      '—— 60 秒，高贵或牛马，你自己选。'
    ];
    return lines.join('\n');
  }

  function fallbackCopy(text) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      if (ok) showToast('战绩已复制 · 拿去给 KPI 一点颜色', 1600);
      else showToast('复制失败 · 直接截图更有攻击性', 1800);
    } catch (e) {
      showToast('复制失败 · 直接截图更有攻击性', 1800);
    }
  }

  function copyResult() {
    if (!S.result) return;
    const text = buildShareText(S.result);
    const ok = () => showToast('战绩已复制 · 拿去给 KPI 一点颜色', 1600);
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(text).then(ok).catch(() => fallbackCopy(text));
    } else {
      fallbackCopy(text);
    }
  }

  /* ============================================================
   *  绘制实体与角色
   * ============================================================ */
  function drawOrb(e, y, t) {
    const pulse = 1 + 0.07 * Math.sin(t * 5 + e.phase);
    ctx.save();
    ctx.translate(e.x, y);
    const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 31 * pulse);
    g.addColorStop(0, 'rgba(255,255,255,.6)');
    g.addColorStop(0.34, 'rgba(20,229,255,.34)');
    g.addColorStop(1, 'rgba(20,229,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 31 * pulse, 0, TAU);
    ctx.fill();

    ctx.rotate(Math.sin(t * 2.1 + e.phase) * 0.22);
    const r = 15;
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.lineTo(r * 0.78, 0);
    ctx.lineTo(0, r);
    ctx.lineTo(-r * 0.78, 0);
    ctx.closePath();
    const lg = ctx.createLinearGradient(-r, -r, r, r);
    lg.addColorStop(0, C.yellow);
    lg.addColorStop(0.5, C.pink);
    lg.addColorStop(1, C.cyan);
    ctx.fillStyle = lg;
    ctx.fill();
    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 4;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.lineTo(-r * 0.26, 0);
    ctx.lineTo(0, r);
    ctx.lineTo(r * 0.26, 0);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,255,255,.34)';
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.lineTo(-r * 0.26, 0);
    ctx.lineTo(0, r);
    ctx.strokeStyle = 'rgba(255,255,255,.72)';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    drawStar4(13, -15, 6.5, 2.2, t * 2 + e.phase, C.white);
    ctx.restore();
  }

  function drawRock(e, y) {
    ctx.save();
    ctx.translate(e.x, y);
    ctx.rotate(e.rot);
    const r = e.r;

    // 底部暗影
    ctx.fillStyle = 'rgba(23,10,51,.28)';
    ctx.beginPath();
    ctx.ellipse(2, r * 0.5, r * 1.02, r * 0.78, 0, 0, TAU);
    ctx.fill();

    // 礁石轮廓
    ctx.beginPath();
    for (let i = 0; i < e.poly.length; i++) {
      const q = e.poly[i];
      const px = Math.cos(q.a) * r * q.f;
      const py = Math.sin(q.a) * r * q.f;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    const rg = ctx.createLinearGradient(-r, -r, r, r);
    rg.addColorStop(0, '#FF3BA7');
    rg.addColorStop(0.52, '#B21DE0');
    rg.addColorStop(1, '#4A18B8');
    ctx.fillStyle = rg;
    ctx.fill();
    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 5.5;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // 高光切面
    ctx.save();
    ctx.rotate(-0.25);
    ctx.beginPath();
    ctx.moveTo(-r * 0.08, -r * 0.72);
    ctx.lineTo(r * 0.28, -r * 0.48);
    ctx.lineTo(r * 0.04, -r * 0.1);
    ctx.lineTo(-r * 0.24, -r * 0.36);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,230,0,.55)';
    ctx.fill();
    ctx.restore();

    // 愤怒小眼
    ctx.fillStyle = C.ink;
    ctx.beginPath();
    ctx.ellipse(-r * 0.28, -r * 0.2, r * 0.075, r * 0.12, 0.2, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(r * 0.14, -r * 0.25, r * 0.075, r * 0.12, -0.2, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-r * 0.42, -r * 0.4);
    ctx.lineTo(-r * 0.2, -r * 0.33);
    ctx.moveTo(r * 0.3, -r * 0.44);
    ctx.lineTo(r * 0.1, -r * 0.37);
    ctx.stroke();

    // KPI 黄色标签
    ctx.save();
    ctx.translate(r * 0.1, r * 0.3);
    ctx.rotate(0.16);
    ctx.fillStyle = C.ink;
    ctx.fillRect(-r * 0.76 + 2.5, -10 + 2.5, r * 1.52, 20);
    ctx.fillStyle = C.yellow;
    ctx.fillRect(-r * 0.76, -10, r * 1.52, 20);
    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 2.6;
    ctx.strokeRect(-r * 0.76, -10, r * 1.52, 20);
    ctx.fillStyle = C.ink;
    ctx.font = '900 12px "Arial Black", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('KPI', 0, 1);
    ctx.restore();

    ctx.restore();
  }

  function drawJelly(e, y, t) {
    const bob = Math.sin(t * 4.2 + e.phase) * 4;
    const jx = e.curX !== undefined ? e.curX : e.x;
    ctx.save();
    ctx.translate(jx, y + bob);

    // 光晕
    const gg = ctx.createRadialGradient(0, -6, 4, 0, -6, 52 + Math.sin(t * 4 + e.phase) * 4);
    gg.addColorStop(0, 'rgba(255,45,155,.26)');
    gg.addColorStop(0.6, 'rgba(255,45,155,.1)');
    gg.addColorStop(1, 'rgba(255,45,155,0)');
    ctx.fillStyle = gg;
    ctx.beginPath();
    ctx.arc(0, -6, 54, 0, TAU);
    ctx.fill();

    // 触手
    for (let i = 0; i < 4; i++) {
      const ox = -19 + i * 12.5;
      const sw = Math.sin(t * 5 + e.phase + i * 1.3) * 7;
      ctx.beginPath();
      ctx.moveTo(ox, 5);
      ctx.bezierCurveTo(ox + sw, 18, ox - sw, 28, ox + sw * 0.6, 40 + (i % 2) * 4);
      ctx.strokeStyle = C.ink;
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.strokeStyle = i % 2 ? C.cyan : C.orange;
      ctx.lineWidth = 4.5;
      ctx.stroke();
    }

    // 伞盖
    ctx.beginPath();
    ctx.moveTo(-28, 6);
    ctx.bezierCurveTo(-32, -20, -16, -32, 0, -32);
    ctx.bezierCurveTo(16, -32, 32, -20, 28, 6);
    ctx.bezierCurveTo(19, 15, 10, 17, 0, 17);
    ctx.bezierCurveTo(-10, 17, -19, 15, -28, 6);
    ctx.closePath();
    const bg = ctx.createLinearGradient(0, -34, 0, 18);
    bg.addColorStop(0, '#FF6BC4');
    bg.addColorStop(1, '#E600FF');
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 5;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // 伞沿高光
    ctx.beginPath();
    ctx.moveTo(-20, 4);
    ctx.quadraticCurveTo(0, 12, 20, 4);
    ctx.strokeStyle = C.yellow;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.stroke();

    // 眼睛
    ctx.fillStyle = C.white;
    ctx.beginPath();
    ctx.ellipse(-10, -9, 6.5, 7.5, 0, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(10, -9, 6.5, 7.5, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = C.ink;
    ctx.beginPath();
    ctx.arc(-9, -8, 3.2, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(11, -8, 3.2, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(-18, -18);
    ctx.lineTo(-5, -15);
    ctx.moveTo(18, -18);
    ctx.lineTo(5, -15);
    ctx.stroke();

    // 画饼金币
    ctx.save();
    ctx.translate(0, -44 + Math.sin(t * 3 + e.phase) * 2);
    ctx.rotate(Math.sin(t * 2 + e.phase) * 0.12);
    ctx.fillStyle = C.ink;
    ctx.beginPath();
    ctx.arc(2, 2.5, 12.5, 0, TAU);
    ctx.fill();
    ctx.fillStyle = C.yellow;
    ctx.beginPath();
    ctx.arc(0, 0, 12.5, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 8, 0, TAU);
    ctx.strokeStyle = C.orange;
    ctx.lineWidth = 2;
    ctx.setLineDash([3, 3]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = C.ink;
    ctx.font = '900 12px "Microsoft YaHei", "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('饼', 0, 0.5);
    ctx.restore();

    ctx.restore();
  }

  function drawVortex(e, y, t) {
    ctx.save();
    ctx.translate(e.x, y);

    // 外圈吸力场
    const pulse = 1 + Math.sin(t * 3 + e.phase) * 0.05;
    ctx.save();
    ctx.rotate(t * 0.7 + e.phase);
    ctx.setLineDash([6, 12]);
    ctx.strokeStyle = 'rgba(255,230,0,.42)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, 66 * pulse, 0, TAU);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = 'rgba(23,10,51,.2)';
    ctx.beginPath();
    ctx.arc(0, 0, 52, 0, TAU);
    ctx.fill();

    // 三条螺旋臂
    const cols = [C.lime, C.yellow, C.cyan];
    for (let arm = 0; arm < 3; arm++) {
      ctx.beginPath();
      for (let a = 0; a <= 8.6; a += 0.16) {
        const rr = 8 + a * 5.0;
        const ang = arm * (TAU / 3) + a * 1.02 + t * 2.3 + e.phase;
        const px = Math.cos(ang) * rr;
        const py = Math.sin(ang) * rr;
        if (a === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.lineCap = 'round';
      ctx.strokeStyle = C.ink;
      ctx.lineWidth = 12;
      ctx.stroke();
      ctx.strokeStyle = cols[arm];
      ctx.lineWidth = 6.5;
      ctx.stroke();
    }

    // 中心黑洞
    ctx.beginPath();
    ctx.arc(0, 0, 15, 0, TAU);
    ctx.fillStyle = C.ink;
    ctx.fill();
    ctx.strokeStyle = C.white;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.fillStyle = C.yellow;
    ctx.font = '900 12px "Microsoft YaHei", "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('卷', 0, 0.5);
    ctx.restore();
  }

  function drawEntities(t) {
    for (const e of S.entities) {
      if (e.dead) continue;
      const y = playerY - (e.worldD - S.dist) * pxPerM;
      if (y < -110 || y > H + 120) continue;
      if (e.kind === 'orb') drawOrb(e, y, t);
      else if (e.kind === 'rock') drawRock(e, y);
      else if (e.kind === 'jelly') {
        const bob = Math.sin(t * 4.2 + e.phase) * 4;
        drawJelly(e, y, t);
        void bob;
      } else if (e.kind === 'vortex') {
        drawVortex(e, y, t);
      }
    }
  }

  function drawHeroAt(x, y, scale, tilt, blink) {
    if (!heroReady) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt || 0);
    if (blink) ctx.globalAlpha = 0.52 + 0.48 * Math.abs(Math.sin(visualTime * 23));
    ctx.drawImage(heroImg, -120 * scale, -146 * scale, 240 * scale, 292 * scale);
    ctx.restore();
  }

  function drawPlayer(t) {
    const x = player.x;
    const y = player.y + Math.sin(t * 5.2) * 1.5;
    const scale = clamp(W * 0.00118, 0.40, 0.48) * (S.boosting ? 1.05 : 1);

    // 水面影子与尾迹
    ctx.save();
    ctx.fillStyle = 'rgba(23,10,51,.28)';
    ctx.beginPath();
    ctx.ellipse(x, y + 22, 52 * (scale / 0.46), 26 * (scale / 0.46), 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.6)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    const wv = (Math.sin(t * 9) + 1) * 5;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(x + side * 28, y + 30);
      ctx.quadraticCurveTo(x + side * (48 + wv), y + 52, x + side * (30 + wv), y + 82);
      ctx.stroke();
    }
    ctx.restore();

    // 开疯尾焰
    if (S.boosting) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const grd = ctx.createRadialGradient(x, y + 26, 6, x, y + 26, 105);
      grd.addColorStop(0, 'rgba(255,230,0,.4)');
      grd.addColorStop(0.45, 'rgba(255,45,155,.2)');
      grd.addColorStop(1, 'rgba(20,229,255,0)');
      ctx.fillStyle = grd;
      ctx.beginPath();
      ctx.arc(x, y + 26, 108, 0, TAU);
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.lineCap = 'round';
      ctx.globalAlpha = 0.92;
      for (let i = 0; i < 6; i++) {
        const px = x + (-33 + i * 13) * (scale / 0.46);
        const len = 64 + Math.sin(t * 24 + i * 1.7) * 17 + (S.boostMeter < 30 ? 20 : 0);
        ctx.beginPath();
        ctx.moveTo(px, y + 34);
        ctx.quadraticCurveTo(px + Math.sin(t * 18 + i) * 16, y + 36 + len * 0.5, px + Math.sin(t * 15 + i * 2) * 22, y + 36 + len);
        ctx.strokeStyle = 'rgba(23,10,51,.35)';
        ctx.lineWidth = 15;
        ctx.stroke();
        ctx.strokeStyle = RAINBOW[i];
        ctx.lineWidth = 9;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,.75)';
        ctx.lineWidth = 3;
        ctx.stroke();
      }
      ctx.restore();
    }

    // 无敌泡泡 / 内卷减速标记
    if (S.invuln > 0) {
      ctx.save();
      ctx.translate(x, y - 2);
      const rr = 54 + Math.sin(t * 10) * 2.5;
      ctx.strokeStyle = 'rgba(255,253,245,.9)';
      ctx.lineWidth = 3.5;
      ctx.setLineDash([10, 10]);
      ctx.lineDashOffset = -t * 70;
      ctx.beginPath();
      ctx.arc(0, 0, rr, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(20,229,255,.75)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, rr - 8, -0.6, 0.7);
      ctx.stroke();
      ctx.restore();
    }
    if (S.slowTimer > 0.02 && !S.boosting && S.invuln <= 0) {
      ctx.save();
      ctx.translate(x, y - 4);
      ctx.rotate(t * 4);
      ctx.strokeStyle = 'rgba(255,230,0,.9)';
      ctx.lineWidth = 3.5;
      ctx.setLineDash([5, 9]);
      ctx.beginPath();
      ctx.arc(0, 0, 49, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }

    // 影子、尾流、角色
    ctx.save();
    ctx.globalAlpha = 0.26;
    ctx.fillStyle = C.ink;
    ctx.beginPath();
    ctx.ellipse(x + 2, y + 18, 38, 16, 0, 0, TAU);
    ctx.fill();
    ctx.restore();

    drawHeroAt(x, y, scale, player.tilt + Math.sin(t * 2.3) * 0.016, S.invuln > 0);
  }

  function drawSpeedLines(t) {
    ctx.save();
    ctx.lineCap = 'round';
    const cx = player.x;
    const cy = player.y - 20;
    for (let i = 0; i < 22; i++) {
      const ang = i * 2.39996 + t * 0.4;
      const rr = 105 + mod(t * 880 + i * 97, 300);
      const len = 46 + (i % 4) * 13;
      if (rr > 440) continue;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      ctx.strokeStyle = i % 3 === 0 ? 'rgba(255,230,0,.48)' : (i % 3 === 1 ? 'rgba(20,229,255,.42)' : 'rgba(255,255,255,.5)');
      ctx.lineWidth = 2 + (i % 3);
      ctx.beginPath();
      ctx.moveTo(cx + ca * rr, cy + sa * rr);
      ctx.lineTo(cx + ca * (rr + len), cy + sa * (rr + len));
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawCoverHero(t) {
    if (!heroReady || coverHero.scale <= 0) return;
    const s = coverHero.scale;
    const cx = coverHero.x;
    const cy = coverHero.y + Math.sin(t * 2.0) * 5;

    // 光晕
    const hg = ctx.createRadialGradient(cx, cy, 8, cx, cy, s * 178);
    hg.addColorStop(0, 'rgba(255,230,0,.38)');
    hg.addColorStop(0.4, 'rgba(255,45,155,.2)');
    hg.addColorStop(0.75, 'rgba(20,229,255,.08)');
    hg.addColorStop(1, 'rgba(20,229,255,0)');
    ctx.fillStyle = hg;
    ctx.beginPath();
    ctx.arc(cx, cy, s * 178, 0, TAU);
    ctx.fill();

    // 旋转虚线环
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(t * 0.32);
    ctx.strokeStyle = 'rgba(255,230,0,.84)';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.setLineDash([s * 16, s * 19]);
    ctx.beginPath();
    ctx.arc(0, 0, s * 136, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.rotate(-t * 0.9);
    ctx.strokeStyle = 'rgba(20,229,255,.6)';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([4, 11]);
    ctx.beginPath();
    ctx.arc(0, 0, s * 155, 0, TAU);
    ctx.stroke();
    ctx.restore();

    // 环绕宝石
    const orbitR = Math.min(s * 140, W * 0.42);
    for (let i = 0; i < 3; i++) {
      const a = t * 0.66 + i * (TAU / 3) + 0.5;
      drawMiniGem(cx + Math.cos(a) * orbitR, cy - 6 + Math.sin(a) * s * 70, 8.5 + (i === 0 ? 2 : 0), a);
    }

    drawHeroAt(cx, cy, s, Math.sin(t * 1.5) * 0.032 - 0.012, false);
  }

  function drawTitleStars(t) {
    for (const st of titleStars) {
      const alpha = 0.28 + 0.42 * (0.5 + 0.5 * Math.sin(t * 1.5 + st.phase));
      ctx.save();
      ctx.globalAlpha = alpha;
      drawStar4(st.u * W, st.v * H, st.size, st.size * 0.28, st.rot + Math.sin(t * 0.45 + st.phase) * 0.2, st.col);
      ctx.restore();
    }
  }

  /* ============================================================
   *  帧渲染
   * ============================================================ */
  let lastTs = 0;

  function update(dt) {
    visualTime += dt;
    if (S.state !== 'paused') {
      updateParticlesList(S.particles, dt);
      updateParticlesList(S.topParticles, dt);
      updateFloaters(dt);
      if (S.shake > 0) S.shake = Math.max(0, S.shake - dt * 42);
      if (S.flash > 0) S.flash = Math.max(0, S.flash - dt * 3.6);
    }
    if (S.state === 'title') {
      attractD += dt * 25;
      return;
    }
    if (S.state === 'countdown') {
      updateCountdown(dt);
      updateHud(false);
      return;
    }
    if (S.state === 'playing') {
      updatePlaying(dt);
      return;
    }
    // paused：画面冻结；result：粒子继续落，水波慢慢流，计时与实体冻结
  }

  function render(t) {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, W, H);

    const sx = S.shake > 0 ? (Math.random() * 2 - 1) * S.shake : 0;
    const sy = S.shake > 0 ? (Math.random() * 2 - 1) * S.shake : 0;

    ctx.save();
    ctx.translate(sx, sy);

    if (S.state === 'title') {
      drawBackground(t, attractD);
      drawTitleStars(t);
      drawCoverHero(t);
    } else {
      drawBackground(t, S.dist);
      drawEntities(S.time);
      if (S.boosting) drawSpeedLines(t);
      drawPlayer(t);
      drawParticlesOn(ctx, S.particles, false);
      drawFloaters();
    }
    ctx.restore();

    // 开疯边缘染色
    if (S.boosting) {
      const eg = ctx.createRadialGradient(W / 2, playerY, W * 0.2, W / 2, playerY, H * 0.72);
      eg.addColorStop(0, 'rgba(255,45,155,0)');
      eg.addColorStop(0.65, 'rgba(255,45,155,.08)');
      eg.addColorStop(1, 'rgba(255,230,0,.22)');
      ctx.fillStyle = eg;
      ctx.fillRect(0, 0, W, H);
    }

    // 受击 / 冲刺闪屏
    if (S.flash > 0) {
      ctx.save();
      ctx.globalAlpha = clamp(S.flash * 0.34, 0, 0.42);
      ctx.fillStyle = S.flashColor;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }

    // 顶层庆祝特效
    if (fxCtx) {
      fxCtx.setTransform(DPR, 0, 0, DPR, 0, 0);
      fxCtx.clearRect(0, 0, W, H);
      if (S.topParticles.length) drawParticlesOn(fxCtx, S.topParticles, true);
    }
  }

  function frame(ts) {
    if (!lastTs) lastTs = ts;
    const dt = Math.min(0.033, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;
    update(dt);
    render(visualTime);
    requestAnimationFrame(frame);
  }

  /* ============================================================
   *  输入事件
   * ============================================================ */
  function onPointerDown(e) {
    if (S.state !== 'playing' && S.state !== 'countdown') return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (drag.active) return;
    e.preventDefault();
    drag.active = true;
    drag.id = e.pointerId;
    drag.target = canvasX(e);
    hideHint();
    try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
  }
  function onPointerMove(e) {
    if (!drag.active || e.pointerId !== drag.id) return;
    e.preventDefault();
    drag.target = canvasX(e);
  }
  function onPointerEnd(e) {
    if (!drag.active || e.pointerId !== drag.id) return;
    drag.active = false;
    drag.id = null;
    try { canvas.releasePointerCapture(e.pointerId); } catch (err) {}
  }

  canvas.addEventListener('pointerdown', onPointerDown, { passive: false });
  canvas.addEventListener('pointermove', onPointerMove, { passive: false });
  canvas.addEventListener('pointerup', onPointerEnd);
  canvas.addEventListener('pointercancel', onPointerEnd);
  canvas.addEventListener('lostpointercapture', onPointerEnd);
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  // 开疯按钮：pointerdown 立即响应；click(detail=0) 兼容键盘/读屏
  boostBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    aud('ensure');
    toggleBoost();
  }, { passive: false });
  boostBtn.addEventListener('click', (e) => {
    if (e.detail === 0) {
      aud('ensure');
      toggleBoost();
    }
  });

  startBtn.addEventListener('click', () => {
    aud('ensure');
    startRun();
  });
  againBtn.addEventListener('click', () => {
    aud('ensure');
    startRun();
  });
  restartBtn.addEventListener('click', () => {
    aud('ensure');
    startRun();
  });
  homeBtn.addEventListener('click', goHome);
  pauseHomeBtn.addEventListener('click', goHome);
  resumeBtn.addEventListener('click', () => {
    aud('click');
    resumeGame();
  });
  pauseBtn.addEventListener('click', () => {
    aud('click');
    if (S.state === 'playing') pauseGame();
  });
  muteBtn.addEventListener('click', toggleMute);
  pauseMuteBtn.addEventListener('click', toggleMute);
  resultMuteBtn.addEventListener('click', toggleMute);
  copyBtn.addEventListener('click', copyResult);

  window.addEventListener('keydown', (e) => {
    const code = e.code;
    const tag = (document.activeElement && document.activeElement.tagName) || '';
    const onButton = tag === 'BUTTON';

    if (S.state === 'title') {
      if (code === 'Enter' || code === 'Space') {
        if (onButton) return;
        e.preventDefault();
        aud('ensure');
        startRun();
      }
      return;
    }
    if (S.state === 'result') {
      if (code === 'KeyR' && !e.repeat) {
        e.preventDefault();
        aud('ensure');
        startRun();
      } else if ((code === 'Enter' || code === 'Space') && !onButton && !e.repeat) {
        e.preventDefault();
        aud('ensure');
        startRun();
      } else if (code === 'Escape' && !e.repeat) {
        e.preventDefault();
        goHome();
      }
      return;
    }
    if (S.state === 'paused') {
      if (code === 'KeyP' || code === 'Escape') {
        if (!e.repeat) { e.preventDefault(); aud('click'); resumeGame(); }
      } else if ((code === 'Enter' || code === 'Space') && !onButton && !e.repeat) {
        e.preventDefault();
        aud('click');
        resumeGame();
      } else if (code === 'KeyR' && !e.repeat) {
        e.preventDefault();
        startRun();
      }
      return;
    }
    if (S.state === 'countdown' || S.state === 'playing') {
      if (code === 'ArrowLeft' || code === 'KeyA') {
        e.preventDefault();
        keys.left = true;
        hideHint();
      } else if (code === 'ArrowRight' || code === 'KeyD') {
        e.preventDefault();
        keys.right = true;
        hideHint();
      } else if (code === 'Space' || code === 'ShiftLeft' || code === 'ShiftRight') {
        e.preventDefault();
        if (!e.repeat && S.state === 'playing') {
          aud('ensure');
          toggleBoost();
        }
      } else if (code === 'KeyP' || code === 'Escape') {
        if (!e.repeat) {
          e.preventDefault();
          aud('click');
          if (S.state === 'playing') pauseGame();
        }
      } else if (code === 'KeyR') {
        if (!e.repeat) {
          e.preventDefault();
          startRun();
        }
      }
    }
  });

  window.addEventListener('keyup', (e) => {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') keys.left = false;
    if (e.code === 'ArrowRight' || e.code === 'KeyD') keys.right = false;
  });

  window.addEventListener('blur', () => {
    keys.left = false;
    keys.right = false;
    if (S.state === 'playing') pauseGame();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && S.state === 'playing') pauseGame();
  });

  let resizeRaf = 0;
  function scheduleResize() {
    if (resizeRaf) return;
    resizeRaf = requestAnimationFrame(() => {
      resizeRaf = 0;
      resize();
    });
  }
  window.addEventListener('resize', scheduleResize);
  window.addEventListener('orientationchange', () => setTimeout(scheduleResize, 220));
  if (typeof ResizeObserver === 'function') {
    try { new ResizeObserver(scheduleResize).observe(stageEl); } catch (e) {}
  }

  /* ============================================================
   *  调试 API（仅 ?debug=1）
   * ============================================================ */
  function entitiesSnapshot() {
    const out = [];
    for (const e of S.entities) {
      if (e.dead) continue;
      const y = playerY - (e.worldD - S.dist) * pxPerM;
      let curX = e.x;
      if (e.kind === 'jelly') curX = clamp(e.baseX + Math.sin(S.time * e.spd + e.phase) * e.amp, 38, W - 38);
      out.push({
        kind: e.kind, x: e.x, y, r: e.r, cr: e.cr || 0, worldD: e.worldD, curX
      });
    }
    return out;
  }

  function debugSnapshot() {
    return {
      state: S.state,
      dist: S.dist,
      targetDistance: TARGET,
      timeLeft: S.timeLeft,
      hull: S.hull,
      boostMeter: S.boostMeter,
      boosting: S.boosting,
      gems: S.gems,
      near: S.near,
      smash: S.smash,
      hits: S.hits,
      speed: S.speed,
      playerX: player.x,
      playerY: playerY,
      W, H,
      boostReady: S.state === 'playing' && S.boostMeter >= BOOST_MIN && !S.boosting,
      result: S.result ? {
        cause: S.result.cause, win: S.result.win, title: S.result.title, emoji: S.result.emoji,
        grade: S.result.grade, value: S.result.value, distance: S.result.distance,
        timeLeft: S.result.timeLeft, elapsed: S.result.elapsed, achCount: S.result.achCount,
        unlocked: S.result.unlocked.slice()
      } : null,
      entities: entitiesSnapshot()
    };
  }

  if (DEBUG) {
    window.__NR = {
      snapshot: debugSnapshot,
      entities: entitiesSnapshot,
      start() {
        if (S.state === 'title' || S.state === 'result' || S.state === 'paused') {
          aud('ensure');
          startRun();
          return true;
        }
        return false;
      },
      setTarget(x) {
        drag.active = false;
        drag.target = clamp(Number(x) || 0, 30, W - 30);
      },
      boost() {
        toggleBoost();
      },
      forceEnd(cause, opts) {
        if (!['timeout', 'capsize', 'win'].includes(cause)) return false;
        const o = opts || {};
        S.state = 'playing';
        if (o.dist !== undefined) S.dist = Math.max(0, Number(o.dist) || 0);
        else if (cause === 'win') S.dist = Math.max(S.dist, TARGET);
        if (o.timeLeft !== undefined) S.timeLeft = Math.max(0, Number(o.timeLeft) || 0);
        if (cause === 'timeout' && o.timeLeft === undefined) S.timeLeft = 0;
        if (o.gems !== undefined) S.gems = Math.max(0, Math.floor(Number(o.gems) || 0));
        if (o.near !== undefined) S.near = Math.max(0, Math.floor(Number(o.near) || 0));
        if (o.smash !== undefined) S.smash = Math.max(0, Math.floor(Number(o.smash) || 0));
        if (o.hits !== undefined) S.hits = Math.max(0, Math.floor(Number(o.hits) || 0));
        if (o.hull !== undefined) S.hull = clamp(Math.floor(Number(o.hull) || 0), 0, MAX_HULL);
        else if (cause === 'capsize') S.hull = 0;
        else if (cause !== 'win') S.hull = Math.max(1, S.hull);
        if (cause === 'win') S.hull = Math.max(1, S.hull);
        finishRun(cause);
        return true;
      }
    };
  }

  /* ============================================================
   *  初始化
   * ============================================================ */
  S.best = loadBest();
  resize();
  syncChrome();
  updateHud(true);
  updateMuteUI();
  updateBestLine();
  requestAnimationFrame(() => {
    measureCoverGap();
  });
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => {
      if (S.state === 'title') measureCoverGap();
    }).catch(() => {});
  }
  requestAnimationFrame(frame);
})();
