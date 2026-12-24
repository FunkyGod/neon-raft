#!/usr/bin/env node
/**
 * 霓虹疯流 · 版式与可点性审计脚本
 *
 * 用法: node tools/layout-audit.mjs
 * 产物: shots/layout-{state}-{w}x{h}.png
 * 退出码: 有硬性失败时为 1，否则为 0（产物不存在时退出码 0，并在 JSON 中标记 ran:false）。
 */
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const HTML_PATH = path.join(ROOT, '霓虹疯流.html');
const SHOTS_DIR = path.join(ROOT, 'shots');
const LOCALAPPDATA = process.env.LOCALAPPDATA || path.join(process.env.USERPROFILE || '', 'AppData', 'Local');
const CHROME_PATH = path.join(LOCALAPPDATA, 'ms-playwright', 'chromium-1255', 'chrome-win64', 'chrome.exe');

const SCENARIOS = [
  { name: '360x640', width: 360, height: 640, isMobile: true },
  { name: '375x667', width: 375, height: 667, isMobile: true },
  { name: '390x844', width: 390, height: 844, isMobile: true },
  { name: '430x932', width: 430, height: 932, isMobile: true },
  { name: '480x940', width: 480, height: 940, isMobile: false },
  { name: '1440x900', width: 1440, height: 900, isMobile: false },
];

const TEXT_SELECTORS = [
  '.logo',
  '.result-title',
  '.result-line',
  '.report-stats',
  '.ach',
  '.ach-body b',
  '.cover-foot',
  '.ladder-mini',
  '.how-row',
  '.pitch',
  '#nextTier',
  '#resFormula',
];

const FAIL_PAYLOAD = { dist: 280, gems: 1, near: 0, smash: 0, hits: 1 };
const WIN_PAYLOAD = { dist: 2400, timeLeft: 6.2, gems: 14, near: 7, smash: 3, hits: 0 };

function nowIso() {
  return new Date().toISOString();
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function truncateText(text, max = 160) {
  const s = String(text ?? '').replace(/\s+/g, ' ').trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

function displayWidth(str) {
  let w = 0;
  for (const ch of String(str)) {
    const code = ch.codePointAt(0) || 0;
    w += code > 0xff && !(code >= 0x2000 && code <= 0x206f) ? 2 : 1;
  }
  return w;
}

function padDisplay(str, width) {
  const s = String(str);
  const diff = width - displayWidth(s);
  return diff > 0 ? s + ' '.repeat(diff) : s;
}

function printTable(headers, rows) {
  const widths = headers.map((h, i) => Math.max(displayWidth(h), ...rows.map((r) => displayWidth(r[i] ?? ''))));
  const line = (cells) => `| ${cells.map((c, i) => padDisplay(c, widths[i])).join(' | ')} |`;
  console.log(line(headers));
  console.log(`| ${widths.map((w) => '-'.repeat(w)).join(' | ')} |`);
  for (const row of rows) console.log(line(row));
}

async function readState(page) {
  return page.evaluate(() => {
    const stage = document.getElementById('stage');
    const stageState = stage?.dataset?.state ?? '';
    let nrState = '';
    try {
      const nr = window.__NR;
      if (nr) {
        if (typeof nr.state === 'function') nrState = String(nr.state() ?? '');
        else if (typeof nr.state === 'string') nrState = nr.state;
      }
    } catch {
      // ignore state getter errors
    }
    return { stage: stageState, nr: nrState };
  });
}

async function waitForState(page, targets, timeout = 12000) {
  const start = Date.now();
  let last = { stage: '', nr: '' };
  while (Date.now() - start < timeout) {
    last = await readState(page);
    if (targets.includes(last.stage) || targets.includes(last.nr)) {
      return { matched: true, state: last };
    }
    await sleep(100);
  }
  return { matched: false, state: last };
}

async function screenshot(page, state, width, height) {
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  const rel = `shots/layout-${state}-${width}x${height}.png`;
  const abs = path.join(ROOT, rel);
  await page.screenshot({ path: abs, fullPage: false });
  return rel;
}

async function checkHorizontalScroll(page) {
  return page.evaluate(() => {
    const doc = document.documentElement;
    const body = document.body;
    const stage = document.getElementById('stage');
    const docOverflow = doc.scrollWidth > doc.clientWidth + 1;
    const bodyOverflow = body.scrollWidth > body.clientWidth + 1;
    return {
      ok: !docOverflow && !bodyOverflow,
      docScrollWidth: doc.scrollWidth,
      docClientWidth: doc.clientWidth,
      bodyScrollWidth: body.scrollWidth,
      bodyClientWidth: body.clientWidth,
      stageScrollWidth: stage ? stage.scrollWidth : null,
      stageClientWidth: stage ? stage.clientWidth : null,
      stageOverflow: stage ? stage.scrollWidth > stage.clientWidth + 1 : false,
    };
  });
}

async function findTextOverflows(page) {
  return page.evaluate((selectors) => {
    const stage = document.getElementById('stage');
    const report = document.querySelector('.report');
    if (!stage) return [];
    const tol = 1;
    const isVisible = (el) => {
      if (!el) return false;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) <= 0.01) return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };
    const violations = [];
    for (const sel of selectors) {
      let nodes = [];
      try {
        nodes = Array.from(document.querySelectorAll(sel));
      } catch {
        continue;
      }
      for (const el of nodes) {
        if (!isVisible(el)) continue;
        const cs = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        const owner = el.closest('.report');
        const useReport = owner && isVisible(owner);
        const boundaryEl = useReport ? owner : stage;
        const br = boundaryEl.getBoundingClientRect();
        const scrollOverflow = el.scrollWidth > el.clientWidth + 1;
        const outOfBounds =
          r.left < br.left - tol ||
          r.right > br.right + tol ||
          (useReport ? r.top < br.top - tol || r.bottom > br.bottom + tol : r.top < br.top - tol || r.bottom > br.bottom + tol);
        if (scrollOverflow || outOfBounds) {
          violations.push({
            selector: sel,
            text: (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60),
            scrollWidth: el.scrollWidth,
            clientWidth: el.clientWidth,
            scrollOverflow,
            outOfBounds,
            rect: {
              left: Math.round(r.left * 10) / 10,
              top: Math.round(r.top * 10) / 10,
              right: Math.round(r.right * 10) / 10,
              bottom: Math.round(r.bottom * 10) / 10,
            },
            boundary: useReport ? '.report' : '.stage',
            boundaryRect: {
              left: Math.round(br.left * 10) / 10,
              top: Math.round(br.top * 10) / 10,
              right: Math.round(br.right * 10) / 10,
              bottom: Math.round(br.bottom * 10) / 10,
            },
          });
        }
      }
    }
    return violations;
  }, TEXT_SELECTORS);
}

