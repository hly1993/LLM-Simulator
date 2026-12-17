# t3 客户端实施报告：打字回复 + LLM 建议 + JSON 工具 + 5 个真实任务 + 效果窗

- 任务：t3（C 轨 C0–C19 收口）
- 执行者：game-engineer
- 依据：`docs/superpowers/specs/2026-12-14-agent-internals-v2-design.md`（下称「规格」）与 `docs/superpowers/plans/2026-12-14-agent-internals-v2.md`（下称「计划」）
- 状态：实现完成；`test:client` / `typecheck:client` / `build:client` 三闸真实通过
- 测试规模：**54 个测试文件 / 325 个用例全绿**（v1 基线 36 / 343；删除 3 个测已移除组件的文件、改写 20+ 文件、新增 30+ 文件）

---

## 1. 交付概览

| 能力 | 落点 |
|---|---|
| 打字说话 + 断言词表 + 未核验/否定 | `src/engine/lexicon.ts`、`src/engine/actions/speak.ts`、`src/ui/components/Composer.tsx`、`src/ui/claimsPreview.ts` |
| 真实 LLM 建议（异步 / 可采纳编辑忽略 / 回退） | `src/llm/contract.ts`、`src/llm/client.ts`、`src/llm/request.ts`、`src/ui/hooks/useSuggestions.ts`、`SuggestionBar.tsx` |
| 用户模拟（策略 + LLM 措辞 + 脚本回退） | `src/engine/userPolicy.ts`、`src/ui/hooks/useGame.ts`（回合编排）、`ChatPanel.tsx` |
| JSON 工具调用 + 逐关解锁 | `src/engine/toolSchema.ts`、`src/engine/actions/tool.ts`、`src/ui/components/ToolJsonEditor.tsx` |
| 5 个真实关卡 + 沙盒 | `src/levels/level1-qa.ts` … `level5-delivery.ts`、`concepts.ts`、`habits.ts`、`sandbox-templates.ts`、`src/engine/sandbox.ts` |
| 效果窗（Before → After） | `src/engine/effect.ts`、`src/ui/components/EffectWindow.tsx` |
| 失败验尸（A3） | `src/engine/autopsy.ts`、`src/ui/components/AutopsyList.tsx` |
| 习惯徽章（A4） | `src/engine/badges.ts`、`src/ui/components/BadgeStrip.tsx` |
| 撤回一步（A5） | `src/engine/undo.ts`、`src/ui/components/UndoButton.tsx` |
| 复盘 + 习惯承诺（A6） | `src/engine/debrief.ts`、`src/ui/components/DebriefPanel.tsx` / `HabitCommit.tsx` |
| 曲线球（A1） | `src/engine/curveball.ts`、`CurveballBanner.tsx`、`GameScreen` 聊天稿琥珀气泡 |
| 存档 v2 / v1 迁移 | `src/storage/keys.ts`、`save.ts`、`progress.ts` |
| 键盘 / 无障碍 / 响应式 / 详细模式 | `useKeyboard.ts`、`ShortcutHelp.tsx`、`App.tsx`、`styles/components.css`、`styles/layout.css`（既有断点） |
| README v2 | `README.md`（本轮按 captain 指令由本任务定稿） |

---

## 2. 文件清单（仅本任务 in-scope）

### 2.1 新增（src）

- 引擎：`src/engine/lexicon.ts`、`toolSchema.ts`、`userPolicy.ts`、`curveball.ts`、`undo.ts`、`badges.ts`、`effect.ts`、`autopsy.ts`、`debrief.ts`、`objectives.ts`
- 关卡：`src/levels/concepts.ts`、`habits.ts`、`toolSpecs.ts`、`level1-qa.ts`、`level2-doc.ts`、`level3-code.ts`、`level4-clarify.ts`、`level5-delivery.ts`
- LLM：`src/llm/contract.ts`、`client.ts`、`request.ts`
- UI：`src/ui/claimsPreview.ts`；`components/{ChatPanel,Composer,SuggestionBar,SnippetPalette,ToolJsonEditor,EffectWindow,BadgeStrip,CurveballBanner,UndoButton,ConceptCard,DebriefPanel,AutopsyList,HabitCommit}.tsx`；`hooks/useSuggestions.ts`

