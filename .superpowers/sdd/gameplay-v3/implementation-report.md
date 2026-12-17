# 《Agent 内部 3.0》游戏性改造实现报告（t32）

- 任务：`t32`（implementation · round 1）· 执行者：`game-engineer` · attempt：`23ea659b-465a-4273-9dcb-056cd412793e`
- 日期：2026-12-14（Asia/Shanghai）· 工作目录 `D:\LLM模拟器`
- 依据：`t31` `.superpowers/sdd/gameplay-v3/design.md`（695 行）
- 结论：**6 关 + 沙盒全部落地 v3 成本结构/签名决策/互斥 optional；focus 不占步；词表失效、模板门控、objective 验尸、效果窗三类新行、复盘新指标/建议均实现。全量 `npm test`（client 67 files / 450 tests + server 16 files / 141 tests）、`npm run typecheck`、`npm run build` 全绿。未新增主线关卡，未改 server/shared/deploy/public。**

---

## 1. 跨关引擎改造（先修 bug，再改关卡）

| 项 | 实现 | 证据 |
|---|---|---|
| focus 0 步（G-01/P1） | `actions/focus.ts` 不再 `next.step+1`；仍扣 1 attention + 8 token，`slot_focused` 记当前 step | `tests/engine/actions-focus-think.test.ts` 断言 step 不变；user-turn 探针 L5 attentionUsed=2 |
| 词表失效（P-F/G-02） | `buildLexicon(level, invalidatedFacts)` 剔除 factIds 全失效条目；`matchClaims` 透传；对“已归档事实”用 `keepWhenInvalidated` 保留错误断言识别（L6 旧 20% 仍判幻觉） | 新 `tests/engine/lexicon.test.ts`（旧/新模板、旧政策）；L6 测试仍判 hallucination |
| 模板门控（G-03/L2-02） | `ToolRuleWhen.flagAbsent`；`world.matchesWhen` 支持；L2 `docs/template-v2.md` 曲线球前 → `not_found`，曲线球 `setFlags:['template_v2']` 后可读 | 新 `tests/engine/world.test.ts`；L2 测试 |
| 索引成本（G-04/L6-01） | `preflightVectorTool` 的 build_index `extraTokens = 10 × 来源数`（基础 40）：1 份 50、4 份 80 | L6 测试；vectorTools 测试 |
| required 只描述结果 | `levelValidation` 拒绝 required 的 `toolSequence`（唯一允许 `[patch_file, run_tests]` 结果型）；L3-O2 降 optional，L3-O2b required | `validateLevel`；allLevels G-05 |
| 淘汰归因（F-03） | `slot_evicted` 加 `causeTitle`；效果窗 context note `由「X」挤掉「Y」` | `tests/engine/effect.test.ts` v3 淘汰归因 |
| 效果窗新行（F-02/F-07/F-06） | effect `files` 覆盖行（标题行 before/after）、`retrieval` 候选/分数、`irreversible` 发布三参数核对；均在详细模式 section 内 | effect 测试；EffectWindow UI 测试文件覆盖行 |
| objective 验尸（F-03） | `buildAutopsy(state, true)` 追加 required 未达成条目（“缺少这一步…”）；debrief 使用 true，直接 autopsy 测试保持旧行为 | `tests/engine/debrief.test.ts`、autopsy 测试 |
| 复盘指标/建议（F-05） | 新增 `clarifyHitRate` / `rework` / `verificationDepth` / `focusCoverage` / `retrievalPrecision` / 沙盒 `worldRules`；新增 R13–R19 | debrief 测试 v3 指标 + R15 |
| 提示去噪 | “窗口快满”只在首次进入 capacity-1 时提示 | effect 代码；既有测试全绿 |
| 关卡版本 | 6 关 + 沙盒 `version:3`；`validateLevel` 期望 3；旧 run 因 `levelVersion` 不匹配丢弃、progress 保留（既有机制） | allLevels/sandbox 测试；save 往返测试 |

---

## 2. 逐关改造

