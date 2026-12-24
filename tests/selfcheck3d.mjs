#!/usr/bin/env node
// 3D 版自动自检：《霓虹疯流》Three.js 俯冲激流
// 验收三条硬标准：帧率稳定 / 碰撞体积准确 / 复玩重开无卡死；另含 DOM 结算与评分阶梯抽查。
// 运行：node tests/selfcheck3d.mjs

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const HTML_PATH = path.join(ROOT, '霓虹疯流.html');
const SHOTS_DIR = path.join(ROOT, 'shots');
const CHROME_PATH = path.join(
  process.env.LOCALAPPDATA || '',
  'ms-playwright/chromium-1255/chrome-win64/chrome.exe'
);

const results = [];
let failed = 0;
function record(name, ok, detail) {
  results.push({ name, ok, detail });
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
}
function approx(v, target, lo, hi, name, detail) {
  const ok = v !== null && v !== undefined && v <= hi && v >= lo;
  record(name, ok, `${detail || ''} measured=${v === null || v === undefined ? 'n/a' : Number(v).toFixed(3)} expected=${target.toFixed(3)} window=[${lo.toFixed(3)}, ${hi.toFixed(3)}]`);
  return ok;
}

async function sampleFps(page, frames = 150) {
  return page.evaluate((n) => new Promise((resolve) => {
    const times = [];
    let last = performance.now();
    let count = 0;
    function tick(ts) {
      times.push(ts - last);
      last = ts;
      if (++count < n) requestAnimationFrame(tick);
      else {
        times.shift();
        const sorted = times.slice().sort((a, b) => a - b);
        const avg = times.reduce((a, b) => a + b, 0) / times.length;
        resolve({
          frames: times.length,
          avgMs: +avg.toFixed(2),
          fps: +(1000 / avg).toFixed(1),
          p95: +sorted[Math.floor(sorted.length * 0.95)].toFixed(2),
          max: +sorted[sorted.length - 1].toFixed(2),
          perf: window.__NR.perf()
        });
      }
    }
    requestAnimationFrame(tick);
  }), frames);
}

async function waitPlaying(page) {
  await page.waitForFunction(() => window.__NR.snapshot().state === 'playing', null, { timeout: 5000 });
}

async function freshCollisionStage(page, dist = 300) {
  await page.evaluate(() => window.__NR.restart());
  await waitPlaying(page);
  await page.evaluate((d) => {
    const nr = window.__NR;
    nr.setTarget(nr.snapshot().W / 2);
    nr.warp(d);
    nr.clearEntities();
  }, dist);
}

async function runBot(page, timeoutMs = 68000) {
  const start = Date.now();
  await page.evaluate(() => {
    if (window.__NRBOT) clearInterval(window.__NRBOT);
    window.__NRBOT = setInterval(() => {
      const nr = window.__NR;
      const s = nr.snapshot();
      if (s.state !== 'playing') return;
      if (!s.boosting && s.boostReady && s.boostMeter >= 20) { nr.boost(); }
      const ents = nr.entities();
      const lanes = [0.2 * s.W, 0.5 * s.W, 0.8 * s.W];
      const unitPx = (s.W / 2) / s.riverHalf;
      const xToU = (x) => ((x - s.W / 2) / (s.W / 2)) * s.riverHalf;
      const curU = xToU(s.playerX);
      let best = lanes[1], bestScore = -1e9;
      for (const lx of lanes) {
        const laneU = xToU(lx);
        const a = Math.min(curU, laneU), b = Math.max(curU, laneU);
        let score = 0;
        for (const e of ents) {
          const ahead = e.worldD - s.dist;
          if (ahead < 0.25 || ahead > 64) continue;
          const ex = e.curX === undefined ? e.x : e.curX;
          const exU = xToU(ex);
          const dxU = Math.abs(exU - laneU);
          // 需要横穿中间航道时，别从 5.5m 内的障碍身上硬穿过去（只检查严格在路径中间的实体）
          if (Math.abs(laneU - curU) > 0.3 && e.kind !== 'orb' && e.kind !== 'vortex' && ahead < 5.5) {
            const inner = exU > a + 0.18 && exU < b - 0.18;
            if (inner) score -= 1800 + (5.5 - ahead) * 140;
          }
          if (e.kind === 'vortex') {
            if (ahead > 0.35 && ahead < 46 && dxU < 2.6) score -= 420 + (46 - ahead) * 3;
          } else if (e.kind === 'orb') {
            if (ahead > 6 && ahead < 52 && dxU < 0.42) score += 6 - ahead * 0.05;
          } else {
            const R = s.boatR + (e.wcr || 0.34) + 0.44;
            if (ahead > 0.25 && ahead < 62) {
              const urgency = 62 - ahead;
              if (dxU < R) score -= 900 + urgency * 24;
              else if (dxU < R + 0.22) score -= 120 + urgency * 3;
            }
          }
        }
        // 换道成本：只为躲避危险或顺路泡泡而换，不来回抖
        score -= (Math.abs(laneU - curU)) * 2.2;
        if (score > bestScore) { bestScore = score; best = lx; }
      }
      nr.setTarget(best);
    }, 45);
  });
  let last = null;
  while (Date.now() - start < timeoutMs) {
    await page.waitForTimeout(500);
    last = await page.evaluate(() => window.__NR.snapshot());
    if (last.state === 'result') break;
  }
  await page.evaluate(() => { if (window.__NRBOT) { clearInterval(window.__NRBOT); window.__NRBOT = null; } });
  return last;
}

