# t28 独立验证报告：v2.1 F-25-01 / F-25-02

- 任务：`t28`（verification · round 1）· 执行者：`verifier` · attempt：`f3927d7d-70bc-413d-9102-eeb7102939f0`
- 日期：2026-12-14（Asia/Shanghai）· 工作目录 `D:\LLM模拟器` · headless Edge `Edg/159.0.4402.55`
- 验证对象：**HEAD `d7ff871` + t27 未提交改动**（5 文件：2 产品 + 3 测试；见 §5）
- **结论：F-25-01、F-25-02 均 PASS；全量门禁 65/427 + 16/141 全绿；无回归、无测试删除/弱化、无新依赖、无 server/shared/deploy/public/levels 改动。**

> 当前字节口径：t27 未提交（HEAD `d7ff8710bfbfef95d92f826d19081389e55e7c6d`），产品面 211 文件清单按 t25 同集合生成；本报告按**当前工作树**绑定（`git status` 仅 5 个 t27 文件）。

---

## 1. 当前字节绑定

| 项 | 值 |
|---|---|
| HEAD | `d7ff871`（= `origin/main`；t27 改动未提交） |
| 工作树 | `src/engine/effect.ts`、`src/ui/components/IntroSequence.tsx` + 3 个测试文件（5 行 status）；无新增文件 |
| 产品面 | 211 文件（同 t25 集合：src/server/shared/tests/scripts/deploy/public + 根配置/README） |
| 产品面清单 | `.superpowers/sdd/agent-internals-v2/verification-v2.1-product.sha256` |
| **产品面聚合哈希** | **`af3154ee1ec770253f34e8e4fc305ccef132b368c51546651427cc9da6cdedbd`**（按 t25 口径：清单文件原始字节 SHA256） |
| 与 t25 清单差异 | **5 文件**（正是 t27 的 2 产品 + 3 测试）：`src/engine/effect.ts`、`src/ui/components/IntroSequence.tsx`、`tests/engine/effect.test.ts`、`tests/ui/effectWindow.test.tsx`、`tests/ui/intro.test.tsx`；无其它产品字节变化 |
| t28 自身 | 只新增 `.superpowers/.../verify/t28-reveal-hint.mjs`、`verify/t28-undo-source.ts`、本报告/日志；未改产品，t28 前后产品清单不变 |

---

## 2. 门禁（真实执行）

| 命令 | 退出码 | 结果 |
|---|---|---|
| `npm test` | **0** | client **65 files / 427 tests**、server **16 files / 141 tests** 全绿（与 t27 的 427/141 一致） |
| `npm run typecheck` | **0** | client + server 无输出 |
| `npm run build` | **0** | `111 modules`；`dist/index-DLrAKgH7.js 379.46 kB`、`dist/index-BvgeRfGM.css 69.73 kB`；`✓ built` |
| dist 敏感串扫描 | 0 命中 | `api.deepseek.com` / `LLM_API_KEY` / `sk-[A-Za-z0-9]{8,}` |
| 定向测试（F-25-01/F-25-02） | **0** | `effect.test.ts` + `effectWindow.test.tsx` + `intro.test.tsx` **29/29**（含三条 F-25 用例名称） |

---

## 3. F-25-01（reveal 提示 / SKIP / Esc / 点击穿透）

独立真实 Edge 探针：`verify/t28-reveal-hint.mjs`，**9/9 PASS**，exit 0；截图 `logs/t28-reveal.png`。

| 检查 | 实测 |
|---|---|
| reveal 提示正确 | `.intro__hint` = **「ESC / SKIP 跳过」**，不含「点击任意处」 |
| reveal 透明层 pointer-events | `introPointerEvents="none"`（F-18-01 修复未被破坏） |
| 按钮点击穿透 | `elementFromPoint` at「进入运行时」→ `hitTag="BUTTON"`、`hitInsideIntro=false` |
| 按钮真实点击 | `game:true`、`concept:true`（进入游戏+概念卡） |
| reveal 空白点击 | 不结束开场（与提示一致：只有 SKIP/Esc） |
| SKIP（早段） | 点击后 intro 移除 |
| Esc（早段） | `Escape` 后 intro 移除 |
| SKIP（reveal 阶段） | `pointerEvents="auto"`、命中 `intro-skip`，点击后 intro 移除 |

结论：**F-25-01 关闭**；F-18-01 的按钮点击穿透仍成立。

---

## 4. F-25-02（撤回回合 objective sourceEventId）

独立探针：`verify/t28-undo-source.ts`，**10/10 PASS**，exit 0（引擎 + React SSR 渲染 EffectWindow，不依赖产品测试）。