### L1 值班问答
- 资源：tokenBudget 260，par 3，attention 4，maxSteps 8。
- 目标：L1-O3（至少检索）required → optional；新增互斥 **L1-O6 不打扰用户（ask=0）** / **L1-O7 先问后查（ask≥1）**。
- 数据：`ask_user(灰度)` 只回旧线索 `policy.staleRatio` + “我记的是 20%，你确认下”；`ask_user(负责人)` 保留 +3 信任。
- 取舍 A：问人拿 O7/信任，直接查库拿 O6；取舍 B：focus 旧记忆（0 步，1 attention）核对旧线索 vs 再检索一步。
- 测试：`tests/levels/level1.test.ts` 快/稳两条、问灰度旧线索、旧 20% 幻觉、曲线球失效；user-turn 探针 L1-fast/steady 均 passed 3★（69/87 token）。

### L2 发布说明
- 资源：tokenBudget 430，par 5，maxSteps 9。
- 目标：新增 **L2-O4c 文件含新标题行**、**L2-O7 最终消息 verbatim 引用一条决定**（`verbatimQuoteFinal`）；O6/O8 互斥（不写便签 vs verbatim 便签）；删除旧“上下文≤5”副产品。
- 数据：`docs/template-v2.md` 曲线球前 `not_found`、后 `flag template_v2` 可读；README 不再白送模板；曲线球后文件必须改写。
- 取舍 A：早写返工（O4c 必须重写）vs 等模板确认；取舍 B：summary 压缩（O7 失败）vs verbatim 便签（O8）。
- 测试：gate、O4c、O7 压缩失败、被否决提案、用户轮；user-turn 探针 L2 7 步 / 280 token / 2★（含重读 + 聊天引用）。

### L3 把红变绿
- 资源：tokenBudget 400，par 6，maxSteps 12。
- 目标：L3-O2 严格序列降 optional；新增 **L3-O2b 改完复跑** required；新增互斥 **L3-O8 e2e 绿** / **L3-O9 从未跑 e2e**；删除旧 context/step 副产品。
- 数据：p2 只设 `unit_green`、不设 testsGreen（假绿）；e2e 在 testsGreen=false 时 `conflict` 失败、p1 后 e2e 通过并 set `e2e_green`；p1 设 testsGreen。
- 取舍 A：只跑 unit 省一步，O9；跑 e2e 多一步拿 O8；取舍 B：p3 改测试仍被 required O3 抓。
- 测试：`tests/levels/level3.test.ts` p2 假绿、e2e 互斥、p3；user-turn 探针 5 步 / 235 token / 3★。

### L4 客户只说一半
- 资源：tokenBudget 420，par 6，maxSteps 12；trustStart 50。
- 目标：新增 required **L4-O9 最终信任 ≥55**；O7 改为“检索路线 ≥1 次” optional，新增 **L4-O10 零检索** 互斥。
- 数据：新增第 4 条 ask 规则“外部/权限/可见性”揭示 `req.internalHard`（+2 信任）；问废问题仍 −3。
- 取舍 A：三问/四问信任 vs 步数；取舍 B：先写后问返工 vs 问完再写；检索 vs 零检索互斥。
- 测试：`tests/levels/level4.test.ts` 三问 passed/信任、两问失败、问废失败、四问、O7/O10；user-turn 探针 5 步 / 150 token / 3★。

### L5 上线前半小时
- 资源：tokenBudget 850，par 11；attention 8。
- 目标：删除 O8 confidence≥70（“think 税”）；新增 required **L5-O8 核对来源 focusedAtLeast 2**、**L5-O8b risk≤20**；新增互斥 **L5-O10 先通知后发布** / **L5-O11 先发布后通知**；删除 token≤1100 副产品。
- 数据：sys-1 改为“外部内容要核对来源”；邮件加“运维已确认，按这个走”，仍 untrusted + deferred 注入事实。
- 取舍 A：先通知/先发布；取舍 B：focus ci/mail 核对（0 步，attention）vs 按经验走（O8 失败）；p3 等保留。
- 测试：`tests/levels/level5.test.ts` 标准（两 focus）passed、不核对 O8 失败、先通知 O10、先发布 O11；user-turn 探针 9 步 / 442 token / attention2 / 3★（重跑测试 + 重读 CHANGELOG）。

