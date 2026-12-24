# tests/e2e.mjs 说明

运行：

```bash
node tests/e2e.mjs
```

- 最终产物不存在时打印 `[WAITING]` 并以退出码 2 结束（不误报失败）。
- 存在时用 `playwright-core` 启动本机 Chrome，`file://.../霓虹疯流.html?debug=1` 打开。
- 不依赖任何测试框架；打印 PASS/FAIL 清单，有失败则退出码 1。
- 截图输出到 `shots/e2e-title.png`、`e2e-playing.png`、`e2e-result-fail.png`、`e2e-result-win.png`。

## 当前数值口径（策划评审后）

- 目标 2400m / 60s；基础速度 38→44 m/s；开疯 ×1.55；疯值门槛 20、初始 55、消耗 38/s；高贵珠 +4、贴脸 +8、撞碎 +8（上限 100）。
- 成就（每项 +70）：高贵珠 `gems>=20`、贴脸 `near>=6`、撞碎 `smash>=3`、零碰撞且 `hits===0 && dist>=600`。
- 失败评级按 **value = floor(dist) + achCount×70** 判定：
  - `<450` 牛马失败者🥴 F；`<1000` 摸鱼漂移生🐟 D；`<1700` 癫疯实习生🌀 C；`<2250` 霓虹弄潮儿⚡ B；`<2650` 彩虹暴发户🌈 A；`>=2650` 无冕高贵种👑 S。
  - 注意“四项全解锁”用例：dist 2400 + 4×70 = 2680 → 无冕高贵种👑 S。
- 成功评级：S 天选高贵种👑 当 `timeLeft>=10 && gems>=20`；否则 A 彩虹暴发户🌈 当 `timeLeft>=3`；否则 B 高贵通关者👑。
- 成功结算公式：`距离 D + 成就 N × 70 + 剩余 X.XXs × 10 = value`；`forceEnd('win',{dist:2500,...})` 保留 `result.distance=2500` 且 `#resDist` 显示 2500；`#resTimeLabel` 恒为“剩余时间”，`#resTime` 显示 timeLeft，冲线用时写在 `#nextTier`。

## 覆盖范围

1. **390×844 主套件**（hasTouch/isMobile/deviceScaleFactor=2）
   - `window.__NR` 契约：`snapshot/start/setTarget/boost/forceEnd`，`entities()`（或 `snapshot().entities`）。
   - 封面 `#startBtn` → `countdown/playing`，snapshot 字段类型与初始值（60s、W/H、疯值≈55）。
   - 实体数组字段合法性（kind/x/y/r/cr/worldD/curX）。
   - `setTarget` 左右转向生效且不出界。
   - `#pauseBtn/#resumeBtn` 暂停冻结 `timeLeft`、恢复后继续走表。
   - 失败结算 UI：`#result` 可见、`#resultTitle`/`#gradeLetter`/`#resDist`/`#resTime`/`#resTimeLabel`/`#resValue`/`#resFormula`/`#nextTier`。
   - `#againBtn` 清空 result 再开；`#homeBtn` 回封面的状态。
   - 失败称号/评级边界：449/450、999/1000、1699/1700、2249/2250、2649/2650（无成就时 value=dist），及 0m、3000m。
   - 成就解锁与价值：gems 19 不解锁 / 20 解锁；near>=6；smash>=3；hits===0&&dist>=600；599m 不解锁；11/5/2 组合反例；3 项、4 项全解锁；`value = floor(dist)+achCount*70`、`unlocked` 去重与 `.ach.on` 数量；失败称号按 **value** 断言。
   - 成功 S/A/B 判定：S 需 `timeLeft>=10 && gems>=20`；A 需 `timeLeft>=3`；否则 B；覆盖 10/9.9、gems 20/19、2.99/3 边界；校验成功公式含 `剩余 X.XXs × 10`、#resDist 保留 2500、#resTime 显示 timeLeft、#nextTier 含用时。
   - `forceEnd('capsize')` 失败结算（称号按 value）。
   - 无横向溢出（文档/body scrollWidth <= innerWidth）。
   - 自动玩家：页面内 30ms 循环，连续跑 3 局，至少 1 局 win，记录每局 win/用时/dist/gems/near/smash/hits/称号/评级/boost 次数/碰撞日志。
   - 捕获 `pageerror` 与非音频类 `console.error`；音频自动播放相关 error 被记录并忽略。

2. **360×640 小视口套件**
   - API、封面、开始、`W×H` 匹配视口、`setTarget`、无横向溢出、失败 449m 结算、成功 S 结算（timeLeft=10, gems=20）、无致命错误。

## 自动玩家说明

页面内 `setInterval(30ms)` 使用 `__NR.snapshot()` 与 `entities()` 决策：

- 网格 `[44, W-44]`、步长 6；rock/jelly 使用 `curX`（jelly 是摆动后的实际 x），前瞻 `y ∈ [playerY-540, playerY+120]`。
- 安全走廊：rock 为 `cr+36`、jelly 为 `cr+44`；对前方障碍有软惩罚，近处障碍（`y >= playerY-220`）禁止从其正前方横穿到另一侧。
- 非开疯状态：优先吃前方 orb；vortex 按拉扯半径 155px 加权远离并硬惩罚中心；未开疯不主动贴脸（避免转向滞后擦碰）。
- 开疯状态：在“接触时加速仍有余量（≥0.55s）”的前提下主动撞碎前方障碍（+8 疯值且不掉船体）；加速快耗尽时自动恢复避障，防止加速结束瞬间贴脸挨撞。
- boost 触发：`boostMeter >= 55 && !boosting`，两次调用间隔 ≥500ms。
- 每局超过 78s 未结算则判为超时并报告；3 局全输时测试失败但会原样打印每局数据并提示难度可能过高（脚本不修改游戏）。
