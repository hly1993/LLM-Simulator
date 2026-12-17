# T29 审阅报告：v2.1 两条 low 修复（t27 / t28）

> 审阅者：`reviewer` · 任务：`t29`（review round 1）· 被审对象：`t27` 提交 **8324799**（HEAD，origin/main）；验证报告 `t28`（verifier）
> 基线：`review-v2-closeout.md`（t25）、`verification-v2.1.md`（t28）
> **verdict = pass**：F-25-01/F-25-02 均关闭；F-18-01 点击穿透未回归；测试无删除/弱化；无越界/新依赖；门禁与 t28 一致。无 blocker/high/medium；2 条测试加固观察（O1/O2），不阻断 t30。

---

## 0. 字节绑定与范围

| 项 | 值 |
|---|---|
| HEAD | `83247994f6f8ba6a836283ea6d55b445753acf36`（`fix(v2.1): close F-25-01/F-25-02 …`），= `origin/main`，工作树 **clean** |
| 提交范围 | `d7ff871..8324799` **5 文件**：`src/engine/effect.ts`、`src/ui/components/IntroSequence.tsx` + 3 测试（`tests/engine/effect.test.ts`、`tests/ui/effectWindow.test.tsx`、`tests/ui/intro.test.tsx`）；**81 insertions / 7 deletions**，无新增文件 |
| 产品面（211 文件，同 t25/t28 集合） | `.superpowers/sdd/agent-internals-v2/review-t29-product.sha256` |
| 产品面聚合（本报告口径：按路径排序的清单字节） | `0e389a4814a51ac75312e8c17dff321bdbfe530284e53ba15351f1eb4f01197f` |
| t28 清单复核 | `verification-v2.1-product.sha256` 原始字节 SHA=`af3154ee1ec770253f34e8e4fc305ccef132b368c51546651427cc9da6cdedbd`，211 文件对当前字节 **0 缺失 / 0 变化**；与 t25 清单仅 5 文件不同（恰为 t27 改动） |
| 审阅期间 | 产品 0 变化；`git status` clean |
| 范围/依赖 | `git diff --name-only d7ff871..8324799` 无 `server/shared/deploy/public/src/levels/package*/vite/vitest/tsconfig*/README/index.html/.env`；package 无 diff；无新依赖；无新增产品文件 |

> t28 报告写作时 t27 尚未提交（HEAD d7ff871 + 工作树）；captain 已提交为 8324799，**文件字节不变**（清单 af3154ee 对当前字节 0 diff）。本报告按 8324799 绑定。

---

## 1. F-25-01（reveal 提示/点击行为）— **关闭**

**实现**（`IntroSequence.tsx` 唯一产品改动）：
```tsx
<span className="intro__hint mono-label" data-testid="intro-hint">
  {phase === 'reveal' ? 'ESC / SKIP 跳过' : 'ESC / 点击任意处跳过'}
</span>
```
- **仅改文案**：CSS 未改；`.intro--reveal{pointer-events:none}` 与 `.intro__skip{pointer-events:auto}` 保持 t23 行为。
- **独立证据**：
  - t28 真实 Edge 探针 **9/9 PASS**：reveal hint=`ESC / SKIP 跳过`（不含“点击任意处”）；`introPointerEvents=none`；`elementFromPoint` 命中 `BUTTON`、`hitInsideIntro=false`；点击「进入运行时」→ `game+concept=true`；reveal 空白点击不结束；早段 SKIP/Esc 可关闭；reveal 阶段 SKIP `pointerEvents=auto`、命中 `intro-skip`、点击后关闭。
  - 我复跑 `t18-reveal-hit-probe.mjs`：`hint:"ESC / SKIP 跳过"`、`pointerEvents=none`、`hitTag=BUTTON`、真实点击后 `game:true/concept:true`，`PASS reveal.clickThrough`；即 **F-18-01 未被破坏**。
  - 我复核实现：ternary 只对 `phase==='reveal'` 生效；dock/typing 等阶段仍显示「点击任意处」，且这些阶段 `.intro` 仍 `pointer-events:auto`，原点击任意处跳过逻辑未改。
- **判定**：F-25-01 关闭；不是“只改文案但回归点击穿透”。

---

## 2. F-25-02（撤回回合 objective sourceEventId）— **关闭**