async function inspectTarget(page, selector, { minHeight = 44 } = {}) {
  return page.evaluate(
    ({ selector, minH }) => {
      const el = document.querySelector(selector);
      const tol = 1;
      if (!el) {
        return { selector, exists: false, ok: false, reason: '元素不存在' };
      }
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      const stage = document.getElementById('stage');
      const sr = stage ? stage.getBoundingClientRect() : null;
      const srInner = sr
        ? {
            left: sr.left + stage.clientLeft,
            top: sr.top + stage.clientTop,
            right: sr.left + stage.clientLeft + stage.clientWidth,
            bottom: sr.top + stage.clientTop + stage.clientHeight,
          }
        : null;
      const visible =
        r.width > 0 &&
        r.height > 0 &&
        cs.display !== 'none' &&
        cs.visibility !== 'hidden' &&
        parseFloat(cs.opacity) > 0.01;
      const pointerOk = cs.pointerEvents !== 'none' && !el.disabled;
      const inViewport = r.left >= -tol && r.top >= -tol && r.right <= innerWidth + tol && r.bottom <= innerHeight + tol;
      const inStage =
        !!srInner &&
        r.left >= srInner.left - tol &&
        r.top >= srInner.top - tol &&
        r.right <= srInner.right + tol &&
        r.bottom <= srInner.bottom + tol;
      const clippedBy = [];
      if (visible) {
        for (let a = el.parentElement; a && a !== document.body && a !== document.documentElement; a = a.parentElement) {
          const acs = getComputedStyle(a);
          const clipsX = ['hidden', 'clip', 'auto', 'scroll'].includes(acs.overflowX);
          const clipsY = ['hidden', 'clip', 'auto', 'scroll'].includes(acs.overflowY);
          if (!clipsX && !clipsY) continue;
          const ar = a.getBoundingClientRect();
          const bl = parseFloat(acs.borderLeftWidth) || 0;
          const bt = parseFloat(acs.borderTopWidth) || 0;
          const br = parseFloat(acs.borderRightWidth) || 0;
          const bb = parseFloat(acs.borderBottomWidth) || 0;
          const inner = { left: ar.left + bl, top: ar.top + bt, right: ar.right - br, bottom: ar.bottom - bb };
          const outX = clipsX && (r.left < inner.left - tol || r.right > inner.right + tol);
          const outY = clipsY && (r.top < inner.top - tol || r.bottom > inner.bottom + tol);
          if (outX || outY) {
            clippedBy.push({
              tag: a.tagName.toLowerCase(),
              id: a.id || '',
              cls: typeof a.className === 'string' ? a.className.slice(0, 80) : '',
              overflowX: acs.overflowX,
              overflowY: acs.overflowY,
              axes: `${outX ? 'x' : ''}${outY ? 'y' : ''}`,
            });
          }
        }
      }
      let hit = { ok: false, node: null };
      if (visible) {
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        const n = document.elementFromPoint(cx, cy);
        if (n) {
          const isHit = n === el || el.contains(n) || n.closest(selector) === el;
          hit = {
            ok: isHit,
            cx: Math.round(cx * 10) / 10,
            cy: Math.round(cy * 10) / 10,
            node: {
              tag: n.tagName.toLowerCase(),
              id: n.id || '',
              cls: typeof n.className === 'string' ? n.className.slice(0, 60) : '',
            },
          };
        } else {
          hit = { ok: false, cx: Math.round(cx * 10) / 10, cy: Math.round(cy * 10) / 10, node: null, reason: 'elementFromPoint 返回 null' };
        }
      }
      const height = Math.round(r.height * 100) / 100;
      const heightOk = height >= minH - 0.01;
      const ok = visible && pointerOk && inViewport && inStage && clippedBy.length === 0 && hit.ok && heightOk;
      return {
        selector,
        exists: true,
        visible,
        pointerOk,
        inViewport,
        inStage,
        clippedBy,
        hit,
        height,
        width: Math.round(r.width * 100) / 100,
        minHeight: minH,
        heightOk,
        rect: {
          left: Math.round(r.left * 10) / 10,
          top: Math.round(r.top * 10) / 10,
          right: Math.round(r.right * 10) / 10,
          bottom: Math.round(r.bottom * 10) / 10,
        },
        ok,
      };
    },
    { selector, minH: minHeight }
  );
}

