/* ============================================================================
 * 霓虹疯流 · V2 场景渲染（霓虹重彩 · 幻境激流）
 * 自包含 IIFE，无外部依赖，不绘制角色/障碍/拾取物/HUD/文字。
 *
 * 对外 API：
 *   window.NRSceneV2 = { draw(ctx, env, assets), riverAt(y, env) };
 *
 * env = { W, H, playerY, pxPerM, viewAhead, t, dist, state, boosting }
 * assets = { vista: HTMLImageElement|null }  // 可缺省/可为 null
 *
 * ── riverAt(y, env) 公式与常量 ───────────────────────────────────────────────
 * 设：
 *   hy = H * HORIZON_RATIO          （HORIZON_RATIO = 0.31，地平线）
 *   py = env.playerY ?? H * 0.70    （PLAYER_Y_RATIO = 0.70）
 *   HALF_HORIZON = 0.10             （地平线处河道半宽 = 0.10W）
 *   HALF_PLAYER  = 0.56             （playerY 及以下河道半宽 = 0.56W ≥ 0.5W）
 *   K_HORIZON    = 0.20             （地平线处 x 压缩系数）
 *   K_PLAYER     = 1.00             （playerY 及以下压缩系数）
 *   CX_BEND      = 0.04             （地平线到 playerY 之间河道中轴的轻微 S 弯幅度）
 *
 * 1) y >= py：
 *      cx = W/2, half = W * 0.56, k = 1
 *    （保证在 playerY 处 sx = cx + (e.x - W/2)*k = e.x，碰撞与原坐标一致）
 * 2) hy < y < py：
 *      u = (py - y) / (py - hy)
 *      e = u*u*(3 - 2*u)                       // smoothstep，端点导数为 0
 *      cx   = W/2 + sin(u*pi)^2 * W * CX_BEND  // 两端平滑回中，中点略弯
 *      half = W * (HALF_PLAYER + (HALF_HORIZON - HALF_PLAYER) * e)
 *      k    = K_PLAYER + (K_HORIZON - K_PLAYER) * e
 * 3) y <= hy：返回地平线常量 { cx: W/2, half: W*0.10, k: 0.20 }
 * 三段在 y=hy 与 y=py 处均连续（C1 平滑），无跳变。
 * ========================================================================== */