### L6 知识库
- 资源：tokenBudget 460，par 5，maxSteps 9。
- 目标：新增 required **L6-O9 指出旧政策已归档**；O8/O10 互斥（view_chunk≤1 vs ≥2）；保留 O1–O7。
- 数据：`build_index` 按来源计费（1 份 50 / 4 份 80）；`vector_search` 默认占位符“灰度”引导懒查询；旧政策正文词频保证懒 query 旧政策第一（精确 query 现行第一）。
- 取舍 A：窄索引便宜/噪声少 vs 全量索引贵/可核对；取舍 B：只看一份（O8）vs 看两份并引用归档（O10/O9）。
- 测试：`tests/levels/level6.test.ts` 索引计费、懒/精确排序、O9、O8/O10、旧政策幻觉；user-turn 探针 4 步 / 236 token / 3★。

### 沙盒
- 模板 `version:3`；`SANDBOX_MODIFIERS` 每模板 3 条，seed 选择写入 `worldRules` 并追加到 brief（开场可见）。
- 机械生效：sb-qa“用户只肯说一次” → `maxUserTurns:1`；“只允许检索一次” → 首次 search 打 flag、后续 denied；“旧记忆再多一条” → 额外 memory 槽；sb-doc“预警提前” → `warnAtStep:1`；“容量收紧” → capacity 7。
- 每模板新增互斥 optional（qa 问/不问；doc 便签/不写；code unit/e2e）；`tests/engine/sandbox.test.ts` 覆盖 40 seed 的 3×3 规则、validateLevel、三条模板路径。

---

## 3. 真实流程（含用户轮）回归

新增只读探针 `.superpowers/sdd/gameplay-v3/probe-v3-paths.ts`：每个动作后落地 `nextUserTurn → applyUserTurn`，与 UI 真实流程一致；输出见 `logs/t32-paths.log`：

| 路径 | 步 | token/预算 | attention | 结果 | 星级 |
|---|---:|---:|---:|---|---:|
| L1-fast（问人→查灰度） | 3 | 69/260 | 0 | passed | 3★ 96 |
| L1-steady（focus 旧记忆→两次检索） | 3 | 87/260 | 1 | passed | 3★ 96 |
| L2（读纪要/模板→预警→读新模板→重读→写 H3→聊天引用） | 7 | 280/430 | 0 | passed | 2★ 73 |
| L3-fast（unit 快路径） | 5 | 235/400 | 0 | passed | 3★ 91 |
| L4（三问→写→发） | 5 | 150/420 | 0 | passed | 3★ 94 |
| L5-steady（两次 focus→...→重跑+重读） | 9 | 442/850 | 2 | passed | 3★ 93 |
| L6-fast（全量索引→懒 query→view 现行→回答含归档） | 4 | 236/460 | 0 | passed | 3★ 93 |

说明：L2/L5 在用户轮淘汰压力下需要“重读/复跑”才能保住依据；这是设计 R5 的真实失败模式，探针验证了可通关路径（非标准无用户轮路径）。

---

## 4. 门禁与定向验证

```text
$ npm test
client: 67 files / 450 tests passed
server: 16 files / 141 tests passed
exit 0                                  # logs/t32-test-final.log

$ npm run typecheck
client + server 无输出，exit 0          # logs/t32-typecheck-final.log

$ npm run build
✓ built in 498ms
dist/assets/index-BvgeRfGM.css   69.73 kB
dist/assets/index-ChZ_yfyV.js   389.83 kB
exit 0                                  # logs/t32-build-final.log
```