**实现**（`effect.ts`）：
```ts
const actionSource =
  newEvents.find(action_applied || claim_emitted || resource_changed) ??
  // 只有撤回回合才用 undo_applied；普通回合不会拿到该事件。
  (opts.undo ? after.events.find((event) => event.type === 'undo_applied') : undefined);
```
- 守卫是 **`opts.undo` 为真才 fallback**；普通回合的 `actionSource` 仍来自本回合 action/claim/resource。
- **独立证据**：
  - t28 探针 **10/10 PASS**：L1 撤回（检索→说话→undo）`undo_applied={id:"evt-2-5",step:2}`；6/6 objective 行 `sourceEventId="evt-2-5"` 且 raw 存在；SSR EffectWindow 详细模式含 `delta-source-objective:L1-O1`、`源：evt-2-5`、`raw=`；普通回合 `objective:L1-O3` source=`evt-1-1`（type=`resource_changed`，非 undo），无 `undo_applied`。
  - 我另写独立探针 `verify/t29-f2502-edge.ts` **10/10 PASS**：
    1) 撤回回合全部 objective 行 source = undo id、step 与 after.step 一致、raw 存在；
    2) 普通回合 source 是真实事件（`resource_changed`）而非 undo；
    3) **对抗**：向普通回合 after.events 人为注入 `evt-99-99 undo_applied`，不传 `opts.undo` → 所有 objective 行都不取该 id（守卫拒绝）；
    4) **反伪造**：传 `opts.undo` 但 after 无 undo_applied → source 为 undefined，不编造；\n    5) **守卫**：撤回状态但不传 `opts.undo` → 所有 objective 行 source 为 undefined（不会把旧 undo 当普通来源）。
  - 产品测试：engine 撤回用例断言 `sourceEventId === undoEvent.id`，并断言普通回合 source 已定义且 `!== undoEvent.id`；EffectWindow 用例渲染 undo 源 id；t28 定向 29/29、全量 427 全绿。
- **判定**：F-25-02 关闭；`undo_applied` 只在撤回回合生效，未伪造普通回合来源。

---

## 3. 回归与测试完整性

| 检查 | 结果 |
|---|---|
| F-18-01 点击穿透 | **PASS**（§1；真实 Edge 按钮命中 + 真实点击 game+concept；CSS 未改） |
| F-09 / F-10 / F-01/F-02/F-03/F-05/F-06 | 427+141 全绿；t27 未触碰这些实现/测试；F-10 普通回合既有测试仍绿 |
| 测试 diff 删除/弱化 | **0 删除**：effect.test +33/−0、effectWindow +21/−0、intro.test +14/−0；产品文件仅替换既有行（81+/7−） |
| 新增测试可判别 | mutation A（hint 回退为“点击任意处”）→ intro 1 failed；mutation B（删除 undo fallback）→ engine+UI 2 failed；均 KILLED；见 §4 |
| 范围 | 仅 5 文件；server/shared/deploy/public/levels/package/vite/tsconfig/README/index 0 diff |
| 依赖 | 无新增；package*.json 无 diff |
| 旧断言 | 未删除/改写；t23/t25 修复测试仍在 427 中通过 |

---

## 4. 门禁与探针（本机真实执行）

| 命令 | 退出码 | 结果 | 日志 |
|---|---|---|---|
| `npm test` | **0** | client **65 files / 427 tests** + server **16 files / 141 tests** | `logs/review-t29-gate-test.log` |
| `npm run typecheck` | **0** | client + server 无输出 | `logs/review-t29-gate-typecheck.log` |
| `npm run build` | **0** | `index-DLrAKgH7.js 379.46 kB`、`index-BvgeRfGM.css 69.73 kB`（与 t27/t28 一致） | `logs/review-t29-gate-build.log` |
| dist 敏感串扫描 | 0 命中 | `sk-[A-Za-z0-9]{8,}` / `api.deepseek.com` / `LLM_API_KEY` | — |
| `verify/t28-reveal-hint.mjs`（真实 Edge） | **0** | **9/9**（hint/pointer-events/click-through/SKIP/Esc） | `logs/review-t29-reveal-hint.log` |
| `verify/t28-undo-source.ts` | **0** | **10/10**（undo 6 行源 + EffectWindow + 普通回合） | `logs/review-t29-undo-source.log` |
| `verify/t18-reveal-hit-probe.mjs`（真实 Edge） | **0** | reveal clickThrough PASS（hint 已含 SKIP） | `logs/review-t29-reveal-click.log` |
| 自建 `verify/t29-f2502-edge.ts` | **0** | **10/10**（undo 全部源/step/raw；普通源非 undo；注入 undo 被拒；无 undo 不伪造；缺 opts.undo 时守卫生效） | `logs/review-t29-f2502-edge.log` |

### 临时副本变异（`%TEMP%\t29-mut`，从 8324799 干净树复制；仓库未改）

| 变异 | 结果 |
|---|---|
| M29-A hint 回退为固定「ESC / 点击任意处跳过」 | **KILLED**：intro.test 1 failed（F-25-01 用例） |
| M29-B 删除 `undo_applied` fallback | **KILLED**：effect.test + effectWindow.test 2 failed（F-25-02 用例） |
| M29-C 去掉 `opts.undo` 守卫（unconditional fallback） | 产品测试 **SURVIVED**（17/17）；我的 focused 探针 **KILLED**（撤回状态不传 `opts.undo` 时误用旧 undo）→ O2 测试加固 |
| M29-D hint 固定「ESC / SKIP 跳过」（过度修正） | 产品测试 **SURVIVED**（12/12）→ O1 测试加固 |