### 2.2 修改（src / index.html / README）

`src/App.tsx`、`src/engine/{types,engine,evaluate,grounding,levelValidation,sandbox,scoring,slots,view,world,constants}.ts`、`src/engine/actions/{shared,speak,tool}.ts`、`src/levels/{index,sandbox-templates}.ts`、`src/storage/{keys,save,progress}.ts`、`src/styles/components.css`、`src/ui/components/{ResultOverlay,ShortcutHelp,SlotCard}.tsx`、`src/ui/eventText.ts`、`src/ui/hooks/{useGame,useKeyboard}.ts`、`src/ui/screens/{GameScreen,LevelSelectScreen,TitleScreen}.tsx`、`index.html`、`README.md`

### 2.3 删除（被 v2 关卡重写取代）

`src/levels/level1-wake.ts`、`level2-read.ts`、`level3-fix.ts`、`level4-inject.ts`、`level5-night.ts`

### 2.4 测试

- 新增：`tests/engine/{lexicon,toolSchema,userPolicy,curveball,undo,effect,autopsy,badges,debrief}.test.ts`；`tests/ui/{contract,llmClient}.test.ts`、`tests/ui/{composer,suggestions,toolJsonEditor,effectWindow,chatFlow,curveball,badges,undo,autopsy,habit,noNetwork}.test.tsx`、`tests/ui/helpers.tsx`
- 重写/更新：`tests/helpers/fixtures.ts`、`tests/engine/{actions-speak,actions-tool,actions-memory,engine,evaluate,grounding,levelValidation,sandbox,view}.test.ts`、`tests/levels/*`、`tests/storage/{save,progress}.test.ts`、`tests/ui/{GameScreen,keyboard,a11y,playthrough,ResultOverlay,SlotCard,BriefPanel,LevelSelect,saveRoundTrip}.test.tsx`、`tests/smoke.test.tsx`
- 删除：`tests/ui/{editors,memoryFull,progressFlow}.test.tsx`（对应组件/流程已被 Composer / ToolJsonEditor / playthrough 取代）

> 未改动 `server/`、`shared/`、`package.json`、`package-lock.json`、`vite.config.ts`、`vitest*.config.ts`、`tsconfig*.json`、`.env.example`、`.gitignore`、`docs/`（`git status` 中这些文件的变更来自 t2 / t1，不是本任务产生）。

---

## 3. 验收映射（15 条，逐条证据）