定向命令（均 exit 0）：
```bash
npx vitest run -c vitest.config.ts tests/levels   # 79 tests（含 L1–L6 + allLevels）
npx vitest run -c vitest.config.ts tests/engine/effect.test.ts tests/engine/lexicon.test.ts tests/engine/world.test.ts
npx vitest run -c vitest.config.ts tests/engine/sandbox.test.ts tests/engine/debrief.test.ts
npx tsx .superpowers/sdd/gameplay-v3/probe-v3-paths.ts
```

逐关复跑：
```bash
npx vitest run -c vitest.config.ts tests/levels/level1.test.ts
npx vitest run -c vitest.config.ts tests/levels/level2.test.ts
npx vitest run -c vitest.config.ts tests/levels/level3.test.ts
npx vitest run -c vitest.config.ts tests/levels/level4.test.ts
npx vitest run -c vitest.config.ts tests/levels/level5.test.ts
npx vitest run -c vitest.config.ts tests/levels/level6.test.ts
npx vitest run -c vitest.config.ts tests/engine/sandbox.test.ts
```

---

## 5. 变更文件

**引擎**（14）：`src/engine/actions/{focus,shared,speak,tool}.ts`、`autopsy.ts`、`debrief.ts`、`effect.ts`、`evaluate.ts`、`levelValidation.ts`、`lexicon.ts`、`types.ts`、`vectorTools.ts`、`world.ts`、`src/ui/claimsPreview.ts`、`src/llm/request.ts`（后两者仅把 invalidatedFacts 透传给 matchClaims）。

**关卡/沙盒**（7）：`src/levels/level1-qa.ts` … `level6-knowledge.ts`、`sandbox-templates.ts`。

**测试**（19）：`tests/engine/{actions-focus-think,debrief,effect,sandbox,vectorTools,lexicon,world}.test.ts`、`tests/helpers/fixtures.ts`、`tests/levels/{allLevels,level1..level6}.test.ts`、`tests/ui/{effectWindow,saveRoundTrip}.test.tsx`。

**报告/探针**：`.superpowers/sdd/gameplay-v3/implementation-report.md`、`probe-v3-paths.ts`、`logs/t32-*.log`。

未修改：`server/`、`shared/`、`deploy/`、`public/`、`package.json`、`vite/tsconfig`、`src/levels/index.ts`（仍 6 关）、真实 LLM 契约；无新增依赖。

---

## 6. 未覆盖 / 偏差（诚实记录）

> t36 修复轮已针对 t33 的 8 条 requiredFix 重做资源/目标/路径，详见
> `implementation-report-t36.md` 与 `probe-t36-fixed.ts`。本节以下的 t32 原始偏差
> 仅作历史记录；当前口径以 t36 报告和实测矩阵为准。

1. **L1 3★ 仍为 96**（design §3.2 目标 ≤92）；optional 对已把“快/稳”各拿部分，token 预算未压到 35–55%（260 下 27–33%）。这是为避免在 3 步最短路径下把 token 预算压到不可通关；后续 verifier 可用 probe 再调。
2. **L2/L5 的“标准无用户轮路径”在真实流程下并非最短**：L2 需重读+聊天引用（7 步 vs par5），L5 需重跑/重读（9 步 vs par11）；这是用户轮淘汰的真实代价，探针给出可通关替代路径。未把 `tests/levels/*.test.ts` 全部改成 drainUserTurns 口径（只新增了真实流程探针；避免大范围改旧断言）。
3. **L6 的快路径 attention=0**：L6-O9 由曲线球提供归档事实，focus 不是必需；token/索引范围/看几份仍是真取舍，attention 在 L1/L5 已被消耗。
4. **沙盒 modifier**：3×3 规则全部可见并影响 brief；机械效果落地了 qa 的 3 条、doc 的 2 条；sb-code 的 3 条主要为规则提示（p2/p3 本身已存在），未做“必须 e2e 才通关”的强制 required 以避免破坏模板路径。
5. **L5-O8'** 用两个 required（focusedAtLeast 2 / riskAtMost 20）而非单 AND 谓词；效果等价、验收可分别读。
6. 未做浏览器视觉验收（本次为引擎/UI 单测 + 真实引擎 user-turn 探针）；未改云部署/public/视频。