async function main() {
  if (!fs.existsSync(HTML_PATH)) throw new Error('缺少 霓虹疯流.html，请先 node build.mjs');
  if (!fs.existsSync(CHROME_PATH)) throw new Error('未找到 Chrome: ' + CHROME_PATH);
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  const { chromium } = await import('playwright-core');
  const browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ['--no-sandbox', '--enable-gpu', '--ignore-gpu-blocklist']
  });
  const pageErrors = [];
  const consoleErrors = [];
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    const page = await context.newPage();
    page.on('pageerror', (e) => pageErrors.push(String(e && e.stack ? e.stack : e)));
    page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });

    await page.goto(pathToFileURL(HTML_PATH).href + '?debug=1');
    await page.waitForFunction(() => window.__NR && window.__NR.snapshot().sceneReady, null, { timeout: 12000 });
    await page.waitForTimeout(500);
    const titleSnap = await page.evaluate(() => window.__NR.snapshot());
    record('加载：Three.js 场景与 Sculta GLB 就绪', titleSnap.state === 'title' && titleSnap.renderer === 'three' && titleSnap.sceneReady && !titleSnap.assetsError,
      `gpu=${titleSnap.gpu || 'n/a'} assetsError=${titleSnap.assetsError || 'none'}`);
    record('视角/操作提示：封面文案含 3D 俯冲与双桨', await page.evaluate(() => {
      const txt = document.getElementById('cover').textContent;
      return txt.includes('3D 俯冲') && txt.includes('左右划双桨') && txt.includes('60 秒') && txt.includes('2400');
    }), 'cover copy');

    /* ---------- A. 帧率稳定 ---------- */
    await page.evaluate(() => window.__NR.start());
    await waitPlaying(page);
    await page.waitForTimeout(1800);
    const fpsSamples = [];
    for (let i = 0; i < 2; i++) fpsSamples.push(await sampleFps(page, 140));
    const fpsMin = Math.min(...fpsSamples.map((s) => s.fps));
    const p95Max = Math.max(...fpsSamples.map((s) => s.p95));
    record('帧率稳定：稳定游玩 FPS ≥ 55', fpsMin >= 55, `fps=${fpsSamples.map((s) => s.fps).join('/')} p95ms=${p95Max} renderScale=${fpsSamples[1].perf.renderScale} calls=${fpsSamples[1].perf.calls}`);
    record('帧率稳定：95% 帧耗时 ≤ 22ms', p95Max <= 22, `p95=${fpsSamples.map((s) => s.p95).join('/')}ms max=${fpsSamples.map((s) => s.max).join('/')}ms`);
    record('帧率稳定：无软件渲染兜底（如果 GPU 可用）', !/SwiftShader|llvmpipe|Software/i.test(titleSnap.gpu || ''), titleSnap.gpu || 'unknown');

    /* ---------- B. 碰撞体积准确（物理世界圆 + 扫掠） ---------- */
    const base = await page.evaluate(() => { const s = window.__NR.snapshot(); return { W: s.W, boatR: s.boatR, rockR: s.rockR, orbR: s.orbR, zUnit: s.zUnit, riverHalf: s.riverHalf, nearGap: s.nearGap }; });
    const rockSum = base.boatR + base.rockR;
    const rockThresh = rockSum / base.zUnit;
    const orbThresh = (base.boatR + base.orbR) / base.zUnit;

    // B1. 正对礁石：必须在模型物理接触窗口内才扣血
    await freshCollisionStage(page, 300);
    const rockHit = await page.evaluate(() => new Promise((resolve) => {
      const nr = window.__NR;
      nr.setTarget(nr.snapshot().W / 2);
      nr.demoEntity('rock', 26, 0.5);
      let minRelBefore = Infinity, lastRel = null, frames = 0;
      function tick() {
        const s = nr.snapshot();
        const e = s.entities.find((x) => x.kind === 'rock');
        if (s.hull < 4) {
          const eNow = s.entities.find((x) => x.kind === 'rock');
          resolve({ hit: true, hitAtRel: eNow ? (eNow.worldD - s.dist) : lastRel, prevRel: lastRel, minRelBefore, hull: s.hull, hits: s.hits, frames, state: s.state });
          return;
        }
        if (e) { lastRel = e.worldD - s.dist; if (lastRel < minRelBefore) minRelBefore = lastRel; }
        if (++frames > 420 || s.state !== 'playing') { resolve({ hit: false, hull: s.hull, frames, state: s.state }); return; }
        requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    }));
    record('碰撞：正对礁石会扣血', rockHit.hit && rockHit.hull === 3 && rockHit.hits === 1, JSON.stringify(rockHit));
    approx(rockHit.hitAtRel, rockThresh, rockThresh - 1.15, rockThresh + 0.08, '碰撞：礁石命中距离与模型物理半径一致', `接触阈值=${rockThresh.toFixed(2)}m`);

    // B2. 横向越过安全间隙：不应扣血，也不应误判擦身
    await freshCollisionStage(page, 300);
    const lateralOffsetU = rockSum + base.nearGap + 0.18;
    const rockSafe = await page.evaluate(({ offU }) => new Promise((resolve) => {
      const nr = window.__NR;
      const s0 = nr.snapshot();
      nr.setTarget(s0.W / 2);
      const xNorm = 0.5 + offU / (2 * s0.riverHalf);
      nr.demoEntity('rock', 16, xNorm);
      let frames = 0, passed = false;
      function tick() {
        const s = nr.snapshot();
        const e = s.entities.find((x) => x.kind === 'rock');
        if (!e || (e.worldD - s.dist) < -4) passed = true;
        if (passed || s.hull < 4 || ++frames > 360) {
          resolve({ hull: s.hull, hits: s.hits, near: s.near, passed, frames, state: s.state });
          return;
        }
        requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    }), { offU: lateralOffsetU });
    record('碰撞：横向安全间隙通过不扣血', rockSafe.hull === 4 && rockSafe.hits === 0 && rockSafe.passed, JSON.stringify(rockSafe));
    record('碰撞：安全间隙外不误判擦身', rockSafe.near === 0, `near=${rockSafe.near} gap=${(lateralOffsetU - rockSum).toFixed(2)}U > nearGap ${base.nearGap}`);

    // B3. 虹彩泡泡：物理接触即收集
    await freshCollisionStage(page, 300);
    const orbPick = await page.evaluate(() => new Promise((resolve) => {
      const nr = window.__NR;
      nr.setTarget(nr.snapshot().W / 2);
      nr.demoEntity('orb', 20, 0.5);
      let lastRel = null, frames = 0;
      function tick() {
        const s = nr.snapshot();
        if (s.gems > 0) { resolve({ gems: s.gems, prevRel: lastRel, frames, state: s.state }); return; }
        const e = s.entities.find((x) => x.kind === 'orb');
        if (e) lastRel = e.worldD - s.dist;
        if (++frames > 420 || s.state !== 'playing') { resolve({ gems: s.gems, prevRel: lastRel, frames, state: s.state }); return; }
        requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    }));
    record('碰撞：虹彩泡泡接触后收集 +1', orbPick.gems === 1, JSON.stringify(orbPick));
    approx(orbPick.prevRel, orbThresh, orbThresh - 0.1, orbThresh + 1.1, '碰撞：泡泡收集距离与模型物理半径一致', `接触阈值=${orbThresh.toFixed(2)}m（记录为命中前一帧距离）`);

    /* ---------- C. 复玩 / 重开无卡死 ---------- */
    // 连续快速重开 6 次（覆盖 键盘 R/函数重开 路径）
    await page.evaluate(() => {
      for (let i = 0; i < 6; i++) { window.__NR.restart(); }
    });
    await waitPlaying(page);
    const afterRapid = await page.evaluate(() => window.__NR.snapshot());
    record('复玩：连续快速重开 6 次后正常进入对局', afterRapid.state === 'playing' && afterRapid.hull === 4 && afterRapid.gems === 0 && afterRapid.hits === 0 && Math.abs(afterRapid.timeLeft - 60) < 1.5,
      `state=${afterRapid.state} dist=${afterRapid.dist.toFixed(1)} timeLeft=${afterRapid.timeLeft.toFixed(2)}`);
    const beforeMove = await page.evaluate(() => window.__NR.snapshot());
    await page.waitForTimeout(450);
    const afterMove = await page.evaluate(() => window.__NR.snapshot());
    record('复玩：重开后计时/距离/生成仍推进', afterMove.dist > beforeMove.dist + 5 && afterMove.timeLeft < beforeMove.timeLeft - 0.2 && afterMove.entities.length > 0,
      `dist ${beforeMove.dist.toFixed(1)}→${afterMove.dist.toFixed(1)} entities=${afterMove.entities.length}`);

    // UI 按钮真实点击链路：暂停→重开→结算→再疯一次→回封面→启程
    await page.waitForTimeout(300);
    await page.click('#pauseBtn');
    const paused = await page.evaluate(() => window.__NR.snapshot().state);
    await page.click('#restartBtn');
    await waitPlaying(page);
    const afterRestartBtn = await page.evaluate(() => window.__NR.snapshot());
    record('复玩：暂停按钮 + 重新开始按钮链路', paused === 'paused' && afterRestartBtn.state === 'playing' && afterRestartBtn.hull === 4,
      `paused=${paused} after=${afterRestartBtn.state}`);
    await page.evaluate(() => window.__NR.forceEnd('timeout', { dist: 500, timeLeft: 0, gems: 3, near: 1, smash: 0, hits: 1, hull: 2 }));
    await page.waitForSelector('#result:not(.is-off)', { timeout: 2500 });
    await page.click('#againBtn');
    await waitPlaying(page);
    const afterAgain = await page.evaluate(() => window.__NR.snapshot());
    record('复玩：结算“再疯一次”重开正常', afterAgain.state === 'playing' && afterAgain.hull === 4 && afterAgain.dist < 50 && afterAgain.result === null,
      `state=${afterAgain.state} dist=${afterAgain.dist.toFixed(1)}`);
    await page.click('#pauseBtn');
    await page.click('#pauseHomeBtn');
    await page.waitForFunction(() => window.__NR.snapshot().state === 'title');
    const titleBack = await page.evaluate(() => window.__NR.snapshot());
    const coverVisible = await page.evaluate(() => !document.getElementById('cover').classList.contains('is-off'));
    record('复玩：暂停回封面正常', titleBack.state === 'title' && coverVisible, `state=${titleBack.state} cover=${coverVisible}`);
    await page.click('#startBtn');
    await waitPlaying(page);
    const afterStartBtn = await page.evaluate(() => window.__NR.snapshot());
    record('启程：封面“高贵启程”进入对局', afterStartBtn.state === 'playing' && afterStartBtn.hull === 4,
      `state=${afterStartBtn.state} timeLeft=${afterStartBtn.timeLeft.toFixed(2)}`);

    // 开疯按钮真实点击（pointerdown）
    await page.waitForTimeout(200);
    await page.click('#boostBtn');
    const boostClick = await page.evaluate(() => window.__NR.snapshot());
    record('交互：开疯按钮可触发冲刺', boostClick.boosting === true, `boosting=${boostClick.boosting} meter=${boostClick.boostMeter.toFixed(0)}`);
    await page.evaluate(() => { const s = window.__NR.snapshot(); if (s.boosting) window.__NR.boost(); });

    // 资源不泄漏：对比多轮重开后的 geometries / textures
    const memA = await page.evaluate(() => window.__NR.perf());
    await page.evaluate(() => { for (let i = 0; i < 4; i++) window.__NR.restart(); });
    await waitPlaying(page);
    await page.waitForTimeout(700);
    const memB = await page.evaluate(() => window.__NR.perf());
    record('复玩：多轮重开无 GPU 资源泄漏', Math.abs(memB.geometries - memA.geometries) <= 8 && Math.abs(memB.textures - memA.textures) <= 4,
      `geometries ${memA.geometries}→${memB.geometries}, textures ${memA.textures}→${memB.textures}`);
    const fpsAfter = await sampleFps(page, 100);
    record('复玩：多轮重开后帧率仍稳定 ≥ 55', fpsAfter.fps >= 55, `fps=${fpsAfter.fps} p95=${fpsAfter.p95}ms`);

    /* ---------- D. 自动玩家完整一局：60 秒内冲线 ---------- */
    await page.evaluate(() => window.__NR.restart());
    await waitPlaying(page);
    const run = await runBot(page, 68000);
    record('整局：自动玩家 60 秒内冲过 2400m 终点', !!run && run.state === 'result' && run.result && run.result.win === true && run.dist >= 2400,
      run && run.result ? `win=${run.result.win} title=${run.result.title} grade=${run.result.grade} dist=${run.dist.toFixed(1)} timeLeft=${run.timeLeft.toFixed(2)} gems=${run.gems} near=${run.near} hits=${run.hits}` : `state=${run && run.state}`);
    const domRes = await page.evaluate(() => ({
      title: document.getElementById('resultTitle').textContent,
      kicker: document.getElementById('resultKicker').textContent,
      dist: document.getElementById('resDist').textContent,
      value: document.getElementById('resValue').textContent,
      visible: !document.getElementById('result').classList.contains('is-off')
    }));
    record('整局：终点判定后结算书展示完整', domRes.visible && domRes.dist.includes('2400') && domRes.title.length > 2, JSON.stringify(domRes));

    /* ---------- E. 结算/最低评价回归（forceEnd 精确输入） ---------- */
    await page.evaluate(() => { window.__NR.restart(); });
    await waitPlaying(page);
    await page.evaluate(() => window.__NR.forceEnd('timeout', { dist: 180, timeLeft: 0, gems: 1, near: 0, smash: 0, hits: 4, hull: 1 }));
    await page.waitForSelector('#result:not(.is-off)', { timeout: 2500 });
    const resF = await page.evaluate(() => ({ s: window.__NR.snapshot().result, title: document.getElementById('resultTitle').textContent, value: document.getElementById('resValue').textContent, kicker: document.getElementById('resultKicker').textContent }));
    record('评价：最低档「牛马失败者🥴」F 级且价值<450', resF.s && resF.s.grade === 'F' && resF.title.includes('牛马失败者') && resF.title.includes('🥴') && resF.s.value < 450 && resF.value === '180',
      JSON.stringify(resF));
    await fs.promises.writeFile(path.join(SHOTS_DIR, 'selfcheck-result-f.png'), await page.screenshot());
    await page.click('#againBtn');
    await waitPlaying(page);
    await page.evaluate(() => window.__NR.forceEnd('win', { dist: 2400, timeLeft: 12.4, gems: 24, near: 6, smash: 3, hits: 0, hull: 4 }));
    await page.waitForSelector('#result:not(.is-off)', { timeout: 2500 });
    const resS = await page.evaluate(() => ({ s: window.__NR.snapshot().result, title: document.getElementById('resultTitle').textContent }));
    record('评价：通关 S 级公式与成就加成正确', resS.s && resS.s.win === true && resS.s.grade === 'S' && resS.s.achCount === 4 && resS.s.value === 2400 + 4 * 70 + 124 && resS.title.includes('天选高贵种'),
      JSON.stringify(resS));
    await page.evaluate(() => window.__NR.forceEnd('win', { dist: 2400, timeLeft: 5, gems: 10, near: 0, smash: 0, hits: 2, hull: 2 }));
    const resA = await page.evaluate(() => window.__NR.snapshot().result);
    record('评价：通关 A/B 级判定正确', resA && resA.win === true && (resA.grade === 'A' || resA.grade === 'B'), `grade=${resA && resA.grade}`);
    // 截图留存
    await fs.promises.writeFile(path.join(SHOTS_DIR, 'selfcheck-result-win.png'), await page.screenshot());

    record('运行期：无未捕获异常', pageErrors.length === 0, pageErrors.slice(0, 2).join(' | ') || 'none');
    record('运行期：无 console.error', consoleErrors.length === 0, consoleErrors.slice(0, 2).join(' | ') || 'none');
  } finally {
    await browser.close();
  }

  const pass = results.filter((r) => r.ok).length;
  console.log(`\n=== 3D 自检结果：${pass}/${results.length} 通过，${failed} 失败 ===`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('SELFCHECK CRASHED:', err && err.stack ? err.stack : err);
  process.exit(2);
});
