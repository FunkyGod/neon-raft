(() => {
  'use strict';

  /* ============================================================
   *  霓虹疯流 · 一分钟高贵 — Three.js 3D 俯冲激流版
   *  竖屏 3D 卡通涂鸦 / 60s 时间挑战 / 距离 + 成就结算
   *  玩法数值与逻辑坐标沿用 V1 契约，渲染层由 Three.js + Sculta 资产重写。
   * ============================================================ */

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

  // Three.js 世界参数：逻辑 x(px) 映射到河道横向世界坐标；逻辑距离(m) 映射到世界 z
  const ZUNIT = 0.46;          // 每米前进对应世界 z 单位
  const RIVER_HALF = 2.6;      // 河道半宽（世界单位，约等于玩家线处屏幕半宽）
  const HERO_SCALE = 0.64;
  // 3D 物理碰撞体积（世界单位，XZ 平面圆 + 连续扫掠）：与场景中模型轮廓对齐
  const BOAT_R = 0.44;
  const ROCK_R_BASE = 0.38;
  const JELLY_R = 0.46;
  const ORB_R = 0.50;
  const VORTEX_PULL_R = 2.7;
  const VORTEX_CORE_R = 0.95;
  const NEAR_GAP = 0.28;

  const T = window.THREE || null;
  const GLTFLoaderCtor = window.GLTFLoader || null;

  // V4 糖果水滑梯配色：亮青水面 + 粉紫峡谷 + 奶黄奶油边，描边使用深靛蓝而非纯黑
  const C = {
    ink: '#2B1C68', deep: '#6C8CFF', violet: '#9B7BFF', purple: '#6A59E8',
    pink: '#FF7BC6', hot: '#FF5FA8', orange: '#FFB36B', yellow: '#FFE36E',
    lime: '#B8F36B', cyan: '#6BE7FF', blue: '#45A9FF', white: '#FFFDF8',
    cream: '#FFF4E0'
  };
  const RAINBOW = [C.pink, C.orange, C.yellow, C.lime, C.cyan, C.violet];
  const RAIN_RAW = [
    [1.0, 0.52, 0.80], [1.0, 0.72, 0.44], [1.0, 0.90, 0.48],
    [0.78, 0.97, 0.50], [0.48, 0.92, 1.0], [0.68, 0.56, 1.0]
  ];
  const RAIN_RAW_CSS = {
    [C.pink]: [1.0, 0.52, 0.80], [C.orange]: [1.0, 0.72, 0.44], [C.yellow]: [1.0, 0.90, 0.48],
    [C.lime]: [0.78, 0.97, 0.50], [C.cyan]: [0.48, 0.92, 1.0], [C.violet]: [0.68, 0.56, 1.0],
    [C.white]: [1.0, 0.99, 0.97], [C.cream]: [1.0, 0.96, 0.86], [C.hot]: [1.0, 0.46, 0.72]
  };

  const RATINGS = [
    { min: 0, title: '牛马失败者', emoji: '🥴', grade: 'F', line: '纯血牛马，建议回工位继续拉磨。' },
    { min: 450, title: '摸鱼漂移生', emoji: '🐟', grade: 'D', line: '水感还行，但野心只漂了半口气。' },
    { min: 1000, title: '癫疯实习生', emoji: '🌀', grade: 'C', line: '疯是疯了，方向还不太高贵。' },
    { min: 1700, title: '霓虹弄潮儿', emoji: '⚡', grade: 'B', line: '浪得很花，可惜终点没追上你。' },
    { min: 2250, title: '彩虹暴发户', emoji: '🌈', grade: 'A', line: '富得流油，就是慢了那么一步。' },
    { min: 2650, title: '无冕高贵种', emoji: '👑', grade: 'S', line: '只差一点点，高贵却已经溢出屏幕。' }
  ];
  const WIN_RATINGS = {
    S: { title: '天选高贵种', emoji: '👑', grade: 'S', line: '速度、泡泡、疯值全部拉满，连闸门都为你鼓掌。' },
    A: { title: '彩虹暴发户', emoji: '🌈', grade: 'A', line: '高贵来得又快又猛，终点已被你染成彩虹。' },
    B: { title: '高贵通关者', emoji: '👑', grade: 'B', line: '闸门没关上——从今天起，你不再是被选择的物种。' }
  };
  const ACH_DEFS = [
    {
      id: 'gems', icon: 'ico-gem', name: '虹泡富翁',
      detail: () => `虹彩泡泡 ${Math.min(S.gems, 999)}/${GEM_GOAL}`,
      on: () => S.gems >= GEM_GOAL
    },
    {
      id: 'near', icon: 'ico-near', name: '擦身大师',
      detail: () => `擦身 ${S.near}/6`,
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
  const xToWorld = (x) => ((x - W / 2) / (W / 2)) * RIVER_HALF;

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
  function rawColor(hex) {
    if (RAIN_RAW_CSS[hex]) return RAIN_RAW_CSS[hex];
    const h = hex.replace('#', '');
    const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }

  /* ---------- DOM ---------- */
  const stageEl = $('stage');
  const canvas = $('game');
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

  const Sound = window.NRSound || null;
  function aud(name, ...args) {
    if (!Sound || typeof Sound[name] !== 'function') return;
    try { return Sound[name](...args); } catch (e) { /* 声音失败绝不影响游戏 */ }
  }

  /* ---------- 尺寸与状态 ---------- */
  let W = 360;
  let H = 640;
  let DPR = 1;
  let playerY = 435;
  let pxPerM = 4.64;
  let viewAhead = 120;
  let visualTime = 0;
  let attractD = 0;
  let toastTimer = 0;
  let coverCenterY = 0.58;
  let entSeq = 1;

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
    flashColor: '#FF9ED6',
    entities: [],
    topParticles: [],
    floaters: [],
    cursorD: 160,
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
    best: null
  };
  const player = { x: 180, y: 435, vx: 0, tilt: 0 };
  const keys = { left: false, right: false };
  const drag = { active: false, id: null, target: 180 };

  const hudCache = {
    time: '', dist: -1, prog: -1, speed: -1, hull: -1, gems: -1, near: -1,
    boostPct: -1, ready: null, boosting: null, state: '', warn: null
  };

  function measureCoverGap() {
    const gr = heroGapEl.getBoundingClientRect();
    const sr = stageEl.getBoundingClientRect();
    const top = gr.top - sr.top - stageEl.clientTop;
    const center = top + gr.height / 2 + 2;
    coverCenterY = clamp(center / Math.max(1, H), 0.42, 0.78);
  }

  function resize() {
    const oldW = W;
    const oldH = H;
    W = Math.max(280, stageEl.clientWidth || window.innerWidth);
    H = Math.max(420, stageEl.clientHeight || window.innerHeight);
    if (window.innerHeight <= 500 && window.innerWidth > window.innerHeight && S.state === 'playing') {
      pauseGame();
    }
    DPR = clamp(window.devicePixelRatio || 1, 1, 2);
    if (fxTop) {
      fxTop.width = Math.round(W * DPR);
      fxTop.height = Math.round(H * DPR);
      fxTop.style.width = W + 'px';
      fxTop.style.height = H + 'px';
    }
    playerY = Math.round(H * 0.68);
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
    if (oldH !== H || oldW !== W) {
      measureCoverGap();
      resizeRenderer();
    }
  }

  /* ============================================================
   *  Three.js 3D 场景
   * ============================================================ */
  const GLB_DATA = {
    jelly: '__GLB_JELLY__',
    crystal: '__GLB_CRYSTAL__',
    gate: '__GLB_GATE__'
  };

  let scene = null, camera = null, renderer = null;
  let staticReady = false;
  let assetsReady = false;
  let assetsError = null;
  let toonGrad = null;
  let outlineMat = null;
  let renderScale = 1;
  let maxRenderScale = 1;
  let sceneTime = 0;
  let titleLookY = 1.2;
  let gateRoot = null;
  let gateGlow = null;
  let gateBulbMat = null;
  let gateTemplate = null;
  let jellyTemplate = null;
  let crystalTemplate = null;
  let gpuName = 'unknown';
  let waterMat = null, waterMesh = null, skyMesh = null, bankMat = null;
  let decorScrollA = null, decorScrollB = null, decorBubbles = null;
  let paddleGroup = null, paddleGroupB = null;
  let orbBubbleInst = null, orbStarInst = null;
  const orbDummy = T ? new T.Object3D() : null;
  let MAX_ORBS = 64;

  const HERO = {
    root: null, head: null, flag: null,
    paddleL: null, paddleR: null, flames: [], rowT: 0, glow: null, lantern: null
  };
  const camState = {
    pos: null, look: null, fov: 58, ready: false
  };
  const pools = { rock: [], jelly: [], vortex: [] };
  const activeEnt = new Map();
  const perf = {
    samples: [], fps: 60, maxMs: 16, acc: 0, timer: 0, lastAdjust: 0, calls: 0, tris: 0
  };

  /* ---------- 纹理 / 材质生成 ---------- */
  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return [c, c.getContext('2d')];
  }
  function wrapY(g, size, fn) {
    for (const dy of [-size, 0, size]) { g.save(); g.translate(0, dy); fn(); g.restore(); }
  }
  function wrapX(g, size, fn) {
    for (const dx of [-size, 0, size]) { g.save(); g.translate(dx, 0); fn(); g.restore(); }
  }

  function makeToon(p) {
    return new T.MeshToonMaterial({
      color: new T.Color(p.color),
      emissive: new T.Color(p.emissive || '#000000'),
      emissiveIntensity: p.ei === undefined ? 0.2 : p.ei,
      gradientMap: toonGrad,
      fog: true
    });
  }

  const GLB_MATS = {
    jellyPink: { color: '#ff7bc6', emissive: '#ff4fa8', ei: 0.14, outline: 1.03 },
    jellyCyan: { color: '#ff9dd4', emissive: '#ff6dbb', ei: 0.12, outline: 1.03 },
    jellyGold: { color: '#ffe27a', emissive: '#ffc94d', ei: 0.16, outline: 1.028 },
    jellyGlow: { color: '#ff4f9e', emissive: '#ff2f8f', ei: 0.22 },
    crystalPink: { color: '#ff8bd2', emissive: '#ff5fb8', ei: 0.17, outline: 1.032 },
    crystalCyan: { color: '#6be7ff', emissive: '#49c7ff', ei: 0.17, outline: 1.032 },
    rock: { color: '#9a86ff', emissive: '#705bf0', ei: 0.1, outline: 1.025 },
    archGold: { color: '#ffe06a', emissive: '#ffc24d', ei: 0.16, outline: 1.03 },
    pillarPink: { color: '#ff86cb', emissive: '#ff5fb8', ei: 0.14, outline: 1.03 },
    badgeCyan: { color: '#7cecff', emissive: '#55ccff', ei: 0.22, outline: 1.028 },
    badgePink: { color: '#ff8bd2', emissive: '#ff5fb8', ei: 0.2 },
    bulbMint: { color: '#d8ffc0', emissive: '#a8ff9a', ei: 0.35 }
  };

  function makeRiverTexture() {
    const size = 512;
    const RES = 1024;
    const [c, g] = makeCanvas(RES, RES);
    const rng = mulberry32(90125);
    const base = g.createLinearGradient(0, 0, RES, 0);
    base.addColorStop(0, '#0552ff'); base.addColorStop(0.32, '#0789ff');
    base.addColorStop(0.64, '#08c4ff'); base.addColorStop(1, '#0674ff');
    g.fillStyle = base; g.fillRect(0, 0, RES, RES);
    g.save(); g.scale(RES / size, RES / size);
    // 深蓝 / 紫蓝 水流带
    wrapY(g, size, () => {
      g.lineCap = 'round';
      const cols = ['rgba(2,44,190,.58)', 'rgba(40,32,235,.42)', 'rgba(0,180,255,.52)', 'rgba(118,68,255,.30)'];
      for (let i = 0; i < 9; i++) {
        const y = 32 + i * 56 + rng() * 16;
        g.strokeStyle = cols[i % cols.length];
        g.lineWidth = 20 + rng() * 26;
        g.beginPath();
        for (let x = -30; x <= size + 30; x += 34) {
          const yy = y + Math.sin(x * 0.022 + i * 1.7) * 24 + (rng() - 0.5) * 8;
          if (x === -30) g.moveTo(x, yy); else g.lineTo(x, yy);
        }
        g.stroke();
      }
    });
    // 白色卷浪、浪冠弧线与水泡
    wrapY(g, size, () => {
      g.lineCap = 'round';
      for (let i = 0; i < 28; i++) {
        const x = rng() * size, y = rng() * size, len = 30 + rng() * 72;
        g.strokeStyle = i % 4 === 0 ? 'rgba(255,255,255,.92)' : 'rgba(190,250,255,.62)';
        g.lineWidth = 2.4 + rng() * 3.8;
        g.beginPath();
        g.moveTo(x, y);
        g.bezierCurveTo(x + len * 0.3, y + 18 + rng() * 12, x + len * 0.66, y - 18 - rng() * 12, x + len, y + (rng() - 0.5) * 12);
        g.stroke();
        if (i % 3 === 0) { g.beginPath(); g.arc(x + len, y, 4 + rng() * 4, 0, TAU); g.stroke(); }
      }
      // 粗一点的浪冠月牙
      for (let i = 0; i < 10; i++) {
        const x = rng() * size, y = rng() * size, r = 18 + rng() * 24;
        g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 5 + rng() * 3;
        g.beginPath(); g.arc(x, y, r, Math.PI * 1.08, Math.PI * 1.86); g.stroke();
      }
      // 圆水泡串
      for (let i = 0; i < 8; i++) {
        const x = rng() * size, y = rng() * size;
        g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 2.4;
        for (let k = 0; k < 3; k++) { g.beginPath(); g.arc(x + k * 12, y - k * 7, 4 + k * 1.6, 0, TAU); g.stroke(); }
      }
    });
    // 涂鸦泼墨：粉 / 黄 / 荧光绿 / 紫（小面积高饱和点缀）
    wrapY(g, size, () => {
      const cols = ['rgba(255,45,155,.92)', 'rgba(255,230,0,.95)', 'rgba(184,255,26,.88)', 'rgba(166,100,255,.9)'];
      for (let i = 0; i < 14; i++) {
        const x = rng() * size, y = rng() * size, r = 4 + rng() * 9;
        g.fillStyle = cols[i % 4];
        g.beginPath();
        for (let k = 0; k < 9; k++) {
          const a = k / 8 * TAU;
          const rr = r * (0.62 + rng() * 0.7);
          const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr * 0.8;
          if (k) g.lineTo(px, py); else g.moveTo(px, py);
        }
        g.closePath(); g.fill();
        for (let s = 0; s < 3; s++) {
          g.beginPath();
          g.arc(x + (rng() - 0.5) * r * 3.8, y + (rng() - 0.5) * r * 2.8, 1.4 + rng() * 2.2, 0, TAU);
          g.fill();
        }
      }
      // 荧光涂鸦卷线 / 星星
      const scribble = ['rgba(255,230,0,.92)', 'rgba(255,45,155,.88)', 'rgba(255,255,255,.9)'];
      for (let i = 0; i < 5; i++) {
        g.strokeStyle = scribble[i % 3]; g.lineWidth = 3.2 + rng() * 2.4; g.lineCap = 'round';
        const x = rng() * size, y = rng() * size;
        g.beginPath(); g.moveTo(x, y);
        g.bezierCurveTo(x + 28, y - 24, x + 54, y + 24, x + 84, y - 6);
        g.stroke();
      }
      for (let i = 0; i < 7; i++) {
        const x = rng() * size, y = rng() * size, r = 5 + rng() * 5;
        g.fillStyle = i % 2 ? 'rgba(255,255,255,.92)' : 'rgba(255,230,0,.95)';
        g.beginPath();
        for (let k = 0; k < 8; k++) {
          const a = k / 8 * TAU; const rr = k % 2 === 0 ? r : r * 0.38;
          if (k === 0) g.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); else g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
        }
        g.closePath(); g.fill();
      }
    });
    // 半调网点
    g.fillStyle = 'rgba(255,255,255,.13)';
    for (let row = 0; row < 26; row++) {
      for (let col = 0; col < 33; col++) {
        const x = col * 16 + (row % 2) * 8;
        const y = row * 20;
        const rr = 1.2 + 1.4 * (0.5 + 0.5 * Math.sin(col * 0.55 + row * 0.31));
        g.beginPath(); g.arc(x, y, rr, 0, TAU); g.fill();
      }
    }
    g.restore();
    const tex = new T.CanvasTexture(c);
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    tex.colorSpace = T.NoColorSpace; // 自定义 shader 直接按 sRGB 数值输出
    tex.anisotropy = Math.min(4, renderer ? renderer.capabilities.getMaxAnisotropy() : 1);
    return tex;
  }

  function makeBankTexture() {
    const SZ = 512;
    const RES = 1024;
    const [c, g] = makeCanvas(RES, RES);
    const rng = mulberry32(424242);
    const bg = g.createLinearGradient(0, 0, 0, RES);
    bg.addColorStop(0, '#ff6cc6'); bg.addColorStop(0.28, '#ff2d9b');
    bg.addColorStop(0.55, '#8a2cff'); bg.addColorStop(0.82, '#3a14a8'); bg.addColorStop(1, '#230a66');
    g.fillStyle = bg; g.fillRect(0, 0, RES, RES);
    g.save(); g.scale(RES / SZ, RES / SZ);
    // 横向霓虹水带（水平方向须无缝）
    const bands = [
      ['#14e5ff', 0.74, 86], ['#ffe600', 0.68, 42], ['#b8ff1a', 0.62, 20], ['#ff7a1a', 0.6, 96]
    ];
    for (const [col, a, y0] of bands) {
      g.strokeStyle = col; g.globalAlpha = a; g.lineWidth = 14 + rng() * 12; g.lineCap = 'round';
      g.beginPath();
      for (let x = -20; x <= SZ + 20; x += 24) {
        const yy = y0 * SZ + Math.sin(x / SZ * TAU * 2 + y0 * 9) * 22;
        if (x === -20) g.moveTo(x, yy); else g.lineTo(x, yy);
      }
      g.stroke(); g.globalAlpha = 1;
    }
    // 大块涂鸦爽色三角
    g.fillStyle = 'rgba(255,230,0,.85)';
    g.beginPath(); g.moveTo(40, 420); g.lineTo(150, 310); g.lineTo(170, 460); g.closePath(); g.fill();
    g.fillStyle = 'rgba(20,229,255,.8)';
    g.beginPath(); g.moveTo(350, 80); g.lineTo(470, 60); g.lineTo(430, 180); g.closePath(); g.fill();
    // 星星、闪电
    const star = (x, y, r, fill, rot) => {
      g.save(); g.translate(x, y); g.rotate(rot || 0); g.fillStyle = fill;
      g.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = i / 8 * TAU; const rr = i % 2 === 0 ? r : r * 0.4;
        if (i === 0) g.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); else g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      g.closePath(); g.fill();
      g.strokeStyle = '#170a33'; g.lineWidth = Math.max(3, r * 0.14); g.stroke();
      g.restore();
    };
    star(70, 120, 34, '#ffffff', -0.2);
    star(300, 290, 30, '#ffe600', 0.25);
    star(440, 400, 24, '#b8ff1a', -0.3);
    wrapX(g, SZ, () => {
      // 闪电
      g.fillStyle = '#ffe600'; g.strokeStyle = '#170a33'; g.lineWidth = 5;
      const bolt = (x, y, s) => {
        g.beginPath();
        g.moveTo(x, y); g.lineTo(x + 26 * s, y - 12 * s); g.lineTo(x + 6 * s, y + 34 * s);
        g.lineTo(x + 34 * s, y + 26 * s); g.lineTo(x - 4 * s, y + 104 * s);
        g.lineTo(x + 10 * s, y + 52 * s); g.lineTo(x - 18 * s, y + 60 * s);
        g.closePath(); g.fill(); g.stroke();
      };
      bolt(200, 60, 1.1); bolt(400, 250, 0.85);
      // 巨型涂鸦字
      const text = (txt, x, y, size, fill, rot) => {
        g.save(); g.translate(x, y); g.rotate(rot || 0);
        g.font = `900 ${size}px "Microsoft YaHei", "PingFang SC", "Arial Black", sans-serif`;
        g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
        g.lineWidth = Math.max(8, size * 0.14); g.strokeStyle = '#170a33';
        g.strokeText(txt, 0, 0); g.fillStyle = fill; g.fillText(txt, 0, 0);
        g.restore();
      };
      text('贵', 86, 260, 170, '#ffe600', -0.12);
      text('疯', 330, 220, 150, '#14e5ff', 0.1);
      text('冲!', 250, 430, 92, '#ffffff', -0.08);
      text('NO KPI', 430, 150, 32, '#b8ff1a', 0.16);
    });
    // 半调网点装饰
    g.fillStyle = 'rgba(255,255,255,.18)';
    for (let row = 0; row < 18; row++) {
      for (let col = 0; col < 22; col++) {
        const x = col * 24 + (row % 2) * 12, y = row * 24 + 40;
        const rr = 1.4 + 2.6 * (0.5 + 0.5 * Math.sin(col * 0.5 + row * 0.4));
        g.beginPath(); g.arc(x, y, rr, 0, TAU); g.fill();
      }
    }
    // 滴落颜料
    const drips = ['#ffe600', '#14e5ff', '#ff2d9b', '#b8ff1a'];
    wrapX(g, SZ, () => {
      for (let i = 0; i < 10; i++) {
        const x = 20 + i * 52 + rng() * 20, y = 60 + rng() * 80, len = 40 + rng() * 120;
        g.fillStyle = drips[i % 4];
        g.beginPath(); g.roundRect(x, y, 9, len, 5); g.fill();
        g.beginPath(); g.arc(x + 4.5, y + len, 8, 0, TAU); g.fill();
      }
    });
    g.restore();
    const tex = new T.CanvasTexture(c);
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    tex.colorSpace = T.SRGBColorSpace;
    tex.anisotropy = Math.min(4, renderer ? renderer.capabilities.getMaxAnisotropy() : 1);
    return tex;
  }

  function makeSkyTexture() {
    const SZ = 512;
    const [c, g] = makeCanvas(SZ, SZ);
    const bg = g.createLinearGradient(0, 0, 0, SZ);
    bg.addColorStop(0, '#12083f'); bg.addColorStop(0.28, '#3413a0');
    bg.addColorStop(0.5, '#8d28e6'); bg.addColorStop(0.64, '#ff3f9f');
    bg.addColorStop(0.76, '#ff8e3c'); bg.addColorStop(0.84, '#ffe25a');
    g.fillStyle = bg; g.fillRect(0, 0, SZ, SZ);
    const rng = mulberry32(77031);
    // 星星
    for (let i = 0; i < 60; i++) {
      const x = rng() * SZ, y = rng() * SZ * 0.45, r = 1 + rng() * 2.6;
      g.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,.95)' : 'rgba(160,245,255,.8)';
      g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
    }
    // 大太阳 / 霓虹日轮
    const sunX = 350, sunY = 245, sr = 80;
    const sg = g.createRadialGradient(sunX, sunY, sr * 0.15, sunX, sunY, sr);
    sg.addColorStop(0, '#fffce0'); sg.addColorStop(0.45, '#ffe23a'); sg.addColorStop(0.8, '#ff8c2e'); sg.addColorStop(1, '#ff3d9d');
    g.fillStyle = sg; g.beginPath(); g.arc(sunX, sunY, sr, 0, TAU); g.fill();
    g.strokeStyle = '#ffe600'; g.lineWidth = 6; g.beginPath(); g.arc(sunX, sunY, sr + 18, 0, TAU); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 3; g.beginPath(); g.arc(sunX, sunY, sr + 36, 0, TAU); g.stroke();
    // 卡通云带 / 涂鸦喷漆
    const clouds = [
      ['rgba(255,92,180,.6)', 80, 140, 190, 50], ['rgba(20,229,255,.45)', 360, 110, 220, 44],
      ['rgba(106,27,255,.55)', 190, 330, 240, 48], ['rgba(255,230,0,.35)', 70, 260, 180, 36]
    ];
    for (const [col, x, y, w, h] of clouds) {
      g.fillStyle = col;
      g.beginPath();
      g.roundRect(x - w / 2, y - h / 2, w, h, h / 2); g.fill();
      g.beginPath(); g.arc(x - w * 0.2, y, h * 0.85, 0, TAU); g.fill();
      g.beginPath(); g.arc(x + w * 0.18, y - h * 0.15, h * 0.95, 0, TAU); g.fill();
    }
    // 放射线
    g.save(); g.translate(sunX, sunY); g.strokeStyle = 'rgba(255,230,0,.28)'; g.lineWidth = 16;
    for (let i = 0; i < 10; i++) {
      g.rotate(TAU / 10); g.beginPath(); g.moveTo(sr + 55, 0); g.lineTo(sr + 190 + (i % 2) * 40, 0); g.stroke();
    }
    g.restore();
    // 半调网点
    g.fillStyle = 'rgba(10,4,40,.22)';
    for (let row = 0; row < 12; row++) {
      for (let col = 0; col < 32; col++) {
        const x = col * 16 + (row % 2) * 8, y = 30 + row * 15;
        const rr = 1.6 + 2.4 * (0.5 + 0.5 * Math.sin(col * 0.4 + row * 0.7));
        g.beginPath(); g.arc(x, y, rr, 0, TAU); g.fill();
      }
    }
    // 地平线霓虹山剪影
    const hillCols = ['#2b0d72', '#1c0758', '#150747'];
    for (let layer = 0; layer < 3; layer++) {
      g.fillStyle = hillCols[layer];
      g.beginPath(); g.moveTo(0, SZ);
      const baseY = SZ * (0.82 + layer * 0.055);
      let x = 0;
      g.lineTo(0, baseY);
      let y = baseY;
      while (x < SZ) {
        const step = 28 + rng() * 38;
        const peak = baseY - (10 + rng() * 46) * (1 - layer * 0.22);
        g.lineTo(x + step * 0.45, peak);
        g.lineTo(x + step, baseY + (rng() - 0.5) * 10);
        x += step;
      }
      g.lineTo(SZ, SZ); g.closePath(); g.fill();
    }
    const tex = new T.CanvasTexture(c);
    tex.colorSpace = T.SRGBColorSpace;
    return tex;
  }

  function makeGlowTexture() {
    const SZ = 128;
    const [c, g] = makeCanvas(SZ, SZ);
    const gr = g.createRadialGradient(SZ / 2, SZ / 2, 2, SZ / 2, SZ / 2, SZ / 2);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.28, 'rgba(255,255,255,.62)');
    gr.addColorStop(0.62, 'rgba(255,255,255,.18)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, SZ, SZ);
    const tex = new T.CanvasTexture(c);
    tex.colorSpace = T.SRGBColorSpace;
    return tex;
  }

  function makeFlagTexture() {
    const SZ = 128;
    const [c, g] = makeCanvas(SZ, SZ);
    g.fillStyle = '#ff2d9b'; g.fillRect(0, 0, SZ, SZ);
    g.fillStyle = '#ffe600';
    g.beginPath(); g.moveTo(0, 0); g.lineTo(SZ, 0); g.lineTo(0, SZ); g.closePath(); g.fill();
    g.font = '900 74px "Microsoft YaHei", "PingFang SC", "Arial Black", sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    g.lineWidth = 14; g.strokeStyle = '#170a33'; g.strokeText('贵', SZ * 0.54, SZ * 0.56);
    g.fillStyle = '#fffdf5'; g.fillText('贵', SZ * 0.54, SZ * 0.56);
    const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace;
    return tex;
  }

  function makeBannerTexture() {
    const w = 512, h = 160;
    const RESW = 1024, RESH = 320;
    const [c, g] = makeCanvas(RESW, RESH);
    g.scale(RESW / w, RESH / h);
    g.clearRect(0, 0, w, h);
    // 奶油白色贴纸底板，保证亮蓝天空上文字可读
    const rr = (x, y, rw, rh, r) => {
      g.beginPath();
      g.moveTo(x + r, y); g.lineTo(x + rw - r, y); g.quadraticCurveTo(x + rw, y, x + rw, y + r);
      g.lineTo(x + rw, y + rh - r); g.quadraticCurveTo(x + rw, y + rh, x + rw - r, y + rh);
      g.lineTo(x + r, y + rh); g.quadraticCurveTo(x, y + rh, x, y + rh - r);
      g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y); g.closePath();
    };
    rr(18, 16, w - 36, h - 32, 40);
    g.fillStyle = 'rgba(255,253,248,.94)'; g.fill();
    g.lineWidth = 9; g.strokeStyle = '#ff7bc6'; g.stroke();
    g.lineWidth = 4; g.strokeStyle = '#ffe36e'; g.stroke();
    g.font = '900 80px "Microsoft YaHei", "PingFang SC", "Arial Black", sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    const txt = '高贵终点';
    g.lineWidth = 18; g.strokeStyle = '#2b1c68'; g.strokeText(txt, w / 2, h / 2 + 4);
    const lg = g.createLinearGradient(0, 24, 0, h - 16);
    lg.addColorStop(0, '#ff8bd2'); lg.addColorStop(0.5, '#ff5fa8'); lg.addColorStop(1, '#a995ff');
    g.fillStyle = lg; g.fillText(txt, w / 2, h / 2 + 4);
    const star = (x, y, r, col) => {
      g.save(); g.translate(x, y); g.fillStyle = col; g.strokeStyle = '#2b1c68'; g.lineWidth = 5;
      g.beginPath();
      for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; const rr = i % 2 === 0 ? r : r * 0.4; if (i === 0) g.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); else g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
      g.closePath(); g.fill(); g.stroke(); g.restore();
    };
    star(44, 44, 23, '#7fe8ff'); star(470, 52, 20, '#ff8bd2'); star(452, 128, 14, '#c4f57a');
    const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace;
    return tex;
  }

  function makeSpiralTexture() {
    const SZ = 256;
    const [c, g] = makeCanvas(SZ, SZ);
    g.clearRect(0, 0, SZ, SZ);
    g.translate(SZ / 2, SZ / 2); g.lineCap = 'round';
    const cols = ['rgba(255,230,0,.95)', 'rgba(255,45,155,.9)', 'rgba(20,229,255,.9)', 'rgba(255,255,255,.85)'];
    for (let arm = 0; arm < 4; arm++) {
      g.rotate(TAU / 4);
      g.strokeStyle = cols[arm]; g.lineWidth = 11 - arm;
      g.beginPath();
      for (let a = 0; a < Math.PI * 2.2; a += 0.12) {
        const r = 8 + a * 16;
        const x = Math.cos(a) * r, y = Math.sin(a) * r;
        if (a === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.stroke();
    }
    const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace;
    return tex;
  }

  function makeToonGrad() {
    const steps = [125, 180, 230, 255];
    const data = new Uint8Array(steps);
    const tex = new T.DataTexture(data, steps.length, 1, T.RedFormat);
    tex.minFilter = tex.magFilter = T.NearestFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    return tex;
  }

  function makeStarGeometry(outer, inner, depth) {
    const shape = new T.Shape();
    for (let i = 0; i < 10; i++) {
      const rr = i % 2 === 0 ? outer : inner;
      const a = -Math.PI / 2 + i * Math.PI / 5;
      const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
      if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
    }
    shape.closePath();
    const geo = new T.ExtrudeGeometry(shape, { depth: depth, bevelEnabled: false, curveSegments: 2 });
    geo.translate(0, 0, -depth / 2);
    return geo;
  }

  /* ---------- 气泡 Shader（半透明 + 彩虹菲涅尔 + 高光） ---------- */
  function makeBubbleMaterial(opacity) {
    return new T.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: opacity === undefined ? 1.0 : opacity }
      },
      transparent: true,
      depthWrite: false,
      blending: T.NormalBlending,
      side: T.DoubleSide,
      vertexShader: [
        'varying vec3 vN; varying vec3 vV; varying vec3 vWP;',
        'void main(){',
        '  vec3 nrm = normal;',
        '  vec4 wp;',
        '  #ifdef USE_INSTANCING',
        '    wp = modelMatrix * instanceMatrix * vec4(position, 1.0);',
        '    nrm = mat3(modelMatrix) * mat3(instanceMatrix) * normal;',
        '  #else',
        '    wp = modelMatrix * vec4(position, 1.0);',
        '    nrm = mat3(modelMatrix) * normal;',
        '  #endif',
        '  vWP = wp.xyz;',
        '  vN = normalize(nrm);',
        '  vV = normalize(cameraPosition - wp.xyz);',
        '  gl_Position = projectionMatrix * viewMatrix * wp;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform float uTime; uniform float uOpacity;',
        'varying vec3 vN; varying vec3 vV; varying vec3 vWP;',
        'void main(){',
        '  vec3 n = normalize(vN); vec3 v = normalize(vV);',
        '  float facing = abs(dot(n, v));',
        '  float fres = pow(1.0 - facing, 2.1);',
        '  float bandT = fres * 1.25 + n.y * 0.24 + uTime * 0.035;',
        '  vec3 rainbow = 0.5 + 0.5 * cos(6.28318 * (bandT + vec3(0.0, 0.33, 0.67)));',
        '  vec3 pastel = mix(vec3(1.0, 0.97, 1.0), rainbow, 0.52);',
        '  vec3 col = pastel * (0.72 + fres * 1.05);',
        '  vec3 L1 = normalize(vec3(-0.35, 0.85, 0.55));',
        '  vec3 L2 = normalize(vec3(0.55, 0.55, 0.45));',
        '  float sp1 = pow(max(dot(reflect(-L1, n), v), 0.0), 26.0);',
        '  float sp2 = pow(max(dot(reflect(-L2, n), v), 0.0), 90.0);',
        '  col += vec3(1.0, 0.99, 0.97) * (sp1 * 1.35 + sp2 * 2.4);',
        '  col += vec3(0.62, 0.9, 1.0) * 0.16;',
        '  float alpha = clamp(0.10 + fres * 0.74 + sp1 * 0.72 + sp2, 0.0, 0.95) * uOpacity;',
        '  gl_FragColor = vec4(col, alpha);',
        '}'
      ].join('\n')
    });
  }

  /* ---------- 粒子系统（单次 Points draw call） ---------- */
  const FX = {
    points: null, geo: null, mat: null, list: [], max: 420,
    pos: null, col: null, size: null, alpha: null
  };
  function initParticles() {
    const n = FX.max;
    FX.pos = new Float32Array(n * 3);
    FX.col = new Float32Array(n * 3);
    FX.size = new Float32Array(n);
    FX.alpha = new Float32Array(n);
    FX.geo = new T.BufferGeometry();
    FX.geo.setAttribute('position', new T.BufferAttribute(FX.pos, 3).setUsage(T.DynamicDrawUsage));
    FX.geo.setAttribute('aColor', new T.BufferAttribute(FX.col, 3).setUsage(T.DynamicDrawUsage));
    FX.geo.setAttribute('aSize', new T.BufferAttribute(FX.size, 1).setUsage(T.DynamicDrawUsage));
    FX.geo.setAttribute('aAlpha', new T.BufferAttribute(FX.alpha, 1).setUsage(T.DynamicDrawUsage));
    FX.geo.setDrawRange(0, 0);
    FX.mat = new T.ShaderMaterial({
      uniforms: { uHalfH: { value: 800 } },
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader: [
        'attribute vec3 aColor; attribute float aSize; attribute float aAlpha;',
        'uniform float uHalfH;',
        'varying vec3 vColor; varying float vAlpha;',
        'void main(){',
        '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
        '  gl_PointSize = clamp(aSize * uHalfH / max(0.12, -mv.z), 1.0, 72.0);',
        '  gl_Position = projectionMatrix * mv;',
        '  vColor = aColor; vAlpha = aAlpha;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'varying vec3 vColor; varying float vAlpha;',
        'void main(){',
        '  vec2 c = gl_PointCoord - vec2(0.5);',
        '  float d = length(c);',
        '  if (d > 0.5) discard;',
        '  float a = smoothstep(0.5, 0.06, d) * vAlpha;',
        '  vec3 col = vColor + vec3(0.35) * smoothstep(0.24, 0.0, d);',
        '  gl_FragColor = vec4(col, a);',
        '}'
      ].join('\n')
    });
    FX.points = new T.Points(FX.geo, FX.mat);
    FX.points.frustumCulled = false;
    FX.points.renderOrder = 8;
    scene.add(FX.points);
  }
  function spawnP(o) {
    if (FX.list.length >= FX.max) FX.list.shift();
    FX.list.push({
      x: o.x || 0, y: o.y || 0, z: o.z || 0,
      vx: o.vx || 0, vy: o.vy || 0, vz: o.vz || 0,
      life: o.life || 0.5, max: o.life || 0.5,
      size: o.size || 0.1, color: o.color || [1, 1, 1],
      grav: o.grav === undefined ? -1.6 : o.grav,
      drag: o.drag === undefined ? 1.6 : o.drag
    });
  }
  function updateParticles3D(dt) {
    for (let i = FX.list.length - 1; i >= 0; i--) {
      const p = FX.list[i];
      p.life -= dt;
      if (p.life <= 0) { FX.list.splice(i, 1); continue; }
      const d = Math.exp(-p.drag * dt);
      p.vx *= d; p.vz *= d; p.vy = p.vy * d + p.grav * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    }
    const n = Math.min(FX.list.length, FX.max);
    for (let i = 0; i < n; i++) {
      const p = FX.list[i];
      FX.pos[i * 3] = p.x; FX.pos[i * 3 + 1] = p.y; FX.pos[i * 3 + 2] = p.z;
      FX.col[i * 3] = p.color[0]; FX.col[i * 3 + 1] = p.color[1]; FX.col[i * 3 + 2] = p.color[2];
      FX.size[i] = p.size;
      FX.alpha[i] = clamp(p.life / Math.min(p.max, 0.45), 0, 1);
    }
    FX.geo.setDrawRange(0, n);
    FX.geo.attributes.position.needsUpdate = true;
    FX.geo.attributes.aColor.needsUpdate = true;
    FX.geo.attributes.aSize.needsUpdate = true;
    FX.geo.attributes.aAlpha.needsUpdate = true;
  }

  /* ---------- 角色（程序化 3D 独角兽船长 + 双桨 + 霓虹充气艇） ---------- */
  function addOutline(mesh, scale) {
    const o = new T.Mesh(mesh.geometry, outlineMat);
    o.scale.setScalar(scale || 1.06);
    mesh.add(o);
    return o;
  }
  function addPart(parent, geo, mat, pos, rot, scale, outlineScale) {
    const m = new T.Mesh(geo, mat);
    if (pos) m.position.set(pos[0], pos[1], pos[2]);
    if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
    if (scale) m.scale.set(scale[0], scale[1], scale[2]);
    parent.add(m);
    if (outlineScale) addOutline(m, outlineScale);
    return m;
  }
  function cylinderBetween(parent, p1, p2, r, mat) {
    const dir = new T.Vector3().subVectors(p2, p1);
    const len = dir.length();
    const geo = new T.CylinderGeometry(r * 0.92, r, len, 8);
    const mesh = new T.Mesh(geo, mat);
    mesh.position.copy(p1).add(p2).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), dir.normalize());
    parent.add(mesh);
    return mesh;
  }

  function buildHero() {
    const root = new T.Group();
    root.name = 'hero';
    const body = new T.Group();
    root.add(body);

    const toon = (hex, em, ei) => new T.MeshToonMaterial({
      color: new T.Color(hex), emissive: new T.Color(em || '#000000'),
      emissiveIntensity: ei === undefined ? 0.18 : ei, gradientMap: toonGrad
    });
    const pink = toon('#ff7bc6', '#ff5fb0', 0.14);
    const hot = toon('#ff6fa8', '#ff4f96', 0.13);
    const yellow = toon('#ffe36e', '#ffc24d', 0.16);
    const cyan = toon('#6be7ff', '#45c4ff', 0.16);
    const lime = toon('#b8f36b', '#8fdc5a', 0.14);
    const violet = toon('#a891ff', '#8670f0', 0.12);
    const orange = toon('#ffb36b', '#ff8f52', 0.14);
    const white = toon('#fffdf8', '#d6e6ff', 0.08);
    const cream = toon('#fff2e0', '#ffcfe4', 0.08);
    const teal = toon('#63dff0', '#4ab6ff', 0.14);
    const earPink = toon('#ffb8dc', '#ff8ac6', 0.12);
    const gold = new T.MeshStandardMaterial({
      color: new T.Color('#ffe27a'), metalness: 0.45, roughness: 0.32,
      emissive: new T.Color('#ffc24d'), emissiveIntensity: 0.2
    });
    const dark = new T.MeshBasicMaterial({ color: 0x2b1c68 });
    const glass = new T.MeshPhysicalMaterial({
      color: new T.Color('#3a2a8a'), roughness: 0.08, metalness: 0.15,
      clearcoat: 1, clearcoatRoughness: 0.06, emissive: new T.Color('#1c1050'), emissiveIntensity: 0.1
    });
    const hiMat = new T.MeshBasicMaterial({ color: 0xffffff });

    // 充气圆环（粉 + 彩色条纹）
    const ringHold = new T.Group();
    ringHold.position.y = 0.26;
    ringHold.scale.set(1.02, 1, 1.26);
    body.add(ringHold);
    const ringGeo = new T.TorusGeometry(0.72, 0.25, 10, 32);
    addPart(ringHold, ringGeo, pink, null, [Math.PI / 2, 0, 0], null, 1.045);
    const arcCols = [yellow, cyan, lime, yellow, cyan, orange];
    for (let i = 0; i < 6; i++) {
      const pivot = new T.Group();
      pivot.rotation.y = i * TAU / 6 + 0.16;
      ringHold.add(pivot);
      const arc = new T.TorusGeometry(0.72, 0.335, 8, 8, 0.3);
      addPart(pivot, arc, arcCols[i], null, [Math.PI / 2, 0, 0]);
    }
    // 甲板 / 座椅
    addPart(body, new T.CylinderGeometry(0.58, 0.64, 0.14, 20), teal, [0, 0.3, 0.02], null, [1, 1, 1.18], 1.06);
    addPart(body, new T.CylinderGeometry(0.3, 0.34, 0.2, 16), violet, [0, 0.4, 0.38], null, [1, 1, 0.85]);
    // 船头防撞鼓包
    addPart(body, new T.SphereGeometry(0.26, 14, 10), yellow, [0, 0.2, -0.84], null, [1.35, 0.8, 1.45], 1.06);
    // 船尾徽章 + 星星
    addPart(body, new T.CylinderGeometry(0.24, 0.24, 0.06, 16), hot, [0, 0.4, 0.86], [Math.PI / 2, 0, 0]);
    const starGeo = makeStarGeometry(0.27, 0.115, 0.07);
    addPart(body, starGeo, gold, [0, 0.4, 0.94], null, null, 1.1);
    // 旗杆与"贵"字旗（放在头部后侧，不遮脸）
    addPart(body, new T.CylinderGeometry(0.03, 0.038, 1.27, 8), cyan, [-0.62, 1.04, -0.12]);
    const flagMat = new T.MeshBasicMaterial({ map: makePastelFlagTexture(), side: T.DoubleSide });
    const flag = addPart(body, new T.PlaneGeometry(0.64, 0.4), flagMat, [-0.31, 1.5, -0.12], [0, -0.05, 0.04]);
    flag.name = 'flag';

    // 船长阿贵
    const captain = new T.Group();
    captain.position.set(0, 0.42, 0.12);
    captain.scale.setScalar(1.14);
    body.add(captain);
    addPart(captain, new T.SphereGeometry(0.27, 16, 12), orange, [0, 0.34, 0], null, [1.05, 0.95, 0.85], 1.045);
    addPart(captain, new T.TorusGeometry(0.255, 0.045, 8, 20), yellow, [0, 0.3, 0], [Math.PI / 2, 0, 0]);

    const head = new T.Group();
    head.position.set(0, 0.76, 0.02);
    captain.add(head);
    addPart(head, new T.SphereGeometry(0.35, 22, 16), white, null, null, [1, 0.95, 0.92], 1.05);
    addPart(head, new T.SphereGeometry(0.19, 16, 12), cream, [0, -0.09, 0.3], null, [1.05, 0.78, 0.82]);
    // 耳朵 + 内耳
    for (const s of [-1, 1]) {
      addPart(head, new T.ConeGeometry(0.095, 0.27, 8), white, [s * 0.21, 0.41, -0.02], [0, 0, -s * 0.22], null, 1.07);
      addPart(head, new T.ConeGeometry(0.05, 0.17, 8), earPink, [s * 0.2, 0.4, 0.02], [0, 0, -s * 0.22]);
    }
    // 金角 + 螺旋环
    addPart(head, new T.ConeGeometry(0.078, 0.36, 10), gold, [0, 0.44, 0.06], [0.24, 0, 0], null, 1.08);
    addPart(head, new T.TorusGeometry(0.058, 0.015, 6, 12), gold, [0, 0.49, 0.095], [Math.PI / 2 + 0.24, 0, 0]);
    addPart(head, new T.TorusGeometry(0.04, 0.012, 6, 12), gold, [0, 0.57, 0.125], [Math.PI / 2 + 0.24, 0, 0]);
    // 墨镜
    for (const s of [-1, 1]) {
      addPart(head, new T.BoxGeometry(0.215, 0.15, 0.035), gold, [s * 0.145, 0.055, 0.322]);
      addPart(head, new T.BoxGeometry(0.178, 0.116, 0.05), glass, [s * 0.145, 0.055, 0.34]);
    }
    addPart(head, new T.BoxGeometry(0.09, 0.036, 0.045), gold, [0, 0.06, 0.35]);
    addPart(head, new T.BoxGeometry(0.05, 0.024, 0.015), hiMat, [0.1, 0.085, 0.37], [0, 0, -0.35]);
    // 歪嘴笑 + 大金牙
    addPart(head, new T.TorusGeometry(0.086, 0.022, 6, 12, Math.PI), dark, [0, -0.125, 0.44], [0, 0, Math.PI]);
    addPart(head, new T.BoxGeometry(0.046, 0.044, 0.03), gold, [0.02, -0.105, 0.445]);
    // 彩虹鬃毛（向右侧后方飘）
    const maneCols = [pink, yellow, lime, cyan, violet];
    for (let i = 0; i < 5; i++) {
      const pts = [
        new T.Vector3(0.05 + i * 0.025, 0.35 - i * 0.085, -0.06 - i * 0.025),
        new T.Vector3(0.28 + i * 0.02, 0.39 - i * 0.075, -0.11 - i * 0.035),
        new T.Vector3(0.52 + i * 0.025, 0.27 - i * 0.09, -0.17 - i * 0.045),
        new T.Vector3(0.66 + i * 0.018, 0.08 - i * 0.095, -0.24 - i * 0.04)
      ];
      const curve = new T.CatmullRomCurve3(pts);
      const tube = new T.TubeGeometry(curve, 12, 0.058 - i * 0.004, 6, false);
      addPart(head, tube, maneCols[i]);
    }
    // 金链 + 吊坠
    addPart(head, new T.TorusGeometry(0.205, 0.04, 6, 18), gold, [0, -0.24, 0.01], [Math.PI / 2 + 0.25, 0, 0]);
    addPart(head, new T.SphereGeometry(0.068, 10, 8), gold, [0, -0.29, 0.22], null, [1, 1.2, 0.5]);
    HERO.head = head;

    // 手臂 / 手
    for (const s of [-1, 1]) {
      cylinderBetween(root, new T.Vector3(s * 0.22, 0.82, 0.18), new T.Vector3(s * 0.56, 0.86, 0.34), 0.075, orange);
      addPart(root, new T.SphereGeometry(0.085, 10, 8), white, [s * 0.58, 0.87, 0.36], null, null, 1.06);
    }

    // 双桨
    function buildPaddle(side) {
      const g = new T.Group();
      g.position.set(side * 0.58, 0.74, 0.36);
      g.rotation.order = 'YXZ';
      const shaftGeo = new T.CylinderGeometry(0.045, 0.052, 1.32, 8);
      shaftGeo.translate(0, -0.66, 0);
      addPart(g, shaftGeo, yellow, null, null, null, 1.06);
      const blade = addPart(g, new T.SphereGeometry(0.25, 12, 9), pink,
        [0, -1.32, 0], null, [0.78, 1.42, 0.14], 1.07);
      addPart(g, new T.SphereGeometry(0.25, 10, 8), cyan,
        [0, -1.3, -0.045], null, [0.36, 1.0, 0.1]);
      root.add(g);
      return g;
    }
    HERO.paddleL = buildPaddle(-1);
    HERO.paddleR = buildPaddle(1);
    // 初始桨姿（朝外后方入水）
    HERO.paddleL.rotation.set(-0.82, 0, -0.72);
    HERO.paddleR.rotation.set(-0.82, 0, 0.72);

    // 开疯尾焰（中 + 两侧斜向喷焰，追逐视角也能看见）
    const flameMats = [
      new T.MeshBasicMaterial({ color: 0xffe878, transparent: true, opacity: 0.95, blending: T.AdditiveBlending, depthWrite: false }),
      new T.MeshBasicMaterial({ color: 0xff8bd2, transparent: true, opacity: 0.9, blending: T.AdditiveBlending, depthWrite: false }),
      new T.MeshBasicMaterial({ color: 0x7fe6ff, transparent: true, opacity: 0.9, blending: T.AdditiveBlending, depthWrite: false })
    ];
    const flameGeo = new T.ConeGeometry(0.19, 1.15, 10, 1, true);
    const flameDefs = [
      { m: 1, pos: [0, 0.42, 1.0], ry: 0, sx: 1.25, sy: 1.5 },
      { m: 0, pos: [-0.36, 0.46, 0.95], ry: -0.6, sx: 0.9, sy: 1.15 },
      { m: 2, pos: [0.36, 0.46, 0.95], ry: 0.6, sx: 0.9, sy: 1.15 }
    ];
    for (let i = 0; i < flameDefs.length; i++) {
      const def = flameDefs[i];
      const pivot = new T.Group();
      pivot.position.set(def.pos[0], def.pos[1], def.pos[2]);
      pivot.rotation.y = def.ry;
      const fl = new T.Mesh(flameGeo, flameMats[def.m]);
      fl.rotation.x = Math.PI / 2;
      fl.scale.set(def.sx, def.sy, def.sx);
      fl.userData.baseLen = def.sy;
      fl.userData.baseW = def.sx;
      fl.visible = false;
      pivot.add(fl);
      body.add(pivot);
      HERO.flames.push(fl);
    }
    // 船底荧光
    const glowMat = new T.MeshBasicMaterial({
      map: makeGlowTexture(), color: 0x9ceeff, transparent: true, opacity: 0.32,
      blending: T.AdditiveBlending, depthWrite: false, fog: false
    });
    const underglow = new T.Mesh(new T.PlaneGeometry(3.0, 2.3), glowMat);
    underglow.rotation.x = -Math.PI / 2;
    underglow.position.set(0, 0.02, 0.15);
    root.add(underglow);
    HERO.glow = underglow;
    const auraMat = new T.SpriteMaterial({
      map: makeGlowTexture(), color: 0xffe27a, transparent: true, opacity: 0,
      blending: T.AdditiveBlending, depthWrite: false, fog: false
    });
    const aura = new T.Sprite(auraMat);
    aura.position.set(0, 0.36, 0.78);
    aura.scale.set(3.6, 2.5, 1);
    aura.visible = false;
    root.add(aura);
    HERO.boostAura = aura;

    root.scale.setScalar(HERO_SCALE);
    HERO.root = root;
    HERO.flag = flag;
    if (scene) scene.add(root);
  }

  /* ---------- V4 糖果水滑梯美术资源（亮青水面 / 粉紫峡谷 / 奶黄滑道边 / 可爱粉水母） ---------- */
  function makePastelRiverTexture() {
    const S = 512;
    const RES = 1024;
    const [c, g] = makeCanvas(RES, RES);
    const rng = mulberry32(5201314);
    const base = g.createLinearGradient(0, 0, RES, 0);
    base.addColorStop(0, '#25b6ff'); base.addColorStop(0.34, '#3ed2ff');
    base.addColorStop(0.66, '#63ecff'); base.addColorStop(1, '#45ceff');
    g.fillStyle = base; g.fillRect(0, 0, RES, RES);
    g.save(); g.scale(RES / S, RES / S);
    // 柔和的浅青水流带
    wrapY(g, S, () => {
      g.lineCap = 'round';
      for (let i = 0; i < 5; i++) {
        const y = 40 + i * 96 + rng() * 20;
        g.strokeStyle = i % 2 ? 'rgba(185,248,255,.18)' : 'rgba(145,239,255,.15)';
        g.lineWidth = 9 + rng() * 11;
        g.beginPath();
        for (let x = -30; x <= S + 30; x += 34) {
          const yy = y + Math.sin(x * 0.021 + i * 1.5) * 22;
          if (x === -30) g.moveTo(x, yy); else g.lineTo(x, yy);
        }
        g.stroke();
      }
    });
    // 白色顺流短划线（像参考图里的白色流速线）
    wrapY(g, S, () => {
      g.lineCap = 'round';
      for (let i = 0; i < 28; i++) {
        const x = rng() * S, y = rng() * S, len = 18 + rng() * 46;
        g.strokeStyle = i % 3 === 0 ? 'rgba(255,255,255,.85)' : 'rgba(225,250,255,.62)';
        g.lineWidth = 2.6 + rng() * 3.2;
        g.beginPath();
        g.moveTo(x, y);
        g.quadraticCurveTo(x + 8 + rng() * 8, y + len * 0.5, x + 3 + rng() * 6, y + len);
        g.stroke();
      }
    });
    // 白色卷浪 / 浪冠弧线
    wrapY(g, S, () => {
      g.lineCap = 'round';
      for (let i = 0; i < 14; i++) {
        const x = rng() * S, y = rng() * S, len = 46 + rng() * 70;
        g.strokeStyle = i % 2 ? 'rgba(255,255,255,.8)' : 'rgba(220,251,255,.62)';
        g.lineWidth = 3.2 + rng() * 3.4;
        g.beginPath();
        g.moveTo(x, y);
        g.bezierCurveTo(x + len * 0.32, y + 14 + rng() * 10, x + len * 0.66, y - 14 - rng() * 10, x + len, y + (rng() - 0.5) * 8);
        g.stroke();
      }
      for (let i = 0; i < 8; i++) {
        const x = rng() * S, y = rng() * S, r = 16 + rng() * 20;
        g.strokeStyle = 'rgba(255,255,255,.72)'; g.lineWidth = 4.5 + rng() * 2.2;
        g.beginPath(); g.arc(x, y, r, Math.PI * 1.1, Math.PI * 1.84); g.stroke();
      }
    });
    // 柔和白色高光块 + 小水泡串
    wrapY(g, S, () => {
      for (let i = 0; i < 4; i++) {
        const x = rng() * S, y = rng() * S;
        g.save(); g.translate(x, y); g.rotate(rng() * TAU);
        g.fillStyle = 'rgba(255,255,255,.07)';
        g.beginPath(); g.ellipse(0, 0, 20 + rng() * 20, 6 + rng() * 6, 0, 0, TAU); g.fill();
        g.restore();
      }
      for (let i = 0; i < 7; i++) {
        const x = rng() * S, y = rng() * S;
        g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = 2;
        for (let k = 0; k < 3; k++) {
          g.beginPath(); g.arc(x + k * 11, y - k * 7, 3 + k * 1.5, 0, TAU); g.stroke();
        }
      }
    });
    // 少量糖果色小星点
    wrapY(g, S, () => {
      for (let i = 0; i < 6; i++) {
        const x = rng() * S, y = rng() * S, r = 4 + rng() * 4;
        g.fillStyle = i % 2 ? 'rgba(255,255,255,.75)' : 'rgba(255,228,130,.75)';
        g.beginPath();
        for (let k = 0; k < 8; k++) {
          const a = k / 8 * TAU; const rr = k % 2 === 0 ? r : r * 0.38;
          if (k === 0) g.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); else g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
        }
        g.closePath(); g.fill();
      }
    });
    g.restore();
    const tex = new T.CanvasTexture(c);
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    tex.colorSpace = T.NoColorSpace;
    tex.anisotropy = Math.min(4, renderer ? renderer.capabilities.getMaxAnisotropy() : 1);
    return tex;
  }

  function makePastelBankTexture() {
    const S = 512;
    const RES = 1024;
    const [c, g] = makeCanvas(RES, RES);
    const rng = mulberry32(880077);
    const bg = g.createLinearGradient(0, 0, 0, RES);
    bg.addColorStop(0, '#ffe680'); bg.addColorStop(0.14, '#ffe680');
    bg.addColorStop(0.17, '#ff8dc9'); bg.addColorStop(0.45, '#ff73b7');
    bg.addColorStop(0.7, '#ff9bd4'); bg.addColorStop(0.87, '#b1f2ff'); bg.addColorStop(1, '#e2fbff');
    g.fillStyle = bg; g.fillRect(0, 0, RES, RES);
    g.save(); g.scale(RES / S, RES / S);
    // 滑道中段：奶黄色斜条纹（糖果滑梯边）
    g.save();
    g.beginPath(); g.rect(0, 112, S, 300); g.clip();
    g.fillStyle = 'rgba(255,236,150,.88)';
    for (let x = -80; x < S + 80; x += 68) {
      g.beginPath();
      g.moveTo(x, 120); g.lineTo(x + 24, 120); g.lineTo(x - 40, 420); g.lineTo(x - 64, 420);
      g.closePath(); g.fill();
    }
    g.restore();
    // 顶部奶油边：白色波浪线 + 小圆点
    wrapX(g, S, () => {
      g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 7; g.lineCap = 'round';
      g.beginPath();
      for (let x = 0; x <= S; x += 26) {
        const y = 104 + Math.sin(x / S * TAU * 4) * 7;
        if (x === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.stroke();
      for (let i = 0; i < 12; i++) {
        g.fillStyle = i % 2 ? 'rgba(255,255,255,.8)' : 'rgba(255,125,196,.75)';
        g.beginPath(); g.arc(20 + i * 44, 48 + (i % 2) * 16, 8 + (i % 3) * 3, 0, TAU); g.fill();
      }
    });
    // 粉色区域的白色涂鸦：小星星 / 爱心 / 水泡 / 波浪
    wrapX(g, S, () => {
      const dood = (x, y, kind) => {
        g.save(); g.translate(x, y);
        g.strokeStyle = 'rgba(255,255,255,.8)'; g.fillStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 4.5; g.lineCap = 'round';
        if (kind === 0) {
          g.beginPath();
          for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5; const rr = k % 2 === 0 ? 17 : 7.5; if (k === 0) g.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); else g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
          g.closePath(); g.fill();
        } else if (kind === 1) {
          g.beginPath(); g.moveTo(0, 12); g.bezierCurveTo(-22, -8, -9, -22, 0, -9); g.bezierCurveTo(9, -22, 22, -8, 0, 12); g.fill();
        } else if (kind === 2) {
          for (let k = 0; k < 3; k++) { g.beginPath(); g.arc(k * 12, -k * 6, 8 - k * 1.5, 0, TAU); g.stroke(); }
        } else {
          g.beginPath(); g.moveTo(-24, 0); g.bezierCurveTo(-10, -16, 10, 16, 24, 0); g.stroke();
        }
        g.restore();
      };
      dood(70, 185, 0); dood(236, 210, 1); dood(382, 188, 2); dood(452, 335, 3);
      dood(148, 360, 3); dood(286, 346, 0); dood(48, 332, 2); dood(398, 386, 1);
      // 小泡泡点
      for (let i = 0; i < 18; i++) {
        g.fillStyle = 'rgba(255,255,255,.55)';
        g.beginPath(); g.arc(20 + rng() * 472, 150 + rng() * 280, 2.5 + rng() * 4, 0, TAU); g.fill();
      }
    });
    // 底部接水处：白/青浪花带
    wrapX(g, S, () => {
      g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 8; g.lineCap = 'round';
      g.beginPath();
      for (let x = 0; x <= S; x += 24) {
        const y = 472 + Math.sin(x / S * TAU * 5) * 12;
        if (x === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.stroke();
      for (let i = 0; i < 10; i++) {
        g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 3;
        g.beginPath(); g.arc(18 + i * 52, 492 + (i % 2) * 6, 8 + (i % 3) * 3, 0, TAU); g.stroke();
      }
    });
    g.restore();
    const tex = new T.CanvasTexture(c);
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    tex.colorSpace = T.SRGBColorSpace;
    tex.anisotropy = Math.min(4, renderer ? renderer.capabilities.getMaxAnisotropy() : 1);
    return tex;
  }

  function makePastelSkyTexture() {
    const SZ = 512;
    const [c, g] = makeCanvas(SZ, SZ);
    const bg = g.createLinearGradient(0, 0, 0, SZ);
    bg.addColorStop(0, '#7ea6ff'); bg.addColorStop(0.32, '#9dc5ff');
    bg.addColorStop(0.56, '#c9e1ff'); bg.addColorStop(0.74, '#f4efff');
    bg.addColorStop(0.88, '#ffe8f2'); bg.addColorStop(1, '#fff4f0');
    g.fillStyle = bg; g.fillRect(0, 0, SZ, SZ);
    // 从上方散开的柔和日光射线
    g.save(); g.translate(SZ * 0.5, -48);
    for (let i = 0; i < 18; i++) {
      const a = (i / 17) * Math.PI + Math.PI * 0.05;
      const w = 0.025 + (i % 3) * 0.012;
      g.fillStyle = i % 2 ? 'rgba(255,255,255,.20)' : 'rgba(255,255,255,.13)';
      g.beginPath(); g.moveTo(0, 0);
      g.lineTo(Math.cos(a - w) * 700, Math.sin(a - w) * 700);
      g.lineTo(Math.cos(a + w) * 700, Math.sin(a + w) * 700);
      g.closePath(); g.fill();
    }
    g.restore();
    // 软云
    const rng = mulberry32(31337);
    const cloud = (x, y, r, a) => {
      g.fillStyle = `rgba(255,255,255,${a})`;
      g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
      g.beginPath(); g.arc(x + r * 0.8, y + r * 0.15, r * 0.72, 0, TAU); g.fill();
      g.beginPath(); g.arc(x - r * 0.75, y + r * 0.2, r * 0.65, 0, TAU); g.fill();
      g.fillRect(x - r * 0.8, y + r * 0.25, r * 1.65, r * 0.6);
    };
    cloud(110, 330, 30, .7); cloud(410, 300, 36, .62); cloud(250, 390, 42, .5); cloud(60, 240, 20, .55);
    // 绿色发光涂鸦星星 + 青色涂鸦圈（参考图天空里的手绘线）
    g.save();
    g.strokeStyle = '#8ef2b4'; g.lineWidth = 9; g.lineJoin = 'round'; g.lineCap = 'round';
    g.shadowColor = 'rgba(126,255,190,.9)'; g.shadowBlur = 14;
    g.beginPath();
    const sx = 120, sy = 168, outer = 56, inner = 26;
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 5; const rr = i % 2 === 0 ? outer : inner;
      if (i === 0) g.moveTo(sx + Math.cos(a) * rr, sy + Math.sin(a) * rr); else g.lineTo(sx + Math.cos(a) * rr, sy + Math.sin(a) * rr);
    }
    g.closePath(); g.stroke();
    g.strokeStyle = '#86e6ff'; g.lineWidth = 8;
    g.beginPath(); g.moveTo(330, 150); g.bezierCurveTo(370, 96, 430, 118, 420, 162); g.bezierCurveTo(412, 204, 356, 190, 378, 140); g.bezierCurveTo(396, 104, 470, 128, 486, 172); g.stroke();
    g.restore();
    // 小星点
    for (let i = 0; i < 24; i++) {
      const x = rng() * SZ, y = rng() * SZ * 0.55, r = 1 + rng() * 2.2;
      g.fillStyle = 'rgba(255,255,255,.85)';
      g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
    }
    // 远景糖果色山丘 / 紫色悬崖剪影
    const layers = [
      ['#c2b6ff', 0.8, 52], ['#a397ff', 0.85, 44], ['#8b80f2', 0.9, 34]
    ];
    for (const [col, base, amp] of layers) {
      g.fillStyle = col;
      g.beginPath(); g.moveTo(0, SZ); g.lineTo(0, SZ * base);
      let x = 0, y = SZ * base;
      while (x < SZ) {
        const step = 34 + rng() * 40;
        const peak = SZ * base - amp * (0.45 + rng() * 0.8);
        g.quadraticCurveTo(x + step * 0.5, peak, x + step, SZ * base + (rng() - 0.5) * 10);
        x += step; y = SZ * base;
      }
      g.lineTo(SZ, SZ); g.closePath(); g.fill();
    }
    const tex = new T.CanvasTexture(c);
    tex.colorSpace = T.SRGBColorSpace;
    return tex;
  }

  function makePastelFlagTexture() {
    const SZ = 128;
    const [c, g] = makeCanvas(SZ, SZ);
    g.fillStyle = '#fff7fb'; g.fillRect(0, 0, SZ, SZ);
    g.fillStyle = '#ff8ed2'; g.beginPath(); g.moveTo(0, 0); g.lineTo(SZ, 0); g.lineTo(SZ, 34); g.lineTo(0, 24); g.closePath(); g.fill();
    g.fillStyle = '#7fe8ff'; g.beginPath(); g.moveTo(0, 24); g.lineTo(SZ, 34); g.lineTo(SZ, 64); g.lineTo(0, 54); g.closePath(); g.fill();
    g.fillStyle = '#ffe278'; g.beginPath(); g.moveTo(0, 54); g.lineTo(SZ, 64); g.lineTo(SZ, 94); g.lineTo(0, 84); g.closePath(); g.fill();
    g.fillStyle = '#ffb0dc'; g.beginPath(); g.moveTo(0, 84); g.lineTo(SZ, 94); g.lineTo(SZ, SZ); g.lineTo(0, SZ); g.closePath(); g.fill();
    g.strokeStyle = '#ffffff'; g.lineWidth = 9; g.strokeRect(4, 4, SZ - 8, SZ - 8);
    g.save(); g.translate(SZ * 0.52, SZ * 0.54);
    g.fillStyle = '#fffdf5'; g.strokeStyle = '#ff9ed6'; g.lineWidth = 6; g.lineJoin = 'round';
    g.beginPath();
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5; const rr = i % 2 === 0 ? 32 : 14; if (i === 0) g.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); else g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
    g.closePath(); g.fill(); g.stroke();
    g.restore();
    const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace;
    return tex;
  }

  function makePastelSpiralTexture() {
    const SZ = 256;
    const [c, g] = makeCanvas(SZ, SZ);
    g.clearRect(0, 0, SZ, SZ);
    g.translate(SZ / 2, SZ / 2); g.lineCap = 'round';
    const cols = ['rgba(255,232,120,.98)', 'rgba(255,196,124,.95)', 'rgba(255,158,216,.95)', 'rgba(255,255,255,.92)'];
    for (let arm = 0; arm < 4; arm++) {
      g.rotate(TAU / 4);
      g.strokeStyle = cols[arm]; g.lineWidth = 12 - arm * 1.6;
      g.beginPath();
      for (let a = 0; a < Math.PI * 2.2; a += 0.12) {
        const r = 8 + a * 16;
        const x = Math.cos(a) * r, y = Math.sin(a) * r;
        if (a === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.stroke();
    }
    const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace;
    return tex;
  }

  // 多条几何按顶点颜色合并成单 mesh，用于水母表情 / 装饰水母（减少 draw call）
  function mergeColorParts(items) {
    const pos = [], nor = [], col = [];
    const dummy = new T.Object3D();
    const color = new T.Color();
    for (const it of items) {
      let g = it.geo.index ? it.geo.toNonIndexed() : it.geo.clone();
      dummy.position.set(it.pos ? it.pos[0] : 0, it.pos ? it.pos[1] : 0, it.pos ? it.pos[2] : 0);
      dummy.rotation.set(0, 0, 0);
      if (it.rot) dummy.rotation.set(it.rot[0], it.rot[1], it.rot[2]);
      dummy.scale.set(it.scale ? it.scale[0] : 1, it.scale ? it.scale[1] : 1, it.scale ? it.scale[2] : 1);
      dummy.updateMatrix();
      g.applyMatrix4(dummy.matrix);
      if (!g.getAttribute('normal')) g.computeVertexNormals();
      const p = g.getAttribute('position').array;
      const n = g.getAttribute('normal').array;
      color.set(it.color || '#ffffff');
      for (let i = 0; i < p.length; i += 3) {
        pos.push(p[i], p[i + 1], p[i + 2]);
        nor.push(n[i], n[i + 1], n[i + 2]);
        col.push(color.r, color.g, color.b);
      }
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
    geo.setAttribute('color', new T.Float32BufferAttribute(col, 3));
    return geo;
  }

  function makeCuteJellyFaceGeo() {
    const items = [];
    for (const s of [-1, 1]) {
      items.push({ geo: new T.SphereGeometry(0.26, 14, 10), pos: [s * 0.36, 0.98, 1.02], scale: [0.82, 1.05, 0.42], color: '#2A1B63' });
      items.push({ geo: new T.SphereGeometry(0.08, 8, 6), pos: [s * 0.36 - 0.08, 1.08, 1.135], scale: [1, 1, 0.5], color: '#FFFFFF' });
      items.push({ geo: new T.SphereGeometry(0.04, 8, 6), pos: [s * 0.36 + 0.07, 0.9, 1.13], scale: [1, 1, 0.5], color: '#FFFFFF' });
      items.push({ geo: new T.SphereGeometry(0.18, 10, 8), pos: [s * 0.66, 0.8, 0.87], scale: [1.15, 0.65, 0.34], color: '#FF8DCC' });
    }
    items.push({ geo: new T.TorusGeometry(0.16, 0.045, 6, 12, Math.PI), pos: [0, 0.7, 1.06], rot: [0, 0, Math.PI], color: '#2A1B63' });
    return mergeColorParts(items);
  }

  function makeDecorJellyGeo() {
    const items = [];
    // 粉红钟体 + 奶黄裙边
    items.push({ geo: new T.SphereGeometry(1, 14, 9, 0, TAU, 0, Math.PI * 0.6), pos: [0, 0.42, 0], scale: [1, 0.82, 0.9], color: '#FF7BC6' });
    items.push({ geo: new T.TorusGeometry(0.9, 0.1, 6, 18), pos: [0, 0.02, 0], rot: [Math.PI / 2, 0, 0], color: '#FFE27A' });
    // 深粉斑点
    for (const p of [[-0.48, 0.98, 0.5], [0.36, 1.12, 0.4], [0.64, 0.72, 0.48]]) {
      items.push({ geo: new T.SphereGeometry(0.12, 8, 6), pos: p, scale: [1, 1, 0.3], color: '#FF4F9E' });
    }
    // 粉橘触须
    for (let i = 0; i < 5; i++) {
      const x0 = -0.62 + i * 0.31;
      const curve = new T.CatmullRomCurve3([
        new T.Vector3(x0, 0.0, 0.02 * Math.sin(i)),
        new T.Vector3(x0 * 1.06, -0.42, 0.1 * Math.cos(i * 1.3)),
        new T.Vector3(x0 * 0.92, -0.9, 0.14 * Math.sin(i * 2.1)),
        new T.Vector3(x0 * 1.02, -1.3, 0.08 * Math.cos(i * 1.8))
      ]);
      items.push({ geo: new T.TubeGeometry(curve, 8, 0.06, 5, false), color: '#FFA2D6' });
    }
    // 可爱大眼睛 + 腮红 + 微笑
    for (const s of [-1, 1]) {
      items.push({ geo: new T.SphereGeometry(0.14, 10, 8), pos: [s * 0.3, 0.56, 0.86], scale: [0.9, 1.1, 0.45], color: '#2A1B63' });
      items.push({ geo: new T.SphereGeometry(0.045, 6, 5), pos: [s * 0.3 - 0.04, 0.61, 0.93], color: '#FFFFFF' });
      items.push({ geo: new T.SphereGeometry(0.085, 8, 6), pos: [s * 0.58, 0.43, 0.72], scale: [1.15, 0.65, 0.3], color: '#FF8DCC' });
    }
    items.push({ geo: new T.TorusGeometry(0.085, 0.026, 5, 10, Math.PI), pos: [0, 0.38, 0.88], rot: [0, 0, Math.PI], color: '#2A1B63' });
    return mergeColorParts(items);
  }

  /* ---------- 场景静态部分 ---------- */
  function initThree() {
    if (!T || !GLTFLoaderCtor) {
      assetsError = 'three.js 未能加载';
      console.warn('[NR] three.js or GLTFLoader missing');
      return;
    }
    try {
      renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
    } catch (err) {
      assetsError = 'WebGL 不可用: ' + (err && err.message);
      console.warn('[NR] WebGLRenderer failed', err);
      return;
    }
    renderer.outputColorSpace = T.SRGBColorSpace;
    renderer.setClearColor(0x9fcfff, 1);
    try {
      const gl = renderer.getContext();
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      gpuName = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
    } catch (e) { gpuName = 'unknown'; }
    maxRenderScale = Math.min(window.devicePixelRatio || 1, 2);
    renderScale = maxRenderScale;
    renderer.setPixelRatio(renderScale);

    renderer.setClearColor(0x9fcfff, 1);
    scene = new T.Scene();
    scene.background = new T.Color(0xa9d4ff);
    scene.fog = new T.Fog(0x9ccbff, 34, 96);
    camera = new T.PerspectiveCamera(58, W / H, 0.1, 320);
    camera.position.set(0, 6.2, 10.6);
    camera.lookAt(0, 0.75, -6.5);

    toonGrad = makeToonGrad();
    outlineMat = new T.MeshBasicMaterial({ color: 0x392676, side: T.BackSide });

    // 灯光：明亮柔和的糖果色
    scene.add(new T.HemisphereLight(0xf2f8ff, 0xffb6de, 1.55));
    const key = new T.DirectionalLight(0xfffdf5, 1.65);
    key.position.set(-4, 9, 9);
    scene.add(key);
    const rimCyan = new T.DirectionalLight(0x9de8ff, 1.0);
    rimCyan.position.set(5, 5, -6);
    scene.add(rimCyan);
    const rimPink = new T.DirectionalLight(0xffb8dc, 0.75);
    rimPink.position.set(4, 3, 8);
    scene.add(rimPink);

    // 天空幕布
    const skyTex = makePastelSkyTexture();
    skyMesh = new T.Mesh(new T.PlaneGeometry(120, 84), new T.MeshBasicMaterial({
      map: skyTex, depthWrite: false, fog: false
    }));
    skyMesh.position.set(0, 17, -128);
    skyMesh.renderOrder = -10;
    scene.add(skyMesh);

    // 卡通涂鸦水面
    const riverTex = makePastelRiverTexture();
    waterMat = new T.ShaderMaterial({
      uniforms: {
        uMap: { value: riverTex },
        uScroll: { value: 0 },
        uTime: { value: 0 },
        uFog: { value: new T.Vector3(0.612, 0.796, 1.0) }
      },
      vertexShader: [
        'varying vec2 vUv; varying float vDepth;',
        'void main(){',
        '  vUv = uv;',
        '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
        '  vDepth = -mv.z;',
        '  gl_Position = projectionMatrix * mv;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform sampler2D uMap; uniform float uScroll; uniform float uTime; uniform vec3 uFog;',
        'varying vec2 vUv; varying float vDepth;',
        'void main(){',
        '  float vy = vUv.y + uScroll;',
        '  vec2 p1 = vec2(vUv.x * 1.0, vy * 5.0);',
        '  vec2 p2 = vec2(vUv.x + 0.31, vy * 2.7 + 0.17);',
        '  p1.y += sin(vUv.x * 8.0 + uTime * 1.4) * 0.016;',
        '  p2.x += sin(vy * 11.0 + uTime * 1.05) * 0.013;',
        '  vec3 c1 = texture2D(uMap, p1).rgb;',
        '  vec3 c2 = texture2D(uMap, p2).rgb;',
        '  vec3 col = mix(vec3(0.10, 0.64, 1.0), c1, 0.9);',
        '  col = mix(col, c2, 0.2);',
        '  float lum = dot(c1, vec3(0.3333));',
        '  col += vec3(0.92, 0.99, 1.0) * smoothstep(0.78, 0.97, lum) * 0.34;',
        '  col *= 1.0 + 0.04 * sin(vUv.x * 3.14159 + uTime * 0.7);',
        '  float f = smoothstep(38.0, 94.0, vDepth);',
        '  col = mix(col, uFog, f);',
        '  gl_FragColor = vec4(col, 1.0);',
        '}'
      ].join('\n')
    });
    waterMesh = new T.Mesh(new T.PlaneGeometry(RIVER_HALF * 2, 192), waterMat);
    waterMesh.rotation.x = -Math.PI / 2;
    waterMesh.position.set(0, 0, -50);
    scene.add(waterMesh);

    // 两侧涂鸦峡谷墙
    const bankTex = makePastelBankTexture();
    bankMat = new T.MeshBasicMaterial({ map: bankTex, side: T.DoubleSide, fog: true });
    for (const side of [-1, 1]) {
      const seg = 44, zMin = -150, zMax = 26;
      const pos = [], uv = [], idx = [];
      const rows = 3;
      for (let i = 0; i <= seg; i++) {
        const z = zMin + (zMax - zMin) * i / seg;
        const topH = 2.05 + 0.35 * Math.sin(z * 0.2 + side * 1.3) + 0.22 * Math.sin(z * 0.47 + side * 0.5);
        const baseX = side * (RIVER_HALF + 0.02);
        const topX = side * (RIVER_HALF + 0.34 + 0.10 * Math.sin(z * 0.16 + side));
        for (let r = 0; r < rows; r++) {
          const v = r / (rows - 1);
          const x = baseX + (topX - baseX) * Math.pow(v, 1.5);
          const y = topH * v;
          pos.push(x, y, z);
          uv.push(z / 32, v);
        }
        if (i < seg) {
          for (let r = 0; r < rows - 1; r++) {
            const a = i * rows + r, b = a + 1, c = a + rows, d = c + 1;
            idx.push(a, c, b, b, c, d);
          }
        }
      }
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
      geo.setIndex(idx);
      const wall = new T.Mesh(geo, bankMat);
      wall.frustumCulled = false;
      scene.add(wall);
    }

    // 滑道外侧：糖果色草地（避免低矮滑道边外露出空洞）
    const grassMat = new T.MeshBasicMaterial({ color: 0x9fe8b4, fog: true });
    for (const side of [-1, 1]) {
      const ground = new T.Mesh(new T.PlaneGeometry(16, 210), grassMat);
      ground.rotation.x = -Math.PI / 2;
      ground.position.set(side * 10.2, -0.04, -55);
      scene.add(ground);
    }

    // 银行装饰：粉紫 / 青绿圆润糖果山丘（Instanced 滚动）
    const decorGeo = new T.SphereGeometry(1, 14, 10);
    const decorMat = new T.MeshToonMaterial({ color: 0xffffff, gradientMap: toonGrad, fog: true });
    const towerPat = [];
    const rngD = mulberry32(20261224);
    const hillCols = ['#93e78f', '#7bdc8d', '#bdf382', '#b3a0ff', '#9a85ff', '#ffb0dc', '#7fe2ff'];
    for (let i = 0; i < 10; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      towerPat.push({
        x: side * (5.65 + rngD() * 1.7), y: 1.25 + rngD() * 0.75, z: (i / 10) * 44 + rngD() * 3,
        rot: rngD() * TAU, h: 1.55 + rngD() * 1.15, w: 1.75 + rngD() * 1.2,
        col: hillCols[i % hillCols.length]
      });
    }
    const towerCount = towerPat.length * 5;
    const towers = new T.InstancedMesh(decorGeo, decorMat, towerCount);
    towers.frustumCulled = false;
    const dummy = new T.Object3D();
    const colorTmp = new T.Color();
    let ti = 0;
    for (let rep = -4; rep <= 0; rep++) {
      for (const it of towerPat) {
        dummy.position.set(it.x, it.y, rep * 44 + it.z);
        dummy.rotation.set(0, it.rot, 0);
        dummy.scale.set(it.w, it.h, it.w * 1.25);
        dummy.updateMatrix();
        towers.setMatrixAt(ti, dummy.matrix);
        towers.setColorAt(ti, colorTmp.set(it.col));
        ti++;
      }
    }
    towers.instanceMatrix.needsUpdate = true;
    if (towers.instanceColor) towers.instanceColor.needsUpdate = true;
    decorScrollA = new T.Group();
    decorScrollA.add(towers);
    scene.add(decorScrollA);

    // 远处紫色 / 丁香色悬崖块
    const orbGeo = new T.IcosahedronGeometry(0.65, 0);
    const orbDecorMat = new T.MeshToonMaterial({ color: 0xffffff, gradientMap: toonGrad, fog: true });
    const orbPat = [];
    for (let i = 0; i < 8; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      orbPat.push({
        x: side * (5.9 + rngD() * 1.1), y: 4.15 + rngD() * 1.55, z: (i / 8) * 44 + rngD() * 4,
        col: ['#9c8bff', '#8473f0', '#b9a8ff', '#7ed4ff'][i % 4], s: 0.95 + rngD() * 0.8
      });
    }
    const orbDecor = new T.InstancedMesh(orbGeo, orbDecorMat, orbPat.length * 5);
    orbDecor.frustumCulled = false;
    let oi = 0;
    for (let rep = -4; rep <= 0; rep++) {
      for (const it of orbPat) {
        dummy.position.set(it.x, it.y, rep * 44 + it.z);
        dummy.rotation.set(0.25, rngD() * TAU, 0.1);
        dummy.scale.set(it.s, it.s * 1.5, it.s);
        dummy.updateMatrix();
        orbDecor.setMatrixAt(oi, dummy.matrix);
        orbDecor.setColorAt(oi, colorTmp.set(it.col));
        oi++;
      }
    }
    orbDecor.instanceMatrix.needsUpdate = true;
    if (orbDecor.instanceColor) orbDecor.instanceColor.needsUpdate = true;
    decorScrollA.add(orbDecor);

    // 装饰粉水母群（大眼睛 + 腮红 + 触须，单一 InstancedMesh）
    const decorJellyGeo = makeDecorJellyGeo();
    const decorJellyMat = new T.MeshToonMaterial({ vertexColors: true, gradientMap: toonGrad, fog: true });
    const djPat = [];
    for (let i = 0; i < 8; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      djPat.push({
        x: side * (3.55 + rngD() * 0.85), y: 2.0 + rngD() * 2.3, z: (i / 8) * 44 + rngD() * 4,
        s: 0.52 + rngD() * 0.5, ry: (rngD() - 0.5) * 0.45
      });
    }
    const djInst = new T.InstancedMesh(decorJellyGeo, decorJellyMat, djPat.length * 4);
    djInst.frustumCulled = false;
    let dj = 0;
    for (let rep = -3; rep <= 0; rep++) {
      for (const it of djPat) {
        dummy.position.set(it.x, it.y, rep * 44 + it.z);
        dummy.rotation.set(0, it.ry, 0);
        dummy.scale.setScalar(it.s);
        dummy.updateMatrix();
        djInst.setMatrixAt(dj, dummy.matrix);
        dj++;
      }
    }
    djInst.instanceMatrix.needsUpdate = true;
    decorScrollA.add(djInst);
    // decorScrollA 滚动长度 44：位移 = scroll % 44

    // 装饰性大泡泡（Instanced 半透明）
    const bigBubbleMat = makeBubbleMaterial(0.55);
    bigBubbleMat.name = 'bigBubbleMat';
    const bubGeo = new T.SphereGeometry(1, 20, 14);
    const bubPat = [];
    for (let i = 0; i < 6; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      bubPat.push({
        x: side * (2.0 + rngD() * 1.35), y: 3.1 + rngD() * 2.6, z: (i / 6) * 56 + rngD() * 4,
        s: 0.45 + rngD() * 0.65
      });
    }
    bigBubbleMat.uniforms.uOpacity.value = 0.55;
    const bubInst = new T.InstancedMesh(bubGeo, bigBubbleMat, bubPat.length * 4);
    bubInst.frustumCulled = false;
    let bi = 0;
    for (let rep = -3; rep <= 0; rep++) {
      for (const it of bubPat) {
        dummy.position.set(it.x, it.y, rep * 56 + it.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(it.s);
        dummy.updateMatrix();
        bubInst.setMatrixAt(bi, dummy.matrix);
        bi++;
      }
    }
    bubInst.instanceMatrix.needsUpdate = true;
    bubInst.renderOrder = 6;
    decorScrollB = new T.Group();
    decorScrollB.add(bubInst);
    scene.add(decorScrollB);
    decorBubbles = bigBubbleMat;

    // 收集泡泡 InstancedMesh
    const bubbleMat = makeBubbleMaterial(1.0);
    orbBubbleInst = new T.InstancedMesh(bubGeo, bubbleMat, MAX_ORBS);
    orbBubbleInst.frustumCulled = false;
    orbBubbleInst.count = 0;
    orbBubbleInst.renderOrder = 7;
    orbBubbleInst.instanceMatrix.setUsage(T.DynamicDrawUsage);
    scene.add(orbBubbleInst);
    const starMat = new T.MeshBasicMaterial({ color: 0xffe27a, toneMapped: false });
    orbStarInst = new T.InstancedMesh(makeStarGeometry(1, 0.42, 0.16), starMat, MAX_ORBS);
    orbStarInst.frustumCulled = false;
    orbStarInst.count = 0;
    orbStarInst.renderOrder = 5;
    orbStarInst.instanceMatrix.setUsage(T.DynamicDrawUsage);
    scene.add(orbStarInst);

    initParticles();
    buildHero();
    staticReady = true;
    loadSceneAssets();
  }

  function resizeRenderer() {
    if (!renderer || !camera) return;
    renderer.setPixelRatio(renderScale);
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
  }

  /* ---------- GLB 资产加载（Sculta 3D 资产内联 base64） ---------- */
  function b64ToBuffer(b64) {
    const bin = atob(b64);
    const len = bin.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
    return bytes.buffer;
  }
  function parseGLB(loader, b64) {
    return new Promise((resolve, reject) => {
      try {
        const buf = b64ToBuffer(b64);
        loader.parse(buf, '', (gltf) => resolve(gltf), (err) => reject(err));
      } catch (err) { reject(err); }
    });
  }
  function makeTemplate(gltfScene, skipNames) {
    gltfScene.updateMatrixWorld(true);
    const groups = new Map();
    gltfScene.traverse((o) => {
      if (!o.isMesh || !o.geometry) return;
      const matName = (o.material && o.material.name) || 'default';
      if (skipNames && skipNames.indexOf(matName) !== -1) return;
      const src = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      src.applyMatrix4(o.matrixWorld);
      const p = src.getAttribute('position');
      if (!p) return;
      const n = src.getAttribute('normal');
      let arr = groups.get(matName);
      if (!arr) { arr = { pos: [], nor: [] }; groups.set(matName, arr); }
      for (let i = 0; i < p.array.length; i++) arr.pos.push(p.array[i]);
      if (n) for (let i = 0; i < n.array.length; i++) arr.nor.push(n.array[i]);
    });
    const out = new T.Group();
    for (const [name, arr] of groups) {
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.Float32BufferAttribute(arr.pos, 3));
      if (arr.nor.length === arr.pos.length) geo.setAttribute('normal', new T.Float32BufferAttribute(arr.nor, 3));
      else geo.computeVertexNormals();
      const preset = GLB_MATS[name] || { color: '#ff2fa2', emissive: '#ff0a64', ei: 0.2 };
      const mat = makeToon(preset);
      mat.name = name;
      const mesh = new T.Mesh(geo, mat);
      mesh.name = name;
      out.add(mesh);
      if (preset.outline) {
        const ol = new T.Mesh(geo, outlineMat);
        ol.scale.setScalar(preset.outline);
        mesh.add(ol);
      }
    }
    return out;
  }
  function loadSceneAssets() {
    let loader;
    try { loader = new GLTFLoaderCtor(); } catch (err) { assetsError = String(err); assetsReady = true; return; }
    Promise.all([
      parseGLB(loader, GLB_DATA.jelly),
      parseGLB(loader, GLB_DATA.crystal),
      parseGLB(loader, GLB_DATA.gate)
    ]).then(([jelly, crystal, gate]) => {
      jellyTemplate = makeTemplate(jelly.scene, ['jellyCore']);
      // 给 Sculta 粉色水母贴上大眼睛 + 腮红 + 微笑
      const jellyFaceGeo = makeCuteJellyFaceGeo();
      const jellyFaceMat = new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false, fog: true });
      const jellyFace = new T.Mesh(jellyFaceGeo, jellyFaceMat);
      jellyFace.name = 'jellyFace';
      jellyTemplate.add(jellyFace);
      crystalTemplate = makeTemplate(crystal.scene, []);
      gateTemplate = makeTemplate(gate.scene, []);
      // 终点门
      gateRoot = new T.Group();
      gateRoot.scale.setScalar(0.72);
      gateRoot.position.set(0, 0.04, 0);
      const gm = gateTemplate.clone(true);
      gateRoot.add(gm);
      gm.traverse((o) => {
        if (o.isMesh && o.name === 'bulbMint') gateBulbMat = o.material;
        if (o.isMesh && o.name === 'badgePink') o.renderOrder = 2;
      });
      // 光晕
      const glowMat = new T.SpriteMaterial({
        map: makeGlowTexture(), color: 0xd8f2ff, transparent: true, opacity: 0.38,
        blending: T.NormalBlending, depthWrite: false, fog: false
      });
      gateGlow = new T.Sprite(glowMat);
      gateGlow.position.set(0, 5.2, -0.3);
      gateGlow.scale.set(8.6, 6.2, 1);
      gateGlow.renderOrder = 1;
      gateRoot.add(gateGlow);
      // 横幅
      const banner = new T.Mesh(new T.PlaneGeometry(6.4, 2.0), new T.MeshBasicMaterial({
        map: makeBannerTexture(), transparent: true, depthWrite: false, fog: false, side: T.DoubleSide
      }));
      banner.position.set(0, 6.45, 0.42);
      banner.renderOrder = 6;
      gateRoot.add(banner);
      gateRoot.visible = false;
      scene.add(gateRoot);
      assetsReady = true;
    }).catch((err) => {
      assetsError = String(err && err.message || err);
      assetsReady = true;
      console.warn('[NR] GLB parse failed', err);
    });
  }

  /* ---------- 实体网格池 ---------- */
  function createEntityMesh(kind) {
    if (kind === 'rock') {
      const g = crystalTemplate ? crystalTemplate.clone(true) : new T.Group();
      g.userData.kind = 'rock';
      const halo = new T.Sprite(new T.SpriteMaterial({
        map: makeGlowTexture(), color: 0xffd0f2, transparent: true, opacity: 0.4,
        blending: T.NormalBlending, depthWrite: false, fog: false
      }));
      halo.position.set(0, 0.8, 0);
      halo.scale.set(3.4, 3.0, 1);
      g.add(halo);
      return g;
    }
    if (kind === 'jelly') {
      const g = jellyTemplate ? jellyTemplate.clone(true) : new T.Group();
      g.userData.kind = 'jelly';
      const halo = new T.Sprite(new T.SpriteMaterial({
        map: makeGlowTexture(), color: 0xffd6f4, transparent: true, opacity: 0.42,
        blending: T.NormalBlending, depthWrite: false, fog: false
      }));
      halo.position.set(0, 0.95, 0);
      halo.scale.set(4.0, 3.6, 1);
      g.add(halo);
      return g;
    }
    if (kind === 'vortex') {
      const g = new T.Group();
      g.userData.kind = 'vortex';
      const swirlMat = new T.MeshBasicMaterial({
        map: makePastelSpiralTexture(), transparent: true, opacity: 0.92, depthWrite: false,
        blending: T.NormalBlending, side: T.DoubleSide, fog: false
      });
      const disc = new T.Mesh(new T.PlaneGeometry(4.6, 4.6), swirlMat);
      disc.rotation.x = -Math.PI / 2;
      disc.position.y = 0.04;
      g.add(disc);
      g.userData.disc = disc;
      const ringMat = new T.MeshBasicMaterial({
        color: 0xffe27a, transparent: true, opacity: 0.88, blending: T.NormalBlending, depthWrite: false, fog: false, side: T.DoubleSide
      });
      const ring = new T.Mesh(new T.TorusGeometry(1.25, 0.045, 6, 32), ringMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.1;
      g.add(ring);
      g.userData.ring = ring;
      return g;
    }
    return new T.Group();
  }
  function acquireEntityMesh(kind) {
    const pool = pools[kind];
    const m = pool.length ? pool.pop() : createEntityMesh(kind);
    m.visible = true;
    if (!m.parent) scene.add(m);
    return m;
  }
  function releaseEntity(e) {
    const m = activeEnt.get(e.id);
    if (!m) return;
    activeEnt.delete(e.id);
    scene.remove(m);
    m.visible = false;
    const kind = m.userData.kind || e.kind;
    if (pools[kind]) pools[kind].push(m);
  }
  function clearSceneEntities() {
    for (const [, m] of activeEnt) {
      scene && scene.remove(m);
      const kind = m.userData.kind;
      if (pools[kind]) pools[kind].push(m);
    }
    activeEnt.clear();
    if (orbBubbleInst) orbBubbleInst.count = 0;
    if (orbStarInst) orbStarInst.count = 0;
  }
  function syncEntityMeshes(dt, t) {
    if (!staticReady) return;
    const seen = new Set();
    const visDist = (S.state === 'title') ? attractD : S.dist;
    for (const e of S.entities) {
      if (e.dead) continue;
      if (e.kind !== 'rock' && e.kind !== 'jelly' && e.kind !== 'vortex') continue;
      const rel = e.worldD - visDist;
      if (rel < -10 || rel > 118) { continue; }
      const z = -rel * ZUNIT;
      if (z < -68 || z > 5) continue;
      seen.add(e.id);
      let mesh = activeEnt.get(e.id);
      if (!mesh) {
        mesh = acquireEntityMesh(e.kind);
        activeEnt.set(e.id, mesh);
      }
      if (e.kind === 'rock') {
        const sc = (e.vscale || 0.46);
        const wx = xToWorld(e.x);
        mesh.position.set(wx, 0.03 + Math.sin(t * 1.6 + (e.phase || 0)) * 0.015, z);
        mesh.rotation.y = (e.rot || 0) + t * 0.16;
        mesh.scale.setScalar(sc);
      } else if (e.kind === 'jelly') {
        const ex = clamp(e.baseX + Math.sin(S.time * e.spd + e.phase) * e.amp, 38, W - 38);
        e.curX = ex;
        const sc = 0.45;
        const wx = xToWorld(ex);
        mesh.position.set(wx, 0.54 + Math.sin(t * 2.0 + e.phase) * 0.11, z);
        mesh.rotation.y = Math.sin(t * 0.8 + e.phase) * 0.4;
        mesh.rotation.z = Math.sin(t * 1.7 + e.phase) * 0.09;
        mesh.scale.setScalar(sc);
      } else if (e.kind === 'vortex') {
        const wx = xToWorld(e.x);
        const sc = clamp((e.pull || 150) / 150, 0.75, 1.3) * 1.12;
        mesh.position.set(wx, 0, z);
        mesh.scale.setScalar(sc);
        if (mesh.userData.disc) {
          mesh.userData.disc.rotation.z = t * 1.9 + (e.phase || 0);
          mesh.userData.disc.material.opacity = 0.82 + 0.12 * Math.sin(t * 4 + e.phase);
        }
        if (mesh.userData.ring) {
          mesh.userData.ring.rotation.z = -t * 2.4;
          mesh.userData.ring.scale.setScalar(1 + 0.05 * Math.sin(t * 3.2 + e.phase));
        }
      }
    }
    for (const [id, mesh] of Array.from(activeEnt.entries())) {
      if (seen.has(id)) continue;
      scene.remove(mesh);
      mesh.visible = false;
      activeEnt.delete(id);
      const kind = mesh.userData.kind;
      if (pools[kind]) pools[kind].push(mesh);
    }
  }

  function syncOrbs(t) {
    if (!orbBubbleInst || !orbStarInst) return;
    let i = 0;
    const visDist = (S.state === 'title') ? attractD : S.dist;
    for (const e of S.entities) {
      if (e.kind !== 'orb' || e.dead) continue;
      const rel = e.worldD - visDist;
      if (rel < -6 || rel > 118) continue;
      if (i >= MAX_ORBS) break;
      const z = -rel * ZUNIT;
      if (z < -68 || z > 4) continue;
      const wx = xToWorld(e.x);
      const bob = Math.sin(t * 2.4 + e.phase) * 0.12;
      const sc = 0.41 + Math.sin(t * 3.1 + e.phase) * 0.028;
      orbDummy.position.set(wx, 0.7 + bob, z);
      orbDummy.rotation.set(0, t * 0.9 + e.phase, 0);
      orbDummy.scale.setScalar(sc);
      orbDummy.updateMatrix();
      orbBubbleInst.setMatrixAt(i, orbDummy.matrix);
      orbDummy.position.set(wx, 0.7 + bob, z + 0.01);
      orbDummy.rotation.set(0.15 * Math.sin(t * 1.7 + e.phase), 0, t * 1.5 + e.phase);
      orbDummy.scale.setScalar(sc * 0.64);
      orbDummy.updateMatrix();
      orbStarInst.setMatrixAt(i, orbDummy.matrix);
      i++;
    }
    orbBubbleInst.count = i;
    orbStarInst.count = i;
    if (i > 0) {
      orbBubbleInst.instanceMatrix.needsUpdate = true;
      orbStarInst.instanceMatrix.needsUpdate = true;
    }
  }

  /* ---------- 相机与场景动画 ---------- */
  function computeCamTarget() {
    const t = sceneTime;
    const bx = xToWorld(player.x);
    if (S.state === 'title') {
      const px = 1.35 + Math.sin(t * 0.32) * 0.24;
      const py = 1.95 + Math.sin(t * 0.55) * 0.07;
      const pz = 5.9;
      // 用封面 hero-gap 的中心位置反推俯仰角，让 3D 主角稳定落在封面留白区
      const halfH = 6.1 * Math.tan(24 * Math.PI / 180);
      titleLookY = clamp(0.5 + (coverCenterY - 0.5) * 2 * halfH, 0.05, 2.1);
      return {
        pos: new T.Vector3(px, py, pz),
        look: new T.Vector3(-0.08, titleLookY, 0.12),
        fov: 48,
        rate: 5
      };
    }
    if (S.state === 'result') {
      return {
        pos: new T.Vector3(bx * 0.28, 6.55, 11.6),
        look: new T.Vector3(bx * 0.5, 0.85, -5.6),
        fov: 57,
        rate: 2.6
      };
    }
    const boosting = S.boosting ? 1 : 0;
    return {
      pos: new T.Vector3(bx * 0.26, 6.2 + boosting * 0.12, 10.6 + boosting * 0.65),
      look: new T.Vector3(bx * 0.56, 0.78, -6.5),
      fov: 58 + boosting * 8,
      rate: 8
    };
  }
  function updateCamera(dt) {
    if (!camera) return;
    const tg = computeCamTarget();
    if (!camState.ready) {
      camState.pos = tg.pos.clone();
      camState.look = tg.look.clone();
      camState.fov = tg.fov;
      camState.ready = true;
    } else {
      const k = 1 - Math.exp(-dt * tg.rate);
      camState.pos.lerp(tg.pos, k);
      camState.look.lerp(tg.look, k);
      camState.fov += (tg.fov - camState.fov) * (1 - Math.exp(-dt * 5));
    }
    camera.position.copy(camState.pos);
    if (S.shake > 0.05) {
      const sh = S.shake * 0.0045;
      camera.position.x += (Math.random() * 2 - 1) * sh * 5.5;
      camera.position.y += (Math.random() * 2 - 1) * sh * 3.2;
    }
    camera.lookAt(camState.look);
    if (S.shake > 0.05) {
      camera.rotation.z += (Math.random() * 2 - 1) * S.shake * 0.0012;
    }
    if (Math.abs(camera.fov - camState.fov) > 0.01) {
      camera.fov = camState.fov;
      camera.updateProjectionMatrix();
    }
  }

  function updateHeroVisual(dt) {
    const hero = HERO.root;
    if (!hero) return;
    const t = sceneTime;
    const sx = xToWorld(player.x);
    if (S.state === 'title') {
      hero.position.set(0, 0.04 + Math.sin(t * 2.0) * 0.028, 0.2);
      hero.rotation.set(0.015 * Math.sin(t * 1.5), 0.26 + Math.sin(t * 0.45) * 0.08, 0.02 * Math.sin(t * 1.8));
    } else {
      const lean = clamp(player.tilt, -0.35, 0.35);
      hero.position.set(sx, 0.04 + Math.sin(t * 2.6) * 0.025 - (S.boosting ? 0.01 : 0), 0);
      hero.rotation.set(S.boosting ? -0.06 : 0, -lean * 0.6, -lean * 0.85 + Math.sin(t * 2.2) * 0.02);
    }
    if (HERO.head) {
      HERO.head.rotation.y = S.state === 'title' ? (-0.06 + Math.sin(t * 0.9) * 0.1) : -0.13;
      HERO.head.rotation.x = S.state === 'title' ? (0.02 + Math.sin(t * 1.2) * 0.03) : 0.03;
    }
    // 双桨划动
    let rowRate;
    if (S.state === 'title') rowRate = 2.7;
    else if (S.state === 'countdown') rowRate = 3.4;
    else rowRate = 4.8 + S.speed * 0.072;
    if (S.boosting) rowRate *= 1.5;
    HERO.rowT += dt * rowRate;
    const steer = clamp(player.tilt * 2.5, -1, 1);
    const paddles = [[HERO.paddleL, -1], [HERO.paddleR, 1]];
    for (const [piv, s] of paddles) {
      if (!piv) continue;
      const phase = HERO.rowT + (s > 0 ? 0 : Math.PI);
      const stroke = Math.sin(phase);
      const amp = 1 + 0.55 * (s > 0 ? steer : -steer);
      piv.rotation.x = -0.82 + 0.26 * Math.cos(phase) * amp;
      piv.rotation.z = s * (0.72 + 0.16 * stroke * amp);
      piv.rotation.y = s * 0.05 * Math.sin(phase * 0.5);
    }
    // 尾焰 + 爆发光晕
    const flameOn = S.boosting && (S.state === 'playing' || S.state === 'result');
    for (let i = 0; i < HERO.flames.length; i++) {
      const fl = HERO.flames[i];
      fl.visible = flameOn;
      if (flameOn) {
        const pulse = 0.85 + 0.3 * Math.sin(t * 26 + i * 2.1);
        fl.scale.y = (fl.userData.baseLen || 1.2) * pulse * 1.25;
        fl.scale.x = fl.scale.z = (fl.userData.baseW || 1) * (0.9 + 0.15 * Math.sin(t * 19 + i));
      }
    }
    if (HERO.boostAura) {
      HERO.boostAura.visible = flameOn;
      HERO.boostAura.material.opacity = flameOn ? (0.45 + 0.14 * Math.sin(t * 18)) : 0;
    }
    if (HERO.flag) HERO.flag.rotation.y = -0.12 + Math.sin(t * 4.4) * 0.14;
    if (HERO.glow) HERO.glow.material.opacity = 0.3 + 0.1 * Math.sin(t * 3.1) + (S.boosting ? 0.18 : 0);
  }

  let wakeAcc = 0, boostAcc = 0;
  function emitAmbientParticles(dt) {
    if (S.state !== 'playing' && S.state !== 'countdown') return;
    const q = renderScale < 0.95 ? 0.62 : 1;
    const bx = xToWorld(player.x);
    const rate = (S.state === 'playing' ? (S.boosting ? 58 : 26) : 10) * q;
    wakeAcc += dt * rate;
    let guard = 0;
    while (wakeAcc >= 1 && guard++ < 12) {
      wakeAcc -= 1;
      const side = Math.random() < 0.5 ? -1 : 1;
      if (S.boosting) {
        spawnP({
          x: bx + rand(-0.4, 0.4), y: rand(0.15, 0.8), z: rand(0.4, 1.0),
          vx: rand(-0.8, 0.8), vy: rand(0.2, 1.1), vz: rand(2.2, 4.4),
          life: rand(0.28, 0.55), size: rand(0.06, 0.16),
          color: RAIN_RAW[randInt(RAIN_RAW.length)], grav: -0.6, drag: 1.1
        });
      } else {
        spawnP({
          x: bx + side * rand(0.25, 0.55) + rand(-0.22, 0.22), y: rand(0.03, 0.24), z: rand(0.55, 1.35),
          vx: side * rand(0.2, 0.9) + rand(-0.2, 0.2), vy: rand(0.2, 0.85), vz: rand(1.1, 2.6),
          life: rand(0.35, 0.72), size: rand(0.05, 0.13),
          color: Math.random() < 0.5 ? [1, 1, 1] : [0.55, 0.94, 1], grav: -1.3, drag: 1.5
        });
      }
    }
    // 泡泡 / 漩涡周围的闪光点
    if (S.state === 'playing' && Math.random() < dt * 8 * q) {
      const fx = rand(0, W);
      spawnP({
        x: xToWorld(fx), y: rand(0.6, 3.6), z: rand(-26, -3),
        vx: rand(-0.2, 0.2), vy: rand(0.1, 0.5), vz: rand(0.2, 0.8),
        life: rand(0.5, 1.1), size: rand(0.04, 0.1),
        color: RAIN_RAW[randInt(RAIN_RAW.length)], grav: 0.1, drag: 0.8
      });
    }
  }

  function burst3D(kind, lx) {
    if (!staticReady) return;
    const wx = xToWorld(lx);
    const baseY = 0.65;
    let colors = RAIN_RAW, count = 16, sp = 2.4, sizeA = 0.06, sizeB = 0.16;
    if (kind === 'collect') { colors = [[0.1, 0.92, 1], [1, 0.9, 0.08], [1, 1, 1], [1, 0.18, 0.61]]; count = 14; sp = 1.9; }
    else if (kind === 'hit') { colors = [[1, 0.12, 0.43], [1, 0.18, 0.61], [1, 0.48, 0.1], [1, 1, 1]]; count = 26; sp = 3.2; }
    else if (kind === 'smash') { colors = RAIN_RAW; count = 30; sp = 3.6; }
    else if (kind === 'near') { colors = [[0.72, 1, 0.16], [1, 1, 1]]; count = 9; sp = 1.5; sizeA = 0.04; sizeB = 0.1; }
    else if (kind === 'boost') { count = 26; sp = 3.0; }
    for (let i = 0; i < count; i++) {
      const a = rand(0, TAU);
      const r = rand(0.2, 0.5) * sp * 0.55;
      spawnP({
        x: wx + Math.cos(a) * r * 0.35, y: baseY + rand(-0.15, 0.45), z: rand(-0.1, 0.4),
        vx: Math.cos(a) * rand(0.5, 1) * sp, vy: rand(0.2, 0.9) * sp, vz: rand(-0.7, 1.4),
        life: rand(0.32, 0.7), size: rand(sizeA, sizeB),
        color: colors[i % colors.length], grav: -2.4, drag: 1.6
      });
    }
  }

  function render3D(dtRaw) {
    if (!renderer || !scene || !camera || !staticReady) return;
    const paused = S.state === 'paused';
    const dt = paused ? 0 : Math.min(0.05, Math.max(0, dtRaw));
    sceneTime += dt;

    // 视觉距离：标题缓慢前进 / 其他状态跟随逻辑距离
    const visDist = (S.state === 'title') ? attractD : S.dist;
    const scrollZ = visDist * ZUNIT;
    if (waterMat) {
      waterMat.uniforms.uScroll.value = scrollZ / 192;
      waterMat.uniforms.uTime.value = sceneTime;
    }
    if (bankMat && bankMat.map) bankMat.map.offset.x = -scrollZ / 32;
    if (decorScrollA) decorScrollA.position.z = scrollZ % 44;
    if (decorScrollB) decorScrollB.position.z = scrollZ % 56;
    if (decorBubbles) decorBubbles.uniforms.uTime.value = sceneTime;
    if (orbBubbleInst && orbBubbleInst.material) orbBubbleInst.material.uniforms.uTime.value = sceneTime;
    if (gateRoot) {
      if (S.state === 'title') {
        gateRoot.visible = true;
        gateRoot.position.z = -34;
        gateRoot.scale.setScalar(0.55);
      } else {
        let rel = TARGET - S.dist;
        if (S.state === 'result' && S.result && S.result.win) rel = 0;
        if (rel > 122) gateRoot.visible = false;
        else {
          gateRoot.visible = true;
          gateRoot.scale.setScalar(0.62);
          gateRoot.position.z = -rel * ZUNIT + 0.55;
        }
      }
      if (gateBulbMat) gateBulbMat.emissiveIntensity = 0.55 + 0.22 * Math.sin(sceneTime * 4.2);
      if (gateGlow) gateGlow.material.opacity = 0.27 + 0.08 * Math.sin(sceneTime * 2.4);
    }

    syncEntityMeshes(dt, sceneTime);
    syncOrbs(sceneTime);
    updateHeroVisual(dt);
    emitAmbientParticles(dt);
    updateParticles3D(dt);
    updateCamera(dtRaw);

    // 粒子像素比例
    if (FX.mat) {
      const fov = camera.fov;
      FX.mat.uniforms.uHalfH.value = renderer.domElement.height * 0.5 / Math.tan(fov * Math.PI / 360);
    }
    renderer.render(scene, camera);
    perf.calls = renderer.info.render.calls;
    perf.tris = renderer.info.render.triangles;
  }

  /* ============================================================
   *  关卡生成（数值沿用 V1；为 3D 视觉对齐碰撞半径）
   * ============================================================ */
  function addOrb(x, d) {
    S.entities.push({
      id: entSeq++, kind: 'orb', worldD: d, x: clamp(x, 44, W - 44), r: 14, cr: 24,
      wcr: ORB_R, phase: rand(0, TAU), dead: false
    });
  }
  function addRock(x, d, scale) {
    const sc = scale || 1;
    S.entities.push({
      id: entSeq++, kind: 'rock', worldD: d, x: clamp(x, 50, W - 50), r: 33 * sc, cr: 34 * sc,
      wcr: ROCK_R_BASE * sc, vscale: 0.46 * sc, rot: rand(-0.3, 0.3), phase: rand(0, TAU),
      dead: false, hit: false, checkedPass: false
    });
  }
  function addJelly(x, d, amp, spd, phase) {
    S.entities.push({
      id: entSeq++, kind: 'jelly', worldD: d, baseX: clamp(x, 52, W - 52), x: clamp(x, 52, W - 52),
      amp, spd, phase, r: 30, cr: 32, wcr: JELLY_R, dead: false, hit: false, checkedPass: false
    });
  }
  function addVortex(x, d) {
    S.entities.push({
      id: entSeq++, kind: 'vortex', worldD: d, x: clamp(x, 64, W - 64), baseX: 0, r: 46, cr: 30,
      pull: 150, pullR: VORTEX_PULL_R, coreR: VORTEX_CORE_R, phase: rand(0, TAU), dead: false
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
      const n = 5, stp = 4.5, amp = W * 0.27;
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        addOrb(W / 2 - dir * amp * Math.cos(t * Math.PI), baseD + i * stp);
      }
      span = stp * (n - 1);
    } else if (name === 'rockSingle') {
      const idx = randInt(3);
      const rx = L[idx];
      const off = 7 + rand(0, 2);
      addRock(rx, baseD + off, rand(0.95, 1.1));
      const safe = idx === 1 ? (Math.random() < 0.5 ? 0 : 2) : 1;
      addOrbLine(L[safe], baseD, 2, 3, 5.5);
      addOrb(rx + (rx < W / 2 ? 60 : -60), baseD + off);
      span = Math.max(17.5, off + 1);
    } else if (name === 'twoRocks') {
      const gapLane = randInt(3);
      const others = [0, 1, 2].filter((i) => i !== gapLane);
      const o1 = 4 + rand(0, 1.4), o2 = 7.2 + rand(0, 1.4);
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
      } else jl = [randInt(3)];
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
    for (const k in w) { r -= w[k]; if (r <= 0) return k; }
    return 'rockSingle';
  }
  function gapFor(p) { return lerp(20, 14.2, p) + rand(0, 2.2); }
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
    addOrbLine(L[1], 74, 0, 3, 5.5);
    addOrbLine(L[2], 104, 0, 3, 5.5);
    addRock(L[0], 116, 1.0);
    addOrb(L[0] + 62, 116);
    S.cursorD = 144;
  }

  /* ============================================================
   *  2D 叠加层：浮字、彩带、速度线、闪屏
   * ============================================================ */
  function addTopParticle(p) {
    if (S.topParticles.length > 300) S.topParticles.shift();
    S.topParticles.push(Object.assign({
      x: 0, y: 0, vx: 0, vy: 0, life: 2.6, max: 2.6, size: 10, color: C.yellow,
      type: 'confetti', rot: 0, vr: 0, gravity: 260, drag: 0.25, grow: 1, sway: 0, phase: 0
    }, p));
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
  function updateTopParticles(dt) {
    for (let i = S.topParticles.length - 1; i >= 0; i--) {
      const p = S.topParticles[i];
      p.life -= dt;
      if (p.life <= 0) { S.topParticles.splice(i, 1); continue; }
      const d = Math.exp(-p.drag * dt);
      p.vx *= d; p.vy = p.vy * d + p.gravity * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      if (p.sway) p.x += Math.sin(visualTime * 2.6 + p.phase) * p.sway * dt;
    }
  }
  function updateFloaters(dt) {
    for (let i = S.floaters.length - 1; i >= 0; i--) {
      const f = S.floaters[i];
      f.life -= dt;
      if (f.life <= 0) { S.floaters.splice(i, 1); continue; }
      f.y += f.vy * dt; f.vy *= Math.exp(-1.5 * dt);
    }
  }
  function drawParticlesOn(g, list, isTop) {
    for (const p of list) {
      const a = clamp(p.life / Math.min(p.max, 0.45), 0, 1);
      g.save();
      g.globalAlpha = isTop ? clamp(p.life / 0.7, 0, 1) : a;
      if (p.type === 'confetti') {
        g.translate(p.x, p.y); g.rotate(p.rot);
        const sq = 0.35 + 0.65 * Math.abs(Math.cos(p.rot * 0.9 + p.phase));
        g.fillStyle = p.color;
        g.fillRect(-p.size / 2, -p.size * 0.32 * sq, p.size, p.size * 0.64 * sq);
        g.strokeStyle = 'rgba(43,28,104,.55)'; g.lineWidth = 1.5;
        g.strokeRect(-p.size / 2, -p.size * 0.32 * sq, p.size, p.size * 0.64 * sq);
      } else if (p.type === 'ring') {
        const k = 1 - p.life / p.max;
        g.strokeStyle = p.color; g.lineWidth = Math.max(1.5, 5 * (1 - k));
        g.beginPath(); g.arc(p.x, p.y, p.size * (1 + k * p.grow), 0, TAU); g.stroke();
      } else if (p.type === 'spark') {
        g.strokeStyle = p.color; g.lineWidth = p.size * 0.55; g.lineCap = 'round';
        g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x - p.vx * 0.035, p.y - p.vy * 0.035); g.stroke();
      } else if (p.type === 'star') {
        g.translate(p.x, p.y); g.rotate(p.rot); g.fillStyle = p.color; g.strokeStyle = C.ink; g.lineWidth = 2;
        g.beginPath();
        for (let i = 0; i < 8; i++) {
          const ang = (i / 8) * TAU; const r = i % 2 === 0 ? p.size : p.size * 0.42;
          if (i === 0) g.moveTo(Math.cos(ang) * r, Math.sin(ang) * r); else g.lineTo(Math.cos(ang) * r, Math.sin(ang) * r);
        }
        g.closePath(); g.fill(); g.stroke();
      } else {
        g.fillStyle = p.color; g.beginPath(); g.arc(p.x, p.y, p.size * (0.4 + 0.6 * a), 0, TAU); g.fill();
      }
      g.restore();
    }
  }
  function drawFloatersOn(g) {
    for (const f of S.floaters) {
      const k = f.life / f.max;
      const pop = k > 0.8 ? 1 + (1 - (1 - k) / 0.2) * 0.16 : 1;
      g.save();
      g.globalAlpha = clamp(k / 0.35, 0, 1);
      g.translate(f.x, f.y);
      g.scale(pop, pop);
      g.rotate(-0.04);
      g.font = `900 ${f.size}px "Microsoft YaHei", "PingFang SC", "Arial Black", sans-serif`;
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
      g.strokeStyle = C.ink; g.lineWidth = Math.max(4, f.size * 0.32); g.strokeText(f.text, 0, 0);
      g.fillStyle = f.color; g.fillText(f.text, 0, 0);
      g.restore();
    }
  }
  function renderOverlay() {
    if (!fxCtx) return;
    fxCtx.setTransform(DPR, 0, 0, DPR, 0, 0);
    fxCtx.clearRect(0, 0, W, H);
    const playing = S.state === 'playing';
    if (playing && S.boosting) {
      // 速度线
      const cx = W / 2, cy = H * 0.22;
      fxCtx.save();
      fxCtx.lineCap = 'round';
      for (let i = 0; i < 22; i++) {
        const a = rand(0, TAU);
        const r1 = Math.min(W, H) * rand(0.28, 0.5);
        const r2 = r1 + rand(30, 110);
        fxCtx.strokeStyle = i % 3 === 0 ? 'rgba(255,255,255,.78)' : (i % 3 === 1 ? 'rgba(255,232,130,.75)' : 'rgba(255,150,214,.7)');
        fxCtx.lineWidth = rand(1.2, 3.4);
        fxCtx.beginPath();
        fxCtx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1 * 1.2);
        fxCtx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2 * 1.2);
        fxCtx.stroke();
      }
      // 边缘染色
      const eg = fxCtx.createRadialGradient(W / 2, playerY, W * 0.2, W / 2, playerY, H * 0.72);
      eg.addColorStop(0, 'rgba(255,150,214,0)');
      eg.addColorStop(0.65, 'rgba(255,150,214,.07)');
      eg.addColorStop(1, 'rgba(255,232,130,.18)');
      fxCtx.fillStyle = eg;
      fxCtx.fillRect(0, 0, W, H);
      fxCtx.restore();
    }
    if (S.flash > 0.01) {
      fxCtx.save();
      fxCtx.globalAlpha = clamp(S.flash * 0.28, 0, 0.34);
      fxCtx.fillStyle = S.flashColor;
      fxCtx.fillRect(0, 0, W, H);
      fxCtx.restore();
    }
    if (S.topParticles.length) drawParticlesOn(fxCtx, S.topParticles, true);
    if (S.floaters.length && (S.state === 'playing' || S.state === 'countdown')) drawFloatersOn(fxCtx);
  }

  /* ============================================================
   *  HUD 与界面显隐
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
      for (let i = 0; i < hullSpans.length; i++) hullSpans[i].classList.toggle('lost', i >= S.hull);
      hullEl.setAttribute('aria-label', `船体 ${Math.max(0, S.hull)}/${MAX_HULL}`);
      hudCache.hull = S.hull;
    }
    if (force || S.gems !== hudCache.gems) { gemVal.textContent = String(S.gems); hudCache.gems = S.gems; }
    if (force || S.near !== hudCache.near) { nearVal.textContent = String(S.near); hudCache.near = S.near; }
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
      if (showReady) boostBtn.style.setProperty('--ring', '#FFE27A');
      else if (S.boosting) boostBtn.style.setProperty('--ring', '#FF7BC6');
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
    if (!S.best) { bestLine.textContent = '本机暂无漂流记录 · 第一舟由你划'; return; }
    const b = S.best;
    if (b.win) bestLine.textContent = `本机最佳：${b.title}${b.emoji} · ${Number(b.elapsed).toFixed(2)}s 冲线`;
    else bestLine.textContent = `本机最佳：${b.title}${b.emoji} · 漂流价值 ${b.value}`;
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
   *  单局流程与交互逻辑
   * ============================================================ */
  function resetRun() {
    S.dist = 0; S.timeLeft = TIME_LIMIT; S.speed = 0; S.hull = MAX_HULL;
    S.gems = 0; S.near = 0; S.smash = 0; S.hits = 0;
    S.boostMeter = 55; S.boosting = false; S.boostLock = 0;
    S.invuln = 0; S.slowTimer = 0; S.shake = 0; S.flash = 0;
    S.entities.length = 0;
    clearSceneEntities();
    S.topParticles.length = 0;
    S.floaters.length = 0;
    S.cursorD = 144;
    S.lastPattern = '';
    S.time = 0; S.countdownT = 0; S.countdownStage = 3; S.showGoT = 0;
    S.hintT = 5.4; S.hintVisible = true; S.vortexMsgCd = 0;
    S.result = null; S.isNewBest = false;
    FX.list.length = 0;
    keys.left = false; keys.right = false;
    drag.active = false; drag.id = null;
    player.x = W / 2; player.y = playerY; player.vx = 0; player.tilt = 0;
    drag.target = player.x;
    setupTutorial();
    hudCache.boostPct = -1;
    updateHud(true);
  }
  function startRun() {
    aud('ensure'); aud('click'); aud('haltMusic');
    hideCountdown();
    resetRun();
    blurActive();
    S.state = 'countdown';
    S.countdownT = 1.8;
    S.countdownStage = 3;
    showCount('3', '闸门即将关闭', false);
    aud('count');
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
  function hideCountdown() { countdownEl.classList.add('is-off'); }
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
    } else beginPlay();
  }
  function beginPlay() {
    S.state = 'playing';
    S.timeLeft = TIME_LIMIT;
    S.speed = BASE_SPEED_START;
    S.showGoT = 0.55;
    showCount('冲!', '高贵或牛马，就看这一分钟', true);
    aud('go'); aud('startMusic'); aud('setIntensity', 0, false, true);
    blurActive();
    syncChrome();
    updateHud(true);
  }
  function pauseGame() {
    if (S.state !== 'playing') return;
    S.state = 'paused';
    keys.left = false; keys.right = false;
    drag.active = false; drag.id = null;
    blurActive();
    aud('duckMusic');
    syncChrome();
  }
  function resumeGame() {
    if (S.state !== 'paused') return;
    S.state = 'playing';
    drag.active = false; drag.id = null;
    drag.target = clamp(player.x, 30, W - 30);
    aud('resumeMusic');
    blurActive();
    syncChrome();
  }
  function goHome() {
    aud('click'); aud('haltMusic');
    hideCountdown();
    S.state = 'title';
    S.boosting = false; S.speed = 0; S.showGoT = 0; S.hintVisible = false;
    S.entities.length = 0; clearSceneEntities();
    S.topParticles.length = 0; S.floaters.length = 0;
    FX.list.length = 0;
    S.result = null;
    keys.left = false; keys.right = false;
    drag.active = false; drag.id = null;
    player.x = W / 2; player.vx = 0; player.tilt = 0;
    drag.target = player.x;
    attractD = 0;
    S.dist = 0; S.timeLeft = TIME_LIMIT; S.hull = MAX_HULL;
    S.gems = 0; S.near = 0; S.smash = 0; S.hits = 0; S.boostMeter = 55;
    if (fxCtx) { fxCtx.setTransform(1, 0, 0, 1, 0, 0); fxCtx.clearRect(0, 0, fxTop.width, fxTop.height); }
    blurActive();
    syncChrome();
    requestAnimationFrame(() => { measureCoverGap(); updateMuteUI(); });
  }
  function blurActive() {
    try {
      if (document.activeElement && typeof document.activeElement.blur === 'function') document.activeElement.blur();
    } catch (e) {}
  }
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
    const boatW = xToWorld(player.x);
    const pxPerUnit = (W / 2) / RIVER_HALF;
    for (const e of S.entities) {
      if (e.kind !== 'vortex' || e.dead) continue;
      const rel = e.worldD - S.dist;
      if (rel < -3 || rel > 10) continue;
      const ez = -rel * ZUNIT;
      const vx = xToWorld(e.x);
      const dx = vx - boatW;
      const pullR = e.pullR || VORTEX_PULL_R;
      const d = Math.hypot(dx, ez);
      if (d < pullR) {
        const k = 1 - d / pullR;
        const shiftPx = dx * k * 3.4 * dt * pxPerUnit;
        player.x += shiftPx;
        drag.target = clamp(drag.target + shiftPx * 0.94, 30, W - 30);
        if (d < (e.coreR || VORTEX_CORE_R)) {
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
      showToast('疯值不足 · 抢虹彩泡泡或擦身躲障碍', 1100);
      return;
    }
    S.boosting = true; S.boostLock = 0; S.slowTimer = 0;
    S.shake = Math.max(S.shake, 5);
    S.flash = Math.max(S.flash, 0.35); S.flashColor = C.yellow;
    addFloater(player.x, player.y - 86, '开疯!', C.yellow, 26);
    aud('boost');
    burst3D('boost', player.x);
    updateHud(true);
  }
  function endBoost(empty) {
    if (!S.boosting) return;
    S.boosting = false; S.boostLock = 0.12;
    if (empty) aud('deny');
    updateHud(true);
  }
  function toggleBoost() {
    if (S.state !== 'playing') return;
    if (S.boosting) endBoost(false); else startBoost();
  }
  function collectOrb(e) {
    e.dead = true;
    S.gems++;
    S.boostMeter = Math.min(100, S.boostMeter + BOOST_ORB);
    burst3D('collect', e.x);
    addFloater(e.x, playerY - (e.worldD - S.dist) * pxPerM - 24, '+1', C.yellow, 15);
    aud('orb', S.gems);
    updateHud(false);
  }
  function registerNearMiss(e, ex, y) {
    e.near = true;
    S.near++;
    S.boostMeter = Math.min(100, S.boostMeter + BOOST_NEAR);
    burst3D('near', ex);
    addFloater(player.x, player.y - 72, '擦身! 疯值+8', C.lime, 15);
    aud('near');
    updateHud(false);
  }
  function smashHazard(e, ex, y) {
    e.dead = true;
    S.smash++;
    S.boostMeter = Math.min(100, S.boostMeter + BOOST_SMASH);
    burst3D('smash', ex);
    addFloater(ex, y - 30, '撞碎绩效!', C.yellow, 17);
    S.shake = Math.max(S.shake, 10);
    S.flash = Math.max(S.flash, 0.42); S.flashColor = C.yellow;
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
    S.shake = 15; S.flash = 1; S.flashColor = C.pink;
    burst3D('hit', player.x);
    addFloater(player.x, player.y - 74, '自尊 -1', C.white, 18);
    aud('hit');
    const away = player.x >= ex ? 1 : -1;
    player.x = clamp(player.x + away * 10, 28, W - 28);
    drag.target = clamp(drag.target + away * 10, 30, W - 30);
    updateHud(false);
    if (S.hull <= 0 && S.state === 'playing') finishRun('capsize');
  }
  function updateEntities(dt) {
    // 真实 3D 碰撞：XZ 平面圆碰撞 + 沿前进方向的连续扫掠，模型不接触不判负
    const boatW = xToWorld(player.x);
    const stepZ = Math.max(0, S.speed) * dt * ZUNIT;
    for (const e of S.entities) {
      if (e.dead) continue;
      let ex = e.x;
      if (e.kind === 'jelly') {
        ex = clamp(e.baseX + Math.sin(S.time * e.spd + e.phase) * e.amp, 38, W - 38);
        e.curX = ex;
      }
      if (e.kind === 'vortex') continue;
      const rel = e.worldD - S.dist;
      if (rel > 6 || rel < -2.5) continue;
      const ez = -rel * ZUNIT;
      const exW = xToWorld(ex);
      const dx = exW - boatW;
      const yLogical = playerY - rel * pxPerM;
      if (e.kind === 'orb') {
        const rr = BOAT_R + (e.wcr || ORB_R);
        if (dx * dx < rr * rr) {
          const rz = Math.sqrt(rr * rr - dx * dx);
          // 连续扫掠：本帧从 (ez - stepZ) 移动到 ez，须与 [-rz, rz] 相交
          if (ez >= -rz && ez - stepZ <= rz) collectOrb(e);
        }
        continue;
      }
      const rr = BOAT_R + (e.wcr || ROCK_R_BASE);
      if (!e.hit && dx * dx < rr * rr) {
        const rz = Math.sqrt(rr * rr - dx * dx);
        if (ez >= -rz && ez - stepZ <= rz) {
          if (S.boosting) { smashHazard(e, ex, yLogical); continue; }
          if (S.invuln <= 0) {
            hitHazard(e, ex, yLogical);
            if (S.state !== 'playing') break;
          } else e.hit = true;
        }
      }
      if (!e.hit && !e.checkedPass && rel < 0) {
        e.checkedPass = true;
        const gap = Math.abs(dx) - rr;
        if (gap >= 0 && gap <= NEAR_GAP) registerNearMiss(e, ex, yLogical);
      }
    }
    if (S.entities.length > 0) {
      S.entities = S.entities.filter((e) => {
        if (e.dead) return false;
        return (e.worldD - S.dist) > -12;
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
      if (S.boostMeter <= 0) { S.boostMeter = 0; endBoost(true); target = base; }
      S.slowTimer = 0;
    }
    if (S.slowTimer > 0) { S.slowTimer = Math.max(0, S.slowTimer - dt); target = Math.min(target, 21); }
    if (S.boostLock > 0) S.boostLock = Math.max(0, S.boostLock - dt);
    if (S.invuln > 0) S.invuln = Math.max(0, S.invuln - dt);
    if (S.vortexMsgCd > 0) S.vortexMsgCd = Math.max(0, S.vortexMsgCd - dt);
    const accel = S.speed < target ? 58 : 40;
    S.speed += clamp(target - S.speed, -accel * dt, accel * dt);
    if (S.speed < 0) S.speed = 0;
    if (S.showGoT > 0) { S.showGoT -= dt; if (S.showGoT <= 0) syncChrome(); }
    updateHint(dt);
    movePlayer(dt, true);
    S.dist += S.speed * dt;
    spawnUntil();
    updateEntities(dt);
    if (S.state !== 'playing') return;
    if (S.dist >= TARGET) { S.dist = TARGET; finishRun('win'); return; }
    S.timeLeft -= dt;
    if (S.timeLeft <= 0) { S.timeLeft = 0; finishRun('timeout'); return; }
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
    resTimeLabel.textContent = '剩余时间';
    resTime.innerHTML = `${res.timeLeft.toFixed(2)}<small>s</small>`;
    if (win) {
      resFormula.textContent = `距离 ${res.distance} + 成就 ${res.achCount} × 70 + 剩余 ${res.timeLeft.toFixed(2)}s × 10 = ${res.value}`;
      if (res.grade === 'S') {
        nextTier.innerHTML = `用时 <b>${res.elapsed.toFixed(2)}s</b> 冲线，闸门关闭前还剩 <b>${res.timeLeft.toFixed(2)}s</b>——速度、泡泡、疯值全部拉满，连闸门都为你鼓掌。`;
      } else if (res.grade === 'A') {
        const timeNeed = Math.max(0, S_TIME - res.timeLeft);
        const gemNeed = Math.max(0, GEM_GOAL - S.gems);
        let extra;
        if (timeNeed > 0 && gemNeed > 0) extra = `再快 <b>${timeNeed.toFixed(2)}s</b>，并多抢 <b>${gemNeed}</b> 颗虹彩泡泡`;
        else if (timeNeed > 0) extra = `再快 <b>${timeNeed.toFixed(2)}s</b>`;
        else extra = `多抢 <b>${gemNeed}</b> 颗虹彩泡泡`;
        nextTier.innerHTML = `用时 <b>${res.elapsed.toFixed(2)}s</b> 冲线。想升 <b>S 天选高贵种👑</b>：${extra}（S 需剩余 ≥ ${S_TIME.toFixed(2)}s 且虹彩泡泡 ≥ ${GEM_GOAL}）。`;
      } else {
        nextTier.innerHTML = `用时 <b>${res.elapsed.toFixed(2)}s</b> 压线冲进高贵。想升 <b>A 彩虹暴发户🌈</b>：剩余时间 ≥ ${A_TIME.toFixed(2)}s；想冲 <b>S</b>：剩余 ≥ ${S_TIME.toFixed(2)}s 且虹彩泡泡 ≥ ${GEM_GOAL}。`;
      }
    } else {
      resFormula.textContent = `距离 ${res.distance} + 成就 ${res.achCount} × 70 = ${res.value}`;
      if (res.next) nextTier.innerHTML = `再前进 <b>${res.next.need}m</b>（或多拿 ${Math.ceil(res.next.need / 70)} 个成就），就能升级为 <b>${res.next.title}${res.next.emoji}</b>。`;
      else nextTier.innerHTML = `距离终点只差 <b>${Math.ceil(TARGET - S.dist)}m</b>。闸门没等你，但高贵已经溢出。`;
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
    } else if (cause === 'timeout') S.timeLeft = 0;
    S.floaters.length = 0;
    S.boosting = false; S.boostLock = 0;
    keys.left = false; keys.right = false;
    drag.active = false; drag.id = null;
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
    if (cause === 'win') { aud('win'); spawnConfetti(105); }
    else aud('fail', cause);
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
    } else fallbackCopy(text);
  }

  /* ============================================================
   *  帧更新与性能自适应
   * ============================================================ */
  let lastTs = 0;
  function update(dt) {
    visualTime += dt;
    if (S.state !== 'paused') {
      updateTopParticles(dt);
      updateFloaters(dt);
      if (S.shake > 0) S.shake = Math.max(0, S.shake - dt * 42);
      if (S.flash > 0) S.flash = Math.max(0, S.flash - dt * 3.6);
    }
    if (S.state === 'title') {
      attractD += dt * 18;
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
  }
  function adjustQuality(rawDt) {
    if (!renderer) return;
    perf.samples.push(rawDt);
    if (perf.samples.length > 60) perf.samples.shift();
    if (perf.samples.length < 30) return;
    // 去掉最大的 4 个异常帧（首帧编译/截图/系统抖动），用其余帧评估稳态帧率
    const sorted = perf.samples.slice().sort((a, b) => a - b);
    const trim = Math.max(12, sorted.length - 4);
    let sum = 0;
    for (let i = 0; i < trim; i++) sum += sorted[i];
    const avg = sum / trim;
    perf.fps = avg > 0 ? 1 / avg : 60;
    perf.maxMs = sorted[sorted.length - 1] * 1000;
    perf.timer += rawDt;
    const active = (S.state === 'playing' || S.state === 'countdown');
    if (!active || perf.timer < 2.0 || rawDt > 0.25) return;
    if (perf.timer - perf.lastAdjust < 2.2) return;
    if (perf.fps < 48 && renderScale > 0.6) {
      const next = Math.max(0.6, Math.round((renderScale - 0.18) * 100) / 100);
      if (next < renderScale - 0.001) {
        renderScale = next;
        resizeRenderer();
      }
      perf.samples.length = 0;
      perf.lastAdjust = perf.timer;
    }
  }
  function frame(ts) {
    if (!lastTs) lastTs = ts;
    const rawDt = Math.max(0.001, (ts - lastTs) / 1000);
    lastTs = ts;
    const dt = Math.min(0.033, rawDt);
    update(dt);
    render3D(rawDt);
    renderOverlay();
    adjustQuality(rawDt);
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
    drag.active = false; drag.id = null;
    try { canvas.releasePointerCapture(e.pointerId); } catch (err) {}
  }
  canvas.addEventListener('pointerdown', onPointerDown, { passive: false });
  canvas.addEventListener('pointermove', onPointerMove, { passive: false });
  canvas.addEventListener('pointerup', onPointerEnd);
  canvas.addEventListener('pointercancel', onPointerEnd);
  canvas.addEventListener('lostpointercapture', onPointerEnd);
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  boostBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    aud('ensure');
    toggleBoost();
  }, { passive: false });
  boostBtn.addEventListener('click', (e) => {
    if (e.detail === 0) { aud('ensure'); toggleBoost(); }
  });
  startBtn.addEventListener('click', () => { aud('ensure'); startRun(); });
  againBtn.addEventListener('click', () => { aud('ensure'); startRun(); });
  restartBtn.addEventListener('click', () => { aud('ensure'); startRun(); });
  homeBtn.addEventListener('click', goHome);
  pauseHomeBtn.addEventListener('click', goHome);
  resumeBtn.addEventListener('click', () => { aud('click'); resumeGame(); });
  pauseBtn.addEventListener('click', () => { aud('click'); if (S.state === 'playing') pauseGame(); });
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
        e.preventDefault(); aud('ensure'); startRun();
      }
      return;
    }
    if (S.state === 'result') {
      if (code === 'KeyR' && !e.repeat) { e.preventDefault(); aud('ensure'); startRun(); }
      else if ((code === 'Enter' || code === 'Space') && !onButton && !e.repeat) { e.preventDefault(); aud('ensure'); startRun(); }
      else if (code === 'Escape' && !e.repeat) { e.preventDefault(); goHome(); }
      return;
    }
    if (S.state === 'paused') {
      if (code === 'KeyP' || code === 'Escape') {
        if (!e.repeat) { e.preventDefault(); aud('click'); resumeGame(); }
      } else if ((code === 'Enter' || code === 'Space') && !onButton && !e.repeat) {
        e.preventDefault(); aud('click'); resumeGame();
      } else if (code === 'KeyR' && !e.repeat) { e.preventDefault(); startRun(); }
      return;
    }
    if (S.state === 'countdown' || S.state === 'playing') {
      if (code === 'ArrowLeft' || code === 'KeyA') {
        e.preventDefault(); keys.left = true; hideHint();
      } else if (code === 'ArrowRight' || code === 'KeyD') {
        e.preventDefault(); keys.right = true; hideHint();
      } else if (code === 'Space' || code === 'ShiftLeft' || code === 'ShiftRight') {
        e.preventDefault();
        if (!e.repeat && S.state === 'playing') { aud('ensure'); toggleBoost(); }
      } else if (code === 'KeyP' || code === 'Escape') {
        if (!e.repeat) { e.preventDefault(); aud('click'); if (S.state === 'playing') pauseGame(); }
      } else if (code === 'KeyR') {
        if (!e.repeat) { e.preventDefault(); startRun(); }
      }
    }
  });
  window.addEventListener('keyup', (e) => {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') keys.left = false;
    if (e.code === 'ArrowRight' || e.code === 'KeyD') keys.right = false;
  });
  window.addEventListener('blur', () => {
    keys.left = false; keys.right = false;
    if (S.state === 'playing') pauseGame();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && S.state === 'playing') pauseGame();
  });

  let resizeRaf = 0;
  function scheduleResize() {
    if (resizeRaf) return;
    resizeRaf = requestAnimationFrame(() => { resizeRaf = 0; resize(); });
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
      if (e.kind === 'jelly') curX = e.curX !== undefined ? e.curX : clamp(e.baseX + Math.sin(S.time * e.spd + e.phase) * e.amp, 38, W - 38);
      out.push({
        id: e.id, kind: e.kind, x: e.x, y, r: e.r, cr: e.cr || 0, wcr: e.wcr || 0,
        worldD: e.worldD, curX, wz: -(e.worldD - S.dist) * ZUNIT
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
      fps: Math.round(perf.fps * 10) / 10,
      renderScale: Math.round(renderScale * 100) / 100,
      renderer: 'three',
      gpu: gpuName,
      boatR: BOAT_R,
      rockR: ROCK_R_BASE,
      jellyR: JELLY_R,
      orbR: ORB_R,
      nearGap: NEAR_GAP,
      zUnit: ZUNIT,
      riverHalf: RIVER_HALF,
      sceneReady: !!(staticReady && assetsReady),
      assetsError: assetsError || null,
      result: S.result ? {
        cause: S.result.cause, win: S.result.win, title: S.result.title, emoji: S.result.emoji,
        grade: S.result.grade, value: S.result.value, distance: S.result.distance,
        timeLeft: S.result.timeLeft, elapsed: S.result.elapsed, achCount: S.result.achCount,
        unlocked: S.result.unlocked.slice()
      } : null,
      entities: entitiesSnapshot()
    };
  }
  function debugPerf() {
    return {
      fps: Math.round(perf.fps * 10) / 10,
      maxFrameMs: Math.round(perf.maxMs * 10) / 10,
      renderScale,
      calls: perf.calls,
      triangles: perf.tris,
      geometries: renderer ? renderer.info.memory.geometries : 0,
      textures: renderer ? renderer.info.memory.textures : 0,
      state: S.state,
      gpu: gpuName,
      sceneReady: !!(staticReady && assetsReady)
    };
  }
  if (DEBUG) {
    window.__NR = {
      snapshot: debugSnapshot,
      entities: entitiesSnapshot,
      perf: debugPerf,
      start() {
        if (S.state === 'title' || S.state === 'result' || S.state === 'paused') {
          aud('ensure'); startRun(); return true;
        }
        return false;
      },
      setTarget(x) {
        drag.active = false;
        drag.target = clamp(Number(x) || 0, 30, W - 30);
      },
      boost() { toggleBoost(); },
      restart() {
        aud('ensure');
        startRun();
        return true;
      },
      clearEntities() {
        S.entities.length = 0;
        clearSceneEntities();
        return true;
      },
      demoEntity(kind, ahead, xNorm) {
        if (S.state !== 'playing' && S.state !== 'countdown') return false;
        const d = S.dist + Math.max(2, Number(ahead) || 12);
        const x = clamp((Number(xNorm) || 0.5) * W, 50, W - 50);
        if (kind === 'rock') addRock(x, d, 1);
        else if (kind === 'jelly') addJelly(x, d, 0, 1, 0);
        else if (kind === 'vortex') addVortex(x, d);
        else if (kind === 'orb') addOrb(x, d);
        else return false;
        return true;
      },
      warp(m) {
        if (S.state !== 'playing') return false;
        S.dist = clamp(Number(m) || 0, 0, TARGET - 1);
        S.entities.length = 0;
        clearSceneEntities();
        FX.list.length = 0;
        S.lastPattern = '';
        S.cursorD = S.dist + 62;
        spawnUntil();
        return true;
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
  initThree();
  resize();
  updateCamera(0.016);
  syncChrome();
  updateHud(true);
  updateMuteUI();
  updateBestLine();
  measureCoverGap();
  requestAnimationFrame(() => measureCoverGap());
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => { if (S.state === 'title') measureCoverGap(); }).catch(() => {});
  }
  requestAnimationFrame(frame);
})();