(function (global) {
  'use strict';

  var TAU = Math.PI * 2;
  var HORIZON_RATIO = 0.31;
  var PLAYER_Y_RATIO = 0.70;
  var HALF_HORIZON = 0.10;
  var HALF_PLAYER = 0.56;
  var K_HORIZON = 0.20;
  var K_PLAYER = 1.0;
  var CX_BEND = 0.04;

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function mod(a, b) { return ((a % b) + b) % b; }

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function riverAt(y, env) {
    var W = env && Number.isFinite(+env.W) ? +env.W : 390;
    var H = env && Number.isFinite(+env.H) ? +env.H : 844;
    var py = env && Number.isFinite(+env.playerY) ? clamp(+env.playerY, 1, H) : H * PLAYER_Y_RATIO;
    var hy = H * HORIZON_RATIO;
    if (y >= py) {
      return { cx: W * 0.5, half: W * HALF_PLAYER, k: K_PLAYER };
    }
    if (y <= hy || py <= hy) {
      return { cx: W * 0.5, half: W * HALF_HORIZON, k: K_HORIZON };
    }
    var u = clamp((py - y) / (py - hy), 0, 1);
    var e = u * u * (3 - 2 * u);
    var bend = Math.sin(u * Math.PI);
    return {
      cx: W * 0.5 + bend * bend * W * CX_BEND,
      half: W * (HALF_PLAYER + (HALF_HORIZON - HALF_PLAYER) * e),
      k: K_PLAYER + (K_HORIZON - K_PLAYER) * e,
    };
  }

  /* ============================================================
   *  离屏缓存与精灵
   * ========================================================== */
  var cache = {
    key: '',
    W: 0, H: 0, q: 1, py: 0, hy: 0,
    sprites: null,
    sky: null, water: null, canyon: null, vistaOverlay: null, backdrop: null,
    samples: null, ribbons: null, ribbonIdx: null, motes: null,
  };

  function newLayer(W, H, q) {
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(W * q));
    c.height = Math.max(1, Math.ceil(H * q));
    var x = c.getContext('2d');
    x.scale(q, q);
    return { canvas: c, ctx: x };
  }

  function makeGlowSprite(r, g, b, core) {
    var size = 128;
    var c = document.createElement('canvas');
    c.width = size; c.height = size;
    var x = c.getContext('2d');
    var grd = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    var cr = core ? 255 : Math.min(255, r + 70);
    var cg = core ? 255 : Math.min(255, g + 70);
    var cb = core ? 255 : Math.min(255, b + 70);
    grd.addColorStop(0, 'rgba(' + cr + ',' + cg + ',' + cb + ',0.95)');
    grd.addColorStop(0.2, 'rgba(' + r + ',' + g + ',' + b + ',0.55)');
    grd.addColorStop(0.52, 'rgba(' + r + ',' + g + ',' + b + ',0.16)');
    grd.addColorStop(1, 'rgba(' + r + ',' + g + ',' + b + ',0)');
    x.fillStyle = grd;
    x.fillRect(0, 0, size, size);
    return c;
  }

  function makeFogSprite() {
    var w = 128, h = 64;
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    var x = c.getContext('2d');
    var grd = x.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    grd.addColorStop(0, 'rgba(215,245,255,0.55)');
    grd.addColorStop(0.4, 'rgba(190,230,255,0.22)');
    grd.addColorStop(1, 'rgba(190,220,255,0)');
    x.save();
    x.translate(w / 2, h / 2);
    x.scale(1, h / w);
    x.translate(-w / 2, -h / 2);
    x.fillStyle = grd;
    x.fillRect(0, 0, w, h);
    x.restore();
    return c;
  }

  function buildSprites() {
    return {
      cyan: makeGlowSprite(20, 229, 255, false),
      pink: makeGlowSprite(255, 45, 155, false),
      violet: makeGlowSprite(130, 70, 255, false),
      gold: makeGlowSprite(255, 210, 90, false),
      white: makeGlowSprite(255, 255, 255, true),
      lime: makeGlowSprite(184, 255, 26, false),
      blue: makeGlowSprite(30, 110, 255, false),
      fog: makeFogSprite(),
    };
  }

  function drawGlow(ctx, sprite, x, y, rx, ry, alpha) {
    if (!sprite || alpha <= 0.001) return;
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.drawImage(sprite, x - rx, y - ry, rx * 2, ry * 2);
  }

  function paintRing(ctx, cx, cy, R, thick, r, g, b, alpha, squash) {
    var outer = R + thick;
    var inner = Math.max(0.01, R - thick);
    var grd = ctx.createRadialGradient(0, 0, inner, 0, 0, outer);
    grd.addColorStop(0, 'rgba(' + r + ',' + g + ',' + b + ',0)');
    grd.addColorStop(0.5, 'rgba(' + r + ',' + g + ',' + b + ',' + alpha + ')');
    grd.addColorStop(1, 'rgba(' + r + ',' + g + ',' + b + ',0)');
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, squash);
    ctx.fillStyle = grd;
    ctx.beginPath();
    ctx.arc(0, 0, outer, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  /* ============================================================
   *  静态层：程序化天空 / 远景（无 vista 兜底）
   * ========================================================== */
  function paintSky(ctx, W, H, hy) {
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#040018');
    g.addColorStop(0.13, '#0b032b');
    g.addColorStop(0.23, '#1b074d');
    g.addColorStop(0.295, '#3d0e73');
    g.addColorStop(0.335, '#5a1685');
    g.addColorStop(0.38, '#1d083f');
    g.addColorStop(0.70, '#0b0628');
    g.addColorStop(1, '#050218');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // 极光色带
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    var auroraCols = [
      [255, 45, 155, 0.11],
      [20, 229, 255, 0.10],
      [138, 80, 255, 0.12],
    ];
    for (var a = 0; a < 3; a++) {
      var col = auroraCols[a];
      var baseY = hy * (0.36 + a * 0.16);
      ctx.beginPath();
      for (var x = -20; x <= W + 20; x += W / 10) {
        var y = baseY + Math.sin(x * 0.012 + a * 1.9) * H * 0.035 + Math.cos(x * 0.021 - a) * H * 0.015;
        if (x === -20) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      for (var x2 = W + 20; x2 >= -20; x2 -= W / 10) {
        var y2 = baseY + H * (0.085 + a * 0.012) + Math.sin(x2 * 0.01 + a * 2.3) * H * 0.03;
        ctx.lineTo(x2, y2);
      }
      ctx.closePath();
      ctx.fillStyle = 'rgba(' + col[0] + ',' + col[1] + ',' + col[2] + ',' + col[3] + ')';
      ctx.fill();
    }
    ctx.restore();

    // 星点与十字星
    var rng = mulberry32(20261224);
    ctx.save();
    for (var i = 0; i < 95; i++) {
      var sx = rng() * W;
      var sy = rng() * hy * 1.05;
      var sr = 0.5 + rng() * 1.6;
      var sa = 0.25 + rng() * 0.6;
      var tint = i % 7;
      var sc = tint === 0 ? '255,230,150' : tint === 1 ? '255,150,220' : tint === 2 ? '140,245,255' : '255,250,240';
      ctx.fillStyle = 'rgba(' + sc + ',' + sa.toFixed(3) + ')';
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, TAU);
      ctx.fill();
      if (i % 13 === 0) {
        ctx.strokeStyle = 'rgba(' + sc + ',' + (sa * 0.75).toFixed(3) + ')';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(sx - sr * 3.2, sy); ctx.lineTo(sx + sr * 3.2, sy);
        ctx.moveTo(sx, sy - sr * 3.2); ctx.lineTo(sx, sy + sr * 3.2);
        ctx.stroke();
      }
    }
    ctx.restore();

    // 远处瀑布光柱（从画面顶部垂到地平线）
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    var cxm = W * 0.5;
    var pillar = ctx.createLinearGradient(0, 0, 0, hy);
    pillar.addColorStop(0, 'rgba(190,130,255,0)');
    pillar.addColorStop(0.35, 'rgba(220,160,255,0.03)');
    pillar.addColorStop(0.72, 'rgba(160,235,255,0.06)');
    pillar.addColorStop(1, 'rgba(255,230,250,0.12)');
    ctx.fillStyle = pillar;
    ctx.beginPath();
    ctx.moveTo(cxm - W * 0.05, 0);
    ctx.lineTo(cxm + W * 0.05, 0);
    ctx.lineTo(cxm + W * 0.145, hy + H * 0.015);
    ctx.lineTo(cxm - W * 0.145, hy + H * 0.015);
    ctx.closePath();
    ctx.fill();
    for (var b = 0; b < 7; b++) {
      var bx = cxm + Math.sin(b * 2.1) * W * 0.085;
      var bw = W * (0.0035 + (b % 3) * 0.0022);
      var bg = ctx.createLinearGradient(0, H * 0.06, 0, hy);
      bg.addColorStop(0, 'rgba(255,255,255,0)');
      bg.addColorStop(0.72, 'rgba(210,245,255,' + (0.03 + (b % 3) * 0.015) + ')');
      bg.addColorStop(1, 'rgba(255,255,255,0.115)');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.moveTo(bx - bw, H * 0.05);
      ctx.lineTo(bx + bw, H * 0.05);
      ctx.lineTo(bx + bw * 2.0 + Math.sin(b) * W * 0.02, hy);
      ctx.lineTo(bx - bw * 2.0 + Math.sin(b) * W * 0.02, hy);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // 强光环：粉 / 金 / 青 / 白多层同心椭圆环
    var cx = W * 0.5;
    var cy = hy - H * 0.006;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    paintRing(ctx, cx, cy, W * 0.46, W * 0.075, 255, 45, 165, 0.36, 0.67);
    paintRing(ctx, cx, cy, W * 0.34, W * 0.050, 255, 190, 70, 0.42, 0.67);
    paintRing(ctx, cx, cy, W * 0.235, W * 0.036, 60, 235, 255, 0.48, 0.67);
    paintRing(ctx, cx, cy, W * 0.135, W * 0.024, 255, 250, 240, 0.58, 0.67);
    // 中心光核
    var core = ctx.createRadialGradient(cx, cy, 0, cx, cy, W * 0.30);
    core.addColorStop(0, 'rgba(255,255,255,0.74)');
    core.addColorStop(0.14, 'rgba(255,238,252,0.52)');
    core.addColorStop(0.36, 'rgba(255,125,222,0.26)');
    core.addColorStop(0.68, 'rgba(120,90,255,0.11)');
    core.addColorStop(1, 'rgba(40,20,120,0)');
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, 0.68);
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(0, 0, W * 0.30, 0, TAU);
    ctx.fill();
    ctx.restore();
    ctx.restore();

    // 远处峡谷剪影（含霓虹山脊线）
    ctx.save();
    for (var side = 0; side < 2; side++) {
      var dir = side === 0 ? -1 : 1;
      ctx.beginPath();
      ctx.moveTo(dir < 0 ? 0 : W, hy + H * 0.02);
      var steps = 12;
      for (var k = 0; k <= steps; k++) {
        var t = k / steps;
        var x = dir < 0 ? t * W * 0.44 : W - t * W * 0.44;
        var ridgeY = hy - H * (0.015 + 0.055 * Math.sin(t * 2.6 + side) * (1 - t) + 0.025 * Math.sin(t * 7.3 + side * 2));
        ctx.lineTo(x, ridgeY);
      }
      ctx.lineTo(dir < 0 ? W * 0.44 : W * 0.56, hy + H * 0.025);
      ctx.closePath();
      var rg = ctx.createLinearGradient(0, hy - H * 0.08, 0, hy + H * 0.03);
      rg.addColorStop(0, 'rgba(42,10,92,0.92)');
      rg.addColorStop(1, 'rgba(16,4,48,0.96)');
      ctx.fillStyle = rg;
      ctx.fill();
      ctx.strokeStyle = side === 0 ? 'rgba(255,70,185,0.42)' : 'rgba(40,220,255,0.38)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
    ctx.restore();

    // 地平线雾带（暖粉 + 青白）
    var mist = ctx.createLinearGradient(0, hy - H * 0.075, 0, hy + H * 0.09);
    mist.addColorStop(0, 'rgba(255,120,220,0)');
    mist.addColorStop(0.35, 'rgba(255,150,225,0.20)');
    mist.addColorStop(0.6, 'rgba(190,240,255,0.26)');
    mist.addColorStop(1, 'rgba(80,180,255,0)');
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = mist;
    ctx.fillRect(0, hy - H * 0.075, W, H * 0.165);
    ctx.restore();
  }

  /* ============================================================
   *  静态层：河道基础渐变
   * ========================================================== */
  function paintWaterBase(ctx, W, H, hy) {
    var g = ctx.createLinearGradient(0, hy, 0, H);
    g.addColorStop(0, '#7ff0ff');
    g.addColorStop(0.05, '#32d9ff');
    g.addColorStop(0.15, '#14b2ff');
    g.addColorStop(0.30, '#0c66ee');
    g.addColorStop(0.46, '#0a36b0');
    g.addColorStop(0.62, '#081b7c');
    g.addColorStop(0.78, '#061052');
    g.addColorStop(0.91, '#040a36');
    g.addColorStop(1, '#020622');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // 河心纵深光晕
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    var cg = ctx.createRadialGradient(W * 0.5, hy + (H - hy) * 0.20, 0, W * 0.5, hy + (H - hy) * 0.20, W * 0.72);
    cg.addColorStop(0, 'rgba(160,250,255,0.34)');
    cg.addColorStop(0.35, 'rgba(40,170,255,0.20)');
    cg.addColorStop(0.7, 'rgba(100,60,255,0.10)');
    cg.addColorStop(1, 'rgba(10,10,90,0)');
    ctx.fillStyle = cg;
    ctx.fillRect(0, hy, W, H - hy);
    // 下半部紫/粉/金反光斑
    var lg = ctx.createRadialGradient(W * 0.16, H * 0.78, 0, W * 0.16, H * 0.78, W * 0.52);
    lg.addColorStop(0, 'rgba(255,45,155,0.22)');
    lg.addColorStop(1, 'rgba(255,45,155,0)');
    ctx.fillStyle = lg;
    ctx.fillRect(0, hy, W, H - hy);
    var vg = ctx.createRadialGradient(W * 0.86, H * 0.66, 0, W * 0.86, H * 0.66, W * 0.55);
    vg.addColorStop(0, 'rgba(138,80,255,0.24)');
    vg.addColorStop(1, 'rgba(138,80,255,0)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, hy, W, H - hy);
    ctx.restore();

    // 两侧压暗，增加河道槽形层次
    var sideG = ctx.createLinearGradient(0, 0, W, 0);
    sideG.addColorStop(0, 'rgba(2,5,32,0.62)');
    sideG.addColorStop(0.16, 'rgba(2,5,32,0.22)');
    sideG.addColorStop(0.5, 'rgba(2,5,32,0)');
    sideG.addColorStop(0.84, 'rgba(2,5,32,0.22)');
    sideG.addColorStop(1, 'rgba(2,5,32,0.62)');
    ctx.fillStyle = sideG;
    ctx.fillRect(0, hy, W, H - hy);

    // 静态细水纹（极淡，动态层会叠加流动光带）
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    var rng = mulberry32(5517);
    for (var i = 0; i < 46; i++) {
      var y0 = hy + rng() * (H - hy);
      var x0 = W * (0.08 + rng() * 0.84);
      var len = W * (0.08 + rng() * 0.2);
      var amp = 3 + rng() * 8;
      var col = i % 4 === 0 ? '255,230,160' : i % 3 === 0 ? '200,250,255' : '80,225,255';
      ctx.strokeStyle = 'rgba(' + col + ',' + (0.035 + rng() * 0.055).toFixed(3) + ')';
      ctx.lineWidth = 1 + rng() * 2;
      ctx.beginPath();
      ctx.moveTo(x0 - len, y0);
      ctx.bezierCurveTo(x0 - len * 0.3, y0 - amp, x0 + len * 0.3, y0 + amp, x0 + len, y0 + amp * 0.2);
      ctx.stroke();
    }
    ctx.restore();
  }

  /* ============================================================
   *  静态层：峡谷岩壁 + 彩虹矿层 + 水晶
   * ========================================================== */
  function wallInnerX(y, side, W, H, py, hy) {
    if (y >= hy) {
      var r = riverAt(y, { W: W, H: H, playerY: py });
      return side < 0 ? r.cx - r.half : r.cx + r.half;
    }
    var t = clamp(y / hy, 0, 1);
    var openHalf = W * (HALF_HORIZON + (0.34 - HALF_HORIZON) * Math.pow(1 - t, 1.35));
    var wob = (1 - t) * (W * 0.012 * Math.sin(y * 0.045 + (side < 0 ? 0 : 2.1)) + W * 0.007 * Math.sin(y * 0.11 + (side < 0 ? 1.3 : 4.2)));
    return side < 0 ? W * 0.5 - openHalf - Math.abs(wob) * 0.5 : W * 0.5 + openHalf + Math.abs(wob) * 0.5;
  }

  function traceWall(ctx, side, W, H, py, hy) {
    var edgeX = side < 0 ? -12 : W + 12;
    ctx.beginPath();
    ctx.moveTo(edgeX, -12);
    for (var y = -12; y <= H + 24; y += 12) {
      ctx.lineTo(wallInnerX(y, side, W, H, py, hy), y);
    }
    ctx.lineTo(edgeX, H + 24);
    ctx.closePath();
  }

  function drawShard(ctx, ox, oy, len, wid, angle, colA, colB) {
    ctx.save();
    ctx.translate(ox, oy);
    ctx.rotate(angle);
    var grd = ctx.createLinearGradient(0, 0, len, 0);
    grd.addColorStop(0, colA);
    grd.addColorStop(0.66, colB);
    grd.addColorStop(1, 'rgba(255,255,255,0.94)');
    ctx.beginPath();
    ctx.moveTo(0, -wid * 0.42);
    ctx.lineTo(len * 0.42, -wid * 0.56);
    ctx.lineTo(len, 0);
    ctx.lineTo(len * 0.42, wid * 0.56);
    ctx.lineTo(0, wid * 0.42);
    ctx.closePath();
    ctx.fillStyle = grd;
    ctx.fill();
    ctx.strokeStyle = 'rgba(205,248,255,0.72)';
    ctx.lineWidth = Math.max(0.9, wid * 0.09);
    ctx.stroke();
    // 内切亮面
    ctx.beginPath();
    ctx.moveTo(len * 0.12, -wid * 0.2);
    ctx.lineTo(len * 0.78, 0);
    ctx.lineTo(len * 0.12, wid * 0.2);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,255,255,0.20)';
    ctx.fill();
    ctx.restore();
  }

  function paintCanyon(ctx, W, H, py, hy, sprites) {
    var s = W / 390;
    var rng = mulberry32(99231);

    // ---- 岩壁主体 ----
    for (var sideIdx = 0; sideIdx < 2; sideIdx++) {
      var side = sideIdx === 0 ? -1 : 1;
      ctx.save();
      traceWall(ctx, side, W, H, py, hy);
      ctx.clip();

      // 壁面底色：外暗内亮
      var bg = ctx.createLinearGradient(side < 0 ? 0 : W, 0, side < 0 ? W * 0.48 : W * 0.52, 0);
      bg.addColorStop(0, '#080220');
      bg.addColorStop(0.45, '#180640');
      bg.addColorStop(0.8, '#2d0b61');
      bg.addColorStop(1, '#4a127f');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // 垂直氛围：顶部压暗 + 地平线粉紫辉光
      var vg = ctx.createLinearGradient(0, 0, 0, H);
      vg.addColorStop(0, 'rgba(3,1,16,0.55)');
      vg.addColorStop(0.24, 'rgba(20,4,60,0.15)');
      vg.addColorStop(0.34, 'rgba(255,70,200,0.20)');
      vg.addColorStop(0.5, 'rgba(30,20,110,0.10)');
      vg.addColorStop(0.75, 'rgba(4,2,24,0.30)');
      vg.addColorStop(1, 'rgba(3,1,18,0.55)');
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, W, H);

      // 斜向岩层色面（顺着峡谷透视的窄长矿脉切片，避免大块平板感）
      var slabCols = [
        'rgba(82,24,156,0.24)', 'rgba(150,24,150,0.18)', 'rgba(30,12,92,0.30)',
        'rgba(210,40,140,0.13)', 'rgba(72,38,190,0.20)', 'rgba(20,80,180,0.12)',
      ];
      for (var i = 0; i < 26; i++) {
        var py0 = rng() * H;
        var ph = (0.028 + rng() * 0.055) * H;
        var px0 = (side < 0 ? 0.02 + rng() * 0.34 : W * 0.64 + rng() * 0.34) * W / W;
        px0 = side < 0 ? rng() * W * 0.38 : W - rng() * W * 0.38;
        var pw = W * (0.07 + rng() * 0.17);
        var slope = (side < 0 ? 1 : -1) * (H * (0.04 + rng() * 0.07));
        ctx.beginPath();
        ctx.moveTo(px0, py0);
        ctx.lineTo(px0 + pw * (side < 0 ? 1 : -1), py0 + slope);
        ctx.lineTo(px0 + pw * (side < 0 ? 1 : -1), py0 + slope + ph);
        ctx.lineTo(px0, py0 + ph);
        ctx.closePath();
        ctx.fillStyle = slabCols[i % slabCols.length];
        ctx.fill();
        // 矿脉细亮边
        if (i % 4 === 0) {
          ctx.strokeStyle = 'rgba(255,120,205,0.20)';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(px0, py0);
          ctx.lineTo(px0 + pw * (side < 0 ? 1 : -1), py0 + slope);
          ctx.stroke();
        }
      }

      // 岩壁裂隙（青色/粉色细光）
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (var cr = 0; cr < 12; cr++) {
        var cy0 = rng() * H * 0.9;
        var cx0 = side < 0 ? rng() * W * 0.28 : W - rng() * W * 0.28;
        ctx.strokeStyle = cr % 2 === 0 ? 'rgba(60,225,255,0.30)' : 'rgba(255,80,190,0.28)';
        ctx.lineWidth = 1 + rng() * 1.4;
        ctx.beginPath();
        var lx = cx0, ly = cy0;
        ctx.moveTo(lx, ly);
        for (var seg = 0; seg < 4; seg++) {
          lx += (side < 0 ? 1 : -1) * (8 + rng() * 20) * s;
          ly += (rng() * 2 - 1) * 16 * s;
          ctx.lineTo(lx, ly);
        }
        ctx.stroke();
      }
      ctx.restore();

      // 彩虹矿层：沿岩壁内缘向外叠层
      var layers = [
        { d: 5, w: 4.6, col: '255,45,155', a: 0.92 },
        { d: 13, w: 3.8, col: '255,122,26', a: 0.80 },
        { d: 21, w: 3.6, col: '255,230,0', a: 0.74 },
        { d: 30, w: 3.4, col: '184,255,26', a: 0.66 },
        { d: 40, w: 3.2, col: '20,229,255', a: 0.70 },
        { d: 51, w: 3.0, col: '138,80,255', a: 0.68 },
        { d: 65, w: 2.2, col: '255,170,235', a: 0.42 },
      ];
      for (var lyIdx = layers.length - 1; lyIdx >= 0; lyIdx--) {
        var L = layers[lyIdx];
        var dBase = L.d * s;
        // 深色描边
        ctx.beginPath();
        for (var y = -12; y <= H + 24; y += 18) {
          var bx = wallInnerX(y, side, W, H, py, hy);
          var dWob = dBase + Math.sin(y * 0.032 + lyIdx * 1.4 + (side < 0 ? 0 : 1.9)) * 1.8 * s;
          var x = bx + side * dWob;
          if (y === -12) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = 'rgba(8,2,24,0.72)';
        ctx.lineWidth = L.w * s + 3.2;
        ctx.lineJoin = 'round';
        ctx.stroke();
        // 彩色矿层
        ctx.strokeStyle = 'rgba(' + L.col + ',' + L.a + ')';
        ctx.lineWidth = L.w * s;
        ctx.stroke();
      }

      // 岩壁内部亮面切块（增加体积感）
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (var f = 0; f < 16; f++) {
        var fy = hy * 0.15 + rng() * (H * 0.55);
        var fw = (12 + rng() * 28) * s;
        var fh = (16 + rng() * 46) * s;
        var fx = wallInnerX(fy, side, W, H, py, hy) + side * (14 + rng() * 54) * s;
        ctx.beginPath();
        ctx.moveTo(fx, fy - fh * 0.5);
        ctx.lineTo(fx + side * fw, fy - fh * 0.15);
        ctx.lineTo(fx + side * fw * 0.62, fy + fh * 0.55);
        ctx.lineTo(fx - side * fw * 0.2, fy + fh * 0.3);
        ctx.closePath();
        ctx.fillStyle = f % 3 === 0 ? 'rgba(255,90,190,0.10)' : f % 3 === 1 ? 'rgba(80,220,255,0.09)' : 'rgba(255,220,120,0.07)';
        ctx.fill();
      }
      ctx.restore();

      ctx.restore(); // end wall clip

      // 岩壁内缘暗描边（水下部分被河水/浪边覆盖）
      ctx.save();
      ctx.beginPath();
      var started = false;
      for (var sy = hy - 2; sy <= H + 20; sy += 14) {
        var r = riverAt(sy, { W: W, H: H, playerY: py });
        var ex = side < 0 ? r.cx - r.half : r.cx + r.half;
        if (!started) { ctx.moveTo(ex, sy); started = true; } else ctx.lineTo(ex, sy);
      }
      ctx.strokeStyle = 'rgba(6,2,22,0.75)';
      ctx.lineWidth = 5.5 * s;
      ctx.stroke();
      ctx.restore();
    }

    // ---- 岩壁水晶簇（可探出内缘） ----
    var clusterFracs = [
      [0.145, 1.0], [0.235, 0.9], [0.335, 1.1], [0.415, 0.95],
      [0.485, 0.78], [0.555, 0.62],
    ];
    for (var ci = 0; ci < clusterFracs.length; ci++) {
      for (var sIdx = 0; sIdx < 2; sIdx++) {
        var sd = sIdx === 0 ? -1 : 1;
        var frac = clusterFracs[ci][0] + (sd > 0 ? 0.012 : 0);
        var yc = H * frac;
        var scaleC = clusterFracs[ci][1] * s;
        var bx = wallInnerX(yc, sd, W, H, py, hy) + sd * 12 * scaleC;
        var shardCols = [
          ['#150a44', '#5b2be0'],
          ['#160840', '#a2239e'],
          ['#0b1e4e', '#12b9e8'],
          ['#1a0a3e', '#ff3d9e'],
        ];
        var cc = shardCols[(ci + sIdx * 2) % shardCols.length];
        ctx.save();
        ctx.translate(bx, yc);
        ctx.scale(-sd, 1); // 局部 +x 永远指向河道（向内）
        var shards = [
          { len: 34, wid: 11, ang: -0.72 },
          { len: 22, wid: 8, ang: -0.35 },
          { len: 18, wid: 7, ang: -1.08 },
          { len: 12, wid: 5, ang: 0.12 },
        ];
        for (var sh = 0; sh < shards.length; sh++) {
          var S = shards[sh];
          var l = S.len * scaleC * (0.86 + ((ci * 7 + sh * 3 + sIdx) % 5) * 0.055);
          drawShard(ctx, -6 * scaleC, (sh - 1.2) * 4 * scaleC, l, S.wid * scaleC, S.ang, cc[0], cc[1]);
        }
        // 晶体辉光
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        drawGlow(ctx, (ci + sIdx) % 2 === 0 ? sprites.cyan : sprites.pink, 4 * scaleC, -6 * scaleC, 42 * scaleC, 42 * scaleC, 0.42);
        ctx.restore();
        ctx.restore();
      }
    }

    // ---- 崖顶悬挂的霓虹水母藤（探入天空开口） ----
    ctx.save();
    var vineCols = [
      ['255,45,155', '255,170,230'],
      ['20,229,255', '200,252,255'],
      ['255,200,70', '255,245,200'],
    ];
    for (var vSide = 0; vSide < 2; vSide++) {
      var vs = vSide === 0 ? -1 : 1;
      for (var v = 0; v < 4; v++) {
        var vy = hy * (0.35 + v * 0.17) + (vSide ? 0.015 * H : 0);
        var vx = wallInnerX(vy, vs, W, H, py, hy);
        var inward = -vs;
        var vc = vineCols[(v + vSide) % vineCols.length];
        var len = (20 + (v % 3) * 13) * s;
        var sway = (8 + (v % 2) * 6) * s;
        ctx.beginPath();
        ctx.moveTo(vx, vy);
        ctx.bezierCurveTo(vx + inward * sway * 0.2, vy + len * 0.35, vx + inward * sway * 1.1, vy + len * 0.6, vx + inward * sway, vy + len);
        ctx.strokeStyle = 'rgba(' + vc[0] + ',0.55)';
        ctx.lineWidth = 2.4 * s;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(' + vc[1] + ',0.88)';
        ctx.lineWidth = 1 * s;
        ctx.stroke();
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        drawGlow(ctx, (v + vSide) % 2 === 0 ? sprites.pink : sprites.cyan, vx + inward * sway, vy + len, 11 * s, 11 * s, 0.72);
        drawGlow(ctx, sprites.white, vx + inward * sway, vy + len, 4 * s, 4 * s, 0.9);
        ctx.restore();
      }
    }
    ctx.restore();
  }

  /* ============================================================
   *  静态层：暗角 / vista 压暗叠层
   * ========================================================== */
  function paintVignette(ctx, W, H) {
    // 顶部暗角
    var tg = ctx.createLinearGradient(0, 0, 0, H * 0.2);
    tg.addColorStop(0, 'rgba(4,1,18,0.50)');
    tg.addColorStop(1, 'rgba(4,1,18,0)');
    ctx.fillStyle = tg;
    ctx.fillRect(0, 0, W, H * 0.2);
    // 底部暗角
    var bg = ctx.createLinearGradient(0, H * 0.72, 0, H);
    bg.addColorStop(0, 'rgba(3,1,16,0)');
    bg.addColorStop(1, 'rgba(3,1,16,0.34)');
    ctx.fillStyle = bg;
    ctx.fillRect(0, H * 0.72, W, H * 0.28);
    // 四角径向暗角
    var rg = ctx.createRadialGradient(W * 0.5, H * 0.45, W * 0.25, W * 0.5, H * 0.45, W * 0.86);
    rg.addColorStop(0, 'rgba(3,1,16,0)');
    rg.addColorStop(0.7, 'rgba(3,1,16,0)');
    rg.addColorStop(1, 'rgba(3,1,16,0.52)');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, W, H);
  }

  function paintVistaOverlay(ctx, W, H) {
    // 顶部轻微染色 + 底部压暗
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, 'rgba(8,2,32,0.26)');
    g.addColorStop(0.18, 'rgba(8,2,32,0)');
    g.addColorStop(0.56, 'rgba(8,2,30,0)');
    g.addColorStop(0.80, 'rgba(8,2,30,0.52)');
    g.addColorStop(1, 'rgba(3,1,16,0.92)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    // 两侧轻微压暗
    var sg = ctx.createLinearGradient(0, 0, W, 0);
    sg.addColorStop(0, 'rgba(4,1,22,0.36)');
    sg.addColorStop(0.18, 'rgba(4,1,22,0)');
    sg.addColorStop(0.82, 'rgba(4,1,22,0)');
    sg.addColorStop(1, 'rgba(4,1,22,0.36)');
    ctx.fillStyle = sg;
    ctx.fillRect(0, 0, W, H);
  }

  /* ============================================================
   *  静态层：数据（samples / ribbons / motes）与缓存构建
   * ========================================================== */
  function buildRibbons() {
    var rng = mulberry32(31415926);
    var specs = [
      // 深层暗流（先画，source-over）
      { lane: -0.60, w: 0.26, rgb: '5,9,64', alpha: 0.36, add: false, freq: 0.011, amp: 0.07, speed: 0.75, flowK: 0.0022 },
      { lane: 0.56, w: 0.25, rgb: '4,36,104', alpha: 0.30, add: false, freq: 0.012, amp: 0.08, speed: 0.68, flowK: 0.0020 },
      { lane: 0.02, w: 0.30, rgb: '6,22,88', alpha: 0.22, add: false, freq: 0.009, amp: 0.06, speed: 0.80, flowK: 0.0024 },
      // 电光青
      { lane: -0.58, w: 0.125, rgb: '45,228,255', alpha: 0.32, add: true, freq: 0.013, amp: 0.10, speed: 0.95, flowK: 0.0028 },
      { lane: -0.18, w: 0.09, rgb: '120,246,255', alpha: 0.22, add: true, freq: 0.016, amp: 0.12, speed: 1.10, flowK: 0.0032 },
      { lane: 0.30, w: 0.11, rgb: '40,220,255', alpha: 0.26, add: true, freq: 0.014, amp: 0.09, speed: 0.88, flowK: 0.0026 },
      // 电光蓝 / 紫
      { lane: 0.62, w: 0.13, rgb: '30,120,255', alpha: 0.28, add: true, freq: 0.012, amp: 0.08, speed: 0.72, flowK: 0.0023 },
      { lane: -0.36, w: 0.10, rgb: '96,96,255', alpha: 0.24, add: true, freq: 0.015, amp: 0.11, speed: 1.02, flowK: 0.0030 },
      { lane: 0.10, w: 0.085, rgb: '150,80,255', alpha: 0.25, add: true, freq: 0.017, amp: 0.10, speed: 1.18, flowK: 0.0034 },
      // 粉 / 洋红
      { lane: -0.74, w: 0.075, rgb: '255,70,185', alpha: 0.26, add: true, freq: 0.018, amp: 0.09, speed: 1.22, flowK: 0.0036 },
      { lane: 0.44, w: 0.065, rgb: '255,60,170', alpha: 0.22, add: true, freq: 0.015, amp: 0.12, speed: 0.90, flowK: 0.0027 },
      // 金色反光
      { lane: -0.05, w: 0.036, rgb: '255,212,96', alpha: 0.30, add: true, freq: 0.020, amp: 0.06, speed: 1.30, flowK: 0.0038 },
      { lane: 0.15, w: 0.028, rgb: '255,238,180', alpha: 0.22, add: true, freq: 0.022, amp: 0.07, speed: 1.42, flowK: 0.0042 },
      // 白亮水线
      { lane: 0.04, w: 0.022, rgb: '235,252,255', alpha: 0.20, add: true, freq: 0.024, amp: 0.08, speed: 1.55, flowK: 0.0046 },
      { lane: -0.42, w: 0.03, rgb: '225,250,255', alpha: 0.16, add: true, freq: 0.021, amp: 0.10, speed: 1.36, flowK: 0.0040 },
    ];
    for (var i = 0; i < specs.length; i++) {
      specs[i].phase = rng() * TAU;
    }
    return specs;
  }

  function buildMotes() {
    var rng = mulberry32(77123);
    var arr = [];
    for (var i = 0; i < 16; i++) {
      arr.push({
        x: 0.06 + rng() * 0.88,
        y: rng(),
        speed: 0.018 + rng() * 0.035,
        sway: 0.01 + rng() * 0.035,
        phase: rng() * TAU,
        size: 2.2 + rng() * 4.2,
        col: i % 4 === 0 ? 'gold' : i % 4 === 1 ? 'cyan' : i % 4 === 2 ? 'pink' : 'white',
        alpha: 0.24 + rng() * 0.42,
      });
    }
    return arr;
  }

  function ensureCache(env) {
    var W = Math.max(120, Number.isFinite(+env.W) ? +env.W : 390);
    var H = Math.max(240, Number.isFinite(+env.H) ? +env.H : 844);
    var py = Number.isFinite(+env.playerY) ? +env.playerY : H * PLAYER_Y_RATIO;
    var dpr = typeof window !== 'undefined' && window.devicePixelRatio ? window.devicePixelRatio : 1;
    var q = clamp(dpr, 1, 2);
    var key = Math.round(W * 10) + 'x' + Math.round(H * 10) + '@' + q.toFixed(2) + ':' + Math.round(py * 10);
    if (cache.key === key && cache.sky) return cache;

    cache.key = key;
    cache.W = W; cache.H = H; cache.py = py; cache.hy = H * HORIZON_RATIO; cache.q = q;
    if (!cache.sprites) cache.sprites = buildSprites();

    var hy = cache.hy;

    // 采样河道边界（与 riverAt 完全一致，静态缓存）
    var samples = [];
    var count = 40;
    var yStart = hy - 6;
    var yEnd = H + 32;
    for (var i = 0; i < count; i++) {
      var y = yStart + (yEnd - yStart) * (i / (count - 1));
      var r = riverAt(y, { W: W, H: H, playerY: py });
      samples.push({ y: y, cx: r.cx, half: r.half, k: r.k });
    }
    cache.samples = samples;
    var idx = [];
    for (var j = 0; j < count; j += 2) idx.push(j);
    if (idx[idx.length - 1] !== count - 1) idx.push(count - 1);
    cache.ribbonIdx = idx;
    cache.ribbons = buildRibbons();
    cache.motes = buildMotes();

    // 河道基底
    var water = newLayer(W, H, q);
    paintWaterBase(water.ctx, W, H, hy);
    cache.water = water.canvas;

    // 峡谷岩壁（透明层，含水晶/藤蔓）
    var canyon = newLayer(W, H, q);
    paintCanyon(canyon.ctx, W, H, py, hy, cache.sprites);
    cache.canyon = canyon.canvas;

    // 无 vista 时把程序化天空 + 峡谷 + 暗角合并成一张不透明背景，减少每帧一次全屏合成
    var backdrop = newLayer(W, H, q);
    paintSky(backdrop.ctx, W, H, hy);
    backdrop.ctx.drawImage(canyon.canvas, 0, 0, W, H);
    paintVignette(backdrop.ctx, W, H);
    cache.backdrop = backdrop.canvas;
    cache.sky = backdrop.canvas; // 缓存就绪标记（无 vista 时直接绘制 backdrop）

    // vista 压暗叠层
    var vo = newLayer(W, H, q);
    paintVistaOverlay(vo.ctx, W, H);
    paintVignette(vo.ctx, W, H);
    cache.vistaOverlay = vo.canvas;

    return cache;
  }

  /* ============================================================
   *  动态绘制：天空 / vista / 河道 / 浪边 / 氛围
   * ========================================================== */
  function drawVista(ctx, img, env, c) {
    var W = c.W, H = c.H;
    var t = Number.isFinite(+env.t) ? +env.t : 0;
    var dist = Number.isFinite(+env.dist) ? +env.dist : 0;
    var iw = img.naturalWidth || 480;
    var ih = img.naturalHeight || 940;
    var parX = Math.sin(dist * 0.0021 + t * 0.045) * Math.min(7, W * 0.018);
    var parY = Math.sin(dist * 0.0013 + t * 0.03) * Math.min(3, H * 0.0035);
    var scale = Math.max((W + 20) / iw, (H + 20) / ih);
    var dw = iw * scale;
    var dh = ih * scale;
    ctx.drawImage(img, (W - dw) / 2 + parX, (H - dh) / 2 + parY - 2, dw, dh);
  }

  function drawDynamicSky(ctx, c, env) {
    var W = c.W, H = c.H, hy = c.hy;
    var sp = c.sprites;
    var t = Number.isFinite(+env.t) ? +env.t : 0;
    var boost = !!env.boosting;
    var pulse = 0.85 + 0.15 * Math.sin(t * 1.25);
    var boostK = boost ? 1.24 : 1;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    // 强光环的呼吸辉光
    drawGlow(ctx, sp.pink, W * 0.5, hy, W * (0.62 + 0.03 * Math.sin(t * 0.7)), W * 0.46, 0.17 * pulse * boostK);
    drawGlow(ctx, sp.cyan, W * 0.5, hy, W * 0.48, W * 0.34, 0.12 * (0.9 + 0.1 * Math.sin(t * 1.6 + 1)) * boostK);
    drawGlow(ctx, sp.gold, W * 0.5, hy, W * 0.25, W * 0.17, 0.22 * pulse * boostK);
    // 天空缓慢漂移的极光团
    drawGlow(ctx, sp.pink, W * (0.24 + 0.05 * Math.sin(t * 0.21)), H * 0.15, W * 0.40, H * 0.11, 0.075);
    drawGlow(ctx, sp.violet, W * (0.78 + 0.04 * Math.cos(t * 0.18)), H * 0.19, W * 0.42, H * 0.12, 0.085);
    drawGlow(ctx, sp.cyan, W * (0.5 + 0.08 * Math.sin(t * 0.16 + 2)), hy * 0.64, W * 0.34, H * 0.08, 0.06);
    // 瀑布光柱顶端闪动光尘
    for (var i = 0; i < 7; i++) {
      var ph = mod(i * 0.17 + t * 0.045, 1);
      var px = W * 0.5 + Math.sin(t * 0.6 + i * 1.9) * W * 0.085;
      var py = hy * (0.18 + 0.72 * ph);
      drawGlow(ctx, i % 2 === 0 ? sp.white : sp.cyan, px, py, W * 0.022, W * 0.022, 0.35 * (1 - ph * 0.5));
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  function drawVistaAtmo(ctx, c, env) {
    var W = c.W, H = c.H, hy = c.hy;
    var sp = c.sprites;
    var t = Number.isFinite(+env.t) ? +env.t : 0;
    var boost = !!env.boosting;
    var pulse = 0.8 + 0.2 * Math.sin(t * 1.2);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    // 在 vista 上只做很轻的呼吸光环，保持美术远景板主体
    drawGlow(ctx, sp.pink, W * 0.5, hy, W * 0.52, W * 0.30, (boost ? 0.11 : 0.07) * pulse);
    drawGlow(ctx, sp.gold, W * 0.5, hy, W * 0.22, W * 0.14, (boost ? 0.12 : 0.08) * pulse);
    drawGlow(ctx, sp.cyan, W * 0.5, hy + H * 0.05, W * 0.5, H * 0.07, 0.10 * pulse);
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  function drawRiver(ctx, c, env, flow, boost) {
    var W = c.W, H = c.H, hy = c.hy;
    var sp = c.sprites;
    var samples = c.samples;
    var idxs = c.ribbonIdx;
    var t = Number.isFinite(+env.t) ? +env.t : 0;
    var boostK = boost ? 1.4 : 1;

    // 河道裁剪路径（与 riverAt 一致）
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(samples[0].cx - samples[0].half, samples[0].y);
    for (var i = 1; i < samples.length; i++) {
      ctx.lineTo(samples[i].cx - samples[i].half, samples[i].y);
    }
    for (var j = samples.length - 1; j >= 0; j--) {
      ctx.lineTo(samples[j].cx + samples[j].half, samples[j].y);
    }
    ctx.closePath();
    ctx.clip();

    // 基础水体（缓存层）
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    var cropTop = Math.max(0, c.hy - 8);
    ctx.drawImage(
      c.water,
      0, cropTop * c.q, W * c.q, Math.max(1, (H - cropTop) * c.q),
      0, cropTop, W, H - cropTop
    );

    // 深水暗带（增加层次，先画）
    for (var d = 0; d < 3; d++) {
      var rbD = c.ribbons[d];
      ctx.beginPath();
      for (var iD = 0; iD < idxs.length; iD++) {
        var sD = samples[idxs[iD]];
        var wD = sD.y * rbD.freq - flow * rbD.flowK * rbD.speed + rbD.phase;
        var shD = (rbD.lane + rbD.amp * Math.sin(wD) + rbD.amp * 0.45 * Math.sin(wD * 2.3 + rbD.phase)) * sD.half;
        var ewD = sD.half * rbD.w * (0.72 + 0.28 * Math.sin(wD * 1.7 + 1.1));
        var xD = sD.cx + shD - ewD;
        if (iD === 0) ctx.moveTo(xD, sD.y); else ctx.lineTo(xD, sD.y);
      }
      for (var iD2 = idxs.length - 1; iD2 >= 0; iD2--) {
        var sD2 = samples[idxs[iD2]];
        var wD2 = sD2.y * rbD.freq - flow * rbD.flowK * rbD.speed + rbD.phase;
        var shD2 = (rbD.lane + rbD.amp * Math.sin(wD2) + rbD.amp * 0.45 * Math.sin(wD2 * 2.3 + rbD.phase)) * sD2.half;
        var ewD2 = sD2.half * rbD.w * (0.72 + 0.28 * Math.sin(wD2 * 1.7 + 1.1));
        ctx.lineTo(sD2.cx + shD2 + ewD2, sD2.y);
      }
      ctx.closePath();
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = clamp(rbD.alpha * (boost ? 1.06 : 1), 0, 1);
      ctx.fillStyle = 'rgb(' + rbD.rgb + ')';
      ctx.fill();
    }

    // 层叠流光带（lighter）
    ctx.globalCompositeOperation = 'lighter';
    for (var r = 3; r < c.ribbons.length; r++) {
      var rb = c.ribbons[r];
      ctx.beginPath();
      for (var k = 0; k < idxs.length; k++) {
        var s = samples[idxs[k]];
        var wv = s.y * rb.freq - flow * rb.flowK * rb.speed + rb.phase;
        var shift = (rb.lane + rb.amp * Math.sin(wv) + rb.amp * 0.46 * Math.sin(wv * 2.3 + rb.phase)) * s.half;
        var edgeW = s.half * rb.w * (0.72 + 0.28 * Math.sin(wv * 1.7 + 1.1));
        var xL = s.cx + shift - edgeW;
        if (k === 0) ctx.moveTo(xL, s.y); else ctx.lineTo(xL, s.y);
      }
      for (var k2 = idxs.length - 1; k2 >= 0; k2--) {
        var s2 = samples[idxs[k2]];
        var wv2 = s2.y * rb.freq - flow * rb.flowK * rb.speed + rb.phase;
        var shift2 = (rb.lane + rb.amp * Math.sin(wv2) + rb.amp * 0.46 * Math.sin(wv2 * 2.3 + rb.phase)) * s2.half;
        var edgeW2 = s2.half * rb.w * (0.72 + 0.28 * Math.sin(wv2 * 1.7 + 1.1));
        ctx.lineTo(s2.cx + shift2 + edgeW2, s2.y);
      }
      ctx.closePath();
      ctx.globalAlpha = clamp(rb.alpha * boostK * (env.state === 'paused' ? 0.88 : 1), 0, 1);
      ctx.fillStyle = 'rgb(' + rb.rgb + ')';
      ctx.fill();
    }

    // 金色反光团（河心纵向）
    for (var gI = 0; gI < 4; gI++) {
      var gy = hy + (H - hy) * (0.10 + gI * 0.14);
      var gx = W * 0.5 + Math.sin(gI * 2.4 + t * 0.5) * W * 0.045;
      var grx = W * (0.10 + 0.035 * Math.sin(t * 0.9 + gI));
      drawGlow(ctx, sp.gold, gx, gy, grx, grx * 0.55, (0.20 - gI * 0.025) * (boost ? 1.25 : 1));
    }
    // 紫粉氛围倒影
    drawGlow(ctx, sp.pink, W * 0.24 + Math.sin(t * 0.3) * W * 0.03, H * 0.78, W * 0.2, W * 0.11, 0.16 * boostK);
    drawGlow(ctx, sp.violet, W * 0.78 + Math.cos(t * 0.27) * W * 0.03, H * 0.72, W * 0.22, W * 0.12, 0.16 * boostK);

    // 动态白色浪弧（透视分布，向下流动）
    ctx.lineCap = 'round';
    var rows = 22;
    for (var row = 0; row < rows; row++) {
      var ph = mod(row / rows + flow * 0.00045 + t * 0.012, 1);
      if (ph < 0.04) continue;
      var yN = Math.pow(ph, 1.55);
      var sIdxF = yN * (samples.length - 1);
      var sI = Math.floor(sIdxF);
      var sF = sIdxF - sI;
      var sA = samples[Math.min(samples.length - 1, sI)];
      var sB = samples[Math.min(samples.length - 1, sI + 1)];
      var rr = {
        cx: sA.cx + (sB.cx - sA.cx) * sF,
        half: sA.half + (sB.half - sA.half) * sF,
        y: sA.y + (sB.y - sA.y) * sF,
      };
      for (var seg2 = 0; seg2 < 2; seg2++) {
        var u0 = -0.78 + mod(row * 0.381 + seg2 * 0.47, 1) * 1.42;
        var u1 = u0 + 0.16 + 0.12 * ph;
        var x0 = rr.cx + u0 * rr.half;
        var x1 = rr.cx + u1 * rr.half;
        if ((x0 < -20 && x1 < -20) || (x0 > W + 20 && x1 > W + 20)) continue;
        var wave = Math.sin(t * 1.8 + row * 2.7 + seg2 * 1.3) * (1.2 + 3 * ph);
        var y0 = rr.y + Math.sin(row * 1.7 + seg2 * 0.9) * 2.2 * ph;
        var alphaArc = (0.07 + 0.22 * ph) * (row % 4 === 0 ? 1.4 : 1) * (boost ? 1.28 : 1);
        ctx.globalAlpha = clamp(alphaArc, 0, 1);
        ctx.strokeStyle = row % 3 === 0 ? 'rgb(255,236,190)' : 'rgb(225,250,255)';
        ctx.lineWidth = (0.8 + 2.3 * ph);
        ctx.beginPath();
        ctx.moveTo(x0, y0 + wave * 0.4);
        ctx.quadraticCurveTo((x0 + x1) * 0.5, y0 - wave, x1, y0 + wave * 0.25);
        ctx.stroke();
      }
    }

    // 开疯加速线
    if (boost) {
      ctx.globalCompositeOperation = 'lighter';
      for (var spI = 0; spI < 16; spI++) {
        var sph = mod(spI / 16 + flow * 0.0011 + t * 0.08, 1);
        var syN = Math.pow(sph, 1.32);
        var sIdx2 = Math.min(samples.length - 1, Math.floor(syN * (samples.length - 1)));
        var rs = samples[sIdx2];
        var uS = -0.82 + mod(spI * 0.618, 1) * 1.64;
        var xs = rs.cx + uS * rs.half;
        var lenS = (26 + 88 * sph) * (0.7 + 0.3 * Math.sin(t * 8 + spI));
        var ys2 = Math.min(H + 10, rs.y + lenS);
        if (xs < -10 || xs > W + 10) continue;
        ctx.globalAlpha = clamp((0.18 + 0.28 * sph) * boostK, 0, 1);
        ctx.strokeStyle = spI % 3 === 0 ? 'rgb(255,230,150)' : 'rgb(190,250,255)';
        ctx.lineWidth = 1 + 2 * sph;
        ctx.beginPath();
        ctx.moveTo(xs, rs.y);
        ctx.lineTo(xs + uS * 0.02 * rs.half, ys2);
        ctx.stroke();
      }
    }

    // 顶部入口强光雾（在河道内叠加）
    ctx.globalCompositeOperation = 'lighter';
    drawGlow(ctx, sp.white, W * 0.5, hy + H * 0.012, W * 0.16, H * 0.03, 0.22);
    drawGlow(ctx, sp.cyan, W * 0.5, hy + H * 0.03, W * 0.34, H * 0.05, 0.17);

    ctx.restore();
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  function drawRiverEdges(ctx, c, env, flow, boost) {
    var W = c.W, H = c.H, hy = c.hy;
    var sp = c.sprites;
    var samples = c.samples;
    var t = Number.isFinite(+env.t) ? +env.t : 0;
    var s = W / 390;
    var boostK = boost ? 1.35 : 1;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (var sideIdx = 0; sideIdx < 2; sideIdx++) {
      var side = sideIdx === 0 ? -1 : 1;
      ctx.beginPath();
      var started = false;
      for (var i = 0; i < samples.length; i++) {
        var sm = samples[i];
        if (sm.y < hy - 2) continue;
        var baseX = side < 0 ? sm.cx - sm.half : sm.cx + sm.half;
        var wob = Math.sin(sm.y * 0.062 - flow * 0.012 + (side < 0 ? 0 : 2.3)) * 1.1 * s;
        var x = baseX + side * wob;
        if (!started) { ctx.moveTo(x, sm.y); started = true; } else ctx.lineTo(x, sm.y);
      }

      // 外发光
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = clamp((side < 0 ? 0.34 : 0.30) * boostK, 0, 1);
      ctx.strokeStyle = side < 0 ? 'rgb(255,60,180)' : 'rgb(40,225,255)';
      ctx.lineWidth = (9 + (boost ? 3 : 0)) * s;
      ctx.stroke();

      // 中层电光边
      ctx.globalAlpha = clamp(0.62 * boostK, 0, 1);
      ctx.strokeStyle = side < 0 ? 'rgb(90,235,255)' : 'rgb(170,240,255)';
      ctx.lineWidth = (4.4 + (boost ? 1.2 : 0)) * s;
      ctx.stroke();

      // 白色浪脊实线
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 0.88;
      ctx.strokeStyle = 'rgb(248,254,255)';
      ctx.lineWidth = 2.1 * s;
      ctx.stroke();

      // 流动白色浪花虚线
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = clamp(0.72 * boostK, 0, 1);
      ctx.strokeStyle = 'rgb(255,255,255)';
      ctx.lineWidth = 3.1 * s;
      ctx.setLineDash([13 * s, 22 * s, 4 * s, 16 * s]);
      ctx.lineDashOffset = -flow * 0.38;
      ctx.stroke();
      ctx.setLineDash([]);

      // 内侧青色细水线
      ctx.globalAlpha = clamp(0.4 * boostK, 0, 1);
      ctx.strokeStyle = 'rgb(120,240,255)';
      ctx.lineWidth = 1.3 * s;
      ctx.beginPath();
      var started2 = false;
      for (var j = 0; j < samples.length; j++) {
        var sm2 = samples[j];
        if (sm2.y < hy - 2) continue;
        var bx2 = side < 0 ? sm2.cx - sm2.half + 3.2 * s : sm2.cx + sm2.half - 3.2 * s;
        if (!started2) { ctx.moveTo(bx2, sm2.y); started2 = true; } else ctx.lineTo(bx2, sm2.y);
      }
      ctx.stroke();
    }

    // 地平线入口处的两侧浪花光团
    ctx.globalCompositeOperation = 'lighter';
    var hyHalf = W * HALF_HORIZON;
    drawGlow(ctx, sp.pink, W * 0.5 - hyHalf, hy, W * 0.13, W * 0.08, 0.36 * boostK);
    drawGlow(ctx, sp.cyan, W * 0.5 + hyHalf, hy, W * 0.13, W * 0.08, 0.36 * boostK);

    // 沿边缘飞溅的水珠
    for (var si = 0; si < 2; si++) {
      var sd = si === 0 ? -1 : 1;
      for (var p = 0; p < 11; p++) {
        var ph = mod(p / 11 + flow * 0.00065 + t * 0.09 + (si ? 0.31 : 0), 1);
        var pIdx = Math.min(samples.length - 1, Math.floor(ph * (samples.length - 1)));
        var sP = samples[pIdx];
        if (sP.y < hy - 2) continue;
        var eX = sd < 0 ? sP.cx - sP.half : sP.cx + sP.half;
        if (eX < -14 || eX > W + 14) continue;
        var inward = -sd;
        var spray = (0.25 + 0.75 * mod(p * 0.37 + ph, 1));
        var px = eX + inward * (4 + 12 * spray) * s;
        var py = sP.y + Math.sin(p * 2.3 + t * 2.2 + ph * 8) * 4 * s;
        var rad = (1.0 + 2.3 * spray) * s;
        ctx.globalAlpha = clamp((0.30 + 0.5 * spray) * boostK, 0, 1);
        ctx.fillStyle = p % 3 === 0 ? 'rgb(255,240,180)' : p % 2 === 0 ? 'rgb(180,248,255)' : 'rgb(255,255,255)';
        ctx.beginPath();
        ctx.arc(px, py, rad, 0, TAU);
        ctx.fill();
        if (p % 3 === 0) {
          ctx.strokeStyle = 'rgba(235,252,255,0.75)';
          ctx.lineWidth = 1.2 * s;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(px + inward * 7 * s * spray, py - 6 * s * spray);
          ctx.stroke();
        }
      }
    }

    ctx.restore();
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  function drawAtmosphere(ctx, c, env, flow, boost) {
    var W = c.W, H = c.H, hy = c.hy;
    var sp = c.sprites;
    var t = Number.isFinite(+env.t) ? +env.t : 0;
    var boostK = boost ? 1.25 : 1;

    // 薄雾：地平线及河面中段
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    var drift = Math.sin(t * 0.22) * W * 0.04;
    drawGlow(ctx, sp.fog, W * 0.5 + drift * 0.4, hy + H * 0.012, W * 0.72, H * 0.055, 0.55);
    drawGlow(ctx, sp.fog, W * 0.24 + drift, hy + H * 0.075, W * 0.44, H * 0.04, 0.28);
    drawGlow(ctx, sp.fog, W * 0.78 - drift * 0.8, hy + H * 0.10, W * 0.4, H * 0.038, 0.25);
    drawGlow(ctx, sp.fog, W * 0.45 + drift * 0.6, hy + H * 0.20, W * 0.46, H * 0.032, 0.16 * boostK);
    ctx.restore();
    ctx.globalAlpha = 1;

    // 漂浮光尘
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    var motes = c.motes;
    for (var i = 0; i < motes.length; i++) {
      var m = motes[i];
      var my = mod(m.y * 0.72 - t * m.speed, 0.72);
      var yy = H * (0.03 + my);
      var mx = W * (m.x + Math.sin(t * 0.6 + m.phase) * m.sway);
      var alpha = m.alpha * (0.65 + 0.35 * Math.sin(t * 1.7 + m.phase)) * (yy < hy ? 1 : 0.62) * boostK;
      var sz = m.size * (H / 844);
      drawGlow(ctx, sp[m.col] || sp.white, mx, yy, sz, sz, alpha);
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  /* ============================================================
   *  主入口
   * ========================================================== */
  function draw(ctx, env, assets) {
    if (!ctx || !env) return;
    var c = ensureCache(env);
    var W = c.W, H = c.H;
    var t = Number.isFinite(+env.t) ? +env.t : 0;
    var dist = Number.isFinite(+env.dist) ? +env.dist : 0;
    var state = env.state || 'playing';
    var pausedK = state === 'paused' ? 0.45 : state === 'title' ? 0.85 : 1;
    var pxPerM = Number.isFinite(+env.pxPerM) && +env.pxPerM > 0 ? +env.pxPerM : H / 138;
    var flow = mod(dist * pxPerM + t * 48 * pausedK, 4000);
    var boost = !!env.boosting;

    var vista = assets && assets.vista;
    var vistaReady = !!(vista && vista.complete && vista.naturalWidth > 0);

    ctx.save();
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#050018';
    ctx.fillRect(0, 0, W, H);

    if (vistaReady) {
      drawVista(ctx, vista, env, c);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.drawImage(c.vistaOverlay, 0, 0, W, H);
      drawVistaAtmo(ctx, c, env);
      // 岩壁只在上方约 76% 区域内可见，裁剪 blit 减少填充
      var canyonH = Math.min(H, Math.ceil(H * 0.76));
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.drawImage(c.canyon, 0, 0, W * c.q, canyonH * c.q, 0, 0, W, canyonH);
    } else {
      ctx.drawImage(c.backdrop, 0, 0, W, H);
      drawDynamicSky(ctx, c, env);
    }

    drawRiver(ctx, c, env, flow, boost);
    drawRiverEdges(ctx, c, env, flow, boost);
    drawAtmosphere(ctx, c, env, flow, boost);

    ctx.restore();
  }

  global.NRSceneV2 = {
    draw: draw,
    riverAt: riverAt,
  };
})(typeof window !== 'undefined' ? window : this);