function summarizeTarget(info) {
  if (!info || !info.exists) return info?.reason || '元素不存在';
  const parts = [];
  if (!info.visible) parts.push('不可见');
  if (!info.pointerOk) parts.push('pointer-events:none 或 disabled');
  if (!info.inViewport) parts.push('超出视口');
  if (!info.inStage) parts.push('超出 stage');
  if (info.clippedBy?.length) parts.push(`被裁剪:${info.clippedBy.map((c) => `${c.tag}#${c.id}(${c.axes})`).join(',')}`);
  if (!info.hit?.ok) parts.push(`中心命中=${info.hit?.node ? `${info.hit.node.tag}#${info.hit.node.id}.${info.hit.node.cls}` : 'null'}`);
  if (!info.heightOk) parts.push(`高度 ${info.height}px < ${info.minHeight}px`);
  if (parts.length === 0) {
    return `hit=${info.hit.node ? `${info.hit.node.tag}#${info.hit.node.id}` : 'self'}; ${info.width}x${info.height}px @${info.rect.left},${info.rect.top}`;
  }
  return parts.join('; ');
}

async function resetResultScroll(page) {
  await page.evaluate(() => {
    const report = document.querySelector('.report');
    if (report) report.scrollTop = 0;
    const result = document.getElementById('result');
    if (result) result.scrollTop = 0;
    for (let el = report?.parentElement; el && el !== document.body; el = el.parentElement) {
      const cs = getComputedStyle(el);
      if (cs.overflowY === 'auto' || cs.overflowY === 'scroll') el.scrollTop = 0;
    }
  });
  await sleep(60);
}

async function getResultLayout(page) {
  return page.evaluate(() => {
    const stage = document.getElementById('stage');
    const report = document.querySelector('.report');
    const overlay = document.getElementById('result');
    const actions = document.querySelector('.report-actions');
    if (!stage || !report) {
      return { ok: false, reason: 'stage 或 .report 不存在' };
    }
    const sr = stage.getBoundingClientRect();
    const rr = report.getBoundingClientRect();
    const stageInner = {
      left: sr.left + stage.clientLeft,
      top: sr.top + stage.clientTop,
      right: sr.left + stage.clientLeft + stage.clientWidth,
      bottom: sr.top + stage.clientTop + stage.clientHeight,
    };
    const rcs = getComputedStyle(report);
    const reportVisible =
      rr.width > 0 &&
      rr.height > 0 &&
      rcs.display !== 'none' &&
      rcs.visibility !== 'hidden' &&
      parseFloat(rcs.opacity) > 0.01 &&
      (!overlay || (!overlay.classList.contains('is-off') && getComputedStyle(overlay).visibility !== 'hidden'));

    let scroller = null;
    let scrollableAncestor = null;
    for (let el = report; el && el !== stage && el !== document.body; el = el.parentElement) {
      const cs = getComputedStyle(el);
      const oy = cs.overflowY;
      if (!scrollableAncestor && (oy === 'auto' || oy === 'scroll')) scrollableAncestor = el;
      if ((oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight + 1) {
        scroller = el;
        break;
      }
    }
    const sc = scroller || scrollableAncestor;
    const scInfo = sc
      ? {
          tag: sc.tagName.toLowerCase(),
          id: sc.id || '',
          cls: typeof sc.className === 'string' ? sc.className.slice(0, 80) : '',
          overflowY: getComputedStyle(sc).overflowY,
          scrollHeight: sc.scrollHeight,
          clientHeight: sc.clientHeight,
          scrollTop: sc.scrollTop,
          maxScroll: Math.max(0, sc.scrollHeight - sc.clientHeight),
        }
      : null;

    const actionsRect = actions ? actions.getBoundingClientRect() : null;
    const overlayRect = overlay ? overlay.getBoundingClientRect() : null;
    const horizontalOk =
      rr.left >= stageInner.left - 1 &&
      rr.right <= stageInner.right + 1 &&
      rr.left >= -1 &&
      rr.right <= innerWidth + 1;
    const topOk = rr.top >= stageInner.top - 1;
    const fitsVertically = rr.bottom <= stageInner.bottom + 1;
    const contentOverflows =
      rr.bottom > stageInner.bottom + 1 ||
      report.scrollHeight > report.clientHeight + 1 ||
      (sc && sc.scrollHeight > sc.clientHeight + 1);
    return {
      ok: true,
      reportVisible,
      reportRect: {
        left: Math.round(rr.left * 10) / 10,
        top: Math.round(rr.top * 10) / 10,
        right: Math.round(rr.right * 10) / 10,
        bottom: Math.round(rr.bottom * 10) / 10,
        width: Math.round(rr.width * 10) / 10,
        height: Math.round(rr.height * 10) / 10,
      },
      overlayRect: overlayRect
        ? {
            left: Math.round(overlayRect.left * 10) / 10,
            top: Math.round(overlayRect.top * 10) / 10,
            right: Math.round(overlayRect.right * 10) / 10,
            bottom: Math.round(overlayRect.bottom * 10) / 10,
          }
        : null,
      actionsRect: actionsRect
        ? {
            left: Math.round(actionsRect.left * 10) / 10,
            top: Math.round(actionsRect.top * 10) / 10,
            right: Math.round(actionsRect.right * 10) / 10,
            bottom: Math.round(actionsRect.bottom * 10) / 10,
            width: Math.round(actionsRect.width * 10) / 10,
            height: Math.round(actionsRect.height * 10) / 10,
          }
        : null,
      stageInner: {
        left: Math.round(stageInner.left * 10) / 10,
        top: Math.round(stageInner.top * 10) / 10,
        right: Math.round(stageInner.right * 10) / 10,
        bottom: Math.round(stageInner.bottom * 10) / 10,
      },
      reportOverflowY: rcs.overflowY,
      reportScrollHeight: report.scrollHeight,
      reportClientHeight: report.clientHeight,
      sc: scInfo,
      scrollerFound: !!scroller,
      horizontalOk,
      topOk,
      fitsVertically,
      needsScroll: !!contentOverflows,
    };
  });
}

async function scrollResultToBottom(page) {
  const info = await page.evaluate(() => {
    const stage = document.getElementById('stage');
    const report = document.querySelector('.report');
    if (!stage || !report) return null;
    let sc = null;
    for (let el = report; el && el !== stage && el !== document.body; el = el.parentElement) {
      const cs = getComputedStyle(el);
      const oy = cs.overflowY;
      if ((oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight + 1) {
        sc = el;
        break;
      }
    }
    if (!sc) {
      for (let el = report; el && el !== stage && el !== document.body; el = el.parentElement) {
        const cs = getComputedStyle(el);
        if (cs.overflowY === 'auto' || cs.overflowY === 'scroll') {
          sc = el;
          break;
        }
      }
    }
    if (!sc) return null;
    sc.scrollTop = sc.scrollHeight;
    sc.dispatchEvent(new Event('scroll', { bubbles: true }));
    return {
      tag: sc.tagName.toLowerCase(),
      id: sc.id || '',
      cls: typeof sc.className === 'string' ? sc.className.slice(0, 80) : '',
      overflowY: getComputedStyle(sc).overflowY,
      scrollTop: sc.scrollTop,
      scrollHeight: sc.scrollHeight,
      clientHeight: sc.clientHeight,
      maxScroll: Math.max(0, sc.scrollHeight - sc.clientHeight),
    };
  });
  await sleep(160);
  return info;
}

async function checkActionsArea(page, scenario, addCheck, state) {
  const actionsInfo = await page.evaluate(() => {
    const report = document.querySelector('.report');
    const stage = document.getElementById('stage');
    const actions = document.querySelector('.report-actions');
    if (!report || !stage || !actions) return { exists: false };
    const rr = report.getBoundingClientRect();
    const sr = stage.getBoundingClientRect();
    const ar = actions.getBoundingClientRect();
    const stageInner = {
      left: sr.left + stage.clientLeft,
      top: sr.top + stage.clientTop,
      right: sr.left + stage.clientLeft + stage.clientWidth,
      bottom: sr.top + stage.clientTop + stage.clientHeight,
    };
    const cs = getComputedStyle(actions);
    const btns = ['#againBtn', '#homeBtn'].map((sel) => {
      const el = document.querySelector(sel);
      if (!el) return { sel, exists: false };
      const r = el.getBoundingClientRect();
      return {
        sel,
        exists: true,
        rect: {
          left: Math.round(r.left * 10) / 10,
          top: Math.round(r.top * 10) / 10,
          right: Math.round(r.right * 10) / 10,
          bottom: Math.round(r.bottom * 10) / 10,
          width: Math.round(r.width * 10) / 10,
          height: Math.round(r.height * 10) / 10,
        },
        insideActions: r.left >= ar.left - 2 && r.right <= ar.right + 2 && r.top >= ar.top - 2 && r.bottom <= ar.bottom + 2,
      };
    });
    const actionsVisible =
      ar.width > 0 && ar.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity) > 0.01;
    const insideReportX = ar.left >= rr.left - 1 && ar.right <= rr.right + 1;
    const inStage = ar.left >= stageInner.left - 1 && ar.right <= stageInner.right + 1;
    const inViewport = ar.left >= -1 && ar.right <= innerWidth + 1 && ar.top >= -1 && ar.bottom <= innerHeight + 1;
    const visibleInViewport = ar.top >= stageInner.top - 1 && ar.bottom <= stageInner.bottom + 1 && ar.bottom <= innerHeight + 1;
    const btnInside = btns.every((b) => b.exists && b.insideActions);
    return {
      exists: true,
      actionsVisible,
      insideReportX,
      inStage,
      inViewport,
      visibleInViewport,
      btnInside,
      rect: {
        left: Math.round(ar.left * 10) / 10,
        top: Math.round(ar.top * 10) / 10,
        right: Math.round(ar.right * 10) / 10,
        bottom: Math.round(ar.bottom * 10) / 10,
      },
      btns,
    };
  });
  const ok =
    actionsInfo.exists &&
    actionsInfo.actionsVisible &&
    actionsInfo.insideReportX &&
    actionsInfo.inStage &&
    actionsInfo.inViewport &&
    actionsInfo.visibleInViewport &&
    actionsInfo.btnInside;
  addCheck(
    state,
    'reportActions_visible',
    true,
    ok,
    ok ? 'report-actions 及两个按钮完整位于 report / 视口内' : truncateText(JSON.stringify(actionsInfo)),
    { detailObj: actionsInfo }
  );
}

async function auditResultState(page, scenario, addCheck, issues, state, width, height) {
  // 横向滚动
  const horiz = await checkHorizontalScroll(page);
  addCheck(state, 'horizontalScroll', true, horiz.ok, `doc ${horiz.docScrollWidth}/${horiz.docClientWidth}, body ${horiz.bodyScrollWidth}/${horiz.bodyClientWidth}`, {
    detailObj: horiz,
  });

  // 文本溢出
  const overflowViolations = await findTextOverflows(page);
  addCheck(
    state,
    'textOverflow',
    true,
    overflowViolations.length === 0,
    overflowViolations.length === 0
      ? '0 处文本裁切/越界'
      : overflowViolations
          .map((v) => `${v.selector}${v.scrollOverflow ? ` scrollW ${v.scrollWidth}>${v.clientWidth}` : ''}${v.outOfBounds ? ` 越出${v.boundary}` : ''}`)
          .join(' | '),
    { detailObj: overflowViolations }
  );
  for (const v of overflowViolations) {
    issues.push({
      scenario: scenario.name,
      state,
      severity: 'hard',
      type: 'text-overflow',
      message: `${state} ${v.selector} ${v.scrollOverflow ? `横向文本溢出 scrollWidth=${v.scrollWidth} > clientWidth=${v.clientWidth}` : ''}${v.scrollOverflow && v.outOfBounds ? '；' : ''}${v.outOfBounds ? `boundingRect 越出 ${v.boundary}` : ''} "${v.text}"`,
      detail: v,
    });
  }

  // 结果容器与滚动
  const before = await getResultLayout(page);
  if (!before.ok) {
    addCheck(state, 'reportContainer', true, false, before.reason || '无法读取 .report');
    return;
  }
  const containerOk = before.reportVisible && before.horizontalOk && before.topOk;
  addCheck(
    state,
    'reportContainer',
    true,
    containerOk,
    containerOk
      ? `report ${before.reportRect.width}x${before.reportRect.height} @${before.reportRect.left},${before.reportRect.top}，横向/顶部在 stage 内`
      : `visible=${before.reportVisible}, horizontalOk=${before.horizontalOk}, topOk=${before.topOk}, rect=${JSON.stringify(before.reportRect)}, stage=${JSON.stringify(before.stageInner)}`,
    { detailObj: before }
  );

  const reportFitsOk = !before.needsScroll ? before.fitsVertically : true;
  addCheck(
    state,
    'reportVerticalFit',
    true,
    before.reportVisible && reportFitsOk,
    before.needsScroll
      ? `内容高于视口需滚动（scroller=${before.sc ? `${before.sc.tag}#${before.sc.id}.${before.sc.cls}` : 'none'}, overflowY=${before.sc?.overflowY ?? before.reportOverflowY}）`
      : `report 完整位于视口内 bottom=${before.reportRect.bottom} <= ${before.stageInner.bottom}`,
    { detailObj: before }
  );

  if (before.needsScroll) {
    const scrollerOk = !!before.sc && ['auto', 'scroll'].includes(before.sc.overflowY) && before.sc.maxScroll > 0;
    const afterScroll = await scrollResultToBottom(page);
    const moved = !!afterScroll && afterScroll.scrollTop > 0;
    const scrollOk = scrollerOk && moved;
    addCheck(
      state,
      'reportScrollable',
      true,
      scrollOk,
      scrollOk
        ? `滚动容器=${afterScroll.tag}#${afterScroll.id}.${afterScroll.cls} overflowY=${afterScroll.overflowY}，可滚动 ${afterScroll.maxScroll}px，已滚到底 scrollTop=${afterScroll.scrollTop}`
        : `需滚动但不可滚: report overflowY=${before.reportOverflowY} (${before.reportScrollHeight}/${before.reportClientHeight}); sc=${JSON.stringify(before.sc)}; after=${JSON.stringify(afterScroll)}`,
      { detailObj: { before, afterScroll, moved } }
    );

    const afterLayout = await getResultLayout(page);
    const atBottomOk = afterLayout.reportVisible && afterLayout.topOk !== undefined && afterLayout.fitsVertically === false;
    addCheck(
      state,
      'reportScrollReachBottom',
      true,
      moved && afterLayout.actionsRect && afterLayout.actionsRect.top >= afterLayout.stageInner.top - 1 && afterLayout.actionsRect.bottom <= afterLayout.stageInner.bottom + 1,
      `滚动到底后 report-actions=${JSON.stringify(afterLayout.actionsRect)}，stage=${JSON.stringify(afterLayout.stageInner)}，scrollTop=${afterLayout.sc?.scrollTop ?? 'n/a'}`,
      { detailObj: afterLayout }
    );
  }

  // 结算底部两个按钮：位置、尺寸、命中
  await checkActionsArea(page, scenario, addCheck, state);
  for (const sel of ['#againBtn', '#homeBtn']) {
    const info = await inspectTarget(page, sel, { minHeight: 44 });
    addCheck(state, `${sel}_clickable`, true, info.ok, summarizeTarget(info), { detailObj: info });
  }
}

async function waitResultContent(page, expectedDist, timeout = 4000) {
  const start = Date.now();
  let visible = false;
  while (Date.now() - start < timeout) {
    visible = await page.evaluate(() => {
      const res = document.getElementById('result');
      const rep = document.querySelector('.report');
      if (!res || !rep) return false;
      const cs = getComputedStyle(res);
      const r = rep.getBoundingClientRect();
      return (
        !res.classList.contains('is-off') &&
        res.getAttribute('aria-hidden') !== 'true' &&
        cs.display !== 'none' &&
        cs.visibility !== 'hidden' &&
        parseFloat(cs.opacity) > 0.05 &&
        r.width > 10 &&
        r.height > 10
      );
    });
    if (visible) break;
    await sleep(100);
  }
  let distMatched = false;
  if (visible && expectedDist != null) {
    const start2 = Date.now();
    while (Date.now() - start2 < 2000) {
      distMatched = await page.evaluate((d) => {
        const el = document.getElementById('resDist');
        if (!el) return false;
        const digits = (el.textContent || '').replace(/[^\d.]/g, '');
        return digits.includes(String(d));
      }, expectedDist);
      if (distMatched) break;
      await sleep(100);
    }
  }
  await sleep(480);
  return { visible, distMatched };
}

async function callForceEnd(page, type, payload) {
  return page.evaluate(
    async ({ type, payload }) => {
      const nr = window.__NR;
      if (!nr || typeof nr.forceEnd !== 'function') {
        return { ok: false, reason: 'window.__NR.forceEnd 不存在' };
      }
      try {
        await nr.forceEnd(type, payload);
        return { ok: true };
      } catch (e) {
        return { ok: false, reason: `forceEnd 抛错: ${e?.message || e}` };
      }
    },
    { type, payload }
  );
}

async function auditScenario(browser, scenarioDef, url) {
  const { name, width, height, isMobile } = scenarioDef;
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile,
    hasTouch: isMobile,
    deviceScaleFactor: 1,
    locale: 'zh-CN',
  });
  const page = await context.newPage();
  const result = {
    name,
    width,
    height,
    isMobile,
    checks: [],
    screenshots: [],
    states: {},
    pageErrors: [],
    consoleErrors: [],
  };
  const issues = [];
  const addCheck = (state, checkName, hard, ok, detail, extra = {}) => {
    const entry = {
      scenario: name,
      state,
      name: checkName,
      hard: !!hard,
      ok: !!ok,
      detail: truncateText(detail, 700),
    };
    if (extra.detailObj !== undefined) entry.detailObj = extra.detailObj;
    result.checks.push(entry);
    if (!ok) {
      issues.push({
        scenario: name,
        state,
        severity: hard ? 'hard' : 'soft',
        type: checkName,
        message: `${state} ${checkName}: ${entry.detail}`,
      });
    }
    return entry;
  };
  const takeShot = async (state) => {
    const rel = await screenshot(page, state, width, height);
    result.screenshots.push(rel);
    return rel;
  };
  const audits = { issues, addCheck };

  page.on('pageerror', (err) => result.pageErrors.push(String(err)));
  page.on('console', (msg) => {
    if (msg.type() === 'error') result.consoleErrors.push(msg.text());
  });

  try {
    await page.goto(url, { waitUntil: 'load', timeout: 15000 });
    await page.waitForTimeout(400);
    await page.evaluate(() => (document.fonts?.ready ? document.fonts.ready.then(() => true) : true)).catch(() => {});
    result.states.initial = await readState(page);

    // ---------- 1) 封面 / title ----------
    {
      const horiz = await checkHorizontalScroll(page);
      addCheck('title', 'horizontalScroll', true, horiz.ok, `doc ${horiz.docScrollWidth}/${horiz.docClientWidth}, body ${horiz.bodyScrollWidth}/${horiz.bodyClientWidth}`, {
        detailObj: horiz,
      });
      const overflowViolations = await findTextOverflows(page);
      addCheck(
        'title',
        'textOverflow',
        true,
        overflowViolations.length === 0,
        overflowViolations.length === 0
          ? '0 处文本裁切/越界'
          : overflowViolations.map((v) => `${v.selector}${v.scrollOverflow ? ` scrollW ${v.scrollWidth}>${v.clientWidth}` : ''}${v.outOfBounds ? ` 越出${v.boundary}` : ''}`).join(' | '),
        { detailObj: overflowViolations }
      );
      for (const v of overflowViolations) {
        issues.push({
          scenario: name,
          state: 'title',
          severity: 'hard',
          type: 'text-overflow',
          message: `title ${v.selector} ${v.scrollOverflow ? `横向文本溢出 scrollWidth=${v.scrollWidth} > clientWidth=${v.clientWidth}` : ''}${v.scrollOverflow && v.outOfBounds ? '；' : ''}${v.outOfBounds ? `boundingRect 越出 ${v.boundary}` : ''} "${v.text}"`,
          detail: v,
        });
      }
      const startInfo = await inspectTarget(page, '#startBtn', { minHeight: 44 });
      addCheck('title', '#startBtn_clickable', true, startInfo.ok, summarizeTarget(startInfo), { detailObj: startInfo });
      await takeShot('title');
    }

    // ---------- 2) 开始游戏 / playing ----------
    let startMethod = '';
    let hasNRStart = false;
    try {
      hasNRStart = await page.evaluate(() => !!(window.__NR && typeof window.__NR.start === 'function'));
    } catch {
      hasNRStart = false;
    }
    if (hasNRStart) {
      try {
        await page.evaluate(async () => {
          await window.__NR.start();
        });
        startMethod = '__NR.start()';
      } catch (e) {
        startMethod = `__NR.start() 抛错: ${e?.message || e}`;
        issues.push({ scenario: name, state: 'playing', severity: 'soft', type: 'start-api', message: `__NR.start() 抛错，改用点击 #startBtn: ${e?.message || e}` });
      }
    }
    if (!startMethod.startsWith('__NR.start()')) {
      try {
        await page.locator('#startBtn').click({ timeout: 3500, force: true });
        startMethod = startMethod ? `${startMethod} -> 点击 #startBtn` : '点击 #startBtn';
      } catch (e) {
        startMethod = `${startMethod || 'start'}；点击 #startBtn 失败: ${e?.message || e}`;
      }
    }
    const playingWait = await waitForState(page, ['playing'], 12000);
    result.states.playing = playingWait.state;
    addCheck(
      'playing',
      'statePlaying',
      true,
      playingWait.matched,
      `${startMethod} -> state stage=${playingWait.state.stage} nr=${playingWait.state.nr}`
    );
    await page.waitForTimeout(250);

    {
      const horiz = await checkHorizontalScroll(page);
      addCheck('playing', 'horizontalScroll', true, horiz.ok, `doc ${horiz.docScrollWidth}/${horiz.docClientWidth}, body ${horiz.bodyScrollWidth}/${horiz.bodyClientWidth}`, {
        detailObj: horiz,
      });
      const overflowViolations = await findTextOverflows(page);
      addCheck(
        'playing',
        'textOverflow',
        true,
        overflowViolations.length === 0,
        overflowViolations.length === 0 ? '0 处文本裁切/越界' : overflowViolations.map((v) => `${v.selector} 越界`).join(' | '),
        { detailObj: overflowViolations }
      );
      for (const v of overflowViolations) {
        issues.push({ scenario: name, state: 'playing', severity: 'hard', type: 'text-overflow', message: `playing ${v.selector} 溢出/越界 "${v.text}"`, detail: v });
      }
      await takeShot('playing');
      const boostInfo = await inspectTarget(page, '#boostBtn', { minHeight: 44 });
      addCheck('playing', '#boostBtn_clickable', true, boostInfo.ok, summarizeTarget(boostInfo), { detailObj: boostInfo });
    }

    // ---------- 3) 暂停 / pause ----------
    {
      let pauseClicked = false;
      try {
        await page.locator('#pauseBtn').click({ timeout: 3000, force: true });
        pauseClicked = true;
      } catch (e) {
        issues.push({ scenario: name, state: 'pause', severity: 'soft', type: 'pause-click', message: `点击 #pauseBtn 失败: ${e?.message || e}` });
      }
      let pauseVisible = false;
      if (pauseClicked) {
        try {
          await page.waitForFunction(
            () => {
              const p = document.getElementById('pause');
              if (!p) return false;
              const cs = getComputedStyle(p);
              return !p.classList.contains('is-off') && cs.visibility !== 'hidden' && parseFloat(cs.opacity) > 0.05;
            },
            { timeout: 2500 }
          );
          pauseVisible = true;
        } catch {
          pauseVisible = false;
        }
      }
      await page.waitForTimeout(350);
      const pauseState = await readState(page);
      result.states.pause = pauseState;
      addCheck(
        'pause',
        'pauseOpened',
        false,
        pauseVisible,
        pauseVisible ? `点击 #pauseBtn 成功，state stage=${pauseState.stage} nr=${pauseState.nr}` : `暂停层未显示 (stage=${pauseState.stage}, nr=${pauseState.nr})`
      );
      await takeShot('pause');

      let resumed = false;
      if (pauseVisible) {
        let resumeClicked = false;
        try {
          await page.locator('#resumeBtn').click({ timeout: 3000, force: true });
          resumeClicked = true;
        } catch (e) {
          issues.push({ scenario: name, state: 'pause', severity: 'soft', type: 'resume-click', message: `点击 #resumeBtn 失败: ${e?.message || e}` });
        }
        if (!resumeClicked) {
          try {
            await page.evaluate(() => document.getElementById('resumeBtn')?.click());
            resumeClicked = true;
          } catch {
            resumeClicked = false;
          }
        }
        const resumeWait = await waitForState(page, ['playing'], 3000);
        resumed = resumeWait.matched;
        result.states.resumed = resumeWait.state;
        addCheck('pause', 'resumeToPlaying', false, resumed, `恢复后 state stage=${resumeWait.state.stage} nr=${resumeWait.state.nr}`);
      } else {
        addCheck('pause', 'resumeToPlaying', false, false, '暂停未打开，跳过恢复');
      }
    }

    // ---------- 4) 失败结算 / result-fail ----------
    {
      const res = await callForceEnd(page, 'timeout', FAIL_PAYLOAD);
      const addOk = res.ok;
      addCheck('result-fail', 'forceEndFail', true, addOk, addOk ? 'window.__NR.forceEnd("timeout", 280m) 已调用' : res.reason || '调用失败');
      const readiness = await waitResultContent(page, 280, 4500);
      addCheck(
        'result-fail',
        'resultVisible',
        true,
        readiness.visible,
        `report 可见=${readiness.visible}; 距离 280 已刷新=${readiness.distMatched}`
      );
      await resetResultScroll(page);
      await takeShot('result-fail');
      await auditResultState(page, scenarioDef, addCheck, issues, 'result-fail', width, height);
    }

    // ---------- 5) 成功结算 / result-win ----------
    {
      let res = await callForceEnd(page, 'win', WIN_PAYLOAD);
      let readiness = await waitResultContent(page, 2400, 2200);
      let mode = '直接 forceEnd(win)';
      if (!res.ok) {
        issues.push({ scenario: name, state: 'result-win', severity: 'soft', type: 'force-end', message: `直接 forceEnd(win) 失败: ${res.reason}，尝试从游戏中重试` });
      }
      if (!readiness.visible || !readiness.distMatched) {
        // 兼容 forceEnd 在结算态不生效的实现：点 againBtn 回到游戏再调用
        mode = '结算态 forceEnd(win) 未生效 -> 点击 #againBtn 回到游戏重试';
        issues.push({ scenario: name, state: 'result-win', severity: 'soft', type: 'force-end', message: mode });
        try {
          await page.evaluate(() => {
            document.getElementById('againBtn')?.scrollIntoView({ block: 'center', inline: 'center' });
          });
          await sleep(120);
          await page.locator('#againBtn').click({ timeout: 3000, force: true });
          const backToPlaying = await waitForState(page, ['playing'], 9000);
          if (!backToPlaying.matched) {
            issues.push({ scenario: name, state: 'result-win', severity: 'soft', type: 'again-btn', message: `点击 #againBtn 后未进入 playing (stage=${backToPlaying.state.stage}, nr=${backToPlaying.state.nr})` });
          }
          res = await callForceEnd(page, 'win', WIN_PAYLOAD);
          readiness = await waitResultContent(page, 2400, 4500);
        } catch (e) {
          issues.push({ scenario: name, state: 'result-win', severity: 'soft', type: 'again-btn', message: `重试 forceEnd(win) 失败: ${e?.message || e}` });
        }
      }
      const winOk = res.ok && readiness.visible && readiness.distMatched;
      addCheck(
        'result-win',
        'forceEndWinAndVisible',
        true,
        winOk,
        `${mode}; report 可见=${readiness.visible}; 距离 2400 已刷新=${readiness.distMatched}${res.ok ? '' : `; ${res.reason || ''}`}`
      );
      await resetResultScroll(page);
      await takeShot('result-win');
      await auditResultState(page, scenarioDef, addCheck, issues, 'result-win', width, height);
    }
  } catch (e) {
    addCheck('fatal', 'scenarioRun', true, false, `审计流程异常: ${e?.stack || e}`);
    issues.push({ scenario: name, state: 'fatal', severity: 'hard', type: 'fatal', message: `审计流程异常: ${e?.message || e}` });
    try {
      await takeShot('error');
    } catch {
      // ignore screenshot failure
    }
  } finally {
    await context.close().catch(() => {});
  }

  if (result.pageErrors.length) {
    for (const err of result.pageErrors) {
      issues.push({ scenario: name, state: 'runtime', severity: 'soft', type: 'pageerror', message: `pageerror: ${truncateText(err, 300)}` });
    }
  }
  if (result.consoleErrors.length) {
    for (const err of result.consoleErrors) {
      issues.push({ scenario: name, state: 'runtime', severity: 'soft', type: 'console-error', message: `console.error: ${truncateText(err, 300)}` });
    }
  }
  result.issues = issues;
  return result;
}

async function main() {
  const startedAt = Date.now();
  if (!fs.existsSync(HTML_PATH)) {
    const waiting = {
      tool: 'layout-audit',
      ran: false,
      waiting: true,
      htmlPath: HTML_PATH,
      reason: '霓虹疯流.html 尚不存在，等待产物实现后运行',
      timestamp: nowIso(),
    };
    console.log(`[layout-audit] 等待运行：未找到产物 ${HTML_PATH}`);
    console.log(JSON.stringify(waiting, null, 2));
    process.exitCode = 0;
    return;
  }
  if (!fs.existsSync(CHROME_PATH)) {
    const missingChrome = {
      tool: 'layout-audit',
      ran: false,
      htmlPath: HTML_PATH,
      reason: `Chrome 可执行文件不存在: ${CHROME_PATH}`,
      timestamp: nowIso(),
    };
    console.error(`[layout-audit] ${missingChrome.reason}`);
    console.log(JSON.stringify(missingChrome, null, 2));
    process.exitCode = 1;
    return;
  }

  const url = `${pathToFileURL(HTML_PATH).href}?debug=1`;
  console.log(`[layout-audit] 审计目标: ${url}`);
  console.log(`[layout-audit] Chrome: ${CHROME_PATH}`);
  const browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });

  const scenarios = [];
  try {
    for (const scenarioDef of SCENARIOS) {
      console.log(`[layout-audit] 运行场景 ${scenarioDef.name} (isMobile=${scenarioDef.isMobile}) ...`);
      const scenarioResult = await auditScenario(browser, scenarioDef, url);
      scenarios.push(scenarioResult);
    }
  } finally {
    await browser.close().catch(() => {});
  }

  const allChecks = scenarios.flatMap((s) => s.checks);
  const hardFailures = allChecks.filter((c) => c.hard && !c.ok);
  const softFailures = allChecks.filter((c) => !c.hard && !c.ok);
  const allIssues = scenarios.flatMap((s) => s.issues);
  const screenshots = scenarios.flatMap((s) => s.screenshots);

  // 人类可读表格
  console.log('\n================ 版式与可点性审计明细 ================');
  const rows = allChecks.map((c) => [
    c.scenario,
    c.state,
    c.name,
    c.ok ? 'PASS' : c.hard ? 'FAIL(硬性)' : 'WARN',
    truncateText(c.detail, 110),
  ]);
  printTable(['场景', '状态', '检查项', '结果', '说明'], rows);

  console.log('\n================ 问题列表 ================');
  if (allIssues.length === 0) {
    console.log('未发现问题。');
  } else {
    for (const issue of allIssues) {
      console.log(`[${issue.severity === 'hard' ? '硬性' : '提示'}] ${issue.scenario} / ${issue.state} / ${issue.type}: ${issue.message}`);
    }
  }

  const exitCode = hardFailures.length > 0 ? 1 : 0;
  const summary = {
    tool: 'layout-audit',
    ran: true,
    waiting: false,
    htmlPath: HTML_PATH,
    url,
    chromePath: CHROME_PATH,
    startedAt: new Date(startedAt).toISOString(),
    generatedAt: nowIso(),
    durationMs: Date.now() - startedAt,
    scenarios: scenarios.map((s) => ({
      name: s.name,
      width: s.width,
      height: s.height,
      isMobile: s.isMobile,
      states: s.states,
      checkCount: s.checks.length,
      passed: s.checks.filter((c) => c.ok).length,
      hardFailed: s.checks.filter((c) => c.hard && !c.ok).length,
      softFailed: s.checks.filter((c) => !c.hard && !c.ok).length,
      screenshots: s.screenshots,
      pageErrors: s.pageErrors,
      consoleErrors: s.consoleErrors,
      issues: s.issues,
    })),
    totals: {
      scenarios: scenarios.length,
      checks: allChecks.length,
      passed: allChecks.filter((c) => c.ok).length,
      hardFailures: hardFailures.length,
      softFailures: softFailures.length,
      screenshots: screenshots.length,
    },
    hardFailures: hardFailures.map((c) => ({
      scenario: c.scenario,
      state: c.state,
      name: c.name,
      detail: c.detail,
    })),
    softFailures: softFailures.map((c) => ({
      scenario: c.scenario,
      state: c.state,
      name: c.name,
      detail: c.detail,
    })),
    issues: allIssues,
    exitCode,
  };
  console.log('\n================ JSON 摘要 ================');
  console.log(JSON.stringify(summary, null, 2));
  process.exitCode = exitCode;
}

main().catch((e) => {
  const fatal = {
    tool: 'layout-audit',
    ran: true,
    fatal: true,
    error: String(e?.stack || e),
    timestamp: nowIso(),
  };
  console.error('[layout-audit] 致命错误:', e);
  console.log(JSON.stringify(fatal, null, 2));
  process.exitCode = 1;
});