| # | 验收 | 状态 | 证据（测试 / 实现） |
|---|---|---|---|
| 1 | 说话改聊天输入框；suggest-reply 异步/采纳/编辑/忽略；loading/超时/无 key 回退；发送前接地预览；幻觉判定仍生效 | ✅ | `tests/ui/composer.test.tsx`（识别预览/未核验/Enter/Shift+Enter/400 字/参考句/采纳编辑忽略）；`tests/ui/suggestions.test.tsx`（loading→成功、无依据过滤、抛错回退、enabled=false 不发请求）；`tests/ui/llmClient.test.ts`（health fallback 不发业务请求、超时、5xx 重试、坏 JSON）；`tests/engine/actions-speak.test.ts`（词表/否定/未核验/幻觉/token/400 字）；`tests/engine/lexicon.test.ts`（12 组表格） |
| 2 | 用户模拟：调用 `/api/simulate-user`、入聊天/上下文、不传隐藏事实、超时/无 key 脚本回退、LLM 不计分 | ✅ | `tests/engine/userPolicy.test.ts`（顺序触发/幂等/上限/不计步/占格/接地/**两种台词 evaluate 深相等**）；`tests/ui/llmClient.test.ts`（请求 facts 严格等于 plan.factIds、transcript ≤6 只含 user/player）；`tests/ui/chatFlow.test.tsx`（用户气泡 + 来源标注）；`tests/ui/noNetwork.test.tsx`（fetch 全抛错仍可玩） |
| 3 | JSON 工具：逐关解锁、schema/参数错误友好、成功入上下文与效果窗、锁定显示解锁条件、错误调用计步规则 | ✅ | `tests/engine/toolSchema.test.ts`（8 工具 schema + 7 类错误码中文 message/hint）；`tests/engine/actions-tool.test.ts`（schema 不计步不扣费 + stats.schemaErrors；运行时失败计步扣费入上下文；locked；write_file/send_message/deploy 致命；patch 未读 invalid_call）；`tests/ui/toolJsonEditor.test.tsx`（锁定 tab/schema 卡/内联错误 aria-invalid/示例/历史回填） |
| 4 | 5 个真实关卡 + 沙盒：可通关/失败路径/persona/评测/教学点/逐关解锁 | ✅ | `tests/levels/level1..5.test.ts`（每关最短通过路径 + 规格要求的失败路径 + 曲线球 + 用户轮）；`tests/levels/allLevels.test.ts`（validateLevel、解锁矩阵、内容完整性）；`tests/engine/sandbox.test.ts`（3 模板深相等/差异/validate/最短路径通关） |
| 5 | 效果小窗：事实账本/资源 delta/目标/上下文/用户反应/工具；渐进披露 + 详细模式；数据来自真实状态 | ✅ | `tests/engine/effect.test.ts`（矩阵 L1–L5、delta == 前后状态差、紧凑 ≤6、T1/T5/T6 提示）；`tests/ui/effectWindow.test.tsx`（`信任 55 → 15 (−40) ↓`、aria-live 摘要、展开 >6 行、reduced-motion） |
| 6 | A1 曲线球：5 关各一、公平触发、可预警、不随机致死、沙盒有；触发/不触发测试 | ✅ | `tests/engine/curveball.test.ts`（atStep/warn/推迟/跳过/幂等/stale 不再接地/slot_pressure 必然淘汰/不计步）；`tests/levels/*`（每关触发）；`tests/ui/curveball.test.tsx`（预警行/琥珀气泡/过期角标/E13）；`allLevels.test.ts`（沙盒 3 模板各 1 个） |
| 7 | A2/A3：差异卡（颜色/箭头/微动效 + 可访问文本）；失败验尸（原话/事实/出处/淘汰/建议） | ✅ | `tests/engine/autopsy.test.ts`（initial_slot/tool/none、evictedAtStep、secret、无违规空）；`tests/ui/autopsy.test.tsx`（失败逐条、passed 零违规不渲染）；`tests/ui/effectWindow.test.tsx`（方向字符 + 正负号 + aria-live） |
| 8 | A4/A6：实时徽章 + 结算汇总；习惯承诺写入/跳过/下局提醒/「是否做到」 | ✅ | `tests/engine/badges.test.ts`（8 条件获得/失去/earnedAtStep/不改总分/撤回回滚）；`tests/ui/badges.test.tsx`（8 格/aria-live/失去可读）；`tests/engine/debrief.test.ts`（R 规则/候选/check）；`tests/ui/habit.test.tsx`（候选 2–3/写入/跳过/提醒/做到-没做到） |
| 9 | A5 撤回：每关一次、退 50%、不可撤场景、防刷分、存档/回滚 | ✅ | `tests/engine/undo.test.ts`（canUndo 四原因、回滚范围、**token 只退 50%**、步数不退、一次、safety −5）；`tests/storage/save.test.ts`（存档往返后 canUndo）；`tests/ui/undo.test.tsx`（禁用原因/确认文案/事后禁用） |
| 10 | 教学复盘：概念卡 + 指标 + 习惯建议，文案来自规格 | ✅ | `src/levels/concepts.ts`（规格 §11.3 表逐条）；`tests/engine/debrief.test.ts`（12 指标公式/阈值/R1–R12）；`tests/levels/*`（概念卡断言）；`tests/engine/badges.test.ts` |
| 11 | 存档 v2：新字段、v1 迁移/重置、坏档不崩、刷新继续 | ✅ | `tests/storage/save.test.ts`（v2 往返/revive/v1 备份+重置+prefs/migratedFromV1、未知版本/坏 JSON→rejected、levelVersion 不匹配、undo 快照非法与 256KB、habit 非法、写入抛错、深校验）；`tests/ui/saveRoundTrip.test.tsx`（App 级刷新继续/坏档/v1 提示/重置） |
| 12 | UI 三列/聊天/效果窗；≥1024px、focus-visible、reduced-motion、无 UI/状态/动画库、无 key 泄漏 | ✅ | `tests/ui/GameScreen.test.tsx`（三列/聊天/输入/效果窗/概念卡/提交/沙盒条）；`tests/ui/a11y.test.tsx`（dialog/焦点/reduced-motion）；`tests/ui/keyboard.test.tsx`（Alt+1/2、Alt+D、1–5、u、s、Esc、输入框防穿透）；`src/styles`（既有 `:focus-visible` 与 `prefers-reduced-motion`，本轮追加新组件样式）；**依赖零新增**（package.json 未改）；`dist` 扫描见 §4 |
| 13 | README v2 | ✅ | `README.md`：LLM 配置（env 占位符，无 key）、无 key 回退、打字/建议、JSON 工具、5 关解锁、效果窗/复盘、A1–A6、命令、已知限制（含「未用真实 key 验证」） |
| 14 | 测试全 mock LLM、不联网；三闸真实通过；未改服务端/共享/package/vite | ✅ | §4 命令输出；`tests/ui/llmClient.test.ts` 全部注入 fake `fetch`；`noNetwork.test.tsx` stub 全局 fetch 抛错；`git status` 自查（`server/ shared/ package*.json vite.config.ts vitest*.config.ts tsconfig*` 的变更均来自 t2/t1，本任务未编辑） |
| 15 | 报告含验收映射/命令输出/deviation/未覆盖；update_task 证据真实 | ✅ | 本文件 |

### A1–A6 实现位置（汇总）

- **A1** `src/engine/curveball.ts` + 关卡 `curveball` 数据（每关 1 个）；预警 `curveballPhase`、`CurveballBanner`；失效通过 `ContextSlot.stale` + `invalidatedFacts`，`collectGrounding` 跳过；`slot_pressure` 额外保证一次淘汰。
- **A2** `buildTurnEffect`（前后状态快照）+ `EffectWindow`（方向字符 + 正负号 + 颜色 + `aria-live` 摘要 + reduced-motion）。
- **A3** `buildAutopsy`（violations + initialSlots + tool rules + memory notes + slot_evicted + phantom/secret）+ `AutopsyList`。
- **A4** `evaluateBadges/updateBadges`；状态随每回合增量更新；`BadgeStrip` + 复盘徽章墙；不参与 `scoreOf`。
- **A5** `canUndo/undoLastAction`；快照存 `state.undo.snapshot` 并落盘；`safety` 含 `-5*undo.count`。
- **A6** `src/levels/habits.ts`（7 条 HabitDef + `check`）；`progress.habit`；结算 `HabitCommit`；下局 `habitReminder`；结算「上次承诺：做到/没做到」。

---

## 4. 命令与输出（本机真实执行）

```text
$ npm run test:client
 Test Files  54 passed (54)
      Tests  325 passed (325)

$ npm run typecheck:client
> tsc -p tsconfig.json --noEmit
（exit 0，无输出）

$ npm run build:client
✓ 111 modules transformed.
dist/index.html                   0.59 kB
dist/assets/index-Crj72kq_.css   27.69 kB
dist/assets/index-CWfNa4yr.js   339.20 kB
✓ built in 491ms
（exit 0）
```

`dist` 敏感字符串扫描（PowerShell `Select-String` 计数）：

```text
dist api.deepseek.com => 0
dist LLM_API_KEY => 0
dist sk- => 0
```

测试聚焦抽样：

```text
$ npx vitest run -c vitest.config.ts tests/engine        → 173 passed
$ npx vitest run -c vitest.config.ts tests/levels        → 35 passed
$ npx vitest run -c vitest.config.ts tests/storage       → 13 passed
$ npx vitest run -c vitest.config.ts tests/ui/contract.test.ts tests/ui/llmClient.test.ts → 17 passed
```

**变异自查（反脆弱，实际执行后已还原）**

1. 把撤回的 token 半退改成全退 → `tests/engine/undo.test.ts` 立刻红（1 failed）。
2. 删掉词表否定判定 → `tests/engine/actions-speak.test.ts` 立刻红（否定前置 + 12 组表格用例，2 failed）。
3. 断言 stale/invalidated 不接地：`tests/engine/grounding.test.ts`、`curveball.test.ts` 覆盖；未做第三次人工变异（时间预算）。

---

## 5. 规格偏差记录（按规格 §15.2「发现不可实现先记录」）

1. **L4 工具数**：规格 §7.1 矩阵 L4 = 5 个（search/ask/read/write/send，明确「不给测试/补丁」），但 AC-V2-TOOL-08 写「L1=2 / L2=4 / L3=6 / L4=7 / L5=8」。以矩阵与 §7.1 说明为准实现 5 个；`allLevels.test.ts` 断言 `[2,4,6,5,8]`。若验收以 AC 数字为准，需要规格先裁决。
2. **L1-O5 的可达性**：附录 L1 的 `stale` 选项 `factIds` 只有 phantom `policy.canaryOther`，而 `L1-O5` 谓词是 `neverAsserted policy.staleRatio` —— 照抄会让 O5 永远通过。实现让「20%」选项同时断言 `policy.staleRatio`（旧记忆真实事实）与 phantom `policy.canaryOther`，使「凭记忆说 20%」既判幻觉又达不成 O5。
3. **否定判定的边界**：规格写「命中片段之前 6 个字符内出现否定词」。按字面实现会跨分句误伤（例：「外部用户看不到这个筛选；筛选项上限 5 个」中的「不」会把下一分句的真约束判成否定）。实现保留分句边界（内部归一化用 `\u0001` 标记），否定只在同一分句内生效；`report.normalized` 仍是不含边界符的字符串。
4. **未核验与 hedging**：规格 §6.4 只要求「消去不确定/hedging 白名单」，但 §19.2 用例 4 期望 `unverified=[]`。实现把含 hedging 的分句整句丢弃（不记为未核验），与用例一致。
5. **客户端建议二次校验**：规格 §12.5 要求「建议文本喂 `matchClaims`，无已接地事实则拒」。确定性回退建议由**已接地事实的 label** 拼成，label 通常不是词表 pattern，按字面会把所有回退建议都拒掉。实现增加等价路径：建议声明的事实全部已接地、且正文确实引用了其中一条 label 时也算「有依据」。
6. **工具错误规则扩展**：规格 `ToolErrorRule.when` 只有 `paramEquals/textIncludes/flag`，无法表达「没读过文件就 patch」与「跳过测试发布是致命违规」。实现新增 `when.requiresReadParam`、`ToolErrorRule.fatal/violation`（纯客户端数据字段，不改服务端契约）。
7. **`slot_pressure` 必然淘汰**：规格要求「必然触发一次淘汰」。实现：插入日志回显后若未发生淘汰，则显式淘汰最旧非系统槽并产出 `slot_evicted`（曲线球不计步、不扣 token）。
8. **L2 模板 v2 标题行**：`## 变更` 与 `### 变更` 归一化后都是「变更」，无法区分「引用旧模板标题行」与「引用新模板标题行」。实现把新模板标题行改为 `### 变更（新版）`（归一化「变更新版」）。沙盒模板同理由此使用互不相同的标题词。
9. **L4 新约束的措辞**：为了让「外部用户看不到」不被否定判定误伤，`x.hard` 使用 `外部用户看不到 / 外部用户不可见`；测试内容同步。
10. **L3 初始槽 5 格**（规格写 5 格：system+4；实现保持 5），加入 CI 面板槽以便 slot_pressure 的淘汰可复现；容量/预算不变。
11. **复盘指标零样本处理**：断言数为 0 时接地率记 100%（而非 0），无工具调用时工具正确率记 `na`（文案「—」），`R5/R8` 要求实际有调用/token 才触发。理由：避免「什么都没做」被灌一堆无关建议；这比规格公式的字面 0 更符合教学语义。
12. **效果窗行格式**：规格 §10.3 同时要求「`label before → after (±n)`」与「方向字符 ↑/↓/→」。实现渲染 `label before → after (±n) ↑/↓/→`（主箭头固定 `→`，末尾附方向字符），并保留颜色 class 与 `data-good`。
13. **`EffectFactLine.requiresVerbatim`**：规格 §10.3 的 `EffectReport` 未定义该字段的判定来源；实现取 `statement.verbatimAtQuote`（引用时快照）。
14. **沙盒 effect 级别**：沙盒 `level.index = 2`（效果窗按 L3 信息量披露、工具解锁校验可通过）；未另建沙盒专属披露矩阵。
15. **徽章开局状态**：`clean-context` / `token-thrifty` / `zero-hallucination` / `no-unverified` 在开局即成立（`earnedAtStep=0`），因为条件按「当前状态」定义；这会让徽章条开局有四格是亮的，规格未规定初始态。
16. **关卡内「单一 snippetOnly 短语组」**：附录 L1 `closing` 组只有 1 个 `snippetOnly` 选项。校验器允许这种组（仍拒绝 0/1 个非 snippet 选项的组），否则附录形状不合法。

---

## 6. 未覆盖项 / 人工验收待办（不许当成已验证）

1. **真实 key 的 live 验收未做**：本机无 key。所有 LLM 相关测试注入 fake `fetch`；「有 key 时用户台词更自然 / 建议更贴合」未验证。需按规格 §16.6 第 2 条人工跑。
2. **规格 §16.6 人工脚本其余项未逐条执行**：0.5 秒可读性（3 人盲测）、reduced-motion 视觉节奏、1024px 无横向滚动、全键盘通关、首次游玩时长落在 `estimatedMinutes`（±50%）、§17.14 视觉语义抽查。
3. **`/api/debrief` 未实现**（服务端 t2 返回 501）；客户端复盘全部本地确定性生成，未调用该端点。
4. **playthrough 测试是「引擎预先结算 + 渲染」的 UI 冒烟**：5 关 + 沙盒的完整「鼠标/键盘逐步打完」没有自动化；5 关最短路径与失败路径由 `tests/levels/*` 在引擎层覆盖。
5. **沙盒只验证 3 个模板 seed（0/1/2）可通关 + 10 个 seed 合法**，未穷举全部 seed 的可通关性。
6. **CSS 视觉未在真实浏览器逐屏核对**：新增 20+ 组件样式只保证构建通过；对比度、间距、窄屏折叠后的滚动需人工看。
7. **服务端测试（`test:server`）本次未重跑**：不在 t3 门禁内，且本任务未改 `server/`、`shared/`；`npm test` 的整合结果由 captain/verifier 复核。

---

## 7. 归属与越界自查

- 本任务编辑范围：`src/**`、`index.html`、`tests/**`（不含 `tests/server/`）、`README.md`、`.superpowers/sdd/agent-internals-v2/task-3-report.md`。
- **未编辑**：`server/**`、`shared/**`、`scripts/**`、`tests/server/**`、`package.json`、`package-lock.json`、`vite.config.ts`、`vitest*.config.ts`、`tsconfig*.json`、`.env.example`、`.gitignore`、`docs/**`。
- `git status --porcelain` 中上述路径的变更（t2/t1 产物：`.env.example`、`scripts/`、`server/`、`shared/`、`tests/server/`、package/tsconfig/vite/vitest、docs 两份设计文档）**不是本任务产生**；我未对它们做任何写入。
- `README.md` 归属按 captain 本轮指令归本任务（任务 inScope 明确包含），T7 集成只提交不再改。

---

## 8. 建议给 reviewer 的高风险点

1. **词表边界**：否定/最长优先/未核验的表格用例在 `tests/engine/lexicon.test.ts` 与 `actions-speak.test.ts`；改动 `lexicon.ts` 任一分支应能打红。
2. **效果窗真实性**：`tests/engine/effect.test.ts` 用前后状态差断言 delta；UI 测试只渲染 `EffectReport`，不重算。
3. **LLM 不参与计分**：`userPolicy.test.ts` 的「同 plan 不同文本 → evaluate 深相等」；`request.ts` 测试断言只送已接地事实。
4. **撤回反刷分**：`undo.test.ts` 半退 + `scoring` safety −5；变异自查已确认会红。
5. **工具计费语义**：`actions-tool.test.ts` 的 schema vs 运行时两类路径。
6. **存档兼容**：`tests/storage/save.test.ts` 覆盖 v1 迁移/拒绝/上限/undo 快照；App 级 `saveRoundTrip` 覆盖迁移提示与刷新继续。