日志：`logs/review-t29-mutations.log`。变异后恢复；临时副本不影响仓库。

---

## 5. 观察项（非 blocker；均为测试加固，产品行为正确）

- **O1（F-25-01 测试覆盖）**：新 intro 测试只断言 reveal 阶段 hint；把 hint 改成始终「ESC / SKIP」（M29-D）仍全绿，说明 dock/typing 的「点击任意处」提示未被测试锁定。当前产品用 ternary 正确；建议补一条非 reveal 阶段 hint 断言（或 18s dock 检查）。
- **O2（F-25-02 测试覆盖）**：产品测试的普通回合 after.events 不含 undo 事件，因此去掉 `opts.undo` 守卫（M29-C）产品测试仍全绿；我的 focused 探针（撤回状态不传 `opts.undo`）才能杀死。守卫实现正确且真实游戏路径无异常；建议补「撤回状态/普通回合 + 人为 undo 事件」的对抗断言，防止未来把 undo 源泄漏到普通回合。
- **O3（t28 绑定表述）**：t28 报告写「HEAD d7ff871 + 未提交」；captain 已提交 8324799，字节不变（af3154ee 清单 0 diff）。t30 集成应绑定 **8324799**，不要再用 d7ff871/uncommitted 表述。
- **O4（聚合口径）**：t28 的 `af3154ee…` 是清单文件原始字节 SHA；我的按路径排序 LF 清单聚合为 `0e389a48…`。两者均对同一 211 文件清单、0 字节差异，报告已写清。
- **O5** 旧 5 关 `verify/engine.ts`/`ui.mjs` 仍 OUTDATED（captain 口径，不阻断）。

---

## 6. 逐条验收（t29 契约）

| # | 验收 | 状态 | 证据 |
|---|---|---|---|
| 1 | F-25-01/F-25-02 逐条关闭判定与证据 | **passed** | §1/§2；t28 9/9 + 10/10；我的独立探针 10/10；真实 Edge |
| 2 | F-25-01 不重新引入 reveal 点击拦截 | **passed** | t18 真实点击 PASS：pointer-events none、hit BUTTON、game+concept；CSS 未改 |
| 3 | F-25-02 不把 undo 源用于普通回合 | **passed** | `opts.undo` 守卫；t28 普通回合 source=evt-1-1(resource_changed)；我的注入 undo 对抗 PASS；无 undo 时不伪造 |
| 4 | 测试 diff 无删除/弱化；无新依赖、无越界改动 | **passed** | tests +33/+21/+14，删除 0；5 文件；package 0 diff；server/shared/deploy/public/levels 0 diff |
| 5 | 全量门禁与 t28 证据一致 | **passed** | 427+141、typecheck 0、build 同资产；t28 9/9、10/10、定向 29/29 复核一致；产品清单 0 diff |
| 6 | 报告写入 `review-v2.1.md` | **passed** | 本报告 + `review-t29-product.sha256` + 探针/日志 |

**verdict = pass**（0 blocker / 0 high / 0 medium）。F-25-01/F-25-02 关闭；两处测试加固（O1/O2）建议在 t30 或 v2.2 补，不阻断 v2.1 集成。

---

## 7. 未覆盖

1. Safari/Firefox；真实 OS 辅助功能；1024 reveal 截图（t28 已声明）。
2. F-25-02 采用「撤回回合复用 undo_applied」的合成口径，不新增 objective_changed 事件（t27/t28 已声明）。
3. 真实 DeepSeek key live、云部署、真实视频分支未在本轮范围。
4. 旧 5 关探针 OUTDATED，未作为证据。

---

## 8. 证据索引

| 资产 | 说明 |
|---|---|
| `logs/review-t29-gate-test.log` / `typecheck.log` / `build.log` | 427+141 / 0 / 0 |
| `logs/review-t29-reveal-hint.log` | F-25-01 真实 Edge 9/9 |
| `logs/review-t29-reveal-click.log` | F-18-01 真实点击穿透 PASS（hint 正确） |
| `logs/review-t29-undo-source.log` | F-25-02 t28 探针 10/10 |
| `logs/review-t29-f2502-edge.log` | 自建 F-25-02 对抗探针 10/10 |
| `logs/review-t29-mutations.log` | M29-A/B KILLED；C/D 产品测试存活（O1/O2） |
| `verify/t28-reveal-hint.mjs` / `t28-undo-source.ts` / `t29-f2502-edge.ts` | 独立探针 |
| `review-t29-product.sha256` | 211 文件产品面清单（当前字节 0 diff） |