| 检查 | 实测 |
|---|---|
| 构造撤回回合 | L1：检索→说话→`undoLastAction` → `undo_applied` 事件 `{id:"evt-2-5",step:2,refundedTokens:7}` |
| objective 行存在 | 详细模式下 6 条 objective 行 |
| sourceEventId 指向 undo_applied | `objective:L1-O1` → `sourceEventId="evt-2-5"`，即 `undo_applied.id` |
| 全部 objective 行可追溯 | 6/6 行 `sourceEventId="evt-2-5"` 且 `raw` 存在（如 O1 `{before:true,after:false}`） |
| EffectWindow 详细模式 | SSR HTML 含 `data-testid="delta-source-objective:L1-O1"`、`源：evt-2-5`、`raw=` |
| 普通回合不回归 | L1 检索回合 `objective:L1-O3` → `sourceEventId="evt-1-1"`（type=`resource_changed`，非 undo）；正常回合无 `undo_applied` 事件 |
| 普通回合详细渲染 | HTML 含 `源：evt-1-1` |

产品测试同口径通过（verbose）：
- `effect.test.ts > 撤回回合 objective 行 sourceEventId 指向 undo_applied（F-25-02）`
- `effectWindow.test.tsx > 撤回回合 objective 行在详细模式显示 undo_applied 源 id（F-25-02）`
- `intro.test.tsx > reveal 阶段提示不再说「点击任意处」；SKIP 仍可结束（F-25-01）`

结论：**F-25-02 关闭**；口径为「撤回回合复用 `undo_applied` 作为 objective 源事件」，普通回合仍用 action/claim/resource 事件。

---

## 5. 范围与测试完整性

| 项 | 结果 |
|---|---|
| 变更文件 | 5 个（2 产品 + 3 测试），`81 insertions / 7 deletions`；**无新增文件** |
| 测试 diff | `git diff -- tests` 删除行 **0**（没有删除/弱化旧断言）；3 个测试文件均为新增用例（intro hint / engine undo source / EffectWindow source） |
| TDD 红证据 | t27 报告：实现前 3 条新测试 failed；本报告以独立探针 + 定向 29/29 + 全量 427 验证行为（未依赖其红日志） |
| 禁止范围 | `git diff --name-only -- server shared deploy public src/levels package*.json vite.config* vitest*.config* tsconfig* README.md index.html .env.example` → **0** |
| 依赖 | `package.json`/`package-lock.json` 无 diff，无新增依赖 |
| 旧断言 | 未删除/改写；F-18-01/F-09/F-10/F-01/F-02/F-03/F-05/F-06 原测试仍通过（npm test 427+141） |
| 旧探针 | `verify/engine.ts`、`verify/ui.mjs` 仍标 OUTDATED（6 关/L6 历史口径），本报告不以它们为证据 |

---

## 6. 残余/未覆盖

1. F-25-02 采用「撤回回合复用 `undo_applied`」的合成口径（未新增 `objective_changed` 事件），已在 t27 报告声明；本报告按该口径验证。
2. Safari/Firefox 未测；headless Edge 已验证。
3. 1024px reveal 未单独截图（1280×900 截图 `logs/t28-reveal.png`）。
4. t27 改动未提交（HEAD 仍 d7ff871）；如需最终交付需后续 commit/集成，t28 未提交任何产品改动。
5. 真实 key live / 人工视觉 / 云部署不在本轮范围。

---

## 7. 证据

| 文件 | 内容 |
|---|---|
| `logs/t28-gate-test.log` / `t28-gate-typecheck.log` / `t28-gate-build.log` | 427+141、typecheck、build |
| `logs/t28-reveal-hint.log` | 真实 Edge F-25-01 9/9（hint/pointer-events/click-through/SKIP/Esc） |
| `logs/t28-reveal.png` | reveal 阶段截图 |
| `logs/t28-undo-source.log` | F-25-02 独立探针 10/10（undo_applied evt-2-5 / 普通回合 evt-1-1 / SSR EffectWindow） |
| `logs/t28-targeted-verbose.log` | 定向 29/29 与三条 F-25 用例名称 |
| `verification-v2.1-product.sha256` | 211 文件产品面清单（t27 后当前字节） |

---

## 8. 结论

**F-25-01/F-25-02 均 PASS**：真实 Edge 的 reveal 提示、SKIP/Esc、按钮点击穿透全部符合；撤回回合 objective 行可追溯到 `undo_applied` 并在 EffectWindow 详细模式显示；普通回合不回归。全量门禁 427+141、typecheck、build 全绿；无测试删除/弱化、无新依赖、无 server/shared/deploy/public/levels 改动。当前 t27 为未提交改动（HEAD d7ff871），t28 未改产品。
