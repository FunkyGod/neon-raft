#!/usr/bin/env node
// 交互 / 触控 / 键盘 / 横竖屏 / 结算阶梯 E2E：《霓虹疯流》3D
// 运行：node tests/e2e.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HTML_PATH = path.join(ROOT, '霓虹疯流.html');
const SHOTS = path.join(ROOT, 'shots');
const CHROME = path.join(process.env.LOCALAPPDATA || '', 'ms-playwright/chromium-1255/chrome-win64/chrome.exe');
const { chromium } = await import('playwright-core');

let pass = 0, fail = 0;
const rows = [];
function check(name, ok, detail = '') {
  rows.push({ name, ok, detail });
  if (ok) pass++; else fail++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch({
  executablePath: CHROME, headless: true,
  args: ['--no-sandbox', '--enable-gpu', '--ignore-gpu-blocklist']
});
const context = await browser.newContext({
  viewport: { width: 390, height: 844 }, deviceScaleFactor: 2,
  hasTouch: true, isMobile: true, locale: 'zh-CN'
});
const page = await context.newPage();
const pageErrors = [], consoleErrors = [];
page.on('pageerror', (e) => pageErrors.push(String(e && e.stack ? e.stack : e)));
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
const snap = () => page.evaluate(() => window.__NR.snapshot());
const waitPlaying = () => page.waitForFunction(() => window.__NR.snapshot().state === 'playing', null, { timeout: 6000 });

try {
  await page.goto(pathToFileURL(HTML_PATH).href + '?debug=1');
  await page.waitForFunction(() => window.__NR && window.__NR.snapshot().sceneReady, null, { timeout: 12000 });
  await sleep(500);

  // 1) 封面与触控按钮尺寸
  check('封面默认可见且已加载 3D 场景', (await snap()).state === 'title' && await page.evaluate(() => !document.getElementById('cover').classList.contains('is-off')));
  const startH = await page.evaluate(() => Math.round(document.getElementById('startBtn').getBoundingClientRect().height));
  check('开始按钮高度 ≥ 50px', startH >= 50, `height=${startH}`);
  const coverCopy = await page.evaluate(() => document.getElementById('cover').innerText);
  check('封面写明视角 / 操作 / 时长 / 终点 / 最低评价',
    coverCopy.includes('3D 俯冲') && coverCopy.includes('左右划双桨') && coverCopy.includes('60 秒') && coverCopy.includes('2400') && coverCopy.includes('牛马失败者'),
    'cover copy');

  // 2) 点击「高贵启程」进入倒计时与对局
  await page.click('#startBtn');
  await waitPlaying();
  check('「高贵启程」按钮可正常开始对局', (await snap()).state === 'playing');

  // 3) 触控/指针拖动转向（双桨）
  const dragRes = await page.evaluate(async () => {
    const W = window.__NR.snapshot().W;
    const c = document.getElementById('game');
    const r = c.getBoundingClientRect();
    const before = window.__NR.snapshot().playerX;
    const mk = (type, x, buttons) => new PointerEvent(type, {
      pointerId: 7, pointerType: 'touch', isPrimary: true, bubbles: true, cancelable: true,
      clientX: x, clientY: r.top + r.height * 0.6, buttons: buttons || 0, button: 0
    });
    c.dispatchEvent(mk('pointerdown', r.left + r.width * 0.5, 1));
    c.dispatchEvent(mk('pointermove', r.left + r.width * 0.88, 1));
    await new Promise((res) => setTimeout(res, 420));
    const right = window.__NR.snapshot().playerX;
    c.dispatchEvent(mk('pointermove', r.left + r.width * 0.12, 1));
    await new Promise((res) => setTimeout(res, 520));
    const left = window.__NR.snapshot().playerX;
    c.dispatchEvent(mk('pointerup', r.left + r.width * 0.12, 0));
    return { W, before, right, left };
  });
  check('触控左右拖动控制双桨转向', dragRes.right > dragRes.before + 60 && dragRes.left < dragRes.right - 120,
    `playerX: ${dragRes.before.toFixed(0)} → 右滑 ${dragRes.right.toFixed(0)} → 左滑 ${dragRes.left.toFixed(0)}`);

  // 4) 键盘 A/D + 方向键转向
  await page.keyboard.down('ArrowRight'); await sleep(450); await page.keyboard.up('ArrowRight');
  const kbRight = (await snap()).playerX;
  await page.keyboard.down('KeyA'); await sleep(600); await page.keyboard.up('KeyA');
  const kbLeft = (await snap()).playerX;
  check('键盘方向键 / A·D 控制双桨转向', kbRight > dragRes.left + 60 && kbLeft < kbRight - 80,
    `playerX: ${dragRes.left.toFixed(0)} → → ${kbRight.toFixed(0)} → A ${kbLeft.toFixed(0)}`);

  // 5) 空格开疯 / 收疯
  await page.keyboard.press('Space');
  await sleep(150);
  const boostOn = await snap();
  const boostLabelOn = await page.evaluate(() => document.getElementById('boostLabel').textContent);
  await page.keyboard.press('Space');
  await sleep(150);
  const boostOff = await snap();
  check('空格可开疯 / 收疯并同步按钮文案', boostOn.boosting === true && boostLabelOn === '收疯' && boostOff.boosting === false,
    `on=${boostOn.boosting} label=${boostLabelOn} off=${boostOff.boosting}`);

  // 6) 触控尺寸：HUD 按钮 44×44、开疯 96×96
  const sizes = await page.evaluate(() => {
    const box = (id) => { const r = document.getElementById(id).getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) }; };
    return { mute: box('muteBtn'), pause: box('pauseBtn'), boost: box('boostBtn') };
  });
  check('HUD 静音/暂停按钮 ≥ 44×44', sizes.mute.w >= 44 && sizes.mute.h >= 44 && sizes.pause.w >= 44 && sizes.pause.h >= 44, JSON.stringify(sizes.mute) + JSON.stringify(sizes.pause));
  check('开疯按钮 ≥ 96×96', sizes.boost.w >= 96 && sizes.boost.h >= 96, JSON.stringify(sizes.boost));

  // 7) P 暂停 / P 恢复，暂停按钮与继续按钮
  await page.keyboard.press('KeyP'); await sleep(150);
  const paused1 = await snap();
  const pauseVisible = await page.evaluate(() => !document.getElementById('pause').classList.contains('is-off'));
  await page.keyboard.press('KeyP'); await sleep(150);
  const resumed1 = await snap();
  check('P 键暂停 / 恢复且暂停面板显示', paused1.state === 'paused' && pauseVisible && resumed1.state === 'playing',
    `${paused1.state}→${resumed1.state}`);
  await page.click('#pauseBtn'); await sleep(120);
  check('暂停按钮可暂停', (await snap()).state === 'paused');
  await page.click('#resumeBtn'); await sleep(150);
  check('继续按钮可恢复', (await snap()).state === 'playing');

  // 8) 横屏遮罩 + 对局自动暂停
  await page.setViewportSize({ width: 844, height: 390 });
  await sleep(450);
  const rotState = await page.evaluate(() => {
    const g = document.querySelector('.rotate-gate');
    const cs = getComputedStyle(g);
    return { state: window.__NR.snapshot().state, display: cs.display, opacity: cs.opacity, text: g.innerText.trim() };
  });
  check('横屏显示“请竖屏游玩”遮罩且对局自动暂停',
    rotState.display !== 'none' && Number(rotState.opacity) > 0.5 && rotState.text.includes('竖屏') && rotState.state === 'paused',
    JSON.stringify(rotState));
  await page.setViewportSize({ width: 390, height: 844 });
  await sleep(450);
  await page.click('#resumeBtn'); await sleep(200);
  check('转回竖屏后可恢复对局', (await snap()).state === 'playing');

  // 9) R 重开；开疯按钮 pointerdown 生效
  await page.keyboard.press('KeyR'); await sleep(250);
  check('R 键可随时重开（回到倒计时）', ['countdown', 'playing'].includes((await snap()).state), (await snap()).state);
  await waitPlaying();
  await page.click('#boostBtn'); await sleep(120);
  const clickedBoost = await snap();
  if (clickedBoost.boosting) await page.evaluate(() => window.__NR.boost());
  check('开疯按钮点击触发冲刺', clickedBoost.boosting === true);

  // 10) 结算阶梯与 DOM（F/D/C/B/A 失败档 + 通关档）
  const tiers = [
    { dist: 180, gems: 0, near: 0, smash: 0, hits: 1, hull: 1, title: '牛马失败者', emoji: '🥴', grade: 'F' },
    { dist: 500, gems: 0, near: 0, smash: 0, hits: 1, hull: 1, title: '摸鱼漂移生', emoji: '🐟', grade: 'D' },
    { dist: 1100, gems: 0, near: 0, smash: 0, hits: 1, hull: 1, title: '癫疯实习生', emoji: '🌀', grade: 'C' },
    { dist: 1800, gems: 0, near: 0, smash: 0, hits: 1, hull: 1, title: '霓虹弄潮儿', emoji: '⚡', grade: 'B' },
    { dist: 2300, gems: 0, near: 0, smash: 0, hits: 1, hull: 1, title: '彩虹暴发户', emoji: '🌈', grade: 'A' }
  ];
  for (const t of tiers) {
    await page.evaluate((o) => window.__NR.forceEnd('timeout', { dist: o.dist, timeLeft: 0, gems: o.gems, near: o.near, smash: o.smash, hits: o.hits, hull: o.hull }), t);
    await sleep(120);
    const r = await page.evaluate(() => ({ s: window.__NR.snapshot().result, title: document.getElementById('resultTitle').textContent, kicker: document.getElementById('resultKicker').textContent, value: document.getElementById('resValue').textContent }));
    check(`失败档 ${t.grade}：${t.title}${t.emoji}`, !!r.s && r.s.grade === t.grade && r.title.includes(t.title) && r.title.includes(t.emoji) && r.value === String(r.s.value),
      `value=${r.value} kicker=${r.kicker}`);
  }
  // 通关 S / A / B
  const wins = [
    { timeLeft: 12.4, gems: 24, near: 6, smash: 3, hits: 0, hull: 4, grade: 'S', title: '天选高贵种' },
    { timeLeft: 5.0, gems: 10, near: 0, smash: 0, hits: 2, hull: 2, grade: 'A', title: '彩虹暴发户' },
    { timeLeft: 1.2, gems: 0, near: 0, smash: 0, hits: 2, hull: 2, grade: 'B', title: '高贵通关者' }
  ];
  for (const w of wins) {
    await page.evaluate((o) => window.__NR.forceEnd('win', { dist: 2400, timeLeft: o.timeLeft, gems: o.gems, near: o.near, smash: o.smash, hits: o.hits, hull: o.hull }), w);
    await sleep(120);
    const r = await page.evaluate(() => ({ s: window.__NR.snapshot().result, title: document.getElementById('resultTitle').textContent, dist: document.getElementById('resDist').textContent }));
    check(`通关档 ${w.grade}：${w.title}`, !!r.s && r.s.win === true && r.s.grade === w.grade && r.title.includes(w.title) && r.dist.includes('2400'),
      `value=${r.s && r.s.value}`);
  }
  await page.screenshot({ path: path.join(SHOTS, 'e2e-3d-result.png') });

  // 11) 结算“再疯一次”按钮真实点击回到对局
  await page.click('#againBtn');
  await waitPlaying();
  const again = await snap();
  check('结算“再疯一次”按钮点击后重开正常', again.state === 'playing' && again.hull === 4 && again.result === null,
    `state=${again.state} timeLeft=${again.timeLeft.toFixed(2)}`);

  // 12) 静音按钮可切换
  await page.click('#muteBtn'); await sleep(120);
  const muted = await page.evaluate(() => document.getElementById('muteBtn').classList.contains('muted'));
  await page.click('#muteBtn'); await sleep(120);
  const unmuted = await page.evaluate(() => !document.getElementById('muteBtn').classList.contains('muted'));
  check('静音按钮可切换开/关', muted && unmuted);

  check('无未捕获异常', pageErrors.length === 0, pageErrors.slice(0, 2).join(' | ') || 'none');
  check('无 console.error', consoleErrors.length === 0, consoleErrors.slice(0, 2).join(' | ') || 'none');
} finally {
  await browser.close();
}
console.log(`\n=== 交互 E2E：${pass}/${pass + fail} 通过，${fail} 失败 ===`);
if (fail > 0) process.exit(1);
