# tools/layout-audit.mjs

对根目录产物 `霓虹疯流.html?debug=1` 做自动化版式与可点性审计（基于 `playwright-core` + 本机 Chromium 1255）。

## 运行

```bash
node tools/layout-audit.mjs
```

- 产物不存在时：打印等待说明，退出码 0，JSON 中 `ran:false, waiting:true`。
- 产物存在时：依次跑 6 个场景，截图保存到 `shots/layout-{state}-{w}x{h}.png`，stdout 输出明细表格、问题列表和末尾 JSON 摘要。
- 有硬性失败时退出码为 1。

## 场景

| 场景 | isMobile |
| --- | --- |
| 360×640 | true |
| 375×667 | true |
| 390×844 | true |
| 430×932 | true |
| 480×940 | false |
| 1440×900 | false |

每个场景流程：打开等待 400ms → 封面检查 → `__NR.start()`（不存在则点击 `#startBtn`）→ 等 `playing` → 游戏内检查 → `#pauseBtn` 暂停/恢复 → `forceEnd('timeout', {dist:280,gems:1,near:0,smash:0,hits:1})` 失败结算 → `forceEnd('win', {dist:2400,timeLeft:6.2,gems:14,near:7,smash:3,hits:0})` 成功结算。

## 检查项

1. 关键元素在视口/stage 内且未被裁剪：`#startBtn`、`.report`、`.report-actions` 及两个按钮；`#startBtn`、`#boostBtn`、`#againBtn`、`#homeBtn` 可点高度 ≥ 44px。
2. 页面无横向滚动：`documentElement/body` 的 `scrollWidth <= clientWidth + 1`。
3. 文本溢出：`.logo`、`.result-title`、`.result-line`、`.report-stats`、`.ach`、`.ach-body b`、`.cover-foot`、`.ladder-mini`、`.how-row`、`.pitch`、`#nextTier`、`#resFormula` 检查 `scrollWidth > clientWidth + 1` 或 `boundingRect` 超出 `.report`/`.stage` 边界。
4. 结算滚动：内容超出视口时 `.report` 或实际滚动祖先（`#result.overlay`）`overflowY` 必须为 `auto/scroll`，滚到底后 `#againBtn`/`#homeBtn` 完整可见。
5. 遮挡：`document.elementFromPoint(中心)` 命中 `#startBtn`、`#boostBtn`、`#againBtn`、`#homeBtn` 自身或子元素。
6. 每个状态截图到 `shots/layout-{title|playing|pause|result-fail|result-win}-{w}x{h}.png`。

## 硬性失败判定（退出码 1）

- 关键按钮越界、被裁剪、被遮挡、pointer-events 禁用或高度 < 44px；
- 文本裁切/横向溢出或越出 `.report`/`.stage`；
- 结算底部按钮无法滚到/不可点；
- 页面出现横向滚动；
- 必需的状态/结果层无法到达（含 `forceEnd` 调用失败、`.report` 未显示）。

暂停点击/恢复、运行时 `pageerror`/`console.error` 等记为提示（不计入硬性失败）。
